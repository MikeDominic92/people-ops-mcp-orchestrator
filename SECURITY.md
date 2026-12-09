# Security

## Scope

GuardFlow is a clean-room portfolio project. It holds no customer data, no employer data, and no credentials. Everything it processes is synthetic and generated from seed 20261207 (see [DATA_PROVENANCE.md](DATA_PROVENANCE.md)).

## What the browser build guarantees

- **No network egress.** The static build ships with `connect-src 'self'` in both `netlify.toml` and a build-time CSP `<meta>`, and it never calls `/api/*` unless you opt in with `VITE_APP_MODE=api` or `?backend=live`. Playwright fails any test that makes a cross-origin request or receives an HTTP status of 400 or above.
- **Raw notes stay in the tab.** Text you type is scanned in a Web Worker and kept in memory only. IndexedDB, exports, and receipts hold the sanitized prompt and its SHA-256.
- **Keyed pseudonyms.** Tokens are `TYPE_<base32(HMAC-SHA256(workspaceKey, normalized))[:12]>`. The workspace key is derived from the public seed so the demo is reproducible, and it is stored as a non-extractable `CryptoKey`. A real deployment would generate a random per-tenant key instead; with the seed-derived key, anyone holding a candidate value and the seed can confirm a guess.
- **Tamper evidence, not tamper proofing.** The receipt chain detects edits made after the fact. Someone with full control of the browser profile can still rebuild the whole chain from genesis. Signed checkpoints (Ed25519, or ECDSA P-256 where Ed25519 is unavailable) narrow that window. A browser-generated key proves artifact integrity and consistency, not PKI identity attestation.
- **No secrets in source or dist.** `scripts/check_confidentiality.py` scans for non-RFC 2606 emails, credential patterns, private terms, and attribution footers. Netlify secret scanning stays on. The build emits no `.map` files.

## What the backend guarantees

- The AI layer holds no write scope. `hris_write_compensation_direct` is denied for every role, and any unknown write-like tool name is denied with `WRITE_TOOL_FORBIDDEN`.
- Prompt-injection patterns in workflow input or tool arguments are blocked before any model step (`blocked_policy`).
- Every allow, deny, run, and human decision writes a SHA-256 hash-chained receipt; `GET /api/receipts/verify` recomputes the chain.

## Reporting a problem

Open a GitHub issue with the label `security`, or use GitHub's private vulnerability reporting on this repository. Please do not include real personal data in a report; the synthetic fixtures are enough to reproduce anything in scope.
