"""Reusable Agent Core — unified CLI (Codex / Gemini / Claude) & OpenAI-compatible API JSON runner.

Provides a shared transport and skill registry on top of the workstation's existing
agent configuration (`mv_scout.load_agent_config`), so MV Scout, Music Analyzer,
Playlist Orderer, and future conversational Agent companions share one auth/config path.
"""

from __future__ import annotations

import os
from pathlib import Path
from typing import Any, Callable, Optional

from backend import mv_scout as mv_scout_mod
from backend.settings import settings

AGENT_SKILLS: dict[str, dict[str, str]] = {
    "mv_scout": {
        "name": "MV Scout",
        "description": "检索并排雷候选 MV（识别静态封面伪 MV 并择优推荐）",
    },
    "music_analyze": {
        "name": "Music Analyzer",
        "description": "分析曲风、子风格、情绪能量、推荐文案草稿与视觉舞台/FX 搭配",
    },
    "playlist_order": {
        "name": "Playlist Orderer",
        "description": "综合 BPM、Camelot 调性与曲风情绪曲线给出整单排歌建议",
    },
}


def get_agent_config(config_path: Path | None = None) -> dict[str, Any]:
    return mv_scout_mod.load_agent_config(config_path)


def is_configured(cfg: Optional[dict[str, Any]] = None) -> bool:
    return mv_scout_mod.is_agent_configured(cfg or get_agent_config())


def call_agent_json(
    system_prompt: str,
    user_prompt: str,
    *,
    cfg: Optional[dict[str, Any]] = None,
    max_tokens: int = 1000,
    timeout: float = 40.0,
    log_fn: Optional[Callable[[str], None]] = None,
    tag: str = "Agent",
) -> tuple[Optional[dict[str, Any]], str]:
    """Call configured CLI or OpenAI-compatible API and parse a JSON object response.

    Returns (parsed_dict_or_none, engine_label).
    """
    log = log_fn or (lambda _m: None)
    active_cfg = cfg if cfg is not None else get_agent_config()
    if not mv_scout_mod.is_agent_configured(active_cfg):
        return None, ""

    mode = str(active_cfg.get("provider_mode") or "auto").strip().lower()
    if mode in ("auto", "cli"):
        tool_name, exe = mv_scout_mod.resolve_cli_tool(active_cfg)
        if exe and tool_name:
            combined = f"{system_prompt}\n\n{user_prompt}\n\n请只输出合法 JSON 对象，不要包含 Markdown 代码块或多余解释。"
            env = os.environ.copy()
            env["PATH"] = mv_scout_mod._augmented_cli_search_path()
            work_dir = settings.cache_dir / "agent-work"
            work_dir.mkdir(parents=True, exist_ok=True)
            try:
                if tool_name == "codex":
                    cmd = [exe, "exec", "--skip-git-repo-check", "--sandbox", "read-only", combined]
                elif tool_name == "gemini":
                    cmd = [exe, "-p", combined, "--output-format", "json"]
                else:
                    cmd = [exe, "-p", combined, "--output-format", "json"]
                log(f"[{tag}] 调用本地订阅 CLI ({tool_name})...")
                proc = mv_scout_mod._run_cli_process(cmd, cwd=str(work_dir), env=env, timeout=timeout)
                parsed = mv_scout_mod._extract_json_object((proc.stdout or "").strip())
                if parsed is not None:
                    return parsed, f"cli_{tool_name}"
                log(f"[{tag}] {tool_name} CLI 未返回有效 JSON (exit={proc.returncode})")
            except Exception as exc:
                log(f"[{tag}] {tool_name} CLI 调用异常: {exc}")
            if mode == "cli":
                return None, ""

    # OpenAI-compatible API fallback / explicit API mode
    base_url = str(active_cfg.get("base_url") or "").strip()
    model = str(active_cfg.get("model") or "").strip()
    api_key = str(active_cfg.get("api_key") or "").strip()
    if not (base_url and model and (api_key or mv_scout_mod._is_local_endpoint(base_url))):
        return None, ""

    try:
        log(f"[{tag}] 调用模型 API ({model})...")
        messages = [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt},
        ]
        endpoint = f"{base_url.rstrip('/')}/chat/completions"
        headers = {"Content-Type": "application/json"}
        if api_key:
            headers["Authorization"] = f"Bearer {api_key}"
        payload = {
            "model": model,
            "messages": messages,
            "temperature": 0.2,
            "max_tokens": max_tokens,
        }
        resp = mv_scout_mod.http_client.post(endpoint, headers=headers, json=payload, timeout=timeout)
        if resp.status_code != 200:
            log(f"[{tag}] 模型 API 返回 HTTP {resp.status_code}")
            return None, ""
        body = resp.json()
        raw_text = (((body.get("choices") or [{}])[0].get("message") or {}).get("content") or "")
        if isinstance(raw_text, list):
            raw_text = "".join(str(part.get("text") or "") for part in raw_text if isinstance(part, dict))
        parsed = mv_scout_mod._extract_json_object(str(raw_text))
        if parsed is not None:
            return parsed, f"api_{model}"
        log(f"[{tag}] 模型 API 未返回有效 JSON")
        return None, ""
    except Exception as exc:
        log(f"[{tag}] 模型 API 调用异常: {exc}")
        return None, ""
