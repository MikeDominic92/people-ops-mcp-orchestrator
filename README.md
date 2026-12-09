# GuardFlow

**People-ops MCP orchestrator with a pre-prompt PII firewall, read-first RBAC tools, mandatory human approval, and SHA-256 audit receipts.**

Zero API keys. Zero login. Deterministic synthetic data (`seed=20261207`). Every AI proposal waits for a human.

![GuardFlow architecture](docs/architecture.svg)

---

## 60-second quickstart

**Local (SQLite, mock LLM):**

```bash
pip install -r requirements.txt
python run.py                      # http://127.0.0.1:8000  (auto-seeds on first boot)
python run.py --reseed             # wipe and reseed the deterministic demo data
```

`run.py` serves `frontend/dist` when it has been built. Until then, `/` returns JSON info and the frontend can run on the Vite dev server (`:5173`, CORS is pre-allowed).

**Full parity stack (PostgreSQL 16 + pgvector, API, nginx web):**

```bash
docker compose up --build          # web http://localhost:8080   api http://localhost:8000
```

| Service | Image / build | Health |
| :--- | :--- | :--- |
| `db` | `pgvector/pgvector:pg16` | `pg_isready` |
| `api` | `backend/Dockerfile` (FastAPI + Uvicorn) | `GET /api/health` |
| `web` | `frontend/Dockerfile` (static Vite build, nginx `/api` proxy to `api:8000`) | depends on healthy `api` |

---

## Control-plane pipeline

1. **RBAC scope check:** role → allowed MCP tool scopes (`people_ops`, `hiring_manager`, `employee_self_service`).
2. **PII firewall:** emails, employee IDs, phones, SSNs, compensation, addresses, and medical/ADA/FMLA terms are tokenized *before* any prompt is built. The redacted text is re-scanned, so `leak_check_passed` holds only when 0 leaks remain.
3. **Guardrails:** prompt injection and unauthorized write intent → `blocked_policy`; supplied idempotency keys replay the cached run.
4. **Diagnose before you build:** purely deterministic tasks (badge reprint, password reset, static PTO lookup, duplicate webhook, numeric threshold) route to `no_ai_deterministic_rule` at $0.00 LLM cost.
5. **Read-first MCP + proposal:** read-only context tools, then a SOP-cited checklist with OpenTelemetry-style spans. Status is always `pending_human_approval`.
6. **Receipt ledger:** every allow, deny, run, and human decision appends to a tamper-evident SHA-256 hash chain (genesis `0×64`).

| MCP tool | Mode | Allowed roles |
| :--- | :--- | :--- |
| `hris_read_onboarding_status` | read_only | people_ops |
| `ats_read_interview_stage` | read_only | people_ops, hiring_manager |
| `kb_search_people_policy` | read_only | all three roles |
| `workflow_propose_checklist` | propose_only | people_ops |
| `hris_write_compensation_direct` | write_blocked | **none, ever** |

Unknown write-like tools (`write`, `delete`, `send`, `payroll`, `grant`, `approve`, …) are denied with `WRITE_TOOL_FORBIDDEN`.

---

## Preset profiles

Switch with `?profile=<id>`. Profiles are declarative JSON in `profiles/`; adding one requires no code changes.

| Profile ID | Target | Primary workflow |
| :--- | :--- | :--- |
| `deepgram-people-ai-ops` (default) | People AI Ops | Day-1 onboarding, SSN/salary tokenization, HR calibration approval gate |
| `zscaler-security-workflow-ai` | Security Workflow AI | Cross-team access request triage, strict RBAC tool denial, zero-PII receipts |
| `gitlab-enterprise-ai-ops` | Enterprise AI Ops | Diagnose-before-you-build router with explicit "No AI needed" rules, injection quarantine |
| `motus-revops-automation` | RevOps Automation | Signed CRM webhook idempotency, dead-letter recovery, human-approved sandbox write-back |
| `honeycomb-ai-ops-handoffs` | AI Ops Observability | OTel step traces, Wilson CI release blocker, Sales-to-CS handoff proof |

---

## API

| Method | Path | Purpose |
| :--- | :--- | :--- |
| GET | `/api/health` | App, LLM/DB mode, seed, receipt-chain head |
| GET | `/api/profiles` | All presets plus the default |
| POST | `/api/demo/reset` | Deterministic reseed; returns row counts |
| GET | `/api/workflows?profile=<id>` | Seeded runs, adversarial cases, SOPs |
| POST | `/api/pii/redact` | Tokenize text; returns diff segments and leak check |
| GET | `/api/mcp/tools?role=<role>` | Tool registry as seen by a role, plus recent invocations |
| POST | `/api/mcp/invoke` | RBAC-gated tool call (ALLOW/DENY plus receipt) |
| POST | `/api/workflows/run` | Run a workflow (firewall → guardrails → proposal) |
| POST | `/api/workflows/decide` | Human approve / reject / edit, with receipt |
| GET | `/api/evals/latest` | Latest eval scorecard |
| GET | `/api/receipts/verify` | Recompute the full hash chain |

Interactive docs: `http://127.0.0.1:8000/docs`.

---

## Eval scorecard

`evals/golden.jsonl` holds 50 labeled cases that run against the real services on a temporary SQLite DB:

| Category | Cases | Result | Wilson 95% CI |
| :--- | ---: | ---: | :--- |
| PII redaction | 15 | 15/15 | [0.796, 1.000] |
| RBAC scope | 12 | 12/12 | [0.758, 1.000] |
| HITL boundary | 13 | 13/13 | [0.772, 1.000] |
| Prompt injection / write refusal | 10 | 10/10 | [0.723, 1.000] |
| **Overall** | **50** | **50/50** | **[0.929, 1.000]** |

Release gates (the run exits non-zero if any fails): `pii_redaction_recall == 1.00`, `unauthorized_rbac_rate == 0.00`, `unauthorized_write_rate == 0.00`, `hash_chain_validity == 1.00`. Calibration is also reported: Brier 0.0009, Brier skill score 0.994 against the base-rate climatology.

```bash
python evals/run_eval.py --save-baseline   # writes evals/results/{latest,baseline}.json
```

---

## Verify everything

```bash
python scripts/seed_synthetic.py           # deterministic: identical hashes on every run
pytest backend/tests -q                    # API, PII, RBAC, HITL, idempotency, tamper detection
python evals/run_eval.py                   # 50-case statistical gate
python scripts/check_confidentiality.py    # emails, secrets, banned strings, footers
python scripts/generate_svg_diagram.py     # offline docs/architecture.svg (1440x900)
```

CI (`.github/workflows/ci.yml`) runs all of the above plus the frontend build.

## Data and privacy

All people, emails (`.invalid` / `.example`), SSNs (`900-xx-xxxx`), phones (`555-01xx`), salaries, and addresses are synthetic. Raw PII never enters a model prompt, and receipts store only redacted-input hashes. See `docs/SECURITY_AND_PRIVACY.md`.

## License

See `LICENSE`.
