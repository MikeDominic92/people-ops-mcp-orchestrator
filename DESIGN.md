# DESIGN.md: GuardFlow Visual, Interaction, and Accessibility Contract

## 1. Design Read: Calm Editorial People and Ops Governance Desk

GuardFlow is a working desk for People and Ops operators, not a demo landing page. The reference points are Notion and Retool: quiet chrome, hairline structure, dense but legible content, and one accent used only where it carries meaning (active view, primary action, vault tokens).

**Banned (`REFLEX = 0`):** warm cream or beige canvases, floating KPI card grids, status dots next to labels, tracked uppercase eyebrows above every section, sparkle icons, glow, glass blur behind reading text (tickets, tables, forms, logs, previews), glass stacked inside glass, `transition: all`, `scale()` press on wide buttons, puffy radii above 8px, pill clouds, loud demo buttons in the header, raw hex colors outside `tokens.json` and `tokens.css`, punctuation dashes in visible copy.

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
| Panel | `oklch(1 0 0)` ring elevated panel | canvas mixed 3% toward the hue matched lift `oklch(0.98 0.01 205)` (`oklch(0.163 0.011 205)`) |
| Popover | `oklch(1 0 0)` | canvas mixed 6% toward the lift (`oklch(0.189 0.011 205)`) |
| Hover | `oklch(0.972 0.004 195)` | canvas mixed 9% toward the lift (`oklch(0.214 0.011 205)`) |
| Well (diff, code, receipts) | `oklch(0.960 0.005 192)` sage slate | `oklch(0.115 0.010 205)` |
| Hairline | `oklch(0.880 0.008 195)` | `oklch(0.275 0.012 205)` |
| Ink | `oklch(0.185 0.014 210)` | `oklch(0.945 0.006 200)` |
| Accent | `oklch(0.415 0.105 186)` deep pine teal | `oklch(0.720 0.105 186)` on dark ink |

Status hues (pass 155, warn 75, block 25) appear only on verdicts: status tags, vault tokens, gate buttons.

**Radius:** `--radius-sm: 4px` (tags, tokens, popover menu rows), `--radius-md: 6px` (controls, wells), `--radius-lg: 8px` (panels, popovers, segmented tracks). Nothing larger. Nested radii are concentric (`outer = inner + padding`): popover 8px with 4px padding holds 4px menu rows; the run filter track is 8px with 3px padding holding 5px thumbs.

**Elevation (light):** panels drop the opaque border for a 3 layer stack: `0 0 0 1px var(--ring-subtle)` translucent ring, `0 1px 2px -1px var(--shadow-tint-sm)` and `0 4px 14px -4px var(--shadow-tint-md)` pine tinted ambient shadows (never neutral gray), and `inset 0 1px 0 var(--specular-top)`. A transparent 1px border stays so Windows forced colors still draws an edge.

**Elevation (dark):** the OKLCH lightness ladder above carries depth (values ship resolved, not as runtime `color-mix`, because the minified `lab()` canvas makes Chrome drop the hue); panels add only `0 0 0 1px oklch(1 0 0 / 0.08)` plus `inset 0 1px 0 oklch(1 0 0 / 0.08)`. No dark drop shadows on panels.

## 3a. Optical Glass: Glass Is Chrome, Reading Stays Matte

Glass is allowed on exactly four kinds of surface, all through one shared material rule in `index.css`:

1. The sticky header (brand, workspace switcher, view tabs).
2. The `Sandbox & Evals` popover.
3. The Eval Suite drawer and the Guided Tour dialog (both sit over a scrim; their inner wells stay matte).
4. The active thumb of the run filter segmented control.

Material stack: `--glass-tint` (light `oklch(0.993 0.004 192 / 0.84)`, dark `oklch(0.19 0.012 205 / 0.80)`) under a `linear-gradient(180deg, var(--glass-sheen) 0%, transparent 55%)` sheen (light `0.24`, dark `0.06` white), `backdrop-filter: blur(16px) saturate(175%)` with the `-webkit-` twin, and a Fresnel rim: `inset 0 1px 0 var(--glass-rim-hi)`, `inset 0 -1px 0 var(--glass-rim-lo)`, plus a pine tinted soft shadow. The alpha floor keeps every ink token above 4.5:1 even over the darkest scrolled content.

**Never** on panels, the request editor, the sanitized preview, tables, receipts, or logs. Never glass inside glass (the header tabs use a flat accent underline, not a glass thumb).

**Ambient wash:** one `radial-gradient(ellipse 80% 220px at 50% -40px, var(--ambient-wash), transparent 72%)` on the body, pine teal at 6% (light) and 5% (dark), so the frosted header refracts a hint of brand depth instead of sitting on flat white.

**Fallback:** under `prefers-reduced-transparency: reduce`, `prefers-contrast: more`, or a browser without `backdrop-filter`, every glass surface becomes opaque `--surface-chrome-solid` with `backdrop-filter: none`.

**Vault token chips:** masked PII tokens (`[SSN_REDACTED]`, `[COMP_REDACTED]`, `[MED_REDACTED]`) render as tactile frosted chips: a small lock glyph, a category tinted translucent fill with a white top sheen, an inner 1px category ring, and a 1px tinted drop. They sit inside matte reading wells, so the frost is drawn with tint and rim only, no `backdrop-filter`.

## 3b. Tactile Controls and Motion

* Primary buttons: vertical tonal depth (top stop is the accent mixed 6% toward the hue matched lift `oklch(0.98 0.02 186)`, so the hue never drifts), `inset 0 1px 0 oklch(1 0 0 / 0.24)` rim, and a 1px sink on `:active` (`translateY(1px)` in `90ms cubic-bezier(0.23, 1, 0.32, 1)`) with an equal length shadow list. No `scale()` presses.
* Leading icon buttons take 2px less padding on the icon side so icon plus label read optically centered.
* Every `:hover` rule (hand written and Tailwind `hover:`) only applies under `@media (hover: hover) and (pointer: fine)`.
* Transitions name their properties (`transform`, `opacity`, `box-shadow`, `background-color`, `border-color`, `color`) at 140ms to 200ms on `cubic-bezier(0.23, 1, 0.32, 1)`. Never `transition: all`. `prefers-reduced-motion: reduce` collapses all of it.
* Spacing: 20px between major groups (glance strip, panel grid rows), 6px to 12px inside related controls.
* Lab and seed metadata (seed, engine, synthetic data note, receipts) live only inside the `Sandbox & Evals` popover, never on the main canvas.

## 4. Layout

1. **Unified header (sticky, frosted glass):** GuardFlow mark and workspace profile switcher on the left, one quiet `Sandbox & Evals` popover trigger and the theme toggle on the right. View tabs sit in a flat sub bar with an accent underline on the active view.
2. **Policy Guardrail Ribbon:** a single 1px ruled band on the bare canvas (it lets the ambient wash through) under the header with inline `tabular-nums` values: `PII Recall 100%`, `Unauthorized RBAC 0.00%`, `Autonomous Writes 0.00%`, `Audit Chain Verified`.
3. **Workflow Studio split workbench:** the governed runner, request editor, and live Sanitized Prompt Preview take the wide left column at the top of the viewport. The AI Scope vs Human Judgment Boundary reference sits in a hairline divided panel on the right. Human gate and run queue follow below.
4. **Sandbox & Evals popover:** Eval Suite 50/50 (opens the eval drawer), 90s Guided Tour, Reset Workspace, and seed, engine, and LLM mode details.

## 5. Operator Workflow

* **Live pre prompt redaction:** every keystroke in the request editor runs the deterministic in browser tokenizer (`frontend/src/lib/pii.ts`, mirrors `backend/app/services/pii_firewall.py`) and renders the exact vault tokens before the run.
* **Exports:** `Copy Redacted Prompt`, `Copy HR Approval Memo` (plain text human review summary with the boundary checklist), `Download Receipt JSON` (the SHA-256 chain record for the selected run). Every action confirms in place for 1.6s and announces through the live region.
* **Keyboard:** `Cmd/Ctrl+Enter` runs the governed workflow from the request editor. `Escape` closes the popover, drawer, and tour.

## 6. Viewport and Accessibility Floor (`FLOOR = 0`)

WCAG 2.2 AA `>= 4.5:1` text and `>= 3:1` UI contrast in both themes. Touch targets `>= 44x44px` on coarse pointers and narrow viewports; desktop fine pointer controls use a calmer 36px height. Zero horizontal overflow at `320x728`, `390x844`, `768x1024`, and `1440x900`. Visible `:focus-visible` rings, full `prefers-reduced-motion` support, zero console errors.
