"""Regression coverage for long-running work and local concurrent editors."""

import pytest

from api.routers import agent as agent_router
from backend import music_analyzer, pipeline, playlist_service as service, schema


def test_analysis_preserves_edits_and_follows_reorder(client, monkeypatch):
    a, b = service.load_playlist()["songs"]

    def analyze(*args, **kwargs):
        latest = service.load_playlist()
        latest["songs"].reverse()
        latest["songs"][0]["title"] = "edited while waiting"
        latest["songs"][1]["reason"] = "keep this"
        service.save_playlist(latest)
        return schema.MusicProfile(genre="rock"), "mock"

    monkeypatch.setattr(music_analyzer, "analyze_song_music_profile", analyze)
    res = client.post("/api/agent/analyze_song", json={"song_index": 0, "song_id": a["song_id"]})
    assert res.status_code == 200
    assert res.json()["song_index"] == 1
    first, second = service.load_playlist()["songs"]
    assert first["song_id"] == b["song_id"]
    assert first["title"] == "edited while waiting" and first["music_profile"] is None
    assert second["reason"] == "keep this" and second["music_profile"]["genre"] == "rock"


@pytest.mark.parametrize("change", ["project", "source", "delete", "profile"])
def test_analysis_rejects_stale_results(client, monkeypatch, change):
    def analyze(*args, **kwargs):
        latest = service.load_playlist()
        if change == "project":
            latest["project_id"] = "another"
        elif change == "source":
            latest["songs"][0]["youtube_url"] = "new"
        elif change == "profile":
            latest["songs"][0]["music_profile"] = {"genre": "new"}
        else:
            latest["songs"].pop(0)
        service.save_playlist(latest)
        return schema.MusicProfile(genre="obsolete"), "mock"

    monkeypatch.setattr(agent_router.music_analyzer_mod, "analyze_song_music_profile", analyze)
    assert client.post("/api/agent/analyze_song", json={"song_index": 0}).status_code == 409
    assert all((song["music_profile"] or {}).get("genre") != "obsolete" for song in service.load_playlist()["songs"])


def test_bilingual_excerpt_matches_real_lyrics_format(seeded_playlist):
    song = service.load_playlist()["songs"][0]
    excerpt = music_analyzer._read_lyrics_excerpt(song, seeded_playlist)
    assert "First line original (第一行翻译)" in excerpt


def test_duplicate_tracks_and_copied_projects_are_distinct(seeded_playlist):
    current = service.load_playlist()
    current["songs"][1] = dict(current["songs"][0], song_id="copy")
    key = service.make_song_key(current["songs"][0], current)
    current["songs"].reverse()
    assert service.resolve_song_index(current, 0, key) == 1
    current["project_id"] = "another"
    service.save_playlist(current)
    assert pipeline.update_song_under_lock(0, key, lambda _: pytest.fail("wrong project")) == (None, None)
    current.pop("project_id")
    current["songs"].pop()
    assert service.resolve_song_index(current, 0, key) is None


def test_legacy_clip_identity_roundtrip_and_repair(isolated_env):
    raw = {"songs": [{"title": "A", "artist": "X", "clips": [{}, {"clip_id": "x"}, {"clip_id": "x"}]}]}
    def ids(playlist):
        return [clip.clip_id for clip in playlist.songs[0].clips]
    data = schema.PlaylistConfig.model_validate(raw)
    before = ids(data)
    assert len(set(before)) == 3 and all(before)
    assert before == ids(schema.PlaylistConfig.model_validate(raw))
    data.songs[0].clips.reverse()
    path = isolated_env / "playlist.json"
    schema.save_playlist(data, path)
    assert ids(schema.load_playlist(path)) == before[::-1]


def test_two_editors_merge_disjoint_changes_and_reject_stale_field_or_delete(client):
    a, b = service.load_playlist()["songs"]
    def edit(song, field, value):
        sid = song["song_id"]
        return client.post("/api/playlist", json={"changes": {
            "songs": {sid: {field: value}}, "previous_songs": {sid: {field: song[field]}},
        }})
    assert edit(a, "title", "first").status_code == 200
    assert edit(a, "title", "first").status_code == 200
    assert edit(a, "title", "second").status_code == 409
    assert edit(a, "artist", "other").status_code == 200
    assert edit(b, "title", "also valid").status_code == 200
    assert client.post("/api/playlist", json={"changes": {
        "previous_songs": {a["song_id"]: a}, "previous_order": [a["song_id"], b["song_id"]],
        "order": [b["song_id"]],
    }}).status_code == 409
    latest = service.load_playlist()["songs"]
    assert latest[0]["title"] == "first" and latest[0]["artist"] == "other"
    assert latest[1]["title"] == "also valid"


def test_cleanup_aborts_when_project_is_unreadable(seeded_playlist, monkeypatch):
    damaged = seeded_playlist / "damaged.json"
    damaged.write_text("{", encoding="utf-8")
    monkeypatch.setattr(service, "saved_projects", lambda: {"archived": damaged})
    assert service.cleanup_unreferenced_song_files(service.load_playlist(), {"songs": []}) == []
    assert (seeded_playlist / "raw/song_a.mp4").is_file()


def test_analysis_can_exclude_lyrics(seeded_playlist, monkeypatch):
    monkeypatch.setenv("MRV_AI_INCLUDE_LYRICS", "0")
    monkeypatch.setattr(music_analyzer, "_read_lyrics_excerpt", lambda *_: pytest.fail("read lyrics"))
    prompts = []

    def capture(system, user, **kwargs):
        prompts.append(user)
        return {"genre": "rock"}, "mock"

    monkeypatch.setattr(music_analyzer.agent_core, "call_agent_json", capture)
    music_analyzer.analyze_song_music_profile(service.load_playlist()["songs"][0], seeded_playlist)
    assert "歌词节选" not in prompts[0]


def test_replacement_invalidates_background_task(seeded_playlist):
    playlist = service.load_playlist()
    song = playlist["songs"][0]
    key = service.make_song_key(song, playlist)
    song["file_path"] = "raw/new-upload.mp4"
    assert service.resolve_song_index(playlist, 0, key) is None


def test_editor_state_modules(tmp_path):
    import os
    import shutil
    import subprocess
    from pathlib import Path

    root = Path(__file__).resolve().parents[1]
    esbuild = root / "remotion/node_modules/.bin" / ("esbuild.cmd" if os.name == "nt" else "esbuild")
    node = shutil.which("node")
    if not node or not esbuild.is_file():
        pytest.skip("node or esbuild not found")
    bundle = tmp_path / "editor_state.cjs"
    subprocess.run([
        str(esbuild), "tests/editor_state.test.ts", "--bundle", "--platform=node",
        "--define:import.meta.env={}", f"--outfile={bundle}",
    ], cwd=root, check=True)
    subprocess.run([node, str(bundle)], check=True)
