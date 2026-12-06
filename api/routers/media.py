from __future__ import annotations

import os

from fastapi import APIRouter, File, HTTPException, UploadFile
from fastapi.responses import FileResponse

from backend import media_upload, overlay_assets, pipeline, playlist_service
from backend import waveform as waveform_mod
from backend.errors import error_response
from backend.settings import settings
from backend.tasks import tasks

router = APIRouter()

COMPOSITION_MEDIA_FOLDERS = {"raw", "processed", "audio", "covers", "lyrics", "overlays"}


def preview_media_path(index: int, *, include_audio: bool = False) -> str:
    songs = playlist_service.load_playlist().get("songs", [])
    if index < 0 or index >= len(songs):
        raise HTTPException(status_code=404, detail="Song index out of range")
    song = songs[index]
    keys = (
        ("normalized_path", "file_path", "audio_path")
        if include_audio
        else ("normalized_path", "file_path")
    )
    allowed_dirs = ("processed", "raw", "audio") if include_audio else ("processed", "raw")
    for key in keys:
        candidate = playlist_service.resolve_contained_path(song.get(key, ""), allowed_dirs)
        if candidate is not None and candidate.is_file():
            return str(candidate)
    return ""


@router.get("/api/media/{index}")
def stream_song_media(index: int):
    path = preview_media_path(index)
    if not path:
        raise HTTPException(status_code=404, detail="Local media file not found")
    return FileResponse(path, media_type="video/mp4", headers={"Cache-Control": "no-store"})


@router.get("/api/waveform/{index}")
def song_waveform(index: int):
    try:
        path = preview_media_path(index, include_audio=True)
    except HTTPException:
        path = ""
    duration, bins = waveform_mod.get_waveform(path) if path else (0, ())
    return {"duration": duration, "bin_seconds": waveform_mod.BIN_SECONDS, "bins": bins}


@router.post("/api/upload_media/{index}")
async def upload_local_song_media(index: int, file: UploadFile = File(...)):
    file_path = await media_upload.save_upload(index, file.filename or "video.mp4", file.read)
    return {"status": "ok", "file_path": file_path}


@router.get("/api/audio/{index}")
def download_song_audio_file(index: int):
    data = playlist_service.load_playlist()
    songs = data.get("songs", [])
    if index < 0 or index >= len(songs):
        raise HTTPException(status_code=404, detail="Song index out of range")
    song = songs[index]
    audio_path = playlist_service.resolve_contained_path(
        song.get("audio_path", ""), ("audio", "raw", "processed")
    )
    if audio_path is not None and audio_path.is_file():
        return FileResponse(str(audio_path), filename=audio_path.name)
    raise HTTPException(status_code=404, detail="Local audio file not found")


@router.post("/api/overlay-assets")
async def upload_overlay_asset(file: UploadFile = File(...)):
    return await overlay_assets.save_upload(file.filename or "", file.read)


@router.get("/api/overlay-assets/{filename}")
def overlay_asset_status(filename: str):
    return {"available": overlay_assets.asset_exists(filename)}


@router.get("/api/composition-media/{folder}/{filename:path}")
def composition_media(folder: str, filename: str):
    if folder not in COMPOSITION_MEDIA_FOLDERS:
        raise HTTPException(status_code=404)
    directory = (settings.base_dir / folder).resolve()
    target = (directory / filename).resolve()
    if not target.is_relative_to(directory) or not target.is_file():
        raise HTTPException(status_code=404)
    return FileResponse(target)


@router.post("/api/analyze_visuals")
def analyze_all_visuals_api():
    if not tasks.start_exclusive(pipeline.worker_analyze_visuals, label="视觉分析 & 双语歌词"):
        return error_response(409, "当前已有后台任务在进行中")
    return {"status": "started"}
