#!/usr/bin/env python3
"""GuardFlow zero-key local boot.

    python run.py            # http://127.0.0.1:8000  (mock LLM, auto-seeded SQLite, no login)
    python run.py --reseed   # wipe and reseed the deterministic demo data first

Serves the API plus `frontend/dist` when built; otherwise `/` returns JSON info.
"""
from __future__ import annotations

import argparse
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
os.chdir(ROOT)
sys.path.insert(0, str(ROOT))

os.environ.setdefault("APP_ENV", "development")
os.environ.setdefault("APP_LLM_MODE", "mock")
os.environ.setdefault("APP_DEFAULT_PROFILE", "deepgram-people-ai-ops")
os.environ.setdefault("DATABASE_URL", "sqlite:///./guardflow_demo.db")


def main() -> int:
    parser = argparse.ArgumentParser(description="Boot GuardFlow locally (zero keys, zero login).")
    parser.add_argument("--host", default=os.getenv("HOST", "127.0.0.1"))
    parser.add_argument("--port", type=int, default=int(os.getenv("PORT", "8000")))
    parser.add_argument("--reseed", action="store_true", help="Reset deterministic seed=20261207 before serving")
    args = parser.parse_args()

    import uvicorn

    from backend.app.config import FRONTEND_DIST, get_settings
    from backend.app.db import make_engine
    from backend.app.main import create_app
    from backend.app.seed import seed

    settings = get_settings()
    if args.reseed:
        seed(make_engine(settings.database_url))
    app = create_app(settings.database_url)
    ui = "frontend/dist" if (FRONTEND_DIST / "index.html").exists() else "not built (JSON info at /)"
    print(f"GuardFlow  http://{args.host}:{args.port}  llm_mode={settings.llm_mode}  db={settings.db_mode}  ui={ui}")
    uvicorn.run(app, host=args.host, port=args.port, log_level="info")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
