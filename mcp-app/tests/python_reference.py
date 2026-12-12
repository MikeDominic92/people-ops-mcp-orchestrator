"""Cross-runtime probes for this checkout's Python backend and CP5 contract fixtures."""
import json

from sqlalchemy import update

from backend.app import config, db
from backend.app.services import mcp_registry, pii_firewall, receipt_ledger
from scripts.generate_svg_diagram import ssn_token


def audit_probe():
    engine = db.make_engine("sqlite:///:memory:")
    db.create_schema(engine)
    with engine.begin() as conn:
        for seq in (1, 2, 3):
            receipt_ledger.append_receipt(
                conn, actor_role="people_ops", action_type="workflow.submitted",
                policy_verdict="pending", timestamp=f"2026-12-07T09:00:0{seq}Z",
            )
        clean = receipt_ledger.verify_chain(conn)
        table = db.audit_receipt_chain
        conn.execute(update(table).where(table.c.seq == 2).values(policy_verdict="edited"))
        broken = receipt_ledger.verify_chain(conn)
    return [[r["valid"], r["verified_count"], r["broken_at_seq"]] for r in (clean, broken)]


def native_permissions():
    # The backend has three roles. Its hiring manager may not draft an onboarding
    # checklist, whereas the browser permits drafting. Measure the difference.
    mapping = {
        "read_hris_profile": "hris_read_onboarding_status",
        "draft_onboarding_checklist": "workflow_propose_checklist",
        "update_comp_band": "hris_write_compensation_direct",
    }
    for role in config.ROLES:
        for tool, registered in mapping.items():
            result = mcp_registry.evaluate(role, registered)
            yield [role, tool, result["decision"] == "ALLOW"]


# CP5 fixtures for scopes missing from the backend registry. Exercise the
# backend's role lookup against this policy separately from its native tools.
roles = ("people_ops", "hiring_manager", "employee_self_service", "hrbp_approver", "audit_observer")
scopes = {
    "read_hris_profile": ("ALLOW_READ_ONLY", ["people_ops", "hrbp_approver", "audit_observer"]),
    "draft_onboarding_checklist": ("PROPOSE_ONLY", ["people_ops", "hiring_manager"]),
    "update_comp_band": ("BLOCKED_WRITE_REQUIRES_HUMAN", ["hrbp_approver"]),
    "export_ada_record": ("ALLOW_READ_ONLY", ["hrbp_approver"]),
    "revoke_okta_session": ("BLOCKED_WRITE_REQUIRES_HUMAN", []),
}


# No native SoD API. Specify forbidden sets independently and test each possible
# single grant against the role's existing scopes, including overlapping rules.
constraints = (
    ("SOD-01", set(roles) - {"hrbp_approver"}, {"update_comp_band"}),
    ("SOD-01", set(roles) - {"hrbp_approver"}, {"revoke_okta_session"}),
    ("SOD-02", set(roles), {"draft_onboarding_checklist", "update_comp_band"}),
    ("SOD-03", {"hiring_manager", "employee_self_service", "audit_observer"}, {"export_ada_record"}),
)


def contract_permissions():
    for role in roles:
        held = {
            tool for tool, (_, allowed) in scopes.items()
            if mcp_registry.tool_status_for_role({"mode": "read_only", "allowed_roles": allowed}, role) == "ALLOWED"
        }
        for tool, (verdict, _) in scopes.items():
            conflicts = [rule for rule, subjects, denied in constraints
                         if role in subjects and denied <= (held | {tool})]
            write = verdict == "BLOCKED_WRITE_REQUIRES_HUMAN"
            yield [role, tool, tool in held, verdict if tool in held or write else "BLOCKED_RBAC", conflicts]


# The native firewall emits category masks. Use the repo's Python HMAC helper
# on its detected span for the deterministic workspace pseudonym.
raw = "123-45-6789"
span, = pii_firewall.detect(raw)
assert span["category"] == "ssn"
assert pii_firewall.redact(raw)["leak_check_passed"]
print(json.dumps({
    "token": ssn_token(span["original"], config.SEED),
    "native": list(native_permissions()),
    "matrix": list(contract_permissions()),
    "audit": audit_probe(),
}))
