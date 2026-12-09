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

function Pipeline() {
  const w = 640;
  const boxH = 64;
  const gap = 22;
  const h = STAGES.length * (boxH + gap) - gap + 8;
  return (
    <svg className="pipeline" viewBox={`0 0 ${w} ${h}`} role="img" aria-labelledby="pipe-title pipe-desc" data-testid="arch-diagram">
      <title id="pipe-title">GuardFlow data path</title>
      <desc id="pipe-desc">{STAGES.map(([t]) => t).join(', then ')}.</desc>
      {STAGES.map(([title, detail], i) => {
        const y = 4 + i * (boxH + gap);
        const gate = i === 4;
        return (
          <g key={title}>
            <rect x="4" y={y} width={w - 8} height={boxH} rx="6" className={gate ? 'pipe-box pipe-gate' : 'pipe-box'} />
            <text x="24" y={y + 27} className="pipe-title">{`${i + 1}. ${title}`}</text>
            <text x="24" y={y + 48} className="pipe-detail">{detail}</text>
            {i < STAGES.length - 1 && <path d={`M${w / 2} ${y + boxH + 3}v${gap - 8}m-5 -6l5 6l5 -6`} className="pipe-arrow" />}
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
    <section aria-labelledby="arch-title" className="view" data-testid="view-architecture">
      <h1 id="arch-title">Architecture</h1>
      <p className="lead">
        One path for every request. Sensitive values leave the note before anything model-shaped sees it, tools are read-first, a person owns
        every consequential decision, and each step lands in a hash chain you can check yourself.
      </p>
      <Pipeline />
      <ol className="pipeline-list" data-testid="arch-list">
        {STAGES.map(([t, d]) => (
          <li key={t}>
            <strong>{t}</strong>. {d}
          </li>
        ))}
      </ol>

      <h2>What runs where</h2>
      <dl className="facts">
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

      <h2>Verified evaluation</h2>
      <ClaimList />
      <CategoryTable />
    </section>
  );
}
