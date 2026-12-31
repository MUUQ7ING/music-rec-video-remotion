from __future__ import annotations

import io
import json
import shutil
from pathlib import Path

from PIL import Image

from backend import beatmap as beatmap_mod
from backend import bilibili as bilibili_mod
from backend import download as download_mod
from backend import lyrics as lyrics_mod
from backend import mv_scout as mv_scout_mod
from backend import pipeline
from backend import preprocess as preprocess_mod
from backend import analyze_visuals as visuals_mod
from backend.schema import load_playlist
from backend.settings import settings

FIXTURE_MEDIA_DIR = Path(__file__).resolve().parent / "fixtures" / "media"


def _jpeg_bytes(color: tuple[int, int, int]) -> bytes:
    im = Image.new("RGB", (160, 90), color)
    buf = io.BytesIO()
    im.save(buf, format="JPEG")
    return buf.getvalue()


def test_agent_config_roundtrip_masking_and_ollama_keyless(client, isolated_env):
    r0 = client.get("/api/agent/config")
    assert r0.status_code == 200
    assert r0.json()["configured"] is False

    r1 = client.post(
        "/api/agent/config",
        json={
            "base_url": "https://generativelanguage.googleapis.com/v1beta/openai/",
            "api_key": "AIzaSyTestSecretKey987654",
            "model": "gemini-2.5-flash",
            "vision_enabled": True,
            "style_preference": "allow_live",
        },
    )
    assert r1.status_code == 200
    body = r1.json()
    assert body["configured"] is True
    assert body["base_url"] == "https://generativelanguage.googleapis.com/v1beta/openai"
    assert "AIzaSy" in body["api_key_masked"] and "Secret" not in body["api_key_masked"]
    assert body["style_preference"] == "allow_live"
    assert (settings.config_dir / "agent_config.json").is_file()

    # Clear API key and switch to local Ollama -> still configured without API key
    r2 = client.post(
        "/api/agent/config",
        json={
            "base_url": "http://127.0.0.1:11434/v1",
            "clear_api_key": True,
            "model": "llava",
        },
    )
    assert r2.status_code == 200
    assert r2.json()["api_key_masked"] == ""
    assert r2.json()["configured"] is True


def test_mv_scout_rejects_static_frames_and_topic_audio_even_without_llm(monkeypatch, isolated_env):
    monkeypatch.setattr(
        bilibili_mod,
        "search_bilibili",
        lambda q, limit=5: [
            {
                "id": "BV1reaction",
                "title": "【Reaction】Song B 听歌反应与翻唱点评",
                "uploader": "某UP主",
                "duration_str": "12:30",
                "url": "https://www.bilibili.com/video/BV1reaction",
                "thumbnail": "",
                "platform": "bilibili",
            }
        ],
    )
    monkeypatch.setattr(
        download_mod,
        "search_youtube_candidates",
        lambda q, limit=5: [
            {
                "id": "yt_static11",
                "title": "Song B",
                "uploader": "Artist B - Topic",
                "duration_str": "3:40",
                "url": "https://www.youtube.com/watch?v=yt_static11",
                "thumbnail": "",
                "platform": "youtube",
            },
            {
                "id": "yt_realmv22",
                "title": "Artist B - Song B (Official Music Video)",
                "uploader": "ArtistBVEVO",
                "duration_str": "3:52",
                "url": "https://www.youtube.com/watch?v=yt_realmv22",
                "thumbnail": "",
                "platform": "youtube",
            },
        ],
    )

    static_jpg = _jpeg_bytes((40, 60, 80))
    dynamic_frames = {
        "hq1.jpg": _jpeg_bytes((20, 30, 40)),
        "hq2.jpg": _jpeg_bytes((190, 90, 60)),
        "hq3.jpg": _jpeg_bytes((40, 210, 170)),
    }

    class FakeResp:
        def __init__(self, status_code: int, content: bytes = b""):
            self.status_code = status_code
            self.content = content

        def json(self):
            return {}

    def fake_get(url: str, **kwargs):
        if "yt_static11" in url:
            return FakeResp(200, static_jpg)
        if "yt_realmv22" in url:
            for suffix, raw in dynamic_frames.items():
                if url.endswith(suffix):
                    return FakeResp(200, raw)
        return FakeResp(404)

    monkeypatch.setattr(mv_scout_mod.http_client, "get", fake_get)

    res = mv_scout_mod.scout_candidates(
        title="Song B",
        artist="Artist B",
        expected_duration=220.0,
        use_llm=False,
    )
    cands = res["candidates"]
    assert len(cands) == 3
    assert cands[0]["id"] == "yt_realmv22"
    assert cands[0]["recommended"] is True
    assert cands[0]["scout_score"] >= 75
    static_item = next(c for c in cands if c["id"] == "yt_static11")
    assert static_item["scout_score"] < 40


def test_mv_scout_vlm_and_text_only_fallback(client, monkeypatch, isolated_env):
    mv_scout_mod.save_agent_config(
        base_url="https://llm.example.test/v1",
        api_key="sk-test-1234567890",
        model="text-only-model",
        vision_enabled=True,
    )
    monkeypatch.setattr(bilibili_mod, "search_bilibili", lambda q, limit=5: [])
    monkeypatch.setattr(
        download_mod,
        "search_youtube_candidates",
        lambda q, limit=5: [
            {
                "id": "yt_cand_a11",
                "title": "Song A - Video 1",
                "uploader": "Channel 1",
                "duration_str": "3:30",
                "url": "https://www.youtube.com/watch?v=yt_cand_a11",
                "thumbnail": "",
                "platform": "youtube",
            },
            {
                "id": "yt_cand_b22",
                "title": "Song A - Director Cut MV",
                "uploader": "Artist A",
                "duration_str": "3:45",
                "url": "https://www.youtube.com/watch?v=yt_cand_b22",
                "thumbnail": "",
                "platform": "youtube",
            },
        ],
    )
    import base64 as _b64

    valid_uri = "data:image/jpeg;base64," + _b64.b64encode(_jpeg_bytes((80, 120, 200))).decode("ascii")
    monkeypatch.setattr(
        mv_scout_mod,
        "fetch_candidate_storyboard",
        lambda cand: (valid_uri, 18.5),
    )

    post_calls = []

    class FakeLlmResp:
        def __init__(self, status_code: int, payload: dict):
            self.status_code = status_code
            self._payload = payload

        def json(self):
            return self._payload

    def fake_post(url: str, **kwargs):
        body = kwargs.get("json") or {}
        post_calls.append(body)
        user_content = body["messages"][1]["content"]
        # Reject image_url payload first to test seamless fallback to text-only LLM
        if isinstance(user_content, list):
            return FakeLlmResp(400, {"error": "vision not supported"})
        review_json = json.dumps(
            {
                "reviews": [
                    {"idx": 0, "score": 95, "tag": "导演版MV", "reason": "官方导演剪辑版，画面质感极佳"},
                    {"idx": 1, "score": 35, "tag": "低质录屏", "reason": "非官方二次上传"},
                ]
            },
            ensure_ascii=False,
        )
        return FakeLlmResp(200, {"choices": [{"message": {"content": f"```json\n{review_json}\n```"}}]})

    monkeypatch.setattr(mv_scout_mod.http_client, "post", fake_post)

    r = client.post("/api/candidates/scout", json={"index": 0, "platform": "youtube", "limit": 5})
    assert r.status_code == 200
    data = r.json()
    assert len(post_calls) == 2
    assert data["mode"] == "agent_llm"
    assert data["candidates"][0]["recommended"] is True
    assert data["candidates"][0]["scout_tag"] == "导演版MV"
    assert "导演剪辑版" in data["candidates"][0]["scout_reason"]


def test_ai_prepare_pipeline_scouts_downloads_and_autoclips_chorus(seeded_playlist, monkeypatch):
    # Song B (index 1) starts with no youtube_url and untrimmed default 0:00 -> 0:15
    monkeypatch.setattr(
        mv_scout_mod,
        "scout_candidates",
        lambda **kwargs: {
            "candidates": [
                {
                    "id": "BV1bestMV",
                    "title": "Artist B - Song B 官方4K MV",
                    "uploader": "ArtistB官方",
                    "duration_str": "3:40",
                    "url": "https://www.bilibili.com/video/BV1bestMV",
                    "thumbnail": "",
                    "platform": "bilibili",
                    "scout_score": 93,
                    "scout_tag": "官方MV",
                    "scout_reason": "官方高清实拍MV",
                    "recommended": True,
                }
            ],
            "mode": "agent_vlm",
            "agent_configured": True,
        },
    )

    def fake_download_mv(url, out_path, **kwargs):
        shutil.copyfile(FIXTURE_MEDIA_DIR / "color-video.mp4", out_path)
        return True

    def fake_preprocess(song, base_dir, force=False, log_fn=None):
        norm_rel = "processed/song_b_norm.mp4"
        shutil.copyfile(FIXTURE_MEDIA_DIR / "color-video.mp4", base_dir / norm_rel)
        song.normalized_path = norm_rel

    def fake_analyze_beats(song, base_dir, **kwargs):
        beat_rel = "processed/beats/song_b.json"
        beat_file = base_dir / beat_rel
        beat_file.parent.mkdir(parents=True, exist_ok=True)
        payload = {
            "bpm": 128.0,
            "downbeats": [48.0, 56.0, 64.0, 72.0, 80.0],
            "highlights": [{"start": 48.0, "end": 72.5, "score": 0.96}],
        }
        beat_file.write_text(json.dumps(payload), encoding="utf-8")
        song.beat_path = beat_rel
        song.bpm = 128.0
        return payload

    monkeypatch.setattr(download_mod, "download_mv", fake_download_mv)
    monkeypatch.setattr(preprocess_mod, "preprocess_song", fake_preprocess)
    monkeypatch.setattr(preprocess_mod, "ensure_local_cover", lambda *a, **kw: seeded_playlist / "covers" / "song_a.png")
    monkeypatch.setattr(beatmap_mod, "analyze_song_beats", fake_analyze_beats)
    monkeypatch.setattr(beatmap_mod, "_find_beat_this_python", lambda _base: None)
    monkeypatch.setattr(lyrics_mod, "fetch_and_save_lyrics", lambda *a, **kw: False)
    monkeypatch.setattr(visuals_mod, "analyze_song_visuals", lambda *a, **kw: {})

    pipeline.worker_ai_prepare_single(1, quality="1080", overwrite_mv=False, overwrite_clips=False)

    updated = load_playlist(settings.playlist_file)
    song_b = updated.songs[1]
    assert song_b.youtube_url == "https://www.bilibili.com/video/BV1bestMV"
    assert song_b.media_source == "video_url"
    assert song_b.file_path.startswith("raw/")
    assert song_b.normalized_path == "processed/song_b_norm.mp4"
    assert song_b.bpm == 128.0
    assert song_b.start == "0:48"
    assert song_b.end == "1:12.5"


def test_subscription_cli_mode_and_director_contact_sheet(client, monkeypatch, isolated_env):
    fake_codex = isolated_env / "fake_codex"
    fake_codex.write_text("#!/bin/sh\nexit 0\n", encoding="utf-8")
    fake_codex.chmod(0o755)

    monkeypatch.setattr(
        mv_scout_mod,
        "detect_subscription_clis",
        lambda: {"gemini": None, "codex": str(fake_codex), "claude": None},
    )

    r_cfg = client.post(
        "/api/agent/config",
        json={"provider_mode": "cli", "cli_tool": "auto", "vision_enabled": True},
    )
    assert r_cfg.status_code == 200
    cfg_data = r_cfg.json()
    assert cfg_data["configured"] is True
    assert cfg_data["provider_mode"] == "cli"
    assert cfg_data["resolved_cli"] == "codex"
    assert cfg_data["cli_detected"]["codex"] is True
    assert cfg_data["cli_detected"]["gemini"] is False

    monkeypatch.setattr(bilibili_mod, "search_bilibili", lambda q, limit=5: [])
    monkeypatch.setattr(
        download_mod,
        "search_youtube_candidates",
        lambda q, limit=5: [
            {
                "id": "yt_cli_01",
                "title": "Song A Official MV",
                "uploader": "Artist A",
                "duration_str": "3:35",
                "url": "https://www.youtube.com/watch?v=yt_cli_01",
                "thumbnail": "",
                "platform": "youtube",
            },
            {
                "id": "yt_cli_02",
                "title": "Song A Audio",
                "uploader": "Artist A - Topic",
                "duration_str": "3:35",
                "url": "https://www.youtube.com/watch?v=yt_cli_02",
                "thumbnail": "",
                "platform": "youtube",
            },
        ],
    )

    sample_jpg = _jpeg_bytes((120, 80, 200))
    import base64 as _b64

    sample_uri = "data:image/jpeg;base64," + _b64.b64encode(sample_jpg).decode("ascii")
    monkeypatch.setattr(mv_scout_mod, "fetch_candidate_storyboard", lambda _c: (sample_uri, 14.0))

    captured_cli = {}

    class FakeCompleted:
        returncode = 0
        stdout = json.dumps(
            {
                "reviews": [
                    {"idx": 0, "score": 96, "tag": "官方MV", "reason": "Codex订阅视觉确认实拍MV"},
                    {"idx": 1, "score": 18, "tag": "静态封面", "reason": "纯音频静止图"},
                ]
            },
            ensure_ascii=False,
        )
        stderr = ""

    def fake_run(cmd, **kwargs):
        captured_cli["cmd"] = cmd
        # Verify the temporary single contact sheet image exists during CLI invocation
        if "-i" in cmd:
            sheet_arg = Path(cmd[cmd.index("-i") + 1])
            captured_cli["sheet_exists_during_call"] = sheet_arg.is_file()
            captured_cli["sheet_path"] = sheet_arg
        return FakeCompleted()

    monkeypatch.setattr(mv_scout_mod, "_run_cli_process", fake_run)

    r_scout = client.post("/api/candidates/scout", json={"index": 0, "platform": "youtube", "limit": 5})
    assert r_scout.status_code == 200
    res = r_scout.json()
    assert res["mode"] == "cli_codex_vlm"
    assert captured_cli.get("sheet_exists_during_call") is True
    # Contact sheet temporary file must be cleaned up after invocation
    assert not captured_cli["sheet_path"].exists()
    assert res["candidates"][0]["id"] == "yt_cli_01"
    assert "Codex订阅" in res["candidates"][0]["scout_reason"]


def test_is_default_untrimmed_recognizes_netease_import_window():
    from backend.schema import SongItem

    assert pipeline._is_default_untrimmed(SongItem(title="A", artist="X", start="0:45", end="1:30")) is True
    assert pipeline._is_default_untrimmed(SongItem(title="B", artist="X", start="0:00", end="0:45")) is True
    assert pipeline._is_default_untrimmed(SongItem(title="C", artist="X", start="0:00", end="0:30")) is True
    assert pipeline._is_default_untrimmed(SongItem(title="D", artist="X", start="0:00", end="0:15")) is True
    assert pipeline._is_default_untrimmed(SongItem(title="E", artist="X", start="1:09.5", end="2:07.6")) is False
