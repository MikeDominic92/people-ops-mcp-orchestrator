# DESIGN.md: Modern People AI Operations Desk

GuardFlow is used by HR generalists, People Ops leads, and the occasional auditor. They scan, they do not explore. Within five seconds of opening, the desk answers three questions: **whose turn is it, what did the AI never see, and what do I do now?** The visual target is a crisp, warm operations product in the Lattice / Linear / Notion family. It is not a paper worksheet, not a KPI wall, and not a purple AI demo.

Values live in [`tokens.json`](tokens.json) (W3C DTCG 2025.10) and are mirrored in `frontend/src/styles/tokens.css`. A pytest check recomputes every text pair in `tokens.json` and fails under 4.5:1.

## Layout: app chrome around one active case

```
┌──────────────────────── Top Turn Bar 60px (glass, sticky) ─────────────────────────┐
│ GuardFlow · [3 Your turn][1 Requester][2 Finance][1 Shielded]   CTA  Scenario ◐ Lab │
├──────────┬───────────────────────────────────────────────────────┬────────────────┤
│ Rail     │ View header                                           │ Case queue     │
│ 216px    │ ┌ Active case card ─────────────────────────────────┐ │ 304px          │
│ Desk  3  │ │ chip · case id · title · meta                     │ │ Your turn (3)  │
│ PII Lab  │ │ 1 Raw intake ──✓── 2 PII firewall ──✓── 3 Human gate│ │ ▌card         │
│ MCP RBAC │ │ ┌ Raw HR note ────────┐┌ Sanitized AI prompt ─────┐│ │ Waiting (3)    │
│ Ledger 65│ │ │ chips inline        ││ token badges · sha · 0 ✓ ││ │ ▌card         │
│ Arch     │ │ └─────────────────────┘└──────────────────────────┘│ │ Closed (3)     │
│          │ │ Withheld-from-AI token cards                       │ │ ▌card         │
│          │ │ Decision bar: Approve & Seal · Clarify · Block      │ │                │
│          │ └────────────────────────────────────────────────────┘ │                │
└──────────┴───────────────────────────────────────────────────────┴────────────────┘
```

1. **Top Turn Bar** (60px, sticky, the only glass besides the Lab & State popover). Brand lockup, then **Live Queue Status Pills** computed from state: `3 Your turn` (amber), `1 Requester` (slate), `2 Finance` (slate), `1 Shielded` (crimson). Each pill opens the first case in that lane. The full plain-English sentence (`3 waiting on you · 1 waiting on requester · 2 waiting on Finance · 1 blocked (SSN & salary withheld from AI)`) stays in the DOM as a visually hidden `aria-live` status, so screen-reader users hear a sentence instead of four numbers. Then the Fjord Teal CTA **Test Live SSN & Salary Shield**, the custom-styled Scenario selector (neutral archetype labels, `?profile=` slugs unchanged), the theme toggle, and the **Lab & State** popover.
2. **Workspace rail.** 216px with icon, label, and live badge at 1360px and up (`Desk 3`, `PII Lab`, `MCP RBAC`, `Audit Ledger 65`, `Architecture`). 76px icon-over-label rail from 769px to 1359px. At 768px and below it becomes a sticky single-row tab bar with 52px targets. The active item gets a teal-soft fill and a 3px Fjord strip. Badges are `aria-hidden` and exposed through `aria-describedby`, so accessible names stay exactly the view names.
3. **Main canvas.** Cards on a cool cloud canvas. The Workflow Desk shows the active case above the fold: 3-stage pipeline, side-by-side redaction diff, withheld strip, and decision bar. Supporting material (judgment boundary, AI checklist, OTel spans, composer) follows below.
4. **Case queue** (304px, sticky, from 1100px). Three lanes: Your turn, Waiting on someone, Closed or blocked. Cards carry a 3px left status strip (amber, slate, crimson, emerald). There is no bulk approve, by design: EU AI Act Art. 14 asks for a person on each decision. Below 1100px the queue stacks under the canvas.
5. **Footer**, DOM text: `Runs locally in your browser · synthetic seed 20261207 · state persists in this browser profile until reset or evicted · full FastAPI + PostgreSQL 16 stack in repo.`

## The Workflow Desk case card

- **Pipeline bar.** `1 Raw HR Intake` → `2 Web Worker PII Firewall (N fields vaulted · 0.00% leak)` → `3 Human Calibration Gate (EU AI Act Art. 14)`. Done stages get an emerald check, the live stage gets an amber ring, and a blocked stage gets a crimson shield. A small SVG stacked bar under stage 2 shows the withheld categories by share.
- **Redaction diff, 50/50 from a 720px case width** (container query), stacked below that.
  - Left: **Raw HR Note (Never Sent to AI)**. Detected values render as rounded semantic chips inline: compensation amber, SSN / card / IBAN crimson, ADA / medical rose, employee ID and contact slate.
  - Right: **Sanitized AI Prompt (Vault Tokens Only)**. Every vault token renders as a matching monospace badge (`COMP_…`, `SSN_…`, `MED_…`). The footer carries a SHA-256 pill and an emerald `0 leaks after re-scan` shield.
- **Withheld-from-AI strip.** Compact token cards, one per class: category dot, the explicit egress label (`Social Security number withheld from AI`), count, and vault token(s).
- **Decision bar.** Three tactile radio cards: **Approve & Seal SHA-256 Receipt** (emerald), **Request Clarification** (amber), **Block / Escalate** (crimson), plus reviewer notes and **Record decision**. They map to `approve`, `request_edit`, and `reject`. A decided case shows its sealed receipt instead.

## Type

| Role | Family | Use |
| --- | --- | --- |
| Headings, brand, buttons, labels | Plus Jakarta Sans Variable 600/650, tracking -0.015em | View titles, card heads, pills, nav |
| Body, HR notes, policy copy | Atkinson Hyperlegible Next Variable, 15px, line-height 1.55 | Everything an HR reader reads |
| Mono | Source Code Pro Variable, 12.5px, `tabular-nums` | Vault tokens, SHA-256 hashes, tool names, case IDs |

Only these three self-hosted Fontsource packages ship, imported in `frontend/src/main.tsx`. There are no CDN fonts and nothing else. Playwright asserts the computed families and that no element resolves to another family. Inputs are 16px on phones so iOS does not zoom.

## Color

| Token | Light (Soft Cool Cloud) | Dark (Deep Fjord Night) |
| --- | --- | --- |
| `--canvas` | `#F3F6F9` | `#0B1319` |
| `--surface` (cards) | `#FFFFFF` | `#111D26` |
| `--sunken` (wells) | `#EEF3F7` | `#0E1820` |
| `--ink` / `--muted` | `#14232E` / `#4A5D6B` | `#E6EEF3` / `#9DB0BE` |
| `--line` | `#DDE5ED` | `rgba(148,163,184,0.16)` (solid `#26323D`) |
| `--accent` Deep Fjord Teal | `#0F6674`, white text | `#2DD4BF`, `#062B27` text |
| Human turn (amber) | `#FEF3C7` / `#92400E`, strip `#B45309` | `#3A2A0E` / `#FCD34D`, strip `#F59E0B` |
| PII shield (crimson) | `#FFE4E6` / `#9F1239`, strip `#BE123C` | `#3B1620` / `#FDA4AF`, strip `#FB7185` |
| ADA / medical (rose) | `#FCE7F3` / `#9D174D` | `#3A1529` / `#F9A8D4` |
| Verified receipt (emerald) | `#ECFDF5` / `#065F46`, check `#047857` | `#0F2E25` / `#6EE7B7`, check `#34D399` |
| Waiting (slate) | `#EEF2F6` / `#334155` | `#1C2A36` / `#CBD5E1` |

Banned: generic AI purples (`#6366f1`, `#7c3aed`, `#8b5cf6`, `#7c5cff`), neon glows, gradient text, and raw `1px solid #000` wireframes.

## Surfaces, depth, and motion

- Radii: cards 12px, controls 8px, chips 6px, pills 999px.
- Light depth: `1px solid var(--line)` plus a two-layer shadow (`0 1px 2px` plus `0 4px 12px -2px`). Raised elements such as the active case, popover, and dialogs use a deeper `0 12px 32px -8px` layer.
- Dark depth: no drop shadows, only the `inset 0 1px 0 rgba(255,255,255,0.05)` rim on each card.
- Glass (`backdrop-filter: blur(16px) saturate(170%)`) appears on exactly two surfaces: the Top Turn Bar and the Lab & State popover. Prose, tables, forms, logs, the RBAC grid, the queue, and the footer stay matte, and Playwright walks every reading element and its ancestors to prove it. Under `prefers-reduced-transparency: reduce` or `prefers-contrast: more`, glass becomes solid surface.
- Motion: hover, press, and focus use `150ms cubic-bezier(0.2, 0.8, 0.2, 1)`, and selection uses 200ms. Views switch at 0 ms with no entrance animation. `prefers-reduced-motion: reduce` removes every transition.
- Errors change weight, not brightness: a 2px crimson outline and a named rule, never a flashing red fill.

## Views

- **PII Lab.** Editor and live verdict on the left. Detected spans (CSS Custom Highlight API, with a `<mark>` fallback) and the sanitized prompt with token badges on the right. Withheld token cards, gate status cards, detector switches, and the custom regex rule tester follow.
- **MCP RBAC Matrix.** A `role="grid"` with roving tabindex and tri-state checkboxes. Each cell is a permission pill: emerald **Read** (read, propose, or sensitive-read allowed), amber **Human gate** (a write tool held by a role), crimson **Denied**. A sub-label says whether the cell is Inherited, Granted, or Revoked. A SoD conflict draws a 2px crimson outline and names the rule. The tool-call runner sits below.
- **Audit Ledger.** A chain summary (entries, head hash, seed match), verify / tamper / checkpoint actions, and a vertical hash-chain timeline of cards (seq, action, actor, `prev → hash`).
- **Architecture.** A horizontal SVG data path, the "what runs where" cards, and eval stat tiles with category bars rendered from `claims.json`.

## Accessibility contract

- `@axe-core/playwright` with `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`, `wcag22aa`: zero violations at 360x800, 390x844, and 1440x900 in both themes, on every view, both freshly seeded and after the golden path, a SoD conflict, and a tamper test.
- Targets: at least 24x24 on desktop and 44x44 on phones. Checkbox and radio targets are measured on their labels.
- `:focus-visible` draws a 2px accent outline offset by 2px. `scroll-margin-top` follows the measured Top Turn Bar height (a ResizeObserver writes `--strip-h`).
- Zero horizontal overflow at 360px. Light is the default. The theme persists in `guardflow:v1:state` and is applied before first paint by `public/theme-init.js`, which keeps the CSP at `script-src 'self'`.
