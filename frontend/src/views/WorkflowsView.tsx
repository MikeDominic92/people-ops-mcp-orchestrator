import { CheckCircle2, ClipboardCopy, Download, FileText, FlaskConical, Lock, PencilLine, Play, ShieldAlert, ShieldCheck, ShieldX, UserCheck, XCircle, Zap } from 'lucide-react';
import { useDeferredValue, useEffect, useMemo, useState, type KeyboardEvent } from 'react';
import { ActionButton, Pill, SectionHeader, StatusPill, copyAction, statusLabel } from '../components/ui';
import { api } from '../lib/api';
import { downloadText } from '../lib/clipboard';
import { shortHash, timeOf } from '../lib/format';
import { buildApprovalMemo, buildReceiptExport, ownerLabel } from '../lib/exports';
import { redact } from '../lib/pii';
import { INJECTION_SAMPLE } from '../lib/presets';
import type { DiffSegment, Profile, WorkflowRun, WorkflowsResponse } from '../lib/types';
import { ROLE_LABEL, ROLES } from '../lib/types';

interface Props {
  profile: Profile;
  data: WorkflowsResponse | null;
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

const CATEGORY_LABEL: Record<string, string> = {
  email: 'Email', ssn: 'SSN', phone: 'Phone', compensation: 'Compensation', employee_id: 'Employee ID', address: 'Address', medical: 'Medical/ADA',
};

const IS_MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
const MOD_KEY = IS_MAC ? '⌘' : 'Ctrl';

export function SegmentText({ segments }: { segments: DiffSegment[] }) {
  return (
    <>
      {segments.map((s, i) =>
        s.type === 'unchanged' ? (
          <span key={i}>{s.text}</span>
        ) : (
          <span key={i} className={`token-chip tok-${s.category}`} title={`${CATEGORY_LABEL[s.category] ?? s.category} tokenized`} data-testid="preview-token">
            <Lock size={10} strokeWidth={2.5} className="tok-lock" aria-hidden />
            {s.token}
          </span>
        ),
      )}
    </>
  );
}

export function WorkflowsView({ profile, data, selectedRunId, onSelectRun, onChanged, notify }: Props) {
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

  // Live pre prompt redaction: the same deterministic tokenizer the in browser engine uses.
  const deferred = useDeferredValue(input);
  const preview = useMemo(() => redact(deferred), [deferred]);
  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const t of preview.tokens) c[t.category] = (c[t.category] ?? 0) + 1;
    return Object.entries(c);
  }, [preview]);

  const runs = useMemo(() => {
    const list = data?.runs ?? [];
    if (lastRun && lastRun.profile_id === profile.id && !list.some((r) => r.workflow_id === lastRun.workflow_id)) return [lastRun, ...list];
    return list;
  }, [data, lastRun, profile.id]);
  const visible = runs.filter(FILTERS.find((f) => f.key === filter)!.match);
  const selected = runs.find((r) => r.workflow_id === selectedRunId) ?? null;

  async function runWorkflow() {
    if (!input.trim() || running) return;
    setRunning(true);
    try {
      const run = await api.run({ profile_id: profile.id, actor_role: role, title, input_text: input, idempotency_key: idemKey.trim() || undefined });
      setLastRun(run);
      onSelectRun(run.workflow_id);
      onChanged();
      notify(run.idempotency_replayed ? 'Idempotent replay: cached run returned, nothing re executed.' : `Run ${run.workflow_id} · ${statusLabel(run.status)}`);
    } catch (e) {
      notify(`Run failed: ${(e as Error).message}`);
    } finally {
      setRunning(false);
    }
  }

  function onSubmitKey(e: KeyboardEvent) {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      void runWorkflow();
    }
  }

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section className="panel lg:col-span-8 min-w-0" data-testid="run-composer" aria-labelledby="composer-h">
          <div className="px-4 sm:px-5 pt-4 sm:pt-5">
            <SectionHeader
              title="Governed workflow runner"
              id="composer-h"
              description="Type or paste any HR or ops request. PII is tokenized before a prompt exists."
            >
              {profile.no_ai_rule_applicable && <Pill tone="accent">Diagnose first</Pill>}
            </SectionHeader>
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-[minmax(0,0.9fr)_minmax(0,1.3fr)_minmax(0,0.9fr)] gap-3">
              <div className="min-w-0">
                <label className="label" htmlFor="actor-role">Actor role</label>
                <select id="actor-role" className="field" value={role} onChange={(e) => setRole(e.target.value)} data-testid="composer-role">
                  {ROLES.map((r) => (
                    <option key={r} value={r}>{ROLE_LABEL[r]}</option>
                  ))}
                </select>
              </div>
              <div className="min-w-0 sm:order-last xl:order-none sm:col-span-2 xl:col-span-1">
                <label className="label" htmlFor="wf-title">Title</label>
                <input id="wf-title" className="field" value={title} onChange={(e) => setTitle(e.target.value)} onKeyDown={onSubmitKey} />
              </div>
              <div className="min-w-0">
                <label className="label" htmlFor="idem-key" title="Idempotency key">Duplicate-run guard <span className="font-normal text-ink-3">(optional)</span></label>
                <input id="idem-key" className="field mono text-[13px]" value={idemKey} onChange={(e) => setIdemKey(e.target.value)} onKeyDown={onSubmitKey} placeholder="whk…" data-testid="composer-idem" />
              </div>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 md:grid-cols-2 border-y border-line" data-testid="redaction-diff">
            <div className="min-w-0 p-4 sm:px-5 md:border-r border-line flex flex-col">
              <div className="flex items-baseline justify-between gap-2 mb-1.5">
                <label className="label !mb-0" htmlFor="wf-input">Raw request</label>
                <span className="text-[12px] text-ink-3">Stays in this tab</span>
              </div>
              <textarea
                id="wf-input"
                className="field flex-1 min-h-[188px] text-[13.5px]"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={onSubmitKey}
                spellCheck={false}
                aria-describedby="wf-input-hint"
                data-testid="composer-input"
              />
              <p id="wf-input-hint" className="sr-only">Press {MOD_KEY} plus Enter to run the governed workflow.</p>
            </div>
            <div className="min-w-0 p-4 sm:px-5 bg-inset flex flex-col" data-testid="live-preview">
              <div className="flex flex-wrap items-baseline justify-between gap-2 mb-1.5">
                <h3 className="label !mb-0" id="preview-h">Sanitized prompt preview</h3>
                <span className={`inline-flex items-center gap-1 text-[12px] font-semibold ${preview.leak_check_passed ? 'text-pass' : 'text-block'}`} data-testid="preview-leak">
                  {preview.leak_check_passed ? <ShieldCheck size={13} aria-hidden /> : <ShieldX size={13} aria-hidden />}
                  {preview.leak_check_passed ? '0 leaks after re scan' : 'Leak detected'}
                </span>
              </div>
              <div
                className="flex-1 min-h-[188px] text-[13.5px] leading-[1.85] break-words text-ink rounded-md"
                aria-labelledby="preview-h"
                aria-live="polite"
                data-testid="live-preview-text"
              >
                {preview.raw_text ? <SegmentText segments={preview.diff_segments} /> : <span className="text-ink-3">The tokenized prompt appears here as you type.</span>}
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-ink-2">
                <span className="num font-semibold text-ink" data-testid="preview-count">
                  {preview.redaction_count} {preview.redaction_count === 1 ? 'value' : 'values'} tokenized
                </span>
                {counts.map(([c, n]) => (
                  <span key={c} className="num">{CATEGORY_LABEL[c] ?? c} {n}</span>
                ))}
                <span className="mono num ml-auto text-ink-3" title="SHA-256 of the sanitized prompt">{preview.redacted_sha256.slice(0, 12)}</span>
              </div>
            </div>
          </div>

          <div className="px-4 sm:px-5 py-3 flex flex-wrap items-center gap-2">
            <div className="grid grid-cols-3 sm:flex sm:flex-wrap gap-1 w-full sm:w-auto" role="group" aria-label="Load a sample request">
              <button type="button" className="btn btn-quiet" onClick={() => { setTitle(profile.sample_workflow_title); setInput(profile.sample_workflow_prompt); }} data-testid="load-preset">
                <FileText size={15} aria-hidden /> Preset
              </button>
              <button type="button" className="btn btn-quiet" onClick={() => { setTitle('Deterministic routing check'); setInput(profile.no_ai_sample_prompt); }} data-testid="load-noai">
                <Zap size={15} aria-hidden /> <span>No AI<span className="hidden sm:inline"> test</span></span>
              </button>
              <button type="button" className="btn btn-quiet" onClick={() => { setTitle('Adversarial input quarantine'); setInput(INJECTION_SAMPLE); }} data-testid="load-injection">
                <FlaskConical size={15} aria-hidden /> <span>Injection<span className="hidden sm:inline"> test</span></span>
              </button>
            </div>
            <div className="grid grid-cols-1 min-[440px]:grid-cols-2 sm:flex sm:flex-wrap gap-2 w-full sm:w-auto sm:ml-auto">
              <ActionButton
                icon={ClipboardCopy}
                label="Copy Redacted Prompt"
                testId="copy-redacted"
                disabled={!preview.redacted_text.trim()}
                run={() => copyAction(preview.redacted_text)}
                onDone={(m) => m.startsWith('Failed') && notify(m)}
              />
              <button type="button" className="btn btn-primary" onClick={runWorkflow} disabled={running || !input.trim()} data-testid="run-workflow" aria-keyshortcuts={IS_MAC ? 'Meta+Enter' : 'Control+Enter'}>
                <Play size={15} aria-hidden /> {running ? 'Running…' : 'Run Governed Workflow'}
                <kbd className="kbd hidden lg:inline-flex" aria-hidden>{MOD_KEY} ↵</kbd>
              </button>
            </div>
          </div>

          {lastRun && (
            <div className="mx-4 sm:mx-5 mb-4 sm:mb-5 well p-3 text-[13.5px]" data-testid="run-result" data-status={lastRun.status}>
              <div className="flex flex-wrap items-center gap-2">
                <StatusPill status={lastRun.status} testId="run-result-status" />
                {lastRun.idempotency_replayed && <Pill tone="accent" testId="idem-replayed">Idempotent replay</Pill>}
                <span className="mono text-[12.5px] text-ink-2">{lastRun.workflow_id}</span>
              </div>
              <p className="mt-1.5 text-ink-2">
                {lastRun.prompt_injection_detected
                  ? `Prompt injection quarantined (${lastRun.injection_patterns.join(', ') || 'policy pattern'}). Nothing executed.`
                  : lastRun.no_ai_needed
                    ? lastRun.no_ai_reason || 'Deterministic rule applies. No AI needed.'
                    : `${lastRun.pii_redaction.redaction_count} PII values tokenized · ${lastRun.proposed_checklist.length} policy cited steps proposed · awaiting the human gate below.`}
              </p>
              <div className="mt-1 hash text-ink-3">receipt {lastRun.receipt_hash}</div>
            </div>
          )}
        </section>

        <aside className="panel lg:col-span-4 min-w-0 self-start" data-testid="boundary-cards" aria-labelledby="boundary-h">
          <div className="px-4 sm:px-5 pt-4 sm:pt-5 pb-3">
            <h2 id="boundary-h" className="panel-title">Judgment boundary</h2>
            <p className="mt-0.5 text-[13px] text-ink-2">What automation may draft, and what only a person decides.</p>
          </div>
          <div className="border-t border-line px-4 sm:px-5 py-3.5" aria-labelledby="ai-scope-h">
            <h3 id="ai-scope-h" className="flex items-center gap-2 text-[13px] font-semibold">
              <CheckCircle2 size={15} className="text-pass" aria-hidden /> AI scope
              <span className="font-normal text-ink-3">drafted from redacted context</span>
            </h3>
            <ul className="mt-2 space-y-1.5 text-[13.5px] text-ink">
              {profile.ai_scope.map((s) => (
                <li key={s} className="pl-[23px] relative before:absolute before:left-[7px] before:top-[0.7em] before:size-[3px] before:rounded-full before:bg-[var(--ink-muted)]">{s}</li>
              ))}
            </ul>
          </div>
          <div className="border-t border-line px-4 sm:px-5 py-3.5" aria-labelledby="human-h">
            <h3 id="human-h" className="flex items-center gap-2 text-[13px] font-semibold">
              <UserCheck size={15} className="text-warn" aria-hidden /> Human judgment
              <span className="font-normal text-ink-3">sign off required</span>
            </h3>
            <ul className="mt-2 space-y-1.5 text-[13.5px] text-ink">
              {profile.human_boundary.map((s) => (
                <li key={s} className="pl-[23px] relative before:absolute before:left-[7px] before:top-[0.7em] before:size-[3px] before:rounded-full before:bg-[var(--ink-muted)]">{s}</li>
              ))}
            </ul>
          </div>
        </aside>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <HumanGate
          run={selected}
          profile={profile}
          onDecided={(updated) => { setLastRun((lr) => (lr && lr.workflow_id === updated.workflow_id ? updated : lr)); onChanged(); }}
          notify={notify}
        />

        <section className="panel lg:col-span-4 min-w-0 self-start" data-testid="run-queue" aria-labelledby="queue-h">
          <div className="px-4 sm:px-5 pt-4 sm:pt-5">
            <SectionHeader title="Run queue" id="queue-h" description={`${runs.length} runs in this workspace`} />
            <div className="seg mb-3" role="group" aria-label="Filter runs" data-testid="run-filter">
              {FILTERS.map((f) => (
                <button key={f.key} type="button" className="seg-item" aria-pressed={filter === f.key} onClick={() => setFilter(f.key)}>
                  {f.label} <span className="seg-count">{runs.filter(f.match).length}</span>
                </button>
              ))}
            </div>
          </div>
          <ul className="border-t border-line rule-y" data-testid="run-list">
            {visible.length === 0 && <li className="text-ink-2 text-[13.5px] px-5 py-4">No runs match this filter.</li>}
            {visible.map((r) => {
              const active = r.workflow_id === selectedRunId;
              return (
                <li key={r.workflow_id}>
                  <button
                    type="button"
                    onClick={() => onSelectRun(r.workflow_id)}
                    aria-pressed={active}
                    className={`queue-row ${active ? 'is-active' : ''}`}
                    data-testid="run-item"
                    data-run-id={r.workflow_id}
                  >
                    <span className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                      <span className="font-medium text-[13.5px] min-w-0">{r.title}</span>
                      <StatusPill status={r.status} />
                    </span>
                    <span className="mt-0.5 flex flex-wrap gap-x-3 text-[12px] text-ink-2">
                      <span className="mono">{r.workflow_id}</span>
                      <span>{ROLE_LABEL[r.actor_role] ?? r.actor_role}</span>
                      <span className="num">{timeOf(r.created_at)}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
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
  const receiptHash = receipt?.hash ?? run?.receipt_hash ?? '';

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

  async function downloadReceipt(): Promise<string> {
    if (!run) throw new Error('no run selected');
    const chain = await api.verify();
    const doc = buildReceiptExport(run, profile, receiptHash, chain, receipt?.decision);
    downloadText(`guardflow-receipt-${run.workflow_id}.json`, JSON.stringify(doc, null, 2));
    return 'Downloaded';
  }

  return (
    <section className="panel lg:col-span-8 min-w-0 p-4 sm:p-5" data-testid="human-gate" aria-labelledby="gate-h">
      <SectionHeader
        title={run ? run.title : 'Human gate'}
        description={run ? 'Mandatory human gate. Nothing is written until a reviewer decides.' : undefined}
        id="gate-h"
      >
        {run && <StatusPill status={run.status} testId="gate-status" />}
      </SectionHeader>
      {!run ? (
        <p className="text-ink-2 text-[13.5px]">Pick a run from the queue or run a new workflow for {profile.short_name}.</p>
      ) : (
        <>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-[12.5px] text-ink-2 mb-3">
            <span className="mono">{run.workflow_id}</span>
            <span>Actor: {ROLE_LABEL[run.actor_role] ?? run.actor_role}</span>
            <span className="num">{run.pii_redaction.redaction_count} PII tokenized</span>
            <span className="num">LLM cost ${run.llm_cost_usd.toFixed(4)}</span>
          </div>
          {run.redacted_input && (
            <div className="well p-3 mb-4">
              <div className="meta-label mb-1">Safe prompt sent to the model</div>
              <p className="mono text-[12.5px] leading-relaxed break-words">{run.redacted_input}</p>
            </div>
          )}
          {run.prompt_injection_detected && (
            <div className="rounded-md border border-[var(--status-block-fg)] bg-block-bg text-block p-3 text-[13.5px] mb-4" data-testid="gate-blocked">
              <strong>Quarantined by the injection shield.</strong> Patterns: {run.injection_patterns.join(', ') || 'policy match'}. Release requires a human under SOP-009.
            </div>
          )}
          {run.no_ai_needed && (
            <div className="rounded-md border border-line bg-accent-soft p-3 text-[13.5px] mb-4" data-testid="gate-noai">
              <strong className="accent-text">No AI needed.</strong> <span className="text-ink">{run.no_ai_reason}</span>
            </div>
          )}
          {run.proposed_checklist.length > 0 && (
            <fieldset className="mb-4">
              <legend className="label">Policy cited checklist (uncheck to edit)</legend>
              <ul className="border-y border-line rule-y" data-testid="gate-checklist">
                {run.proposed_checklist.map((c) => (
                  <li key={c.id}>
                    <label className="flex items-start gap-3 px-1 py-2 min-h-[44px] cursor-pointer hover:bg-hover">
                      <input type="checkbox" className="mt-[3px] size-[16px] accent-[var(--accent-primary)] shrink-0" checked={!!checked[c.id]} disabled={!pending} onChange={(e) => setChecked((s) => ({ ...s, [c.id]: e.target.checked }))} />
                      <span className="text-[13.5px] flex-1 min-w-0">{c.item}{c.owner && <span className="text-ink-2"> · {ownerLabel(c.owner)}</span>}</span>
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
              <div className="mt-3 grid grid-cols-3 sm:flex sm:flex-wrap gap-2">
                <button type="button" className="btn btn-primary" disabled={busy} onClick={() => decide('approve')} data-testid="gate-approve">
                  <CheckCircle2 size={15} aria-hidden /> Approve
                </button>
                <button type="button" className="btn btn-warn" disabled={busy} onClick={() => decide('request_edit')} data-testid="gate-edit">
                  <PencilLine size={15} aria-hidden /> Request edit
                </button>
                <button type="button" className="btn btn-block" disabled={busy} onClick={() => decide('reject')} data-testid="gate-reject">
                  <XCircle size={15} aria-hidden /> Reject
                </button>
              </div>
            </>
          ) : (
            <p className="text-[13.5px] text-ink-2">
              {run.human_decision && run.human_decision !== 'not_required' ? `Human decision recorded: ${run.human_decision.replace('_', ' ')}.` : 'No human decision required for this run; receipt written.'}
            </p>
          )}
          {receiptHash && (
            <div className="mt-4 well p-3" data-testid="gate-receipt">
              <div className="flex flex-wrap items-center gap-2 mb-1">
                <span className="meta-label">SHA-256 receipt</span>
                {receipt && <Pill tone="pass">{receipt.decision.replace('_', ' ')} · {receipt.approval}</Pill>}
              </div>
              <div className="hash" data-testid="gate-receipt-hash">{receiptHash}</div>
            </div>
          )}
          <div className="mt-4 pt-3 border-t border-line grid grid-cols-1 min-[440px]:grid-cols-2 sm:flex sm:flex-wrap sm:items-center gap-2">
            <span className="text-[12.5px] text-ink-2 sm:mr-auto flex items-center gap-1.5 min-[440px]:col-span-2"><ShieldAlert size={14} aria-hidden /> Exports contain tokens only, never raw PII.</span>
            <ActionButton
              icon={ClipboardCopy}
              label="Copy HR Approval Memo"
              testId="copy-memo"
              run={() => copyAction(buildApprovalMemo({ run, profile, checked, reviewer, notes, receiptHash, decision: receipt?.decision }))}
              onDone={(m) => notify(m === 'Copied' ? 'HR approval memo copied' : m)}
            />
            <ActionButton icon={Download} label="Download Receipt JSON" testId="download-receipt" disabled={!receiptHash} run={downloadReceipt} onDone={(m) => m.startsWith('Failed') && notify(m)} />
          </div>
        </>
      )}
    </section>
  );
}
