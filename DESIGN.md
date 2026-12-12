# GuardFlow design

GuardFlow helps People Ops staff see what a draft would disclose, who can act on it and which decision needs a person. The overview lets a visitor edit a synthetic HR note immediately. The console keeps one case, its withheld fields and the next decision together. The embedded MCP App brings the same review steps into a host pane.

## Color and type

**Deep Fjord Teal is the sole brand accent.** Use it for primary actions, selection and keyboard focus. Use a softer teal for the reviewer's turn. Reserve crimson for protected identifiers and blocked actions, rose for medical information, slate for waiting and emerald for verified receipts. Pair every state with a label or icon.

| Role | Warm Human-First Oat (light, default) | Deep Fjord Night (dark) |
| --- | --- | --- |
| Canvas | `#F6F7F2` | `#0B1319` |
| Card surface | `#FFFFFF` | `#111D26` |
| Inset surface | `#ECEEE6` | `#0E1820` |
| Primary / secondary text | `#14232E` / `#4A5D6B` | `#E6EEF3` / `#9DB0BE` |
| Divider | `#DCE0D5` | `rgba(148,163,184,0.16)` |
| Deep Fjord Teal / text on accent | `#0F6674` / `#FFFFFF` | `#2DD4BF` / `#062B27` |
| Your turn, fill / text | `#E7F2F3` / `#0F4C56` | `#122C33` / `#7DDCD1` |
| Waiting, fill / text | `#EEF2F6` / `#334155` | `#1C2A36` / `#CBD5E1` |
| Shielded, fill / text | `#FFE4E6` / `#9F1239` | `#3B1620` / `#FDA4AF` |
| Medical, fill / text | `#FCE7F3` / `#9D174D` | `#3A1529` / `#F9A8D4` |
| Verified, fill / text | `#ECFDF5` / `#065F46` | `#0F2E25` / `#6EE7B7` |

[`tokens.json`](tokens.json) records the design tokens and contrast pairs. [The CSS variables](frontend/src/styles/tokens.css) mirror them. Each listed text pair must reach 4.5:1 contrast. The browser saves the chosen theme in `guardflow:v1:state`. The local `theme-init.js` applies it before first paint.

| Self-hosted family | Use |
| --- | --- |
| Bricolage Grotesque Variable | Brand, headings, navigation and action labels. Use weights around 600 to 700 for hierarchy. |
| Atkinson Hyperlegible Next Variable | Body text at 15px with 1.55 line height. Use 16px for mobile text entry. |
| Source Code Pro Variable | Vault tokens, case IDs, tool names and SHA-256 hashes. Use tabular figures and a 12.5px base in the console. |

Keep reading surfaces matte. Cards use a 16px radius, controls 8px, chips 6px and pills 999px. Light cards use a fine border and a soft two-layer shadow. Dark cards use a 1px inset highlight. Only the floating **Lab & State** popover uses glass, with `blur(20px) saturate(165%)`. Reduced transparency or increased contrast makes it opaque.

## Overview at `/`

The first screen pairs the HR privacy question with two actions, **Open Live Browser Demo (Zero Login)** and **Watch 30s pitch**. Keep the editable mirror above the fold, including at 320x728. The skip link goes straight to the note. The header pitch link jumps to the inline player.

### Live Privacy Mirror

Place **Your HR note** beside **What AI sees** and stack them on narrow screens. The four sample buttons load a new hire, salary, leave or lookalike case. Highlight detected fields in the original note and show their replacement tokens in the draft. Keep the masked count and re-scan result next to the comparison.

Editing runs the detectors and HMAC tokenization on the device. Clear the previous verdict while a new scan is pending. With the synthetic seed, `123-45-6789` becomes `SSN_SF67TZMVZW6Y`. Report **0 leaks after re-scan** only after scanning the resulting draft again.

### Live Kinetic Privacy Mirror

The Three.js `0.187.0` stage illustrates the last three detected fields. A scan crosses a paper note, masks its entries and reveals corresponding token cards. Edits restart the scan. A text list below the stage preserves every field and token, with a link back to the editor.

Load the `three-stage` chunk as the stage approaches the viewport. Offer pause and resume, and suspend rendering offscreen or in a hidden tab. Under `prefers-reduced-motion: reduce`, keep `data-stage-state="static"` and skip the JavaScript download. The light and dark `kinetic-stage-fallback` WebP images are separate from the hero illustration and pitch posters. Use the still if WebGL 2 is unavailable or the context is lost.

### Cut B 30s Elevator Pitch Theater

The inline player and the **Watch 30s pitch** dialog share the same local cut. Offer MP4 first and WebM second, with default English captions from `/media/guardflow-pitch.vtt`. Serve captions as `text/vtt` and support byte ranges for seeking. Keep play, mute, seek, captions and the expandable transcript available from the keyboard.

| Start in seconds | Chapter |
| ---: | --- |
| 0 | What GuardFlow Is |
| 7.2 | HR Data Risk |
| 16.8 | On-Device Redaction |
| 22.3 | Tool Permissions |
| 24.5 | Human Approval |
| 26.7 | Live Demo |

Mark the current chapter with `aria-current="time"`. Opening the dialog starts playback and pauses the inline narration. Escape closes the dialog, pauses playback and returns focus to the trigger.

### Evidence and scenarios

The scorecard displays the synthetic evaluation results. Preserve each of the 13 numeric keys from [`claims.json`](claims.json) in `data-claim` with its raw `data-value`, even when the label rounds a percentage. **More test results** reveals the secondary metrics. The permissions explanation and five scenario links lead into review in the console.

## Console at `/console`

Direct console visits load the workspace without the Three.js stage. Legacy root links with `view`, `tab` or `profile` replace the current history entry before rendering. For example, `/?view=pii` opens `/console?view=pii`. Preserve the query and fragment.

- **Top Turn Bar.** The sticky, matte bar starts at 60px. The Your turn, Requester, Finance and Blocked counts open the first case in each lane. Announce the counts as one live sentence. Keep the shield test, scenario selector, theme toggle and Lab & State controls together. The popover has one external link. Its overview button returns to `/#pitch`.
- **Workspace rail.** Show labels and badges in 216px at widths of 1360px and up. Use a 76px compact rail from 769px to 1359px and a sticky row of short labels at 768px and below. Keep full accessible names and expose badge counts through descriptions.
- **Case queue.** At 1100px and up, a sticky 304px column groups cases by whose turn it is. Below that width it follows the workspace. Each row pairs a 3px status strip with a text label.
- **Workflow Desk.** Show intake, the worker's PII scan and the human review step in order. At a case width of 720px or more, compare the original and sanitized text side by side. Stack them on smaller cards. List withheld categories, counts and tokens directly above the decision.
- **Human decision.** Elena Vance (HRBP Approver) reviews one case at a time. The choices are **Approve & Seal SHA-256 Receipt**, **Request Clarification** and **Block / Escalate**. Keep reviewer notes and **Record decision** with the choices. A sealed decision shows the reviewer and receipt.
- **PII Lab.** Pair the editor with live detection, a sanitized draft, withheld fields and a re-scan verdict. Keep detector switches, fault examples and custom rule testing within reach.
- **Tool Permissions.** The permission grid supports arrow keys and a single tab stop. Each cell identifies the effective permission and whether it was inherited, granted or revoked. Outline separation-of-duties conflicts and name the rule. The runner below shows the verdict for a role and tool.
- **Audit Ledger and Architecture.** Show the chain head, previous and current hashes, verification results and the first broken link after simulated tampering. The architecture view connects the data path to the synthetic evaluation results.

## SEP-1865 MCP App

[`mcp-app/`](mcp-app/) packages the review interface as a single HTML resource at `ui://guardflow/console.html`. The stdio server exposes it through `open_guardflow_console`. Bundle the fonts and interface assets locally. The pane follows the host theme and keeps controls usable at 360px wide.

The review queue shows one synthetic case, its withheld tokens and the named approver. The scanner submits only sanitized intake. Permission checks and receipt verification use the shared engine. Connected decisions carry the workspace revision so a stale review refreshes before the reviewer tries again. A read-only host permits local scanning and disables writes. A disconnected session requires reconnection. Standalone use keeps the demo in memory.

## Accessibility and motion

- Give keyboard focus a visible 2px accent outline. Account for the measured sticky bar height when moving focus. Keep targets at least 24x24px on desktop and 44x44px on mobile.
- Use 150ms for hover, press and focus and 200ms for selection. Switch console views immediately. Respect reduced motion and keep the text comparison usable with the stage paused.
- Check both themes at 320x728, 390x844, 768x1024, 1440x900 and 1920x1080 on the overview. Require no horizontal overflow and zero axe-core WCAG 2.2 AA violations. Test console views with seeded cases, edited notes, permission conflicts, open dialogs and simulated tampering.
