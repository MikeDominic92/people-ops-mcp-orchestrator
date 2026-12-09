#!/usr/bin/env python3
"""Seed GuardFlow's deterministic zero-PII synthetic dataset (seed=20261207).

Usage:
    python scripts/seed_synthetic.py [--database-url sqlite:///./guardflow_demo.db]

Seeding logic lives in `backend/app/seed.py` (random.Random(20261207), timestamps
anchored to 2026-12-07T09:00:00Z) so the API's `POST /api/demo/reset` and this
script produce identical rows and SHA-256 receipt hashes.
"""
from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
os.environ.setdefault("APP_LLM_MODE", "mock")

from backend.app.config import get_settings  # noqa: E402
from backend.app.db import make_engine  # noqa: E402
from backend.app.seed import seed  # noqa: E402


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--database-url", default=None, help="Defaults to $DATABASE_URL or sqlite:///./guardflow_demo.db")
    args = parser.parse_args()
    settings = get_settings(args.database_url)
    engine = make_engine(settings.database_url)
    result = seed(engine)
    engine.dispose()
    result["db_mode"] = settings.db_mode
    print(json.dumps(result, indent=2))
    expected = {"employees": 30, "sops": 15, "workflow_runs": 12, "adversarial_cases": 8}
    ok = all(result["counts"][k] == v for k, v in expected.items()) and result["receipt_chain_valid"]
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
