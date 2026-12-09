# DESIGN.md: Calm Nordic Clinical People Desk

GuardFlow is read by HR generalists, People Ops leads, and the occasional auditor. They scan, they do not explore. The design answers one question within five seconds of opening: whose turn is it, and what did the AI never get to see?

## Layout: three zones around one spine

1. **Turn Strip** (sticky, the only frosted chrome). The GuardFlow mark, one plain-English status line computed from state (`3 waiting on you · 1 waiting on requester · 2 waiting on Finance · 1 blocked (SSN & salary withheld from AI)`), one Fjord button (`Test Live SSN & Salary Shield`), then the preset selector, the theme toggle, and the single **Lab & State** popover (scorecard, walkthrough, reset, export, import).
2. **Left rail**, 56px. Five icon buttons with tooltips and `aria-current="page"`; the active view carries a 3px Fjord bar on its left edge. At 768px and below the rail becomes a sticky single-row bar with 52px-tall buttons and a short visible label.
3. **Center spine**, 72ch of Atkinson Hyperlegible Next. Every view lives here. Sections are separated by 1px glacier hairlines, never boxed inside other boxes.
4. **Right queue**, 280px, sticky from 1100px up. Ordered amber (your turn), slate (waiting on someone), sage (done). No bulk approve, by design: EU AI Act Art. 14 asks for a person on each decision. Below 1100px it stacks under the spine.
5. **Footer**, DOM text: `Runs locally in your browser · synthetic seed 20261207 · state persists in this browser profile until reset or evicted · full FastAPI + PostgreSQL 16 stack in repo.`

There is no horizontal tab bar, no KPI card wall, and no three-column summary box.

## Type

| Role | Family | Use |
| --- | --- | --- |
| Headings, labels | Plus Jakarta Sans Variable 500/600, tracking -0.015em | View titles, section heads, buttons |
| Body, forms | Atkinson Hyperlegible Next Variable, 15px, line-height 1.55, 72ch | Everything an HR reader reads |
| Mono | Source Code Pro Variable, 12.5px, tabular-nums | Tokens, span ids, hashes, tool names |

All three are self-hosted through Fontsource and imported in `frontend/src/main.tsx`. Playwright asserts the computed families and that no element resolves to another family. Editable inputs are 16px on mobile so iOS does not zoom.

## Color

Values live in `tokens.json` and `frontend/src/styles/tokens.css`. A pytest check recomputes every text pair and fails under 4.5:1.

| Token | Light (Nordic Snow & Frost) | Dark (Polar Dusk) |
| --- | --- | --- |
| `--bg` | `#F4F7F9` | `#0E161B` |
| `--frost` | `#E6EEF2` | `#152028` |
| `--surface` | `#FFFFFF` | `#1B2933` |
| `--ink` | `#1F2D33` | `#E3EDF2` |
| `--muted` | `#4D616A` | `#97AFBC` |
| `--glacier` (hairlines) | `#CBD9E1` | `#2B3E4A` |
| `--accent` (Deep Nordic Fjord) | `#1F5E78`, white text | `#6EC6E2`, `#0E161B` text |

Turn and egress chips: Your turn `#FEF3C7`/`#78350F` (dark `#3A2B11`/`#FDE68A`), Waiting `#EEF2F6`/`#334155` (`#1E2C36`/`#CBD5E1`), Done `#DCFCE7`/`#14532D` (`#123021`/`#BBF7D0`), PII withheld `#FFEDD5`/`#7C2D12` (`#3B2112`/`#FED7AA`), Blocked or SoD conflict `#FEE2E2`/`#991B1B` (`#3E181B`/`#FECACA`).

Light is the default. The theme persists in `guardflow:v1:state` and is applied before first paint by `public/theme-init.js`, which keeps the CSP at `script-src 'self'`.

## Surfaces and motion

- Radius 6px; chips 4px; the popover is 12px so its 6px rows sit concentric inside 6px of padding.
- Glass (`backdrop-filter: blur(16px) saturate(170%)` with a 1px top rim) appears on exactly two surfaces: the Turn Strip and the Lab & State popover. Prose, tables, forms, logs, and the RBAC grid stay matte; Playwright walks every reading element and its ancestors to prove it. Under `prefers-reduced-transparency: reduce` or `prefers-contrast: more` the glass becomes solid surface.
- Dark mode uses no drop shadows, only the `inset 0 1px 0 oklch(1 0 0 / 0.08)` rim.
- Views switch at 0 ms. Hover and focus use `150ms cubic-bezier(0.23, 1, 0.32, 1)`; `prefers-reduced-motion: reduce` removes all transitions.
- Errors change weight, not brightness: a 2px crimson border and a named rule, never a flashing red fill.

## Signature details

- **Explicit egress labels.** Every withheld class is named in words (`Social Security number withheld from AI`, `Employee identifier tokenized for AI`). Nothing is blanked, blurred, or labeled "non-sensitive".
- **Live highlights without touching the caret.** Detected spans are painted with the CSS Custom Highlight API (`::highlight(pii-ssn)` and siblings) in a read-only viewer beside the textarea, with a mirrored `<mark>` rendering for browsers without the API.
- **Tri-state grid.** Untouched RBAC cells are real indeterminate checkboxes (`aria-checked="mixed"`) labeled `Inherited: allowed` or `Inherited: denied` until a person grants or revokes them.

## Accessibility contract

- `@axe-core/playwright` with `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`, `wcag22aa`: zero violations at 360x800, 390x844, and 1440x900 in both themes, on every view, both freshly seeded and after the golden path, a SoD conflict, and a tamper test.
- Targets: at least 24x24 on desktop, 44x44 on phones (checkbox and radio targets are measured on their labels).
- `:focus-visible` draws a 2px accent outline offset by 2px. `scroll-margin-top` follows the measured Turn Strip height (a ResizeObserver writes `--strip-h`).
- Zero horizontal overflow at 360px.
