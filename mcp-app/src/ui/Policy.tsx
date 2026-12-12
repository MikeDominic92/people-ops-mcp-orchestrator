import { useState } from 'react';
import { CircleCheck, CircleX, FlaskConical, RotateCcw, ShieldCheck, ChevronDown } from 'lucide-react';
import { cellKey, ROLES, TOOLS } from '@gf-engine/rbac';
import type { CellOverride, Role } from '@gf-engine/types';
import type { VerifyReport } from '@gf-engine/ledger';
import { checkPermission } from '../workspace';
import type { Desk } from './bridge';

const toolNames = {
  read_hris_profile: 'Read HR profile', draft_onboarding_checklist: 'Draft onboarding checklist',
  update_comp_band: 'Change compensation band', export_ada_record: 'Export ADA record',
  revoke_okta_session: 'Revoke Okta session',
};
const ruleNotes: Record<string, string> = {
  'SOD-01': 'Only an HRBP approver can hold write access.',
  'SOD-02': 'Drafters cannot change compensation bands.',
  'SOD-03': 'This role cannot export accommodation records.',
};

export function Permissions({ desk }: { desk: Desk }) {
  const [role, setRole] = useState<Role>('people_ops');
  const { state, disabled, change } = desk;
  return <>
    <div className="section-head"><h1>Tool Permissions</h1></div>
    <section className="panel permissions">
      <label htmlFor="role">Review as</label>
      <select id="role" value={role} onChange={e => {
        setRole(e.target.value as Role);
        desk.setNotice('');
      }}>
        {ROLES.map(r => <option key={r.id} value={r.id}>{r.label}</option>)}
      </select>
      <p>{ROLES.find(r => r.id === role)!.note}</p>
      <ul>{TOOLS.map(({ name: tool }) => {
        const result = checkPermission(state.overrides, role, tool);
        const status = !result.effective ? 'Denied' : result.mode === 'write' ? 'Human only'
          : result.verdict === 'PROPOSE_ONLY' ? 'Proposal only' : 'Read only';
        return <li key={tool}>
          <div><h2>{toolNames[tool]}</h2><code>{tool}</code>
            <small className={result.effective ? 'permitted' : 'danger'}>{status}</small>
          </div>
          <select aria-label={toolNames[tool]} disabled={disabled}
            value={state.overrides[cellKey(role, tool)] ?? 'inherit'}
            onChange={e => change({ name: 'gf_app_toggle_rbac_override', args: {
              role, tool, override: e.target.value as CellOverride | 'inherit', expected_revision: state.revision,
            } })}>
            <option value="inherit">Inherit</option><option value="grant">Grant</option><option value="revoke">Revoke</option>
          </select>
          {result.sod_conflicts.map(id => <small className="rule" key={id}><code>{id}</code> {ruleNotes[id]}</small>)}
        </li>;
      })}</ul>
    </section>
  </>;
}

export function Audit({ desk }: { desk: Desk }) {
  const [test, setTest] = useState<VerifyReport>();
  const [confirm, setConfirm] = useState(false);
  const { state, report, disabled } = desk;
  return <>
    <div className="section-head"><h1>Audit ledger</h1></div>
    <section className="panel audit">
      <h2>{report?.valid ? <><ShieldCheck className="permitted"/>Chain verified</> : 'Check receipt chain'}</h2>
      <p>{report?.verified} of {state.receipts.length} SHA-256 receipts verified</p>
      <div className="hash"><small>Head hash</small><code>{report?.head_hash}</code></div>
      <div className="buttons">
        <button disabled={disabled} className="primary" onClick={async () => setTest(await desk.audit(false))}>
          <ShieldCheck/>Verify chain</button>
        <button disabled={disabled} onClick={async () => setTest(await desk.audit(true))}>
          <FlaskConical/>Simulate tamper</button>
      </div>
      <div role="status">{test && <p className={test.valid ? 'sealed' : 'warning'}>
        {test.valid ? <><CircleCheck/>All {test.total} receipts verified.</> :
          <><CircleX/>{'target_seq' in test ? 'Simulation on a copy. ' : ''}First broken link at receipt #{test.first_broken_seq}.</>}
      </p>}</div>
    </section>
    <section className="panel timeline">
      <h2>Receipts</h2>
      {[...state.receipts].reverse().map(r => <details key={r.seq}>
        <summary><code>#{r.seq}</code>
          {r.action === 'workflow.decided' ? 'Decision recorded' : r.action === 'workflow.submitted' ? 'Note submitted' : 'Permission changed'}
          <ChevronDown size={18}/></summary>
        <div className="hash">
          <p>{r.ts} · {r.actor}</p>
          <code>{JSON.stringify(r.payload, null, 2)}</code>
          <small>Previous hash</small><code>{r.prev_hash}</code>
          <small>Receipt hash</small><code>{r.hash}</code>
        </div>
      </details>)}
    </section>
    {confirm ? <section className="panel">
      <h2>Reset the demo?</h2><p>This removes submitted notes, decisions and permission changes.</p>
      <div className="buttons">
        <button onClick={() => setConfirm(false)}>Cancel</button>
        <button className="danger" disabled={disabled} onClick={async () => {
          const next = await desk.change({ name: 'gf_app_reset_demo', args: { expected_revision: state.revision } });
          if (next) { setTest(undefined); setConfirm(false); }
        }}>Confirm reset</button>
      </div>
    </section> : <button className="quiet" disabled={disabled} onClick={() => setConfirm(true)}><RotateCcw/>Reset demo</button>}
  </>;
}
