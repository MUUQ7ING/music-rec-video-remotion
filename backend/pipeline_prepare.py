from __future__ import annotations

import json
import os
import time
from pathlib import Path
from typing import Optional

from backend import analyze_visuals as visuals_mod
from backend import beatmap as beatmap_mod
from backend import download as download_mod
from backend import lyrics as lyrics_mod
from backend import lyrics_sync as lyrics_sync_mod
from backend import mv_scout as mv_scout_mod
from backend import netease_audio as netease_audio_mod
from backend import pipeline as pipeline_mod
from backend import playlist_service, schema, source_media
from backend import preprocess as preprocess_mod
from backend.settings import settings
from backend.tasks import tasks


def _format_clip_time(seconds: float) -> str:
    clamped = max(0.0, round(float(seconds), 1))
    mins = int(clamped // 60)
    rem = round(clamped - mins * 60, 1)
    if rem >= 60.0:
        mins += 1
        rem = 0.0
    if abs(rem - round(rem)) < 1e-6:
        return f"{mins}:{int(round(rem)):02d}"
    return f"{mins}:{rem:04.1f}"


def _is_default_untrimmed(song: schema.SongItem) -> bool:
    if len(song.clips) > 1:
        return False
    raw_start = song.clips[0].start if song.clips else song.start
    raw_end = song.clips[0].end if song.clips else song.end
    s_val = preprocess_mod.parse_time_str(raw_start) if raw_start else 0.0
    e_val = preprocess_mod.parse_time_str(raw_end) if raw_end else 30.0
    if s_val is None or e_val is None:
        return True
    return (
        (s_val <= 0.05 and abs(e_val - 30.0) <= 0.2)
        or (s_val <= 0.05 and abs(e_val - 15.0) <= 0.2)
        or (s_val <= 0.05 and abs(e_val - 45.0) <= 0.2)
        or (abs(s_val - 45.0) <= 0.2 and abs(e_val - 90.0) <= 0.2)
    )


def _pick_highlight_window(beatmap_data: dict, max_clip_sec: float = 34.0) -> Optional[tuple[str, str]]:
    highlights = beatmap_data.get("highlights") or []
    if not highlights or not isinstance(highlights, list):
        return None
    top = highlights[0]
    if not isinstance(top, dict):
        return None
    try:
        start_t = float(top["start"])
        end_t = float(top["end"])
    except (KeyError, TypeError, ValueError):
        return None
    if end_t - start_t < 6.0:
        return None
    if end_t - start_t > max_clip_sec:
        target_end = start_t + 28.0
        downbeats = [float(d) for d in (beatmap_data.get("downbeats") or []) if float(d) > start_t + 10.0]
        if downbeats:
            snapped = min(downbeats, key=lambda d: abs(d - target_end))
            if start_t + 10.0 <= snapped <= start_t + max_clip_sec + 2.0:
                end_t = snapped
            else:
                end_t = target_end
        else:
            end_t = target_end
    return _format_clip_time(start_t), _format_clip_time(end_t)


def _has_file_on_disk(rel_path: str) -> bool:
    rel = (rel_path or "").strip()
    if not rel:
        return False
    p = Path(rel) if Path(rel).is_absolute() else (settings.base_dir / rel)
    return p.is_file()


def _auto_prepare_one_song(
    index: int,
    song_key: playlist_service.SongKey,
    *,
    quality: str = "1080",
    overwrite_mv: bool = False,
    overwrite_clips: bool = False,
    bili_throttle_state: Optional[dict[str, int]] = None,
) -> bool:
    """Incrementally prepare a single song. Returns True if any work was performed, False if already ready."""
    current = schema.load_playlist(settings.playlist_file)
    resolved_idx = playlist_service.resolve_song_index(current, index, song_key)
    if resolved_idx is None:
        return False
    song = current.songs[resolved_idx]
    title, artist = song.title, song.artist
    source_mode = song.media_source or "auto"

    existing_file = download_mod.resolve_file_path(
        song.file_path, base_dir=str(settings.base_dir), raw_dir=str(settings.raw_dir)
    )
    has_local_mv = bool(existing_file and os.path.isfile(existing_file))
    is_cover_file = bool(existing_file and Path(existing_file).name.endswith("_cover.mp4"))
    has_cover_norm = bool(
        song.normalized_path
        and Path(song.normalized_path).name.endswith("_cover_norm.mp4")
        and _has_file_on_disk(song.normalized_path)
    )
    chosen_url = (song.youtube_url or "").strip()
    recorded_source = (song.media_by_source or {}).get("video_url")
    recorded_url = (recorded_source.source_url or "").strip() if recorded_source else ""
    mv_url_changed = bool(chosen_url and recorded_url and chosen_url != recorded_url)

    # Incremental readiness check: skip already-prepared songs completely without logging noise
    if source_mode == "netease_cover":
        needs_mv = overwrite_mv or not ((has_local_mv and is_cover_file) or has_cover_norm)
    elif source_mode == "local":
        needs_mv = False
    else:
        needs_mv = overwrite_mv or not has_local_mv or mv_url_changed
    needs_norm = has_local_mv and not _has_file_on_disk(song.normalized_path)
    needs_cover = (not _has_file_on_disk(song.cover_path)) or (song.palette is None)
    needs_lyrics = not _has_file_on_disk(song.lyrics_path)
    needs_visuals = has_local_mv and not bool(song.detected_bright)
    needs_beats = not _has_file_on_disk(song.beat_path)
    has_dtw_env = beatmap_mod._find_beat_this_python(settings.base_dir) is not None
    needs_dtw = (
        has_local_mv
        and source_mode != "netease_cover"
        and has_dtw_env
        and (not needs_lyrics)
        and not lyrics_sync_mod.is_lyrics_synced_for_mv(song, settings.base_dir)
    )
    needs_clip = overwrite_clips or _is_default_untrimmed(song)

    if not any((needs_mv, needs_norm, needs_cover, needs_lyrics, needs_visuals, needs_beats, needs_dtw, needs_clip)):
        return False

    mv_updated = False
    if source_mode == "netease_cover":
        if needs_mv:
            try:
                tasks.log(f"[AI 备料] 正在为《{title}》下载网易云音源并合成 1080P 封面舞台视频...")
                res = netease_audio_mod.download_netease_for_song(
                    song=song,
                    base_dir=settings.base_dir,
                    mode="video",
                    quality=None,
                    force=overwrite_mv,
                    width=current.resolution.width,
                    height=current.resolution.height,
                    fps=min(current.fps, 30),
                    log_fn=tasks.log,
                )

                def apply_cover_mv(latest_song: schema.SongItem) -> None:
                    latest_song.media_source = "netease_cover"
                    source_media.replace_media(latest_song, "netease_cover", song.file_path)
                    if song.netease_id and not latest_song.netease_id:
                        latest_song.netease_id = song.netease_id
                    if song.cover_path:
                        latest_song.cover_path = song.cover_path
                    if song.audio_path:
                        latest_song.audio_path = song.audio_path
                    latest_song.detected_bright = {}

                saved_idx, saved_song = pipeline_mod.update_song_under_lock(resolved_idx, song_key, apply_cover_mv)
                if saved_idx is not None and saved_song is not None:
                    mv_updated = True
                    song_key = playlist_service.make_song_key(saved_song, current)
                    pipeline_mod.preprocess_after_download(saved_idx, refresh_norm=True, song_key=song_key)
                tasks.log(f"[AI 备料] 《{title}》1080P 封面舞台视频已生成 ({res.get('quality', '')})")
            except Exception as cover_err:
                tasks.log(f"[AI 备料] 《{title}》1080P 封面舞台视频生成失败: {cover_err}")
        elif needs_norm or needs_cover or needs_beats:
            pipeline_mod.preprocess_after_download(resolved_idx, refresh_norm=False, song_key=song_key)
    elif source_mode == "local":
        if needs_norm or needs_cover or needs_beats:
            pipeline_mod.preprocess_after_download(resolved_idx, refresh_norm=False, song_key=song_key)
    else:
        if overwrite_mv or (not chosen_url and not has_local_mv):
            tasks.log(f"[AI 备料] 正在检索并核验 MV: 《{title}》 - {artist}...")
            scout_res = mv_scout_mod.scout_candidates(
                title=title,
                artist=artist,
                platform="all",
                limit=8,
                log_fn=tasks.log,
            )
            cands = scout_res.get("candidates") or []
            best = cands[0] if cands else None
            if best and int(best.get("scout_score") or 0) >= 38:
                chosen_url = str(best.get("url") or "").strip()
                plat = str(best.get("platform") or "").upper()
                tasks.log(
                    f"[AI 备料] 《{title}》选中 [{plat} · {best.get('scout_score')}分 · {best.get('scout_tag')}] "
                    f"{best.get('title')} — {best.get('scout_reason')}"
                )
            else:
                tasks.log(f"[AI 备料] 《{title}》未找到高置信度 MV 候选，跳过视频下载")

        need_download = bool(chosen_url) and (
            overwrite_mv or not has_local_mv or mv_url_changed or chosen_url != (song.youtube_url or "").strip()
        )
        if need_download:
            if download_mod.is_bilibili_url(chosen_url) and bili_throttle_state is not None:
                if bili_throttle_state.get("count", 0) > 0:
                    time.sleep(2.0)
                bili_throttle_state["count"] = bili_throttle_state.get("count", 0) + 1
            norm_q = download_mod.normalize_video_quality(quality)
            out_path = pipeline_mod._download_video(
                chosen_url, title, artist, norm_q, force=(overwrite_mv or mv_url_changed)
            )
            if out_path is not None:
                new_raw = out_path.relative_to(settings.base_dir).as_posix()

                def apply_mv(latest_song: schema.SongItem) -> None:
                    latest_song.youtube_url = chosen_url
                    latest_song.media_source = "video_url"
                    source_media.replace_media(latest_song, "video_url", new_raw)
                    latest_song.file_path = new_raw
                    latest_song.normalized_path = ""
                    latest_song.detected_bright = {}

                saved_idx, saved_song = pipeline_mod.update_song_under_lock(resolved_idx, song_key, apply_mv)
                if saved_idx is not None and saved_song is not None:
                    mv_updated = True
                    song_key = playlist_service.make_song_key(saved_song, current)
                    pipeline_mod.preprocess_after_download(saved_idx, refresh_norm=True, song_key=song_key)
            else:
                tasks.log(f"[AI 备料] 《{title}》MV 下载失败")
        elif has_local_mv and (needs_norm or needs_cover or needs_beats):
            pipeline_mod.preprocess_after_download(resolved_idx, refresh_norm=False, song_key=song_key)

    # Refresh latest song snapshot for incremental lyrics, visuals, DTW sync, and chorus auto-clip
    refreshed = schema.load_playlist(settings.playlist_file)
    curr_idx = playlist_service.resolve_song_index(refreshed, resolved_idx, song_key)
    if curr_idx is None:
        return True
    curr_song = refreshed.songs[curr_idx]
    original_offset = curr_song.lyrics_offset
    original_clips = (curr_song.start, curr_song.end, [clip.model_copy(deep=True) for clip in curr_song.clips])
    original_bright = dict(curr_song.detected_bright)
    synced_offset: Optional[float] = None

    if not _has_file_on_disk(curr_song.lyrics_path):
        try:
            lyrics_mod.fetch_and_save_lyrics(curr_song, settings.base_dir, force=False, log=tasks.log)
        except Exception as lrc_err:
            tasks.log(f"[AI 备料] 《{title}》歌词拉取跳过: {lrc_err}")

    if not _has_file_on_disk(curr_song.cover_path) or curr_song.palette is None:
        try:
            preprocess_mod.ensure_local_cover(curr_song, settings.base_dir, size=800, force=False, log_fn=tasks.log)
        except Exception as cov_err:
            tasks.log(f"[AI 备料] 《{title}》封面获取跳过: {cov_err}")

    if mv_updated or not curr_song.detected_bright:
        try:
            visuals_mod.analyze_song_visuals(curr_song, settings.base_dir, log=tasks.log)
        except Exception as vis_err:
            tasks.log(f"[AI 备料] 《{title}》视觉分析跳过: {vis_err}")

    # Incremental MV-to-studio lyrics DTW alignment: only run if MV changed or not yet synced for current MV
    if (
        _has_file_on_disk(curr_song.lyrics_path)
        and (curr_song.media_source or "auto") not in ("netease_cover",)
        and has_dtw_env
        and (mv_updated or not lyrics_sync_mod.is_lyrics_synced_for_mv(curr_song, settings.base_dir))
    ):
        try:
            sync_res = lyrics_sync_mod.sync_song_lyrics_to_mv(
                curr_song, settings.base_dir, auto_download_audio=True, log=tasks.log
            )
            if sync_res.get("audio_path") and not curr_song.audio_path:
                curr_song.audio_path = sync_res["audio_path"]
            if sync_res.get("lyrics_offset") is not None:
                synced_offset = float(sync_res["lyrics_offset"])
        except Exception as sync_err:
            tasks.log(f"[AI 备料] 《{title}》歌词 DTW 音轨对齐跳过: {sync_err}")

    # Auto-clip chorus highlight on beat-aligned downbeats
    clip_window: Optional[tuple[str, str]] = None
    if overwrite_clips or _is_default_untrimmed(curr_song):
        beat_data: Optional[dict] = None
        if curr_song.beat_path:
            beat_file = settings.base_dir / curr_song.beat_path
            if beat_file.is_file():
                try:
                    beat_data = json.loads(beat_file.read_text(encoding="utf-8"))
                except Exception:
                    beat_data = None
        if beat_data is None:
            try:
                beat_data = beatmap_mod.analyze_song_beats(
                    curr_song, settings.base_dir, force=False, log_fn=tasks.log
                )
            except Exception:
                beat_data = None
        if beat_data:
            clip_window = _pick_highlight_window(beat_data)

    def apply_enrichment(latest_song: schema.SongItem) -> None:
        if curr_song.netease_id and not latest_song.netease_id:
            latest_song.netease_id = curr_song.netease_id
        if curr_song.cover_url and not latest_song.cover_url:
            latest_song.cover_url = curr_song.cover_url
        if curr_song.cover_path and not latest_song.cover_path:
            latest_song.cover_path = curr_song.cover_path
        if curr_song.audio_path and not latest_song.audio_path:
            latest_song.audio_path = curr_song.audio_path
        if curr_song.lyrics_path and not latest_song.lyrics_path:
            latest_song.lyrics_path = curr_song.lyrics_path
        if synced_offset is not None and latest_song.lyrics_offset == original_offset:
            latest_song.lyrics_offset = synced_offset
        if curr_song.beat_path and not latest_song.beat_path:
            latest_song.beat_path = curr_song.beat_path
        if curr_song.bpm is not None and latest_song.bpm is None:
            latest_song.bpm = curr_song.bpm
        if curr_song.detected_bright != original_bright:
            latest_song.detected_bright = curr_song.detected_bright
        if curr_song.palette is not None and latest_song.palette is None:
            latest_song.palette = curr_song.palette
        clips_unchanged = (latest_song.start, latest_song.end, latest_song.clips) == original_clips
        if clip_window is not None and clips_unchanged and (overwrite_clips or _is_default_untrimmed(latest_song)):
            new_start, new_end = clip_window
            latest_song.start = new_start
            latest_song.end = new_end
            if latest_song.clips:
                latest_song.clips[0].start = new_start
                latest_song.clips[0].end = new_end

    pipeline_mod.update_song_under_lock(curr_idx, song_key, apply_enrichment)
    if clip_window is not None:
        tasks.log(f"[AI 备料] 《{title}》已自动定位副歌高潮片段: {clip_window[0]} → {clip_window[1]}")
    return True


def worker_ai_prepare_single(
    index: int,
    quality: str = "1080",
    overwrite_mv: bool = False,
    overwrite_clips: bool = False,
    song_key: Optional[playlist_service.SongKey] = None,
) -> None:
    try:
        playlist = schema.load_playlist(settings.playlist_file)
        resolved_idx = playlist_service.resolve_song_index(playlist, index, song_key)
        if resolved_idx is None:
            tasks.log("[AI 备料] 歌曲已移除或序号无效")
            return
        song = playlist.songs[resolved_idx]
        eff_key = song_key if song_key is not None else playlist_service.make_song_key(song, playlist)
        tasks.set_progress(current_song=f"AI 备料 - {song.title}", progress_percent=10)
        did_work = _auto_prepare_one_song(
            resolved_idx,
            eff_key,
            quality=quality,
            overwrite_mv=overwrite_mv,
            overwrite_clips=overwrite_clips,
        )
        tasks.set_progress(progress_percent=100)
        tasks.log(
            f"[AI 备料] 《{song.title}》单曲备料完成"
            if did_work
            else f"[AI 备料] 《{song.title}》素材与分析已全部就绪，无需重复处理"
        )
    except Exception as exc:
        tasks.log(f"[AI 备料] 单曲备料异常: {exc}")


def worker_ai_prepare_all(
    quality: str = "1080",
    overwrite_mv: bool = False,
    overwrite_clips: bool = False,
) -> None:
    try:
        initial = schema.load_playlist(settings.playlist_file)
        song_keys = [(i, playlist_service.make_song_key(s, initial)) for i, s in enumerate(initial.songs)]
        total = max(1, len(song_keys))
        bili_state = {"count": 0}
        processed_count = 0
        skipped_count = 0
        tasks.log(f"[AI 备料] 启动增量备料（共 {len(song_keys)} 首，已就绪曲目将自动跳过）")
        for idx, (orig_i, s_key) in enumerate(song_keys):
            current = schema.load_playlist(settings.playlist_file)
            r_idx = playlist_service.resolve_song_index(current, orig_i, s_key)
            label_title = current.songs[r_idx].title if r_idx is not None else f"#{idx + 1}"
            tasks.set_progress(
                current_song=f"AI 备料 [{idx + 1}/{len(song_keys)}] {label_title}",
                progress_percent=int((idx / total) * 100),
            )
            did_work = _auto_prepare_one_song(
                orig_i,
                s_key,
                quality=quality,
                overwrite_mv=overwrite_mv,
                overwrite_clips=overwrite_clips,
                bili_throttle_state=bili_state,
            )
            if did_work:
                processed_count += 1
            else:
                skipped_count += 1
        tasks.set_progress(progress_percent=100)
        tasks.log(f"[AI 备料] 增量备料完成：处理 {processed_count} 首，已就绪跳过 {skipped_count} 首")
    except Exception as exc:
        tasks.log(f"[AI 备料] 批量备料异常: {exc}")


def worker_scout_all(overwrite: bool = False) -> None:
    """Incrementally scout MV links for songs without a bound video URL or local MV (no download)."""
    try:
        initial = schema.load_playlist(settings.playlist_file)
        song_keys = [(i, playlist_service.make_song_key(s, initial)) for i, s in enumerate(initial.songs)]
        total = max(1, len(song_keys))
        found_count = 0
        skipped_count = 0
        missed_count = 0
        tasks.log(f"[寻找素材] 启动全单增量寻片（共 {len(song_keys)} 首，仅匹配链接不下载）")
        for idx, (orig_i, s_key) in enumerate(song_keys):
            current = schema.load_playlist(settings.playlist_file)
            r_idx = playlist_service.resolve_song_index(current, orig_i, s_key)
            if r_idx is None:
                continue
            song = current.songs[r_idx]
            title, artist = song.title, song.artist
            source_mode = song.media_source or "auto"
            existing_file = download_mod.resolve_file_path(
                song.file_path, base_dir=str(settings.base_dir), raw_dir=str(settings.raw_dir)
            )
            has_local = bool(existing_file and os.path.isfile(existing_file))
            has_url = bool((song.youtube_url or "").strip())
            if source_mode in ("local", "netease_cover") or (not overwrite and (has_url or has_local)):
                skipped_count += 1
                continue

            tasks.set_progress(
                current_song=f"寻找素材 [{idx + 1}/{len(song_keys)}] {title}",
                progress_percent=int((idx / total) * 100),
            )
            scout_res = mv_scout_mod.scout_candidates(
                title=title,
                artist=artist,
                platform="all",
                limit=8,
                log_fn=tasks.log,
            )
            cands = scout_res.get("candidates") or []
            best = cands[0] if cands else None
            if best and int(best.get("scout_score") or 0) >= 38:
                chosen_url = str(best.get("url") or "").strip()
                plat = str(best.get("platform") or "").upper()

                def apply_url(latest_song: schema.SongItem) -> None:
                    latest_song.youtube_url = chosen_url

                pipeline_mod.update_song_under_lock(r_idx, s_key, apply_url)
                found_count += 1
                tasks.log(
                    f"[寻找素材] 《{title}》已选中 [{plat} · {best.get('scout_score')}分 · {best.get('scout_tag')}] "
                    f"{best.get('title')}"
                )
            else:
                missed_count += 1
                tasks.log(f"[寻找素材] 《{title}》未找到高置信度 MV，可手动检索")

        tasks.set_progress(progress_percent=100)
        tasks.log(
            f"[寻找素材] 完成：新匹配 {found_count} 首，已跳过 {skipped_count} 首，未匹配 {missed_count} 首"
            "（可在中间监视器预览确认后再下载）"
        )
    except Exception as exc:
        tasks.log(f"[寻找素材] 批量寻片异常: {exc}")
