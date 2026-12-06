# AGENTS.md

- Stack: FastAPI (`server.py`, `api/routers/`, `backend/`), React + Vite (`web/src/`), Remotion (`remotion/`).
- Rules: Beat maps live in `processed/beats/<song_id>.json`; Remotion render code must stay deterministic (no `Math.random`/`Date.now`); re-run `export_types.py` after any `backend/schema.py` change; follow `docs/UI_WORKSTATION_SPEC.md` for all workstation UI hierarchy, icons, English hardware labels, and Chinese `.control-tooltip` hover tips (enforced by `tests/test_architecture_rules.py`).
- Commands:
  - Build: `npm --prefix web run build`
  - Types: `.venv/bin/python scripts/export_types.py`
  - Test: `.venv/bin/pytest -v -m "not slow"`
  - QA: `.venv/bin/python scripts/qa_junctions.py`
