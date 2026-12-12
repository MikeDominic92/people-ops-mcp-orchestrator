#!/usr/bin/env python3
"""Single-source metric sync.

Reads the verified eval report (`evals/results/latest.json`) and writes:

  * golden/results.json             byte-for-byte copy of the verified report
  * claims.json                      flat claim sheet used by README, UI, and resume copy
  * frontend/src/data/claims.json    mirror bundled into the browser build
  * frontend/src/data/profiles.json  mirror of profiles/*.json for the browser presets

`backend/tests/test_guardflow.py::test_claims_parity_across_every_surface` fails if any
surface drifts from the report, including the README block between the metrics markers.
"""
from __future__ import annotations

import json
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
LATEST = ROOT / "evals" / "results" / "latest.json"
METRIC_KEYS = (
    "pii_redaction_recall", "pii_redaction_precision", "unauthorized_rbac_rate", "unauthorized_write_rate",
    "hash_chain_validity", "prompt_injection_block_rate", "hitl_boundary_accuracy",
)
PROFILE_ORDER = (
    "deepgram-people-ai-ops", "zscaler-security-workflow-ai", "gitlab-enterprise-ai-ops",
    "motus-revops-automation", "honeycomb-ai-ops-handoffs",
)


def build_claims(report: dict) -> dict:
    claims = {
        "project": "GuardFlow",
        "source": "evals/results/latest.json",
        "scoring_method": report["scoring_method"],
        "seed": report["seed"],
        "total_cases": report["total_cases"],
        "passed_cases": report["passed_cases"],
    }
    claims.update({k: report["metrics"][k] for k in METRIC_KEYS})
    claims["wilson_95_lower"] = report["wilson_95_ci"]["overall"]["lower"]
    claims["categories"] = {k: {"passed": v["passed"], "total": v["total"]} for k, v in report["categories"].items()}
    return claims


def main() -> int:
    if not LATEST.exists():
        print("missing evals/results/latest.json; run evals/run_eval.py first", file=sys.stderr)
        return 1
    report = json.loads(LATEST.read_text(encoding="utf-8"))
    (ROOT / "golden").mkdir(exist_ok=True)
    shutil.copyfile(LATEST, ROOT / "golden" / "results.json")
    payload = json.dumps(build_claims(report), indent=2) + "\n"
    (ROOT / "claims.json").write_text(payload, encoding="utf-8")
    data_dir = ROOT / "frontend" / "src" / "data"
    data_dir.mkdir(parents=True, exist_ok=True)
    (data_dir / "claims.json").write_text(payload, encoding="utf-8")
    profiles = [json.loads((ROOT / "profiles" / f"{pid}.json").read_text(encoding="utf-8")) for pid in PROFILE_ORDER]
    (data_dir / "profiles.json").write_text(json.dumps(profiles, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"claims synced: {report['passed_cases']}/{report['total_cases']} -> claims.json, golden/results.json, frontend/src/data/")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
