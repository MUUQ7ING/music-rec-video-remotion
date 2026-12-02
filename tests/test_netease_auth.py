from __future__ import annotations

from types import SimpleNamespace

import pytest

from backend import netease_audio as netease_audio_mod
from backend import netease_auth as netease_auth_mod
from backend import schema as schema_mod
from backend.settings import settings


class _FakeResp:
    def __init__(self, payload: dict, cookies: dict[str, str] | None = None):
        self._payload = payload
        self.cookies = cookies or {}

    def json(self):
        return self._payload


def test_crypto_helpers_return_expected_fields():
    weapi = netease_auth_mod.weapi_encrypt({"type": 1})
    assert weapi["params"]
    assert len(weapi["encSecKey"]) == 256

    eapi = netease_auth_mod.eapi_encrypt("/api/song/enhance/player/url/v1", {"ids": "[123]"})
    assert eapi["params"]
    assert eapi["params"] == eapi["params"].upper()


def test_netease_qr_login_and_logout_endpoints(client, isolated_env, monkeypatch):
    assert client.get("/api/netease/auth/status").json()["logged_in"] is False

    def fake_post(url, **kwargs):
        if "qrcode/unikey" in url:
            return _FakeResp({"code": 200, "unikey": "test-key-123"})
        if "qrcode/client/login" in url:
            return _FakeResp({"code": 803}, cookies={"MUSIC_U": "secret-token", "__csrf": "abc"})
        if "nuser/account/get" in url:
            return _FakeResp({
                "code": 200,
                "account": {"id": 42, "vipType": 11},
                "profile": {"userId": 42, "nickname": "TestUser", "vipType": 11},
            })
        raise AssertionError(f"unexpected url {url}")

    monkeypatch.setattr(netease_auth_mod.requests, "post", fake_post)

    gen = client.post("/api/netease/auth/qr/generate")
    assert gen.status_code == 200
    assert gen.json() == {
        "unikey": "test-key-123",
        "qr_url": "https://music.163.com/login?codekey=test-key-123",
    }

    poll = client.get("/api/netease/auth/qr/poll", params={"unikey": "test-key-123"})
    assert poll.status_code == 200
    body = poll.json()
    assert body["status"] == "success"
    assert body["user"]["logged_in"] is True
    assert body["user"]["nickname"] == "TestUser"
    assert body["user"]["vip_label"] == "黑胶 VIP"
    assert settings.netease_cookies_file.is_file()

    cfg = client.get("/api/netease_audio/config").json()
    assert cfg["configured"] is True
    assert cfg["netease_logged_in"] is True

    out = client.post("/api/netease/auth/logout")
    assert out.status_code == 200
    assert not settings.netease_cookies_file.exists()
    assert client.get("/api/netease/auth/status").json()["logged_in"] is False


def test_fetch_audio_url_prefers_netease_and_falls_back_on_trial(isolated_env, monkeypatch):
    netease_auth_mod.save_netease_cookies({"MUSIC_U": "tok"})

    def fake_eapi_post(url, **kwargs):
        return _FakeResp({
            "code": 200,
            "data": [{
                "url": "https://m7.music.126.net/trial.mp3",
                "level": "standard",
                "freeTrialInfo": {"start": 0, "end": 30},
            }],
        })

    def fake_lx_post(url, **kwargs):
        return _FakeResp({"code": 200, "url": "https://lx.example/full.flac"})

    monkeypatch.setattr(netease_auth_mod.requests, "post", fake_eapi_post)
    monkeypatch.setattr(netease_audio_mod.requests, "post", fake_lx_post)

    url, actual_q = netease_audio_mod.fetch_netease_audio_url(
        song_id=186016,
        quality="flac",
        config={"api_url": "https://lx.example", "api_key": "k", "source_priority": "netease_first"},
        log_fn=lambda _msg: None,
    )
    assert url == "https://lx.example/full.flac"
    assert actual_q == "flac"


def test_fetch_audio_url_uses_netease_account_directly(isolated_env, monkeypatch):
    netease_auth_mod.save_netease_cookies({"MUSIC_U": "tok"})

    def fake_eapi_post(url, **kwargs):
        return _FakeResp({
            "code": 200,
            "data": [{
                "url": "https://m8.music.126.net/lossless.flac",
                "level": "lossless",
                "freeTrialInfo": None,
            }],
        })

    monkeypatch.setattr(netease_auth_mod.requests, "post", fake_eapi_post)

    url, actual_q = netease_audio_mod.fetch_netease_audio_url(
        song_id=186016,
        quality="flac",
        config={"api_url": "", "api_key": "", "source_priority": "netease_first"},
        log_fn=lambda _msg: None,
    )
    assert url == "https://m8.music.126.net/lossless.flac"
    assert actual_q == "flac"


def test_download_qq_binding_uses_lx_tx_even_with_legacy_netease_id(tmp_path, monkeypatch):
    cfg = {"api_url": "https://lx.example", "api_key": "key", "default_quality": "master"}
    monkeypatch.setattr(netease_audio_mod, "load_music_source_config", lambda: cfg)

    def request_url(url, **kwargs):
        assert url == "https://lx.example/music/url"
        assert kwargs["json"] == {"source": "tx", "musicId": "QQMid123", "quality": "flac24bit"}
        return _FakeResp({"code": 200, "url": "https://audio.example/song.mp3"})

    stream = netease_audio_mod.requests.Response()
    stream.status_code = 200
    stream.url = "https://audio.example/song.mp3"
    stream._content = b"ID3" + b"\x00" * 8192
    stream._content_consumed = True
    monkeypatch.setattr(netease_audio_mod.requests, "post", request_url)
    monkeypatch.setattr(netease_audio_mod.requests, "get", lambda *args, **kwargs: stream)

    song = schema_mod.SongItem(title="Song", artist="Artist", netease_id="1001", qq_music_id="QQMid123")
    result = netease_audio_mod.download_netease_for_song(song, base_dir=tmp_path, mode="audio")
    assert result["song_id"] == "QQMid123"
    assert result["audio_path"] == song.audio_path
    assert (tmp_path / song.audio_path).read_bytes().startswith(b"ID3")
