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
    notify(r.valid ? `Chain intact: ${r.verified} of ${r.total} entries recomputed.` : `Chain broken at seq #${r.first_broken_seq}.`);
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
      setErr(`Checkpoint failed: ${(e as Error).message}`);
    }
  };

  const head = receipts.at(-1);
  const seedMatch = !!snap.seedHead && head?.hash === snap.seedHead;
  return (
    <section aria-labelledby="ledger-title" className="view view-ledger" data-testid="view-ledger">
      <header className="view-head">
        <div>
          <p className="eyebrow">IndexedDB · strict durability · SHA-256 hash chain</p>
          <h1 id="ledger-title">Audit Ledger</h1>
          <p className="lead">
            Every workflow run, human decision, grid edit, rule change, and tool call is chained: each hash covers the previous hash and the
            canonical JSON of the entry. Entries live in IndexedDB with strict durability.
          </p>
        </div>
      </header>

      <section className="card chain-summary" aria-labelledby="chain-title">
        <h2 id="chain-title" className="sr-only">Chain summary</h2>
        <dl className="stats">
          <div className="stat">
            <dt>Entries</dt>
            <dd className="stat-value num">
              <span data-testid="chain-count">{receipts.length}</span>
            </dd>
          </div>
          <div className="stat">
            <dt>Genesis</dt>
            <dd className="stat-value mono">0×64</dd>
          </div>
          <div className="stat stat-wide">
            <dt>Head hash</dt>
            <dd className="stat-value mono">
              <span data-testid="chain-head">{head?.hash.slice(0, 20)}…</span>
            </dd>
          </div>
          <div className="stat">
            <dt>Seed head</dt>
            <dd className={seedMatch ? 'pill pill-verified' : 'pill pill-quiet'}>{seedMatch ? 'matches the seed 20261207 head' : 'diverged from seed'}</dd>
          </div>
        </dl>
        <p className="formula mono">hash_n = SHA256(prev_hash_32B || UTF8(JCS({'{'}seq, ts, actor, action, payload{'}'})))</p>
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
              ? `Chain intact. Verified ${verify.verified} of ${verify.total} entries from seq #1. Head ${verify.head_hash}.`
              : `Chain broken at seq #${verify.first_broken_seq}. ${verify.verified} of ${verify.total} entries verify.`}
          </p>
        )}
        {tamper && (
          <div className="card tamper" data-testid="tamper-result">
            <p className="banner banner-block">
              <strong data-testid="tamper-seq">Tamper detected at seq #{tamper.first_broken_seq}</strong>. The sandbox copy had{' '}
              <code className="token">payload.{tamper.field}</code> added to entry #{tamper.target_seq}. IndexedDB was not touched.
            </p>
            <dl className="facts">
              <div>
                <dt>Stored hash for #{tamper.target_seq}</dt>
                <dd className="mono hash-wrap" data-testid="tamper-expected">{tamper.broken[0]?.stored_hash}</dd>
              </div>
              <div>
                <dt>Recomputed hash</dt>
                <dd className="mono hash-wrap" data-testid="tamper-recomputed">{tamper.broken[0]?.recomputed_hash}</dd>
              </div>
              <div>
                <dt>Downstream links broken</dt>
                <dd data-testid="tamper-downstream">
                  {Math.max(0, tamper.broken.length - 1)} entries
                  {tamper.broken.length > 1 ? ` (seq #${tamper.broken[1].seq} to #${tamper.broken.at(-1)!.seq}) no longer link to a valid parent` : ''}
                </dd>
              </div>
            </dl>
          </div>
        )}
        {checkpoint && (
          <div className="card checkpoint" data-testid="checkpoint-result">
            <p>
              Signed head <span className="mono">#{checkpoint.seq}</span> with {checkpoint.algorithm}. Local verification:{' '}
              <strong>{checkpoint.verified_locally ? 'signature valid' : 'signature invalid'}</strong>.
            </p>
            <p className="mono hash-wrap">sig {checkpoint.signature_b64url}</p>
            <p className="muted small" data-testid="checkpoint-notice">{CHECKPOINT_NOTICE}</p>
          </div>
        )}
      </div>

      <section className="card" aria-labelledby="entries-title">
        <div className="card-head card-head-row">
          <h2 id="entries-title" className="card-title">Hash chain, newest first</h2>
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
                    <span className="chain-prev" title={r.prev_hash}>prev {r.prev_hash.slice(0, 10)}</span>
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
