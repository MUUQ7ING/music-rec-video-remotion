from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from backend import pipeline, playlist_service, schema
from backend.errors import error_response
from backend.settings import settings
from backend.tasks import tasks

router = APIRouter()


class DownloadSingleRequest(BaseModel):
    index: int
    force: bool = True
    quality: str = "1080"


@router.post("/api/download_single")
def download_single_api(req: DownloadSingleRequest):
    data = playlist_service.load_playlist()
    songs = data.get("songs", [])
    if not (0 <= req.index < len(songs)):
        raise HTTPException(status_code=400, detail="无效的歌曲序号")
    target_song = songs[req.index]
    title = target_song.get("title", f"#{req.index + 1}")
    queue_count = tasks.enqueue(
        f"下载 MV - {title}",
        pipeline.worker_download_single,
        req.index,
        req.force,
        req.quality,
        playlist_service.make_song_key(target_song),
    )
    return {
        "status": "queued",
        "message": f"已加入下载队列: {title}",
        "queue_count": queue_count,
    }


class DownloadAllRequest(BaseModel):
    force: bool = False
    quality: str = "1080"


@router.post("/api/download_all")
def download_all_api(req: DownloadAllRequest):
    if not tasks.start_exclusive(
        pipeline.worker_download_all, args=(req.force, req.quality), label="全量下载"
    ):
        return error_response(400, "当前已有任务在进行中")
    return {"status": "started", "message": "已在后台启动全量下载"}


class NeteaseAudioSingleRequest(BaseModel):
    index: int
    mode: str = "video"
    quality: Optional[str] = None
    force: bool = True


@router.post("/api/netease_audio/download_single")
def netease_audio_download_single_api(req: NeteaseAudioSingleRequest):
    playlist = schema.load_playlist(settings.playlist_file)
    if not (0 <= req.index < len(playlist.songs)):
        raise HTTPException(status_code=400, detail="无效的歌曲序号")
    mode = "audio" if req.mode == "audio" else "video"
    target_song = playlist.songs[req.index]
    label = f"网易云{'纯音频' if mode == 'audio' else '封面合成'} - {target_song.title}"
    queue_count = tasks.enqueue(
        label,
        pipeline.worker_netease_audio_single,
        req.index,
        mode,
        req.quality,
        req.force,
        playlist_service.make_song_key(target_song),
    )
    return {"status": "queued", "message": f"已加入队列: {label}", "queue_count": queue_count}


class NeteaseAudioBatchRequest(BaseModel):
    mode: str = "video"
    quality: Optional[str] = None
    force: bool = False
    missing_only: bool = False


@router.post("/api/netease_audio/download_all")
def netease_audio_download_all_api(req: NeteaseAudioBatchRequest):
    mode = "audio" if req.mode == "audio" else "video"
    if not tasks.start_exclusive(
        pipeline.worker_netease_audio_batch,
        args=(mode, req.quality, req.force, req.missing_only),
        label="网易云批量任务",
    ):
        return error_response(400, "当前已有任务在进行中")
    return {"status": "started", "message": "已在后台启动网易云批量下载"}


class PreprocessRequest(BaseModel):
    force: bool = False


@router.post("/api/preprocess")
def preprocess_api(req: PreprocessRequest):
    if not tasks.start_exclusive(
        pipeline.worker_preprocess, args=(req.force,), label="素材预处理"
    ):
        return error_response(400, "当前已有任务在进行中")
    return {"status": "started", "message": "已在后台启动预处理"}
