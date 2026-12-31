"""AI Music Style / Genre / Mood / Visual Stage & Copy Analyzer."""

from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any, Callable, Optional

from backend import agent_core
from backend.schema import MusicProfile

VALID_STAGES = ("mv", "fluid", "cover", "lyric_stage")
VALID_MODIFIERS = (
    "beat_pulse",
    "float_3d",
    "glitch",
    "retro_crt",
    "vinyl_sleeve",
    "spectrum_terrain",
    "waveform_aura",
    "cyber_hud",
    "radial_spectrum",
    "led_vu_matrix",
    "neon_ribbons",
    "background_particles",
    "grid_background",
    "flow_lyrics",
)
STAGE_CONFLICT_MODIFIERS: dict[str, set[str]] = {
    "fluid": {"beat_pulse", "float_3d", "vinyl_sleeve"},
    "lyric_stage": {"flow_lyrics"},
}


def _read_beat_summary(song: dict[str, Any], project_root: Path) -> tuple[Optional[float], Optional[str]]:
    bpm = song.get("bpm")
    camelot: Optional[str] = None
    beat_rel = str(song.get("beat_path") or "").strip()
    if beat_rel:
        cand = Path(beat_rel) if Path(beat_rel).is_absolute() else (project_root / beat_rel)
        if cand.is_file():
            try:
                data = json.loads(cand.read_text(encoding="utf-8"))
                if not bpm and isinstance(data.get("bpm"), (int, float)) and data["bpm"] > 0:
                    bpm = float(data["bpm"])
                key_obj = data.get("key")
                if isinstance(key_obj, dict) and key_obj.get("camelot"):
                    camelot = str(key_obj["camelot"]).strip()
            except Exception:
                pass
    return (round(float(bpm), 1) if isinstance(bpm, (int, float)) and bpm > 0 else None), camelot


def _read_lyrics_excerpt(song: dict[str, Any], project_root: Path, max_lines: int = 16) -> str:
    rel = str(song.get("lyrics_path") or "").strip()
    if not rel:
        return ""
    cand = Path(rel) if Path(rel).is_absolute() else (project_root / rel)
    if not cand.is_file():
        return ""
    try:
        data = json.loads(cand.read_text(encoding="utf-8"))
        lines = data.get("lines") if isinstance(data, dict) else data
        if not isinstance(lines, list):
            return ""
        picked: list[str] = []
        for item in lines[:max_lines]:
            if isinstance(item, dict):
                txt = str(item.get("orig") or item.get("text") or "").strip()
                tr = str(item.get("trans") or item.get("translation") or "").strip()
                if txt:
                    picked.append(f"{txt} ({tr})" if tr else txt)
        return "\n".join(picked)
    except Exception:
        return ""


def sanitize_music_profile(raw: dict[str, Any], *, has_mv: bool) -> MusicProfile:
    """Strictly validate and filter LLM output into a clean MusicProfile."""
    genre = str(raw.get("genre") or "").strip()[:48]
    subgenre = str(raw.get("subgenre") or "").strip()[:48]
    raw_mood = raw.get("mood")
    mood: list[str] = []
    if isinstance(raw_mood, list):
        for item in raw_mood:
            token = str(item or "").strip()[:20]
            if token and token not in mood:
                mood.append(token)
            if len(mood) >= 4:
                break
    elif isinstance(raw_mood, str) and raw_mood.strip():
        mood = [m.strip()[:20] for m in raw_mood.replace("、", ",").split(",") if m.strip()][:4]

    energy_val = raw.get("energy")
    energy: Optional[int] = None
    if isinstance(energy_val, (int, float)) and not isinstance(energy_val, bool):
        energy = max(1, min(10, int(round(energy_val))))

    summary = str(raw.get("summary") or "").strip()[:240]
    copy_draft = str(raw.get("copy_draft") or "").strip()[:600]

    req_stage = str(raw.get("recommended_stage") or "").strip().lower()
    if req_stage not in VALID_STAGES:
        req_stage = "mv" if has_mv else "cover"
    if req_stage == "mv" and not has_mv:
        req_stage = "cover"

    conflicts = STAGE_CONFLICT_MODIFIERS.get(req_stage, set())
    raw_mods = raw.get("recommended_modifiers")
    mods: list[str] = []
    if isinstance(raw_mods, list):
        for m in raw_mods:
            mid = str(m or "").strip()
            if mid in VALID_MODIFIERS and mid not in conflicts and mid not in mods:
                mods.append(mid)
            if len(mods) >= 3:
                break

    return MusicProfile(
        genre=genre,
        subgenre=subgenre,
        mood=mood,
        energy=energy,
        summary=summary,
        copy_draft=copy_draft,
        recommended_stage=req_stage,
        recommended_modifiers=mods,
    )


def analyze_song_music_profile(
    song: dict[str, Any],
    project_root: Path,
    *,
    cfg: Optional[dict[str, Any]] = None,
    log_fn: Optional[Callable[[str], None]] = None,
) -> tuple[MusicProfile, str]:
    """Analyze a song's genre, subgenre, mood, energy, copy draft, and visual stage/FX suggestion."""
    title = str(song.get("title") or "").strip()
    artist = str(song.get("artist") or "").strip()
    album = str(song.get("album") or "").strip()
    has_mv = bool(str(song.get("file_path") or "").strip())
    bpm, camelot = _read_beat_summary(song, project_root)
    include_lyrics = os.getenv("MRV_AI_INCLUDE_LYRICS", "1").lower() not in {"0", "false", "no", "off"}
    lyrics_excerpt = _read_lyrics_excerpt(song, project_root) if include_lyrics else ""

    system_prompt = (
        "你是专业的音乐策展人、DJ 与音乐推荐视频导演。请根据曲目信息分析其曲风、子风格、情绪能量，"
        "写出一段适合短视频推荐的中文推荐文案草稿（2-3 句，自然克制、有画面感，不要营销号腔），"
        "并推荐合适的视觉舞台（recommended_stage，只能从 mv / fluid / cover / lyric_stage 中选一个；"
        "若无 MV 禁止选 mv）和 1-3 个叠加修饰器（recommended_modifiers，只能从 "
        + ", ".join(VALID_MODIFIERS)
        + " 中选择，fluid 不能搭配 beat_pulse/float_3d/vinyl_sleeve，lyric_stage 不能搭配 flow_lyrics）。\n"
        "只返回 JSON 对象，字段：genre, subgenre, mood (字符串数组, 2-4个中文情绪词), "
        "energy (1-10整数), summary (一句话编曲/听感亮点), copy_draft (中文推荐文案), "
        "recommended_stage, recommended_modifiers (字符串数组)。"
    )
    user_lines = [
        f"歌名：{title}",
        f"歌手：{artist}",
        f"专辑：{album or '未知'}",
        f"BPM：{bpm if bpm else '未知'}",
        f"调性(Camelot)：{camelot or '未知'}",
        f"是否有本地 MV：{'有' if has_mv else '无（纯音频/封面）'}",
    ]
    if lyrics_excerpt:
        user_lines.append(f"歌词节选：\n{lyrics_excerpt}")

    parsed, engine = agent_core.call_agent_json(
        system_prompt,
        "\n".join(user_lines),
        cfg=cfg,
        max_tokens=900,
        log_fn=log_fn,
        tag="Music Analyzer",
    )
    if parsed is None:
        raise RuntimeError("请先在「批量与账号工具 → AI」中配置可用模型或本机订阅 CLI（Codex / Gemini / Claude）")

    return sanitize_music_profile(parsed, has_mv=has_mv), engine
