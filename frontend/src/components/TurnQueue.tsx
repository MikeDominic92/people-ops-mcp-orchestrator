import { queueOrder, turnOf, TURN_LABEL } from '../engine/selectors';
import type { WorkflowRun } from '../engine/types';

export function TurnChip({ run }: { run: WorkflowRun }) {
  const t = turnOf(run.status);
  return (
    <span className={`chip chip-${t}`} data-turn={t}>
      {t === 'done' && run.status === 'no_ai_deterministic_rule' ? 'Done, no AI' : t === 'done' && run.status === 'rejected' ? 'Done, rejected' : TURN_LABEL[t]}
    </span>
  );
}

export function TurnQueue({ runs, selectedRunId, onOpen }: { runs: WorkflowRun[]; selectedRunId: string; onOpen: (id: string) => void }) {
  const ordered = queueOrder(runs);
  return (
    <aside className="queue" aria-labelledby="queue-title" data-testid="turn-queue">
      <h2 id="queue-title" className="queue-title">Needs your turn</h2>
      <p className="queue-note">
        Each item is reviewed on its own. There is no bulk approve: EU AI Act Art. 14 expects a person to oversee every decision.
      </p>
      <ol className="queue-list">
        {ordered.map((r) => (
          <li key={r.id}>
            <button
              type="button"
              className="queue-row"
              aria-current={selectedRunId === r.id ? 'true' : undefined}
              onClick={() => onOpen(r.id)}
              data-testid="queue-row"
              data-run={r.id}
              data-turn={turnOf(r.status)}
            >
              <TurnChip run={r} />
              <span className="queue-row-title">{r.title}</span>
              <span className="queue-row-meta mono">{r.id}</span>
            </button>
          </li>
        ))}
      </ol>
    </aside>
  );
}
