"""MV-to-studio audio DTW synchronization for lyrics alignment (via groupmm/synctoolbox)."""

from __future__ import annotations

import json
import os
import subprocess
import tempfile
from pathlib import Path
from typing import Callable, Optional

from backend import beatmap as beatmap_mod
from backend import download as download_mod
from backend import netease_audio as netease_audio_mod
from backend.settings import settings


def _write_json_atomic(target: Path, payload: dict) -> None:
    target.parent.mkdir(parents=True, exist_ok=True)
    text = json.dumps(payload, ensure_ascii=False, indent=2) + "\n"
    fd, tmp_name = tempfile.mkstemp(prefix=f".{target.name}.", suffix=".tmp", dir=str(target.parent))
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            handle.write(text)
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(tmp_name, target)
    except Exception:
        try:
            os.unlink(tmp_name)
        except OSError:
            pass
        raise


def _resolve_mv_source(song, base_dir: Path) -> Optional[Path]:
    get = song.get if isinstance(song, dict) else lambda k, d="": getattr(song, k, d)
    raw_dir = base_dir / "raw"
    for key in ("normalized_path", "file_path"):
        raw = str(get(key) or "").strip()
        if not raw:
            continue
        resolved = download_mod.resolve_file_path(raw, base_dir=str(base_dir), raw_dir=str(raw_dir))
        if resolved and os.path.isfile(resolved):
            return Path(resolved).resolve()
    return None


def _resolve_studio_audio(song, base_dir: Path) -> tuple[Optional[Path], Optional[str]]:
    get = song.get if isinstance(song, dict) else lambda k, d="": getattr(song, k, d)
    raw = str(get("audio_path") or "").strip()
    if raw:
        resolved = download_mod.resolve_file_path(raw, base_dir=str(base_dir), raw_dir=str(base_dir / "raw"))
        if resolved and os.path.isfile(resolved):
            return Path(resolved).resolve(), None
    stem = download_mod.song_media_stem(song)
    audio_dir = base_dir / "audio"
    for ext in (".flac", ".mp3", ".m4a", ".wav", ".aac", ".ogg", ".opus"):
        cand = audio_dir / f"{stem}{ext}"
        if cand.is_file() and cand.stat().st_size > 10_000:
            try:
                rel = cand.resolve().relative_to(base_dir.resolve()).as_posix()
            except ValueError:
                rel = f"audio/{cand.name}"
            return cand.resolve(), rel
    return None, None


def is_lyrics_synced_for_mv(song, base_dir: Path) -> bool:
    """Return True if song's lyrics JSON is already DTW-synced against its current MV file."""
    get = song.get if isinstance(song, dict) else lambda k, d="": getattr(song, k, d)
    lyrics_rel = str(get("lyrics_path") or "").strip()
    if not lyrics_rel:
        return False
    lyrics_path = (base_dir / lyrics_rel).resolve()
    if not lyrics_path.is_file():
        return False
    mv_path = _resolve_mv_source(song, base_dir)
    if mv_path is None:
        return False
    try:
        data = json.loads(lyrics_path.read_text(encoding="utf-8"))
        return bool(data.get("mv_synced") and data.get("mv_sync_source") == mv_path.name)
    except Exception:
        return False


def sync_song_lyrics_to_mv(
    song,
    base_dir: Path,
    *,
    auto_download_audio: bool = True,
    log: Optional[Callable[[str], None]] = None,
) -> dict:
    """Align *song*'s studio-track lyrics JSON to its MV audio using synctoolbox MrMsDTW.

    If `audio_path` is not present locally and `netease_id` is available, automatically
    downloads the NetEase reference studio audio first.
    """
    log_fn = log or (lambda _msg: None)
    get = song.get if isinstance(song, dict) else lambda k, d=None: getattr(song, k, d)
    title = str(get("title") or "")

    py = beatmap_mod._find_beat_this_python(base_dir)
    if py is None:
        raise RuntimeError("未检测到 .venv-beats 环境，请先按 requirements-beats.txt 安装 synctoolbox")

    repo_root = Path(__file__).resolve().parent.parent
    worker = next(
        (
            candidate
            for candidate in (
                settings.app_dir / "scripts" / "sync_mv_lyrics_worker.py",
                repo_root / "scripts" / "sync_mv_lyrics_worker.py",
            )
            if candidate.is_file()
        ),
        None,
    )
    if worker is None:
        raise RuntimeError("缺少 scripts/sync_mv_lyrics_worker.py")

    lyrics_rel = str(get("lyrics_path") or "").strip()
    if not lyrics_rel:
        raise RuntimeError("当前曲目尚未加载歌词，请先获取或导入歌词")
    lyrics_path = (base_dir / lyrics_rel).resolve()
    if not lyrics_path.is_file():
        raise RuntimeError(f"歌词文件不存在: {lyrics_rel}")

    mv_path = _resolve_mv_source(song, base_dir)
    if mv_path is None:
        raise RuntimeError("当前曲目没有本地 MV 视频文件")

    ref_path, downloaded_audio_rel = _resolve_studio_audio(song, base_dir)
    if ref_path is None and auto_download_audio:
        netease_id = get("netease_id")
        if netease_id:
            log_fn(f"[歌词对齐] {title} 缺少本地原曲，正在从网易云下载原曲音频 (ID: {netease_id})...")
            stem = download_mod.song_media_stem(song)
            saved, _quality = netease_audio_mod.download_netease_audio_file(
                netease_id,
                out_dir=base_dir / "audio",
                filename_stem=stem,
                log_fn=log_fn,
            )
            ref_path = saved.resolve()
            try:
                downloaded_audio_rel = ref_path.relative_to(base_dir.resolve()).as_posix()
            except ValueError:
                downloaded_audio_rel = f"audio/{ref_path.name}"

    if ref_path is None:
        raise RuntimeError("缺少原曲参考音频（audio_path），且曲目未绑定网易云 ID，无法自动下载原曲")

    if ref_path == mv_path:
        raise RuntimeError("当前曲目仅使用原曲封面模式，无需与 MV 对齐")

    lyrics_data = json.loads(lyrics_path.read_text(encoding="utf-8"))
    lines = lyrics_data.get("lines") or []
    if not lines:
        raise RuntimeError("歌词内容为空")

    # Always align from original studio timestamps (`orig_time` if previously warped) so re-sync is idempotent
    base_times = [float(ln.get("orig_time", ln.get("time", 0.0))) for ln in lines]

    log_fn(f"[歌词对齐] 正在用 synctoolbox MrMsDTW 比对原曲与 MV 音轨 [{title}]...")
    proc = subprocess.run(
        [str(py), str(worker), str(ref_path), str(mv_path)],
        input=json.dumps({"times": base_times}),
        capture_output=True,
        text=True,
        timeout=180,
        check=False,
    )
    if proc.returncode != 0:
        err = (proc.stderr or proc.stdout or "").strip()[-400:]
        raise RuntimeError(f"DTW 音轨对齐失败: {err}")

    result: Optional[dict] = None
    for line in reversed(proc.stdout.splitlines()):
        line = line.strip()
        if not line:
            continue
        candidates = [line]
        brace_idx = line.find("{")
        if brace_idx > 0:
            candidates.append(line[brace_idx:])
        for cand in candidates:
            try:
                parsed = json.loads(cand)
                if isinstance(parsed, dict):
                    result = parsed
                    break
            except json.JSONDecodeError:
                continue
        if result is not None:
            break

    if not result or result.get("error"):
        raise RuntimeError(f"DTW 音轨对齐失败: {(result or {}).get('error', '无有效输出')}")

    mode = str(result.get("mode") or "offset")
    offset_val = round(float(result.get("offset") or 0.0), 2)
    std_val = round(float(result.get("std") or 0.0), 3)
    mapped_times = result.get("mapped_times") or []

    if mode == "warp" and len(mapped_times) == len(lines):
        new_lines = []
        for idx, ln in enumerate(lines):
            updated = dict(ln)
            if "orig_time" not in updated:
                updated["orig_time"] = round(float(ln.get("time", 0.0)), 3)
            updated["time"] = round(float(mapped_times[idx]), 3)
            new_lines.append(updated)
        lyrics_data["lines"] = new_lines
        lyrics_data["mv_synced"] = True
        lyrics_data["mv_sync_mode"] = "warp"
        lyrics_data["mv_sync_source"] = mv_path.name
        _write_json_atomic(lyrics_path, lyrics_data)
        new_offset = 0.0
        log_fn(f"[歌词对齐] [{title}] 检测到 MV 非线性剪辑 (std={std_val:.2f}s)，已逐句重对齐 {len(new_lines)} 行歌词")
    else:
        # Linear shift: restore orig_time if previously warped, and store clean offset on song.lyrics_offset
        for ln in lines:
            if "orig_time" in ln:
                ln["time"] = ln["orig_time"]
        lyrics_data["mv_synced"] = True
        lyrics_data["mv_sync_mode"] = "offset"
        lyrics_data["mv_sync_source"] = mv_path.name
        _write_json_atomic(lyrics_path, lyrics_data)
        new_offset = offset_val
        log_fn(f"[歌词对齐] [{title}] 检测到整体平移 {new_offset:+.2f}s (误差 {std_val:.2f}s)，已自动校准 lyrics_offset")

    return {
        "mode": mode,
        "offset": offset_val,
        "lyrics_offset": new_offset,
        "std": std_val,
        "lines": lyrics_data.get("lines") or [],
        "has_translation": bool(lyrics_data.get("has_translation")),
        "lyrics_path": lyrics_rel,
        "audio_path": downloaded_audio_rel or str(get("audio_path") or ""),
    }
