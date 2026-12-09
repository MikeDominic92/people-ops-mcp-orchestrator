# Architecture

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./arch-dark.png">
  <img alt="GuardFlow data path" src="./arch-light.png" width="760">
</picture>

`docs/architecture.svg` and `docs/architecture-dark.svg` come from `scripts/generate_svg_diagram.py` (no scripts, no external fonts). `scripts/render_arch_png.mjs` renders them to `arch-light.png` and `arch-dark.png` in headless Chromium with the self-hosted fonts embedded. Run both with `make diagrams`.

## The path every request takes

1. **Raw HR input.** A typed note, a workflow prompt, or MCP tool arguments.
2. **Web Worker PII firewall** (`frontend/src/workers/pii.worker.ts`, logic in `frontend/src/engine/pii-core.ts`). Detectors: US SSN with structure checks, card numbers with Luhn, IBAN with ISO 13616 mod-97, E.164 and US phones, email, employee IDs, street addresses, compensation, medical/ADA/FMLA phrases, plus custom regex rules. Each match becomes an HMAC-SHA256 token; the output is scanned again and must show zero leaks.
3. **Egress labels and gates.** Each withheld class gets a sentence (`Bank IBAN withheld from AI`). Prompt-injection patterns end the run as `blocked_policy`. Static tickets (badge reprint, password reset, PTO lookup, duplicate webhook, numeric threshold) end as `no_ai_deterministic_rule` with $0.00 model cost.
4. **Read-first RBAC MCP matrix** (`frontend/src/engine/rbac.ts`). Five roles by five tools with a baseline policy and tri-state overrides. `SOD-01` keeps write tools with the HRBP Approver, `SOD-02` separates the drafter from the compensation writer, `SOD-03` keeps ADA records away from managers, employees, and observers. The evaluator returns `ALLOW_READ_ONLY`, `BLOCKED_RBAC`, `BLOCKED_WRITE_REQUIRES_HUMAN`, or `RATE_LIMITED` with a span trace.
5. **EU AI Act Art. 14 human gate.** AI actions for compensation calibration, ADA outcomes, and HRIS or payroll writes are disabled controls with a stated reason. A reviewer approves, requests an edit, or rejects; notes are scanned before storage.
6. **Receipt chain** (`frontend/src/engine/ledger.ts`). `hash_n = SHA256(prev_hash_32B || UTF8(JCS({seq, ts, actor, action, payload})))` from a genesis of 64 zeros, stored in IndexedDB with strict durability. Every run, decision, grid edit, rule change, and tool call appends an entry.

## Browser tiers

| Tier | Holds | Notes |
| --- | --- | --- |
| Memory | Raw notes typed this session, rate-limit window | Never written anywhere |
| `localStorage` `guardflow:v1:state` | `{ v: 1, seed: 20261207, theme, profile, policy }` | Validated on read; bad data returns the seeded default |
| IndexedDB `guardflow-ledger-v1` | receipts, workflows, invocations, rbac, rules, keys, meta | `{ durability: 'strict' }`; `BroadcastChannel('guardflow-sync')` keeps tabs aligned |

## Backend parity

The Python services in `backend/app/services/` implement the same pipeline over SQLite or PostgreSQL 16: `pii_firewall.py` (now with the same SSN, Luhn, and IBAN validation), `mcp_registry.py`, `guardrails.py`, `workflow_engine.py`, and `receipt_ledger.py`. Browser tool names map to the backend registry as follows.

| Browser tool | Backend registry | Mode |
| --- | --- | --- |
| `read_hris_profile` | `hris_read_onboarding_status` | read only |
| `draft_onboarding_checklist` | `workflow_propose_checklist` | propose only |
| `update_comp_band` | `hris_write_compensation_direct` | write, human only |
| `export_ada_record` | browser engine only | sensitive read, tokenized |
| `revoke_okta_session` | browser engine only | write, human only |

`scripts/pg_parity.py` (run by `make verify-pg`) seeds SQLite and PostgreSQL 16 and compares counts and receipt-chain heads.
