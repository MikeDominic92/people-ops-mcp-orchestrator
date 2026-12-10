import { useEffect, useState } from 'react';
import { CategoryTable, ClaimList } from '../components/Claims';
import type { Snapshot } from '../engine/store';

export const STAGES: [string, string][] = [
  ['Raw HR input', 'Typed note, workflow prompt, or MCP arguments'],
  ['Web Worker PII firewall', '150 ms debounce · checksums · HMAC-SHA256 tokens'],
  ['Egress labels and injection gate', 'Named withheld classes · blocked_policy · no-AI rules'],
  ['Read-first RBAC MCP matrix', 'Tri-state grid · SoD-01..03 · write boundary'],
  ['EU AI Act Art. 14 human gate', 'Approve · request edit · reject, one item at a time'],
  ['Strict IndexedDB receipt chain', 'SHA-256 over prev hash and JCS entry · tamper test'],
];

/** Greedy word wrap for SVG text: keeps each detail line inside its box. */
function wrap(parts: string[], max: number): string[] {
  const out: string[] = [];
  for (const part of parts) {
    let line = '';
    for (const word of part.split(' ')) {
      if (line && (line + ' ' + word).length > max) {
        out.push(line);
        line = word;
      } else line = line ? `${line} ${word}` : word;
    }
    if (line) out.push(line);
  }
  return out;
}

function Pipeline() {
  const cols = 3;
  const boxW = 280;
  const boxH = 112;
  const gapX = 36;
  const gapY = 44;
  const w = cols * boxW + (cols - 1) * gapX + 8;
  const h = 2 * boxH + gapY + 8;
  const pos = (i: number) => {
    const row = Math.floor(i / cols);
    const col = row === 0 ? i % cols : cols - 1 - (i % cols);
    return { x: 4 + col * (boxW + gapX), y: 4 + row * (boxH + gapY) };
  };
  return (
    <svg className="pipeline" viewBox={`0 0 ${w} ${h}`} role="img" aria-labelledby="pipe-title pipe-desc" data-testid="arch-diagram">
      <title id="pipe-title">GuardFlow data path</title>
      <desc id="pipe-desc">{STAGES.map(([t]) => t).join(', then ')}.</desc>
      <defs>
        <marker id="pipe-head" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M0 0L10 5L0 10z" className="pipe-head" />
        </marker>
      </defs>
      {STAGES.map(([title, detail], i) => {
        const { x, y } = pos(i);
        const gate = i === 4;
        const lines = wrap(detail.split(' · '), 34);
        const next = i < STAGES.length - 1 ? pos(i + 1) : null;
        let arrow = '';
        if (next) {
          if (next.y === y) arrow = next.x > x ? `M${x + boxW + 4} ${y + boxH / 2}H${next.x - 6}` : `M${x - 4} ${y + boxH / 2}H${next.x + boxW + 6}`;
          else arrow = `M${x + boxW / 2} ${y + boxH + 4}V${next.y - 6}`;
        }
        return (
          <g key={title}>
            <rect x={x} y={y} width={boxW} height={boxH} rx="12" className={gate ? 'pipe-box pipe-gate' : 'pipe-box'} />
            <circle cx={x + 26} cy={y + 28} r="13" className={gate ? 'pipe-badge pipe-badge-gate' : 'pipe-badge'} />
            <text x={x + 26} y={y + 32.5} textAnchor="middle" className="pipe-num">{i + 1}</text>
            <text x={x + 48} y={y + 33} className="pipe-title">{title.length > 26 ? title.replace('EU AI Act Art. 14 ', 'Art. 14 ') : title}</text>
            {lines.map((l, k) => (
              <text key={l} x={x + 20} y={y + 62 + k * 17} className="pipe-detail">{l}</text>
            ))}
            {next && <path d={arrow} className="pipe-arrow" markerEnd="url(#pipe-head)" />}
          </g>
        );
      })}
    </svg>
  );
}

function BackendStatus() {
  const mode = import.meta.env.VITE_APP_MODE ?? 'browser';
  const live = mode === 'api' || new URLSearchParams(window.location.search).get('backend') === 'live';
  const [health, setHealth] = useState<string>(live ? 'Checking /api/health' : '');
  useEffect(() => {
    if (!live) return;
    let alive = true;
    fetch('/api/health', { headers: { accept: 'application/json' } })
      .then(async (r) => {
        const body = (await r.json()) as { status?: string; db_mode?: string; receipt_chain?: { total_receipts?: number } };
        if (alive) setHealth(`FastAPI ${body.status ?? 'unknown'} · ${body.db_mode ?? 'db'} · ${body.receipt_chain?.total_receipts ?? 0} receipts on the server`);
      })
      .catch(() => alive && setHealth('Backend unreachable. The browser engine keeps working.'));
    return () => {
      alive = false;
    };
  }, [live]);
  return (
    <p data-testid="backend-status">
      {live ? health : 'Backend calls are off in this build (VITE_APP_MODE=browser). Add ?backend=live against a running FastAPI server to compare.'}
    </p>
  );
}

export function ArchitectureView({ snap }: { snap: Snapshot }) {
  return (
    <section aria-labelledby="arch-title" className="view view-arch" data-testid="view-architecture">
      <header className="view-head">
        <div>
          <p className="eyebrow">React 19 · Vite 8 · Web Worker · WebCrypto · IndexedDB</p>
          <h1 id="arch-title">Architecture</h1>
          <p className="lead">
            One path for every request. Sensitive values leave the note before anything model-shaped sees it, tools are read-first, a person owns
            every consequential decision, and each step lands in a hash chain you can check yourself.
          </p>
        </div>
      </header>
      <section className="card" aria-labelledby="path-title">
        <h2 id="path-title" className="card-title">Data path</h2>
        <Pipeline />
        <ol className="pipeline-list" data-testid="arch-list">
          {STAGES.map(([t, d], i) => (
            <li key={t}>
              <span className="pipeline-list-n num" aria-hidden="true">{i + 1}</span>
              <span>
                <strong>{t}</strong>. {d}
              </span>
            </li>
          ))}
        </ol>
      </section>

      <section className="card" aria-labelledby="where-title">
      <h2 id="where-title" className="card-title">What runs where</h2>
      <dl className="facts where">
        <div>
          <dt>This page</dt>
          <dd>React 19 and Vite 8. A module Web Worker runs the PII firewall. WebCrypto does SHA-256, HMAC, and checkpoint signing. idb 8.0.4 holds {snap.receipts.length} receipts and {snap.workflows.length} workflows in <span className="mono">guardflow-ledger-v1</span>.</dd>
        </div>
        <div>
          <dt>The repo</dt>
          <dd>FastAPI with SQLite by default and PostgreSQL 16 through Docker Compose, the same detectors in Python, 81 pytest checks, and a 50-case eval gate.</dd>
        </div>
        <div>
          <dt>Backend link</dt>
          <dd><BackendStatus /></dd>
        </div>
      </dl>
      </section>

      <section className="card" aria-labelledby="eval-title">
        <h2 id="eval-title" className="card-title">Verified evaluation</h2>
        <ClaimList />
        <CategoryTable />
      </section>
    </section>
  );
}
