#!/usr/bin/env python3
"""Standalone groupmm/synctoolbox MrMsDTW audio-to-audio lyrics alignment worker.

Runs inside `.venv-beats`. Maps studio-track lyric timestamps (`ref_audio`) onto
an MV audio track (`mv_audio`) even when the MV has cinematic intros, dialogue
breaks, trimmed verses/bridges, or slight tempo edits.

Usage:
  echo '{"times": [12.5, 16.0, ...]}' | .venv-beats/bin/python scripts/sync_mv_lyrics_worker.py <ref_audio> <mv_audio>

Outputs JSON on stdout:
  {
    "mode": "offset" | "warp",
    "offset": 3.0,
    "std": 0.067,
    "mapped_times": [15.5, 19.0, ...],
    "ref_duration": 210.4,
    "mv_duration": 214.2
  }
"""

from __future__ import annotations

import contextlib
import json
import subprocess
import sys
from pathlib import Path

import numpy as np
from synctoolbox.dtw.mrmsdtw import sync_via_mrmsdtw
from synctoolbox.dtw.utils import make_path_strictly_monotonic
from synctoolbox.feature.chroma import (
    pitch_to_chroma,
    quantize_chroma,
    quantized_chroma_to_CENS,
)
from synctoolbox.feature.pitch import audio_to_pitch_features

SAMPLE_RATE = 22050
FEAT_RATE = 50
CENS_DOWNSAMPLE = 5
LINEAR_STD_THRESHOLD_SEC = 0.28


def decode_mono_float32(path: str, sample_rate: int = SAMPLE_RATE) -> np.ndarray:
    proc = subprocess.run(
        [
            "ffmpeg",
            "-v",
            "error",
            "-i",
            path,
            "-vn",
            "-ac",
            "1",
            "-ar",
            str(sample_rate),
            "-f",
            "f32le",
            "-acodec",
            "pcm_f32le",
            "pipe:1",
        ],
        capture_output=True,
        timeout=90,
        check=False,
    )
    if proc.returncode != 0 or not proc.stdout:
        err = proc.stderr.decode("utf-8", errors="replace").strip()
        raise RuntimeError(f"ffmpeg decode failed for {path}: {err}")
    return np.frombuffer(proc.stdout, dtype="<f4").copy()


def extract_cens(audio: np.ndarray) -> np.ndarray:
    f_pitch = audio_to_pitch_features(
        f_audio=audio,
        Fs=SAMPLE_RATE,
        feature_rate=FEAT_RATE,
        verbose=False,
    )
    f_chroma = pitch_to_chroma(f_pitch=f_pitch)
    f_q = quantize_chroma(f_chroma)
    f_cens, _ = quantized_chroma_to_CENS(f_q, 21, CENS_DOWNSAMPLE, FEAT_RATE)
    return f_cens


def align_audio_times(ref_path: str, mv_path: str, times: list[float]) -> dict:
    y_ref = decode_mono_float32(ref_path, SAMPLE_RATE)
    y_mv = decode_mono_float32(mv_path, SAMPLE_RATE)
    ref_dur = float(y_ref.size) / SAMPLE_RATE
    mv_dur = float(y_mv.size) / SAMPLE_RATE

    f_ref = extract_cens(y_ref)
    f_mv = extract_cens(y_mv)
    eff_rate = FEAT_RATE / CENS_DOWNSAMPLE

    wp = sync_via_mrmsdtw(
        f_chroma1=f_ref,
        f_chroma2=f_mv,
        input_feature_rate=eff_rate,
        step_weights=np.array([1.5, 1.5, 2.0]),
        threshold_rec=10**6,
        verbose=False,
    )
    wp_mono = make_path_strictly_monotonic(wp)
    t_ref = wp_mono[0] / eff_rate
    t_mv = wp_mono[1] / eff_rate

    if times:
        in_arr = np.asarray(times, dtype=np.float64)
        mapped_arr = np.interp(in_arr, t_ref, t_mv)
        # Only measure linearity over lines inside the studio track body
        valid_mask = (in_arr >= 2.0) & (in_arr <= max(2.0, ref_dur - 2.0))
        eval_diffs = (mapped_arr - in_arr)[valid_mask] if np.any(valid_mask) else (mapped_arr - in_arr)
        median_offset = float(np.median(eval_diffs))
        # Robust spread (IQR/1.349 + 90th-percentile deviation) so a single intro/outro quirk doesn't false-trigger warp
        abs_dev = np.abs(eval_diffs - median_offset)
        p90_dev = float(np.percentile(abs_dev, 90)) if abs_dev.size > 0 else 0.0
        std_dev = float(np.std(eval_diffs)) if eval_diffs.size > 0 else 0.0
        mode = "offset" if (std_dev <= LINEAR_STD_THRESHOLD_SEC and p90_dev <= 0.45) else "warp"
        mapped_times = [round(max(0.0, float(t)), 3) for t in mapped_arr]
    else:
        diffs = t_mv - t_ref
        median_offset = float(np.median(diffs))
        std_dev = float(np.std(diffs))
        mode = "offset" if std_dev <= LINEAR_STD_THRESHOLD_SEC else "warp"
        mapped_times = []

    return {
        "mode": mode,
        "offset": round(median_offset, 2),
        "std": round(std_dev, 3),
        "mapped_times": mapped_times,
        "ref_duration": round(ref_dur, 2),
        "mv_duration": round(mv_dur, 2),
    }


def main(argv: list[str]) -> int:
    if len(argv) < 2:
        sys.stderr.write("Usage: sync_mv_lyrics_worker.py <ref_audio> <mv_audio>\n")
        return 2
    ref_path = str(Path(argv[0]))
    mv_path = str(Path(argv[1]))
    times: list[float] = []
    if not sys.stdin.isatty():
        raw = sys.stdin.read().strip()
        if raw:
            payload = json.loads(raw)
            if isinstance(payload, dict) and isinstance(payload.get("times"), list):
                times = [float(x) for x in payload["times"]]
    try:
        with contextlib.redirect_stdout(sys.stderr):
            res = align_audio_times(ref_path, mv_path, times)
    except Exception as exc:
        res = {"error": str(exc)}
    sys.stdout.write(json.dumps(res, ensure_ascii=False) + "\n")
    sys.stdout.flush()
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
