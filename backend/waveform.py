import subprocess
from array import array
from functools import lru_cache
from math import sqrt
from pathlib import Path
from sys import byteorder

from backend import preprocess


SAMPLE_RATE = 4000
MAX_SECONDS = 1800
BINS_PER_SECOND = 50
FRAMES_PER_BIN = SAMPLE_RATE // BINS_PER_SECOND
BIN_SECONDS = FRAMES_PER_BIN / SAMPLE_RATE
WaveformBin = tuple[float, float, float]


@lru_cache(maxsize=48)
def _decode_waveform(path: str, modified_ns: int, size: int) -> tuple[float, tuple[WaveformBin, ...]]:
    ffmpeg = preprocess.find_ffmpeg()
    if not ffmpeg:
        return 0, ()
    result = subprocess.run(
        [
            ffmpeg, "-nostdin", "-v", "error", "-i", path, "-map", "0:a:0",
            "-af", f"aresample={SAMPLE_RATE}:first_pts=0",
            "-ac", "2", "-ar", str(SAMPLE_RATE), "-t", str(MAX_SECONDS),
            "-c:a", "pcm_s16le", "-f", "s16le", "pipe:1",
        ],
        stdout=subprocess.PIPE,
        stderr=subprocess.DEVNULL,
        timeout=15,
        check=False,
    )
    if result.returncode or not result.stdout:
        return 0, ()
    pcm = array("h", result.stdout)
    if byteorder != "little":
        pcm.byteswap()
    frames = len(pcm) // 2
    if frames >= SAMPLE_RATE * MAX_SECONDS:
        return 0, ()

    bins = []
    for start in range(0, frames * 2, FRAMES_PER_BIN * 2):
        block = pcm[start:start + FRAMES_PER_BIN * 2]
        bins.append((
            round(min(block) / 32768, 4),
            round(max(block) / 32768, 4),
            round(sqrt(sum(sample * sample for sample in block) / len(block)) / 32768, 4),
        ))
    return frames / SAMPLE_RATE, tuple(bins)


def get_waveform(path: str) -> tuple[float, tuple[WaveformBin, ...]]:
    try:
        metadata = Path(path).stat()
        return _decode_waveform(path, metadata.st_mtime_ns, metadata.st_size)
    except (OSError, subprocess.TimeoutExpired, ValueError):
        return 0, ()
