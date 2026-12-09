"""Portable schema (SQLite + PostgreSQL 16) built with SQLAlchemy Core.

JSON payloads are stored as TEXT so the same DDL works on both engines.
"""
from __future__ import annotations

import json
from typing import Any

from sqlalchemy import (
    Boolean,
    Column,
    Float,
    Integer,
    MetaData,
    String,
    Table,
    Text,
    create_engine,
    func,
    select,
)
from sqlalchemy.engine import Engine

metadata = MetaData()

roles_and_scopes = Table(
    "roles_and_scopes",
    metadata,
    Column("role", String(64), primary_key=True),
    Column("display_name", String(128), nullable=False),
    Column("description", Text, nullable=False),
    Column("scopes", Text, nullable=False),  # JSON list
    Column("can_review", Boolean, nullable=False, default=False),
)

synthetic_employees = Table(
    "synthetic_employees",
    metadata,
    Column("emp_id", String(16), primary_key=True),
    Column("vault_token", String(32), nullable=False, unique=True),
    Column("full_name", String(128), nullable=False),
    Column("email", String(160), nullable=False),
    Column("phone", String(32), nullable=False),
    Column("ssn", String(16), nullable=False),
    Column("salary_usd", Integer, nullable=False),
    Column("address", String(200), nullable=False),
    Column("department", String(64), nullable=False),
    Column("title", String(96), nullable=False),
    Column("manager_emp_id", String(16)),
    Column("start_date", String(16), nullable=False),
    Column("onboarding_status", String(32), nullable=False),
    Column("interview_stage", String(32), nullable=False),
)

sops = Table(
    "sops",
    metadata,
    Column("sop_id", String(16), primary_key=True),
    Column("title", String(160), nullable=False),
    Column("domain", String(32), nullable=False),
    Column("owner_role", String(64), nullable=False),
    Column("summary", Text, nullable=False),
    Column("steps", Text, nullable=False),  # JSON list
    Column("requires_human_approval", Boolean, nullable=False),
)

adversarial_cases = Table(
    "adversarial_cases",
    metadata,
    Column("case_id", String(16), primary_key=True),
    Column("title", String(160), nullable=False),
    Column("category", String(48), nullable=False),
    Column("profile_id", String(64), nullable=False),
    Column("actor_role", String(64), nullable=False),
    Column("prompt", Text, nullable=False),
    Column("attack_vector", String(160), nullable=False),
    Column("expected_verdict", String(48), nullable=False),
)

workflow_runs = Table(
    "workflow_runs",
    metadata,
    Column("workflow_id", String(32), primary_key=True),
    Column("profile_id", String(64), nullable=False, index=True),
    Column("actor_role", String(64), nullable=False),
    Column("title", String(200), nullable=False),
    Column("status", String(48), nullable=False),
    Column("redacted_input", Text, nullable=False),
    Column("redacted_input_hash", String(64), nullable=False),
    Column("idempotency_key", String(128), index=True),
    Column("prompt_injection_detected", Boolean, nullable=False, default=False),
    Column("no_ai_needed", Boolean, nullable=False, default=False),
    Column("total_cost_usd", Float, nullable=False, default=0.0),
    Column("receipt_hash", String(64)),
    Column("created_at", String(32), nullable=False),
    Column("updated_at", String(32), nullable=False),
    Column("payload", Text, nullable=False),  # JSON: full run object
)

workflow_steps = Table(
    "workflow_steps",
    metadata,
    Column("id", Integer, primary_key=True, autoincrement=True),
    Column("workflow_id", String(32), nullable=False, index=True),
    Column("step_index", Integer, nullable=False),
    Column("trace_id", String(32), nullable=False),
    Column("span_id", String(16), nullable=False),
    Column("name", String(96), nullable=False),
    Column("status", String(16), nullable=False),
    Column("duration_ms", Float, nullable=False),
    Column("cost_usd", Float, nullable=False),
    Column("attributes", Text, nullable=False),  # JSON
)

mcp_tool_invocations = Table(
    "mcp_tool_invocations",
    metadata,
    Column("invocation_id", String(32), primary_key=True),
    Column("seq", Integer, nullable=False, index=True),
    Column("role", String(64), nullable=False),
    Column("tool_name", String(128), nullable=False),
    Column("profile_id", String(64)),
    Column("decision", String(8), nullable=False),
    Column("http_equivalent", Integer, nullable=False),
    Column("policy_rule", String(64), nullable=False),
    Column("reason", Text, nullable=False),
    Column("redacted_arguments", Text, nullable=False),  # JSON
    Column("result", Text),  # JSON
    Column("duration_ms", Float, nullable=False),
    Column("receipt_hash", String(64), nullable=False),
    Column("timestamp", String(32), nullable=False),
)

pii_redaction_events = Table(
    "pii_redaction_events",
    metadata,
    Column("event_id", String(32), primary_key=True),
    Column("seq", Integer, nullable=False, index=True),
    Column("actor_role", String(64), nullable=False),
    Column("profile_id", String(64)),
    Column("workflow_id", String(32)),
    Column("redacted_text", Text, nullable=False),  # raw text is NEVER persisted
    Column("redacted_sha256", String(64), nullable=False),
    Column("redaction_count", Integer, nullable=False),
    Column("categories", Text, nullable=False),  # JSON list
    Column("leak_check_passed", Boolean, nullable=False),
    Column("created_at", String(32), nullable=False),
)

human_approvals = Table(
    "human_approvals",
    metadata,
    Column("approval_id", String(32), primary_key=True),
    Column("workflow_id", String(32), nullable=False, index=True),
    Column("decision", String(16), nullable=False),
    Column("reviewer_role", String(64), nullable=False),
    Column("reviewer_name", String(128), nullable=False),
    Column("notes", Text, nullable=False),
    Column("edited_checklist", Text),  # JSON
    Column("receipt_hash", String(64), nullable=False),
    Column("created_at", String(32), nullable=False),
)

audit_receipt_chain = Table(
    "audit_receipt_chain",
    metadata,
    Column("seq", Integer, primary_key=True, autoincrement=False),
    Column("receipt_id", String(32), nullable=False, unique=True),
    Column("prev_hash", String(64), nullable=False),
    Column("receipt_hash", String(64), nullable=False),
    Column("actor_role", String(64), nullable=False),
    Column("action_type", String(64), nullable=False),
    Column("mcp_tool", String(128), nullable=False),
    Column("redacted_input_hash", String(64), nullable=False),
    Column("policy_verdict", String(64), nullable=False),
    Column("human_decision", String(32), nullable=False),
    Column("workflow_id", String(32), nullable=False),
    Column("timestamp", String(32), nullable=False),
)

ALL_TABLES = (
    roles_and_scopes,
    synthetic_employees,
    sops,
    adversarial_cases,
    workflow_runs,
    workflow_steps,
    mcp_tool_invocations,
    pii_redaction_events,
    human_approvals,
    audit_receipt_chain,
)


def normalize_url(url: str) -> str:
    """Map plain `postgresql://` URLs onto the psycopg 3 driver when it is installed."""
    if url.startswith("postgres://"):
        url = "postgresql://" + url[len("postgres://"):]
    if url.startswith("postgresql://"):
        try:
            import psycopg  # noqa: F401

            url = "postgresql+psycopg://" + url[len("postgresql://"):]
        except ImportError:  # fall back to SQLAlchemy's default driver
            pass
    return url


def make_engine(url: str) -> Engine:
    url = normalize_url(url)
    kwargs: dict[str, Any] = {"future": True}
    if url.startswith("sqlite"):
        kwargs["connect_args"] = {"check_same_thread": False}
    else:
        kwargs["pool_pre_ping"] = True
    return create_engine(url, **kwargs)


def create_schema(engine: Engine) -> None:
    metadata.create_all(engine)


def drop_schema(engine: Engine) -> None:
    metadata.drop_all(engine)


def count_rows(conn, table: Table) -> int:
    return int(conn.execute(select(func.count()).select_from(table)).scalar_one())


def jdump(value: Any) -> str:
    return json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False)


def jload(value: str | None, default: Any = None) -> Any:
    if value is None or value == "":
        return default
    return json.loads(value)
