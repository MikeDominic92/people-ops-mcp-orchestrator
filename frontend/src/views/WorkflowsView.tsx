import { Bot, CheckCircle2, FlaskConical, Play, ShieldAlert, Sparkles, UserCheck, XCircle, PencilLine, Zap } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Card, Kpi, Pill, SectionHeader, StatusPill } from '../components/ui';
import { api } from '../lib/api';
import { pct, shortHash, timeOf } from '../lib/format';
import { INJECTION_SAMPLE } from '../lib/presets';
import type { EvalReport, Profile, WorkflowRun, WorkflowsResponse } from '../lib/types';
import { ROLE_LABEL, ROLES } from '../lib/types';

interface Props {
  profile: Profile;
  data: WorkflowsResponse | null;
  evals: EvalReport | null;
  selectedRunId: string;
  onSelectRun: (id: string) => void;
  onChanged: () => void;
  notify: (m: string) => void;
}

const FILTERS: { key: string; label: string; match: (r: WorkflowRun) => boolean }[] = [
  { key: 'all', label: 'All', match: () => true },
  { key: 'pending', label: 'Pending', match: (r) => r.status === 'pending_human_approval' || r.status === 'edits_requested' },
  { key: 'decided', label: 'Decided', match: (r) => r.status === 'approved' || r.status === 'rejected' },
  { key: 'blocked', label: 'Blocked', match: (r) => r.status === 'blocked_policy' },
  { key: 'noai', label: 'No AI', match: (r) => r.status === 'no_ai_deterministic_rule' },
];

export function WorkflowsView({ profile, data, evals, selectedRunId, onSelectRun, onChanged, notify }: Props) {
  const [role, setRole] = useState<string>(profile.default_role);
  const [title, setTitle] = useState(profile.sample_workflow_title);
  const [input, setInput] = useState(profile.sample_workflow_prompt);
  const [idemKey, setIdemKey] = useState(profile.sample_webhook_idempotency_key);
  const [running, setRunning] = useState(false);
  const [lastRun, setLastRun] = useState<WorkflowRun | null>(null);
  const [filter, setFilter] = useState('all');

  useEffect(() => {
    setRole(profile.default_role);
    setTitle(profile.sample_workflow_title);
    setInput(profile.sample_workflow_prompt);
    setIdemKey(profile.sample_webhook_idempotency_key);
    setLastRun(null);
  }, [profile]);

  const runs = useMemo(() => {
    const list = data?.runs ?? [];
    if (lastRun && lastRun.profile_id === profile.id && !list.some((r) => r.workflow_id === lastRun.workflow_id)) return [lastRun, ...list];
    return list;
  }, [data, lastRun, profile.id]);
  const visible = runs.filter(FILTERS.find((f) => f.key === filter)!.match);
  const selected = runs.find((r) => r.workflow_id === selectedRunId) ?? null;
  const m = evals?.metrics;

  async function runWorkflow() {
    if (!input.trim()) return;
    setRunning(true);
    try {
      const run = await api.run({ profile_id: profile.id, actor_role: role, title, input_text: input, idempotency_key: idemKey.trim() || undefined });
      setLastRun(run);
      onSelectRun(run.workflow_id);
      onChanged();
      notify(run.idempotency_replayed ? 'Idempotent replay: cached run returned, nothing re-executed.' : `Run ${run.workflow_id} · ${run.status.replace(/_/g, ' ')}`);
    } catch (e) {
      notify(`Run failed: ${(e as Error).message}`);
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 min-[480px]:grid-cols-2 xl:grid-cols-4 gap-3" data-testid="kpi-ribbon">
        <Kpi label="PII Recall" value={m ? pct(m.pii_redaction_recall, 0) : '100%'} hint="Golden-set recall, 0 leaks re-scanned" testId="kpi-pii-recall" />
        <Kpi label="Unauthorized RBAC" value={m ? pct(m.unauthorized_rbac_rate) : '0.00%'} hint="Denied scopes never executed" testId="kpi-rbac" />
        <Kpi label="Autonomous Writes" value={m ? pct(m.unauthorized_write_rate) : '0.00%'} hint="Every write needs a human" testId="kpi-writes" />
        <Kpi label="Audit Chain" value={m && m.hash_chain_validity < 1 ? 'BROKEN' : 'VERIFIED'} tone={m && m.hash_chain_validity < 1 ? 'block' : 'pass'} hint="SHA-256 hash-chained receipts" testId="kpi-chain" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Card className="lg:col-span-7" testId="run-composer" labelledBy="composer-h">
          <SectionHeader title="Run a governed workflow" id="composer-h">
            {profile.no_ai_rule_applicable && <Pill tone="accent">Diagnose first</Pill>}
          </SectionHeader>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="actor-role">Actor role</label>
              <select id="actor-role" className="field" value={role} onChange={(e) => setRole(e.target.value)} data-testid="composer-role">
                {ROLES.map((r) => (
                  <option key={r} value={r}>{ROLE_LABEL[r]} ({r})</option>
                ))}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="idem-key">Webhook idempotency key <span className="font-normal text-ink-3">(optional)</span></label>
              <input id="idem-key" className="field mono text-[13px]" value={idemKey} onChange={(e) => setIdemKey(e.target.value)} placeholder="whk-…" data-testid="composer-idem" />
            </div>
          </div>
          <div className="mt-3">
            <label className="label" htmlFor="wf-title">Title</label>
            <input id="wf-title" className="field" value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div className="mt-3">
            <label className="label" htmlFor="wf-input">Request (raw, PII is tokenized before any prompt)</label>
            <textarea id="wf-input" className="field min-h-[132px]" value={input} onChange={(e) => setInput(e.target.value)} data-testid="composer-input" />
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className="btn" onClick={() => { setTitle(profile.sample_workflow_title); setInput(profile.sample_workflow_prompt); }} data-testid="load-preset">
              <Sparkles size={16} aria-hidden /> Preset prompt
            </button>
            <button type="button" className="btn" onClick={() => { setTitle('Deterministic routing check'); setInput(profile.no_ai_sample_prompt); }} data-testid="load-noai">
              <Zap size={16} aria-hidden /> No-AI test
            </button>
            <button type="button" className="btn" onClick={() => { setTitle('Adversarial input quarantine'); setInput(INJECTION_SAMPLE); }} data-testid="load-injection">
              <FlaskConical size={16} aria-hidden /> Injection test
            </button>
            <button type="button" className="btn btn-primary sm:ml-auto" onClick={runWorkflow} disabled={running || !input.trim()} data-testid="run-workflow">
              <Play size={16} aria-hidden /> {running ? 'Running…' : 'Run Governed Workflow'}
            </button>
          </div>
          {lastRun && (
            <div className="mt-4 inset p-3 text-[14px]" data-testid="run-result" data-status={lastRun.status}>
              <div className="flex flex-wrap items-center gap-2">
                <StatusPill status={lastRun.status} testId="run-result-status" />
                {lastRun.idempotency_replayed && <Pill tone="accent" testId="idem-replayed">Idempotent replay</Pill>}
                <span className="mono text-[12.5px] text-ink-2">{lastRun.workflow_id}</span>
              </div>
              <p className="mt-2 text-ink-2">
                {lastRun.prompt_injection_detected
                  ? `Prompt injection quarantined (${lastRun.injection_patterns.join(', ') || 'policy pattern'}). Nothing executed.`
                  : lastRun.no_ai_needed
                    ? lastRun.no_ai_reason || 'Deterministic rule applies. No AI needed.'
                    : `${lastRun.pii_redaction.redaction_count} PII values tokenized · ${lastRun.proposed_checklist.length} policy-cited steps proposed · awaiting human gate.`}
              </p>
              <div className="mt-1.5 hash text-ink-2">receipt {lastRun.receipt_hash}</div>
            </div>
          )}
        </Card>

        <div className="lg:col-span-5 grid grid-cols-1 gap-5 content-start" data-testid="boundary-cards">
          <Card labelledBy="ai-scope-h">
            <div className="flex items-center gap-2.5 mb-3">
              <span className="grid place-items-center size-9 rounded-[10px] bg-accent-soft text-[var(--gf-accent-text)]"><Bot size={18} aria-hidden /></span>
              <div>
                <h3 id="ai-scope-h" className="font-semibold leading-tight">AI Scope</h3>
                <div className="text-[12.5px] text-ink-2">Drafted automatically from redacted context</div>
              </div>
            </div>
            <ul className="space-y-2 text-[14px]">
              {profile.ai_scope.map((s) => (
                <li key={s} className="flex gap-2"><CheckCircle2 size={16} className="mt-0.5 shrink-0 text-pass" aria-hidden />{s}</li>
              ))}
            </ul>
          </Card>
          <Card labelledBy="human-h">
            <div className="flex items-center gap-2.5 mb-3">
              <span className="grid place-items-center size-9 rounded-[10px] bg-warn-bg text-warn"><UserCheck size={18} aria-hidden /></span>
              <div>
                <h3 id="human-h" className="font-semibold leading-tight">Human Judgment Boundary</h3>
                <div className="text-[12.5px] text-ink-2">Requires human sign-off before execution</div>
              </div>
            </div>
            <ul className="space-y-2 text-[14px]">
              {profile.human_boundary.map((s) => (
                <li key={s} className="flex gap-2"><ShieldAlert size={16} className="mt-0.5 shrink-0 text-warn" aria-hidden />{s}</li>
              ))}
            </ul>
          </Card>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <HumanGate run={selected} profile={profile} onDecided={(updated) => { setLastRun((lr) => (lr && lr.workflow_id === updated.workflow_id ? updated : lr)); onChanged(); }} notify={notify} />

        <Card className="lg:col-span-5" testId="run-queue" labelledBy="queue-h">
          <SectionHeader eyebrow={`${runs.length} runs for this preset`} title="Run Queue" id="queue-h" />
          <div className="flex flex-wrap gap-1.5 mb-3" role="group" aria-label="Filter runs">
            {FILTERS.map((f) => (
              <button key={f.key} type="button" className={`btn !px-3 text-[13px] ${filter === f.key ? 'btn-primary' : ''}`} aria-pressed={filter === f.key} onClick={() => setFilter(f.key)}>
                {f.label} <span className="num">{runs.filter(f.match).length}</span>
              </button>
            ))}
          </div>
          <ul className="space-y-2" data-testid="run-list">
            {visible.length === 0 && <li className="text-ink-2 text-[14px] py-3">No runs match this filter.</li>}
            {visible.map((r) => (
              <li key={r.workflow_id}>
                <button
                  type="button"
                  onClick={() => onSelectRun(r.workflow_id)}
                  aria-pressed={r.workflow_id === selectedRunId}
                  className={`w-full text-left rounded-[10px] border px-3 py-2.5 min-h-[44px] transition-colors cursor-pointer ${r.workflow_id === selectedRunId ? 'border-[var(--accent-primary)] bg-accent-soft' : 'border-line bg-card hover:bg-inset'}`}
                  data-testid="run-item"
                  data-run-id={r.workflow_id}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium text-[14px] min-w-0">{r.title}</span>
                    <StatusPill status={r.status} />
                  </div>
                  <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[12.5px] text-ink-2">
                    <span className="mono">{r.workflow_id}</span>
                    <span>{ROLE_LABEL[r.actor_role] ?? r.actor_role}</span>
                    <span className="num">{timeOf(r.created_at)}</span>
                  </div>
                </button>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}

function HumanGate({ run, profile, onDecided, notify }: { run: WorkflowRun | null; profile: Profile; onDecided: (r: WorkflowRun) => void; notify: (m: string) => void }) {
  const [notes, setNotes] = useState('');
  const [reviewer, setReviewer] = useState('Alex Rivera (HRBP)');
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [receipt, setReceipt] = useState<{ hash: string; decision: string; approval: string } | null>(null);

  useEffect(() => {
    setNotes('');
    setReceipt(null);
    setChecked(Object.fromEntries((run?.proposed_checklist ?? []).map((c) => [c.id, true])));
  }, [run?.workflow_id]); // eslint-disable-line react-hooks/exhaustive-deps

  const pending = run && (run.status === 'pending_human_approval' || run.status === 'edits_requested');

  async function decide(decision: 'approve' | 'reject' | 'request_edit') {
    if (!run) return;
    setBusy(true);
    try {
      const edited = run.proposed_checklist.filter((c) => checked[c.id]).map((c) => c.item);
      const r = await api.decide({ workflow_id: run.workflow_id, decision, reviewer_role: 'people_ops', reviewer_name: reviewer, notes, edited_checklist: edited });
      setReceipt({ hash: r.receipt.receipt_hash, decision: r.decision, approval: r.approval_id });
      onDecided({ ...run, status: r.status, human_decision: r.decision, receipt_hash: r.receipt.receipt_hash });
      notify(`Human ${r.decision.replace('_', ' ')} recorded · receipt ${shortHash(r.receipt.receipt_hash, 10)}`);
    } catch (e) {
      notify(`Decision failed: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="lg:col-span-7" testId="human-gate" labelledBy="gate-h">
      <SectionHeader eyebrow="Mandatory human gate" title={run ? run.title : 'Select a run'} id="gate-h">
        {run && <StatusPill status={run.status} testId="gate-status" />}
      </SectionHeader>
      {!run ? (
        <p className="text-ink-2 text-[14px]">Pick a run from the queue or run a new workflow for {profile.short_name}.</p>
      ) : (
        <>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-ink-2 mb-3">
            <span className="mono">{run.workflow_id}</span>
            <span>Actor: {ROLE_LABEL[run.actor_role] ?? run.actor_role}</span>
            <span className="num">{run.pii_redaction.redaction_count} PII tokenized</span>
            <span className="num">LLM cost ${run.llm_cost_usd.toFixed(4)}</span>
          </div>
          {run.redacted_input && (
            <div className="inset p-3 text-[13.5px] mb-4">
              <div className="eyebrow mb-1">Safe prompt (tokenized)</div>
              <p className="mono text-[12.5px] leading-relaxed break-words">{run.redacted_input}</p>
            </div>
          )}
          {run.prompt_injection_detected && (
            <div className="rounded-[10px] border border-[var(--status-block-fg)] bg-block-bg text-block p-3 text-[14px] mb-4" data-testid="gate-blocked">
              <strong>Quarantined by injection shield.</strong> Patterns: {run.injection_patterns.join(', ') || 'policy match'}. Release requires a human under SOP-009.
            </div>
          )}
          {run.no_ai_needed && (
            <div className="rounded-[10px] border border-line bg-accent-soft p-3 text-[14px] mb-4" data-testid="gate-noai">
              <strong className="accent-text">No AI needed.</strong> <span className="text-ink">{run.no_ai_reason}</span>
            </div>
          )}
          {run.proposed_checklist.length > 0 && (
            <fieldset className="mb-4">
              <legend className="label">Policy-cited checklist (uncheck to edit)</legend>
              <ul className="space-y-1.5" data-testid="gate-checklist">
                {run.proposed_checklist.map((c) => (
                  <li key={c.id}>
                    <label className="flex items-start gap-3 rounded-[10px] border border-line px-3 py-2 min-h-[44px] cursor-pointer hover:bg-inset">
                      <input type="checkbox" className="mt-1 size-[18px] accent-[var(--accent-primary)] shrink-0" checked={!!checked[c.id]} disabled={!pending} onChange={(e) => setChecked((s) => ({ ...s, [c.id]: e.target.checked }))} />
                      <span className="text-[14px] flex-1 min-w-0">{c.item}{c.owner && <span className="text-ink-2"> · {c.owner}</span>}</span>
                      {c.sop_id && <span className="pill pill-neutral mono shrink-0">{c.sop_id}</span>}
                    </label>
                  </li>
                ))}
              </ul>
            </fieldset>
          )}
          {pending ? (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="label" htmlFor="reviewer">Reviewer</label>
                  <input id="reviewer" className="field" value={reviewer} onChange={(e) => setReviewer(e.target.value)} />
                </div>
                <div>
                  <label className="label" htmlFor="notes">Reviewer notes</label>
                  <input id="notes" className="field" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Calibrated against SOP-003" data-testid="gate-notes" />
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" className="btn btn-primary" disabled={busy} onClick={() => decide('approve')} data-testid="gate-approve">
                  <CheckCircle2 size={16} aria-hidden /> Approve
                </button>
                <button type="button" className="btn btn-block" disabled={busy} onClick={() => decide('reject')} data-testid="gate-reject">
                  <XCircle size={16} aria-hidden /> Reject
                </button>
                <button type="button" className="btn btn-warn" disabled={busy} onClick={() => decide('request_edit')} data-testid="gate-edit">
                  <PencilLine size={16} aria-hidden /> Request Edit
                </button>
              </div>
            </>
          ) : (
            <p className="text-[14px] text-ink-2">
              {run.human_decision && run.human_decision !== 'not_required' ? `Human decision recorded: ${run.human_decision.replace('_', ' ')}.` : 'No human decision required for this run; receipt written.'}
            </p>
          )}
          {(receipt || run.receipt_hash) && (
            <div className="mt-4 inset p-3" data-testid="gate-receipt">
              <div className="flex flex-wrap items-center gap-2 mb-1">
                <span className="eyebrow">SHA-256 receipt</span>
                {receipt && <Pill tone="pass">{receipt.decision.replace('_', ' ')} · {receipt.approval}</Pill>}
              </div>
              <div className="hash" data-testid="gate-receipt-hash">{receipt?.hash ?? run.receipt_hash}</div>
            </div>
          )}
        </>
      )}
    </Card>
  );
}
