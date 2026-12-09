import { CategoryTable, ClaimList } from './Claims';
import { Dialog } from './Dialog';

export function Scorecard({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog open={open} onClose={onClose} title="50/50 Eval Scorecard" testId="scorecard">
      <p>
        These figures come from the Python eval gate in <code>evals/run_eval.py</code>, which runs 50 golden cases against the
        real FastAPI services on a fresh SQLite database. The same numbers sit in <code>claims.json</code>, <code>golden/results.json</code>,
        and the README, and a pytest check fails if any copy drifts.
      </p>
      <ClaimList />
      <CategoryTable />
    </Dialog>
  );
}
