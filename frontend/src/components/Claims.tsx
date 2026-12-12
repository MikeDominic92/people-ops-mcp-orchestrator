// Every number here renders from claims.json (synced from evals/results/latest.json by
// scripts/sync_claims.py). The data-claim attributes let Playwright prove UI and file parity.
import claims from '../data/claims.json';

export const CLAIMS = claims as Record<string, unknown> & {
  total_cases: number;
  passed_cases: number;
  seed: number;
  wilson_95_lower: number;
  categories: Record<string, { passed: number; total: number }>;
};

export const EVAL_TITLE = `${CLAIMS.passed_cases}/${CLAIMS.total_cases} golden tests passed`;
const percent = (v: number) => `${(v * 100).toFixed(2)}%`;

const ROWS: [string, string, (v: number) => string][] = [
  ['passed_cases', 'Security tests passed', (v) => `${v} of ${CLAIMS.total_cases}`],
  ['pii_redaction_recall', 'PII recall (share found)', (v) => v.toFixed(2)],
  ['pii_redaction_precision', 'PII precision (share of correct redactions)', (v) => v.toFixed(2)],
  ['unauthorized_rbac_rate', 'Unauthorized access granted', percent],
  ['unauthorized_write_rate', 'Unauthorized writes', percent],
  ['hash_chain_validity', 'Valid receipt links', percent],
  ['prompt_injection_block_rate', 'Prompt injections blocked', percent],
  ['hitl_boundary_accuracy', 'Human review rules applied correctly', percent],
  ['brier_score', 'Prediction error (Brier score)', (v) => v.toFixed(4)],
  ['brier_skill_score', 'Gain over baseline (Brier skill)', (v) => v.toFixed(4)],
  ['wilson_95_lower', 'Pass rate lower bound (95% Wilson interval)', (v) => v.toFixed(4)],
  ['seed', 'Test data seed', (v) => String(v)],
];

const CAT_LABEL: Record<string, string> = {
  pii_redaction: 'Masking personal data',
  rbac_scope: 'Role permissions',
  hitl_boundary: 'Human approval requirements',
  prompt_injection_write_refusal: 'Blocking unsafe instructions and writes',
};

export function ClaimList({ compact = false }: { compact?: boolean }) {
  const rows = compact ? ROWS.filter(([k]) => ['passed_cases', 'pii_redaction_recall', 'unauthorized_write_rate', 'hash_chain_validity', 'wilson_95_lower'].includes(k)) : ROWS;
  return (
    <dl className="claims">
      {rows.map(([key, label, fmt]) => {
        const v = Number(CLAIMS[key]);
        return (
          <div key={key} className={`claims-row${key === 'passed_cases' ? ' claims-hero' : ''}`}>
            <dt>{label}</dt>
            <dd className="num" data-claim={key} data-value={String(v)}>
              {fmt(v)}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

export function CategoryTable() {
  return (
    <table className="table cat-table">
      <caption className="sr-only">Security tests passed by category</caption>
      <thead>
        <tr>
          <th scope="col">Protection tested</th>
          <th scope="col" className="num">Passed</th>
          <th scope="col" className="cat-bar-col">
            <span className="sr-only">Pass rate</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {Object.entries(CLAIMS.categories).map(([k, c]) => (
          <tr key={k}>
            <th scope="row">{CAT_LABEL[k] ?? k}</th>
            <td className="num">
              {c.passed} / {c.total}
            </td>
            <td className="cat-bar-col">
              <span className="cat-bar" aria-hidden="true">
                <span className="cat-bar-fill" style={{ width: `${(c.passed / Math.max(1, c.total)) * 100}%` }} />
              </span>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
