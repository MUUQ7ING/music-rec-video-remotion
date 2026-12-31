from __future__ import annotations

import asyncio
import hashlib
import os
import tempfile
from pathlib import Path
from typing import Awaitable, Callable

from backend import beatmap as beatmap_mod
from backend import download as download_mod
from backend import playlist_service, preprocess, schema, source_media
from backend.errors import ApiError
from backend.settings import settings
from backend.tasks import tasks


def _prepare_upload(index: int) -> tuple[str, playlist_service.SongKey, Path]:
    playlist = schema.load_playlist(settings.playlist_file)
    if not 0 <= index < len(playlist.songs):
        raise ApiError(404, "Song index out of range")
    song_key = playlist_service.make_song_key(playlist.songs[index], playlist)
    raw_dir = settings.raw_dir
    raw_dir.mkdir(parents=True, exist_ok=True)
    return getattr(playlist, "project_id", "default"), song_key, raw_dir


def _write_chunk(handle, chunk: bytes, digest: hashlib._Hash) -> None:
    handle.write(chunk)
    digest.update(chunk)


def _flush_and_sync(handle) -> None:
    handle.flush()
    os.fsync(handle.fileno())


def _commit_upload(
    index: int,
    expected_project_id: str,
    song_key: playlist_service.SongKey,
    raw_dir: Path,
    staged: Path,
    extension: str,
    digest_hex: str,
) -> tuple[str, str, playlist_service.SongKey]:
    with playlist_service.playlist_lock:
        latest = schema.load_playlist(settings.playlist_file)
        target = playlist_service.resolve_song_index(latest, index, song_key)
        if getattr(latest, "project_id", "default") != expected_project_id or target is None:
            raise ApiError(409, "目标曲目已移除或切换，请刷新后重新上传")

        song = latest.songs[target]
        identity = f"{download_mod.song_media_stem(song)}:{digest_hex}"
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
        return song.title, song.file_path, playlist_service.make_song_key(song, latest)


def _analyze_uploaded_beats(
    index: int,
    expected_project_id: str,
    song_key: playlist_service.SongKey,
) -> None:
    try:
        latest = schema.load_playlist(settings.playlist_file)
        if getattr(latest, "project_id", "default") != expected_project_id:
            return
        target = playlist_service.resolve_song_index(latest, index, song_key)
        if target is None:
            return
        song = latest.songs[target]
        beatmap_mod.analyze_song_beats(song, settings.base_dir, force=False, log_fn=tasks.log)
        if not song.beat_path:
            return
        with playlist_service.playlist_lock:
            refreshed = schema.load_playlist(settings.playlist_file)
            if getattr(refreshed, "project_id", "default") != expected_project_id:
                return
            save_idx = playlist_service.resolve_song_index(refreshed, target, song_key)
            if save_idx is None:
                return
            refreshed_song = refreshed.songs[save_idx]
            refreshed_song.beat_path = song.beat_path
            if song.bpm is not None and refreshed_song.bpm is None:
                refreshed_song.bpm = song.bpm
            schema.save_playlist(refreshed, settings.playlist_file)
    except Exception as exc:
        tasks.log(f"本地上传节拍分析失败: {exc}")


async def save_upload(index: int, filename: str, read: Callable[[int], Awaitable[bytes]]) -> str:
    expected_project_id, song_key, raw_dir = await asyncio.to_thread(_prepare_upload, index)
    extension = Path(filename).suffix.lower() or ".mp4"

    with tempfile.TemporaryDirectory(prefix=".upload-", dir=raw_dir) as temporary:
        staged = Path(temporary) / "video"
        digest = hashlib.sha256()
        with staged.open("wb") as handle:
            while chunk := await read(1024 * 1024):
                await asyncio.to_thread(_write_chunk, handle, chunk, digest)
            await asyncio.to_thread(_flush_and_sync, handle)

        song_title, file_path, song_key = await asyncio.to_thread(
            _commit_upload,
            index,
            expected_project_id,
            song_key,
            raw_dir,
            staged,
            extension,
            digest.hexdigest(),
        )

    await asyncio.to_thread(_analyze_uploaded_beats, index, expected_project_id, song_key)
    tasks.log(f"已导入本地视频 [{song_title}]: {file_path}")
    return file_path
