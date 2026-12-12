import type { ViewKey } from '../engine/types';
import { CLAIMS } from './Claims';
import { Dialog } from './Dialog';

const STEPS: { text: string; action: string; view?: ViewKey; golden?: boolean }[] = [
  { text: 'Compare the sample HR note in your browser tab with the AI prompt. Check that the Social Security number and salary are hidden and the request awaits human approval.', action: 'Run the shield test', golden: true },
  { text: 'Enter the same sample SSN twice. The Web Worker PII Firewall replaces both copies with the same token so the AI can match them without seeing the number.', action: 'Open PII Lab', view: 'pii' },
  { text: 'Grant People Ops the update_comp_band tool. Review the outlined conflicts, then test the same role and tool. Only a person can change pay.', action: 'Open Tool Permissions', view: 'mcp' },
  { text: 'Select Simulate Tamper Test to alter receipt #2 in a copy. Then select Verify Chain Integrity to check the saved ledger.', action: 'Open Audit Ledger', view: 'ledger' },
  { text: `Follow a request from the Local Browser Tab through the Web Worker PII Firewall to the Human Approval Gate. Review the results of ${CLAIMS.total_cases} security tests.`, action: 'See how it fits together', view: 'architecture' },
];

export function Walkthrough({ open, onClose, onGo, onGolden }: { open: boolean; onClose: () => void; onGo: (v: ViewKey) => void; onGolden: () => void }) {
  return (
    <Dialog open={open} onClose={onClose} title="Test GuardFlow's HR safeguards" testId="walkthrough">
      <ol className="steps">
        {STEPS.map((s) => (
          <li key={s.action}>
            <p>{s.text}</p>
            <button
              type="button"
              className="btn btn-quiet"
              onClick={() => {
                onClose();
                if (s.golden) onGolden();
                else if (s.view) onGo(s.view);
              }}
            >
              {s.action}
            </button>
          </li>
        ))}
      </ol>
      <p className="muted small">Your changes survive a reload. To restore the original demo, choose Reset Demo in Lab &amp; State.</p>
    </Dialog>
  );
}
