"""Unit tests for Agent Core, Music Analyzer, and Playlist Orderer."""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from backend import agent_core
from backend import music_analyzer as analyzer_mod
from backend import playlist_orderer as orderer_mod
from backend.schema import MusicProfile, SongItem


def test_music_profile_schema_and_sanitizer_filters_invalid_stages_and_conflicts():
    # Without MV, 'mv' must fall back to 'cover'
    profile = analyzer_mod.sanitize_music_profile(
        {
            "genre": "Midwest Emo",
            "subgenre": "Math Rock",
            "mood": ["怀旧", "忧郁", "爆发", "余韵", "多余标签"],
            "energy": 8,
            "summary": "清亮分解和弦与情绪爆发交织。",
            "copy_draft": "适合傍晚散步时循环的一首 Midwest Emo。",
            "recommended_stage": "mv",
            "recommended_modifiers": ["beat_pulse", "background_particles", "not_a_real_mod", "radial_spectrum"],
        },
        has_mv=False,
    )
    assert isinstance(profile, MusicProfile)
    assert profile.genre == "Midwest Emo"
    assert profile.subgenre == "Math Rock"
    assert len(profile.mood) == 4
    assert profile.energy == 8
    assert profile.recommended_stage == "cover"
    assert profile.recommended_modifiers == ["beat_pulse", "background_particles", "radial_spectrum"]

    # Explicit 'fluid' stage still strips fluid-conflicting modifiers
    fluid_profile = analyzer_mod.sanitize_music_profile(
        {
            "recommended_stage": "fluid",
            "recommended_modifiers": ["beat_pulse", "float_3d", "background_particles"],
        },
        has_mv=False,
    )
    assert fluid_profile.recommended_stage == "fluid"
    assert fluid_profile.recommended_modifiers == ["background_particles"]

    # Round-trip on SongItem
    song = SongItem(title="Midwest Values", artist="CSTVT", music_profile=profile)
    dumped = song.model_dump()
    assert dumped["music_profile"]["genre"] == "Midwest Emo"


def test_analyze_song_music_profile_uses_agent_core_and_reads_beatmap(tmp_path, monkeypatch):
    beats_dir = tmp_path / "processed" / "beats"
    beats_dir.mkdir(parents=True)
    (beats_dir / "s0.json").write_text(
        json.dumps({"bpm": 128.0, "key": {"camelot": "8B"}}),
        encoding="utf-8",
    )

    captured = {}

    def fake_call_agent(sys_prompt, user_prompt, **kwargs):
        captured["user_prompt"] = user_prompt
        return (
            {
                "genre": "Electronic",
                "subgenre": "Synthpop",
                "mood": ["夜色", "律动"],
                "energy": 7,
                "summary": "复古合成器主奏。",
                "copy_draft": "城市霓虹下的复古电子脉冲。",
                "recommended_stage": "lyric_stage",
                "recommended_modifiers": ["flow_lyrics", "neon_ribbons"],
            },
            "cli_codex",
        )

    monkeypatch.setattr(agent_core, "call_agent_json", fake_call_agent)
    profile, engine = analyzer_mod.analyze_song_music_profile(
        {
            "title": "Midnight City",
            "artist": "M83",
            "beat_path": "processed/beats/s0.json",
            "file_path": "",
        },
        tmp_path,
    )
    assert engine == "cli_codex"
    assert "128.0" in captured["user_prompt"]
    assert "8B" in captured["user_prompt"]
    # flow_lyrics conflicts with lyric_stage and must be stripped
    assert profile.recommended_stage == "lyric_stage"
    assert profile.recommended_modifiers == ["neon_ribbons"]


def test_playlist_orderer_validates_permutation_and_falls_back_deterministically(tmp_path, monkeypatch):
    songs = [
        {"title": "A", "artist": "X", "bpm": 120},
        {"title": "B", "artist": "Y", "bpm": 175},
        {"title": "C", "artist": "Z", "bpm": 122},
    ]

    # When agent returns a broken permutation (duplicate index), must fall back cleanly
    monkeypatch.setattr(agent_core, "is_configured", lambda cfg=None: True)
    monkeypatch.setattr(
        agent_core,
        "call_agent_json",
        lambda *a, **kw: ({"ordered_indices": [0, 0, 2], "rationale": "bad"}, "cli_codex"),
    )
    res = orderer_mod.suggest_playlist_order(songs, tmp_path)
    assert res["engine"] == "local_harmonic"
    assert sorted(res["ordered_indices"]) == [0, 1, 2]
    # Track 0 (120 BPM) should connect to Track 2 (122 BPM) before Track 1 (175 BPM)
    assert res["ordered_indices"] == [0, 2, 1]

    # When agent returns a valid permutation, use it
    monkeypatch.setattr(
        agent_core,
        "call_agent_json",
        lambda *a, **kw: (
            {
                "ordered_indices": [2, 0, 1],
                "rationale": "中速开场后拉升能量",
                "transitions": ["开场定调", "BPM 平滑过渡", "高能收尾"],
            },
            "api_gpt",
        ),
    )
    res2 = orderer_mod.suggest_playlist_order(songs, tmp_path)
    assert res2["engine"] == "api_gpt"
    assert res2["ordered_indices"] == [2, 0, 1]
    assert len(res2["transitions"]) == 3
