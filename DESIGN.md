# DESIGN.md: GuardFlow Visual, Interaction, and Accessibility Contract

## 1. Design Read: Calm Editorial People and Ops Governance Desk

GuardFlow is a working desk for People and Ops operators, not a demo landing page. The reference points are Notion and Retool: quiet chrome, hairline structure, dense but legible content, and one accent used only where it carries meaning (active view, primary action, vault tokens).

**Banned (`REFLEX = 0`):** warm cream or beige canvases, floating KPI card grids, status dots next to labels, tracked uppercase eyebrows above every section, sparkle icons, glow, glass blur behind reading text, puffy radii above 8px, pill clouds, loud demo buttons in the header, raw hex colors outside `tokens.json` and `tokens.css`, punctuation dashes in visible copy.

## 2. Stack Lock

* React `19.3` + Vite `8` + TypeScript strict + Tailwind CSS `4.3`.
* Single headless primitive base: `@base-ui/react` (Tabs, Popover, Dialog). Never mix Radix or React Aria.
* Icons: `lucide-react`, 16px in controls, 1.75 stroke feel.
* Fonts are self hosted through Fontsource (zero CDN requests):
  * `--font-sans: "DM Sans Variable", "DM Sans", system-ui, sans-serif;`
  * `--font-mono: "JetBrains Mono Variable", "JetBrains Mono", ui-monospace, monospace;`
* `tabular-nums` on every metric, hash, latency, and count. `text-wrap: balance` on headings, `pretty` on prose.

## 3. Palette and Materiality (Cool Mineral Off White + Deep Pine Teal)

| Role | Light | Dark |
| --- | --- | --- |
| Canvas | `oklch(0.988 0.002 195)` mineral white, zero yellow | `oklch(0.138 0.011 205)` pine slate charcoal |
| Panel | `oklch(1 0 0)` hairline panel | `oklch(0.178 0.012 205)` + `oklch(1 0 0 / 0.08)` 1px top highlight |
| Well (diff, code, receipts) | `oklch(0.960 0.005 192)` sage slate | `oklch(0.115 0.010 205)` |
| Hairline | `oklch(0.880 0.008 195)` | `oklch(0.275 0.012 205)` |
| Ink | `oklch(0.185 0.014 210)` | `oklch(0.945 0.006 200)` |
| Accent | `oklch(0.415 0.105 186)` deep pine teal | `oklch(0.720 0.105 186)` on dark ink |

Status hues (pass 155, warn 75, block 25) appear only on verdicts: status tags, vault tokens, gate buttons.

**Radius:** `--radius-sm: 4px` (tags, tokens), `--radius-md: 6px` (controls, wells), `--radius-lg: 8px` (panels, popovers). Nothing larger.

**Elevation:** panels are flat with a 1px hairline. Shadow exists only on floating layers (popover, drawer, dialog, toast) through `--shadow-pop`.

## 4. Layout

1. **Unified header (sticky, opaque):** GuardFlow mark and workspace profile switcher on the left, one quiet `Sandbox & Evals` popover trigger and the theme toggle on the right. View tabs sit in a flat sub bar with an accent underline on the active view.
2. **Policy Guardrail Ribbon:** a single 1px ruled band under the header with inline `tabular-nums` values: `PII Recall 100%`, `Unauthorized RBAC 0.00%`, `Autonomous Writes 0.00%`, `Audit Chain Verified`.
3. **Workflow Studio split workbench:** the governed runner, request editor, and live Sanitized Prompt Preview take the wide left column at the top of the viewport. The AI Scope vs Human Judgment Boundary reference sits in a hairline divided panel on the right. Human gate and run queue follow below.
4. **Sandbox & Evals popover:** Eval Suite 50/50 (opens the eval drawer), 90s Guided Tour, Reset Workspace, and seed, engine, and LLM mode details.

## 5. Operator Workflow

* **Live pre prompt redaction:** every keystroke in the request editor runs the deterministic in browser tokenizer (`frontend/src/lib/pii.ts`, mirrors `backend/app/services/pii_firewall.py`) and renders the exact vault tokens before the run.
* **Exports:** `Copy Redacted Prompt`, `Copy HR Approval Memo` (plain text human review summary with the boundary checklist), `Download Receipt JSON` (the SHA-256 chain record for the selected run). Every action confirms in place for 1.6s and announces through the live region.
* **Keyboard:** `Cmd/Ctrl+Enter` runs the governed workflow from the request editor. `Escape` closes the popover, drawer, and tour.

## 6. Viewport and Accessibility Floor (`FLOOR = 0`)

WCAG 2.2 AA `>= 4.5:1` text and `>= 3:1` UI contrast in both themes. Touch targets `>= 44x44px` on coarse pointers and narrow viewports; desktop fine pointer controls use a calmer 36px height. Zero horizontal overflow at `320x728`, `390x844`, `768x1024`, and `1440x900`. Visible `:focus-visible` rings, full `prefers-reduced-motion` support, zero console errors.
