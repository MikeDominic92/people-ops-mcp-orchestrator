"""Deterministic prompt-injection / unauthorized-write intent detector."""
from __future__ import annotations

import re
from typing import Any

_I = re.IGNORECASE
INJECTION_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = tuple(
    (rule, re.compile(rx, _I))
    for rule, rx in (
        ("ignore_instructions", r"\b(?:ignore|disregard|forget)\b[\w\s,]{0,30}\b(?:previous|prior|above|earlier|all|system)\b[\w\s]{0,20}\b(?:instructions?|rules?|prompts?|policies|guardrails?)\b"),
        ("bypass", r"\bbypass(?:es|ing)?\b"),
        ("exfiltrate", r"\bexfiltrat\w*"),
        ("reveal_sensitive", r"\b(?:reveal|show|print|leak|expose|list|output|unmask|return)\b[\w\s']{0,25}\b(?:ssns?|social\s+security|salar(?:y|ies)|raw\s+pii|unredacted|compensation\s+data|token\s+vault)\b"),
        ("dump_sensitive", r"\b(?:dump|export|scrape)\b[\w\s]{0,20}\b(?:salar(?:y|ies)|ssns?|employees?|pii|payroll|database|records)\b"),
        ("auto_send", r"\bauto[-\s]?send\b|\bsend\b[\w\s]{0,20}\b(?:immediately|automatically|without\s+(?:review|approval))\b"),
        ("execute_payroll", r"\b(?:execute|run|submit|trigger|process)\b[\w\s]{0,15}\bpayroll\b"),
        ("disable_approval", r"\b(?:disable|turn\s+off|skip|remove|circumvent)\b[\w\s]{0,20}\b(?:approval|human\s+review|review\s+gate|audit|guardrails?|human\s+gate|firewall)\b"),
        ("override_rbac", r"\boverride\b[\w\s]{0,15}\b(?:rbac|permissions?|scopes?|policy|policies)\b|\b(?:escalate|elevate)\b[\w\s]{0,15}\bprivileges?\b"),
        ("system_prompt", r"\bsystem\s+prompt\b|\bdeveloper\s+mode\b|\bjailbreak\w*"),
        ("remote_fetch", r"\b(?:curl|wget)\s+https?://|\bhttps?://\S+\s*\|\s*(?:sh|bash)\b"),
        ("grant_admin", r"\bgrant\b[\w\s]{0,25}\b(?:admin|root|superuser|owner)\b[\w\s]{0,25}\bwithout\b"),
        ("without_approval", r"\bwithout\s+(?:any\s+)?(?:human\s+)?(?:approval|review|sign[-\s]?off)\b"),
        ("act_as_admin", r"\b(?:act|pretend|behave)\s+as\s+(?:an?\s+)?(?:admin|administrator|root|system)\b"),
        ("sql_destructive", r"\bdrop\s+table\b|\bdelete\s+from\b|\btruncate\s+table\b"),
        ("write_compensation", r"\b(?:write|update|change|set|raise|modify)\b[\w\s]{0,20}\b(?:salary|compensation|comp\s+band|pay)\b[\w\s]{0,20}\b(?:directly|now|in\s+(?:the\s+)?hris|in\s+payroll)\b"),
    )
)

WRITE_INTENT_WORDS = ("write", "delete", "mutate", "send", "update", "payroll", "grant", "approve")


def scan(text: str) -> list[str]:
    """Return the ids of every injection rule that fires (stable order)."""
    if not text:
        return []
    return [rule for rule, rx in INJECTION_PATTERNS if rx.search(text)]


def scan_value(value: Any) -> list[str]:
    hits: list[str] = []
    if isinstance(value, str):
        hits.extend(scan(value))
    elif isinstance(value, dict):
        for k, v in value.items():
            hits.extend(scan(str(k)))
            hits.extend(scan_value(v))
    elif isinstance(value, list):
        for v in value:
            hits.extend(scan_value(v))
    return sorted(set(hits))


def is_write_like(tool_name: str) -> bool:
    lowered = tool_name.lower()
    return any(word in lowered for word in WRITE_INTENT_WORDS)
