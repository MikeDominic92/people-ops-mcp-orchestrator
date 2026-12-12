"""Deterministic pre-prompt PII firewall.

Every detector is a pure regex so the same input always yields the same tokens,
the same diff, and the same SHA-256. The firewall re-scans its own output and
reports `leak_check_passed=False` if any detector still fires.
"""
from __future__ import annotations

import hashlib
import re
import time
from dataclasses import dataclass
from typing import Any

CATEGORY_TOKENS = {
    "phone": "[PHONE_REDACTED]",
    "ssn": "[SSN_REDACTED]",
    "compensation": "[COMP_REDACTED]",
    "address": "[ADDR_REDACTED]",
    "medical": "[MED_REDACTED]",
    "payment_card": "[PAN_REDACTED]",
    "iban": "[IBAN_REDACTED]",
}

# Category priority when two detectors overlap with equal span length (lower wins).
PRIORITY = {
    "email": 0,
    "iban": 0,
    "payment_card": 0,
    "ssn": 1,
    "employee_id": 2,
    "phone": 3,
    "compensation": 4,
    "address": 5,
    "medical": 6,
}


def _ssn_ok(value: str) -> bool:
    """SSA structure check: area != 000/666, group != 00, serial != 0000.

    The 900-999 area range (ITIN and synthetic test numbers) is accepted on purpose so
    seeded fixtures such as 900-12-3456 are still withheld from the model.
    """
    digits = re.sub(r"\D", "", value)
    if len(digits) != 9:
        return False
    area, group, serial = digits[:3], digits[3:5], digits[5:]
    return area not in ("000", "666") and group != "00" and serial != "0000"


def _luhn_ok(value: str) -> bool:
    digits = [int(c) for c in re.sub(r"\D", "", value)]
    if not 13 <= len(digits) <= 19:
        return False
    total = 0
    for i, d in enumerate(reversed(digits)):
        if i % 2 == 1:
            d *= 2
            if d > 9:
                d -= 9
        total += d
    return total % 10 == 0


def _iban_ok(value: str) -> bool:
    """ISO 13616: move the first four characters to the end, letters to numbers, mod 97 == 1."""
    compact = re.sub(r"\s", "", value).upper()
    if not 15 <= len(compact) <= 34 or not re.fullmatch(r"[A-Z]{2}\d{2}[A-Z0-9]+", compact):
        return False
    rearranged = compact[4:] + compact[:4]
    numeric = "".join(str(int(ch, 36)) for ch in rearranged)
    return int(numeric) % 97 == 1


@dataclass(frozen=True)
class Detector:
    category: str
    pattern: re.Pattern[str]
    group: int = 0
    validate: Any = None


_I = re.IGNORECASE
_STREET_SUFFIX = (
    r"(?:Street|St|Avenue|Ave|Boulevard|Blvd|Road|Rd|Lane|Ln|Drive|Dr|Court|Ct|Terrace|Ter|"
    r"Way|Place|Pl|Parkway|Pkwy|Circle|Cir|Highway|Hwy|Square|Sq)"
)
_AMOUNT = r"\$?\s?(?:\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d{4,}(?:\.\d{1,2})?|\d+(?:\.\d+)?\s?[kK]\b)"
_COMP_KEYWORDS = (
    r"(?:base\s+salary|base\s+pay|salary|compensation|comp|bonus|equity|wage|wages|stipend|"
    r"total\s+rewards|annual\s+pay|pay\s+rate|signing\s+bonus|rsu\s+grant|offer)"
)
_MEDICAL_TERMS = (
    "ADA ergonomic accommodation",
    "disability accommodation",
    "ADA accommodation",
    "mental health leave",
    "pregnancy leave",
    "maternity leave",
    "paternity medical leave",
    "medical leave",
    "medical condition",
    "FMLA leave",
    "FMLA",
    "anxiety disorder",
    "physical therapy",
    "chronic migraine",
    "chemotherapy",
    "insulin",
    "diabetic",
    "diabetes",
    "surgery",
    "wheelchair",
    "prescription",
    "diagnosis",
    "HIPAA",
    "epilepsy",
    "asthma",
    "depression",
    "PTSD",
)

DETECTORS: tuple[Detector, ...] = (
    Detector("email", re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}\b")),
    Detector("employee_id", re.compile(r"\b(?:EMP|EID)[-_ ]?\d{3,6}\b", _I)),
    # SSNs: dashed / spaced, and labelled 9-digit forms (label kept, digits redacted).
    Detector("ssn", re.compile(r"\b\d{3}-\d{2}-\d{4}\b"), validate=_ssn_ok),
    Detector("ssn", re.compile(r"\b\d{3} \d{2} \d{4}\b"), validate=_ssn_ok),
    Detector("ssn", re.compile(r"\b(?:SSN|social\s+security(?:\s+number)?)\s*(?:#|no\.?|number)?\s*[:=]?\s*(\d{9})\b", _I), 1, _ssn_ok),
    # Payment card numbers: 13 to 19 digits with optional space or hyphen groups, Luhn checked.
    Detector("payment_card", re.compile(r"\b\d(?:[ -]?\d){12,18}\b"), validate=_luhn_ok),
    # IBAN: country code, two check digits, BBAN; compact or 4-character groups, mod-97 checked.
    Detector("iban", re.compile(r"\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){2,7}(?: ?[A-Z0-9]{1,4})?\b"), validate=_iban_ok),
    Detector("iban", re.compile(r"\b[A-Z]{2}\d{2}[A-Z0-9]{11,30}\b"), validate=_iban_ok),
    # Phones: 555-014-8821, (555) 014-8821, +1-555-014-8821, 555.014.8821, 555-0142
    Detector("phone", re.compile(r"(?:\+1[-.\s]?)?(?:\(\d{3}\)\s?|\b\d{3}[-.\s])\d{3}[-.\s]\d{4}\b")),
    Detector("phone", re.compile(r"\b555-01\d{2}\b")),
    # Compensation: currency-formatted amounts, USD suffix, and keyword-led bare numbers.
    Detector(
        "compensation",
        re.compile(
            r"\$\s?(?:\d{1,3}(?:,\d{3})+|\d{4,})(?:\.\d{1,2})?(?:\s?(?:/\s?(?:yr|year|annum|mo|month)|per\s+(?:year|annum)|annually|USD))?"
            r"|\$\s?\d+(?:\.\d+)?\s?[kK]\b(?:\s?/\s?(?:yr|year))?",
            _I,
        ),
    ),
    Detector("compensation", re.compile(r"\b(?:\d{1,3}(?:,\d{3})+|\d{4,})(?:\.\d{1,2})?\s?(?:USD|dollars)\b", _I)),
    Detector(
        "compensation",
        re.compile(
            rf"\b{_COMP_KEYWORDS}\b(?:\s+(?:of|is|at|was|band|=|to|set\s+to|amount))*\s*[:=]?\s*({_AMOUNT})",
            _I,
        ),
        1,
    ),
    # Street addresses with optional unit designator.
    Detector(
        "address",
        re.compile(
            rf"\b\d{{1,5}}\s+(?:[A-Z][a-z]+\s+){{1,3}}{_STREET_SUFFIX}\b\.?"
            r"(?:,?\s+(?:Suite|Ste|Apt|Unit|#)\.?\s*[A-Za-z0-9-]+)?"
        ),
    ),
    Detector(
        "medical",
        re.compile(r"\b(?:" + "|".join(re.escape(t) for t in _MEDICAL_TERMS) + r")\b", _I),
    ),
)


def sha256_text(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


# Keep the one-to-one folds in sync with frontend/src/engine/pii-core.ts.
_LOOKALIKES = {
    "А": "A", "а": "a", "В": "B", "С": "C", "с": "c", "Е": "E", "е": "e", "Н": "H", "І": "I", "і": "i",
    "Ј": "J", "ј": "j", "К": "K", "к": "k", "М": "M", "О": "O", "о": "o", "Р": "P", "р": "p", "Ѕ": "S",
    "ѕ": "s", "Т": "T", "Х": "X", "х": "x", "У": "Y", "у": "y", "Ӏ": "I", "ӏ": "l", "ԁ": "d", "һ": "h",
    "Α": "A", "α": "a", "Β": "B", "Ε": "E", "Ζ": "Z", "Η": "H", "Ι": "I", "ι": "i", "Κ": "K", "κ": "k",
    "Μ": "M", "Ν": "N", "Ο": "O", "ο": "o", "Ρ": "P", "ρ": "p", "Τ": "T", "Υ": "Y", "Χ": "X", "χ": "x",
    "Ϲ": "C", "ϲ": "c", "ν": "v", "ı": "i", "ſ": "s", "K": "K", "ℓ": "l",
}
_INVISIBLE = frozenset("\u200b\u200c\u200d\u200e\u200f\u2060\ufeff\u00ad\u034f\u061c")


def _skeleton(text: str) -> tuple[str, list[int]]:
    chars = []
    index_map = []
    for i, ch in enumerate(text):
        if ch in _INVISIBLE:
            continue
        if "\uff01" <= ch <= "\uff5e":
            ch = chr(ord(ch) - 0xFEE0)
        elif "\u2010" <= ch <= "\u2015" or ch == "\u2212":
            ch = "-"
        chars.append(_LOOKALIKES.get(ch, ch))
        index_map.append(i)
    return "".join(chars), index_map


def _find_spans(text: str) -> list[dict[str, Any]]:
    skeleton, index_map = _skeleton(text)
    candidates: list[tuple[int, int, str]] = []
    for det in DETECTORS:
        for m in det.pattern.finditer(skeleton):
            start, end = m.span(det.group)
            # Trim stray whitespace captured by optional `\s?` pieces.
            while start < end and skeleton[start].isspace():
                start += 1
            while end > start and skeleton[end - 1].isspace():
                end -= 1
            if end > start and (det.validate is None or det.validate(skeleton[start:end])):
                candidates.append((index_map[start], index_map[end - 1] + 1, det.category))
    candidates.sort(key=lambda c: (c[0], -(c[1] - c[0]), PRIORITY[c[2]]))
    chosen: list[dict[str, Any]] = []
    cursor = -1
    for start, end, category in candidates:
        if start < cursor:
            continue
        chosen.append({"start": start, "end": end, "category": category, "original": text[start:end]})
        cursor = end
    return chosen


def detect(text: str) -> list[dict[str, Any]]:
    """Return non-overlapping PII spans (no tokenization)."""
    return _find_spans(text or "")


def redact(text: str) -> dict[str, Any]:
    """Tokenize every PII span and return the full firewall report."""
    t0 = time.perf_counter()
    raw = text or ""
    spans = _find_spans(raw)
    email_vault: dict[str, str] = {}
    emp_vault: dict[str, str] = {}
    tokens: list[dict[str, Any]] = []
    segments: list[dict[str, Any]] = []
    out: list[str] = []
    cursor = 0
    for span in spans:
        if span["start"] > cursor:
            chunk = raw[cursor:span["start"]]
            segments.append({"type": "unchanged", "text": chunk})
            out.append(chunk)
        category, original = span["category"], span["original"]
        if category == "email":
            key = _skeleton(original)[0].lower()
            token = email_vault.setdefault(key, f"[EMP_EMAIL_{len(email_vault) + 1:03d}]")
        elif category == "employee_id":
            key = re.sub(r"[^0-9A-Za-z]", "", _skeleton(original)[0]).upper()
            token = emp_vault.setdefault(key, f"[EMP_ID_{len(emp_vault) + 1:03d}]")
        else:
            token = CATEGORY_TOKENS[category]
        tokens.append(
            {"token": token, "category": category, "original": original, "start": span["start"], "end": span["end"]}
        )
        segments.append({"type": "redacted", "original": original, "token": token, "category": category})
        out.append(token)
        cursor = span["end"]
    if cursor < len(raw):
        segments.append({"type": "unchanged", "text": raw[cursor:]})
        out.append(raw[cursor:])
    redacted_text = "".join(out)
    leaks = _find_spans(redacted_text)
    categories = sorted({t["category"] for t in tokens})
    return {
        "raw_text": raw,
        "redacted_text": redacted_text,
        "redaction_count": len(tokens),
        "leak_check_passed": len(leaks) == 0,
        "leaks_remaining": len(leaks),
        "categories_detected": categories,
        "tokens": tokens,
        "diff_segments": segments,
        "redacted_sha256": sha256_text(redacted_text),
        "duration_ms": round((time.perf_counter() - t0) * 1000, 3),
    }


def redact_value(value: Any) -> Any:
    """Recursively redact strings inside JSON-like structures (used for MCP arguments)."""
    if isinstance(value, str):
        return redact(value)["redacted_text"]
    if isinstance(value, dict):
        return {k: redact_value(v) for k, v in value.items()}
    if isinstance(value, list):
        return [redact_value(v) for v in value]
    return value


def safe_summary(report: dict[str, Any]) -> dict[str, Any]:
    """Persistable firewall summary: never includes raw text or original values."""
    return {
        "redacted_text": report["redacted_text"],
        "redaction_count": report["redaction_count"],
        "leak_check_passed": report["leak_check_passed"],
        "categories_detected": report["categories_detected"],
        "tokens": [{"token": t["token"], "category": t["category"]} for t in report["tokens"]],
        "redacted_sha256": report["redacted_sha256"],
    }
