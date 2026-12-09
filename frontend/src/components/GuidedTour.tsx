import { Dialog } from '@base-ui/react/dialog';
import { ArrowLeft, ArrowRight, Pause, Play, X } from 'lucide-react';
import { useEffect, useState } from 'react';

export type TabKey = 'workflows' | 'pii' | 'mcp' | 'ledger' | 'architecture';

const STEPS: { from: number; to: number; title: string; tab: TabKey; tabLabel: string; body: string }[] = [
  { from: 0, to: 20, title: 'State the AI-vs-human boundary', tab: 'workflows', tabLabel: 'Safe Workflow Desk', body: 'Load the Deepgram People preset. The AI Scope card lists what automation may draft; the Human Judgment card lists what only a person decides: compensation, accommodations, writes, and sign-off.' },
  { from: 20, to: 45, title: 'Strip PII before any prompt', tab: 'pii', tabLabel: 'Privacy Filter', body: 'Paste the synthetic onboarding note. The firewall tokenizes the fake SSN, salary, medical detail, address, and .invalid email live, then re-scans to prove 0 leaks remain and hashes the safe prompt.' },
  { from: 45, to: 70, title: 'Deny by RBAC, then approve into the ledger', tab: 'mcp', tabLabel: 'Tool Permissions', body: 'Switch to hiring_manager and invoke hris_read_onboarding_status: a deterministic 403 with a receipt hash. Switch back to People Ops, run the onboarding workflow, and approve it at the human gate.' },
  { from: 70, to: 90, title: 'Show the architecture and the proof', tab: 'architecture', tabLabel: 'How It Works', body: 'Walk the six control-plane stages, click a node to show its contract, and close on 50/50 security evals: 1.00 PII recall, 0.00 unauthorized writes, 1.00 hash-chain validity.' },
];

export function GuidedTour({ open, onOpenChange, onJump }: { open: boolean; onOpenChange: (o: boolean) => void; onJump: (t: TabKey) => void }) {
  const [step, setStep] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [running, setRunning] = useState(false);

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      setElapsed((e) => {
        const next = Math.min(90, e + 1);
        const idx = STEPS.findIndex((s) => next >= s.from && next < s.to);
        if (idx >= 0) setStep(idx);
        if (next >= 90) setRunning(false);
        return next;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [running]);

  const s = STEPS[step];
  return (
    <Dialog.Root open={open} onOpenChange={(o) => { onOpenChange(o); if (!o) setRunning(false); }}>
      <Dialog.Portal>
        <Dialog.Backdrop className="dialog-backdrop z-50" />
        <Dialog.Popup className="dialog-popup glass z-50" data-testid="guided-tour">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="meta-label">90-second guided tour</div>
              <Dialog.Title className="text-xl font-semibold mt-1">GuardFlow in four moves</Dialog.Title>
            </div>
            <Dialog.Close className="btn btn-icon btn-ghost" aria-label="Close tour">
              <X size={18} aria-hidden />
            </Dialog.Close>
          </div>
          <div className="mt-4 flex items-center gap-3">
            <div className="bar-track flex-1" role="progressbar" aria-valuemin={0} aria-valuemax={90} aria-valuenow={elapsed} aria-label="Tour time elapsed">
              <div className="bar-fill" style={{ width: `${(elapsed / 90) * 100}%` }} />
            </div>
            <span className="num mono text-[13px] text-ink-2 w-12 text-right">{elapsed}s</span>
            <button type="button" className="btn btn-icon" onClick={() => setRunning((r) => !r)} aria-label={running ? 'Pause timer' : 'Start 90-second timer'} data-testid="tour-timer">
              {running ? <Pause size={16} aria-hidden /> : <Play size={16} aria-hidden />}
            </button>
          </div>
          <ol className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-2" aria-label="Tour steps">
            {STEPS.map((st, i) => (
              <li key={st.title}>
                <button
                  type="button"
                  className={`btn w-full flex-col !items-start !gap-0 py-2 h-auto text-left ${i === step ? 'border-[var(--accent-primary)] bg-accent-soft' : ''}`}
                  onClick={() => { setStep(i); setElapsed(st.from); }}
                  aria-current={i === step ? 'step' : undefined}
                >
                  <span className="num mono text-[12px] text-ink-2">{st.from} to {st.to}s</span>
                  <span className="text-[13px] whitespace-normal">{st.tabLabel}</span>
                </button>
              </li>
            ))}
          </ol>
          <div className="mt-4 well p-4">
            <h3 className="font-semibold text-[16px]">{s.title}</h3>
            <Dialog.Description className="mt-1.5 text-[14px] text-ink-2">{s.body}</Dialog.Description>
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
            <div className="flex gap-2">
              <button type="button" className="btn btn-icon" onClick={() => setStep((x) => Math.max(0, x - 1))} disabled={step === 0} aria-label="Previous step">
                <ArrowLeft size={16} aria-hidden />
              </button>
              <button type="button" className="btn btn-icon" onClick={() => setStep((x) => Math.min(STEPS.length - 1, x + 1))} disabled={step === STEPS.length - 1} aria-label="Next step">
                <ArrowRight size={16} aria-hidden />
              </button>
            </div>
            <button type="button" className="btn btn-primary" onClick={() => { onJump(s.tab); onOpenChange(false); }} data-testid="tour-jump">
              Open {s.tabLabel} <ArrowRight size={16} aria-hidden />
            </button>
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
