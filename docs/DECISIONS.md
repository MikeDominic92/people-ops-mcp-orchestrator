# Engineering Decisions

Each entry records what was chosen, what was turned down, and the test that holds the choice in place.

## D-01 Browser engine instead of a hosted API for the public demo

**Chosen:** the whole pipeline runs in the page (Web Worker, WebCrypto, IndexedDB). The FastAPI service stays in the repo as the reference backend.

**Rejected:** a hosted FastAPI instance behind the demo. It adds a server to keep alive, a cold start in front of a reviewer, and an egress path for whatever someone pastes into the box. A static build with `connect-src 'self'` cannot leak by construction.

**Held by:** `flagship.spec.ts` guard (any cross-origin request, any `/api/*` call, or any HTTP 400+ fails the test).

## D-02 HMAC tokens instead of counter tokens

**Chosen:** `TYPE_<base32(HMAC-SHA256(workspaceKey, TYPE:normalized))[:12]>`. Values are normalized first (digits only for SSN and cards, upper-case compact IBAN, lower-case email), so `123-45-6789` and `123 45 6789` share a token.

**Rejected:** `[EMP_EMAIL_001]` style counters, which the backend still uses. They number by order of appearance, so the same person gets different tokens in different turns. Also rejected: random UUIDs, which are stable only if you keep a lookup table, and that table is the PII.

**Held by:** the PII lab test (same SSN in two notes, same token) and the cross-language check that Python's `ssn_token()` in `scripts/generate_svg_diagram.py` matches the browser.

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
