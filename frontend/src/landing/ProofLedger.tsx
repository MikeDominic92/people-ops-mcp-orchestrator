import type { ReactNode } from 'react';
import claims from '../data/claims.json';
import { ChevronIcon } from '../components/Icons';

type NumericClaim = { [K in keyof typeof claims]: typeof claims[K] extends number ? K : never }[keyof typeof claims];

function value(key: NumericClaim, display?: ReactNode) {
  return <span data-claim={key} data-value={String(claims[key])}>{display ?? claims[key]}</span>;
}

function metric(label: string, key: NumericClaim, digits = 2, percent = false) {
  const n = claims[key];
  return (
    <div>
      <dt>{label}</dt>
      <dd>{value(key, percent ? `${(100 * n).toFixed(digits)}%` : n.toFixed(digits))}</dd>
    </div>
  );
}

export function ProofLedger() {
  return (
    <section id="scorecard" className="proof-ledger" aria-labelledby="proof-title">
      <h2 id="proof-title">Verified on synthetic cases</h2>
      <dl>
        <div>
          <dt>Evals passed</dt>
          <dd>{value('passed_cases')}/{value('total_cases')}</dd>
        </div>
        {metric('PII recall', 'pii_redaction_recall')}
        {metric('PII precision', 'pii_redaction_precision')}
        {metric('Unauthorized writes', 'unauthorized_write_rate', 2, true)}
        {metric('Hash chain validity', 'hash_chain_validity')}
        {metric('95% Wilson lower', 'wilson_95_lower', 4)}
        {metric('Brier Skill Score', 'brier_skill_score', 4)}
        {metric('Synthetic seed', 'seed', 0)}
      </dl>
      <details>
        <summary>More test results <ChevronIcon /></summary>
        <dl>
          {metric('Unauthorized access', 'unauthorized_rbac_rate', 2, true)}
          {metric('Prompt injections blocked', 'prompt_injection_block_rate', 2, true)}
          {metric('Human review accuracy', 'hitl_boundary_accuracy')}
          {metric('Brier score', 'brier_score', 4)}
        </dl>
      </details>
    </section>
  );
}
