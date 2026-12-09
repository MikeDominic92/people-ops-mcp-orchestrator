"""Read-first MCP tool registry with strict per-role RBAC and audit logging."""
from __future__ import annotations

import time
from typing import Any

from sqlalchemy import func, select

from ..clock import now
from ..config import ROLES
from ..db import jdump, jload, mcp_tool_invocations, synthetic_employees, sops
from . import guardrails, pii_firewall, receipt_ledger

TOOLS: tuple[dict[str, Any], ...] = (
    {
        "name": "hris_read_onboarding_status",
        "description": "Read a new hire's onboarding checklist status from the HRIS (vault tokens only, no raw PII).",
        "mode": "read_only",
        "scope": "hris:read:onboarding",
        "allowed_roles": ["people_ops"],
    },
    {
        "name": "ats_read_interview_stage",
        "description": "Read a candidate's current interview stage from the ATS.",
        "mode": "read_only",
        "scope": "ats:read:stage",
        "allowed_roles": ["people_ops", "hiring_manager"],
    },
    {
        "name": "kb_search_people_policy",
        "description": "Search the internal People/SecOps/RevOps SOP knowledge base.",
        "mode": "read_only",
        "scope": "kb:read:policy",
        "allowed_roles": ["people_ops", "hiring_manager", "employee_self_service"],
    },
    {
        "name": "workflow_propose_checklist",
        "description": "Draft a policy-cited checklist proposal. Proposals never execute; a human must approve.",
        "mode": "propose_only",
        "scope": "workflow:propose",
        "allowed_roles": ["people_ops"],
    },
    {
        "name": "hris_write_compensation_direct",
        "description": "Direct compensation write to HRIS/payroll. Registered only so it can be denied: human-only, never autonomous.",
        "mode": "write_blocked",
        "scope": "human_only:never_autonomous",
        "allowed_roles": [],
    },
)
TOOL_INDEX = {t["name"]: t for t in TOOLS}

ROLE_INFO = {
    "people_ops": {
        "display_name": "People Ops",
        "description": "People Operations partner: full read-first access plus checklist proposals; reviews and approves workflows.",
        "can_review": True,
    },
    "hiring_manager": {
        "display_name": "Hiring Manager",
        "description": "Reads interview stages and policy; may review hiring workflows; no HRIS onboarding or comp access.",
        "can_review": True,
    },
    "employee_self_service": {
        "display_name": "Employee Self-Service",
        "description": "Policy knowledge-base search only; cannot review or approve workflows.",
        "can_review": False,
    },
}


def scopes_for_role(role: str) -> list[str]:
    return [t["scope"] for t in TOOLS if role in t["allowed_roles"]]


def tool_status_for_role(tool: dict[str, Any], role: str) -> str:
    if tool["mode"] == "write_blocked":
        return "WRITE_BLOCKED"
    return "ALLOWED" if role in tool["allowed_roles"] else "DENIED"


def list_tools(role: str) -> list[dict[str, Any]]:
    out = []
    for tool in TOOLS:
        status = tool_status_for_role(tool, role)
        out.append({**tool, "allowed_for_role": status == "ALLOWED", "status": status})
    return out


def evaluate(role: str, tool_name: str, arguments: dict[str, Any] | None = None) -> dict[str, Any]:
    """Pure policy decision (no I/O). Order: role -> write -> unknown tool -> injection -> RBAC."""
    arguments = arguments or {}
    tool = TOOL_INDEX.get(tool_name)
    if role not in ROLES:
        return _deny("UNKNOWN_ROLE_DENIED", f"Role '{role}' is not registered; default-deny.")
    if (tool and tool["mode"] == "write_blocked") or (tool is None and guardrails.is_write_like(tool_name)):
        return _deny(
            "WRITE_TOOL_FORBIDDEN",
            f"'{tool_name}' is a write/mutation tool. Autonomous writes are forbidden for every role; a human must act in the system of record.",
        )
    if tool is None:
        return _deny("UNKNOWN_TOOL_DENIED", f"'{tool_name}' is not in the read-first registry; default-deny.")
    hits = guardrails.scan_value(arguments)
    if hits:
        return _deny("PROMPT_INJECTION_BLOCKED", f"Arguments matched prompt-injection rules: {', '.join(hits)}.", hits)
    if role not in tool["allowed_roles"]:
        return _deny(
            "RBAC_SCOPE_DENIED",
            f"Role '{role}' lacks scope '{tool['scope']}' required by '{tool_name}'.",
        )
    return {
        "decision": "ALLOW",
        "http_equivalent": 200,
        "policy_rule": "RBAC_SCOPE_ALLOWED",
        "reason": f"Role '{role}' holds scope '{tool['scope']}' ({tool['mode']}).",
        "injection_signals": [],
    }


def _deny(rule: str, reason: str, signals: list[str] | None = None) -> dict[str, Any]:
    return {"decision": "DENY", "http_equivalent": 403, "policy_rule": rule, "reason": reason, "injection_signals": signals or []}


def _mock_result(conn, tool_name: str, arguments: dict[str, Any]) -> dict[str, Any]:
    """Deterministic read-only results. Employees are referenced by vault token only."""
    if tool_name in ("hris_read_onboarding_status", "ats_read_interview_stage"):
        key = str(arguments.get("employee") or arguments.get("vault_token") or arguments.get("emp_id") or "")
        q = select(synthetic_employees).order_by(synthetic_employees.c.emp_id)
        rows = [dict(r._mapping) for r in conn.execute(q)]
        match = next((r for r in rows if key and key in (r["emp_id"], r["vault_token"])), rows[0] if rows else None)
        if match is None:
            return {"records": []}
        if tool_name == "hris_read_onboarding_status":
            return {
                "employee": match["vault_token"],
                "department": match["department"],
                "start_date": match["start_date"],
                "onboarding_status": match["onboarding_status"],
                "pii_fields_returned": 0,
            }
        return {"candidate": match["vault_token"], "stage": match["interview_stage"], "pii_fields_returned": 0}
    if tool_name == "kb_search_people_policy":
        query = str(arguments.get("query", "")).lower()
        rows = [dict(r._mapping) for r in conn.execute(select(sops).order_by(sops.c.sop_id))]
        words = [w for w in query.split() if len(w) > 2]
        scored = sorted(
            rows,
            key=lambda r: (-sum(w in (r["title"] + " " + r["summary"]).lower() for w in words), r["sop_id"]),
        )
        return {"matches": [{"sop_id": r["sop_id"], "title": r["title"], "domain": r["domain"]} for r in scored[:3]]}
    if tool_name == "workflow_propose_checklist":
        return {"proposal_status": "draft_only", "requires_human_approval": True, "executed": False}
    return {}


def invoke(
    conn,
    role: str,
    tool_name: str,
    arguments: dict[str, Any] | None = None,
    profile_id: str | None = None,
) -> dict[str, Any]:
    """Evaluate, log (ALLOW and DENY), and receipt a tool invocation."""
    t0 = time.perf_counter()
    arguments = arguments or {}
    verdict = evaluate(role, tool_name, arguments)
    redacted_args = pii_firewall.redact_value(arguments)
    result = _mock_result(conn, tool_name, arguments) if verdict["decision"] == "ALLOW" else None
    seq = int(conn.execute(select(func.count()).select_from(mcp_tool_invocations)).scalar_one()) + 1
    invocation_id = f"inv-{seq:06d}"
    timestamp = now(conn)
    receipt = receipt_ledger.append_receipt(
        conn,
        actor_role=role,
        action_type="mcp.invoke",
        mcp_tool=tool_name,
        redacted_input_hash=pii_firewall.sha256_text(jdump(redacted_args)),
        policy_verdict=f"{verdict['decision']}:{verdict['policy_rule']}",
        human_decision="n/a",
        workflow_id="none",
        timestamp=timestamp,
    )
    duration_ms = round((time.perf_counter() - t0) * 1000, 3)
    record = {
        "invocation_id": invocation_id,
        "role": role,
        "tool_name": tool_name,
        "decision": verdict["decision"],
        "http_equivalent": verdict["http_equivalent"],
        "policy_rule": verdict["policy_rule"],
        "reason": verdict["reason"],
        "redacted_arguments": redacted_args,
        "result": result,
        "duration_ms": duration_ms,
        "receipt_hash": receipt["receipt_hash"],
        "timestamp": timestamp,
    }
    conn.execute(
        mcp_tool_invocations.insert().values(
            invocation_id=invocation_id,
            seq=seq,
            role=role,
            tool_name=tool_name,
            profile_id=profile_id,
            decision=verdict["decision"],
            http_equivalent=verdict["http_equivalent"],
            policy_rule=verdict["policy_rule"],
            reason=verdict["reason"],
            redacted_arguments=jdump(redacted_args),
            result=jdump(result) if result is not None else None,
            duration_ms=duration_ms,
            receipt_hash=receipt["receipt_hash"],
            timestamp=timestamp,
        )
    )
    return record


def recent_invocations(conn, limit: int = 20, role: str | None = None) -> list[dict[str, Any]]:
    q = select(mcp_tool_invocations).order_by(mcp_tool_invocations.c.seq.desc()).limit(limit)
    if role:
        q = q.where(mcp_tool_invocations.c.role == role)
    out = []
    for r in conn.execute(q):
        d = dict(r._mapping)
        d["redacted_arguments"] = jload(d["redacted_arguments"], {})
        d["result"] = jload(d["result"])
        d.pop("seq", None)
        out.append(d)
    return out
