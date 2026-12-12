import { useState } from 'react';
import { download } from '../components/UtilityPopover';
import { simulateTamper, verifyChain, type TamperReport, type VerifyReport } from '../engine/ledger';
import { CHECKPOINT_NOTICE, engine, type Checkpoint, type Snapshot } from '../engine/store';

export function LedgerView({ snap, notify }: { snap: Snapshot; notify: (m: string) => void }) {
  const [verify, setVerify] = useState<VerifyReport | null>(null);
  const [tamper, setTamper] = useState<TamperReport | null>(null);
  const [checkpoint, setCheckpoint] = useState<Checkpoint | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [err, setErr] = useState('');
  const receipts = snap.receipts;
  const visible = showAll ? [...receipts].reverse() : [...receipts].reverse().slice(0, 15);

  const doVerify = async () => {
    setErr('');
    const r = await verifyChain(engine.getSnapshot().receipts);
    setVerify(r);
    notify(r.valid ? `Ledger intact. Verified ${r.verified} of ${r.total} entries.` : `The first mismatch is at entry #${r.first_broken_seq}.`);
  };

  const doTamper = async () => {
    setErr('');
    try {
      setTamper(await simulateTamper(engine.getSnapshot().receipts, 2));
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

  const head = receipts.at(-1);
  const seedMatch = !!snap.seedHead && head?.hash === snap.seedHead;
  return (
    <section aria-labelledby="ledger-title" className="view view-ledger" data-testid="view-ledger">
      <header className="view-head">
        <div>
          <p className="eyebrow">Tamper-evident audit trail</p>
          <h1 id="ledger-title">Audit Ledger</h1>
          <p className="lead">
            The ledger records decisions, permission changes and tool calls. Each receipt has a SHA-256 fingerprint (hash)
            based on its contents and the previous receipt's hash. One click rechecks the chain and pinpoints the first
            mismatch by sequence number.
          </p>
        </div>
      </header>

      <section className="card chain-summary" aria-labelledby="chain-title">
        <h2 id="chain-title" className="sr-only">Ledger integrity checks</h2>
        <dl className="stats">
          <div className="stat">
            <dt>Entries</dt>
            <dd className="stat-value num">
              <span data-testid="chain-count">{receipts.length}</span>
            </dd>
          </div>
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
          <div className="stat">
            <dt>Demo baseline</dt>
            <dd className={seedMatch ? 'pill pill-verified' : 'pill pill-quiet'}>{seedMatch ? 'matches the seed 20261207 head' : 'Differs from initial demo'}</dd>
          </div>
        </dl>
        <p className="formula">
          Verify the saved ledger or simulate a change to receipt #2 in a sandbox copy. The test leaves the original ledger intact.
          Export a signed checkpoint to keep a record of the latest hash.
        </p>
        <div className="row-actions">
          <button type="button" className="btn btn-primary" onClick={doVerify} data-testid="verify-chain">Verify Chain Integrity</button>
          <button type="button" className="btn btn-quiet" onClick={doTamper} data-testid="tamper-test">Simulate Tamper Test</button>
          <button type="button" className="btn btn-quiet" onClick={doCheckpoint} data-testid="export-checkpoint">Export Signed Checkpoint</button>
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
            <p className="banner banner-block">
              <span>
                <strong data-testid="tamper-seq">Tamper detected at seq #{tamper.first_broken_seq}</strong>. The test added a note to
                receipt #{tamper.target_seq} in the sandbox copy. The saved ledger is unchanged.
              </span>
            </p>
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
      </div>

      <section className="card" aria-labelledby="entries-title">
        <div className="card-head card-head-row">
          <h2 id="entries-title" className="card-title">Audit receipts, newest first</h2>
          <span className="muted small num">
            Showing {visible.length} of {receipts.length}
          </span>
        </div>
        <ol className="chain" data-testid="ledger-table" aria-label="Receipt chain entries">
          {visible.map((r) => {
            const broken = tamper?.broken.some((b) => b.seq === r.seq);
            const family = r.action.split('.')[0];
            return (
              <li key={r.seq} className={`chain-entry chain-${family}${broken ? ' chain-sandbox-broken' : ''}`} data-seq={r.seq}>
                <span className="chain-node" aria-hidden="true" />
                <div className="chain-card">
                  <div className="chain-top">
                    <span className="chain-seq mono num">#{r.seq}</span>
                    <span className="chain-action mono">{r.action}</span>
                    <span className="chain-actor">{r.actor.replace(/_/g, ' ')}</span>
                    <time className="chain-ts mono" dateTime={r.ts}>{r.ts.replace('T', ' ').replace('Z', '')}</time>
                  </div>
                  <p className="chain-hashes mono">
                    <span className="chain-prev" title={r.prev_hash}>Previous {r.prev_hash.slice(0, 10)}</span>
                    <span aria-hidden="true" className="chain-arrow">→</span>
                    <span className="chain-hash" title={r.hash}>{r.hash.slice(0, 16)}</span>
                  </p>
                </div>
              </li>
            );
          })}
        </ol>
        {receipts.length > 15 && (
          <button type="button" className="btn btn-quiet" onClick={() => setShowAll((s) => !s)} aria-expanded={showAll}>
            {showAll ? 'Show newest 15' : `Show all ${receipts.length}`}
          </button>
        )}
      </section>
    </section>
  );
}
