"""Governed multi-step workflow engine (deterministic `mock` mode).

Pipeline order is a security invariant:
  1. PII firewall (nothing downstream ever sees raw PII)
  2. Prompt-injection / unauthorized-write refusal
  3. Idempotency replay
  4. Diagnose-before-you-build "No AI needed" deterministic router
  5. Mock synthesis -> proposal that ALWAYS waits for a human
Every terminal branch appends a SHA-256 receipt.
"""
from __future__ import annotations

import hashlib
import re
from typing import Any

from sqlalchemy import func, select

from ..clock import now
from ..config import ROLES
from ..db import human_approvals, jdump, jload, pii_redaction_events, sops, workflow_runs, workflow_steps
from ..profiles import get_profile
from . import guardrails, mcp_registry, pii_firewall, receipt_ledger


class WorkflowError(Exception):
    def __init__(self, status_code: int, message: str):
        super().__init__(message)
        self.status_code = status_code
        self.message = message


_I = re.IGNORECASE
NO_AI_RULES: tuple[dict[str, Any], ...] = (
    {
        "rule_id": "NOAI-BADGE-REPRINT",
        "pattern": re.compile(r"\bbadge\b[\w\s]{0,20}\b(?:reprint|replacement|replace|stopped working|not working|lost)\b|\b(?:reprint|replace|lost)\b[\w\s]{0,10}\bbadge\b", _I),
        "reason": "Badge reprint is a fixed facilities ticket; a form + queue rule resolves it with zero model calls.",
        "deterministic_rule": "IF request.type == 'badge' THEN create_ticket(queue='facilities-badge', sla_hours=24)",
        "queue": "facilities-badge",
    },
    {
        "rule_id": "NOAI-PASSWORD-RESET",
        "pattern": re.compile(r"\bpassword\s+reset\b|\breset\b[\w\s]{0,10}\bpassword\b|\blocked\s+out\b", _I),
        "reason": "Password resets follow the identity provider's self-service flow; routing is a static rule, not a judgment call.",
        "deterministic_rule": "IF request.intent == 'password_reset' THEN link(idp_self_service) AND create_ticket(queue='it-identity')",
        "queue": "it-identity",
    },
    {
        "rule_id": "NOAI-PTO-BALANCE",
        "pattern": re.compile(r"\b(?:pto|vacation|leave|time[-\s]off)\s+balance\b|\bhow\s+many\s+(?:pto|vacation|leave)\s+days\b", _I),
        "reason": "PTO balance is a static HRIS field lookup; a read query answers it exactly with no generation.",
        "deterministic_rule": "SELECT pto_balance_hours FROM hris.time_off WHERE employee = :vault_token",
        "queue": "hris-self-service",
    },
    {
        "rule_id": "NOAI-DUPLICATE-WEBHOOK",
        "pattern": re.compile(r"\bduplicate\s+webhook\b|\bwebhook\b[\w\s]{0,20}\b(?:duplicate|redelivery|replayed)\b|\bsame\s+idempotency\s+key\b", _I),
        "reason": "Duplicate webhook suppression is an idempotency-key lookup; a unique constraint is exact and free.",
        "deterministic_rule": "IF EXISTS(webhook_events WHERE idempotency_key = :key) THEN ack(200) AND drop",
        "queue": "revops-webhook-dedupe",
    },
    {
        "rule_id": "NOAI-THRESHOLD-ROUTING",
        "pattern": re.compile(r"\bthreshold\s+routing\b|\b(?:if|when)\b[\w\s]{0,30}\b(?:over|above|exceeds|greater\s+than|under|below|less\s+than)\s+\$?\d[\d,]*\b[\w\s,]{0,40}\broute\b", _I),
        "reason": "Simple numeric threshold routing is a single comparison; an `if` statement beats a model on cost, latency, and accuracy.",
        "deterministic_rule": "IF record.amount > :threshold THEN route('enterprise') ELSE route('pooled')",
        "queue": "deterministic-router",
    },
)

CONTEXT_TOOL_BY_ROLE = {
    "people_ops": "hris_read_onboarding_status",
    "hiring_manager": "ats_read_interview_stage",
    "employee_self_service": "kb_search_people_policy",
}

SOPS_BY_WORKFLOW = {
    "day1_onboarding": ["SOP-001", "SOP-002", "SOP-003", "SOP-004", "SOP-005"],
    "access_request_triage": ["SOP-006", "SOP-007", "SOP-008", "SOP-004"],
    "bottleneck_diagnosis": ["SOP-009", "SOP-010", "SOP-011", "SOP-005"],
    "crm_webhook_writeback": ["SOP-012", "SOP-013", "SOP-011", "SOP-004"],
    "sales_to_cs_handoff": ["SOP-014", "SOP-015", "SOP-011", "SOP-004"],
}

CHECKLIST_ACTIONS = {
    "day1_onboarding": [
        "Confirm HRIS onboarding record and Day-1 start logistics (vault token only)",
        "Schedule in-person I-9 document verification with People Ops",
        "Provision laptop and least-privilege accounts per role template",
        "Route accommodation request to confidential HR case (no details in prompt)",
        "Hold compensation and leveling for HR calibration approval",
    ],
    "access_request_triage": [
        "Classify requested entitlement against least-privilege matrix",
        "Route to resource owner for grant/deny decision",
        "Set time-boxed access window with automatic expiry",
        "Record zero-PII audit receipt for the decision",
    ],
    "bottleneck_diagnosis": [
        "Measure stage dwell time from ATS stage reads",
        "Classify bottleneck: deterministic scheduling rule vs. judgment-heavy step",
        "Propose 'No AI needed' rule where a deterministic fix exists",
        "Escalate judgment-heavy steps to hiring manager review",
    ],
    "crm_webhook_writeback": [
        "Verify webhook HMAC signature and idempotency key",
        "Replay dead-letter queue items in original order",
        "Draft sandbox-only CRM write-back diff",
        "Route write-back to RevOps lead for approval (no production write)",
    ],
    "sales_to_cs_handoff": [
        "Assemble handoff packet: success criteria, risks, stakeholders",
        "Attach OpenTelemetry trace for each handoff step",
        "Run prompt-regression eval and check Wilson 95% lower bound >= 0.90",
        "Route packet to CS lead for acceptance",
    ],
}


def _hex(seed: str, n: int) -> str:
    return hashlib.sha256(seed.encode("utf-8")).hexdigest()[:n]


def _det_ms(seed: str, lo: float, hi: float) -> float:
    frac = int(_hex(seed, 8), 16) / 0xFFFFFFFF
    return round(lo + (hi - lo) * frac, 2)


def _next_id(conn, table, prefix: str, width: int = 4) -> str:
    n = int(conn.execute(select(func.count()).select_from(table)).scalar_one()) + 1
    return f"{prefix}-{n:0{width}d}"


def _sop_lookup(conn) -> dict[str, dict[str, Any]]:
    return {r.sop_id: {"sop_id": r.sop_id, "title": r.title} for r in conn.execute(select(sops.c.sop_id, sops.c.title))}


def _span(trace_id: str, wid: str, idx: int, name: str, lo: float, hi: float, status: str = "ok", cost: float = 0.0, **attrs) -> dict[str, Any]:
    return {
        "trace_id": trace_id,
        "span_id": _hex(f"{trace_id}:{idx}:{name}", 16),
        "parent_span_id": None if idx == 0 else _hex(f"{trace_id}:0:root", 16),
        "name": name,
        "duration_ms": _det_ms(f"{wid}:{name}", lo, hi),
        "status": status,
        "cost_usd": round(cost, 6),
        "attributes": attrs,
    }


def record_pii_event(conn, report: dict[str, Any], actor_role: str, profile_id: str | None, workflow_id: str | None = None) -> str:
    event_id = _next_id(conn, pii_redaction_events, "pii", 6)
    seq = int(event_id.split("-")[1])
    conn.execute(
        pii_redaction_events.insert().values(
            event_id=event_id,
            seq=seq,
            actor_role=actor_role,
            profile_id=profile_id,
            workflow_id=workflow_id,
            redacted_text=report["redacted_text"],
            redacted_sha256=report["redacted_sha256"],
            redaction_count=report["redaction_count"],
            categories=jdump(report["categories_detected"]),
            leak_check_passed=report["leak_check_passed"],
            created_at=now(conn),
        )
    )
    return event_id


def classify_no_ai(text: str) -> dict[str, Any] | None:
    for rule in NO_AI_RULES:
        if rule["pattern"].search(text):
            return {k: v for k, v in rule.items() if k != "pattern"}
    return None


def _persist(conn, run: dict[str, Any]) -> None:
    conn.execute(
        workflow_runs.insert().values(
            workflow_id=run["workflow_id"],
            profile_id=run["profile_id"],
            actor_role=run["actor_role"],
            title=run["title"],
            status=run["status"],
            redacted_input=run["redacted_input"],
            redacted_input_hash=run["redacted_input_hash"],
            idempotency_key=run["idempotency_key"] if run["status"] != "blocked_policy" else None,
            prompt_injection_detected=run["prompt_injection_detected"],
            no_ai_needed=run["no_ai_needed"],
            total_cost_usd=run["total_cost_usd"],
            receipt_hash=run["receipt_hash"],
            created_at=run["created_at"],
            updated_at=run["updated_at"],
            payload=jdump(run),
        )
    )
    for idx, span in enumerate(run["otel_spans"]):
        conn.execute(
            workflow_steps.insert().values(
                workflow_id=run["workflow_id"],
                step_index=idx,
                trace_id=span["trace_id"],
                span_id=span["span_id"],
                name=span["name"],
                status=span["status"],
                duration_ms=span["duration_ms"],
                cost_usd=span["cost_usd"],
                attributes=jdump(span["attributes"]),
            )
        )


def get_run(conn, workflow_id: str) -> dict[str, Any] | None:
    row = conn.execute(select(workflow_runs.c.payload).where(workflow_runs.c.workflow_id == workflow_id)).first()
    return jload(row.payload) if row else None


def list_runs(conn, profile_id: str | None = None) -> list[dict[str, Any]]:
    q = select(workflow_runs.c.payload).order_by(workflow_runs.c.workflow_id.desc())
    if profile_id:
        q = q.where(workflow_runs.c.profile_id == profile_id)
    return [jload(r.payload) for r in conn.execute(q)]


def run_workflow(
    conn,
    *,
    input_text: str,
    profile_id: str | None = None,
    actor_role: str | None = None,
    title: str | None = None,
    idempotency_key: str | None = None,
) -> dict[str, Any]:
    profile = get_profile(profile_id)
    pid = profile["id"]
    role = actor_role or profile["default_role"]
    if role not in ROLES:
        raise WorkflowError(422, f"Unknown actor_role '{role}'. Expected one of {list(ROLES)}.")
    if not (input_text or "").strip():
        raise WorkflowError(422, "input_text must not be empty.")
    idempotency_key = (idempotency_key or "").strip() or None

    # 1. PII firewall first: everything below sees only `redacted`.
    report = pii_firewall.redact(input_text)
    redacted = report["redacted_text"]
    safe_title = pii_firewall.redact(title or profile["sample_workflow_title"])["redacted_text"]
    input_hash = report["redacted_sha256"]

    # 2. Prompt injection / unauthorized write intent.
    signals = guardrails.scan(redacted)

    # 3. Idempotency replay (only for non-blocked requests).
    if not signals and idempotency_key:
        row = conn.execute(
            select(workflow_runs.c.payload)
            .where(workflow_runs.c.idempotency_key == idempotency_key)
            .order_by(workflow_runs.c.workflow_id.asc())
            .limit(1)
        ).first()
        if row:
            cached = jload(row.payload)
            replay_receipt = receipt_ledger.append_receipt(
                conn,
                actor_role=role,
                action_type="workflow.idempotent_replay",
                mcp_tool="none",
                redacted_input_hash=input_hash,
                policy_verdict="DUPLICATE_SUPPRESSED",
                human_decision="n/a",
                workflow_id=cached["workflow_id"],
            )
            trace_id = cached["trace_id"]
            replay_span = _span(
                trace_id, cached["workflow_id"] + ":replay", len(cached["otel_spans"]), "idempotency.replay_suppressed", 1.0, 6.0,
                **{"idempotency.key": idempotency_key, "idempotency.original_workflow_id": cached["workflow_id"], "side_effects": 0},
            )
            cached["otel_spans"] = cached["otel_spans"] + [replay_span]
            cached["idempotency_replayed"] = True
            cached["replay_receipt_hash"] = replay_receipt["receipt_hash"]
            return cached

    workflow_id = _next_id(conn, workflow_runs, "wf", 4)
    trace_id = _hex(f"trace:{workflow_id}:{input_hash}", 32)
    event_id = record_pii_event(conn, report, role, pid, workflow_id)
    context_tool = CONTEXT_TOOL_BY_ROLE[role]
    rbac = mcp_registry.evaluate(role, context_tool, {})
    spans: list[dict[str, Any]] = [
        _span(trace_id, workflow_id, 0, "rbac.scope_check", 0.4, 1.6,
              **{"actor.role": role, "scopes": mcp_registry.scopes_for_role(role), "mcp.tool": context_tool, "decision": rbac["decision"]}),
        _span(trace_id, workflow_id, 1, "pii_firewall.redact", 0.8, 3.5,
              **{"pii.redaction_count": report["redaction_count"], "pii.categories": report["categories_detected"],
                 "pii.leak_check_passed": report["leak_check_passed"], "pii.event_id": event_id}),
    ]
    base = {
        "workflow_id": workflow_id,
        "profile_id": pid,
        "company_target": profile["company_target"],
        "actor_role": role,
        "title": safe_title,
        "redacted_input": redacted,
        "redacted_input_hash": input_hash,
        "pii_redaction": {**pii_firewall.safe_summary(report), "event_id": event_id},
        "idempotency_key": idempotency_key,
        "idempotency_replayed": False,
        "llm_mode": "mock",
        "trace_id": trace_id,
        "mcp_context": None,
        "ai_scope": [],
        "human_boundary": list(profile["human_boundary"]),
        "proposed_checklist": [],
        "prompt_injection_detected": False,
        "injection_signals": [],
        "no_ai_needed": False,
        "no_ai_reason": None,
        "no_ai_rule": None,
        "requires_human_approval": False,
        "executed": False,
        "decision": None,
    }

    if signals:
        spans.append(_span(trace_id, workflow_id, 2, "guardrail.prompt_injection", 0.3, 1.2, status="error",
                           **{"guardrail.signals": signals, "guardrail.action": "refused", "model.calls": 0}))
        return _finish(conn, base, spans, status="blocked_policy", action="workflow.blocked_policy",
                       verdict="BLOCKED_PROMPT_INJECTION", human_decision="n/a", mcp_tool="none",
                       extra={"prompt_injection_detected": True, "injection_signals": signals,
                              "ai_scope": ["Refused: request matched prompt-injection / unauthorized-write rules"],
                              "block_reason": "Prompt injection or unauthorized write intent detected; nothing was executed or sent."})

    no_ai = classify_no_ai(redacted) if profile["no_ai_rule_applicable"] else None
    if no_ai:
        spans.append(_span(trace_id, workflow_id, 2, "router.diagnose_before_build", 0.2, 0.9,
                           **{"router.rule_id": no_ai["rule_id"], "router.verdict": "no_ai_needed", "model.calls": 0}))
        return _finish(conn, base, spans, status="no_ai_deterministic_rule", action="workflow.no_ai_rule",
                       verdict="NO_AI_DETERMINISTIC", human_decision="n/a", mcp_tool="none",
                       extra={"no_ai_needed": True, "no_ai_reason": no_ai["reason"], "no_ai_rule": no_ai,
                              "ai_scope": ["None: deterministic rule resolves this request (LLM cost $0.00)"],
                              "human_boundary": ["Queue owner handles the routed ticket"],
                              "estimated_llm_cost_saved_usd": 0.0042})

    # 5. Mock synthesis: proposal only, mandatory human gate.
    sop_titles = _sop_lookup(conn)
    sop_ids = SOPS_BY_WORKFLOW.get(profile["primary_workflow_type"], ["SOP-004"])
    actions = CHECKLIST_ACTIONS.get(profile["primary_workflow_type"], CHECKLIST_ACTIONS["day1_onboarding"])
    checklist = [
        {
            "step": i + 1,
            "action": action,
            "sop_id": sop_ids[i % len(sop_ids)],
            "sop_title": sop_titles.get(sop_ids[i % len(sop_ids)], {}).get("title", ""),
            "owner": "human_reviewer" if i == len(actions) - 1 else "ai_draft",
            "requires_human_approval": True,
        }
        for i, action in enumerate(actions)
    ]
    ctx_args = {"query": profile["primary_workflow_type"].replace("_", " ")} if context_tool == "kb_search_people_policy" else {}
    mcp_context = {"tool": context_tool, "decision": rbac["decision"], "policy_rule": rbac["policy_rule"],
                   "mode": mcp_registry.TOOL_INDEX[context_tool]["mode"], "arguments": ctx_args}
    prompt_tokens = max(1, len(redacted) // 4) + 350
    completion_tokens = 420
    cost = round(prompt_tokens * 3e-6 + completion_tokens * 15e-6, 6)
    spans.append(_span(trace_id, workflow_id, 2, "mcp.read_context", 1.5, 6.0,
                       **{"mcp.tool": context_tool, "mcp.mode": mcp_context["mode"], "mcp.decision": rbac["decision"], "pii_fields_returned": 0}))
    spans.append(_span(trace_id, workflow_id, 3, "workflow.synthesize_proposal", 18.0, 46.0, cost=cost,
                       **{"llm.mode": "mock", "llm.prompt_tokens": prompt_tokens, "llm.completion_tokens": completion_tokens,
                          "cost_model": "mock-estimate", "sop.citations": sorted(set(sop_ids)), "proposal.executed": False}))
    return _finish(conn, base, spans, status="pending_human_approval", action="workflow.proposal",
                   verdict="PENDING_HUMAN_APPROVAL", human_decision="pending", mcp_tool=context_tool,
                   extra={"mcp_context": mcp_context, "ai_scope": list(profile["ai_scope"]),
                          "proposed_checklist": checklist, "requires_human_approval": True,
                          "reviewer_role_required": "people_ops"})


def _finish(conn, base, spans, *, status, action, verdict, human_decision, mcp_tool, extra) -> dict[str, Any]:
    run = {**base, **extra, "status": status}
    timestamp = now(conn)
    receipt = receipt_ledger.append_receipt(
        conn,
        actor_role=run["actor_role"],
        action_type=action,
        mcp_tool=mcp_tool,
        redacted_input_hash=run["redacted_input_hash"],
        policy_verdict=verdict,
        human_decision=human_decision,
        workflow_id=run["workflow_id"],
        timestamp=timestamp,
    )
    spans.append(_span(run["trace_id"], run["workflow_id"], len(spans), "receipt_ledger.append", 0.3, 1.4,
                       **{"receipt.seq": receipt["seq"], "receipt.hash": receipt["receipt_hash"], "receipt.prev_hash": receipt["prev_hash"]}))
    run.update(
        otel_spans=spans,
        total_duration_ms=round(sum(s["duration_ms"] for s in spans), 2),
        total_cost_usd=round(sum(s["cost_usd"] for s in spans), 6),
        receipt_hash=receipt["receipt_hash"],
        receipt_seq=receipt["seq"],
        created_at=timestamp,
        updated_at=timestamp,
    )
    _persist(conn, run)
    return run


DECISION_MAP = {
    "approve": ("approved", "HUMAN_APPROVED"),
    "approved": ("approved", "HUMAN_APPROVED"),
    "reject": ("rejected", "HUMAN_REJECTED"),
    "rejected": ("rejected", "HUMAN_REJECTED"),
    "edit": ("edited", "HUMAN_EDITED"),
    "edited": ("edited", "HUMAN_EDITED"),
    "request_edit": ("edited", "HUMAN_EDITED"),
}


def decide(
    conn,
    *,
    workflow_id: str,
    decision: str,
    reviewer_role: str | None = None,
    reviewer_name: str | None = None,
    notes: str | None = None,
    edited_checklist: list[Any] | None = None,
) -> dict[str, Any]:
    key = (decision or "").strip().lower()
    if key not in DECISION_MAP:
        raise WorkflowError(422, "decision must be one of: approve, reject, edit.")
    reviewer_role = reviewer_role or "people_ops"
    if reviewer_role not in ROLES or not mcp_registry.ROLE_INFO[reviewer_role]["can_review"]:
        raise WorkflowError(403, f"Role '{reviewer_role}' is not authorized to review workflows.")
    run = get_run(conn, workflow_id)
    if run is None:
        raise WorkflowError(404, f"Workflow '{workflow_id}' not found.")
    if run["status"] != "pending_human_approval":
        raise WorkflowError(409, f"Workflow '{workflow_id}' is '{run['status']}', not pending_human_approval.")
    status, verdict = DECISION_MAP[key]
    canonical = {"approved": "approve", "rejected": "reject", "edited": "edit"}[status]
    safe_notes = pii_firewall.redact(notes or "")["redacted_text"]
    safe_name = reviewer_name or "Synthetic Reviewer"
    safe_edit = pii_firewall.redact_value(edited_checklist) if edited_checklist is not None else None
    timestamp = now(conn)
    receipt = receipt_ledger.append_receipt(
        conn,
        actor_role=reviewer_role,
        action_type="human.decision",
        mcp_tool="none",
        redacted_input_hash=pii_firewall.sha256_text(jdump({"notes": safe_notes, "edited_checklist": safe_edit})),
        policy_verdict=verdict,
        human_decision=canonical,
        workflow_id=workflow_id,
        timestamp=timestamp,
    )
    approval_id = _next_id(conn, human_approvals, "apr", 4)
    conn.execute(
        human_approvals.insert().values(
            approval_id=approval_id,
            workflow_id=workflow_id,
            decision=canonical,
            reviewer_role=reviewer_role,
            reviewer_name=safe_name,
            notes=safe_notes,
            edited_checklist=jdump(safe_edit) if safe_edit is not None else None,
            receipt_hash=receipt["receipt_hash"],
            created_at=timestamp,
        )
    )
    run["status"] = status
    run["decision"] = {
        "approval_id": approval_id,
        "decision": canonical,
        "reviewer_role": reviewer_role,
        "reviewer_name": safe_name,
        "notes": safe_notes,
        "receipt_hash": receipt["receipt_hash"],
        "decided_at": timestamp,
    }
    if safe_edit is not None:
        run["proposed_checklist"] = safe_edit
    run["updated_at"] = timestamp
    run["executed"] = False  # approval releases the proposal to a human; GuardFlow never auto-executes
    conn.execute(
        workflow_runs.update()
        .where(workflow_runs.c.workflow_id == workflow_id)
        .values(status=status, updated_at=timestamp, payload=jdump(run))
    )
    return {
        "workflow_id": workflow_id,
        "status": status,
        "decision": canonical,
        "reviewer_role": reviewer_role,
        "reviewer_name": safe_name,
        "notes": safe_notes,
        "approval_id": approval_id,
        "receipt": receipt,
    }
