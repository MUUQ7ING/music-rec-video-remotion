"""Smart Playlist Orderer — combines BPM, Camelot harmonic key, and AI genre/mood flow."""

from __future__ import annotations

import re
from pathlib import Path
from typing import Any, Callable, Optional

from backend import agent_core
from backend import music_analyzer as analyzer_mod


def _parse_camelot(code: Optional[str]) -> Optional[tuple[int, str]]:
    if not code:
        return None
    m = re.fullmatch(r"(\d{1,2})([AB])", code.strip().upper())
    if not m:
        return None
    num = int(m.group(1))
    if not (1 <= num <= 12):
        return None
    return num, m.group(2)


def _pair_cost(a: dict[str, Any], b: dict[str, Any]) -> float:
    cost = 0.0
    bpm_a, bpm_b = a.get("bpm"), b.get("bpm")
    if isinstance(bpm_a, (int, float)) and isinstance(bpm_b, (int, float)) and bpm_a > 0 and bpm_b > 0:
        best_ratio = min(
            abs(bpm_a - bpm_b * mult) / max(bpm_a, bpm_b * mult)
            for mult in (0.5, 1.0, 2.0)
        )
        cost += best_ratio * 10.0
    else:
        cost += 1.2

    cam_a, cam_b = _parse_camelot(a.get("camelot")), _parse_camelot(b.get("camelot"))
    if cam_a and cam_b:
        if cam_a == cam_b:
            cost += 0.0
        elif cam_a[0] == cam_b[0] or (cam_a[1] == cam_b[1] and ((cam_a[0] - cam_b[0]) % 12 in (1, 11))):
            cost += 0.35
        else:
            cost += 2.2
    else:
        cost += 0.8

    ea, eb = a.get("energy"), b.get("energy")
    if isinstance(ea, int) and isinstance(eb, int):
        cost += abs(eb - ea) * 0.25
    return cost


def _deterministic_harmonic_order(items: list[dict[str, Any]]) -> list[int]:
    """Greedy nearest-neighbor harmonic + BPM ordering starting from track 0."""
    n = len(items)
    if n <= 2:
        return list(range(n))
    remaining = set(range(1, n))
    order = [0]
    while remaining:
        cur = items[order[-1]]
        nxt = min(remaining, key=lambda idx: (_pair_cost(cur, items[idx]), idx))
        order.append(nxt)
        remaining.remove(nxt)
    return order


def validate_permutation(indices: Any, count: int) -> Optional[list[int]]:
    if not isinstance(indices, list) or len(indices) != count:
        return None
    out: list[int] = []
    seen: set[int] = set()
    for val in indices:
        if isinstance(val, bool) or not isinstance(val, int):
            return None
        if val < 0 or val >= count or val in seen:
            return None
        seen.add(val)
        out.append(val)
    return out


def suggest_playlist_order(
    songs: list[dict[str, Any]],
    project_root: Path,
    *,
    cfg: Optional[dict[str, Any]] = None,
    log_fn: Optional[Callable[[str], None]] = None,
) -> dict[str, Any]:
    """Suggest an optimal song ordering based on BPM, Camelot key, and genre/mood flow."""
    n = len(songs)
    if n < 2:
        return {
            "ordered_indices": list(range(n)),
            "rationale": "曲目不足两首，无需调整顺序。",
            "transitions": [],
            "engine": "local_harmonic",
        }

    enriched: list[dict[str, Any]] = []
    for i, song in enumerate(songs):
        bpm, camelot = analyzer_mod._read_beat_summary(song, project_root)
        profile = song.get("music_profile") if isinstance(song.get("music_profile"), dict) else {}
        enriched.append({
            "index": i,
            "title": str(song.get("title") or "").strip(),
            "artist": str(song.get("artist") or "").strip(),
            "bpm": bpm,
            "camelot": camelot,
            "genre": str(profile.get("genre") or "").strip(),
            "subgenre": str(profile.get("subgenre") or "").strip(),
            "mood": profile.get("mood") if isinstance(profile.get("mood"), list) else [],
            "energy": profile.get("energy") if isinstance(profile.get("energy"), int) else None,
        })

    if agent_core.is_configured(cfg):
        system_prompt = (
            "你是资深音乐电台编排师与 DJ。请综合 BPM 过渡平滑度（支持半拍/双倍拍衔接）、"
            "Camelot 调性和谐度（同调、相邻数字或同数字 A/B 切换最和谐）以及曲风与情绪能量曲线，"
            "为以下歌单给出最丝滑的播放顺序。\n"
            f"必须返回 JSON 对象，包含：\n"
            f"- ordered_indices: 包含 0 到 {n - 1} 每个整数恰好一次的数组\n"
            f"- rationale: 1-2 句中文整体编排思路\n"
            f"- transitions: 长度为 {n} 的中文短句数组，分别说明排在该位置的曲目衔接理由（不超过 24 字）。"
        )
        lines = []
        for item in enriched:
            parts = [
                f"[{item['index']}] {item['title']} - {item['artist']}",
                f"BPM={item['bpm'] or '未知'}",
                f"调性={item['camelot'] or '未知'}",
            ]
            if item["genre"] or item["subgenre"]:
                parts.append(f"曲风={item['genre']}/{item['subgenre']}".strip("/"))
            if item["mood"]:
                parts.append(f"情绪={'·'.join(str(m) for m in item['mood'])}")
            if item["energy"] is not None:
                parts.append(f"能量={item['energy']}/10")
            lines.append(" | ".join(parts))

        parsed, engine = agent_core.call_agent_json(
            system_prompt,
            "\n".join(lines),
            cfg=cfg,
            max_tokens=1100,
            log_fn=log_fn,
            tag="Playlist Orderer",
        )
        if parsed is not None:
            valid = validate_permutation(parsed.get("ordered_indices"), n)
            if valid is not None:
                raw_trans = parsed.get("transitions")
                transitions = [
                    str(raw_trans[i] or "").strip()[:60] if isinstance(raw_trans, list) and i < len(raw_trans) else ""
                    for i in range(n)
                ]
                return {
                    "ordered_indices": valid,
                    "rationale": str(parsed.get("rationale") or "已按 BPM、调性与曲风情绪曲线优化排序。").strip()[:240],
                    "transitions": transitions,
                    "engine": engine or "agent",
                }

    # Deterministic BPM + Camelot fallback when no Agent is configured or output is invalid
    fallback_order = _deterministic_harmonic_order(enriched)
    transitions = []
    for pos, idx in enumerate(fallback_order):
        cur = enriched[idx]
        if pos == 0:
            transitions.append("保持开场定调")
        else:
            prev = enriched[fallback_order[pos - 1]]
            notes = []
            if prev["bpm"] and cur["bpm"]:
                notes.append(f"BPM {round(prev['bpm'])}→{round(cur['bpm'])}")
            if prev["camelot"] and cur["camelot"]:
                notes.append(f"调性 {prev['camelot']}→{cur['camelot']}")
            transitions.append(" · ".join(notes) if notes else "顺接过渡")
    return {
        "ordered_indices": fallback_order,
        "rationale": "基于 BPM 与 Camelot 调性相近度生成的本地和谐排序（配置 AI 模型后可结合曲风与情绪曲线编排）。",
        "transitions": transitions,
        "engine": "local_harmonic",
    }
