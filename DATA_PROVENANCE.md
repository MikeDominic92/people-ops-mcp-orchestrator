# Data Provenance

Every record in GuardFlow is synthetic. Nothing was copied from a real HRIS, ticket queue, or person.

| Data | Source | Notes |
| --- | --- | --- |
| Backend seed: 30 employees, 15 SOPs, 12 workflow runs, 8 adversarial cases | `backend/app/seed.py`, `random.Random(20261207)`, timestamps anchored at 2026-12-07T09:00:00Z | Identical rows and receipt hashes on every run; `scripts/seed_synthetic.py` and `POST /api/demo/reset` share the code |
| Browser seed: 45 workflow runs (9 per preset), 65 receipts | `frontend/src/engine/seedData.ts`, timestamps at 37-second steps from the same anchor | Same head hash after every Reset Demo |
| Preset notes and prompts | `profiles/*.json`, mirrored to `frontend/src/data/profiles.json` by `scripts/sync_claims.py` | A pytest check keeps the mirror identical |
| Golden eval cases | `evals/golden.jsonl`, 50 hand-written cases | 15 PII, 12 RBAC, 13 human-gate, 10 injection and write refusal |
| Metrics | `evals/results/latest.json` produced by `evals/run_eval.py` | Copied to `golden/results.json`, `claims.json`, and the UI bundle |

## Identifiers

- **Emails** use RFC 2606 reserved domains only: `.invalid` (for example `priya.raman@people.invalid`) and `.example` (`marcus.lee@customer.example`).
- **SSNs** in the seed use the 900 area range (`900-12-3456`), which the SSA never assigns. The browser test also uses `123-45-6789`, a widely published sample.
- **Card numbers** are published test numbers that pass Luhn (`4532 0151 1283 0366`). Their one-digit neighbors are used to prove non-matches.
- **IBANs** are the published ISO 13616 examples `DE89 3704 0044 0532 0130 00` and `GB82 WEST 1234 5698 7654 32`.
- **Phones** use 555 numbers and the UK drama range `+44 20 7946 0xxx`.
- **Names** come from small fixed lists combined by the seeded generator. Any match to a real person is coincidence.

## Regulatory references

EU AI Act Article 14 (human oversight) is cited by name only. No proprietary questionnaires, frameworks, or licensed content ship in this repository.
