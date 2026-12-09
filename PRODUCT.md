# PRODUCT.md: GuardFlow

## 1. Product Purpose

GuardFlow (`people-ops-mcp-orchestrator`) is a standalone production control plane for Internal People and Workflow AI Orchestrator with PII Redaction, Read-First MCP, RBAC, and Audit Receipts.
It runs with zero login and zero paid API keys, ships deterministic zero-PII synthetic data (`seed=20261207`), enforces mandatory human approval gates with SHA-256 audit receipts, and includes a live interactive Architecture and Proof Graph view plus an exportable high-resolution architecture card for executive and hiring-team sharing.

## 2. Declarative Scenario Profile Engine (Zero Code Forks)

A top-bar Profile Switcher and URL query parameter (`?profile=<preset-id>`) switch presets in under 1 second:

| Preset ID | Domain Archetype | Primary Demo Workflow |
| :--- | :--- | :--- |
| `deepgram-people-ai-ops` | People AI Ops (Deepgram) | New-hire Day-1 onboarding with pre-prompt SSN/salary tokenization, HR calibration approval gate. |
| `zscaler-security-workflow-ai` | Security Workflow Automation (Zscaler) | Cross-team access request triage with strict RBAC tool denial and zero-PII audit receipts. |
| `gitlab-enterprise-ai-ops` | Enterprise AI Ops (GitLab) | Diagnose-before-you-build bottleneck router emitting explicit 'No AI needed' deterministic rules when warranted. |
| `motus-revops-automation` | RevOps Automation (Motus) | Signed CRM webhook idempotency proof, dead-letter recovery, and human-approved sandbox write-back. |
| `honeycomb-ai-ops-handoffs` | Staff AI Ops Observability (Honeycomb / Rula) | OpenTelemetry step trace inspection, Wilson CI prompt-regression release blocker, Sales-to-CS handoff proof. |

## 3. Non-Negotiable Product Invariants

* **Zero-Key Instant Boot:** Starts cleanly with `python run.py` (SQLite) or `docker compose up` (PostgreSQL 16 + `pgvector`) in deterministic `mock` mode.
* **Zero Confidential Leakage:** Uses RFC 2606 safe domains (`.invalid`, `.example`) only. Zero real employer data, zero employer AI vendor names, and zero hidden personal URLs.
* **Statistical Evaluation Gate:** `evals/golden.jsonl` contains 50 labeled cases enforcing `pii_redaction_recall == 1.00`, `unauthorized_rbac_rate == 0.00`, `unauthorized_write_rate == 0.00`, `hash_chain_validity == 1.00`.
