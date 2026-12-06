# AGENTS.md

- Stack: FastAPI (`server.py`, `api/routers/`, `backend/`), React + Vite (`web/src/`), Remotion (`remotion/`).
- Rules: Beat maps live in `processed/beats/<song_id>.json`; Remotion render code must stay deterministic (no `Math.random`/`Date.now`); re-run `export_types.py` after any `backend/schema.py` change.
- Commands:
  - Build: `npm --prefix web run build`
  - Types: `.venv/bin/python scripts/export_types.py`
  - Test: `.venv/bin/pytest -v -m "not slow"`
  - QA: `.venv/bin/python scripts/qa_junctions.py`
