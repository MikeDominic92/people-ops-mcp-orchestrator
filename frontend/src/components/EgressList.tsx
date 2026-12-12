import type { WithheldClass } from '../engine/types';
import { categoryOf, TONE } from './Redaction';

/** Withheld-from-AI token cards. Every class is named in words, never blanked or blurred. */
export function EgressList({ withheld, testId, workEmail = false }: { withheld: WithheldClass[]; testId: string; workEmail?: boolean }) {
  if (!withheld.length) {
    return (
      <p className="egress-empty" data-testid={testId}>
        No sensitive values matched the active checks. The routing policy still applies.
      </p>
    );
  }
  return (
    <>
      <p className="muted small" style={{ marginBottom: 8 }}>
        Each token stands in for a private value. Repeated values share a token so a draft can refer to them without revealing them.
      </p>
      <ul className="egress" data-testid={testId} aria-label="Private values replaced with tokens">
        {withheld.map((w) => (
          <li key={`${w.kind}:${w.rule ?? ''}`} className={`egress-card tone-${TONE[w.kind]}`} data-kind={w.kind}>
            <div className="egress-top">
              <span className="egress-dot" aria-hidden="true" />
              <span className="egress-cat">{categoryOf(w)}</span>
              <span className="egress-count num">
                <span aria-hidden="true">×{w.count}</span>
                <span className="sr-only">
                  {w.count} {w.count === 1 ? 'value' : 'values'}
                </span>
              </span>
            </div>
            <p className="egress-label">{workEmail && w.kind === 'email' ? 'Work email withheld from AI' : w.label}</p>
            <div className="egress-tokens">
              {w.tokens.map((t) => (
                <code key={t} className={`token vault-token tone-${TONE[w.kind]}`}>
                  {t}
                </code>
              ))}
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
