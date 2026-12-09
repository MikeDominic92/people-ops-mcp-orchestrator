import { CheckCircle2, Link2, ShieldCheck, ShieldX } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Card, Pill, SectionHeader, StatusPill } from '../components/ui';
import { api } from '../lib/api';
import { fixed, shortHash, timeOf, usd } from '../lib/format';
import type { EvalReport, Profile, VerifyResponse, WorkflowsResponse } from '../lib/types';

interface Props {
  profile: Profile;
  data: WorkflowsResponse | null;
  evals: EvalReport | null;
  selectedRunId: string;
  onSelectRun: (id: string) => void;
  version: number;
}

export function LedgerView({ data, evals, selectedRunId, onSelectRun, version }: Props) {
  const runs = data?.runs ?? [];
  const run = runs.find((r) => r.workflow_id === selectedRunId) ?? runs[0] ?? null;
  const [spanIdx, setSpanIdx] = useState(0);
  const [verify, setVerify] = useState<VerifyResponse | null>(null);
  const [verifiedAt, setVerifiedAt] = useState('');
  const [busy, setBusy] = useState(false);
  const [showAll, setShowAll] = useState(false);

  useEffect(() => setSpanIdx(0), [run?.workflow_id]);
  useEffect(() => {
    api.verify().then(setVerify).catch(() => undefined);
  }, [version]);

  const spans = run?.otel_spans ?? [];
  const total = useMemo(() => spans.reduce((mx, s) => Math.max(mx, s.start_offset_ms + s.duration_ms), 0) || 1, [spans]);
  const totalCost = spans.reduce((s, x) => s + x.cost_usd, 0);
  const span = spans[spanIdx];

  async function verifyChain() {
    setBusy(true);
    try {
      const v = await api.verify();
      setVerify(v);
      setVerifiedAt(new Date().toLocaleTimeString());
    } finally {
      setBusy(false);
    }
  }

  const receipts = [...(verify?.receipts ?? [])].reverse();
  const shown = showAll ? receipts : receipts.slice(0, 12);
  const gatePass = evals?.release_gate.status === 'PASS';

  return (
    <div className="space-y-5">
      <Card testId="otel-trace" labelledBy="trace-h">
        <SectionHeader description="OpenTelemetry step trace for the selected run." title="Span waterfall" id="trace-h">
          <span className={`pill ${gatePass ? 'pill-pass' : 'pill-block'}`} data-testid="release-gate">
            Release gate {evals?.release_gate.status ?? '…'}
            {evals && <span className="num normal-case">· Wilson LB {fixed(evals.wilson_overall.lower, 3)}</span>}
          </span>
        </SectionHeader>
        <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_auto] gap-3 items-end mb-4">
          <div className="min-w-0">
            <label htmlFor="trace-run" className="label">Workflow run</label>
            <select id="trace-run" className="field" value={run?.workflow_id ?? ''} onChange={(e) => onSelectRun(e.target.value)} data-testid="trace-run-select">
              {runs.map((r) => (
                <option key={r.workflow_id} value={r.workflow_id}>{r.workflow_id} · {r.title}</option>
              ))}
            </select>
          </div>
          {run && (
            <div className="flex flex-wrap gap-2 items-center">
              <StatusPill status={run.status} />
              <Pill tone="neutral"><span className="num">{fixed(total)} ms total</span></Pill>
              <Pill tone="neutral"><span className="num">{usd(totalCost)} cost</span></Pill>
              <Pill tone="accent">{run.no_ai_needed ? 'No-AI route' : 'Mock LLM'}</Pill>
            </div>
          )}
        </div>
        {spans.length === 0 ? (
          <p className="text-[14px] text-ink-2">No spans recorded for this run.</p>
        ) : (
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
            <ol className="xl:col-span-8 space-y-1.5" data-testid="span-list">
              {spans.map((s, i) => (
                <li key={`${s.span_id}-${i}`}>
                  <button
                    type="button"
                    onClick={() => setSpanIdx(i)}
                    aria-pressed={i === spanIdx}
                    className={`w-full text-left grid grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[minmax(0,210px)_minmax(0,1fr)_84px] gap-x-3 gap-y-1 items-center rounded-md border px-3 py-2 min-h-[44px] cursor-pointer ${i === spanIdx ? 'border-[var(--accent-primary)] bg-accent-soft' : 'border-transparent hover:bg-hover'}`}
                  >
                    <span className="mono text-[12.5px] truncate">{s.name}</span>
                    <span className="order-3 sm:order-none col-span-2 sm:col-span-1 relative h-[14px] bg-inset rounded-[3px] border border-line" aria-hidden>
                      <span className={`wf-bar absolute top-[-1px] ${s.status === 'ERROR' ? 'wf-bar-error' : ''}`} style={{ left: `${(s.start_offset_ms / total) * 100}%`, width: `${Math.max(1.5, (s.duration_ms / total) * 100)}%` }} />
                    </span>
                    <span className="mono num text-[12.5px] text-right">{fixed(s.duration_ms)} ms</span>
                  </button>
                </li>
              ))}
            </ol>
            <div className="xl:col-span-4 well p-3 min-w-0" data-testid="span-attributes">
              <div className="meta-label mb-1">Span attributes</div>
              {span && (
                <>
                  <div className="mono font-semibold text-[13.5px] break-all">{span.name}</div>
                  <dl className="mt-2 text-[12.5px] space-y-1">
                    {[
                      ['trace_id', span.trace_id],
                      ['span_id', span.span_id],
                      ['status', span.status],
                      ['duration_ms', fixed(span.duration_ms)],
                      ['cost_usd', usd(span.cost_usd)],
                      ...Object.entries(span.attributes).map(([k, v]) => [k, String(v)]),
                    ].map(([k, v]) => (
                      <div key={k} className="grid grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] gap-2">
                        <dt className="mono text-ink-2 break-all">{k}</dt>
                        <dd className="mono num break-all">{v}</dd>
                      </div>
                    ))}
                  </dl>
                </>
              )}
            </div>
          </div>
        )}
      </Card>

      <Card testId="receipt-ledger" labelledBy="ledger-h">
        <SectionHeader description="Tamper evident SHA-256 hash chain." title="Audit receipt ledger" id="ledger-h">
          <button type="button" className="btn btn-primary" onClick={verifyChain} disabled={busy} data-testid="verify-chain">
            <ShieldCheck size={16} aria-hidden /> {busy ? 'Verifying…' : 'Verify Full Chain'}
          </button>
        </SectionHeader>
        {verify && (
          <div className={`rounded-md border p-3 mb-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-[14px] ${verify.valid ? 'border-[var(--status-pass-fg)] bg-pass-bg' : 'border-[var(--status-block-fg)] bg-block-bg'}`} data-testid="verify-result" data-valid={String(verify.valid)}>
            <span className={`flex items-center gap-1.5 font-semibold ${verify.valid ? 'text-pass' : 'text-block'}`}>
              {verify.valid ? <CheckCircle2 size={18} aria-hidden /> : <ShieldX size={18} aria-hidden />}
              {verify.valid ? 'Chain valid' : `Broken at seq ${verify.broken_at_seq}`}
            </span>
            <span className="num text-ink" data-testid="verify-count">{verify.verified_count}/{verify.total_receipts} receipts recomputed</span>
            <span className="num text-ink">validity {fixed(verify.hash_chain_validity)}</span>
            <span className="text-ink min-w-0">head <span className="hash">{shortHash(verify.head_hash, 16)}</span></span>
            {verifiedAt && <span className="text-ink-2 text-[12.5px] sm:ml-auto">verified {verifiedAt}</span>}
          </div>
        )}
        <ol className="border-y border-line rule-y" data-testid="receipt-rows">
          {shown.map((r) => (
            <li key={r.receipt_hash} className="py-3 grid grid-cols-1 md:grid-cols-[56px_minmax(0,1fr)_minmax(0,1.6fr)] gap-x-4 gap-y-1.5 text-[13px]" data-testid="receipt-row" data-seq={r.seq}>
              <div className="mono num font-semibold text-[13.5px] text-ink-2">#{r.seq}</div>
              <div className="min-w-0">
                <div className="mono font-medium break-all">{r.action_type}</div>
                <div className="flex flex-wrap gap-1.5 mt-1">
                  <span className="pill pill-neutral mono normal-case tracking-normal">{r.actor_role}</span>
                  <span className={`pill ${/DENY|BLOCK/i.test(r.policy_verdict) ? 'pill-block' : /PENDING/i.test(r.policy_verdict) ? 'pill-warn' : 'pill-pass'} mono normal-case tracking-normal`}>{r.policy_verdict}</span>
                  {r.human_decision && r.human_decision !== 'not_required' && <span className="pill pill-accent mono normal-case tracking-normal">human: {r.human_decision}</span>}
                </div>
                <div className="text-ink-2 mt-1 num">{timeOf(r.timestamp)}</div>
              </div>
              <div className="min-w-0 mono text-[12px] leading-relaxed">
                <div className="text-ink-2 break-all"><span className="text-ink-3">prev </span>{r.prev_hash}</div>
                <div className="flex items-start gap-1.5 break-all text-ink"><Link2 size={13} className="mt-0.5 shrink-0 text-accent" aria-hidden /><span><span className="text-ink-3">hash </span>{r.receipt_hash}</span></div>
              </div>
            </li>
          ))}
        </ol>
        {receipts.length > 12 && (
          <button type="button" className="btn mt-3" onClick={() => setShowAll((s) => !s)}>
            {showAll ? 'Show latest 12' : `Show all ${receipts.length} receipts`}
          </button>
        )}
      </Card>
    </div>
  );
}
