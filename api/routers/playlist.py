from __future__ import annotations

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, ValidationError

from backend import netease as netease_mod
from backend import pipeline, playlist_service
from backend.errors import error_response
from backend.settings import settings
from backend.tasks import tasks

router = APIRouter()


@router.get("/api/playlist")
def get_playlist_api():
    data = playlist_service.load_playlist()
    for song in data.get("songs", []):
        file_path = song.get("file_path", "")
        song["has_file"] = playlist_service.file_exists(file_path)
        song["file_size_mb"] = playlist_service.file_size_mb(file_path) if song["has_file"] else 0
        song["has_cover"] = playlist_service.file_exists(song.get("cover_path", ""))
        song["has_normalized"] = playlist_service.file_exists(song.get("normalized_path", ""))
        song["has_lyrics"] = playlist_service.file_exists(song.get("lyrics_path", ""))
        audio_path = song.get("audio_path", "")
        song["has_audio"] = playlist_service.file_exists(audio_path)
        song["audio_size_mb"] = playlist_service.file_size_mb(audio_path) if song["has_audio"] else 0
    return data


class PlaylistUpdateRequest(BaseModel):
    data: dict
    cleanup_removed: bool = False


@router.post("/api/playlist")
def update_playlist_api(req: PlaylistUpdateRequest):
    deleted_files: list[str] = []
    try:
        with playlist_service.playlist_lock:
            prev_playlist = playlist_service.load_playlist()
            if req.data.get("project_id", "default") != prev_playlist.get("project_id", "default"):
                return error_response(409, "当前影片项目已切换，请刷新")
            playlist_service.save_playlist(req.data)
            if req.cleanup_removed:
                deleted_files = playlist_service.cleanup_unreferenced_song_files(
                    prev_playlist, req.data
                )
                if deleted_files:
                    tasks.log(
                        f"已清理 {len(deleted_files)} 个本地素材文件: {', '.join(deleted_files)}"
                    )
    except ValidationError as exc:
        errors = exc.errors()
        msg = (
            f"歌单数据校验失败: {errors[0].get('msg', str(exc))}"
            if errors
            else f"歌单数据校验失败: {exc}"
        )
        return error_response(422, msg)
    except Exception as exc:
        msg = f"保存歌单失败: {exc}"
        tasks.log(msg)
        return error_response(500, msg)
    return {"status": "ok", "message": "歌单已保存", "deleted_files": deleted_files}


class NeteaseImportRequest(BaseModel):
    url: str
    limit: int = 10
    append: bool = False


@router.post("/api/netease")
def import_netease_api(req: NeteaseImportRequest):
    try:
        with playlist_service.playlist_lock:
            count, name = netease_mod.import_netease_playlist(
                input_str=req.url,
                limit=req.limit,
                append=req.append,
                output_path=str(settings.playlist_file),
            )
        tasks.start_exclusive(
            pipeline.worker_preprocess, args=(False,), label="导入后自动预处理"
        )
        return {"status": "ok", "count": count, "playlist_name": name}
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
