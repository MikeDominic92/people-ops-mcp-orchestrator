# Domain & Preset Binding Sheet

Each preset is a declarative JSON file in `profiles/` and loads with `?profile=<id>`. The default (`profiles/default.json`) is byte-identical to `deepgram-people-ai-ops.json`. Switching presets changes sample notes, workflow prompts, checklists, and the queue; it never forks code.

| Domain | Preset (`?profile=`) | What the preset exercises |
| :--- | :--- | :--- |
| People AI Operations | `deepgram-people-ai-ops` | Day-1 onboarding with SSN and salary withheld before drafting, ADA accommodation routed to a person, HR calibration gate |
| Security Workflow Automation | `zscaler-security-workflow-ai` | Contractor access triage, read-first MCP scopes, separation-of-duties review, tamper-evident receipts |
| Enterprise AI Operations | `gitlab-enterprise-ai-ops` | Diagnose-before-you-build routing, explicit "No AI needed" rules at $0.00, prompt-injection quarantine |
| Revenue Operations Automation | `motus-revops-automation` | Signed webhook idempotency, dead-letter replay plans, human-approved sandbox write-back |
| AI Operations Observability | `honeycomb-ai-ops-handoffs` | OpenTelemetry spans per step, Wilson 95% release gate, Sales-to-CS handoff completeness |

Every preset seeds the same shape so the Top Turn Bar reads the same way on first paint: 3 waiting on you, 1 waiting on the requester, 2 waiting on Finance, 1 blocked, 2 done.

Required keys (enforced by `backend/app/profiles.py` and `backend/tests/test_guardflow.py`): `id`, `name`, `company_target`, `domain_archetype`, `tagline`, `default_role`, `primary_workflow_type`, `accent_label`, `sample_pii_input`, `sample_workflow_title`, `sample_workflow_prompt`, `ai_scope`, `human_boundary`, `recommended_mcp_tools`, `no_ai_rule_applicable`, `kpi_highlights`, `proof_anchor`, `sample_webhook_idempotency_key`, `no_ai_sample_prompt`.
