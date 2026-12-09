#!/usr/bin/env python3
"""SQLite <-> PostgreSQL 16 seed parity check (used by `make verify-pg`).

Seeds a temporary SQLite file and the PostgreSQL database named by $PG_URL with the same
deterministic seed (20261207), then asserts identical row counts, a valid receipt chain on both,
and the same receipt-chain head hash.

    PG_URL=postgresql://app:app@127.0.0.1:5432/guardflow python scripts/pg_parity.py
"""
from __future__ import annotations

import json
import os
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
os.environ.setdefault("APP_LLM_MODE", "mock")

from backend.app.db import make_engine  # noqa: E402
from backend.app.seed import seed  # noqa: E402


def run(url: str) -> dict:
    engine = make_engine(url)
    try:
        return seed(engine)
    finally:
        engine.dispose()


def main() -> int:
    pg_url = os.getenv("PG_URL", "postgresql://app:app@127.0.0.1:5432/guardflow")
    with tempfile.TemporaryDirectory() as tmp:
        lite = run(f"sqlite:///{Path(tmp) / 'parity.db'}")
    pg = run(pg_url)
    keys = ("counts", "receipt_chain_valid", "head_hash")
    report = {k: {"sqlite": lite[k], "postgresql": pg[k]} for k in keys}
    print(json.dumps(report, indent=2))
    ok = all(lite[k] == pg[k] for k in keys) and lite["receipt_chain_valid"]
    print("pg parity:", "PASS" if ok else "FAIL")
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
