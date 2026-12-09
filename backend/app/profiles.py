"""Declarative scenario profiles loaded from `profiles/*.json`."""
from __future__ import annotations

import json
from functools import lru_cache
from typing import Any

from .config import DEFAULT_PROFILE, PROFILES_DIR

PROFILE_ORDER = (
    "deepgram-people-ai-ops",
    "zscaler-security-workflow-ai",
    "gitlab-enterprise-ai-ops",
    "motus-revops-automation",
    "honeycomb-ai-ops-handoffs",
)
REQUIRED_KEYS = (
    "id", "name", "company_target", "domain_archetype", "tagline", "default_role",
    "primary_workflow_type", "accent_label", "sample_pii_input", "sample_workflow_title",
    "sample_workflow_prompt", "ai_scope", "human_boundary", "recommended_mcp_tools",
    "no_ai_rule_applicable", "kpi_highlights", "proof_anchor", "sample_webhook_idempotency_key",
    "no_ai_sample_prompt",
)


@lru_cache(maxsize=1)
def load_profiles() -> dict[str, dict[str, Any]]:
    profiles: dict[str, dict[str, Any]] = {}
    for pid in PROFILE_ORDER:
        data = json.loads((PROFILES_DIR / f"{pid}.json").read_text(encoding="utf-8"))
        missing = [k for k in REQUIRED_KEYS if k not in data]
        if missing:
            raise ValueError(f"profile {pid} missing keys: {missing}")
        profiles[pid] = data
    return profiles


def get_profile(profile_id: str | None) -> dict[str, Any]:
    profiles = load_profiles()
    return profiles.get(profile_id or DEFAULT_PROFILE) or profiles[DEFAULT_PROFILE]


def resolve_profile_id(profile_id: str | None) -> str:
    return get_profile(profile_id)["id"]
