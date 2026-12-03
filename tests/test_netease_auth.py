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
        self.cookies = netease_auth_mod.requests.cookies.cookiejar_from_dict(cookies or {})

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

    polls = iter([802, 803])

    def fake_post(url, **kwargs):
        if "qrcode/unikey" in url:
            assert url == "https://interface3.music.163.com/eapi/login/qrcode/unikey"
            return _FakeResp({"code": 200, "unikey": "test-key-123"})
        if "qrcode/client/login" in url:
            assert url == "https://interface3.music.163.com/eapi/login/qrcode/client/login"
            code = next(polls)
            cookies = {"MUSIC_U": "secret-token", "__csrf": "abc"} if code == 803 else {}
            return _FakeResp({"code": code}, cookies=cookies)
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

    scanned = client.get("/api/netease/auth/qr/poll", params={"unikey": "test-key-123"})
    assert scanned.json()["status"] == "scanned"
    assert not settings.netease_cookies_file.exists()
    poll = client.get("/api/netease/auth/qr/poll", params={"unikey": "test-key-123"})
    assert poll.status_code == 200
    assert poll.headers["cache-control"] == "no-store"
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


def test_qr_confirmation_without_credentials_does_not_report_success(client, isolated_env, monkeypatch):
    monkeypatch.setattr(netease_auth_mod.requests, "post", lambda *args, **kwargs: _FakeResp({"code": 803}))
    result = client.get("/api/netease/auth/qr/poll", params={"unikey": "missing-key"})
    assert result.json()["status"] == "error"
    assert "未返回登录凭据" in result.json()["message"]
    assert not settings.netease_cookies_file.exists()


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


@pytest.mark.parametrize("logged_in", [False, True])
def test_disabled_lx_endpoint_skips_quality_retries_and_uses_account_if_available(isolated_env, monkeypatch, logged_in):
    if logged_in:
        netease_auth_mod.save_netease_cookies({"MUSIC_U": "tok"})
    requests = []
    logs = []

    def fake_lx_post(url, **kwargs):
        requests.append(kwargs["json"]["quality"])
        return _FakeResp({"code": 403, "message": "外部接口已停用，请使用官方客户端"})

    monkeypatch.setattr(netease_audio_mod.requests, "post", fake_lx_post)
    monkeypatch.setattr(
        netease_auth_mod, "fetch_netease_account_audio_url", lambda **kwargs: ("https://m8.music.126.net/full.flac", "flac")
    )
    cfg = {"api_url": "https://lx.example", "api_key": "k", "source_priority": "lx_first"}

    if logged_in:
        assert netease_audio_mod.fetch_netease_audio_url(186016, "flac", config=cfg, log_fn=logs.append) == (
            "https://m8.music.126.net/full.flac", "flac"
        )
        assert any("回退至 网易云账号" in log for log in logs)
    else:
        with pytest.raises(RuntimeError, match="LX 自定义音源已停用外部接口.*扫码登录"):
            netease_audio_mod.fetch_netease_audio_url(186016, "flac", config=cfg, log_fn=logs.append)
    assert requests == ["flac"]
    assert all("降级音质" not in log for log in logs)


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


def test_fetch_playlist_hydrates_truncated_tracks_beyond_ten(monkeypatch, tmp_path):
    import json
    from backend import netease as netease_mod

    monkeypatch.setattr(netease_mod.netease_auth_mod, "load_netease_cookies", lambda: {})
    all_ids = [{"id": 1000 + i} for i in range(65)]
    initial_tracks = [
        {"id": 1000 + i, "name": f"Track {i}", "ar": [{"name": f"Artist {i}"}], "al": {"name": "Alb", "picUrl": ""}, "dt": 180000}
        for i in range(10)
    ]

    def fake_post(url, data=None, **kwargs):
        if "v6/playlist/detail" in url:
            return _FakeResp({"code": 200, "playlist": {"name": "65 Songs", "tracks": initial_tracks, "trackIds": all_ids}})
        if "v3/song/detail" in url:
            req_ids = [item["id"] for item in json.loads(data["c"])]
            return _FakeResp({
                "code": 200,
                "songs": [
                    {"id": tid, "name": f"Track {tid - 1000}", "ar": [{"name": f"Artist {tid - 1000}"}], "al": {"name": "Alb", "picUrl": "https://img/a.jpg"}, "dt": 210000}
                    for tid in req_ids
                ],
            })
        raise AssertionError(f"unexpected url: {url}")

    monkeypatch.setattr(netease_mod.requests, "post", fake_post)

    target = tmp_path / "playlist.json"
    assert netease_mod.import_netease_playlist("999999", output_path=target) == (65, "65 Songs")
    songs = json.loads(target.read_text(encoding="utf-8"))["songs"]
    assert len(songs) == 65
    assert songs[0]["title"] == "Track 0"
    assert songs[64]["title"] == "Track 64"
    assert songs[64]["artist"] == "Artist 64"
    assert songs[64]["album"] == "Alb"

    assert netease_mod.import_netease_playlist("999999", limit=10, output_path=target) == (10, "65 Songs")
