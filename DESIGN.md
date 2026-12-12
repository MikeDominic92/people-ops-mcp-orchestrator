# GuardFlow design

GuardFlow helps People Ops staff see what a draft would disclose, who can act on it and which decision needs a person. The overview lets a visitor edit a synthetic HR note immediately. The console keeps one case, its withheld fields and the next decision together. The embedded MCP App brings the same review steps into a host pane.

## Color and type

The Split-Mirror emblem identifies GuardFlow in the favicon, overview and console. Teal is the sole brand accent. Use `accent` for filled controls and active borders, `on-accent` for their text and `accent-ink` for links, active navigation, labels and keyboard focus. Pair each status with a label or icon.

| Role | Warm Oat Day (light, default) | Warm Charcoal Night (dark) |
| --- | --- | --- |
| Canvas | `#F6F7F2` | `#141513` |
| Card surface | `#FFFFFF` | `#1C1E1B` |
| Inset surface | `#ECEEE6` | `#181A17` |
| Raised surface | `#FFFFFF` | `#242723` |
| Primary / secondary text | `#14232E` / `#4A5D6B` | `#ECEEE9` / `#A4ABA2` |
| Divider / strong divider | `#DCE0D5` / `#C2C8BA` | `#2F332E` / `#3F453E` |
| Accent fill / hover / text on fill | `#0F6674` / `#0C5560` / `#FFFFFF` | `#157A87` / `#126873` / `#FFFFFF` |
| Soft accent / accent text | `#E2F1F2` / `#0B4F59` | `#182B2D` / `#4FB3BF` |
| Your turn, fill / text / line | `#E7F2F3` / `#0F4C56` / `#5E8F95` | `#17292B` / `#79C9D2` / `#2E8B96` |
| Waiting, fill / text / line | `#EEF2F6` / `#334155` / `#64748B` | `#232623` / `#D0D5CE` / `#8E968C` |
| Shielded, fill / text / line | `#FFE4E6` / `#9F1239` / `#BE123C` | `#3A1920` / `#FDA4AF` / `#F43F5E` |
| Medical, fill / text / line | `#FCE7F3` / `#9D174D` / `#DB2777` | `#38192A` / `#F9A8D4` / `#EC4899` |
| Verified, fill / text / line | `#ECFDF5` / `#065F46` / `#047857` | `#132A22` / `#6EE7B7` / `#34D399` |

[`tokens.json`](tokens.json) records the design tokens and contrast pairs. [The CSS variables](frontend/src/styles/tokens.css) mirror them. All 20 text pairs in each theme meet the WCAG 2.2 AA threshold of 4.5:1. White on the dark theme's primary button measures 5.04:1. Accent text on dark cards measures 6.82:1. The browser saves the chosen theme in `guardflow:v1:state`. The local `theme-init.js` applies it before first paint.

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

Editing runs the detectors and HMAC tokenization on the device. Clear the previous verdict while a new scan is pending. The mirror uses a random session key and the console persists its own random workspace key. With the explicit test query `?seed=20261207`, `123-45-6789` becomes `SSN_SF67TZMVZW6Y`. Report **0 leaks after re-scan** only after scanning the resulting draft again.

### Live Kinetic Privacy Mirror

The Three.js `0.187.0` stage illustrates the last three detected fields. A scan crosses a paper note, masks its entries and reveals corresponding token cards. Edits restart the scan. A text list below the stage preserves every field and token, with a link back to the editor.

Load the `three-stage` chunk as the stage approaches the viewport. Offer pause and resume, and suspend rendering offscreen or in a hidden tab. Under `prefers-reduced-motion: reduce`, keep `data-stage-state="static"` and skip the JavaScript download. The light and dark `kinetic-stage-fallback` WebP images are separate from the hero illustration and pitch posters. Use the still if WebGL 2 is unavailable or the context is lost.

### Cut B 30s Elevator Pitch Theater

The inline player and the **Watch 30s pitch** dialog share the same local cut. Offer MP4 first and WebM second, with default English captions from `/media/guardflow-pitch.vtt`. Serve captions as `text/vtt` and support byte ranges for seeking. Read active cues from the hidden English track into a bar below the video so captions leave the recorded controls visible. Turning off captions disables the track and hides the bar. Keep play, mute, seek, captions and the expandable transcript available from the keyboard.

| Start in seconds | Chapter |
| ---: | --- |
| 0 | Human Oversight |
| 3.3 | Live Privacy Mirror |
| 12.2 | Tool Permissions |
| 16.3 | Approve & Seal |
| 19.8 | MCP App |
| 25.4 | 50/50 Proof & Demo |

Mark the current chapter with `aria-current="time"`. Opening the dialog starts playback and pauses the inline narration. Escape closes the dialog, pauses playback and returns focus to the trigger.

### Evidence and scenarios

The scorecard shows five primary results from 50 deterministic synthetic cases. Keep the data seed in metadata. Preserve the ten numeric evaluation fields from [`claims.json`](claims.json) in `data-claim` with its raw `data-value`, even when the label rounds a percentage. **More test results** reveals unauthorized access, injection blocking, human review accuracy and the lower bound of the 95% Wilson interval. The permissions explanation and five scenario links lead into review in the console.

## Console at `/console`

Direct console visits load the workspace without the Three.js stage. Legacy root links with `view`, `tab` or `profile` replace the current history entry before rendering. For example, `/?view=pii` opens `/console?view=pii`. Preserve the query and fragment.

- **Top Turn Bar.** The sticky, matte bar starts at 60px. The Your turn, Requester, Finance and Blocked counts open the first case in each lane. Announce the counts as one live sentence. Keep the shield test, scenario selector, theme toggle and Lab & State controls together. The popover has one external link. Its overview button returns to `/#pitch`.
- **Workspace rail.** Show labels and badges in 216px at widths of 1360px and up. Use a 76px compact rail from 769px to 1359px and a sticky row of short labels at 768px and below. Keep full accessible names and expose badge counts through descriptions.
- **Case queue.** At 1100px and up, a sticky 304px column groups cases by whose turn it is. Below that width it follows the workspace. Each row pairs a 3px status strip with a text label.
- **Workflow Desk.** Show intake, the worker's PII scan and the human review step in order. At a case width of 720px or more, compare the original and sanitized text side by side. Stack them on smaller cards. List withheld categories, counts and tokens directly above the decision.
- **Human decision.** Elena Vance (HRBP Approver) reviews one case at a time. The choices are **Approve & Seal SHA-256 Receipt**, **Request Clarification** and **Block / Escalate**. Keep reviewer notes and **Record decision** with the choices. A sealed decision shows the reviewer and receipt.
- **PII Lab.** Pair the editor with live detection, a sanitized draft, withheld fields and a re-scan verdict. Keep detector switches, fault examples and custom rule testing within reach.
- **Tool Permissions.** The permission grid supports arrow keys and a single tab stop. Each cell identifies the effective permission and whether it was inherited, granted or revoked. Outline separation-of-duties conflicts and name the rule. Refuse conflicting reads before execution, even after a grant. Writes remain gated by human review. The runner below shows the verdict for a role and tool.
- **Audit Ledger and Architecture.** Show the chain head, previous and current hashes, verification results and the first broken link after simulated tampering. The architecture view connects the data path to the synthetic evaluation results.

## SEP-1865 MCP App

[`mcp-app/`](mcp-app/) packages the review interface as a single HTML resource at `ui://guardflow/console.html`. The stdio server exposes it through `open_guardflow_console`. Bundle the fonts and interface assets locally. The pane follows the host theme and keeps controls usable at 360px wide.

The review queue shows one synthetic case, its withheld tokens and the named approver. The scanner submits only sanitized intake. Permission checks and receipt verification use the shared engine. Connected decisions carry the workspace revision so a stale review refreshes before the reviewer tries again. A read-only host permits local scanning and disables writes. A disconnected session requires reconnection. Standalone use keeps the demo in memory.

## Accessibility and motion

- Give keyboard focus a visible 2px accent outline. Account for the measured sticky bar height when moving focus. Keep targets at least 24x24px on desktop and 44x44px on mobile.
- Use 150ms for hover, press and focus and 200ms for selection. Switch console views immediately. Respect reduced motion and keep the text comparison usable with the stage paused.
- Check both themes at 320x728, 390x844, 768x1024, 1440x900 and 1920x1080 on the overview. Require no horizontal overflow and zero axe-core WCAG 2.2 AA violations. Test console views with seeded cases, edited notes, permission conflicts, open dialogs and simulated tampering.
