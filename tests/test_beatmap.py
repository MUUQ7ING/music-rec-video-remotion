from __future__ import annotations

import math
import wave
from pathlib import Path

import numpy as np
import pytest

from backend import beatmap as beatmap_mod
from backend.schema import SongItem


def _synth_click_track(
    bpm: float,
    *,
    duration_sec: float = 16.0,
    sr: int = beatmap_mod.SAMPLE_RATE,
    offset_sec: float = 0.25,
    noise_std: float = 0.015,
    seed: int = 42,
    amp_fn=None,
) -> tuple[np.ndarray, list[float], list[float]]:
    """Generate a synthetic 4/4 click track with low-freq beat-1 kick + click + noise."""
    rng = np.random.default_rng(seed)
    n_samples = int(round(duration_sec * sr))
    y = rng.normal(0.0, noise_std, size=n_samples).astype(np.float32)

    beat_sec = 60.0 / bpm
    click_len = int(0.045 * sr)
    t_click = np.arange(click_len, dtype=np.float32) / sr

    # Beat 1: punchy 75 Hz kick + click transient
    kick_wave = (
        0.95 * np.sin(2.0 * np.pi * 75.0 * t_click) * np.exp(-t_click / 0.018)
        + 0.35 * np.sin(2.0 * np.pi * 900.0 * t_click) * np.exp(-t_click / 0.006)
    ).astype(np.float32)
    # Beats 2, 3, 4: crisp 1200 Hz click (minimal <150 Hz energy)
    hi_click = (
        0.55 * np.sin(2.0 * np.pi * 1200.0 * t_click) * np.exp(-t_click / 0.006)
    ).astype(np.float32)

    beats: list[float] = []
    downbeats: list[float] = []
    idx = 0
    while True:
        t = offset_sec + idx * beat_sec
        if t + 0.05 >= duration_sec:
            break
        beats.append(t)
        is_down = (idx % 4) == 0
        if is_down:
            downbeats.append(t)
        scale = float(amp_fn(t, idx)) if amp_fn is not None else 1.0
        s0 = int(round(t * sr))
        s1 = min(n_samples, s0 + click_len)
        wave_seg = kick_wave if is_down else hi_click
        y[s0:s1] += scale * wave_seg[: s1 - s0]
        idx += 1

    return np.clip(y, -1.0, 1.0), beats, downbeats


def _write_wav(path: Path, samples: np.ndarray, sr: int = beatmap_mod.SAMPLE_RATE) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    pcm = np.clip(samples * 32767.0, -32768, 32767).astype("<i2")
    with wave.open(str(path), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(pcm.tobytes())


@pytest.mark.parametrize("target_bpm", [100.0, 124.0, 140.0])
def test_click_track_bpm_beats_and_downbeat_phase(target_bpm: float):
    y, gt_beats, gt_downbeats = _synth_click_track(
        target_bpm, duration_sec=20.0, offset_sec=0.3, noise_std=0.015, seed=int(target_bpm)
    )
    res = beatmap_mod.analyze_samples(y, sr=beatmap_mod.SAMPLE_RATE)

    assert res["version"] == beatmap_mod.BEATMAP_VERSION
    assert res["beats_per_bar"] == 4
    assert abs(res["bpm"] - target_bpm) <= 1.0, f"Expected ~{target_bpm}, got {res['bpm']}"
    assert 0.3 <= res["bpm_confidence"] <= 1.0

    detected_beats = res["beats"]
    assert len(detected_beats) >= len(gt_beats) - 3

    # Check interior beats (skip first/last edge beat) match ground truth within ±20 ms
    gt_arr = np.array(gt_beats)
    interior = detected_beats[1:-1]
    errors_ms = [float(np.min(np.abs(gt_arr - b))) * 1000.0 for b in interior]
    assert np.median(errors_ms) <= 20.0, f"Median beat error too high: {np.median(errors_ms):.1f}ms"
    assert max(errors_ms) <= 20.0, f"Max interior beat error too high: {max(errors_ms):.1f}ms"

    # Downbeat phase: every detected downbeat must align with a ground-truth beat-1 within ±20 ms
    gt_down_arr = np.array(gt_downbeats)
    assert len(res["downbeats"]) >= 3
    down_errors_ms = [float(np.min(np.abs(gt_down_arr - d))) * 1000.0 for d in res["downbeats"]]
    assert max(down_errors_ms) <= 20.0, f"Downbeat phase misaligned: {down_errors_ms}"

    # Normalization invariants
    assert len(res["strength"]) == len(res["beats"])
    assert all(0.0 <= s <= 1.0 for s in res["strength"])
    assert len(res["bar_energy"]) == len(res["downbeats"])
    assert all(0.0 <= e <= 1.0 for e in res["bar_energy"])
    assert res["phrases"][0] == res["downbeats"][0]
    assert res["highlights"] == []
    assert res["key"] is None


def test_drop_and_break_detection():
    bpm = 120.0  # 2.0s per bar
    # Bars 0..3 quiet (0.2), Bars 4..7 loud (1.0 -> ratio ~5.0 >= 1.8 drop at bar 4),
    # Bars 8..11 quiet (0.2 -> ratio ~0.2 <= 0.55 break at bar 8)
    def amp_fn(_t: float, beat_idx: int) -> float:
        bar_idx = beat_idx // 4
        if 4 <= bar_idx < 8:
            return 1.0
        return 0.2

    y, _beats, gt_downbeats = _synth_click_track(
        bpm, duration_sec=25.0, offset_sec=0.25, noise_std=0.002, seed=7, amp_fn=amp_fn
    )
    res = beatmap_mod.analyze_samples(y, sr=beatmap_mod.SAMPLE_RATE)

    expected_drop_t = gt_downbeats[4]
    expected_break_t = gt_downbeats[8]

    assert any(abs(d - expected_drop_t) <= 0.1 for d in res["drops"]), (
        f"Expected drop near {expected_drop_t:.2f}s, got {res['drops']}"
    )
    assert any(abs(b - expected_break_t) <= 0.1 for b in res["breaks"]), (
        f"Expected break near {expected_break_t:.2f}s, got {res['breaks']}"
    )
    assert beatmap_mod.DROP_ENERGY_RATIO == 1.8
    assert beatmap_mod.BREAK_ENERGY_RATIO == 0.55


def test_bpm_override_and_beat_shift():
    y, _beats, _downbeats = _synth_click_track(120.0, duration_sec=12.0, offset_sec=0.25, noise_std=0.005)

    base = beatmap_mod.analyze_samples(y, sr=beatmap_mod.SAMPLE_RATE, bpm=120.0, beat_shift=0.0)
    shifted = beatmap_mod.analyze_samples(y, sr=beatmap_mod.SAMPLE_RATE, bpm=120.0, beat_shift=0.5)

    assert base["bpm"] == 120.0
    assert base["bpm_confidence"] == 1.0
    # 0.5 beats at 120 BPM = +0.25s
    assert len(shifted["beats"]) >= 5
    diffs = [round(s - b, 4) for b, s in zip(base["beats"], shifted["beats"])]
    assert all(math.isclose(d, 0.25, abs_tol=1e-3) for d in diffs[:5])

    overridden = beatmap_mod.analyze_samples(y, sr=beatmap_mod.SAMPLE_RATE, bpm=150.0)
    assert overridden["bpm"] == 150.0
    intervals = np.diff(overridden["beats"])
    assert abs(float(np.median(intervals)) - (60.0 / 150.0)) <= 0.03


def test_analyze_song_beats_cache_and_invalidation(tmp_path, monkeypatch):
    audio_path = tmp_path / "audio" / "click.wav"
    y, _, _ = _synth_click_track(124.0, duration_sec=10.0, offset_sec=0.25, noise_std=0.01)
    _write_wav(audio_path, y)

    song = SongItem(song_id="abc123", title="Click", artist="Test", audio_path="audio/click.wav")
    first = beatmap_mod.analyze_song_beats(song, tmp_path)
    assert first is not None
    assert song.beat_path == "processed/beats/abc123.json"
    assert (tmp_path / song.beat_path).is_file()
    assert abs(first["bpm"] - 124.0) <= 1.0

    # Second call with unchanged file must hit cache (never invoke ffmpeg decode)
    def fail_decode(*_args, **_kwargs):
        raise AssertionError("Cache should have been used")

    monkeypatch.setattr(beatmap_mod, "decode_mono_float", fail_decode)
    second = beatmap_mod.analyze_song_beats(song, tmp_path)
    assert second == first

    # Modifying source file invalidates cache (force decode)
    monkeypatch.undo()
    y2, _, _ = _synth_click_track(100.0, duration_sec=11.0, offset_sec=0.25, noise_std=0.01)
    _write_wav(audio_path, y2)
    third = beatmap_mod.analyze_song_beats(song, tmp_path)
    assert third is not None
    assert abs(third["bpm"] - 100.0) <= 1.0
