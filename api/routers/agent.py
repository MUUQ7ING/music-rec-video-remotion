from __future__ import annotations

from typing import Optional

from fastapi import APIRouter
from pydantic import BaseModel, Field

from backend import music_analyzer as music_analyzer_mod
from backend import mv_scout as mv_scout_mod
from backend import playlist_orderer as playlist_orderer_mod
from backend import playlist_service
from backend import waveform as waveform_mod
from backend.errors import error_response
from backend.settings import settings
from backend.tasks import tasks

router = APIRouter()


class AgentConfigRequest(BaseModel):
    provider_mode: Optional[str] = None
    cli_tool: Optional[str] = None
    base_url: Optional[str] = None
    api_key: Optional[str] = None
    clear_api_key: bool = False
    model: Optional[str] = None
    vision_enabled: Optional[bool] = None
    style_preference: Optional[str] = None


@router.get("/api/agent/config")
def get_agent_config_api():
    return mv_scout_mod.get_agent_status()


@router.post("/api/agent/config")
def update_agent_config_api(req: AgentConfigRequest):
    mv_scout_mod.save_agent_config(
        provider_mode=req.provider_mode,
        cli_tool=req.cli_tool,
        base_url=req.base_url,
        api_key=req.api_key,
        clear_api_key=req.clear_api_key,
        model=req.model,
        vision_enabled=req.vision_enabled,
        style_preference=req.style_preference,
    )
    tasks.log("已更新 MV Scout Agent 配置")
    return mv_scout_mod.get_agent_status()


class ScoutCandidatesRequest(BaseModel):
    index: Optional[int] = None
    title: str = ""
    artist: str = ""
    query: str = ""
    platform: str = "all"
    limit: int = Field(default=10, ge=1, le=20)


@router.post("/api/candidates/scout")
def scout_candidates_api(req: ScoutCandidatesRequest):
    title = req.title.strip()
    artist = req.artist.strip()
    expected_duration: Optional[float] = None

    if req.index is not None:
        songs = playlist_service.load_playlist().get("songs", [])
        if 0 <= req.index < len(songs):
            song = songs[req.index]
            title = title or str(song.get("title") or "").strip()
            artist = artist or str(song.get("artist") or "").strip()
            audio_file = playlist_service.resolve_contained_path(
                song.get("audio_path", ""), ("audio", "raw", "processed")
            )
            if audio_file is not None and audio_file.is_file():
                try:
                    dur, _bins = waveform_mod.get_waveform(str(audio_file))
                    if dur and dur > 30:
                        expected_duration = float(dur)
                except Exception:
                    pass

    if not title and not req.query.strip():
        return error_response(422, "缺少曲目名称或检索关键词")

    tasks.log(f"[MV Scout] 智能寻片 ({req.platform}): {title or req.query} - {artist}")
    result = mv_scout_mod.scout_candidates(
        title=title or req.query.strip(),
        artist=artist,
        custom_query=req.query.strip(),
        platform=req.platform if req.platform in ("all", "bilibili", "youtube") else "all",
        limit=req.limit,
        expected_duration=expected_duration,
        log_fn=tasks.log,
    )
    return {
        "status": "ok",
        "candidates": result["candidates"],
        "mode": result["mode"],
        "agent_configured": result["agent_configured"],
    }


class AnalyzeSongRequest(BaseModel):
    song_index: int = Field(ge=0)
    project_id: str | None = None
    song_id: str | None = None


def _analysis_inputs(song: dict) -> tuple:
    return tuple(song.get(field) for field in (
        "title", "artist", "album", "netease_id", "qq_music_id", "youtube_url",
        "media_source", "file_path", "audio_path", "beat_path", "lyrics_path", "bpm", "music_profile",
    ))


@router.post("/api/agent/analyze_song")
def analyze_song_api(req: AnalyzeSongRequest):
    data = playlist_service.load_playlist()
    songs = data.get("songs", [])
    if req.project_id is not None and req.project_id != playlist_service.project_id_of(data):
        return error_response(409, "项目已切换")
    index = req.song_index
    if req.song_id:
        index = next((i for i, item in enumerate(songs) if item["song_id"] == req.song_id), -1)
    if not 0 <= index < len(songs):
        return error_response(404, "目标曲目已移除或尚未保存")
    song = songs[index]
    key = playlist_service.make_song_key(song, data)
    inputs = _analysis_inputs(song)
    tasks.log(f"[Music Analyzer] 正在分析曲风与情绪: {song.get('title', '')}")
    try:
        profile, engine = music_analyzer_mod.analyze_song_music_profile(
            song,
            settings.base_dir,
            log_fn=tasks.log,
        )
    except RuntimeError as exc:
        return error_response(400, str(exc))
    profile_dict = profile.model_dump()
    with playlist_service.playlist_lock:
        latest = playlist_service.load_playlist()
        target = playlist_service.resolve_song_index(latest, index, key)
        if target is None or _analysis_inputs(latest["songs"][target]) != inputs:
            return error_response(409, "项目、曲目或分析素材已变化，请重新分析")
        playlist_service.patch_song(song["song_id"], {"music_profile": profile_dict})
    tasks.log(
        f"[Music Analyzer] 完成 ({engine}): {song.get('title', '')} → "
        f"{profile.genre or '未知'}{(' / ' + profile.subgenre) if profile.subgenre else ''}"
    )
    return {
        "status": "ok",
        "song_index": target,
        "song_id": key.song_id,
        "project_id": key.project_id,
        "music_profile": profile_dict,
        "engine": engine,
    }


@router.post("/api/agent/suggest_order")
def suggest_order_api():
    data = playlist_service.load_playlist()
    songs = data.get("songs", [])
    tasks.log(f"[Playlist Orderer] 正在生成整单排歌建议（共 {len(songs)} 首）...")
    result = playlist_orderer_mod.suggest_playlist_order(
        songs,
        settings.base_dir,
        log_fn=tasks.log,
    )
    result["project_id"] = playlist_service.project_id_of(data)
    result["base_order"] = [song["song_id"] for song in songs]
    result["ordered_ids"] = [result["base_order"][i] for i in result["ordered_indices"]]
    tasks.log(f"[Playlist Orderer] 排歌建议已生成 ({result.get('engine', '')})")
    return {"status": "ok", **result}
