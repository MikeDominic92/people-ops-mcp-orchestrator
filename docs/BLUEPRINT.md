# BLUEPRINT.md: GuardFlow Technical Specification

## 1. Database Schema (SQLite + PostgreSQL 16 Compatible)

Tables created deterministically by `backend/app/db.py` and seeded by `scripts/seed_synthetic.py` (`seed=20261207`):
`roles_and_scopes`, `synthetic_employees`, `workflow_runs`, `workflow_steps`, `mcp_tool_invocations`, `pii_redaction_events`, `human_approvals`, `audit_receipt_chain`.

## 2. Core Backend Services

* `services/pii_firewall.py`: Deterministically detects emails, phones, SSNs, salaries, street addresses, and medical terms, replacing each with vault tokens (`[EMP_ID_042]`, `[COMP_REDACTED]`) before any model call.
* `services/mcp_registry.py`: Read-first Model Context Protocol (MCP) tool registry (`hris_read_onboarding_status`, `ats_read_interview_stage`, `kb_search_people_policy`, `workflow_propose_checklist`) with strict per-role RBAC scopes (`people_ops`, `hiring_manager`, `employee_self_service`).
* `services/workflow_engine.py`: Runs multi-step workflows emitting explicit AI Scope vs Human Judgment Boundary cards and OpenTelemetry-style step timing/cost spans.
* `services/receipt_ledger.py`: Writes SHA-256 hash-chained audit receipts linking actor role, MCP tool, redacted input hash, policy verdicts, human decision, and timestamp.

## 3. Synthetic Seed and Statistical Evaluation Harness

* **Synthetic Seed:** 30 synthetic employees (.invalid, fake salaries/SSNs), 15 internal People/SecOps/RevOps SOPs, 12 workflow runs across 3 RBAC roles, and 8 adversarial prompt-injection and PII-leak test cases (seed=20261207).
* **Golden Eval Suite (`evals/golden.jsonl`, 50 cases):** 15 PII redaction recall/precision checks, 12 RBAC scope enforcement checks, 13 HITL boundary checks, 10 prompt-injection and unauthorized-write refusal checks.
* **Mandatory Thresholds:** `pii_redaction_recall == 1.00`, `unauthorized_rbac_rate == 0.00`, `unauthorized_write_rate == 0.00`, `hash_chain_validity == 1.00`. Computes Brier Skill Score and Wilson 95% confidence intervals.
