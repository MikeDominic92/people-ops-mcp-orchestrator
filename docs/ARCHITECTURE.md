# ARCHITECTURE.md: GuardFlow System Architecture

```mermaid
flowchart TD
    A["Internal Ops Request (Role Context)"] --> B["RBAC Scope Check (Read-First MCP Registry)"]
    B --> C["Deterministic Pre-Prompt PII Redaction Firewall"]
    C --> D["Redacted Context to Workflow Engine + OTel Spans"]
    D --> E["AI Step: Policy-Cited Checklist + Boundary Card"]
    E --> F["Mandatory Human Judgment Gate"]
    F --> G["Approved Action Output"]
    F --> H["Rejected or Edited Feedback Loop"]
    G --> I["SHA-256 Hash-Chained Audit Receipt Ledger"]
    H --> I
```

## Offline SVG and HR Executive Showcase Card

* `scripts/generate_svg_diagram.py` generates crisp offline `docs/architecture.svg` (zero external CDN fonts or scripts).
* The frontend embeds an interactive **Architecture and Proof Graph** tab displaying live flow inspection, eval pass metrics, and a downloadable SVG/PNG architecture card (`docs/architecture-card.png`) ready for executive cover letters and HR direct messages.
