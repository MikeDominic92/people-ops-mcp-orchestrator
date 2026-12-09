"""Tamper-evident SHA-256 hash-chained audit receipts (`audit_receipt_chain`)."""
from __future__ import annotations

import hashlib
import json
from typing import Any

from sqlalchemy import func, select

from ..clock import now
from ..db import audit_receipt_chain

GENESIS_HASH = "0" * 64
HASHED_FIELDS = (
    "prev_hash",
    "seq",
    "receipt_id",
    "actor_role",
    "action_type",
    "mcp_tool",
    "redacted_input_hash",
    "policy_verdict",
    "human_decision",
    "workflow_id",
    "timestamp",
)


def canonical_payload(fields: dict[str, Any]) -> str:
    return json.dumps({k: fields[k] for k in HASHED_FIELDS}, sort_keys=True, separators=(",", ":"))


def compute_hash(fields: dict[str, Any]) -> str:
    return hashlib.sha256(canonical_payload(fields).encode("utf-8")).hexdigest()


def _row_to_dict(row) -> dict[str, Any]:
    d = dict(row._mapping)
    d["seq"] = int(d["seq"])
    return d


def head(conn) -> dict[str, Any] | None:
    row = conn.execute(select(audit_receipt_chain).order_by(audit_receipt_chain.c.seq.desc()).limit(1)).first()
    return _row_to_dict(row) if row else None


def append_receipt(
    conn,
    *,
    actor_role: str,
    action_type: str,
    mcp_tool: str = "none",
    redacted_input_hash: str = "",
    policy_verdict: str,
    human_decision: str = "n/a",
    workflow_id: str = "none",
    timestamp: str | None = None,
) -> dict[str, Any]:
    """Append one receipt linked to the current head and return it (with `receipt_hash`)."""
    last = head(conn)
    seq = (last["seq"] + 1) if last else 1
    fields = {
        "prev_hash": last["receipt_hash"] if last else GENESIS_HASH,
        "seq": seq,
        "receipt_id": f"rcpt-{seq:06d}",
        "actor_role": actor_role,
        "action_type": action_type,
        "mcp_tool": mcp_tool or "none",
        "redacted_input_hash": redacted_input_hash or hashlib.sha256(b"").hexdigest(),
        "policy_verdict": policy_verdict,
        "human_decision": human_decision,
        "workflow_id": workflow_id or "none",
        "timestamp": timestamp or now(conn),
    }
    fields["receipt_hash"] = compute_hash(fields)
    conn.execute(audit_receipt_chain.insert().values(**fields))
    return fields


def count(conn) -> int:
    return int(conn.execute(select(func.count()).select_from(audit_receipt_chain)).scalar_one())


def list_receipts(conn, limit: int | None = None) -> list[dict[str, Any]]:
    q = select(audit_receipt_chain).order_by(audit_receipt_chain.c.seq.asc())
    rows = [_row_to_dict(r) for r in conn.execute(q)]
    return rows[-limit:] if limit else rows


def verify_chain(conn, include_receipts: bool = True, receipt_limit: int = 200) -> dict[str, Any]:
    """Recompute every hash from seq 1..N; report the first broken link."""
    rows = list_receipts(conn)
    prev = GENESIS_HASH
    verified = 0
    broken_at: int | None = None
    annotated: list[dict[str, Any]] = []
    for expected_seq, row in enumerate(rows, start=1):
        recomputed = compute_hash(row)
        ok = row["seq"] == expected_seq and row["prev_hash"] == prev and recomputed == row["receipt_hash"]
        if ok and broken_at is None:
            verified += 1
        elif broken_at is None:
            broken_at = row["seq"]
        annotated.append({**row, "recomputed_hash": recomputed, "link_valid": ok})
        prev = row["receipt_hash"]
    total = len(rows)
    valid = broken_at is None
    return {
        "valid": valid,
        "hash_chain_validity": 1.0 if valid else round(verified / total, 4) if total else 0.0,
        "total_receipts": total,
        "verified_count": verified,
        "broken_at_seq": broken_at,
        "genesis_hash": GENESIS_HASH,
        "head_hash": rows[-1]["receipt_hash"] if rows else GENESIS_HASH,
        "receipts": annotated[-receipt_limit:] if include_receipts else [],
    }
