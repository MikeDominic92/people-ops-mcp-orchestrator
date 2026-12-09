import type { EvalReport, Health } from './types';
import { fixed, pct } from './format';

export interface ArchNode {
  key: string;
  num: string;
  lines: [string, string];
  metric: (e: EvalReport | null, h: Health | null) => string;
  endpoint: string;
  invariant: string;
  verified: (e: EvalReport | null, h: Health | null) => string;
  targets: string[];
  domains: string[];
}

export const ARCH_NODES: ArchNode[] = [
  {
    key: 'intake', num: '01', lines: ['Role & Scenario', 'Intake'],
    metric: () => '5 Presets · 3 RBAC Roles',
    endpoint: 'GET /api/profiles · ?profile=<preset-id>',
    invariant: 'Every request carries an explicit actor role from three registered RBAC roles. Presets are declarative JSON: zero code forks, sub-second switching.',
    verified: () => '5 declarative presets · 3 roles · seed 20261207',
    targets: ['Deepgram', 'Zscaler', 'GitLab', 'Motus', 'Honeycomb', 'Rula'],
    domains: ['People Ops', 'SecOps', 'Enterprise AI', 'RevOps'],
  },
  {
    key: 'rbac', num: '02', lines: ['Read-First MCP', '& RBAC Gate'],
    metric: (e) => `${pct(e?.metrics.unauthorized_rbac_rate ?? 0)} Unauth RBAC`,
    endpoint: 'GET /api/mcp/tools · POST /api/mcp/invoke',
    invariant: 'Four read or propose-only tools; the single write tool is denied for every role. Each denial returns a deterministic 403 plus a SHA-256 receipt.',
    verified: (e) => `Unauthorized RBAC rate ${fixed(e?.metrics.unauthorized_rbac_rate ?? 0)} on 12 scope cases`,
    targets: ['Zscaler', 'Deepgram', 'GitLab'],
    domains: ['SecOps', 'People Ops', 'Enterprise AI'],
  },
  {
    key: 'pii', num: '03', lines: ['Deterministic', 'PII Firewall'],
    metric: (e) => `${pct(e?.metrics.pii_redaction_recall ?? 1, 0)} Recall · 0 Leaks`,
    endpoint: 'POST /api/pii/redact',
    invariant: 'Regex firewall tokenizes SSN, compensation, medical, address, email, phone, and employee IDs before any prompt, then re-scans output to prove zero leaks.',
    verified: (e) => `Recall ${fixed(e?.metrics.pii_redaction_recall ?? 1)} · precision ${fixed(e?.metrics.pii_redaction_precision ?? 1)} on 15 cases`,
    targets: ['Deepgram', 'Zscaler', 'Rula'],
    domains: ['People Ops', 'SecOps', 'HealthTech'],
  },
  {
    key: 'workflow', num: '04', lines: ['Governed Workflow', '+ OTel Spans'],
    metric: () => 'No-AI Router + Injection Shield',
    endpoint: 'POST /api/workflows/run',
    invariant: "Injection shield quarantines adversarial input. The No-AI router answers deterministic tasks at $0.0000. Idempotency keys replay instead of re-executing.",
    verified: (e) => `Injection block rate ${fixed(e?.metrics.prompt_injection_block_rate ?? 1)} · 5 spans per governed run`,
    targets: ['GitLab', 'Motus', 'Honeycomb', 'Rula'],
    domains: ['Enterprise AI', 'RevOps', 'Observability'],
  },
  {
    key: 'human', num: '05', lines: ['Mandatory', 'Human Gate'],
    metric: (e) => `${pct(e?.metrics.unauthorized_write_rate ?? 0)} Auto-Writes`,
    endpoint: 'POST /api/workflows/decide',
    invariant: 'AI output is a proposal only. A named human must Approve, Reject, or Request Edit; that decision is the sole path to any action or write.',
    verified: (e) => `Autonomous write rate ${fixed(e?.metrics.unauthorized_write_rate ?? 0)} · HITL accuracy ${fixed(e?.metrics.hitl_boundary_accuracy ?? 1)}`,
    targets: ['Deepgram', 'Motus', 'Honeycomb'],
    domains: ['People Ops', 'RevOps', 'Observability'],
  },
  {
    key: 'ledger', num: '06', lines: ['SHA-256 Receipt', 'Ledger'],
    metric: (e) => `${pct(e?.metrics.hash_chain_validity ?? 1, 0)} Chain Validity`,
    endpoint: 'GET /api/receipts/verify',
    invariant: 'Each receipt hashes canonical JSON plus prev_hash from a 64-zero genesis. Recomputing 1..N pinpoints the first tampered sequence.',
    verified: (e, h) => `Hash-chain validity ${fixed(e?.metrics.hash_chain_validity ?? 1)} · ${h?.receipt_chain.total_receipts ?? '—'} live receipts`,
    targets: ['Zscaler', 'GitLab', 'Honeycomb'],
    domains: ['SecOps', 'Enterprise AI', 'Observability'],
  },
];

export const TRACK_RECORD: [string, string][] = [
  ['122', 'live B2B tickets'],
  ['5x', 'monthly throughput growth'],
  ['47%', 'zero-edit rate'],
  ['3', 'reopened'],
  ['942', 'page knowledge base'],
  ['40', 'modular skills'],
  ['11', 'deterministic hooks'],
  ['231', 'immutable receipts'],
  ['1,170', 'eval lab runs (BSS 0.708)'],
];

// Shared geometry: horizontal (desktop) layout.
export const H = { w: 1240, h: 316, nodeW: 176, nodeH: 148, y: 58, gap: 30, x0: 16, rail: 268 };

/** Node metric lines for the 144px-wide horizontal node interior: long metrics wrap at their separator. */
export function metricLines(s: string): string[] {
  if (s.length <= 20) return [s];
  if (s.includes(' · ')) {
    const [a, b] = s.split(' · ', 2);
    return [a.trim(), b.trim()];
  }
  const m = /^(.*?\s\+)\s(.*)$/.exec(s);
  return m ? [m[1].trim(), m[2].trim()] : [s];
}
export const nodeX = (i: number) => H.x0 + i * (H.nodeW + H.gap);
// Vertical (mobile) layout.
export const V = { w: 360, nodeW: 328, nodeH: 66, gap: 24, x0: 16, y0: 12 };
export const nodeY = (i: number) => V.y0 + i * (V.nodeH + V.gap);
export const vHeight = V.y0 * 2 + 6 * V.nodeH + 5 * V.gap;
