from __future__ import annotations

import asyncio
import json

from fastapi import APIRouter
from fastapi.responses import StreamingResponse

from backend import tasks as tasks_mod

router = APIRouter()


@router.get("/api/status")
def get_status_api():
    return tasks_mod.tasks.snapshot()


@router.post("/api/logs/clear")
def clear_logs_api():
    tasks_mod.tasks.clear_logs()
    return {"status": "ok"}


@router.get("/api/events")
def events_api():
    async def stream():
        subscriber, snapshot = tasks_mod.tasks.subscribe()
        try:
            yield f"data: {json.dumps(snapshot, ensure_ascii=False)}\n\n"
            while True:
                try:
                    snapshot = await asyncio.wait_for(subscriber.get(), timeout=15)
                except asyncio.TimeoutError:
                    yield ": keepalive\n\n"
                else:
                    yield f"data: {json.dumps(snapshot, ensure_ascii=False)}\n\n"
        finally:
            tasks_mod.tasks.unsubscribe(subscriber)

    return StreamingResponse(
        stream(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )
