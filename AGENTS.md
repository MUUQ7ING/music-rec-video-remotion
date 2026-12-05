# AGENTS.md

- Stack: FastAPI (`server.py`, `api/routers/`, `backend/`), React + Vite (`web/src/`), Remotion (`remotion/`).
- Commands:
  - Build: `npm --prefix web run build`
  - Types: `.venv/bin/python scripts/export_types.py`
  - Test: `.venv/bin/pytest -v -m "not slow"`
