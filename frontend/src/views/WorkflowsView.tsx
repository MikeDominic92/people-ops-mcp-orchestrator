import { useEffect, useMemo, useRef, useState } from 'react';
import { EgressList } from '../components/EgressList';
import { HighlightViewer } from '../components/HighlightViewer';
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
    if (focusSignal > 0) heading.current?.focus();
  }, [focusSignal, selectedRunId]);

  return (
    <section aria-labelledby="desk-title" className="view" data-testid="view-workflows">
      <h1 id="desk-title">Workflow Desk</h1>
      <p className="lead">
        {profile.tagline} Sensitive values are withheld before any AI drafting step, and only a person can approve, send back, or reject.
      </p>

      {run && <RunDetail key={run.id} run={run} raw={rawFor(run, engine.session)} headingRef={heading} notify={notify} />}

      <Composer profile={profile} snap={snap} onRan={(id) => onSelect(id)} notify={notify} />
    </section>
  );
}

function RunDetail({ run, raw, headingRef, notify }: { run: WorkflowRun; raw: string | null; headingRef: React.RefObject<HTMLHeadingElement | null>; notify: (m: string) => void }) {
  return (
    <article className="run" aria-labelledby="run-heading" data-testid="run-detail" data-run={run.id} data-status={run.status}>
      <div className="run-head">
        <h2 id="run-heading" ref={headingRef} tabIndex={-1}>
          {run.title}
        </h2>
        <TurnChip run={run} />
      </div>
      <p className="run-meta">
        <span data-testid="run-status">{STATUS_LABEL[run.status]}</span> · <span className="mono">{run.id}</span> · requested as {run.actor_role.replace(/_/g, ' ')} ·
        receipt <span className="mono num">#{run.receipt_seq}</span>
      </p>

      <div className="split">
        <div>
          <h3>Raw HR note</h3>
          {raw !== null ? (
            <HighlightViewer text={raw} spans={run.spans} label="Raw HR note with detected values highlighted" testId="run-raw" />
          ) : (
            <p className="muted" data-testid="run-raw-missing">
              Not retained. This note was typed in an earlier session; GuardFlow keeps raw text in memory only and stores the sanitized prompt plus its SHA-256.
            </p>
          )}
        </div>
        <div>
          <h3>Sanitized AI prompt</h3>
          <pre className="sanitized" data-testid="run-sanitized">{run.sanitized}</pre>
          <p className="hash mono">sha256 {run.sanitized_sha256.slice(0, 32)}… · {run.leaks} leaks after re-scan</p>
        </div>
      </div>

      <h3>Withheld from the AI</h3>
      <EgressList withheld={run.withheld} testId="run-egress" />

      {run.status === 'blocked_policy' && (
        <p className="banner banner-block" data-testid="run-blocked">
          Blocked before any model call. The prompt-injection gate matched: {run.injection.join(', ')}. Nothing was drafted and no tool ran.
        </p>
      )}
      {run.route && (
        <p className="banner banner-done" data-testid="run-no-ai">
          {run.route.rule}: {run.route.reason}
        </p>
      )}

      <JudgmentBoundary />

      {run.checklist.length > 0 && (
        <>
          <h3>AI draft: proposed checklist</h3>
          <ol className="checklist">
            {run.checklist.map((c) => (
              <li key={c.id}>
                {c.item} <span className="cite mono">{c.sop_id}</span> <span className="muted">· {c.owner}</span>
              </li>
            ))}
          </ol>
        </>
      )}

      {run.status === 'pending_human_approval' ? <DecisionForm run={run} notify={notify} /> : run.decision && <DecisionRecord d={run.decision} />}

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
  ['Compensation & leveling calibration', 'Pay, band, and level changes are decided by the HRBP Approver.'],
  ['ADA / medical accommodation outcome', 'The ADA interactive process happens between people, not a model.'],
  ['Direct HRIS / payroll writes', 'The AI layer holds no write scope. A named human performs every write.'],
];

function JudgmentBoundary() {
  return (
    <section className="boundary" aria-labelledby="boundary-title" data-testid="judgment-boundary">
      <h3 id="boundary-title">EU AI Act Art. 14 Human Judgment Boundary</h3>
      <p className="muted">These AI actions are switched off on purpose. The buttons exist so you can see what the model is not allowed to do.</p>
      <ul className="boundary-list">
        {BOUNDARY.map(([action, why], i) => (
          <li key={action}>
            <button type="button" className="btn btn-disabled" disabled aria-describedby={`boundary-why-${i}`}>
              AI: {action}
            </button>
            <p id={`boundary-why-${i}`} className="boundary-why">
              Human decision required under EU AI Act Art. 14. {why}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}

const DECISIONS: [HumanDecision['decision'], string][] = [
  ['approve', 'Approve'],
  ['request_edit', 'Request edit'],
  ['reject', 'Reject'],
];

function DecisionForm({ run, notify }: { run: WorkflowRun; notify: (m: string) => void }) {
  const [decision, setDecision] = useState<HumanDecision['decision'] | ''>('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!decision) {
      setErr('Choose Approve, Request edit, or Reject first.');
      return;
    }
    setBusy(true);
    setErr('');
    try {
      const r = await engine.decide(run.id, decision, notes);
      notify(`Decision recorded: ${r.decision?.decision.replace('_', ' ')} · receipt #${r.decision?.receipt_seq} appended with strict durability.`);
    } catch (ex) {
      setErr((ex as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="decision" onSubmit={submit} data-testid="decision-form">
      <fieldset className="fieldset">
        <legend>Your decision</legend>
        <div className="radio-row">
          {DECISIONS.map(([v, label]) => (
            <label key={v} className="radio">
              <input type="radio" name={`decision-${run.id}`} value={v} checked={decision === v} onChange={() => setDecision(v)} data-testid={`decision-${v}`} />
              <span>{label}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <label htmlFor="reviewer-notes" className="field-label">Reviewer notes (scanned before storage)</label>
      <textarea id="reviewer-notes" className="textarea" rows={3} value={notes} onInput={(e) => setNotes(e.currentTarget.value)} onChange={() => undefined} spellCheck={false} autoComplete="off" data-testid="reviewer-notes" />
      <p role="alert" className="alert-slot">{err}</p>
      <button type="submit" className="btn btn-primary" disabled={busy} data-testid="decision-submit">
        Record decision
      </button>
    </form>
  );
}

function DecisionRecord({ d }: { d: HumanDecision }) {
  return (
    <dl className="facts" data-testid="decision-record">
      <div>
        <dt>Human decision</dt>
        <dd data-testid="decision-value">{d.decision.replace('_', ' ')}</dd>
      </div>
      <div>
        <dt>Reviewer role</dt>
        <dd>{d.reviewer.replace(/_/g, ' ')}</dd>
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
  );
}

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
  return (
    <form className="composer" onSubmit={run} aria-labelledby="composer-title" data-testid="composer">
      <h2 id="composer-title">New HR request</h2>
      <label htmlFor="wf-title" className="field-label">Title</label>
      <input key={`t${key}`} id="wf-title" className="input" defaultValue={title} onInput={(e) => setTitle(e.currentTarget.value)} spellCheck={false} autoComplete="off" />
      <label htmlFor="wf-prompt" className="field-label">Workflow prompt</label>
      <textarea key={`p${key}`} id="wf-prompt" className="textarea" rows={5} defaultValue={text} onInput={(e) => setText(e.currentTarget.value)} spellCheck={false} autoComplete="off" data-testid="workflow-prompt" />
      <p className="verdict" aria-live="polite" data-testid="composer-preview" data-pending={pending ? 'true' : 'false'} data-scan-key={scan ? scanKey(scan.text) : ''}>
        {scan
          ? `${withheld} ${withheld === 1 ? 'value' : 'values'} will be withheld · ${scan.result.injection.length ? 'prompt-injection gate will block this' : scan.result.route ? `${scan.result.route.rule} answers this without AI` : 'goes to a human after drafting'}`
          : 'Scanning in the worker'}
      </p>
      <p role="alert" className="alert-slot">{error}</p>
      <button type="submit" className="btn btn-primary" disabled={busy} data-testid="workflow-run">
        Run governed workflow
      </button>
    </form>
  );
}
