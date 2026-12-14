import { useMemo } from 'react';
import { filterAndSortRuns, formatRoleLabel, turnOf, TURN_LABEL, type QueueFilter, type QueueSort } from '../engine/selectors';
import type { Turn, WorkflowRun } from '../engine/types';
import type { DetailMode } from '../landing/preferences';
import { ChevronIcon } from './Icons';
import { renderNoWrapIds } from './Redaction';

export type QueueTurnGroup = 'all' | 'you' | 'waiting' | 'closed';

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

const FILTER_PILLS: { key: QueueTurnGroup; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'you', label: 'Your turn' },
  { key: 'waiting', label: 'Waiting' },
  { key: 'closed', label: 'Closed' },
];

const SORT_OPTIONS: { value: QueueSort; label: string }[] = [
  { value: 'priority', label: 'Priority' },
  { value: 'newest', label: 'Newest' },
  { value: 'oldest', label: 'Oldest' },
  { value: 'title', label: 'Title' },
];

export function applyQueueFilter(runs: WorkflowRun[], filter: QueueFilter, turnGroup: QueueTurnGroup): WorkflowRun[] {
  const base = filterAndSortRuns(runs, {
    query: filter.query,
    role: filter.role,
    sort: filter.sort ?? 'priority',
    turn: filter.turn ?? 'all',
  });
  if (filter.turn && filter.turn !== 'all') return base;
  if (turnGroup === 'you') return base.filter((r) => turnOf(r.status) === 'you');
  if (turnGroup === 'waiting') {
    return base.filter((r) => {
      const t = turnOf(r.status);
      return t === 'peer' || t === 'finance';
    });
  }
  if (turnGroup === 'closed') {
    return base.filter((r) => {
      const t = turnOf(r.status);
      return t === 'done' || t === 'blocked';
    });
  }
  return base;
}

interface Props {
  runs: WorkflowRun[];
  selectedRunId: string;
  onOpen: (id: string) => void;
  filter: QueueFilter;
  turnGroup: QueueTurnGroup;
  onFilterChange: (next: QueueFilter) => void;
  onTurnGroupChange: (next: QueueTurnGroup) => void;
  onClearFilters: () => void;
  onNewRequest?: () => void;
  detailMode?: DetailMode;
}

function QueueRowItem({
  run,
  selected,
  onOpen,
  detailMode,
}: {
  run: WorkflowRun;
  selected: boolean;
  onOpen: (id: string) => void;
  detailMode: DetailMode;
}) {
  const plain = detailMode === 'less';
  const count = run.withheld.reduce((n, w) => n + w.count, 0);
  const roleLabel = formatRoleLabel(run.actor_role);
  const countText =
    count > 0
      ? plain
        ? `${count} hidden`
        : `${count} tokenized`
      : plain
        ? 'No private values'
        : 'No PII detected';
  return (
    <li>
      <button
        type="button"
        className="queue-row"
        aria-current={selected ? 'true' : undefined}
        onClick={() => onOpen(run.id)}
        data-testid="queue-row"
        data-run={run.id}
        data-turn={turnOf(run.status)}
      >
        <span className="queue-row-top">
          <TurnChip run={run} />
          {!plain && <span className="queue-row-id mono">{run.id}</span>}
        </span>
        <span className="queue-row-title">{renderNoWrapIds(run.title)}</span>
        <span className="queue-row-meta">
          {countText} · {roleLabel}
        </span>
      </button>
    </li>
  );
}

export function TurnQueue({
  runs,
  selectedRunId,
  onOpen,
  filter,
  turnGroup,
  onFilterChange,
  onTurnGroupChange,
  onClearFilters,
  onNewRequest,
  detailMode = 'less',
}: Props) {
  const sort = filter.sort ?? 'priority';
  const ordered = useMemo(() => applyQueueFilter(runs, filter, turnGroup), [runs, filter, turnGroup]);
  const isFiltered = Boolean(
    filter.query?.trim() ||
    turnGroup !== 'all' ||
    (filter.turn && filter.turn !== 'all') ||
    (filter.role && filter.role !== 'all'),
  );

  const isPillActive = (key: QueueTurnGroup) => {
    if (filter.turn && filter.turn !== 'all') {
      if (key === 'you') return filter.turn === 'you';
      if (key === 'waiting') return filter.turn === 'peer' || filter.turn === 'finance';
      if (key === 'closed') return filter.turn === 'done' || filter.turn === 'blocked';
      return false;
    }
    return turnGroup === key;
  };

  return (
    <aside className="queue" aria-labelledby="queue-title" data-testid="turn-queue">
      <div className="queue-head">
        <div className="queue-head-meta">
          <h2 id="queue-title" className="queue-title">Case queue</h2>
          <span className="queue-total num" data-testid="queue-count">
            {isFiltered ? `${ordered.length} of ${runs.length}` : `${runs.length} ${runs.length === 1 ? 'case' : 'cases'}`}
          </span>
        </div>
        {onNewRequest && (
          <button
            type="button"
            className="btn btn-quiet btn-small queue-new-btn"
            onClick={onNewRequest}
            aria-label="New HR request"
            data-testid="queue-new-btn"
          >
            + New
          </button>
        )}
      </div>

      <div className="queue-toolbar" data-testid="queue-toolbar">
        <div className="queue-search-row">
          <label htmlFor="queue-search-input" className="sr-only">
            Search cases
          </label>
          <input
            id="queue-search-input"
            type="text"
            className="input queue-search-input"
            value={filter.query ?? ''}
            onChange={(e) => onFilterChange({ ...filter, query: e.target.value })}
            placeholder="Search cases..."
            autoComplete="off"
            data-testid="queue-search"
          />
          {filter.query && (
            <button
              type="button"
              className="btn btn-quiet btn-small queue-search-clear"
              onClick={() => onFilterChange({ ...filter, query: '' })}
              aria-label="Clear case search"
              data-testid="queue-search-clear"
            >
              Clear
            </button>
          )}
        </div>

        <div className="queue-filters" role="group" aria-label="Filter cases by turn" data-testid="queue-filters">
          {FILTER_PILLS.map((pill) => (
            <button
              key={pill.key}
              type="button"
              className="queue-filter-pill"
              aria-pressed={isPillActive(pill.key)}
              onClick={() => onTurnGroupChange(pill.key)}
              data-testid={`queue-filter-${pill.key}`}
            >
              {pill.label}
            </button>
          ))}
        </div>

        <div className="queue-sort-row">
          <label htmlFor="queue-sort-select" className="queue-sort-label">
            Sort
          </label>
          <div className="select-wrap queue-sort-wrap">
            <select
              id="queue-sort-select"
              className="select queue-sort-select"
              value={sort}
              onChange={(e) => onFilterChange({ ...filter, sort: e.target.value as QueueSort })}
              data-testid="queue-sort"
            >
              {SORT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            <ChevronIcon className="select-chevron" />
          </div>
          {isFiltered && (
            <button
              type="button"
              className="btn btn-quiet btn-small queue-reset-filter"
              onClick={onClearFilters}
              data-testid="queue-reset-filter"
            >
              Clear
            </button>
          )}
        </div>
      </div>

      {ordered.length === 0 ? (
        <div className="queue-empty" data-testid="queue-empty">
          <p className="queue-empty-title">{runs.length === 0 ? 'No cases in this scenario' : 'No matching cases'}</p>
          <p className="muted small">
            {runs.length === 0
              ? 'Submit a governed HR request to create the first case.'
              : 'Try a different keyword or clear the active queue filters.'}
          </p>
          {isFiltered ? (
            <button type="button" className="btn btn-quiet btn-small" onClick={onClearFilters} data-testid="queue-clear-filters">
              Clear filters
            </button>
          ) : (
            onNewRequest && (
              <button type="button" className="btn btn-primary btn-small" onClick={onNewRequest}>
                New HR request
              </button>
            )
          )}
        </div>
      ) : sort === 'priority' ? (
        LANES.map((lane) => {
          const items = ordered.filter((r) => lane.turns.includes(turnOf(r.status)));
          if (!items.length) return null;
          return (
            <section key={lane.id} className="lane-group" aria-labelledby={`lane-${lane.id}-title`}>
              <h3 id={`lane-${lane.id}-title`} className="lane-title">
                {lane.title} <span className="lane-count num">{items.length}</span>
              </h3>
              <ol className="queue-list">
                {items.map((r) => (
                  <QueueRowItem key={r.id} run={r} selected={selectedRunId === r.id} onOpen={onOpen} detailMode={detailMode} />
                ))}
              </ol>
            </section>
          );
        })
      ) : (
        <ol className="queue-list queue-list-flat">
          {ordered.map((r) => (
            <QueueRowItem key={r.id} run={r} selected={selectedRunId === r.id} onOpen={onOpen} detailMode={detailMode} />
          ))}
        </ol>
      )}

      <p className="queue-note">
        Review one case at a time. GuardFlow records a separate human decision for each case.
      </p>
    </aside>
  );
}
