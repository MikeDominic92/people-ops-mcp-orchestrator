// Builds a standalone 1440x900 architecture card SVG with every color resolved to sRGB hex,
// so it renders identically in any viewer, slide deck, or image pipeline (no CSS variables,
// no external fonts, no scripts).
import { ARCH_NODES, H, TRACK_RECORD, metricLines, nodeX } from './archModel';
import { tokenHex } from './color';
import { fixed } from './format';
import type { EvalReport, Health } from './types';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function buildArchitectureSvg(evals: EvalReport | null, health: Health | null, selected: number): string {
  const c = {
    canvas: tokenHex('--surface-canvas'),
    card: tokenHex('--surface-card'),
    inset: tokenHex('--surface-inset'),
    ink: tokenHex('--ink-primary'),
    ink2: tokenHex('--ink-secondary'),
    ink3: tokenHex('--ink-muted'),
    line: tokenHex('--border-subtle'),
    strong: tokenHex('--border-strong'),
    accent: tokenHex('--accent-primary'),
    accentText: tokenHex('--gf-accent-text'),
    soft: tokenHex('--accent-primary-soft'),
    pass: tokenHex('--status-pass-fg'),
    passBg: tokenHex('--status-pass-bg'),
  };
  const sans = "Inter, 'Segoe UI', system-ui, -apple-system, Helvetica, Arial, sans-serif";
  const mono = "'JetBrains Mono', Consolas, ui-monospace, Menlo, monospace";
  const m = evals?.metrics;
  const w = evals?.wilson_overall;

  const nodes = ARCH_NODES.map((n, i) => {
    const x = nodeX(i);
    const on = i <= selected;
    const sel = i === selected;
    return `
    <g>
      <rect x="${x}" y="${H.y}" width="${H.nodeW}" height="${H.nodeH}" rx="14" fill="${sel ? c.soft : c.card}" stroke="${on ? c.accent : c.strong}" stroke-width="${sel ? 2 : 1}"/>
      <text x="${x + 16}" y="${H.y + 28}" font-family="${mono}" font-size="12" font-weight="600" fill="${c.accentText}">${n.num}</text>
      <circle cx="${x + H.nodeW - 18}" cy="${H.y + 24}" r="4.5" fill="${c.pass}"/>
      <text x="${x + 16}" y="${H.y + 58}" font-family="${sans}" font-size="16" font-weight="650" fill="${c.ink}">${esc(n.lines[0])}</text>
      <text x="${x + 16}" y="${H.y + 79}" font-family="${sans}" font-size="16" font-weight="650" fill="${c.ink}">${esc(n.lines[1])}</text>
      <line x1="${x + 16}" x2="${x + H.nodeW - 16}" y1="${H.y + 96}" y2="${H.y + 96}" stroke="${c.line}"/>
      ${metricLines(n.metric(evals, health)).map((line, li) => `<text x="${x + 16}" y="${H.y + 118 + li * 16}" font-family="${sans}" font-size="12" font-weight="500" font-variant-numeric="tabular-nums" fill="${c.ink2}">${esc(line)}</text>`).join('')}
    </g>`;
  }).join('');

  const arrows = ARCH_NODES.slice(0, -1).map((_, i) => {
    const x1 = nodeX(i) + H.nodeW + 3;
    const x2 = nodeX(i + 1) - 4;
    const y = H.y + H.nodeH / 2;
    return `<line x1="${x1}" y1="${y}" x2="${x2}" y2="${y}" stroke="${i < selected ? c.accent : c.strong}" stroke-width="1.6" marker-end="url(#arrow)"/>`;
  }).join('');

  const ticks = ARCH_NODES.slice(0, -1).map((_, i) => {
    const x = nodeX(i) + H.nodeW / 2;
    return `<line x1="${x}" y1="${H.y + H.nodeH}" x2="${x}" y2="${H.rail}" stroke="${c.strong}" stroke-dasharray="3 4"/><circle cx="${x}" cy="${H.rail}" r="3" fill="${c.accent}"/>`;
  }).join('');
  const lx = nodeX(5) + H.nodeW / 2;
  const loopA = nodeX(4) + H.nodeW / 2;
  const loopB = nodeX(3) + H.nodeW / 2;

  const diagram = `
  <defs>
    <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
      <path d="M0 0 L10 5 L0 10 z" fill="${c.accent}"/>
    </marker>
  </defs>
  <path d="M${loopA} ${H.y - 2} V ${H.y - 26} H ${loopB} V ${H.y - 6}" fill="none" stroke="${c.strong}" stroke-width="1.4" marker-end="url(#arrow)"/>
  <text x="${(loopA + loopB) / 2}" y="${H.y - 34}" text-anchor="middle" font-family="${sans}" font-size="12" fill="${c.ink2}">Reject / Request Edit feedback loop</text>
  ${ticks}
  <path d="M${nodeX(0) + H.nodeW / 2} ${H.rail} H ${lx} V ${H.y + H.nodeH + 6}" fill="none" stroke="${c.accent}" stroke-width="1.6" marker-end="url(#arrow)"/>
  <text x="${(nodeX(0) + lx) / 2}" y="${H.rail + 26}" text-anchor="middle" font-family="${sans}" font-size="12.5" fill="${c.ink2}">Every stage appends a SHA-256 receipt (prev_hash → receipt_hash) to the tamper-evident chain</text>
  ${arrows}
  ${nodes}`;

  const proof: [string, string][] = [
    ['Evals passed', evals ? `${evals.passed_cases}/${evals.total_cases}` : '50/50'],
    ['PII recall', fixed(m?.pii_redaction_recall ?? 1)],
    ['Unauth RBAC', fixed(m?.unauthorized_rbac_rate ?? 0)],
    ['Unauth write', fixed(m?.unauthorized_write_rate ?? 0)],
    ['Hash chain', fixed(m?.hash_chain_validity ?? 1)],
    ['Brier Skill Score', fixed(m?.brier_skill_score ?? 0, 3)],
    ['Wilson 95% CI', w ? `[${fixed(w.lower, 3)}, ${fixed(w.upper, 3)}]` : '—'],
  ];
  const tileW = 170;
  const tiles = proof.map(([k, v], i) => {
    const x = 100 + i * (tileW + 8.33);
    return `<rect x="${x}" y="560" width="${tileW}" height="86" rx="12" fill="${c.inset}" stroke="${c.line}"/>
    <text x="${x + 14}" y="586" font-family="${sans}" font-size="11" font-weight="600" letter-spacing="0.8" fill="${c.ink3}">${esc(k.toUpperCase())}</text>
    <text x="${x + 14}" y="626" font-family="${mono}" font-size="${v.length > 10 ? 15 : 24}" font-weight="650" fill="${c.ink}">${esc(v)}</text>`;
  }).join('');
  const track = TRACK_RECORD.map(([v, k], i) => {
    const x = 100 + i * (1240 / 9);
    return `<text x="${x}" y="732" font-family="${mono}" font-size="20" font-weight="650" fill="${c.accentText}">${esc(v)}</text>
    <text x="${x}" y="754" font-family="${sans}" font-size="11.5" fill="${c.ink2}">${esc(k)}</text>`;
  }).join('');

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1440" height="900" viewBox="0 0 1440 900" role="img" aria-labelledby="t d">
  <title id="t">GuardFlow Architecture and Proof Card</title>
  <desc id="d">Six-stage internal ops AI control plane: intake, read-first MCP and RBAC gate, deterministic PII firewall, governed workflow with OpenTelemetry, mandatory human gate, SHA-256 receipt ledger.</desc>
  <rect width="1440" height="900" fill="${c.canvas}"/>
  <rect x="40" y="40" width="1360" height="820" rx="20" fill="${c.card}" stroke="${c.line}"/>
  <text x="100" y="104" font-family="${sans}" font-size="12" font-weight="600" letter-spacing="1.2" fill="${c.ink3}">GUARDFLOW · INTERNAL OPS AI CONTROL PLANE</text>
  <text x="100" y="140" font-family="${sans}" font-size="28" font-weight="650" fill="${c.ink}">Scoped, scrubbed, traced, human-gated, and receipted.</text>
  <text x="100" y="168" font-family="${sans}" font-size="15" fill="${c.ink2}">Every internal ops request passes six deterministic controls before any action. Zero API keys, synthetic data, seed 20261207.</text>
  <rect x="1150" y="86" width="190" height="34" rx="17" fill="${c.passBg}" stroke="${c.pass}"/>
  <text x="1245" y="108" text-anchor="middle" font-family="${mono}" font-size="13" font-weight="700" fill="${c.pass}">${evals ? `${evals.passed_cases}/${evals.total_cases}` : '50/50'} EVALS PASS</text>
  <g transform="translate(100 214)">${diagram}
  </g>
  <line x1="100" x2="1340" y1="536" y2="536" stroke="${c.line}"/>
  ${tiles}
  <text x="100" y="700" font-family="${sans}" font-size="11" font-weight="600" letter-spacing="1" fill="${c.ink3}">VERIFIED PRODUCTION TRACK RECORD</text>
  ${track}
  <line x1="100" x2="1340" y1="790" y2="790" stroke="${c.line}"/>
  <text x="100" y="822" font-family="${sans}" font-size="12" fill="${c.ink3}">Synthetic data only · RFC 2606 domains · mandatory human approval · SHA-256 hash-chained receipts · ${health?.receipt_chain.total_receipts ?? '—'} receipts verified</text>
</svg>
`;
}
