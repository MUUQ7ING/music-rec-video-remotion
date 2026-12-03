from __future__ import annotations

import base64
import hashlib
import json
import os
import secrets
import string
import tempfile
from pathlib import Path
from typing import Callable
from urllib.parse import urlencode

import requests
from Cryptodome.Cipher import AES
from Cryptodome.Util.Padding import pad

from backend.settings import settings

WEAPI_PRESET_KEY = b"0CoJUm6Qyw8W8jud"
WEAPI_IV = b"0102030405060708"
WEAPI_PUBKEY = 0x10001
WEAPI_MODULUS = int(
    "00e0b509f6259df8642dbc35662901477df22677ec152b5ff68ace615bb7b72515"
    "2b3ab17a876aea8a5aa76d2e417629ec4ee341f56135fccf695280104e0312ecbd"
    "a92557c93870114af6c9d05c4f7f0c3685b7a46bee255932575cce10b424d813cf"
    "e4875d3e82047b97ddef52741d546b8e289dc6935b3ece0462db0a22b8e7",
    16,
)
EAPI_KEY = b"e82ckenh8dichen8"

WEAPI_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
        "AppleWebKit/537.36 (KHTML, like Gecko) "
        "Chrome/124.0.0.0 Safari/537.36"
    ),
    "Referer": "https://music.163.com/",
    "Origin": "https://music.163.com",
    "Content-Type": "application/x-www-form-urlencoded",
}

EAPI_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
        "AppleWebKit/537.36 (KHTML, like Gecko) "
        "NeteaseMusic/3.0.10.2202"
    ),
    "Referer": "https://music.163.com/",
    "Content-Type": "application/x-www-form-urlencoded",
}

QUALITY_TO_LEVEL = {
    "master": "jymaster",
    "atmos": "sky",
    "hires": "hires",
    "flac24bit": "lossless",
    "flac": "lossless",
    "320k": "exhigh",
    "128k": "standard",
}

LEVEL_TO_QUALITY = {
    "jymaster": "master",
    "sky": "atmos",
    "hires": "hires",
    "lossless": "flac",
    "exhigh": "320k",
    "standard": "128k",
}

_ALPHABET = string.ascii_letters + string.digits


def _aes_cbc_b64(text: bytes, key: bytes) -> bytes:
    cipher = AES.new(key, AES.MODE_CBC, WEAPI_IV)
    return base64.b64encode(cipher.encrypt(pad(text, AES.block_size)))


def _rsa_encrypt(secret_key: bytes) -> str:
    reversed_key = secret_key[::-1]
    rs = pow(int.from_bytes(reversed_key, "big"), WEAPI_PUBKEY, WEAPI_MODULUS)
    return format(rs, "x").zfill(256)


def weapi_encrypt(payload: dict) -> dict[str, str]:
    raw = json.dumps(payload, separators=(",", ":")).encode("utf-8")
    sec_key = "".join(secrets.choice(_ALPHABET) for _ in range(16)).encode("ascii")
    first = _aes_cbc_b64(raw, WEAPI_PRESET_KEY)
    params = _aes_cbc_b64(first, sec_key).decode("ascii")
    enc_sec_key = _rsa_encrypt(sec_key)
    return {"params": params, "encSecKey": enc_sec_key}


def eapi_encrypt(api_path: str, payload: dict) -> dict[str, str]:
    text = json.dumps(payload, separators=(",", ":"))
    message = f"nobody{api_path}use{text}md5forencrypt"
    digest = hashlib.md5(message.encode("utf-8")).hexdigest()
    data = f"{api_path}-36cd479b6b5-{text}-36cd479b6b5-{digest}".encode("utf-8")
    cipher = AES.new(EAPI_KEY, AES.MODE_ECB)
    encrypted = cipher.encrypt(pad(data, AES.block_size)).hex().upper()
    return {"params": encrypted}


def _cookies_path(path: str | Path | None = None) -> Path:
    return Path(path) if path is not None else settings.netease_cookies_file


def load_netease_cookies(path: str | Path | None = None) -> dict[str, str]:
    target = _cookies_path(path)
    if not target.is_file():
        return {}
    try:
        raw = json.loads(target.read_text(encoding="utf-8"))
        if isinstance(raw, dict):
            return {str(k): str(v) for k, v in raw.items() if v}
    except Exception:
        pass
    return {}


def save_netease_cookies(cookies: dict[str, str], path: str | Path | None = None) -> Path:
    target = _cookies_path(path)
    cleaned = {str(k): str(v) for k, v in cookies.items() if k and v}
    payload = json.dumps(cleaned, ensure_ascii=False, indent=2) + "\n"
    target.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_name = tempfile.mkstemp(prefix=".netease-cookies-", dir=str(target.parent))
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            handle.write(payload)
            handle.flush()
            os.fsync(handle.fileno())
        os.chmod(tmp_name, 0o600)
        os.replace(tmp_name, target)
    finally:
        Path(tmp_name).unlink(missing_ok=True)
    return target


def clear_netease_cookies(path: str | Path | None = None) -> None:
    _cookies_path(path).unlink(missing_ok=True)


def is_netease_logged_in(path: str | Path | None = None) -> bool:
    return bool(load_netease_cookies(path).get("MUSIC_U"))


def _vip_label(vip_type: int) -> str:
    if vip_type >= 11:
        return "黑胶 VIP"
    if vip_type > 0:
        return "网易云 VIP"
    return ""


def generate_netease_qr() -> dict:
    resp = requests.post(
        "https://interface3.music.163.com/eapi/login/qrcode/unikey",
        headers=EAPI_HEADERS,
        data=eapi_encrypt("/api/login/qrcode/unikey", {"type": 3}),
        timeout=12,
    )
    body = resp.json()
    unikey = str(body.get("unikey") or "").strip()
    if body.get("code") != 200 or not unikey:
        raise RuntimeError(f"生成网易云二维码失败: {body.get('message') or body.get('code')}")
    return {
        "unikey": unikey,
        "qr_url": f"https://music.163.com/login?{urlencode({'codekey': unikey})}",
    }


def _get_netease_login_status(cookies: dict[str, str]) -> dict:
    empty = {
        "logged_in": False,
        "nickname": "",
        "user_id": 0,
        "vip_type": 0,
        "vip_label": "",
    }
    if not cookies.get("MUSIC_U"):
        return empty
    resp = requests.post(
        "https://music.163.com/weapi/w/nuser/account/get",
        headers=WEAPI_HEADERS,
        cookies=cookies,
        data=weapi_encrypt({}),
        timeout=10,
    )
    body = resp.json()
    account = body.get("account") or {}
    profile = body.get("profile") or {}
    if body.get("code") != 200 or not profile:
        return empty
    vip_type = int(account.get("vipType") or profile.get("vipType") or 0)
    return {
        "logged_in": True,
        "nickname": str(profile.get("nickname") or "网易云用户"),
        "user_id": int(profile.get("userId") or account.get("id") or 0),
        "vip_type": vip_type,
        "vip_label": _vip_label(vip_type),
    }


def get_netease_login_status(path: str | Path | None = None) -> dict:
    try:
        return _get_netease_login_status(load_netease_cookies(path))
    except (requests.RequestException, ValueError):
        return {
            "logged_in": True,
            "nickname": "网易云用户",
            "user_id": 0,
            "vip_type": 0,
            "vip_label": "",
        }


def poll_netease_qr(unikey: str, path: str | Path | None = None) -> dict:
    resp = requests.post(
        "https://interface3.music.163.com/eapi/login/qrcode/client/login",
        headers=EAPI_HEADERS,
        data=eapi_encrypt("/api/login/qrcode/client/login", {"key": unikey, "type": 3}),
        timeout=12,
    )
    body = resp.json()
    code = int(body.get("code") or 0)
    if code == 800:
        return {"status": "expired", "message": "二维码已过期，请刷新"}
    if code == 801:
        return {"status": "waiting", "message": "请使用网易云音乐 App 扫码"}
    if code == 802:
        return {"status": "scanned", "message": "已扫码，请在手机端确认登录"}
    if code == 803:
        cookies = resp.cookies.get_dict()
        if not cookies.get("MUSIC_U"):
            return {"status": "error", "message": "手机已确认，但网易云未返回登录凭据，请刷新二维码后重试"}
        try:
            user = _get_netease_login_status(cookies)
        except (requests.RequestException, ValueError):
            return {"status": "error", "message": "手机已确认，暂时无法验证网易云账号，请刷新二维码后重试"}
        if not user["logged_in"]:
            return {"status": "error", "message": "手机已确认，但网易云未验证该登录会话，请刷新二维码后重试"}
        save_netease_cookies(cookies, path)
        return {"status": "success", "message": "登录成功", "user": user}
    return {
        "status": "error",
        "message": str(body.get("message") or f"扫码状态异常 ({code})"),
    }


def _level_candidates(quality: str, auto_fallback: bool) -> list[str]:
    ordered = ["jymaster", "sky", "hires", "lossless", "exhigh", "standard"]
    start_level = QUALITY_TO_LEVEL.get((quality or "flac").strip().lower(), "lossless")
    if not auto_fallback:
        return [start_level]
    idx = ordered.index(start_level)
    return ordered[idx:]


def fetch_netease_account_audio_url(
    song_id: int | str,
    quality: str = "flac",
    auto_fallback: bool = True,
    path: str | Path | None = None,
    log_fn: Callable[[str], None] | None = None,
) -> tuple[str, str]:
    log = log_fn or print
    cookies = load_netease_cookies(path)
    if not cookies.get("MUSIC_U"):
        raise RuntimeError("尚未登录网易云账号")

    req_cookies = {
        "os": "pc",
        "appver": "3.0.10.2202",
        **cookies,
    }
    api_path = "/api/song/enhance/player/url/v1"
    endpoint = "https://interface3.music.163.com/eapi/song/enhance/player/url/v1"
    last_error = "网易云账号未能获取该曲目音频直链"
    levels = _level_candidates(quality, auto_fallback)

    for level in levels:
        payload = {
            "ids": f"[{int(song_id)}]",
            "level": level,
            "encodeType": "flac",
        }
        try:
            resp = requests.post(
                endpoint,
                headers=EAPI_HEADERS,
                cookies=req_cookies,
                data=eapi_encrypt(api_path, payload),
                timeout=20,
            )
            body = resp.json()
        except Exception as err:
            last_error = f"网易云官方接口请求失败: {err}"
            break

        if int(body.get("code") or 0) != 200:
            last_error = f"网易云官方接口返回异常 (code={body.get('code')})"
            break

        items = body.get("data") or []
        item = items[0] if items else {}
        url = str(item.get("url") or "").strip()
        if not url:
            last_error = "该曲目在当前网易云账号下无版权或不可用"
            if auto_fallback and level != levels[-1]:
                continue
            break

        if item.get("freeTrialInfo"):
            raise RuntimeError("该曲目在当前网易云账号下仅支持 30 秒试听（需要对应 VIP 或数字专辑）")

        actual_level = str(item.get("level") or level).strip().lower()
        actual_quality = LEVEL_TO_QUALITY.get(actual_level, quality)
        if actual_quality != quality:
            log(f"[网易云账号] 实际获取音质: {actual_quality.upper()}")
        return url, actual_quality

    raise RuntimeError(last_error)
