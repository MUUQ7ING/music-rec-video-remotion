from __future__ import annotations

import os
import tempfile
from pathlib import Path
from typing import Optional

import yt_dlp
from fastapi import APIRouter, File, HTTPException, Query, Request, Response, UploadFile
from pydantic import BaseModel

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


@router.get("/api/candidates")
def search_candidates_api(
    query: str = Query(...),
    platform: str = Query("all"),
    limit: int = Query(12, ge=1, le=20),
):
    results = []
    tasks.log(f"检索候选方案 ({platform}): {query}")

    if platform in ("all", "bilibili"):
        try:
            bili_limit = limit if platform == "bilibili" else max(4, limit // 2)
            results.extend(bilibili_mod.search_bilibili(query, limit=bili_limit))
        except Exception as exc:
            tasks.log(f"[B站] 检索异常: {exc}")

    if platform in ("all", "youtube"):
        try:
            youtube_limit = limit if platform == "youtube" else max(4, limit // 2)
            options = {
                "quiet": True,
                "no_warnings": True,
                "extract_flat": True,
                "remote_components": ["ejs:github"],
            }
            with yt_dlp.YoutubeDL(options) as ydl:
                info = ydl.extract_info(f"ytsearch{youtube_limit}:{query}", download=False)
                for entry in info.get("entries", []):
                    video_id = entry.get("id") or ""
                    duration = entry.get("duration")
                    duration_str = (
                        f"{int(duration) // 60}:{int(duration) % 60:02d}"
                        if duration
                        else "--:--"
                    )
                    video_url = entry.get("url")
                    if not video_url or "http" not in video_url:
                        video_url = f"https://www.youtube.com/watch?v={video_id}"
                    thumbnail = (
                        f"https://i.ytimg.com/vi/{video_id}/mqdefault.jpg" if video_id else ""
                    )
                    results.append(
                        {
                            "id": video_id,
                            "title": entry.get("title", "未知标题"),
                            "uploader": entry.get("uploader", "未知作者"),
                            "duration_str": duration_str,
                            "url": video_url,
                            "thumbnail": thumbnail,
                            "platform": "youtube",
                        }
                    )
        except Exception as exc:
            tasks.log(f"[YouTube] 检索异常: {exc}")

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
    return {"configured": (settings.base_dir / download_mod.YOUTUBE_COOKIES_FILENAME).is_file()}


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

    target = settings.base_dir / download_mod.YOUTUBE_COOKIES_FILENAME
    fd, temporary = tempfile.mkstemp(prefix=".youtube-cookies-", dir=settings.base_dir)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as output:
            output.write("# Netscape HTTP Cookie File\n" + "\n".join(youtube_rows) + "\n")
            output.flush()
            os.fsync(output.fileno())
        os.replace(temporary, target)
    finally:
        Path(temporary).unlink(missing_ok=True)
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
