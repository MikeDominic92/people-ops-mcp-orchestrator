import type { WithheldClass } from '../engine/types';

/** Explicit human egress labels: every withheld class is named, never blanked or blurred. */
export function EgressList({ withheld, testId }: { withheld: WithheldClass[]; testId: string }) {
  if (!withheld.length) {
    return (
      <p className="muted" data-testid={testId}>
        No sensitive values detected, so the full text may reach the AI drafting step.
      </p>
    );
  }
  return (
    <ul className="egress" data-testid={testId}>
      {withheld.map((w) => (
        <li key={`${w.kind}:${w.rule ?? ''}`} data-kind={w.kind}>
          <span className={`chip ${w.kind === 'employee_id' ? 'chip-peer' : 'chip-withheld'}`}>{w.label}</span>
          <span className="egress-meta">
            <span className="num">{w.count}</span> {w.count === 1 ? 'value' : 'values'} as{' '}
            {w.tokens.map((t, i) => (
              <span key={t}>
                {i > 0 && ', '}
                <code className="token">{t}</code>
              </span>
            ))}
          </span>
        </li>
      ))}
    </ul>
  );
}
