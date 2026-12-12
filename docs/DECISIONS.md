# Engineering Decisions

D-01 through D-07 describe the current demo. D-08 and D-09 outline production work that remains unimplemented.

## D-01 Browser engine instead of a hosted API for the public demo

**Chosen:** the whole pipeline runs in the page (Web Worker, WebCrypto, IndexedDB). The FastAPI service stays in the repo as the reference backend.

**Rejected:** a hosted FastAPI instance behind the demo. It adds a server to keep alive, a cold start in front of a reviewer, and an egress path for whatever someone pastes into the box. The static build limits connections to its own origin with `connect-src 'self'`.

**Held by:** `flagship.spec.ts` guard (any cross-origin request, any `/api/*` call, or any HTTP 400+ fails the test).

## D-02 Workspace HMAC tokens

Interactive sessions generate a random 256-bit key with `crypto.getRandomValues`. WebCrypto imports the key as a non-extractable HMAC-SHA-256 signing key. The console stores it as `workspace-hmac` in IndexedDB so a reload preserves joins. The landing mirror keeps its own key in memory for the session. Resetting the console deletes its key.

The browser signs `TYPE:normalized` and uses the first 12 Base32 characters of the digest after the type prefix. A Unicode skeleton removes invisible characters and folds fullwidth ASCII, dash variants and common lookalikes. Detectors validate that skeleton and map matches to the original note. Formatting variants such as `123-45-6789` and `123 45 6789` share a token. SSNs have structural validation. Payment cards and IBANs have Luhn and Mod-97 checksums.

The public seed would let anyone precompute tokens for guessed values. Use `?seed=20261207` only for deterministic CI and synthetic examples. Node and the sandboxed `about:srcdoc` host also use the reproducible key. The console stores this key separately as `workspace-hmac-seed`. Changing modes rebuilds the synthetic ledger and updates `seed_key_mode`. Export decisions before switching and import them in their original mode. An older, unmarked key under the interactive name is replaced on upgrade.

The FastAPI reference backend assigns per-note counters to email addresses and employee IDs and uses category tokens for other fields. It does not maintain a reversible vault. A browser HMAC token supports equality checks within a workspace without storing a table of original values.

`landing.spec.ts` and `flagship.spec.ts` cover context isolation, repeated values, reloads, legacy keys, mode changes and parity with the synthetic token in `docs/architecture.svg`.

## D-03 Worker with a hard timeout instead of main-thread regex

**Chosen:** a module worker (`new Worker(new URL('../workers/pii.worker.ts', import.meta.url), { type: 'module' })`), a 150 ms debounce, request ids, and a 2-second watchdog that terminates and respawns the worker.

**Rejected:** running detectors in an `onChange` handler. JavaScript regex cannot be interrupted, so one catastrophically backtracking custom rule hangs the tab with no way back. In a worker the page stays responsive and can kill the thread.

**Held by:** the fuzz test (10,000-character input, emoji and Arabic, markup) with zero console errors.

## D-04 Two-tier persistence

**Chosen:** `localStorage` key `guardflow:v1:state` for preferences only (theme, preset, detector toggles), validated on read; IndexedDB `guardflow-ledger-v1` for receipts, workflows, invocations, grid overrides, custom rules, and keys, written in `{ durability: 'strict' }` transactions. Cross-tab updates go over `BroadcastChannel('guardflow-sync')`, and Reset closes every connection before `deleteDatabase()`.

**Rejected:** `localStorage` for everything (synchronous, no transactions, about 5 MB), and OPFS SQLite (needs cross-origin isolation headers that break ordinary embeds).

**Held by:** the persistence test (approve, reload, export, reset, import) and the cross-tab test.

## D-05 Raw notes stay in memory

**Chosen:** text typed in a session is kept in a `Map` in memory. What persists is the sanitized prompt, its SHA-256, the span offsets, and the token list. Seeded runs re-derive their synthetic raw note from code.

**Rejected:** storing raw text "because it is only the user's own browser". Browser profiles get synced, backed up by the OS, and inspected by extensions. An HR tool should not leave SSNs in a database the user never asked for.

**Held by:** the export test asserts the exported JSON never contains the SSN typed into the reviewer notes.

## D-06 Highlight API in a separate viewer instead of a rich editor

**Chosen:** a plain `<textarea>` for input and a read-only viewer painted with `CSS.highlights`, mirrored to `<mark>` where the API is missing.

**Rejected:** a `contenteditable` editor with inline marks. Re-rendering marks while someone types moves the caret, breaks IME composition, and fights the browser's undo stack.

## D-07 Verifier that re-links downstream entries

**Chosen:** recompute every hash from genesis and feed the recomputed hash (not the stored one) into the next entry.

**Rejected:** checking each entry against its stored neighbor. That style reports the break one entry late (at #3 when #2's payload changed) and cannot count how far the damage reaches.

**Held by:** the ledger test (`Tamper detected at seq #2`, 63 downstream links) and an independent in-test recomputation of entry #1 straight from IndexedDB.

## D-08 Local ONNX / GLiNER NER roadmap

For production server or edge deployments, evaluate a local GLiNER named entity recognition model with ONNX Runtime. It could identify unstructured names, locations and sensitive phrases outside the configured rules without sending notes to a third-party API. Merge its spans with checksum and pattern matches before tokenization, then measure false positives and missed entities on held-out, multilingual cases. The current 50-case benchmark covers the deterministic rules only.

## D-09 Ephemeral enclave Vault detokenization

A production deployment could use per-tenant KMS-backed HMAC keys and a separate encrypted mapping for fields that must be restored. A short-lived enclave would release only the approved fields for one named destination after verifying the human approval, tenant, purpose and expiry. Deny expired or replayed approvals, discard plaintext when the transfer ends and record the decision without raw values. The demo has no detokenization path.

## Failure modes found while building

| What broke | Cause | Fix |
| --- | --- | --- |
| Console errors on every load of the static build | Vite inlined font subsets under 4 KB as `data:` URLs; `font-src 'self'` blocked them | `build.assetsInlineLimit: 0` |
| `000-12-3456` withheld as an SSN | Pattern-only detection | SSA structure checks, kept the 900-series for synthetic data, mirrored in Python |
| Phantom leaks after re-scan | A broad custom rule matched the inserted tokens | Ignore matches fully inside inserted token ranges |
| Older scan result replacing a newer one | Out-of-order worker replies | Request ids; `data-scan-key` exposes which text a verdict belongs to |
| axe `label-content-name-mismatch` on phones | Visible rail label "PII Lab" was not part of the name "PII Firewall Lab" | Visible short labels are substrings of the accessible name |
| Horizontal overflow at 390px after a tamper test | 64-character hash in a banner | `overflow-wrap: anywhere` on banners and hash fields |
| `scrollable-region-focusable` on the ledger table | Keyboard users could not scroll the wrapper | The wrapper is a labeled, focusable region |
