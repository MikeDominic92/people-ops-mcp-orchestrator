import type { ReactNode } from 'react';
import claims from '../data/claims.json';
import { percent } from '../components/Claims';
import { ChevronIcon } from '../components/Icons';

type NumericClaim = { [K in keyof typeof claims]: typeof claims[K] extends number ? K : never }[keyof typeof claims];

function value(key: NumericClaim, display?: ReactNode) {
  return <span data-claim={key} data-value={String(claims[key])}>{display ?? claims[key]}</span>;
}

function metric(label: string, key: Exclude<NumericClaim, 'seed' | 'total_cases' | 'passed_cases'>) {
  const n = claims[key];
  return (
    <div>
      <dt>{label}</dt>
      <dd>{value(key, key === 'wilson_95_lower' ? n.toFixed(4) : percent(n))}</dd>
    </div>
  );
}

export function ProofLedger() {
  return (
    <section id="scorecard" className="proof-ledger" aria-labelledby="proof-title">
      <h2 id="proof-title">Verified Security Benchmark ({claims.total_cases} Cases)</h2>
      <dl>
        <div>
          <dt>Evals passed</dt>
          <dd>{value('passed_cases')}/{value('total_cases')}</dd>
        </div>
        {metric('PII recall', 'pii_redaction_recall')}
        {metric('PII precision', 'pii_redaction_precision')}
        {metric('Unauthorized writes', 'unauthorized_write_rate')}
        {metric('Hash chain validity', 'hash_chain_validity')}
      </dl>
      <details>
        <summary>More test results <ChevronIcon /></summary>
        <dl>
          {metric('Unauthorized access', 'unauthorized_rbac_rate')}
          {metric('Prompt injections blocked', 'prompt_injection_block_rate')}
          {metric('Human review accuracy', 'hitl_boundary_accuracy')}
          {metric('95% Wilson lower', 'wilson_95_lower')}
        </dl>
      </details>
    </section>
  );
}
