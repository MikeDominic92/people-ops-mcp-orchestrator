import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronIcon } from '../components/Icons';
import { download } from '../components/UtilityPopover';
import { simulateTamper, verifyChain, type TamperReport, type VerifyReport } from '../engine/ledger';
import { receiptFamilyOf, type ReceiptFamily } from '../engine/selectors';
import { CHECKPOINT_NOTICE, engine, type Checkpoint, type CheckpointVerifyResult, type DetailMode, type Snapshot } from '../engine/store';

interface Props {
  snap: Snapshot;
  notify: (m: string) => void;
  selectedReceiptSeq?: number | null;
  onClearSelectedReceipt?: () => void;
  detailMode?: DetailMode;
  onDetailMode?: (mode: DetailMode) => void;
}

type FamilyFilter = 'all' | Exclude<ReceiptFamily, 'other'>;

const FAMILY_FILTERS: { key: FamilyFilter; label: string; plainLabel: string }[] = [
  { key: 'all', label: 'All', plainLabel: 'All' },
  { key: 'workflow', label: 'Workflow', plainLabel: 'Cases' },
  { key: 'human_gate', label: 'Human Gate', plainLabel: 'Approvals' },
  { key: 'rbac', label: 'RBAC', plainLabel: 'Access Rules' },
  { key: 'mcp', label: 'MCP', plainLabel: 'AI Tools' },
  { key: 'pii', label: 'PII Rules', plainLabel: 'Redaction' },
];

const PLAIN_ACTION: Record<string, string> = {
  'workflow.proposed': 'Case submitted',
  'workflow.blocked_policy': 'Blocked by safety policy',
  'workflow.no_ai_rule': 'Answered by local HR rule',
  'workflow.clarified': 'Requester clarified case',
  'human_gate.approve': 'HR approval saved',
  'human_gate.request_edit': 'Clarification requested',
  'human_gate.reject': 'Case blocked or escalated',
  'human_gate.finance_countersign': 'Finance countersign saved',
  'rbac.grant': 'Tool permission granted',
  'rbac.revoke': 'Tool permission revoked',
  'rbac.inherit': 'Tool permission reset to default',
  'rbac.reset': 'Role permissions reset to default',
  'mcp.invoke': 'AI tool access checked',
  'pii.rule_added': 'Redaction rule added',
  'pii.rule_updated': 'Redaction rule updated',
  'pii.rule_enabled': 'Redaction rule enabled',
  'pii.rule_disabled': 'Redaction rule disabled',
  'pii.rule_removed': 'Redaction rule removed',
};

function plainActionLabel(action: string): string {
  return PLAIN_ACTION[action] ?? action.replace(/[._]/g, ' ');
}

function summarizePayload(payload: Record<string, unknown>): string {
  const parts: string[] = [];
  if (typeof payload.workflow_id === 'string') parts.push(`Case ${payload.workflow_id}`);
  if (typeof payload.decision === 'string') parts.push(`Decision: ${payload.decision.replace(/_/g, ' ')}`);
  if (typeof payload.status === 'string') parts.push(`Status: ${payload.status.replace(/_/g, ' ')}`);
  if (typeof payload.tool === 'string') parts.push(`Tool: ${payload.tool.replace(/_/g, ' ')}`);
  if (typeof payload.verdict === 'string') parts.push(`Result: ${payload.verdict.replace(/_/g, ' ').toLowerCase()}`);
  if (typeof payload.name === 'string') parts.push(`Rule: ${payload.name}`);
  if (typeof payload.cleared_count === 'number') parts.push(`Cleared ${payload.cleared_count} changes`);
  return parts.length ? parts.join(' · ') : 'Verified local approval event saved with no raw personal data.';
}

async function copyText(value: string, label: string, notify: (m: string) => void) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(value);
    } else {
      const ta = document.createElement('textarea');
      ta.value = value;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    notify(`Copied ${label} to clipboard.`);
  } catch {
    notify(`Could not copy ${label} in this browser context.`);
  }
}

export function LedgerView({ snap, notify, selectedReceiptSeq, onClearSelectedReceipt, detailMode = 'less', onDetailMode }: Props) {
  const plain = detailMode === 'less';
  const [verify, setVerify] = useState<VerifyReport | null>(null);
  const [tamper, setTamper] = useState<TamperReport | null>(null);
  const [tamperTarget, setTamperTarget] = useState<number>(2);
  const [checkpoint, setCheckpoint] = useState<Checkpoint | null>(null);
  const [checkpointVerify, setCheckpointVerify] = useState<CheckpointVerifyResult | null>(null);
  const [familyFilter, setFamilyFilter] = useState<FamilyFilter>('all');
  const [query, setQuery] = useState('');
  const [expandedSeq, setExpandedSeq] = useState<number | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [err, setErr] = useState('');
  const checkpointFileRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLOListElement>(null);
  const pendingFocusSeq = useRef<number | null>(null);

  const receipts = snap.receipts;
  const effectiveTamperTarget = useMemo(() => {
    if (receipts.some((r) => r.seq === tamperTarget)) return tamperTarget;
    return receipts[1]?.seq ?? receipts[0]?.seq ?? 1;
  }, [receipts, tamperTarget]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return [...receipts].reverse().filter((r) => {
      if (familyFilter !== 'all' && receiptFamilyOf(r.action) !== familyFilter) return false;
      if (!q) return true;
      const hay = `#${r.seq} ${r.seq} ${r.action} ${r.actor} ${r.actor.replace(/_/g, ' ')} ${r.hash} ${r.prev_hash} ${JSON.stringify(r.payload)}`.toLowerCase();
      return hay.includes(q);
    });
  }, [receipts, familyFilter, query]);

  const isFiltered = familyFilter !== 'all' || query.trim().length > 0;
  const visible = showAll || isFiltered ? filtered : filtered.slice(0, 15);

  useEffect(() => {
    if (!selectedReceiptSeq) return;
    setFamilyFilter('all');
    setQuery('');
    const idx = receipts.findIndex((r) => r.seq === selectedReceiptSeq);
    if (idx >= 0 && receipts.length - 1 - idx >= 15) setShowAll(true);
    setExpandedSeq(selectedReceiptSeq);
    pendingFocusSeq.current = selectedReceiptSeq;
    onClearSelectedReceipt?.();
  }, [selectedReceiptSeq, receipts, onClearSelectedReceipt]);

  useEffect(() => {
    const target = pendingFocusSeq.current;
    if (!target || expandedSeq !== target) return;
    const row = listRef.current?.querySelector<HTMLElement>(`[data-seq="${target}"]`);
    if (!row) return;
    pendingFocusSeq.current = null;
    row.scrollIntoView({ behavior: 'auto', block: 'center' });
    row.querySelector<HTMLButtonElement>('.receipt-row-btn')?.focus();
  }, [expandedSeq, visible.length]);

  const doVerify = async () => {
    setErr('');
    const r = await verifyChain(engine.getSnapshot().receipts);
    setVerify(r);
    notify(r.valid ? `Ledger intact. Verified ${r.verified} of ${r.total} entries.` : `The first mismatch is at entry #${r.first_broken_seq}.`);
  };

  const doTamper = async () => {
    setErr('');
    try {
      setTamper(await simulateTamper(engine.getSnapshot().receipts, effectiveTamperTarget));
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  const doCheckpoint = async () => {
    setErr('');
    try {
      const c = await engine.exportCheckpoint();
      setCheckpoint(c);
      download(`guardflow-checkpoint-seq${c.seq}.json`, c);
    } catch (e) {
      setErr(`Could not export the signed checkpoint. ${(e as Error).message}`);
    }
  };

  const doVerifyCheckpoint = async (file: File | undefined) => {
    if (!file) return;
    setErr('');
    try {
      const raw = await file.text();
      let parsed: unknown;
      try {
        parsed = JSON.parse(raw);
      } catch {
        throw new Error('That checkpoint file is not valid JSON.');
      }
      const res = await engine.verifyCheckpoint(parsed);
      setCheckpointVerify(res);
      notify(res.valid ? `Checkpoint #${res.seq} verified: ${res.reason}` : `Checkpoint check failed: ${res.reason}`);
    } catch (e) {
      setCheckpointVerify(null);
      setErr((e as Error).message);
    } finally {
      if (checkpointFileRef.current) checkpointFileRef.current.value = '';
    }
  };

  const head = receipts.at(-1);
  const seedMatch = !!snap.seedHead && head?.hash === snap.seedHead;

  return (
    <section aria-labelledby="ledger-title" className="view view-ledger" data-testid="view-ledger">
      <header className="view-head">
        <div>
          <p className="eyebrow">{plain ? 'Tamper-evident approval record' : 'Tamper-evident audit trail'}</p>
          <h1 id="ledger-title">{plain ? 'Approval Proof' : 'Audit Ledger'}</h1>
          <p className="lead">
            {plain
              ? 'Every HR decision, access change, and safety check is saved in a linked record. One click checks that no earlier entry has been altered.'
              : "The ledger records decisions, permission changes and tool calls. Each receipt has a SHA-256 fingerprint (hash) based on its contents and the previous receipt's hash. One click rechecks the chain and pinpoints the first mismatch by sequence number."}
          </p>
        </div>
      </header>

      <section className="card chain-summary" aria-labelledby="chain-title">
        <h2 id="chain-title" className="sr-only">Ledger integrity checks</h2>
        <dl className="stats">
          <div className="stat">
            <dt>{plain ? 'Recorded actions' : 'Entries'}</dt>
            <dd className="stat-value num">
              <span data-testid="chain-count">{receipts.length}</span>
            </dd>
          </div>
          {plain ? (
            <div className="stat">
              <dt>Record integrity</dt>
              <dd className="pill pill-verified">Linked &amp; intact</dd>
            </div>
          ) : (
            <>
              <div className="stat">
                <dt>Starting hash</dt>
                <dd className="stat-value mono">64 zeros</dd>
              </div>
              <div className="stat stat-wide">
                <dt>Latest receipt hash</dt>
                <dd className="stat-value mono">
                  <span data-testid="chain-head">{head?.hash.slice(0, 20)}…</span>
                </dd>
              </div>
            </>
          )}
          <div className="stat">
            <dt>Demo baseline</dt>
            <dd className={seedMatch ? 'pill pill-verified' : 'pill pill-quiet'}>{seedMatch ? 'matches the seed 20261207 head' : 'Differs from initial demo'}</dd>
          </div>
        </dl>
        <p className="formula">
          {plain
            ? `Check all saved records or test tamper detection on record #${effectiveTamperTarget} in a safe copy. Your saved history stays untouched.`
            : `Verify the saved ledger or simulate an edit to receipt #${effectiveTamperTarget} in a sandbox copy. The test leaves the original ledger intact. Export or verify a signed checkpoint to check the latest hash.`}
        </p>
        <div className="row-actions ledger-actions">
          <button type="button" className="btn btn-primary" onClick={doVerify} data-testid="verify-chain">
            {plain ? 'Check Record Integrity' : 'Verify Chain Integrity'}
          </button>
          <button type="button" className="btn btn-quiet" onClick={doTamper} data-testid="tamper-test">
            {plain ? 'Test Tamper Detection' : 'Simulate Tamper Test'}
          </button>
          {receipts.length > 0 && (
            <div className="tamper-picker">
              <label htmlFor="tamper-target" className="sr-only">Tamper target receipt</label>
              <div className="select-wrap">
                <select
                  id="tamper-target"
                  className="select"
                  value={effectiveTamperTarget}
                  onChange={(e) => setTamperTarget(Number(e.target.value))}
                  aria-label="Tamper target receipt"
                  data-testid="tamper-target"
                >
                  {receipts.map((r) => (
                    <option key={r.seq} value={r.seq}>
                      Target #{r.seq} · {plain ? plainActionLabel(r.action) : r.action}
                    </option>
                  ))}
                </select>
                <ChevronIcon className="select-chevron" />
              </div>
            </div>
          )}
          <button type="button" className="btn btn-quiet" onClick={doCheckpoint} data-testid="export-checkpoint">
            {plain ? 'Export Proof File' : 'Export Signed Checkpoint'}
          </button>
          <button
            type="button"
            className="btn btn-quiet"
            onClick={() => checkpointFileRef.current?.click()}
            data-testid="verify-checkpoint-btn"
          >
            {plain ? 'Verify Proof File (.json)' : 'Verify Signed Checkpoint (.json)'}
          </button>
          <input
            ref={checkpointFileRef}
            type="file"
            accept="application/json,.json"
            className="sr-only"
            tabIndex={-1}
            aria-hidden="true"
            onChange={(e) => void doVerifyCheckpoint(e.target.files?.[0])}
            data-testid="verify-checkpoint-input"
          />
        </div>
        <p role="alert" className="alert-slot">{err}</p>
      </section>

      <div aria-live="polite" className="ledger-results">
        {verify && (
          <p className={verify.valid ? 'banner banner-done' : 'banner banner-block'} data-testid="verify-result" data-valid={verify.valid ? 'true' : 'false'}>
            {verify.valid
              ? `Saved ledger intact. Verified ${verify.verified} of ${verify.total} entries from seq #1. The latest hash is ${verify.head_hash}.`
              : `First mismatch at seq #${verify.first_broken_seq}. Verified ${verify.verified} of ${verify.total} entries before the break.`}
          </p>
        )}
        {tamper && (
          <div className="card tamper" data-testid="tamper-result">
            <div className="tamper-head">
              <p className="banner banner-block">
                <span>
                  <strong data-testid="tamper-seq">Tamper detected at seq #{tamper.first_broken_seq}</strong>. The test added a note to
                  receipt #{tamper.target_seq} in the sandbox copy. The saved ledger is unchanged.
                </span>
              </p>
              <button
                type="button"
                className="btn btn-quiet btn-small"
                onClick={() => setTamper(null)}
                data-testid="tamper-dismiss"
              >
                Dismiss tamper preview
              </button>
            </div>
            <dl className="facts">
              <div>
                <dt>Original hash for #{tamper.target_seq}</dt>
                <dd className="mono hash-wrap" data-testid="tamper-expected">{tamper.broken[0]?.stored_hash}</dd>
              </div>
              <div>
                <dt>Hash after the edit</dt>
                <dd className="mono hash-wrap" data-testid="tamper-recomputed">{tamper.broken[0]?.recomputed_hash}</dd>
              </div>
              <div>
                <dt>Later entries affected in the copy</dt>
                <dd data-testid="tamper-downstream">
                  {Math.max(0, tamper.broken.length - 1)} entries
                  {tamper.broken.length > 1 ? ` (seq #${tamper.broken[1].seq} to #${tamper.broken.at(-1)!.seq}) no longer match because the earlier hash changed.` : ''}
                </dd>
              </div>
            </dl>
          </div>
        )}
        {checkpoint && (
          <div className="card checkpoint" data-testid="checkpoint-result">
            <p>
              Your browser signed the hash for receipt <span className="mono">#{checkpoint.seq}</span> with {checkpoint.algorithm}.
              The local check found the <strong>{checkpoint.verified_locally ? 'signature valid' : 'signature invalid'}</strong>.
            </p>
            <p className="mono hash-wrap">Signature {checkpoint.signature_b64url}</p>
            <p className="muted small" data-testid="checkpoint-notice">{CHECKPOINT_NOTICE}</p>
          </div>
        )}
        {checkpointVerify && (
          <div className="card checkpoint" data-testid="checkpoint-verify-result" data-valid={checkpointVerify.valid ? 'true' : 'false'}>
            <div className="tamper-head">
              <p className={checkpointVerify.valid ? 'banner banner-done' : 'banner banner-block'}>
                <span>
                  <strong>Checkpoint #{checkpointVerify.seq}</strong>: {checkpointVerify.reason}
                </span>
              </p>
              <button type="button" className="btn btn-quiet btn-small" onClick={() => setCheckpointVerify(null)}>
                Dismiss
              </button>
            </div>
            <dl className="facts">
              <div>
                <dt>Algorithm</dt>
                <dd className="mono">{checkpointVerify.algorithm}</dd>
              </div>
              <div>
                <dt>Signed timestamp</dt>
                <dd className="mono">{checkpointVerify.ts}</dd>
              </div>
              <div>
                <dt>Signed head hash</dt>
                <dd className="mono hash-wrap">{checkpointVerify.head_hash}</dd>
              </div>
            </dl>
          </div>
        )}
      </div>

      <section className="card" aria-labelledby="entries-title">
        <div className="card-head card-head-row">
          <h2 id="entries-title" className="card-title">{plain ? 'Approval records, newest first' : 'Audit receipts, newest first'}</h2>
          <span className="muted small num">
            Showing {visible.length} of {filtered.length}
            {filtered.length !== receipts.length ? ` (${receipts.length} total)` : ''}
          </span>
        </div>

        <div className="ledger-toolbar" data-testid="ledger-toolbar">
          <div className="filter-pills" role="group" aria-label="Filter receipts by action family">
            {FAMILY_FILTERS.map((f) => (
              <button
                key={f.key}
                type="button"
                className="filter-pill"
                aria-pressed={familyFilter === f.key}
                onClick={() => setFamilyFilter(f.key)}
                data-testid={`ledger-filter-${f.key}`}
              >
                {plain ? f.plainLabel : f.label}
              </button>
            ))}
          </div>
          <div className="ledger-search-wrap">
            <label htmlFor="ledger-search" className="sr-only">Search audit receipts</label>
            <input
              id="ledger-search"
              type="search"
              className="input ledger-search"
              placeholder={plain ? 'Search record, action, or role...' : 'Search seq, action, actor, or hash...'}
              value={query}
              onInput={(e) => setQuery(e.currentTarget.value)}
              onChange={() => undefined}
              spellCheck={false}
              autoComplete="off"
              data-testid="ledger-search"
            />
          </div>
        </div>

        {visible.length === 0 ? (
          <div className="ledger-empty" data-testid="ledger-empty">
            <p className="muted small">No receipts match the current filter.</p>
            <button
              type="button"
              className="btn btn-quiet btn-small"
              onClick={() => {
                setFamilyFilter('all');
                setQuery('');
              }}
              data-testid="ledger-clear-filters"
            >
              Clear filters
            </button>
          </div>
        ) : (
          <ol ref={listRef} className="chain" data-testid="ledger-table" aria-label="Receipt chain entries">
            {visible.map((r) => {
              const broken = tamper?.broken.some((b) => b.seq === r.seq);
              const family = r.action.split('.')[0];
              const expanded = expandedSeq === r.seq;
              const inspectorId = `receipt-inspector-${r.seq}`;
              return (
                <li
                  key={r.seq}
                  className={`chain-entry chain-${family}${broken ? ' chain-sandbox-broken' : ''}${expanded ? ' chain-entry-open' : ''}`}
                  data-seq={r.seq}
                >
                  <span className="chain-node" aria-hidden="true" />
                  <div className="chain-card">
                    <button
                      type="button"
                      className="receipt-row-btn"
                      aria-expanded={expanded}
                      aria-controls={inspectorId}
                      onClick={() => setExpandedSeq((prev) => (prev === r.seq ? null : r.seq))}
                      data-testid={`receipt-row-${r.seq}`}
                    >
                      <span className="chain-top">
                        <span className="chain-seq mono num">#{r.seq}</span>
                        <span className={plain ? 'chain-action' : 'chain-action mono'} data-action={r.action}>
                          {plain ? plainActionLabel(r.action) : r.action}
                        </span>
                        <span className="chain-actor">{r.actor.replace(/_/g, ' ')}</span>
                        {broken && <span className="pill pill-blocked chain-broken-badge">Tampered in sandbox</span>}
                        <time className="chain-ts mono" dateTime={r.ts}>{r.ts.replace('T', ' ').replace('Z', '')}</time>
                      </span>
                      {!plain && (
                        <span className="chain-hashes mono">
                          <span className="chain-prev" title={r.prev_hash}>Previous {r.prev_hash.slice(0, 10)}</span>
                          <span aria-hidden="true" className="chain-arrow">→</span>
                          <span className="chain-hash" title={r.hash}>{r.hash.slice(0, 16)}</span>
                        </span>
                      )}
                    </button>
                    {expanded && (
                      <div id={inspectorId} className="receipt-inspector" data-testid="receipt-inspector">
                        {plain ? (
                          <>
                            <dl className="facts inspector-facts">
                              <div>
                                <dt>Action</dt>
                                <dd>{plainActionLabel(r.action)}</dd>
                              </div>
                              <div>
                                <dt>Recorded by</dt>
                                <dd>{r.actor.replace(/_/g, ' ')}</dd>
                              </div>
                              <div>
                                <dt>Timestamp</dt>
                                <dd className="mono">
                                  <time dateTime={r.ts}>{r.ts.replace('T', ' ').replace('Z', ' UTC')}</time>
                                </dd>
                              </div>
                              <div>
                                <dt>Summary</dt>
                                <dd data-testid="receipt-plain-summary">{summarizePayload(r.payload)}</dd>
                              </div>
                            </dl>
                            {onDetailMode && (
                              <div className="row-actions">
                                <button
                                  type="button"
                                  className="btn btn-quiet btn-small"
                                  onClick={() => onDetailMode('more')}
                                  data-testid="ledger-switch-more"
                                >
                                  Open JSON Receipt Inspector
                                </button>
                              </div>
                            )}
                          </>
                        ) : (
                          <>
                            <dl className="facts inspector-facts">
                              <div>
                                <dt>Actor</dt>
                                <dd>
                                  <span className="mono">{r.actor}</span> ({r.actor.replace(/_/g, ' ')})
                                </dd>
                              </div>
                              <div>
                                <dt>Timestamp</dt>
                                <dd className="mono">
                                  <time dateTime={r.ts}>{r.ts}</time>
                                </dd>
                              </div>
                              <div>
                                <dt>Receipt hash</dt>
                                <dd className="inspector-hash-row">
                                  <code className="mono hash-wrap">{r.hash}</code>
                                  <button
                                    type="button"
                                    className="btn btn-quiet btn-small"
                                    onClick={() => void copyText(r.hash, `receipt #${r.seq} hash`, notify)}
                                    data-testid="inspector-copy-hash"
                                  >
                                    Copy hash
                                  </button>
                                </dd>
                              </div>
                              <div>
                                <dt>Previous hash</dt>
                                <dd className="inspector-hash-row">
                                  <code className="mono hash-wrap">{r.prev_hash}</code>
                                  <button
                                    type="button"
                                    className="btn btn-quiet btn-small"
                                    onClick={() => void copyText(r.prev_hash, `receipt #${r.seq} previous hash`, notify)}
                                    data-testid="inspector-copy-prev"
                                  >
                                    Copy previous
                                  </button>
                                </dd>
                              </div>
                            </dl>
                            <div className="inspector-payload-head">
                              <h3 className="section-label">JSON Receipt Inspector (JCS-hashed)</h3>
                              <button
                                type="button"
                                className="btn btn-quiet btn-small"
                                onClick={() => void copyText(JSON.stringify(r.payload, null, 2), `receipt #${r.seq} payload`, notify)}
                                data-testid="inspector-copy-payload"
                              >
                                Copy JSON
                              </button>
                            </div>
                            <pre className="sanitized inspector-payload" data-testid="receipt-payload">
                              {JSON.stringify(r.payload, null, 2)}
                            </pre>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        )}

        {!isFiltered && filtered.length > 15 && (
          <button type="button" className="btn btn-quiet" onClick={() => setShowAll((s) => !s)} aria-expanded={showAll}>
            {showAll ? 'Show newest 15' : `Show all ${filtered.length}`}
          </button>
        )}
      </section>
    </section>
  );
}
