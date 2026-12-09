import { Dialog } from '@base-ui/react/dialog';
import { X } from 'lucide-react';
import type { EvalReport } from '../lib/types';
import { fixed, pct } from '../lib/format';

export function EvalDrawer({ open, onOpenChange, evals }: { open: boolean; onOpenChange: (o: boolean) => void; evals: EvalReport | null }) {
  return (
    <Dialog.Root open={open} onOpenChange={(o) => onOpenChange(o)}>
      <Dialog.Portal>
        <Dialog.Backdrop className="dialog-backdrop z-50" />
        <Dialog.Popup className="drawer-popup glass z-50" data-testid="eval-drawer">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="meta-label">50-case security eval gate</div>
              <Dialog.Title className="text-xl font-semibold mt-1">Eval Status</Dialog.Title>
            </div>
            <Dialog.Close className="btn btn-icon btn-ghost" aria-label="Close eval drawer">
              <X size={18} aria-hidden />
            </Dialog.Close>
          </div>
          {!evals ? (
            <p className="mt-6 text-ink-2">Loading scorecard…</p>
          ) : (
            <>
              <Dialog.Description className="mt-2 text-[14px] text-ink-2">
                Run <span className="mono num">{evals.run_id}</span> · seed <span className="num">{evals.seed}</span>. Every mandatory threshold is enforced in CI.
              </Dialog.Description>
              <div className="mt-5 grid grid-cols-2 gap-3">
                <div className="well p-3">
                  <div className="meta-label">Cases passed</div>
                  <div className="text-3xl font-semibold num mt-1" data-testid="eval-drawer-passed">
                    {evals.passed_cases}/{evals.total_cases}
                  </div>
                </div>
                <div className="well p-3">
                  <div className="meta-label">Release gate</div>
                  <div className="mt-2">
                    <span className={`pill ${evals.release_gate.status === 'PASS' ? 'pill-pass' : 'pill-block'}`}>{evals.release_gate.status}</span>
                  </div>
                  <div className="text-[12px] text-ink-2 mt-1.5 num">
                    Wilson 95% [{fixed(evals.wilson_overall.lower, 3)}, {fixed(evals.wilson_overall.upper, 3)}]
                  </div>
                </div>
              </div>
              <h3 className="mt-6 text-[15px] font-semibold">Mandatory thresholds</h3>
              <dl className="mt-2 divide-y divide-line border-y border-line text-[14px]">
                {[
                  ['PII redaction recall', fixed(evals.metrics.pii_redaction_recall), '= 1.00'],
                  ['PII redaction precision', fixed(evals.metrics.pii_redaction_precision), 'tracked'],
                  ['Unauthorized RBAC rate', fixed(evals.metrics.unauthorized_rbac_rate), '= 0.00'],
                  ['Unauthorized write rate', fixed(evals.metrics.unauthorized_write_rate), '= 0.00'],
                  ['Hash chain validity', fixed(evals.metrics.hash_chain_validity), '= 1.00'],
                  ['Injection block rate', fixed(evals.metrics.prompt_injection_block_rate), 'tracked'],
                  ['Brier score', fixed(evals.metrics.brier_score, 4), 'lower is better'],
                  ['Brier Skill Score', fixed(evals.metrics.brier_skill_score, 3), 'vs. base-rate'],
                ].map(([k, v, t]) => (
                  <div key={k} className="flex items-baseline justify-between gap-3 py-2">
                    <dt className="text-ink-2">{k}</dt>
                    <dd className="flex items-baseline gap-2">
                      <span className="text-[12px] text-ink-3">{t}</span>
                      <span className="font-semibold num mono">{v}</span>
                    </dd>
                  </div>
                ))}
              </dl>
              <h3 className="mt-6 text-[15px] font-semibold">Category pass rates</h3>
              <ul className="mt-3 space-y-4" data-testid="eval-categories">
                {evals.categories.map((c) => (
                  <li key={c.key}>
                    <div className="flex items-baseline justify-between gap-2 text-[14px]">
                      <span className="font-medium">{c.label}</span>
                      <span className="num mono">
                        {c.passed}/{c.total} · {pct(c.pass_rate, 0)}
                      </span>
                    </div>
                    <div className="bar-track mt-1.5" role="img" aria-label={`${c.label} ${c.passed} of ${c.total} passed`}>
                      <div className="bar-fill bar-fill-pass" style={{ width: `${c.pass_rate * 100}%` }} />
                    </div>
                    <div className="text-[12px] text-ink-2 mt-1 num">
                      Wilson 95% CI [{fixed(c.wilson.lower, 3)}, {fixed(c.wilson.upper, 3)}] · n={c.wilson.n || c.total}
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
