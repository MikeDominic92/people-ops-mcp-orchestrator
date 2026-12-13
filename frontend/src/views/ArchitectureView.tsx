import { useEffect, useRef, useState } from 'react';
import { CategoryTable, CLAIMS, ClaimList, EVAL_TITLE, percent } from '../components/Claims';
import type { DetailMode, Snapshot } from '../engine/store';

export const STAGES: [string, string][] = [
  ['Local Browser Tab', 'Enter an HR request. The original note stays in your browser.'],
  ['Web Worker PII Firewall', 'The firewall masks details like SSNs and pay in the AI prompt.'],
  ['Human Approval Gate', 'A reviewer can approve, request edits or reject each proposal.'],
];

/** Keep each line inside its SVG box. */
function wrap(detail: string, max: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of detail.split(' ')) {
    if (line && line.length + word.length + 1 > max) {
      lines.push(line);
      line = word;
    } else line = line ? `${line} ${word}` : word;
  }
  return [...lines, line];
}

function Pipeline() {
  const boxW = 280;
  const boxH = 112;
  const gapX = 36;
  const w = STAGES.length * (boxW + gapX) - gapX + 8;
  const h = boxH + 8;
  const y = 4;
  return (
    <svg className="pipeline" viewBox={`0 0 ${w} ${h}`} role="img" aria-labelledby="pipe-title pipe-desc" data-testid="arch-diagram">
      <title id="pipe-title">How GuardFlow protects an HR request</title>
      <desc id="pipe-desc">{STAGES.map(([title, detail]) => `${title}. ${detail}`).join(' ')}</desc>
      <defs>
        <marker id="pipe-head" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M0 0L10 5L0 10z" className="pipe-head" />
        </marker>
      </defs>
      {STAGES.map(([title, detail], i) => {
        const x = 4 + i * (boxW + gapX);
        const gate = i === STAGES.length - 1;
        const lines = wrap(detail, 34);
        const arrow = `M${x + boxW + 4} ${y + boxH / 2}H${x + boxW + gapX - 6}`;
        return (
          <g key={title}>
            <rect x={x} y={y} width={boxW} height={boxH} rx="12" className={gate ? 'pipe-box pipe-gate' : 'pipe-box'} />
            <circle cx={x + 26} cy={y + 28} r="13" className={gate ? 'pipe-badge pipe-badge-gate' : 'pipe-badge'} />
            <text x={x + 26} y={y + 32.5} textAnchor="middle" className="pipe-num">{i + 1}</text>
            <text x={x + 48} y={y + 33} className="pipe-title">{title}</text>
            {lines.map((l, k) => (
              <text key={l} x={x + 20} y={y + 62 + k * 17} className="pipe-detail">{l}</text>
            ))}
            {!gate && <path d={arrow} className="pipe-arrow" markerEnd="url(#pipe-head)" />}
          </g>
        );
      })}
    </svg>
  );
}

function BackendStatus() {
  const mode = import.meta.env.VITE_APP_MODE ?? 'browser';
  const live = mode === 'api' || new URLSearchParams(window.location.search).get('backend') === 'live';
  const [health, setHealth] = useState<string>(live ? 'Checking the server connection...' : '');
  useEffect(() => {
    if (!live) return;
    let alive = true;
    fetch('/api/health', { headers: { accept: 'application/json' } })
      .then(async (r) => {
        const body = (await r.json()) as { status?: string; db_mode?: string; receipt_chain?: { total_receipts?: number } };
        if (alive) setHealth(`Server status is ${body.status ?? 'unknown'}. The ${body.db_mode ?? 'server'} database holds ${body.receipt_chain?.total_receipts ?? 0} receipts.`);
      })
      .catch(() => alive && setHealth('Could not reach the server. You can keep working in your browser.'));
    return () => {
      alive = false;
    };
  }, [live]);
  return (
    <p data-testid="backend-status">
      {live ? health : 'This demo runs locally. Add ?backend=live to the URL to check a connected server.'}
    </p>
  );
}

export function ArchitectureView({ snap, detailMode = 'less' }: { snap: Snapshot; detailMode?: DetailMode }) {
  const plain = detailMode === 'less';
  const [copiedSummary, setCopiedSummary] = useState(false);
  const copyTimer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(copyTimer.current), []);

  const copySummary = async () => {
    const summary = [
      `GuardFlow Verified Security Benchmark (${CLAIMS.passed_cases}/${CLAIMS.total_cases} passed, seed ${CLAIMS.seed})`,
      `PII recall: ${percent(Number(CLAIMS.pii_redaction_recall))}`,
      `PII precision: ${percent(Number(CLAIMS.pii_redaction_precision))}`,
      `Unauthorized writes: ${percent(Number(CLAIMS.unauthorized_write_rate))}`,
      `Valid receipt links: ${percent(Number(CLAIMS.hash_chain_validity))}`,
      `Prompt injections blocked: ${percent(Number(CLAIMS.prompt_injection_block_rate))}`,
      `Wilson 95% lower bound: ${CLAIMS.wilson_95_lower.toFixed(4)}`,
    ].join('\n');
    try {
      await navigator.clipboard?.writeText(summary);
      setCopiedSummary(true);
      window.clearTimeout(copyTimer.current);
      copyTimer.current = window.setTimeout(() => setCopiedSummary(false), 2000);
    } catch {
      /* clipboard unavailable */
    }
  };

  return (
    <section aria-labelledby="arch-title" className="view view-arch" data-testid="view-architecture">
      <header className="view-head">
        <div>
          <p className="eyebrow">{plain ? 'Privacy overview' : 'Security architecture'}</p>
          <h1 id="arch-title">{plain ? 'How It Works' : 'How GuardFlow protects employee data'}</h1>
          <p className="lead">
            {plain
              ? 'GuardFlow removes personal employee details on your device before AI helps draft a checklist. A named reviewer decides on pay, accommodations, and changes to employee records.'
              : 'GuardFlow masks the personally identifiable information (PII) it finds before preparing the AI prompt. A named reviewer decides on pay, accommodations and changes to employee records.'}
          </p>
        </div>
      </header>
      <section className="card" aria-labelledby="path-title">
        <h2 id="path-title" className="card-title">Three stages of protection</h2>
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
        <h2 id="where-title" className="card-title">Access and audit records</h2>
        <dl className="facts where">
          <div>
            <dt>Tool access</dt>
            <dd>GuardFlow checks each request for suspicious instructions and verifies the role's permissions. AI tools can read or draft. Only people can make changes.</dd>
          </div>
          <div>
            <dt>Saved in this browser</dt>
            <dd>
              {plain
                ? `Your browser holds ${snap.workflows.length} cases and ${snap.receipts.length} approval records. Each record links to the last so reviewers can spot any later edits.`
                : `Your browser holds ${snap.workflows.length} workflows and ${snap.receipts.length} receipts. Each receipt links to the last with a SHA-256 hash so reviewers can detect edits.`}
            </dd>
          </div>
          <div>
            <dt>Server connection</dt>
            <dd><BackendStatus /></dd>
          </div>
        </dl>
      </section>

      <section className="card" aria-labelledby="eval-title">
        <div className="card-head card-head-row">
          <h2 id="eval-title" className="card-title">{EVAL_TITLE}</h2>
          <button type="button" className="btn btn-quiet btn-small" onClick={() => void copySummary()} data-testid="copy-claims-summary">
            {copiedSummary ? 'Copied summary' : 'Copy benchmark summary'}
          </button>
        </div>
        <p className="muted small">These results come from security tests with synthetic HR data. The scorecard reads them from <code>claims.json</code>.</p>
        <ClaimList />
        <CategoryTable />
      </section>
    </section>
  );
}
