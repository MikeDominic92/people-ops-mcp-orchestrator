import { useCallback, useEffect, useState } from 'react';
import type { ViewKey } from '../engine/types';
import { CLAIMS } from './Claims';
import { Dialog } from './Dialog';
import { CheckIcon } from './Icons';

const STORAGE_KEY = 'guardflow:v1:walkthrough';

interface Step {
  id: string;
  text: string;
  action: string;
  view?: ViewKey;
  golden?: boolean;
}

const STEPS: Step[] = [
  {
    id: 'shield',
    text: 'Compare the sample HR note in your browser tab with the AI prompt. Check that the Social Security number and salary are hidden and the request awaits human approval.',
    action: 'Run the shield test',
    golden: true,
  },
  {
    id: 'pii',
    text: 'Enter the same sample SSN twice. The Web Worker PII Firewall replaces both copies with the same token so the AI can match them without seeing the number.',
    action: 'Open PII Lab',
    view: 'pii',
  },
  {
    id: 'mcp',
    text: 'Grant People Ops the update_comp_band tool. Review the outlined conflicts, then test the same role and tool. Only a person can change pay.',
    action: 'Open Tool Permissions',
    view: 'mcp',
  },
  {
    id: 'ledger',
    text: 'Select Simulate Tamper Test to alter receipt #2 in a copy. Then select Verify Chain Integrity to check the saved ledger.',
    action: 'Open Audit Ledger',
    view: 'ledger',
  },
  {
    id: 'architecture',
    text: `Follow a request from the Local Browser Tab through the Web Worker PII Firewall to the Human Approval Gate. Review the results of ${CLAIMS.total_cases} security tests.`,
    action: 'See how it fits together',
    view: 'architecture',
  },
];

const VALID_IDS = new Set(STEPS.map((s) => s.id));

function readCompleted(): string[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return [...new Set(parsed.filter((id): id is string => typeof id === 'string' && VALID_IDS.has(id)))];
  } catch {
    return [];
  }
}

function writeCompleted(ids: string[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(ids));
  } catch {
    /* storage unavailable */
  }
}

export function Walkthrough({ open, onClose, onGo, onGolden }: { open: boolean; onClose: () => void; onGo: (v: ViewKey) => void; onGolden: () => void }) {
  const [completed, setCompleted] = useState<string[]>(readCompleted);

  useEffect(() => {
    if (open) setCompleted(readCompleted());
  }, [open]);

  const markDone = useCallback((id: string) => {
    setCompleted((prev) => {
      if (prev.includes(id)) return prev;
      const next = [...prev, id];
      writeCompleted(next);
      return next;
    });
  }, []);

  const resetProgress = useCallback(() => {
    setCompleted([]);
    writeCompleted([]);
  }, []);

  const doneCount = completed.length;
  const pct = Math.round((doneCount / STEPS.length) * 100);

  return (
    <Dialog open={open} onClose={onClose} title="Test GuardFlow's HR safeguards" testId="walkthrough">
      <div className="walkthrough-progress" data-testid="walkthrough-progress">
        <div className="walkthrough-progress-head">
          <span className="walkthrough-progress-label num">
            {doneCount} of {STEPS.length} steps completed
          </span>
          {doneCount > 0 && (
            <button type="button" className="btn btn-quiet btn-small" onClick={resetProgress} data-testid="walkthrough-reset">
              Reset progress
            </button>
          )}
        </div>
        <div
          className="walkthrough-bar"
          role="progressbar"
          aria-valuenow={doneCount}
          aria-valuemin={0}
          aria-valuemax={STEPS.length}
          aria-label="Walkthrough steps completed"
        >
          <span className="walkthrough-bar-fill" style={{ width: `${pct}%` }} />
        </div>
      </div>

      <ol className="steps walkthrough-steps">
        {STEPS.map((s, idx) => {
          const done = completed.includes(s.id);
          return (
            <li key={s.id} className={`step-item${done ? ' is-done' : ''}`} data-step={s.id} data-completed={done ? 'true' : 'false'}>
              <span className="step-check" aria-hidden="true">
                {done ? <CheckIcon /> : idx + 1}
              </span>
              <div className="step-body">
                <p>
                  {done && <span className="sr-only">Completed: </span>}
                  {s.text}
                </p>
                <div className="step-actions">
                  <button
                    type="button"
                    className="btn btn-quiet"
                    onClick={() => {
                      markDone(s.id);
                      onClose();
                      if (s.golden) onGolden();
                      else if (s.view) onGo(s.view);
                    }}
                  >
                    {s.action}
                  </button>
                  {done && <span className="step-done-tag">Visited</span>}
                </div>
              </div>
            </li>
          );
        })}
      </ol>
      <p className="muted small">Your changes survive a reload. To restore the original demo, choose Reset Demo in Lab &amp; State.</p>
    </Dialog>
  );
}
