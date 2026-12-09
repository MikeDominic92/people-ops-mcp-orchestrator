"""Deterministic logical clock.

In `mock` mode every timestamp is `SEED_ANCHOR + 90s * tick`, where `tick` is the
number of ledger events already written. Re-running the seed (or the eval harness)
therefore reproduces identical timestamps and identical SHA-256 receipt hashes.
"""
from __future__ import annotations

import os
from datetime import datetime, timedelta, timezone

from sqlalchemy import func, select

from .config import SEED_ANCHOR

TICK_SECONDS = 90


def iso(dt: datetime) -> str:
    return dt.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _ticks(conn) -> int:
    from .db import audit_receipt_chain, pii_redaction_events

    receipts = conn.execute(select(func.count()).select_from(audit_receipt_chain)).scalar_one()
    events = conn.execute(select(func.count()).select_from(pii_redaction_events)).scalar_one()
    return int(receipts) + int(events)


def now(conn) -> str:
    if os.getenv("APP_LLM_MODE", "mock") == "mock":
        return iso(SEED_ANCHOR + timedelta(seconds=TICK_SECONDS * (_ticks(conn) + 1)))
    return iso(datetime.now(timezone.utc))
