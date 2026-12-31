from __future__ import annotations

import asyncio
from concurrent.futures import ThreadPoolExecutor
import os
import tempfile
from pathlib import Path
from typing import TYPE_CHECKING, Optional

from fastapi import APIRouter, File, HTTPException, Query, Request, Response, UploadFile
from pydantic import BaseModel, Field

if TYPE_CHECKING:
    import yt_dlp as yt_dlp

from backend import bilibili as bilibili_mod
from backend import download as download_mod
from backend import netease as netease_mod
from backend import netease_audio as netease_audio_mod
from backend import netease_auth as netease_auth_mod
from backend import music_links, qq_music
from backend.errors import error_response
from backend.settings import settings
from backend.tasks import tasks

router = APIRouter()


def _yt_dlp():
    mod = globals().get("yt_dlp")
    if mod is None:
        import importlib

        mod = importlib.import_module("yt_dlp")
        globals()["yt_dlp"] = mod
    return mod


def __getattr__(name: str):
    if name == "yt_dlp":
        return _yt_dlp()
    raise AttributeError(f"module {__name__!r} has no attribute {name!r}")


def _search_bilibili_candidates(query: str, limit: int) -> list[dict]:
    try:
        return bilibili_mod.search_bilibili(query, limit=limit)
    except Exception as exc:
        tasks.log(f"[B站] 检索异常: {exc}")
        return []


def _search_youtube_candidates(query: str, limit: int) -> list[dict]:
    try:
        return download_mod.search_youtube_candidates(
            query,
            limit=limit,
            ydl_cls=_yt_dlp().YoutubeDL,
        )
    except Exception as exc:
        tasks.log(f"[YouTube] 检索异常: {exc}")
        return []


@router.get("/api/candidates")
def search_candidates_api(
    query: str = Query(...),
    platform: str = Query("all"),
    limit: int = Query(12, ge=1, le=20),
):
    tasks.log(f"检索候选方案 ({platform}): {query}")

    if platform == "all":
        per_platform = max(4, limit // 2)
        with ThreadPoolExecutor(max_workers=2) as executor:
            bili_future = executor.submit(_search_bilibili_candidates, query, per_platform)
            yt_future = executor.submit(_search_youtube_candidates, query, per_platform)
            results = [*bili_future.result(), *yt_future.result()]
    elif platform == "bilibili":
        results = _search_bilibili_candidates(query, limit)
    elif platform == "youtube":
        results = _search_youtube_candidates(query, limit)
    else:
        results = []

    return {"status": "ok", "candidates": results}


@router.get("/api/netease/search")
def search_netease_songs_api(query: str = Query(..., max_length=160)):
    query = query.strip()
    if not query:
        return error_response(422, "请输入歌名或艺人")
    try:
        return {"songs": netease_mod.search_netease_songs(query)}
    except RuntimeError as exc:
        return error_response(502, str(exc))


@router.get("/api/qq_music/search")
def search_qq_music_api(query: str = Query(..., max_length=160)):
    query = query.strip()
    if not query:
        return error_response(422, "请输入歌名或艺人")
    try:
        return {"songs": qq_music.search_songs(query)}
    except RuntimeError as exc:
        return error_response(502, str(exc))


@router.get("/api/music/resolve")
def resolve_music_link_api(url: str = Query(..., max_length=2048)):
    try:
        return music_links.resolve_song(url.strip())
    except RuntimeError as exc:
        return error_response(502, str(exc))


@router.get("/api/netease/cover/{song_id}")
def netease_cover_api(song_id: str):
    if not song_id.isascii() or not song_id.isdecimal() or len(song_id) > 20:
        return error_response(422, "无效的网易云歌曲 ID")
    return {"cover_url": netease_mod.fetch_song_cover_url(song_id) or ""}


@router.get("/api/youtube/cookies")
def youtube_cookies_status():
    configured = (
        settings.youtube_cookies_file.is_file()
        or (settings.base_dir / download_mod.YOUTUBE_COOKIES_FILENAME).is_file()
    )
    return {"configured": configured}


def _write_youtube_cookies(target: Path, youtube_rows: list[str]) -> None:
    target.parent.mkdir(parents=True, exist_ok=True)
    fd, temporary = tempfile.mkstemp(prefix=".youtube-cookies-", dir=target.parent)
    try:
        if os.name != "nt":
            os.fchmod(fd, 0o600)
        with os.fdopen(fd, "w", encoding="utf-8") as output:
            output.write("# Netscape HTTP Cookie File\n" + "\n".join(youtube_rows) + "\n")
            output.flush()
            os.fsync(output.fileno())
        os.replace(temporary, target)
    finally:
        Path(temporary).unlink(missing_ok=True)


@router.post("/api/youtube/cookies")
async def import_youtube_cookies(request: Request, file: UploadFile = File(...)):
    origin = request.headers.get("origin")
    if origin and origin != str(request.base_url).rstrip("/"):
        raise HTTPException(status_code=403, detail="请在工作台内导入")
    payload = await file.read(1024 * 1024 + 1)
    if len(payload) > 1024 * 1024:
        raise HTTPException(status_code=413, detail="Cookie 文件过大")
    try:
        lines = payload.decode("utf-8-sig").splitlines()
    except UnicodeDecodeError as error:
        raise HTTPException(status_code=422, detail="请选择 Netscape 格式的 cookies.txt") from error
    if not lines or lines[0] not in {"# Netscape HTTP Cookie File", "# HTTP Cookie File"}:
        raise HTTPException(status_code=422, detail="请选择 Netscape 格式的 cookies.txt")
    youtube_rows = []
    for line in lines[1:]:
        parts = line.split("\t")
        domain = parts[0].removeprefix("#HttpOnly_").lstrip(".").lower()
        if len(parts) == 7 and (domain == "youtube.com" or domain.endswith(".youtube.com")):
            youtube_rows.append(line)
    if not youtube_rows:
        raise HTTPException(status_code=422, detail="文件中没有 YouTube cookies")

    target = settings.youtube_cookies_file
    await asyncio.to_thread(_write_youtube_cookies, target, youtube_rows)
    return {"configured": True}


@router.get("/api/bilibili/status")
def bilibili_login_status_api():
    return bilibili_mod.get_bilibili_login_status(str(settings.bili_cookies_file))


@router.post("/api/bilibili/qr/generate")
def bilibili_qr_generate_api():
    try:
        return bilibili_mod.generate_bilibili_qr()
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc


@router.get("/api/bilibili/qr/poll")
def bilibili_qr_poll_api(qrcode_key: str = Query(...)):
    try:
        result = bilibili_mod.poll_bilibili_qr(qrcode_key, str(settings.bili_cookies_file))
        if result.get("status") == "success":
            user = result.get("user") or {}
            vip_tag = f" ({user.get('vip_label') or '大会员'})" if user.get("is_vip") else ""
            tasks.log(f"B站扫码登录成功: {user.get('uname', '')}{vip_tag}")
        return result
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc


@router.post("/api/bilibili/logout")
def bilibili_logout_api():
    bilibili_mod.clear_bilibili_cookies(str(settings.bili_cookies_file))
    tasks.log("已退出 B 站登录并删除本地 cookies.txt")
    return {"status": "ok"}


@router.get("/api/netease/auth/status")
def netease_login_status_api():
    return netease_auth_mod.get_netease_login_status()


@router.post("/api/netease/auth/qr/generate")
def netease_qr_generate_api():
    try:
        return netease_auth_mod.generate_netease_qr()
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc


@router.get("/api/netease/auth/qr/poll")
def netease_qr_poll_api(response: Response, unikey: str = Query(...)):
    response.headers["Cache-Control"] = "no-store"
    try:
        result = netease_auth_mod.poll_netease_qr(unikey)
        if result.get("status") == "success":
            user = result.get("user") or {}
            vip_tag = f" ({user.get('vip_label')})" if user.get("vip_label") else ""
            tasks.log(f"网易云扫码登录成功: {user.get('nickname', '')}{vip_tag}")
        elif result.get("status") == "error":
            tasks.log(f"网易云扫码登录失败: {result['message']}")
        return result
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc


@router.post("/api/netease/auth/logout")
def netease_logout_api():
    netease_auth_mod.clear_netease_cookies()
    tasks.log("已退出网易云账号登录")
    return {"status": "ok"}


class NeteaseAudioConfigRequest(BaseModel):
    api_url: Optional[str] = None
    api_key: Optional[str] = None
    default_quality: Optional[str] = None
    source_priority: Optional[str] = None
    script_text: Optional[str] = None


@router.get("/api/netease_audio/config")
def get_netease_audio_config_api():
    return netease_audio_mod.get_music_source_status()


@router.post("/api/netease_audio/config")
def update_netease_audio_config_api(req: NeteaseAudioConfigRequest):
    api_url = req.api_url
    api_key = req.api_key
    if req.script_text and req.script_text.strip():
        parsed = netease_audio_mod.parse_lx_script_text(req.script_text)
        if not parsed.get("api_url") and not parsed.get("api_key"):
            raise HTTPException(
                status_code=400, detail="未能从脚本文本中解析出 API_URL 或 API_KEY"
            )
        api_url = parsed.get("api_url") or api_url
        api_key = parsed.get("api_key") or api_key

    netease_audio_mod.save_music_source_config(
        api_url=api_url,
        api_key=api_key,
        default_quality=req.default_quality,
        source_priority=req.source_priority,
    )
    tasks.log("已更新网易云音源配置")
    return netease_audio_mod.get_music_source_status()
