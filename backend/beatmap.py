"""Pure-NumPy beat map analyzer (tempo, beats, downbeats, phrases, drops/breaks, highlights, key)."""

from __future__ import annotations

import json
import math
import os
import tempfile
from pathlib import Path
from typing import Callable, Optional

import numpy as np

from backend import download as download_mod
from backend import waveform as waveform_mod

BEATMAP_VERSION = 1
SAMPLE_RATE = 22050
N_FFT = 2048
HOP_LENGTH = 512
LOW_BAND_HZ = 150.0
MIN_BPM = 60.0
MAX_BPM = 200.0
PRIOR_BPM = 120.0
PRIOR_SIGMA = 0.45  # in log2(BPM) units
BEATS_PER_BAR = 4
PHRASE_BARS = 8
DROP_ENERGY_RATIO = 1.8
BREAK_ENERGY_RATIO = 0.55
DP_TIGHTNESS = 100.0
ONSET_LATENCY_FRAMES = 0.75
CHROMA_MIN_HZ = 65.0
CHROMA_MAX_HZ = 4200.0
MAX_HIGHLIGHTS = 3

# Krumhansl-Schmuckler (1990) key profiles (C=0 .. B=11)
_KS_MAJOR_PROFILE = np.array(
    [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88],
    dtype=np.float64,
)
_KS_MINOR_PROFILE = np.array(
    [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17],
    dtype=np.float64,
)
_PITCH_CLASSES = ("C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B")
_CAMELOT_MAJOR = ("8B", "3B", "10B", "5B", "12B", "7B", "2B", "9B", "4B", "11B", "6B", "1B")
_CAMELOT_MINOR = ("5A", "12A", "7A", "2A", "9A", "4A", "11A", "6A", "1A", "8A", "3A", "10A")


def decode_mono_float(path: str | Path, *, sample_rate: int = SAMPLE_RATE) -> np.ndarray:
    """Decode audio stream from *path* into mono float32 samples at *sample_rate*."""
    raw = waveform_mod.decode_pcm_bytes(
        str(path),
        sample_rate=sample_rate,
        channels=1,
        codec="pcm_f32le",
        sample_fmt="f32le",
        timeout=60,
    )
    if not raw:
        raise RuntimeError(f"ffmpeg failed to decode audio from {path}")
    samples = np.frombuffer(raw, dtype="<f4")
    if samples.size == 0:
        raise RuntimeError(f"Decoded audio is empty: {path}")
    return samples.astype(np.float32, copy=False)


def _compute_stft_features(
    y: np.ndarray,
    *,
    sr: int = SAMPLE_RATE,
    n_fft: int = N_FFT,
    hop_length: int = HOP_LENGTH,
) -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    """Return (onset_env, low_flux, log_mag, mag) from center-padded STFT."""
    y_f = np.asarray(y, dtype=np.float32)
    pad = n_fft // 2
    y_pad = np.pad(y_f, (pad, pad), mode="constant")
    if y_pad.size < n_fft:
        y_pad = np.pad(y_pad, (0, n_fft - y_pad.size), mode="constant")

    frames = np.lib.stride_tricks.sliding_window_view(y_pad, n_fft)[::hop_length]
    window = np.hanning(n_fft).astype(np.float32)
    mag = np.abs(np.fft.rfft(frames * window, axis=1))
    log_mag = np.log1p(100.0 * mag)

    n_frames = log_mag.shape[0]
    onset_env = np.zeros(n_frames, dtype=np.float64)
    low_flux = np.zeros(n_frames, dtype=np.float64)

    if n_frames > 1:
        diff = np.maximum(0.0, log_mag[1:] - log_mag[:-1])
        onset_env[1:] = diff.mean(axis=1)
        freqs = np.fft.rfftfreq(n_fft, d=1.0 / sr)
        low_mask = freqs < LOW_BAND_HZ
        if np.any(low_mask):
            low_flux[1:] = diff[:, low_mask].mean(axis=1)

    return onset_env, low_flux, log_mag, mag


def _log_gaussian_prior(bpms: np.ndarray) -> np.ndarray:
    return np.exp(-0.5 * (np.log2(bpms / PRIOR_BPM) / PRIOR_SIGMA) ** 2)


def _interp_ac(ac: np.ndarray, lags: np.ndarray) -> np.ndarray:
    n = ac.size
    valid = (lags >= 0.0) & (lags < n - 1)
    out = np.zeros_like(lags, dtype=np.float64)
    if not np.any(valid):
        return out
    lv = lags[valid]
    idx = np.floor(lv).astype(np.int64)
    frac = lv - idx
    out[valid] = (1.0 - frac) * ac[idx] + frac * ac[idx + 1]
    return out


def _estimate_tempo(
    onset_env: np.ndarray,
    *,
    sr: int = SAMPLE_RATE,
    hop_length: int = HOP_LENGTH,
) -> tuple[float, float]:
    """Estimate (bpm, confidence) via FFT autocorrelation + log-Gaussian prior + half/double check."""
    n = onset_env.size
    if n < 8:
        return PRIOR_BPM, 0.0

    env_zm = onset_env - float(np.mean(onset_env))
    if float(np.max(np.abs(env_zm))) <= 1e-12:
        return PRIOR_BPM, 0.0

    n_fft_ac = 1 << (2 * n - 1).bit_length()
    spec = np.fft.rfft(env_zm, n=n_fft_ac)
    ac = np.fft.irfft(spec * np.conj(spec), n=n_fft_ac)[:n]
    if ac[0] <= 1e-12:
        return PRIOR_BPM, 0.0
    ac = ac / ac[0]

    fps_env = sr / hop_length

    # Coarse search on 0.25 BPM grid using harmonic autocorrelation sum (k=1..4)
    grid_bpms = np.arange(MIN_BPM, MAX_BPM + 0.01, 0.25, dtype=np.float64)
    periods = 60.0 * fps_env / grid_bpms
    prior = _log_gaussian_prior(grid_bpms)

    harm_weights = (1.0, 0.5, 0.25, 0.2)
    raw_score = np.zeros_like(grid_bpms)
    weight_sum = np.zeros_like(grid_bpms)
    for k, w in enumerate(harm_weights, start=1):
        lags = k * periods
        in_range = lags < (n * 0.6)
        raw_score += np.where(in_range, w * np.maximum(0.0, _interp_ac(ac, lags)), 0.0)
        weight_sum += np.where(in_range, w, 0.0)
    raw_score = np.divide(raw_score, np.maximum(weight_sum, 1e-6))

    weighted_score = raw_score * prior
    best_idx = int(np.argmax(weighted_score))
    best_bpm = float(grid_bpms[best_idx])

    # Half / double tempo disambiguation
    def _single_ac(bpm_val: float) -> float:
        p = 60.0 * fps_env / bpm_val
        if p >= n - 1:
            return 0.0
        return float(max(0.0, _interp_ac(ac, np.array([p]))[0]))

    def _prior_scalar(bpm_val: float) -> float:
        return float(math.exp(-0.5 * (math.log2(bpm_val / PRIOR_BPM) / PRIOR_SIGMA) ** 2))

    base_ac = _single_ac(best_bpm)
    base_weighted = base_ac * _prior_scalar(best_bpm)

    double_bpm = best_bpm * 2.0
    if double_bpm <= MAX_BPM:
        dbl_ac = _single_ac(double_bpm)
        if dbl_ac >= 0.85 * base_ac and dbl_ac * _prior_scalar(double_bpm) > base_weighted:
            best_bpm = double_bpm
            base_ac = dbl_ac
            base_weighted = dbl_ac * _prior_scalar(double_bpm)

    half_bpm = best_bpm * 0.5
    if half_bpm >= MIN_BPM:
        hlf_ac = _single_ac(half_bpm)
        if hlf_ac > 1.35 * base_ac and hlf_ac * _prior_scalar(half_bpm) > base_weighted:
            best_bpm = half_bpm

    # Fine refinement ±1.5 BPM at 0.05 BPM steps using up to 8 harmonics
    lo = max(MIN_BPM, best_bpm - 1.5)
    hi = min(MAX_BPM, best_bpm + 1.5)
    fine_bpms = np.arange(lo, hi + 1e-6, 0.05, dtype=np.float64)
    fine_periods = 60.0 * fps_env / fine_bpms
    fine_score = np.zeros_like(fine_bpms)
    fine_w = np.zeros_like(fine_bpms)
    for k in range(1, 9):
        w = 1.0 / k
        lags = k * fine_periods
        in_range = lags < (n * 0.6)
        fine_score += np.where(in_range, w * np.maximum(0.0, _interp_ac(ac, lags)), 0.0)
        fine_w += np.where(in_range, w, 0.0)
    fine_score = np.divide(fine_score, np.maximum(fine_w, 1e-6))
    best_bpm = float(fine_bpms[int(np.argmax(fine_score))])

    confidence = float(np.clip(_single_ac(best_bpm), 0.0, 1.0))
    return round(best_bpm, 2), round(confidence, 4)


def _track_beats_dp(
    onset_env: np.ndarray,
    bpm: float,
    *,
    sr: int = SAMPLE_RATE,
    hop_length: int = HOP_LENGTH,
    tightness: float = DP_TIGHTNESS,
) -> list[float]:
    """Ellis (2007) dynamic programming beat tracker with parabolic peak refinement."""
    n = onset_env.size
    if n < 2 or bpm <= 0:
        return []

    fps_env = sr / hop_length
    period = 60.0 * fps_env / bpm
    if period < 2.0:
        return []

    std = float(np.std(onset_env))
    if std <= 1e-12:
        # Silent or flat audio: emit regular grid
        step_sec = 60.0 / bpm
        duration = n * hop_length / sr
        t = 0.0
        out: list[float] = []
        while t < duration:
            out.append(round(t, 4))
            t += step_sec
        return out

    local_score = onset_env / std

    min_step = max(1, int(round(0.5 * period)))
    max_step = max(min_step + 1, int(round(2.0 * period)))
    deltas = np.arange(min_step, max_step + 1, dtype=np.float64)
    penalties = -tightness * (np.log(deltas / period) ** 2)

    cumscore = np.zeros(n, dtype=np.float64)
    backlink = np.full(n, -1, dtype=np.int64)

    for t in range(n):
        if t < min_step:
            cumscore[t] = local_score[t]
            continue
        start = max(0, t - max_step)
        end = t - min_step + 1
        # deltas for prev in [start, end): d = t - prev, descending from t - start down to min_step
        d_count = end - start
        # penalties[0] corresponds to d = min_step, penalties[d_count - 1] to d = min_step + d_count - 1
        pen = penalties[d_count - 1 :: -1]
        candidates = cumscore[start:end] + pen
        best_offset = int(np.argmax(candidates))
        best_val = float(candidates[best_offset])
        if best_val > 0.0:
            cumscore[t] = local_score[t] + best_val
            backlink[t] = start + best_offset
        else:
            cumscore[t] = local_score[t]

    tail_start = max(0, n - int(round(2.0 * period)))
    last_beat = tail_start + int(np.argmax(cumscore[tail_start:]))

    beat_frames: list[int] = []
    cur = last_beat
    while cur >= 0:
        beat_frames.append(cur)
        cur = int(backlink[cur])
    beat_frames.reverse()

    # Sub-frame parabolic refinement on onset_env + spectral-flux latency compensation
    refined_times: list[float] = []
    for idx in beat_frames:
        f = float(idx)
        if 0 < idx < n - 1:
            y0, y1, y2 = onset_env[idx - 1], onset_env[idx], onset_env[idx + 1]
            denom = y0 - 2.0 * y1 + y2
            if y1 >= y0 and y1 >= y2 and abs(denom) > 1e-12:
                delta = 0.5 * (y0 - y2) / denom
                f += float(np.clip(delta, -0.5, 0.5))
        refined_times.append(round(max(0.0, (f + ONSET_LATENCY_FRAMES) * hop_length / sr), 4))

    return refined_times


def _percentile_normalize(values: np.ndarray) -> list[float]:
    if values.size == 0:
        return []
    p5 = float(np.percentile(values, 5))
    p95 = float(np.percentile(values, 95))
    if p95 > p5 + 1e-12:
        norm = np.clip((values - p5) / (p95 - p5), 0.0, 1.0)
    elif float(np.max(values)) > 1e-12:
        norm = np.full(values.size, 0.5, dtype=np.float64)
    else:
        norm = np.zeros(values.size, dtype=np.float64)
    return [round(float(v), 4) for v in norm]


def _detect_downbeats(
    beats: list[float],
    low_flux: np.ndarray,
    *,
    sr: int = SAMPLE_RATE,
    hop_length: int = HOP_LENGTH,
    beats_per_bar: int = BEATS_PER_BAR,
) -> list[float]:
    if not beats:
        return []
    if len(beats) < beats_per_bar:
        return [beats[0]]

    fps_env = sr / hop_length
    n_frames = low_flux.size
    beat_low = np.zeros(len(beats), dtype=np.float64)
    for i, t in enumerate(beats):
        f = int(round(t * fps_env - ONSET_LATENCY_FRAMES))
        lo = max(0, f - 1)
        hi = min(n_frames, f + 2)
        if hi > lo:
            beat_low[i] = float(np.max(low_flux[lo:hi]))

    best_phase = 0
    best_score = -1.0
    for phase in range(beats_per_bar):
        subset = beat_low[phase::beats_per_bar]
        if subset.size == 0:
            continue
        score = float(np.mean(subset))
        if score > best_score:
            best_score = score
            best_phase = phase

    return beats[best_phase::beats_per_bar]


def _compute_bar_stats(
    y: np.ndarray,
    downbeats: list[float],
    duration: float,
    bpm: float,
    log_mag: np.ndarray,
    *,
    sr: int = SAMPLE_RATE,
    hop_length: int = HOP_LENGTH,
) -> tuple[list[float], list[float], list[float], list[float]]:
    """Return (bar_energy, drops, breaks, phrases)."""
    n_bars = len(downbeats)
    if n_bars == 0:
        return [], [], [], []

    bar_sec_est = BEATS_PER_BAR * 60.0 / max(bpm, 1.0)
    fps_env = sr / hop_length
    n_samples = y.size
    n_frames = log_mag.shape[0]

    raw_rms = np.zeros(n_bars, dtype=np.float64)
    bar_specs = np.zeros((n_bars, log_mag.shape[1]), dtype=np.float64)

    for i, start_t in enumerate(downbeats):
        end_t = downbeats[i + 1] if i + 1 < n_bars else min(duration, start_t + bar_sec_est)
        s0 = max(0, min(n_samples, int(round(start_t * sr))))
        s1 = max(s0 + 1, min(n_samples, int(round(end_t * sr))))
        if s1 > s0:
            seg = y[s0:s1]
            raw_rms[i] = float(np.sqrt(np.mean(seg * seg)))

        f0 = max(0, min(n_frames - 1, int(round(start_t * fps_env))))
        f1 = max(f0 + 1, min(n_frames, int(round(end_t * fps_env))))
        bar_specs[i] = np.mean(log_mag[f0:f1], axis=0)

    bar_energy = _percentile_normalize(raw_rms)

    # Drops and breaks based on adjacent bar raw RMS ratios
    drops: list[float] = []
    breaks: list[float] = []
    floor = max(1e-6, 0.01 * float(np.median(raw_rms)))
    for i in range(1, n_bars):
        prev_e = raw_rms[i - 1]
        curr_e = raw_rms[i]
        if max(prev_e, curr_e) <= floor:
            continue
        ratio = curr_e / max(prev_e, floor)
        if ratio >= DROP_ENERGY_RATIO:
            drops.append(downbeats[i])
        elif ratio <= BREAK_ENERGY_RATIO:
            breaks.append(downbeats[i])

    # 8-bar phrase boundaries snapped to energy + spectral novelty peaks
    novelty = np.zeros(n_bars, dtype=np.float64)
    for i in range(1, n_bars):
        e_diff = abs(bar_energy[i] - bar_energy[i - 1])
        a = bar_specs[i - 1]
        b = bar_specs[i]
        denom = float(np.linalg.norm(a) * np.linalg.norm(b))
        spec_nov = 1.0 - float(np.dot(a, b) / denom) if denom > 1e-12 else 0.0
        novelty[i] = e_diff + 2.0 * max(0.0, spec_nov)

    phrases = [downbeats[0]]
    cur = 0
    while cur + PHRASE_BARS < n_bars:
        target = cur + PHRASE_BARS
        win_lo = max(cur + max(2, PHRASE_BARS // 2), target - 2)
        win_hi = min(n_bars - 1, target + 2)
        best_j = target
        best_val = -1.0
        for j in range(win_lo, win_hi + 1):
            # Slight preference for exact 8-bar grid when novelty is flat
            val = float(novelty[j]) + 0.05 * (1.0 - abs(j - target) / 3.0)
            if val > best_val:
                best_val = val
                best_j = j
        phrases.append(downbeats[best_j])
        cur = best_j

    return bar_energy, drops, breaks, phrases


def _compute_frame_chroma(
    mag: np.ndarray,
    *,
    sr: int = SAMPLE_RATE,
    n_fft: int = N_FFT,
) -> np.ndarray:
    """Project STFT magnitude frames onto 12 pitch classes (C=0 .. B=11)."""
    n_frames = mag.shape[0]
    if n_frames == 0:
        return np.zeros((0, 12), dtype=np.float64)

    freqs = np.fft.rfftfreq(n_fft, d=1.0 / sr)
    mask = (freqs >= CHROMA_MIN_HZ) & (freqs <= CHROMA_MAX_HZ)
    if not np.any(mask):
        return np.zeros((n_frames, 12), dtype=np.float64)

    active_freqs = freqs[mask]
    midi = 69.0 + 12.0 * np.log2(active_freqs / 440.0)
    pitch_classes = np.round(midi).astype(np.int64) % 12

    proj = np.zeros((active_freqs.size, 12), dtype=np.float64)
    proj[np.arange(active_freqs.size), pitch_classes] = 1.0

    power = np.asarray(mag[:, mask], dtype=np.float64) ** 2
    return power @ proj


def _l2_normalize_rows(mat: np.ndarray) -> np.ndarray:
    if mat.size == 0:
        return mat
    norms = np.linalg.norm(mat, axis=1, keepdims=True)
    return np.divide(mat, np.where(norms > 1e-12, norms, 1.0))


def _compute_bar_chroma(
    frame_chroma: np.ndarray,
    beats: list[float],
    downbeats: list[float],
    duration: float,
    bpm: float,
    *,
    sr: int = SAMPLE_RATE,
    hop_length: int = HOP_LENGTH,
) -> np.ndarray:
    """Compute beat-synchronous chroma aggregated per bar, L2-normalized."""
    n_bars = len(downbeats)
    n_frames = frame_chroma.shape[0]
    if n_bars == 0 or n_frames == 0:
        return np.zeros((n_bars, 12), dtype=np.float64)

    fps_env = sr / hop_length
    beat_sec_est = 60.0 / max(bpm, 1.0)
    bar_sec_est = BEATS_PER_BAR * beat_sec_est

    # 1. Beat-synchronous 12-dim chroma
    n_beats = len(beats)
    beat_chroma = np.zeros((n_beats, 12), dtype=np.float64)
    for i, start_t in enumerate(beats):
        end_t = beats[i + 1] if i + 1 < n_beats else min(duration, start_t + beat_sec_est)
        f0 = max(0, min(n_frames - 1, int(round(start_t * fps_env))))
        f1 = max(f0 + 1, min(n_frames, int(round(end_t * fps_env))))
        beat_chroma[i] = np.mean(frame_chroma[f0:f1], axis=0)
    beat_chroma = _l2_normalize_rows(beat_chroma)

    # 2. Aggregate beat chroma per bar
    beats_arr = np.asarray(beats, dtype=np.float64)
    bar_chroma = np.zeros((n_bars, 12), dtype=np.float64)
    for b, start_t in enumerate(downbeats):
        end_t = downbeats[b + 1] if b + 1 < n_bars else min(duration, start_t + bar_sec_est)
        if n_beats > 0:
            i0 = int(np.searchsorted(beats_arr, start_t - 0.02, side="left"))
            i1 = int(np.searchsorted(beats_arr, end_t - 0.02, side="left"))
            if i1 > i0:
                bar_chroma[b] = np.mean(beat_chroma[i0:i1], axis=0)
                continue
        f0 = max(0, min(n_frames - 1, int(round(start_t * fps_env))))
        f1 = max(f0 + 1, min(n_frames, int(round(end_t * fps_env))))
        bar_chroma[b] = np.mean(frame_chroma[f0:f1], axis=0)

    return _l2_normalize_rows(bar_chroma)


def _detect_highlights(
    bar_chroma: np.ndarray,
    bar_energy: list[float],
    downbeats: list[float],
    phrases: list[float],
    duration: float,
    bpm: float,
) -> list[dict[str, float]]:
    """Find up to 3 top 8- or 16-bar repeated high-energy sections aligned to phrases/downbeats."""
    n_bars = len(downbeats)
    if n_bars < PHRASE_BARS or bar_chroma.shape[0] != n_bars or len(bar_energy) != n_bars:
        return []

    bar_sec_est = BEATS_PER_BAR * 60.0 / max(bpm, 1.0)
    ssm = np.clip(bar_chroma @ bar_chroma.T, 0.0, 1.0)
    energy_arr = np.asarray(bar_energy, dtype=np.float64)
    is_phrase = [any(abs(d - p) <= 0.05 for p in phrases) for d in downbeats]

    lengths = [PHRASE_BARS]
    if n_bars >= PHRASE_BARS * 2:
        lengths.append(PHRASE_BARS * 2)

    candidates: list[tuple[float, int, int, float, float]] = []
    for length in lengths:
        max_start = n_bars - length
        for i in range(max_start + 1):
            # Non-overlapping repetition scores via diagonal mean of bar SSM
            rep_matches: list[tuple[float, int]] = []
            for j in range(max_start + 1):
                if abs(j - i) < length:
                    continue
                diag = float(np.mean(np.diagonal(ssm[i : i + length, j : j + length])))
                rep_matches.append((diag, j))

            if rep_matches:
                rep_matches.sort(key=lambda item: item[0], reverse=True)
                best_rep = rep_matches[0][0]
                # Count distinct non-overlapping strong repeats
                chosen_js: list[int] = []
                for sim, j in rep_matches:
                    if sim < 0.72:
                        break
                    if all(abs(j - prev_j) >= length for prev_j in chosen_js):
                        chosen_js.append(j)
                rep_factor = min(1.0, best_rep * (1.0 + 0.1 * min(len(chosen_js), 2)))
            else:
                rep_factor = 0.0

            sec_energy = float(np.mean(energy_arr[i : i + length]))
            phrase_bonus = (0.06 if is_phrase[i] else 0.0) + (
                0.03 if (i + length < n_bars and is_phrase[i + length]) else 0.0
            )
            score = float(np.clip(sec_energy * (0.35 + 0.65 * rep_factor) + phrase_bonus, 0.0, 1.0))

            start_t = float(downbeats[i])
            end_t = (
                float(downbeats[i + length])
                if (i + length) < n_bars
                else min(duration, float(downbeats[-1]) + bar_sec_est)
            )
            if end_t > start_t:
                candidates.append((score, i, i + length, start_t, end_t))

    candidates.sort(key=lambda item: (-item[0], item[1]))
    selected: list[tuple[float, int, int, float, float]] = []
    for cand in candidates:
        _, s_bar, e_bar, _, _ = cand
        if any(not (e_bar <= prev_s or s_bar >= prev_e) for _, prev_s, prev_e, _, _ in selected):
            continue
        selected.append(cand)
        if len(selected) >= MAX_HIGHLIGHTS:
            break

    return [
        {
            "start": round(start_t, 4),
            "end": round(end_t, 4),
            "score": round(score, 4),
        }
        for score, _s, _e, start_t, end_t in selected
    ]


def _detect_key(frame_chroma: np.ndarray) -> Optional[dict]:
    """Estimate musical key and Camelot code via Krumhansl-Schmuckler template correlation."""
    if frame_chroma.size == 0:
        return None
    full_chroma = np.mean(frame_chroma, axis=0)
    if float(np.sum(full_chroma)) <= 1e-12:
        return None
    chroma_zm = full_chroma - float(np.mean(full_chroma))
    chroma_norm = float(np.linalg.norm(chroma_zm))
    if chroma_norm <= 1e-12:
        return None

    best_r = -2.0
    best_tonic = 0
    best_mode = "major"

    for mode, profile in (("major", _KS_MAJOR_PROFILE), ("minor", _KS_MINOR_PROFILE)):
        prof_zm = profile - float(np.mean(profile))
        prof_norm = float(np.linalg.norm(prof_zm))
        if prof_norm <= 1e-12:
            continue
        for tonic in range(12):
            rotated = np.roll(prof_zm, tonic)
            r = float(np.dot(chroma_zm, rotated) / (chroma_norm * prof_norm))
            if r > best_r:
                best_r = r
                best_tonic = tonic
                best_mode = mode

    if best_r <= 0.0:
        return None

    camelot = _CAMELOT_MAJOR[best_tonic] if best_mode == "major" else _CAMELOT_MINOR[best_tonic]
    return {
        "tonic": _PITCH_CLASSES[best_tonic],
        "mode": best_mode,
        "camelot": camelot,
        "confidence": round(float(np.clip(best_r, 0.0, 1.0)), 4),
    }


def analyze_samples(
    y: np.ndarray,
    *,
    sr: int = SAMPLE_RATE,
    bpm: Optional[float] = None,
    beat_shift: float = 0.0,
    source: str = "",
    source_mtime_ns: int = 0,
    source_size: int = 0,
) -> dict:
    """Run full beat map analysis on mono float32 audio samples."""
    y_f = np.asarray(y, dtype=np.float32)
    duration = round(float(y_f.size) / sr, 4)

    onset_env, low_flux, log_mag, mag = _compute_stft_features(y_f, sr=sr)

    if bpm is not None:
        effective_bpm = round(float(bpm), 2)
        bpm_confidence = 1.0
    else:
        effective_bpm, bpm_confidence = _estimate_tempo(onset_env, sr=sr)

    beats = _track_beats_dp(onset_env, effective_bpm, sr=sr)

    # Apply beat_shift (in beats, -0.5..0.5)
    shift = float(beat_shift or 0.0)
    if shift != 0.0 and beats and effective_bpm > 0:
        shift_sec = shift * (60.0 / effective_bpm)
        beats = [round(t + shift_sec, 4) for t in beats if 0.0 <= (t + shift_sec) <= duration]

    fps_env = sr / HOP_LENGTH
    n_frames = onset_env.size
    raw_strength = np.zeros(len(beats), dtype=np.float64)
    for i, t in enumerate(beats):
        f = int(round(t * fps_env - ONSET_LATENCY_FRAMES))
        lo = max(0, f - 1)
        hi = min(n_frames, f + 2)
        if hi > lo:
            raw_strength[i] = float(np.max(onset_env[lo:hi]))
    strength = _percentile_normalize(raw_strength)

    downbeats = _detect_downbeats(beats, low_flux, sr=sr)
    bar_energy, drops, breaks, phrases = _compute_bar_stats(
        y_f, downbeats, duration, effective_bpm, log_mag, sr=sr
    )
    frame_chroma = _compute_frame_chroma(mag, sr=sr)
    bar_chroma = _compute_bar_chroma(
        frame_chroma, beats, downbeats, duration, effective_bpm, sr=sr
    )
    highlights = _detect_highlights(
        bar_chroma, bar_energy, downbeats, phrases, duration, effective_bpm
    )
    key_info = _detect_key(frame_chroma)

    return {
        "version": BEATMAP_VERSION,
        "source": source,
        "source_mtime_ns": source_mtime_ns,
        "source_size": source_size,
        "duration": duration,
        "bpm": effective_bpm,
        "bpm_confidence": bpm_confidence,
        "beats": beats,
        "downbeats": downbeats,
        "beats_per_bar": BEATS_PER_BAR,
        "strength": strength,
        "phrases": phrases,
        "bar_energy": bar_energy,
        "drops": drops,
        "breaks": breaks,
        "highlights": highlights,
        "key": key_info,
    }


def _resolve_song_audio_source(song, base_dir: Path) -> Optional[tuple[Path, str]]:
    """Find the best available local media/audio file for *song* (matching waveform priority)."""
    get = song.get if isinstance(song, dict) else lambda k, d="": getattr(song, k, d)
    raw_dir = base_dir / "raw"
    for key in ("normalized_path", "file_path", "audio_path"):
        raw = str(get(key) or "").strip()
        if not raw:
            continue
        resolved = download_mod.resolve_file_path(raw, base_dir=str(base_dir), raw_dir=str(raw_dir))
        if resolved and os.path.isfile(resolved):
            path = Path(resolved).resolve()
            try:
                rel = path.relative_to(base_dir.resolve()).as_posix()
            except ValueError:
                rel = path.name
            return path, rel
    return None


def _beat_output_path(song, base_dir: Path) -> tuple[Path, str]:
    song_id = (
        song.get("song_id") if isinstance(song, dict) else getattr(song, "song_id", None)
    )
    stem = str(song_id).strip() if song_id else download_mod.song_media_stem(song)
    rel = f"processed/beats/{stem}.json"
    return base_dir / rel, rel


def _write_json_atomic(target: Path, payload: dict) -> None:
    target.parent.mkdir(parents=True, exist_ok=True)
    text = json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n"
    fd, tmp_name = tempfile.mkstemp(prefix=f".{target.name}.", suffix=".tmp", dir=str(target.parent))
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            handle.write(text)
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(tmp_name, target)
    except Exception:
        try:
            os.unlink(tmp_name)
        except OSError:
            pass
        raise


def load_cached_beatmap(
    beat_file: Path,
    *,
    source_rel: str,
    source_mtime_ns: int,
    source_size: int,
) -> Optional[dict]:
    if not beat_file.is_file():
        return None
    try:
        data = json.loads(beat_file.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return None
    if (
        isinstance(data, dict)
        and data.get("version") == BEATMAP_VERSION
        and data.get("source") == source_rel
        and data.get("source_mtime_ns") == source_mtime_ns
        and data.get("source_size") == source_size
    ):
        return data
    return None


def analyze_song_beats(
    song,
    base_dir: Path,
    *,
    bpm: Optional[float] = None,
    beat_shift: Optional[float] = None,
    force: bool = False,
    log_fn: Optional[Callable[[str], None]] = None,
) -> Optional[dict]:
    """Analyze beats for *song*, write `processed/beats/<song_id>.json`, and update `song.beat_path`."""
    resolved = _resolve_song_audio_source(song, base_dir)
    if resolved is None:
        return None
    source_path, source_rel = resolved
    stat = source_path.stat()
    out_path, out_rel = _beat_output_path(song, base_dir)

    effective_bpm: Optional[float] = bpm
    effective_shift = beat_shift if beat_shift is not None else (
        song.get("beat_shift", 0.0) if isinstance(song, dict) else getattr(song, "beat_shift", 0.0)
    )

    if not force:
        cached = load_cached_beatmap(
            out_path,
            source_rel=source_rel,
            source_mtime_ns=stat.st_mtime_ns,
            source_size=stat.st_size,
        )
        if cached is not None:
            if isinstance(song, dict):
                song["beat_path"] = out_rel
                if song.get("bpm") is None and cached.get("bpm") is not None:
                    song["bpm"] = cached["bpm"]
            else:
                song.beat_path = out_rel
                if song.bpm is None and cached.get("bpm") is not None:
                    song.bpm = cached["bpm"]
            return cached

    samples = decode_mono_float(source_path, sample_rate=SAMPLE_RATE)
    beatmap = analyze_samples(
        samples,
        sr=SAMPLE_RATE,
        bpm=effective_bpm,
        beat_shift=float(effective_shift or 0.0),
        source=source_rel,
        source_mtime_ns=stat.st_mtime_ns,
        source_size=stat.st_size,
    )
    _write_json_atomic(out_path, beatmap)

    if isinstance(song, dict):
        song["beat_path"] = out_rel
        song["bpm"] = beatmap["bpm"]
        if beat_shift is not None:
            song["beat_shift"] = float(beat_shift)
    else:
        song.beat_path = out_rel
        song.bpm = beatmap["bpm"]
        if beat_shift is not None:
            song.beat_shift = float(beat_shift)

    if log_fn:
        title = song.get("title", "") if isinstance(song, dict) else getattr(song, "title", "")
        log_fn(
            f"节拍分析完成 [{title}]: {beatmap['bpm']} BPM "
            f"(置信度 {beatmap['bpm_confidence']:.2f}, {len(beatmap['beats'])} 拍)"
        )
    return beatmap
