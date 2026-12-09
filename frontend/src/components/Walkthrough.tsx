import type { ViewKey } from '../engine/types';
import { Dialog } from './Dialog';

const STEPS: { text: string; action: string; view?: ViewKey; golden?: boolean }[] = [
  { text: 'Run a note with a fake SSN, salary, IBAN, and ADA detail through the full pipeline. Watch what reaches the AI prompt and what stays withheld.', action: 'Run the shield test', golden: true },
  { text: 'Type into the PII Firewall Lab. The Web Worker re-scans 150 ms after you stop typing and tokens stay stable for the same value.', action: 'Open PII Firewall Lab', view: 'pii' },
  { text: 'Grant a write tool to an AI-assist role in the RBAC grid. The cell turns invalid, the SoD alert names the rule, and the tool runner still refuses the write.', action: 'Open RBAC Permission Grid', view: 'mcp' },
  { text: 'Simulate a tamper on a sandbox copy of the chain, then verify the real chain in IndexedDB is untouched.', action: 'Open Receipt Ledger', view: 'ledger' },
  { text: 'Reload the page. Decisions, grid edits, and receipts are still here. Use Reset Demo in Lab & State to return to seed 20261207.', action: 'See how it fits together', view: 'architecture' },
];

export function Walkthrough({ open, onClose, onGo, onGolden }: { open: boolean; onClose: () => void; onGo: (v: ViewKey) => void; onGolden: () => void }) {
  return (
    <Dialog open={open} onClose={onClose} title="Guided Walkthrough" testId="walkthrough">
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
    </Dialog>
  );
}
