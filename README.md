# GuardFlow

Let HR teams use AI safely. Strip SSNs, salaries, card numbers, IBANs, and configured ADA or medical terms on your device before AI ever sees a word. <!-- claim:eval_pass -->50 of 50 golden security cases pass.<!-- /claim -->

**[▶ Live Demo (No Login)](https://guardflow-flagship-26.netlify.app/console)** · **[▶ 30-sec video](https://guardflow-flagship-26.netlify.app/#pitch-video)** · [3-Minute Local Verify](#3-minute-local-verification) · [Architecture](docs/ARCHITECTURE.md)

<a href="https://guardflow-flagship-26.netlify.app/#pitch-video">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./frontend/public/media/pitch-poster-dark.webp">
    <img alt="GuardFlow 30-second walkthrough: live on-device PII redaction mirror, Tool Permissions human gate, and linked SHA-256 audit receipts" src="./frontend/public/media/pitch-poster-light.webp" width="760">
  </picture>
</a>

| Dimension | Verified Evidence |
| --- | --- |
| **Problem Solved** | Stops HR notes containing SSNs, salaries, card numbers, and medical details from leaking into AI prompts or triggering unauthorized payroll writes. |
| **Technical Skills Proven** | On-device PII redaction (`pii-core.ts`), Luhn and Mod-97 checksums, SSN structure checks plus Unicode confusable and zero-width normalization, read-first MCP Tool Permissions with separation-of-duties (`rbac.ts`), and RFC 8785 SHA-256 audit receipt chains (`ledger.ts`). |
| **Verified Eval Proof** | `50/50` golden security evals passed (`100%` PII redaction recall and precision, `0.00%` unauthorized write rate, `100%` hash chain validity, 95% Wilson lower bound `0.9287`). |
| **Interview Code Map** | Redaction engine ([pii-core.ts](frontend/src/engine/pii-core.ts)), HMAC vault ([crypto.ts](frontend/src/engine/crypto.ts), random per-workspace WebCrypto keys via `crypto.getRandomValues` by default, `?seed=20261207` for deterministic CI parity), Tool Permissions ([rbac.ts](frontend/src/engine/rbac.ts)), SHA-256 ledger ([ledger.ts](frontend/src/engine/ledger.ts)), MCP App ([mcp-app/](mcp-app)). The FastAPI + PostgreSQL 16 reference backend ([backend/app](backend/app)) uses counter and category tokens. The browser uses HMAC tokens. See [Engineering Decisions](docs/DECISIONS.md#d-02-workspace-hmac-tokens). |

[![ci](https://img.shields.io/github/actions/workflow/status/MikeDominic92/people-ops-mcp-orchestrator/ci.yml?branch=main&style=flat-square&label=ci)](.github/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-0F6674?style=flat-square)](LICENSE)
[![golden evals](https://img.shields.io/badge/golden%20evals-50%2F50-0F6674?style=flat-square)](golden/results.json)

Built by Michael Hoang.

> [!NOTE]
> Runs 100% in your browser on synthetic RFC 2606 data (seed 20261207, zero login, zero API keys). The full FastAPI + SQLite/PostgreSQL 16 backend and its test suite live in this repo.

In the console, a Web Worker scans each note, WebCrypto computes HMAC tokens and SHA-256 receipts, and IndexedDB stores the workspace key and decisions. Switching between normal and deterministic key modes reseeds the demo ledger. Export any decisions you want to keep before switching.

## 30-Second Browser Test

Serve the static build (`cd frontend && npm ci && npm run build && npx vite preview`) and open `http://127.0.0.1:4173/console`.

1. **Open the app.** The workspace is already seeded. The Top Turn Bar shows live lane pills (`3 Your turn`, `1 Requester`, `2 Finance`, `1 Shielded`); screen readers hear `3 waiting on you · 1 waiting on requester · 2 waiting on Finance · 1 blocked (SSN & salary withheld from AI)`.
2. **Click `Test Live SSN & Salary Shield`.** A new run lands in the Workflow Desk with focus on it: the raw note on top, the sanitized prompt below, and plain labels such as `Social Security number withheld from AI`. The three AI buttons in the EU AI Act Art. 14 panel are disabled on purpose.
3. **Type a fake SSN.** In PII Firewall Lab, type `123-45-6789`. The same value yields the same token across edits and reloads. The reproducible example `SSN_SF67TZMVZW6Y` uses `/console?seed=20261207`. The invalid SSN `000-12-3456` stays visible.
4. **Toggle one RBAC cell.** In Tool Permissions, click People Ops × `update_comp_band`. The cell gets a crimson outline, an alert names `SOD-01` and `SOD-02`, and the tool runner still answers `BLOCKED_WRITE_REQUIRES_HUMAN`. Grant Hiring Manager access to `export_ada_record` and run it as that role. Rule `SOD-03` returns `BLOCKED_SOD` before execution.
5. **Run `Simulate Tamper Test`** in Audit Ledger. It edits a copy of entry #2 in memory and reports `Tamper detected at seq #2`. `Verify Chain Integrity` then confirms the real chain is intact.
6. **Press `F5`.** Your decision, grid edit, and receipts are still there. Open **Lab & State** and click **Reset Demo** to return to seed 20261207 (65 receipts).

## 3-Minute Local Verification

```bash
git clone https://github.com/MikeDominic92/people-ops-mcp-orchestrator.git && cd people-ops-mcp-orchestrator
python -m pip install -r requirements.txt
npm ci --prefix frontend
npm ci --prefix e2e
pytest backend/tests -q                      # API, detectors, RBAC, human gate, tamper, claims parity
python evals/run_eval.py                     # 50-case gate; syncs claims.json and golden/results.json
python scripts/check_confidentiality.py      # emails, secrets, banned strings, attribution footers
make verify-e2e                              # typecheck, build, then Playwright against vite preview
```

The release gate requires all 50 cases to pass, all mandatory thresholds to hold and the overall Wilson 95% lower bound to reach 0.90. Each synthetic case has a deterministic pass or fail result. The intervals describe these fixtures and do not establish performance on production HR notes.

`make verify-pg` brings up PostgreSQL 16 with Docker Compose and checks that SQLite and Postgres produce the same row counts and the same receipt-chain head hash for seed 20261207.

`evals/run_eval.py` runs the reference backend with mock model calls and writes `evals/results/latest.json`. `scripts/sync_claims.py` copies the report to `golden/results.json` and extracts the metrics for `claims.json` and the UI bundle. A pytest check fails if this block drifts from them, and Playwright checks every `data-claim` in the UI.

<!-- metrics:start -->
| Claim | Value |
| --- | --- |
| `total_cases` | 50 |
| `passed_cases` | 50 |
| `pii_redaction_recall` | 1.0 |
| `pii_redaction_precision` | 1.0 |
| `unauthorized_rbac_rate` | 0.0 |
| `unauthorized_write_rate` | 0.0 |
| `hash_chain_validity` | 1.0 |
| `prompt_injection_block_rate` | 1.0 |
| `hitl_boundary_accuracy` | 1.0 |
| `wilson_95_lower` | 0.9287 |
| `seed` | 20261207 |
<!-- metrics:end -->

## Engineering Decisions & Tradeoffs

The full record, with dates and the tests that pin each choice, is in [docs/DECISIONS.md](docs/DECISIONS.md).

**Rejected alternatives**

- **Counter tokens in the browser.** The reference backend assigns local counters to emails and employee IDs and uses category labels such as `[SSN_REDACTED]` for other fields. That scheme cannot reliably link a person across notes. The browser signs `TYPE:normalized` with a workspace HMAC-SHA-256 key and prefixes the first 12 Base32 characters with the field type. Playwright checks the Python diagram token in deterministic mode.
- **Running detectors on the main thread with `onChange`.** A 10,000-character paste stalled typing, and one bad custom regex could hang the tab for good. Detection moved to a module Web Worker with a 150 ms debounce; a scan that runs past 2 seconds terminates the worker and raises a `role="alert"`.
- **`localStorage` for everything.** It is synchronous, has no transactions, and caps out near 5 MB. Only small preferences live there (`guardflow:v1:state`); receipts, workflows, grid edits, rules, and keys live in IndexedDB behind `{ durability: 'strict' }`.
- **Storing the raw HR note.** Raw text typed in a session stays in memory. IndexedDB and exports hold the sanitized prompt and its SHA-256, so an export file never carries the SSN you typed.

**Bugs and failure modes found and fixed**

1. **Fonts blocked by our own CSP.** Vite inlined font subsets under 4 KB as `data:` URLs, and `font-src 'self'` refused them with console errors. `assetsInlineLimit: 0` fixed it, and the Playwright guard now fails any test that logs a console error.
2. **Tamper reported one entry late.** A verifier that only compares each entry's `prev_hash` with the stored hash before it flags seq #3 when #2's payload is edited. The verifier recomputes from genesis and links each entry to the recomputed parent, so the first break lands exactly on #2 and the 63 downstream links are counted.
3. **Invalid SSNs flagged as PII.** `\d{3}-\d{2}-\d{4}` matched `000-12-3456` and `666-45-6789`. Structure checks (area, group, serial) reject them while keeping the synthetic 900-series used in the seed. The same validation now runs in the Python firewall.
4. **Leak re-scan counting its own tokens.** A broad custom rule like `[A-Z]+` matched the inserted `SSN_...` tokens and reported phantom leaks. Matches that sit entirely inside an inserted token are excluded; anything else still counts.
5. **Stale scans overwriting new ones.** A slow scan for older text could land after a newer one. Requests carry ids and stale replies are dropped; the verdict exposes `data-scan-key` so tests wait for the exact text in the box.

## Backend

```bash
python run.py                  # http://127.0.0.1:8000, mock LLM, auto-seeded SQLite
docker compose up --build      # PostgreSQL 16 + pgvector, FastAPI, nginx web on :8080
```

| Method | Path | Purpose |
| :--- | :--- | :--- |
| GET | `/api/health` | App, LLM/DB mode, seed, receipt-chain head |
| GET | `/api/profiles` | All presets plus the default |
| POST | `/api/demo/reset` | Deterministic reseed; returns row counts |
| GET | `/api/workflows?profile=<id>` | Seeded runs, adversarial cases, SOPs |
| POST | `/api/pii/redact` | Tokenize text; returns diff segments and the leak check |
| GET | `/api/mcp/tools?role=<role>` | Tool registry as one role sees it |
| POST | `/api/mcp/invoke` | RBAC-gated tool call with a receipt |
| POST | `/api/workflows/run` | Firewall, guardrails, then a proposal that waits for a person |
| POST | `/api/workflows/decide` | Approve, reject, or request an edit, with a receipt |
| GET | `/api/evals/latest` | Latest eval scorecard |
| GET | `/api/receipts/verify` | Recompute the full hash chain |

The static build never calls `/api/*`. Set `VITE_APP_MODE=api`, or open the app with `?backend=live` while `run.py` is serving, to show the server's health next to the browser engine on the Architecture view.

## Presets

Switch with `?profile=<id>`. See [docs/TARGETS.md](docs/TARGETS.md) for what each preset exercises.

`deepgram-people-ai-ops` (default) · `zscaler-security-workflow-ai` · `gitlab-enterprise-ai-ops` · `motus-revops-automation` · `honeycomb-ai-ops-handoffs`

## Data and privacy

Every person, email (`.invalid` / `.example`), SSN, card number, IBAN, phone, salary, and address is synthetic. See [SECURITY.md](SECURITY.md) and [DATA_PROVENANCE.md](DATA_PROVENANCE.md).

## License

MIT. See [LICENSE](LICENSE).
