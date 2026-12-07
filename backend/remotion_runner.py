from __future__ import annotations

import json
import os
import re
import shutil
import signal
import socket
import subprocess
import tempfile
import time
from pathlib import Path
from typing import Optional

from backend import download as download_mod
from backend import audio_transitions, overlay_assets, playlist_service
from backend import preprocess as preprocess_mod
from backend.errors import ApiError
from backend.settings import settings
from backend.tasks import tasks


def remotion_env() -> dict[str, str]:
    env = os.environ.copy()
    extra_paths = ["/opt/homebrew/bin", "/usr/local/bin"]
    current_path = env.get("PATH", "")
    missing = [path for path in extra_paths if path not in current_path.split(os.pathsep)]
    if missing:
        env["PATH"] = os.pathsep.join(missing + [current_path])
    return env


def npx_cmd() -> str:
    cmd = "npx.cmd" if os.name == "nt" else "npx"
    return shutil.which(cmd, path=remotion_env().get("PATH", "")) or cmd


def is_port_open(port: int) -> bool:
    for host in ("127.0.0.1", "::1"):
        try:
            with socket.create_connection((host, port), timeout=0.4):
                return True
        except OSError:
            continue
    return False


def ensure_public_links() -> None:
    remotion_dir = settings.remotion_dir
    if not remotion_dir.exists():
        return
    public_dir = remotion_dir / "public"
    public_dir.mkdir(parents=True, exist_ok=True)
    is_junction = getattr(os.path, "isjunction", lambda _path: False)

    for name in ("processed", "covers", "lyrics", "raw", "audio", "overlays"):
        target = (settings.base_dir / name).resolve()
        target.mkdir(parents=True, exist_ok=True)
        link = public_dir / name

        if os.path.lexists(link):
            try:
                if link.exists() and link.resolve() == target:
                    continue
            except OSError:
                pass
            if link.is_symlink():
                link.unlink()
            elif os.name == "nt" and is_junction(link):
                os.rmdir(link)
            else:
                continue

        if os.name == "nt":
            subprocess.run(
                ["cmd", "/c", "mklink", "/J", str(link), str(target)],
                check=True,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
        else:
            os.symlink(target, link)


def start_studio() -> dict:
    remotion_dir = settings.remotion_dir
    if not remotion_dir.exists():
        msg = "remotion/ 目录不存在"
        tasks.log(msg)
        raise ApiError(404, msg)

    studio_url = f"http://127.0.0.1:{settings.studio_port}"
    with tasks.lock:
        ensure_public_links()
        if is_port_open(settings.studio_port):
            return {"status": "running", "url": studio_url}

        proc = tasks.studio_proc
        if proc is None or proc.poll() is not None:
            log_file = remotion_dir / "studio.log"
            try:
                with open(log_file, "w", encoding="utf-8") as handle:
                    proc = subprocess.Popen(
                        [
                            npx_cmd(),
                            "remotion",
                            "studio",
                            "src/index.ts",
                            "--port",
                            str(settings.studio_port),
                            "--no-open",
                        ],
                        cwd=str(remotion_dir),
                        env=remotion_env(),
                        stdin=subprocess.DEVNULL,
                        stdout=handle,
                        stderr=subprocess.STDOUT,
                        start_new_session=(os.name != "nt"),
                    )
                    tasks.studio_proc = proc
            except Exception as exc:
                msg = f"Remotion Studio 启动失败: {exc}"
                tasks.log(msg)
                raise ApiError(500, msg) from exc

    for _ in range(30):
        if is_port_open(settings.studio_port):
            tasks.log(f"Remotion Studio 已启动: {studio_url}")
            return {"status": "started", "url": studio_url}
        if proc.poll() is not None:
            msg = "Remotion Studio 启动失败，请查看 remotion/studio.log"
            tasks.log(msg)
            raise ApiError(500, msg)
        time.sleep(0.5)

    msg = "Remotion Studio 启动超时，请查看 remotion/studio.log"
    tasks.log(msg)
    raise ApiError(504, msg)


def apply_film_grain(video_path: Path, strength: int = 6) -> bool:
    """Apply subtle temporal film grain via ffmpeg noise filter and atomically replace video_path."""
    ffmpeg = preprocess_mod.find_ffmpeg()
    if not ffmpeg or not video_path.is_file():
        return False

    tmp_out = video_path.with_suffix(".grain.tmp.mp4")
    cmd = [
        ffmpeg,
        "-y",
        "-i",
        str(video_path),
        "-vf",
        f"noise=alls={max(1, int(strength))}:allf=t",
        "-c:v",
        "libx264",
        "-crf",
        "18",
        "-preset",
        "fast",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "copy",
        str(tmp_out),
    ]
    try:
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=600)
    except subprocess.TimeoutExpired:
        tmp_out.unlink(missing_ok=True)
        return False
    if proc.returncode != 0 or not tmp_out.is_file():
        tmp_out.unlink(missing_ok=True)
        return False

    os.replace(tmp_out, video_path)
    return True


def worker_render(output_name: Optional[str], grain: bool = False) -> None:
    with tasks.lock:
        tasks.render_cancelled = False
    try:
        ensure_public_links()
        playlist = playlist_service.load_playlist()
        overlay_assets.check_assets(playlist)
        remotion_dir = settings.remotion_dir
        out_dir = settings.output_dir
        project_id = str(playlist.get("project_id") or "default")
        if re.fullmatch(r"[a-f0-9]{32}", project_id):
            out_dir = out_dir / project_id
        out_dir.mkdir(parents=True, exist_ok=True)
        sequence_name = str(playlist.get("output_sequence_name") or "music-rec-video")
        safe_name = download_mod.slug(output_name or sequence_name, "")
        out_file = out_dir / f"{safe_name}.mp4"
        try:
            audio_transitions.render_playlist_audio_transitions(
                playlist,
                settings.base_dir,
                log_fn=tasks.log,
            )
        except Exception as exc:
            tasks.log(f"音频过渡预渲染失败（将回退为等响度交叉淡化）: {exc}")

        env = remotion_env()
        node = shutil.which("node", path=env.get("PATH", "")) or "node"
        with tempfile.TemporaryDirectory() as temp_dir:
            props_file = Path(temp_dir) / "props.json"
            props_file.write_text(json.dumps({"playlist": playlist}, ensure_ascii=False), encoding="utf-8")
            tasks.log(f"启动 Remotion 渲染: {out_file.name}")
            proc = subprocess.Popen(
                [
                    node,
                    "render.mjs",
                    str(out_file),
                    str(props_file),
                    str(remotion_dir / "public"),
                    str(settings.remotion_bundle_cache_dir),
                ],
                cwd=str(remotion_dir),
                env=env,
                stdout=subprocess.PIPE,
                stderr=subprocess.STDOUT,
                text=True,
                encoding="utf-8",
                errors="replace",
                start_new_session=(os.name != "nt"),
            )
            with tasks.lock:
                tasks.render_proc = proc
            assert proc.stdout is not None
            for line in proc.stdout:
                line = line.strip()
                if not line:
                    continue
                if line.startswith("MRV_PROGRESS "):
                    progress = json.loads(line.removeprefix("MRV_PROGRESS "))
                    tasks.set_progress(progress_percent=progress["percent"])
                    tasks.log(f"已渲染 {progress['renderedFrames']}/{progress['totalFrames']} 帧")
                else:
                    tasks.log(line)

            return_code = proc.wait()
        with tasks.lock:
            cancelled = tasks.render_cancelled
        if cancelled:
            tasks.log("Remotion 渲染已手动停止")
        elif return_code == 0 and out_file.exists():
            if grain:
                tasks.log("正在应用胶片颗粒后期处理 (noise=alls=6:allf=t)...")
                if apply_film_grain(out_file):
                    tasks.log("✓ 胶片颗粒后期处理完成")
                else:
                    tasks.log("⚠ 胶片颗粒后期处理失败，保留原始渲染成片")
            tasks.set_progress(progress_percent=100)
            tasks.log(f"Remotion 成片导出成功: {out_file}")
        else:
            tasks.log(f"Remotion 渲染退出码: {return_code}")
    except Exception as exc:
        tasks.log(f"Remotion 渲染异常: {exc}")
    finally:
        with tasks.lock:
            tasks.render_proc = None


def start_render(output_name: Optional[str], grain: bool = False) -> bool:
    overlay_assets.check_assets(playlist_service.load_playlist())
    return tasks.start_exclusive(
        worker_render,
        args=(output_name, grain),
        label="Remotion 全片渲染中...",
        flag="is_rendering",
    )


def _terminate_proc(proc: object, wait_timeout: float = 2.0) -> None:
    if proc is None or proc.poll() is not None:
        return
    try:
        used_killpg = False
        if os.name != "nt":
            pid = getattr(proc, "pid", None)
            if isinstance(pid, int):
                try:
                    if os.getpgid(pid) == pid and pid != os.getpgrp():
                        os.killpg(pid, signal.SIGTERM)
                        used_killpg = True
                except OSError:
                    pass
        if not used_killpg:
            proc.terminate()
    except Exception:
        try:
            proc.kill()
        except Exception:
            pass
        return
    try:
        proc.wait(timeout=wait_timeout)
    except Exception:
        try:
            proc.kill()
        except Exception:
            pass


def cancel_render() -> dict:
    with tasks.lock:
        proc = tasks.render_proc
        if proc is None or proc.poll() is not None:
            return {"status": "idle", "message": "当前没有正在运行的 Remotion 渲染任务"}
        tasks.render_cancelled = True
    try:
        if os.name != "nt":
            os.killpg(proc.pid, signal.SIGTERM)
        else:
            proc.terminate()
    except Exception:
        try:
            proc.kill()
        except Exception:
            pass
    return {"status": "cancelled", "message": "已发送停止渲染信号"}


def shutdown_processes() -> None:
    with tasks.lock:
        studio_proc = tasks.studio_proc
        render_proc = tasks.render_proc
        if render_proc is not None and render_proc.poll() is None:
            tasks.render_cancelled = True
        tasks.studio_proc = None
        tasks.render_proc = None
    _terminate_proc(render_proc)
    _terminate_proc(studio_proc)
