#!/usr/bin/env python3
"""Generate the GuardFlow data-path diagram in the Calm Nordic Clinical palette.

    python scripts/generate_svg_diagram.py   # writes docs/architecture.svg and docs/architecture-dark.svg

* Zero <script>, zero external font URLs, zero CDNs: font stacks name the self-hosted families
  first and end in system-ui, so the SVG renders anywhere.
* The example token is the real HMAC-SHA256 pseudonym the browser engine produces for the
  synthetic SSN 123-45-6789 (workspace key derived from seed 20261207).
* Metrics come from evals/results/latest.json, the same report behind claims.json.

`scripts/render_arch_png.mjs` turns both SVGs into docs/arch-light.png and docs/arch-dark.png
with the real fonts embedded.
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import json
from html import escape
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
W, H = 1600, 900
HEAD = "'Plus Jakarta Sans Variable', 'Plus Jakarta Sans', system-ui, sans-serif"
BODY = "'Atkinson Hyperlegible Next Variable', 'Atkinson Hyperlegible Next', system-ui, sans-serif"
MONO = "'Source Code Pro Variable', 'Source Code Pro', ui-monospace, monospace"

PALETTES = {
    "light": {"bg": "#F4F7F9", "frost": "#E6EEF2", "surface": "#FFFFFF", "ink": "#1F2D33", "muted": "#4D616A",
              "glacier": "#CBD9E1", "accent": "#1F5E78", "withheld_bg": "#FFEDD5", "withheld_ink": "#7C2D12"},
    "dark": {"bg": "#0E161B", "frost": "#152028", "surface": "#1B2933", "ink": "#E3EDF2", "muted": "#97AFBC",
             "glacier": "#2B3E4A", "accent": "#6EC6E2", "withheld_bg": "#3B2112", "withheld_ink": "#FED7AA"},
}


def ssn_token(ssn: str = "123-45-6789", seed: int = 20261207) -> str:
    key = hashlib.sha256(f"guardflow-workspace-hmac:{seed}".encode()).digest()
    mac = hmac.new(key, f"SSN:{''.join(c for c in ssn if c.isdigit())}".encode(), hashlib.sha256).digest()
    return "SSN_" + base64.b32encode(mac).decode().rstrip("=")[:12]


def metrics() -> dict:
    path = ROOT / "evals" / "results" / "latest.json"
    if not path.exists():
        return {}
    r = json.loads(path.read_text(encoding="utf-8"))
    return {"passed": r["passed_cases"], "total": r["total_cases"], **r["metrics"], "wilson": r["wilson_95_ci"]["overall"]["lower"]}


def stages(token: str) -> list[tuple[str, list[str], str]]:
    return [
        ("Raw HR input", ["Typed note, workflow prompt,", "or MCP tool arguments", "Synthetic data, seed 20261207"], "SSN 123-45-6789 · $195,000"),
        ("Web Worker PII firewall", ["150 ms debounce off the main thread", "SSN structure, Luhn PAN, IBAN mod-97", "Join-safe HMAC-SHA256 tokens"], token),
        ("Egress labels + injection gate", ["Every withheld class is named", "Injection attempts: blocked_policy", "Static tickets: no AI, $0.00"], "Social Security number withheld"),
        ("Read-first RBAC MCP matrix", ["5 roles × 5 tools, tri-state cells", "SOD-01..03 conflict outlines", "Writes never run from the AI layer"], "BLOCKED_WRITE_REQUIRES_HUMAN"),
        ("EU AI Act Art. 14 human gate", ["Approve, request edit, or reject", "One item at a time, no bulk approve", "Pay, ADA, and HRIS writes stay human"], "human_gate.approve"),
        ("Strict IndexedDB receipt chain", ["SHA-256 over prev hash + JCS entry", "durability: 'strict' transactions", "Tamper test pinpoints seq #2"], "hash_n = SHA256(prev || JCS)"),
    ]


def build(theme: str) -> str:
    p = PALETTES[theme]
    m = metrics()
    out: list[str] = [
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}" role="img" aria-labelledby="t d">',
        '<title id="t">GuardFlow data path</title>',
        '<desc id="d">Raw HR input passes a Web Worker PII firewall, egress labels and an injection gate, a read-first RBAC MCP matrix, '
        'an EU AI Act Article 14 human gate, and a strict IndexedDB SHA-256 receipt chain.</desc>',
        f'<rect width="{W}" height="{H}" fill="{p["bg"]}"/>',
        f'<text x="60" y="92" font-family="{HEAD}" font-size="40" font-weight="600" letter-spacing="-0.6" fill="{p["ink"]}">GuardFlow data path</text>',
        f'<text x="60" y="132" font-family="{BODY}" font-size="21" fill="{p["muted"]}">Sensitive values leave the note before any model-shaped step. Tools stay read-first. '
        'A person owns every consequential decision.</text>',
    ]
    bw, bh, gap = 460, 236, 50
    xs = [60, 60 + bw + gap, 60 + 2 * (bw + gap)]
    ys = [190, 520]
    token = ssn_token()
    for i, (title, lines, proof) in enumerate(stages(token)):
        x, y = xs[i % 3], ys[i // 3]
        gate = i == 4
        out.append(f'<rect x="{x}" y="{y}" width="{bw}" height="{bh}" rx="6" fill="{p["surface"]}" stroke="{p["accent"] if gate else p["glacier"]}" stroke-width="{3 if gate else 1.5}"/>')
        out.append(f'<text x="{x + 28}" y="{y + 50}" font-family="{HEAD}" font-size="25" font-weight="600" letter-spacing="-0.4" fill="{p["ink"]}">{i + 1}. {escape(title)}</text>')
        for j, line in enumerate(lines):
            out.append(f'<text x="{x + 28}" y="{y + 92 + j * 30}" font-family="{BODY}" font-size="19" fill="{p["muted"]}">{escape(line)}</text>')
        chip_w = 28 + len(proof) * 10.2
        if i in (1, 2):
            out.append(f'<rect x="{x + 24}" y="{y + bh - 52}" width="{chip_w:.0f}" height="32" rx="4" fill="{p["withheld_bg"]}"/>')
            out.append(f'<text x="{x + 38}" y="{y + bh - 30}" font-family="{MONO}" font-size="16.5" font-weight="600" fill="{p["withheld_ink"]}">{escape(proof)}</text>')
        else:
            out.append(f'<rect x="{x + 24}" y="{y + bh - 52}" width="{chip_w:.0f}" height="32" rx="4" fill="{p["frost"]}"/>')
            out.append(f'<text x="{x + 38}" y="{y + bh - 30}" font-family="{MONO}" font-size="16.5" font-weight="600" fill="{p["accent"]}">{escape(proof)}</text>')
    arrow = f'stroke="{p["accent"]}" stroke-width="2.5" fill="none" stroke-linecap="round" stroke-linejoin="round"'
    for row in range(2):
        for col in range(2):
            x1 = xs[col] + bw + 8
            y = ys[row] + bh / 2
            out.append(f'<path d="M{x1} {y}h{gap - 16}m-9 -8l9 8l-9 8" {arrow}/>')
    # Return path from stage 3 down and back to stage 4.
    x3 = xs[2] + bw / 2
    x4 = xs[0] + bw / 2
    y_top, y_mid, y_bot = ys[0] + bh + 8, (ys[0] + bh + ys[1]) / 2, ys[1] - 8
    out.append(f'<path d="M{x3} {y_top}V{y_mid}H{x4}V{y_bot}m-8 -9l8 9l8 -9" {arrow}/>')
    if m:
        line = (f"{m['passed']}/{m['total']} golden cases · PII recall {m['pii_redaction_recall']:.2f} · unauthorized writes "
                f"{m['unauthorized_write_rate']:.2f} · hash-chain validity {m['hash_chain_validity']:.2f} · Wilson 95% lower {m['wilson']:.4f}")
        out.append(f'<line x1="60" y1="812" x2="{W - 60}" y2="812" stroke="{p["glacier"]}" stroke-width="1.5"/>')
        out.append(f'<text x="60" y="852" font-family="{MONO}" font-size="19" fill="{p["ink"]}">{escape(line)}</text>')
    out.append("</svg>")
    return "\n".join(out) + "\n"


def main() -> int:
    docs = ROOT / "docs"
    docs.mkdir(exist_ok=True)
    for theme, name in (("light", "architecture.svg"), ("dark", "architecture-dark.svg")):
        svg = build(theme)
        (docs / name).write_text(svg, encoding="utf-8")
        print(f"wrote docs/{name} ({len(svg):,} bytes, {W}x{H}, offline)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
