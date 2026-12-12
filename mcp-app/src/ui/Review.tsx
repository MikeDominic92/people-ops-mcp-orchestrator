import { useEffect, useState } from 'react';
import {
  ArrowRight, Check, ChevronDown, ChevronLeft, ChevronRight, CircleCheck, ClipboardList,
  FileText, LockKeyhole, MessageSquareText, ScanLine, ShieldCheck, X,
} from 'lucide-react';
import { detectInjection, type CoreScan } from '@gf-engine/pii-core';
import { CHECKLISTS, DEFAULT_PROFILE, GOLDEN_PATH_TEXT } from '@gf-engine/seedData';
import { NOTE_LIMIT, scanNote, TOKEN } from '../privacy';
import { REVIEWER, SIMULATION, type Workspace } from '../workspace';
import type { Desk } from './bridge';

const titles: Record<string, [string, string]> = {
  'wf-109': ['Day 1 onboarding', 'Review the equipment, identity and benefits checklist for a new hire.'],
  'wf-108': ['New hire intake', 'Check the intake record before sending it to People Ops for review.'],
  'wf-107': ['Accommodation follow-up', 'Review the confidential handoff for a workplace adjustment.'],
};
const labels: Record<string, string> = {
  SSN: 'Social Security number', EMPID: 'Employee ID', COMP: 'Compensation',
  EMAIL: 'Email', MED: 'Medical detail', PAN: 'Payment card', IBAN: 'Bank account',
  PHONE: 'Phone', ADDR: 'Address',
};
const outcomes = { approve: 'Approved', request_edit: 'Edits requested', reject: 'Rejected' };

function Vault({ tokens }: { tokens: string[] }) {
  const ordered = [...tokens].sort((a, b) => a.localeCompare(b));
  return <section className="vault">
    <h3><ShieldCheck size={19}/> Withheld from AI <span className="count">{tokens.length}</span></h3>
    {ordered.length ? <ul>{ordered.map((value, index) =>
      <li key={index}><span>{labels[value.split('_')[0]]}</span><code>{value}</code></li>)}</ul>
      : <p>No sensitive fields detected.</p>}
  </section>;
}

type Run = Workspace['workflows'][number];
export function Review({ desk, run, navigate, position }: {
  desk: Desk; run: Run; navigate: (step: number) => void; position: number;
}) {
  const { state, change, disabled } = desk;
  const [title, description] = titles[run.workflow_id] ??
    ['HR note review', 'Check the fields withheld from this intake. The original note was kept local.'];
  const decided = run.decision?.decision;
  const decide = (decision: keyof typeof outcomes) => change({ name: 'gf_app_decide_workflow',
    args: { decision, workflow_id: run.workflow_id, expected_revision: state.revision } });
  return <>
    <div className="section-head">
      <h1>Review queue</h1>
      <div className="pager">
        <span>{position + 1} of {state.workflows.length}</span>
        <button aria-label="Previous review" onClick={() => navigate(-1)}><ChevronLeft/></button>
        <button aria-label="Next review" onClick={() => navigate(1)}><ChevronRight/></button>
      </div>
    </div>
    <article className="panel case">
      <div className="case-meta">
        <span className={decided ? 'chip closed' : 'chip'}>{decided ? outcomes[decided] : 'Your turn'}</span>
        <code>{run.workflow_id.toUpperCase()}</code>
        <span>People Ops</span>
      </div>
      <h2>{title}</h2>
      <p>{description}</p>
      {run.workflow_id === 'wf-109' && <details key={run.workflow_id}>
        <summary><ClipboardList size={18}/>View checklist <ChevronDown size={16}/></summary>
        <ol>{CHECKLISTS[DEFAULT_PROFILE].map(([item, sop]) => <li key={sop}>{item} <code>{sop}</code></li>)}</ol>
      </details>}
      <Vault tokens={run.tokens}/>
      <div className="identity">
        <span aria-hidden="true">EV</span>
        <div><strong>{REVIEWER} (HRBP Approver)</strong><small>{SIMULATION}</small></div>
      </div>
      {decided ? <p role="status" className="sealed"><CircleCheck size={18}/>{outcomes[decided]} · Receipt recorded</p> :
        <div className="actions">
          <button disabled={disabled} className="primary" onClick={() => decide('approve')}><Check/>Approve</button>
          <button disabled={disabled} onClick={() => decide('request_edit')}><MessageSquareText/>Request edits</button>
          <button disabled={disabled} className="danger" onClick={() => decide('reject')}><X/>Reject</button>
        </div>}
    </article>
  </>;
}

export function Scanner({ desk, submitted }: { desk: Desk; submitted: (id: string) => void }) {
  const [note, setNote] = useState('');
  const [scan, setScan] = useState<CoreScan>();
  const [error, setError] = useState('');
  function edit(value: string) {
    setScan(undefined);
    setError('');
    setNote(value);
  }
  useEffect(() => {
    if (!note.trim()) return;
    let active = true;
    const timer = setTimeout(async () => {
      try {
        // scanNote runs the shared scanText and its leak check inside the iframe.
        const next = await scanNote(note);
        if (!active) return;
        if (detectInjection(note).length) setError('Possible instruction injection. Edit the note to continue.');
        else setScan(next);
      } catch {
        if (active) setError('Unable to verify this note locally. Nothing was sent.');
      }
    }, 100);
    return () => { active = false; clearTimeout(timer); };
  }, [note]);

  async function submit() {
    if (!scan || error) return;
    // Never forward free text, including undetected fragments of the sanitized preview.
    const sanitized = ['HR intake', ...scan.spans.map(s => s.token)].join(' ');
    const next = await desk.change({ name: 'gf_app_submit_note', args: { sanitized } });
    if (next) submitted(next.workflows.at(-1)!.workflow_id);
  }
  return <>
    <div className="section-head"><h1>Scan an HR note</h1></div>
    <section className="panel scanner">
      <div className="line">
        <label htmlFor="note">HR note</label>
        <button className="quiet" onClick={() => edit(GOLDEN_PATH_TEXT)}><FileText/>Use sample</button>
      </div>
      <textarea id="note" spellCheck={false} autoComplete="off" autoCorrect="off" value={note}
        placeholder="Paste a synthetic note to scan locally." maxLength={NOTE_LIMIT}
        rows={6} onChange={event => edit(event.target.value)}/>
      <small className="helper"><LockKeyhole size={15}/>Only tokens go to review. The text stays here.</small>
      <div className="result">
        <h2><ScanLine size={20}/> Local preview</h2>
        <div role="status">{error ? <p className="danger">{error}</p> : scan ? <>
          <p className="tokenized">{scan.sanitized.split(new RegExp(`(${TOKEN.source})`, 'g')).map((part, i) =>
            i % 2 ? <code key={i}>{part}</code> : part)}</p>
          <span className="sealed"><ShieldCheck size={18}/>{scan.spans.length} withheld · Re-scan passed</span>
        </> : <p>{note.trim() ? 'Checking sensitive fields...' : 'Tokens will replace detected fields here.'}</p>}</div>
      </div>
      <button className="primary" disabled={!scan || desk.disabled} onClick={submit}>Submit for review<ArrowRight/></button>
    </section>
  </>;
}
