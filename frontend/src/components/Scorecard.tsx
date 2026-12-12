import { CategoryTable, ClaimList, EVAL_TITLE } from './Claims';
import { Dialog } from './Dialog';

export function Scorecard({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog open={open} onClose={onClose} title={EVAL_TITLE} testId="scorecard">
      <p>
        Each golden test compares GuardFlow's response to the expected outcome for a synthetic HR case.
        PII recall measures how much personal information the firewall found. Unauthorized writes measure how often a
        prohibited change went through.
      </p>
      <ClaimList />
      <CategoryTable />
      <p className="muted small">These results come from <code>claims.json</code> and cover the test cases only.</p>
    </Dialog>
  );
}
