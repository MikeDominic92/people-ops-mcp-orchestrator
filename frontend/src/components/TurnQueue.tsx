import { queueOrder, turnOf, TURN_LABEL } from '../engine/selectors';
import type { Turn, WorkflowRun } from '../engine/types';

export function TurnChip({ run }: { run: WorkflowRun }) {
  const t = turnOf(run.status);
  return (
    <span className={`chip chip-${t}`} data-turn={t}>
      <span className="chip-dot" aria-hidden="true" />
      {t === 'done' && run.status === 'no_ai_deterministic_rule' ? 'Done, no AI' : t === 'done' && run.status === 'rejected' ? 'Done, rejected' : TURN_LABEL[t]}
    </span>
  );
}

const LANES: { id: string; title: string; turns: Turn[] }[] = [
  { id: 'you', title: 'Your turn', turns: ['you'] },
  { id: 'waiting', title: 'Waiting on others', turns: ['peer', 'finance'] },
  { id: 'closed', title: 'Closed or blocked', turns: ['done', 'blocked'] },
];

export function TurnQueue({ runs, selectedRunId, onOpen }: { runs: WorkflowRun[]; selectedRunId: string; onOpen: (id: string) => void }) {
  const ordered = queueOrder(runs);
  return (
    <aside className="queue" aria-labelledby="queue-title" data-testid="turn-queue">
      <div className="queue-head">
        <h2 id="queue-title" className="queue-title">Case queue</h2>
        <span className="queue-total num">{runs.length} cases</span>
      </div>
      {LANES.map((lane) => {
        const items = ordered.filter((r) => lane.turns.includes(turnOf(r.status)));
        if (!items.length) return null;
        return (
          <section key={lane.id} className="lane-group" aria-labelledby={`lane-${lane.id}-title`}>
            <h3 id={`lane-${lane.id}-title`} className="lane-title">
              {lane.title} <span className="lane-count num">{items.length}</span>
            </h3>
            <ol className="queue-list">
              {items.map((r) => {
                const vaulted = r.withheld.reduce((n, w) => n + w.count, 0);
                return (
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
                      <span className="queue-row-top">
                        <TurnChip run={r} />
                        <span className="queue-row-id mono">{r.id}</span>
                      </span>
                      <span className="queue-row-title">{r.title}</span>
                      <span className="queue-row-meta">
                        {vaulted > 0 ? `${vaulted} ${vaulted === 1 ? 'value' : 'values'} vaulted` : 'No PII detected'} · {r.actor_role.replace(/_/g, ' ')}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </section>
        );
      })}
      <p className="queue-note">
        No bulk approve, by design. EU AI Act Art. 14 expects a person to oversee each decision.
      </p>
    </aside>
  );
}
