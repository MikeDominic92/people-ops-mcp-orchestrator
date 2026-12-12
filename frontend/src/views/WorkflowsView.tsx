import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { EgressList } from '../components/EgressList';
import { BlockIcon, CheckIcon, ClockIcon, EscalateIcon, LockIcon, NoteIcon, ReturnIcon, SealIcon, ShieldIcon, SparkIcon, TokenIcon } from '../components/Icons';
import { leakLabel, RedactedText, SanitizedText, WithheldBar } from '../components/Redaction';
import { TurnChip } from '../components/TurnQueue';
import { scanKey, useLiveScan } from '../hooks';
import { queueOrder, STATUS_LABEL } from '../engine/selectors';
import { engine, rawFor, type Snapshot } from '../engine/store';
import type { HumanDecision, Profile, WorkflowRun } from '../engine/types';

interface Props {
  snap: Snapshot;
  profile: Profile;
  runs: WorkflowRun[];
  selectedRunId: string;
  onSelect: (id: string) => void;
  focusSignal: number;
  notify: (m: string) => void;
}

export function WorkflowsView({ snap, profile, runs, selectedRunId, onSelect, focusSignal, notify }: Props) {
  const ordered = useMemo(() => queueOrder(runs), [runs]);
  const run = runs.find((r) => r.id === selectedRunId) ?? ordered[0];
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    // Keep the initial case and its receipt in view when a decision reorders the queue.
    if (run && run.id !== selectedRunId) onSelect(run.id);
  }, [run, selectedRunId, onSelect]);

  useEffect(() => {
    if (focusSignal > 0) heading.current?.focus();
  }, [focusSignal, selectedRunId]);

  return (
    <section aria-labelledby="desk-title" className="view view-desk" data-testid="view-workflows">
      <header className="view-head">
        <div>
          <p className="eyebrow">{profile.company_target} · Workflow Desk</p>
          <h1 id="desk-title">Workflow Desk</h1>
          <p className="lead">{profile.tagline}</p>
        </div>
      </header>

      {run && <RunDetail key={run.id} run={run} raw={rawFor(run, engine.session)} headingRef={heading} notify={notify} />}

      <Composer profile={profile} snap={snap} onRan={(id) => onSelect(id)} notify={notify} />
    </section>
  );
}

// ------------------------------------------------------------------ pipeline bar
type StageState = 'done' | 'active' | 'waiting' | 'blocked';

function gateStage(run: WorkflowRun): [StageState, string] {
  switch (run.status) {
    case 'pending_human_approval':
      return ['active', 'Your decision is next'];
    case 'edits_requested':
      return ['waiting', 'Waiting for the requester to clarify'];
    case 'finance_countersign':
      return ['waiting', 'Finance approval is next'];
    case 'approved':
      return ['done', `Approved and sealed in receipt #${run.decision?.receipt_seq ?? run.receipt_seq}`];
    case 'rejected':
      return ['blocked', 'Blocked by a human reviewer'];
    case 'blocked_policy':
      return ['blocked', 'Policy stopped this request before drafting'];
    case 'no_ai_deterministic_rule':
      return ['done', `${run.route?.rule ?? 'Rule'} answered without AI`];
  }
}

function StageIcon({ state, n }: { state: StageState; n: number }) {
  return (
    <span className={`stage-icon stage-icon-${state}`} aria-hidden="true">
      {state === 'done' ? <CheckIcon /> : state === 'blocked' ? <BlockIcon /> : state === 'waiting' ? <ClockIcon /> : <span className="num">{n}</span>}
    </span>
  );
}

const STATE_WORD: Record<StageState, string> = { done: 'complete', active: 'in progress', waiting: 'waiting', blocked: 'stopped' };

function PipelineBar({ run, raw }: { run: WorkflowRun; raw: string | null }) {
  const vaulted = run.withheld.reduce((n, w) => n + w.count, 0);
  const leakPct = ((run.leaks / Math.max(1, vaulted + run.leaks)) * 100).toFixed(2);
  const blocked = run.status === 'blocked_policy';
  const [gate, gateDetail] = gateStage(run);
  const stages: { title: string; detail: ReactNode; state: StageState; extra?: ReactNode }[] = [
    {
      title: 'Private HR request',
      detail: raw !== null ? 'Original note stays in this tab' : 'Original note no longer stored',
      state: 'done',
    },
    {
      title: 'PII firewall',
      detail: blocked ? 'Prompt injection blocked before AI access' : `${vaulted} ${vaulted === 1 ? 'value' : 'values'} replaced by tokens · ${leakPct}% leak rate`,
      state: blocked ? 'blocked' : 'done',
      extra: !blocked && vaulted > 0 ? <WithheldBar withheld={run.withheld} width={132} /> : undefined,
    },
    run.status === 'no_ai_deterministic_rule'
      ? { title: 'Local policy answer', detail: gateDetail, state: gate }
      : { title: 'Human review', detail: <>EU AI Act Art. 14 · {gateDetail}</>, state: gate },
  ];
  return (
    <ol className="pipeline-bar" aria-label="Privacy checks and approval steps" data-testid="pipeline-bar">
      {stages.map((s, i) => (
        <li key={s.title} className={`stage stage-${s.state}`} data-state={s.state}>
          <StageIcon state={s.state} n={i + 1} />
          <div className="stage-body">
            <p className="stage-title">
              <span className="stage-n num" aria-hidden="true">{i + 1}.</span> {s.title}
              <span className="sr-only">, {STATE_WORD[s.state]}</span>
            </p>
            <p className="stage-detail">{s.detail}</p>
            {s.extra}
          </div>
        </li>
      ))}
    </ol>
  );
}

// ------------------------------------------------------------------ case card
function RunDetail({ run, raw, headingRef, notify }: { run: WorkflowRun; raw: string | null; headingRef: React.RefObject<HTMLHeadingElement | null>; notify: (m: string) => void }) {
  const vaulted = run.withheld.reduce((n, w) => n + w.count, 0);
  return (
    <article className="run card" aria-labelledby="run-heading" data-testid="run-detail" data-run={run.id} data-status={run.status}>
      <header className="run-head">
        <div className="run-head-top">
          <TurnChip run={run} />
          <span className="case-id mono">{run.id}</span>
          <span className="case-receipt mono num">receipt #{run.receipt_seq}</span>
        </div>
        <h2 id="run-heading" ref={headingRef} tabIndex={-1}>
          {run.title}
        </h2>
        <p className="run-meta">
          <span data-testid="run-status">{STATUS_LABEL[run.status]}</span>
          <span aria-hidden="true"> · </span>
          <span>requested by {run.actor_role.replace(/_/g, ' ')}</span>
        </p>
      </header>

      <PipelineBar run={run} raw={raw} />

      <div className="diff" data-testid="redaction-diff">
        <section className="pane pane-raw" aria-labelledby="pane-raw-title">
          <header className="pane-head">
            <span className="pane-icon pane-icon-raw" aria-hidden="true">
              <LockIcon />
            </span>
            <h3 id="pane-raw-title">Original HR note <span className="pane-sub">(Never sent to AI)</span></h3>
            <span className="pill pill-quiet">Local only</span>
          </header>
          {raw !== null ? (
            <RedactedText text={raw} spans={run.spans} label="Original HR note with private values highlighted" testId="run-raw" />
          ) : (
            <p className="diff-text diff-missing" data-testid="run-raw-missing">
              This note was entered in an earlier session. Only the sanitized prompt and its SHA-256 fingerprint were saved.
            </p>
          )}
          <footer className="pane-foot">
            <span className="legend"><span className="legend-dot tone-comp" aria-hidden="true" />Pay</span>
            <span className="legend"><span className="legend-dot tone-shield" aria-hidden="true" />SSN / bank</span>
            <span className="legend"><span className="legend-dot tone-med" aria-hidden="true" />ADA / medical</span>
            <span className="legend"><span className="legend-dot tone-id" aria-hidden="true" />Identity</span>
          </footer>
        </section>

        <section className="pane pane-clean" aria-labelledby="pane-clean-title">
          <header className="pane-head">
            <span className="pane-icon pane-icon-clean" aria-hidden="true">
              <TokenIcon />
            </span>
            <h3 id="pane-clean-title">{run.status === 'blocked_policy' || run.route ? 'Local copy' : 'Sanitized prompt'}</h3>
            {run.leaks === 0 && <span className="pill pill-verified">Zero raw PII sent</span>}
          </header>
          <SanitizedText text={run.sanitized} withheld={run.withheld} testId="run-sanitized" />
          <footer className="pane-foot">
            <span className="pill pill-hash mono" title={run.sanitized_sha256}>
              sha256 {run.sanitized_sha256.slice(0, 16)}…
            </span>
            <span className={run.leaks === 0 ? 'pill pill-verified' : 'pill pill-blocked'} data-testid="run-leaks">
              <ShieldIcon aria-hidden="true" />
              {leakLabel(run.leaks)}
            </span>
          </footer>
        </section>
      </div>

      <section className="withheld" aria-labelledby="withheld-title">
        <h3 id="withheld-title" className="section-label">
          Withheld from external AI <span className="section-count num">{vaulted}</span>
        </h3>
        <EgressList withheld={run.withheld} testId="run-egress" />
      </section>

      {run.status === 'blocked_policy' && (
        <p className="banner banner-block" data-testid="run-blocked">
          <BlockIcon aria-hidden="true" />
          <span>Policy blocked this request before external AI routing. The firewall flagged “{run.injection.join('”, “')}”. No tool ran.</span>
        </p>
      )}
      {run.status === 'no_ai_deterministic_rule' && run.route && (
        <p className="banner banner-done" data-testid="run-no-ai">
          <CheckIcon aria-hidden="true" />
          <span>
            Handled locally by {run.route.rule}. {run.route.reason}
          </span>
        </p>
      )}

      {run.status === 'pending_human_approval' ? <DecisionForm run={run} notify={notify} /> : run.decision && <DecisionRecord d={run.decision} />}

      <div className="run-more">
        <JudgmentBoundary />

        {run.checklist.length > 0 && (
          <section className="subcard" aria-labelledby="checklist-title">
            <h3 id="checklist-title" className="subcard-title">
              <SparkIcon aria-hidden="true" /> Draft checklist for human review
            </h3>
            <ol className="checklist">
              {run.checklist.map((c) => (
                <li key={c.id}>
                  <span className="checklist-item">{c.item}</span>
                  <span className="checklist-meta">
                    <span className="cite mono">{c.sop_id}</span>
                    <span className="checklist-owner">{c.owner}</span>
                  </span>
                </li>
              ))}
            </ol>
          </section>
        )}
      </div>

      <details className="details">
        <summary>OpenTelemetry spans ({run.otel.length})</summary>
        <table className="table">
          <caption className="sr-only">Spans for {run.id}</caption>
          <thead>
            <tr>
              <th scope="col">Span</th>
              <th scope="col" className="num">ms</th>
              <th scope="col">Status</th>
            </tr>
          </thead>
          <tbody>
            {run.otel.map((s) => (
              <tr key={s.span_id}>
                <td className="mono">{s.name}</td>
                <td className="num">{s.duration_ms.toFixed(2)}</td>
                <td>{s.status}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="hash mono">trace_id {run.otel[0]?.trace_id}</p>
      </details>
    </article>
  );
}

const BOUNDARY = [
  ['Compensation & leveling calibration', 'An HR business partner decides pay and level changes.'],
  ['ADA / medical accommodation outcome', 'The employee and HR discuss accommodation needs together.'],
  ['Direct HRIS / payroll writes', 'Only an authorized person can change HR or payroll records.'],
];

function JudgmentBoundary() {
  return (
    <section className="subcard boundary" aria-labelledby="boundary-title" data-testid="judgment-boundary">
      <h3 id="boundary-title" className="subcard-title">
        <LockIcon aria-hidden="true" /> EU AI Act Art. 14 Human Judgment Boundary
      </h3>
      <p className="muted small">AI can help draft a checklist. These decisions and changes stay with people.</p>
      <ul className="boundary-list">
        {BOUNDARY.map(([action, why], i) => (
          <li key={action}>
            <button type="button" className="btn btn-locked" disabled aria-describedby={`boundary-why-${i}`}>
              <LockIcon aria-hidden="true" />
              <span>AI: {action}</span>
            </button>
            <p id={`boundary-why-${i}`} className="boundary-why">
              Human-oversight gate aligned with EU AI Act Art. 14 (Annex III HR systems). {why}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}

// ------------------------------------------------------------------ decision bar
const DECISIONS: { v: HumanDecision['decision']; label: string; hint: string; tone: string; Icon: typeof SealIcon }[] = [
  { v: 'approve', label: 'Approve & Seal SHA-256 Receipt', hint: 'Sign off and save a verifiable audit record', tone: 'approve', Icon: SealIcon },
  { v: 'request_edit', label: 'Request Clarification', hint: 'Send back to the requester with notes', tone: 'clarify', Icon: ReturnIcon },
  { v: 'reject', label: 'Block / Escalate', hint: 'Stop this case and record why', tone: 'block', Icon: EscalateIcon },
];

function DecisionForm({ run, notify }: { run: WorkflowRun; notify: (m: string) => void }) {
  const [decision, setDecision] = useState<HumanDecision['decision'] | ''>('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!decision) {
      setErr('Choose Approve & Seal, Request Clarification, or Block / Escalate first.');
      return;
    }
    setBusy(true);
    setErr('');
    try {
      const r = await engine.decide(run.id, decision, notes);
      notify(`Decision recorded · ${r.decision?.decision.replace('_', ' ')} · receipt #${r.decision?.receipt_seq} saved.`);
    } catch (ex) {
      setErr((ex as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="decision" onSubmit={submit} data-testid="decision-form">
      <fieldset className="decision-set">
        <legend className="decision-legend">
          <span className="decision-legend-title">Your decision</span>
          <span className="decision-legend-hint">One case at a time, signed by Elena Vance (HRBP Approver)</span>
        </legend>
        <div className="decision-options">
          {DECISIONS.map(({ v, label, hint, tone, Icon }) => (
            <label key={v} className={`decision-option decision-${tone}`}>
              <input type="radio" name={`decision-${run.id}`} value={v} checked={decision === v} onChange={() => setDecision(v)} data-testid={`decision-${v}`} />
              <span className="decision-icon" aria-hidden="true">
                <Icon />
              </span>
              <span className="decision-text">
                <span className="decision-label">{label}</span>
                <span className="decision-hint">{hint}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="decision-commit">
        <div className="decision-notes">
          <label htmlFor="reviewer-notes" className="field-label">
            Reviewer notes <span className="field-hint">(scanned before storage)</span>
          </label>
          <textarea id="reviewer-notes" className="textarea" rows={2} placeholder="Notes..." value={notes} onInput={(e) => setNotes(e.currentTarget.value)} onChange={() => undefined} spellCheck={false} autoComplete="off" data-testid="reviewer-notes" />
        </div>
        <button type="submit" className="btn btn-primary decision-submit" disabled={busy} data-testid="decision-submit">
          <SealIcon aria-hidden="true" />
          <span>Record decision</span>
        </button>
      </div>
      <p role="alert" className="alert-slot">{err}</p>
    </form>
  );
}

function DecisionRecord({ d }: { d: HumanDecision }) {
  const tone = d.decision === 'approve' ? 'done' : d.decision === 'reject' ? 'block' : 'you';
  return (
    <section className={`sealed sealed-${tone}`} aria-label="Sealed human decision">
      <span className="sealed-icon" aria-hidden="true">
        {d.decision === 'approve' ? <SealIcon /> : d.decision === 'reject' ? <EscalateIcon /> : <NoteIcon />}
      </span>
      <dl className="facts sealed-facts" data-testid="decision-record">
        <div>
          <dt>Human decision</dt>
          <dd data-testid="decision-value">{d.decision.replace('_', ' ')}</dd>
        </div>
        <div>
          <dt>Reviewer role</dt>
          <dd>{d.reviewer === 'hrbp_approver' ? 'Elena Vance · HRBP Approver (elena.vance@hrbp.invalid)' : d.reviewer.replace(/_/g, ' ')}</dd>
        </div>
        {d.notes && (
          <div>
            <dt>Notes as stored</dt>
            <dd>{d.notes}</dd>
          </div>
        )}
        <div>
          <dt>Receipt</dt>
          <dd className="mono">
            #{d.receipt_seq} · {d.receipt_hash.slice(0, 24)}…
          </dd>
        </div>
      </dl>
    </section>
  );
}

// ------------------------------------------------------------------ composer
function Composer({ profile, snap, onRan, notify }: { profile: Profile; snap: Snapshot; onRan: (id: string) => void; notify: (m: string) => void }) {
  const [title, setTitle] = useState(profile.sample_workflow_title);
  const [text, setText] = useState(profile.sample_workflow_prompt);
  const [key, setKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const { scan, error, pending } = useLiveScan(text, undefined, snap.rules);

  useEffect(() => {
    setTitle(profile.sample_workflow_title);
    setText(profile.sample_workflow_prompt);
    setKey((k) => k + 1);
  }, [profile.sample_workflow_title, profile.sample_workflow_prompt]);

  const run = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await engine.runWorkflow(profile.id, title, text);
      onRan(r.id);
      notify(`Run ${r.id}: ${STATUS_LABEL[r.status]}. Receipt #${r.receipt_seq} appended.`);
    } catch (ex) {
      notify(`Run failed: ${(ex as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  const withheld = scan?.result.withheld.reduce((n, w) => n + w.count, 0) ?? 0;
  const tone = !scan ? 'quiet' : scan.result.injection.length ? 'blocked' : withheld ? 'verified' : 'quiet';
  return (
    <form className="composer card" onSubmit={run} aria-labelledby="composer-title" data-testid="composer">
      <div className="card-head">
        <h2 id="composer-title">New HR request</h2>
        <p className="muted small">The firewall replaces private values with tokens before drafting. A person reviews each proposal.</p>
      </div>
      <div className="composer-grid">
        <div>
          <label htmlFor="wf-title" className="field-label">Title</label>
          <input key={`t${key}`} id="wf-title" className="input" defaultValue={title} onInput={(e) => setTitle(e.currentTarget.value)} spellCheck={false} autoComplete="off" />
        </div>
        <div className="composer-prompt">
          <label htmlFor="wf-prompt" className="field-label">HR request</label>
          <textarea key={`p${key}`} id="wf-prompt" className="textarea" rows={4} defaultValue={text} onInput={(e) => setText(e.currentTarget.value)} spellCheck={false} autoComplete="off" data-testid="workflow-prompt" />
        </div>
      </div>
      <div className="composer-foot">
        <p className={`verdict verdict-${tone}`} aria-live="polite" data-testid="composer-preview" data-pending={pending ? 'true' : 'false'} data-scan-key={scan ? scanKey(scan.text) : ''}>
          {scan
            ? `${withheld} ${withheld === 1 ? 'value' : 'values'} withheld from external AI · ${scan.result.injection.length ? 'Policy will block this request before drafting' : scan.result.route ? `${scan.result.route.rule} answers this without AI` : 'A person reviews the draft'}`
            : 'Checking the request locally'}
        </p>
        <button type="submit" className="btn btn-primary" disabled={busy} data-testid="workflow-run">
          Run governed workflow
        </button>
      </div>
      <p role="alert" className="alert-slot">{error}</p>
    </form>
  );
}
