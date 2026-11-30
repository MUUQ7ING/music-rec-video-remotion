from __future__ import annotations

import hashlib
import os
import tempfile
from pathlib import Path
from typing import Awaitable, Callable

from backend import download as download_mod
from backend import playlist_service, preprocess, schema, source_media
from backend.errors import ApiError
from backend.settings import settings
from backend.tasks import tasks


async def save_upload(index: int, filename: str, read: Callable[[int], Awaitable[bytes]]) -> str:
    playlist = schema.load_playlist(settings.playlist_file)
    if not 0 <= index < len(playlist.songs):
        raise ApiError(404, "Song index out of range")

    song_key = playlist_service.make_song_key(playlist.songs[index])
    raw_dir = settings.raw_dir
    raw_dir.mkdir(parents=True, exist_ok=True)
    extension = Path(filename).suffix.lower() or ".mp4"

    with tempfile.TemporaryDirectory(prefix=".upload-", dir=raw_dir) as temporary:
        staged = Path(temporary) / "video"
        digest = hashlib.sha256()
        with staged.open("wb") as handle:
            while chunk := await read(1024 * 1024):
                handle.write(chunk)
                digest.update(chunk)
            handle.flush()
            os.fsync(handle.fileno())

        with playlist_service.playlist_lock:
            latest = schema.load_playlist(settings.playlist_file)
            target = playlist_service.resolve_song_index(latest.songs, index, song_key)
            if getattr(latest, "project_id", "default") != getattr(playlist, "project_id", "default") or target is None:
                raise ApiError(409, "目标曲目已移除或切换，请刷新后重新上传")

            song = latest.songs[target]
            identity = f"{download_mod.song_media_stem(song)}:{digest.hexdigest()}"
            stem = download_mod.media_stem(song.title, song.artist, identity)
            destination = raw_dir / f"{stem}_local{extension}"
            source_media.remember_media(song)
            song.file_path = destination.relative_to(settings.base_dir).as_posix()
            stale = settings.processed_dir / preprocess.normalized_video_name(song)
            stale.unlink(missing_ok=True)
            staged.replace(destination)
            song.normalized_path = ""
            song.media_source = "local"
            source_media.remember_media(song, "local")
            schema.save_playlist(latest, settings.playlist_file)

    tasks.log(f"已导入本地视频 [{song.title}]: {song.file_path}")
    return song.file_path
