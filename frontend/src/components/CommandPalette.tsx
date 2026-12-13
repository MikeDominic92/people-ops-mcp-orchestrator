import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react';
import { PROFILES } from '../engine/seedData';
import { queueOrder, receiptFamilyOf, STATUS_LABEL, TURN_LABEL, turnOf } from '../engine/selectors';
import type { Profile, Receipt, ViewKey, WorkflowRun } from '../engine/types';
import type { DetailMode } from '../landing/preferences';
import { DeskIcon, LedgerIcon, ShieldIcon, SparkIcon } from './Icons';
import { VIEWS } from './IconRail';
import { TurnChip } from './TurnQueue';

type Scope = 'all' | 'cases' | 'receipts' | 'actions';

const SCOPES: { key: Scope; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'cases', label: 'Cases' },
  { key: 'receipts', label: 'Receipts' },
  { key: 'actions', label: 'Actions' },
];

const FOCUSABLE = ':is(button,input,select,textarea,a[href],[tabindex]):not(:disabled):not([tabindex="-1"])';

interface PaletteItem {
  id: string;
  scope: Exclude<Scope, 'all'>;
  kindLabel: string;
  title: string;
  subtitle: string;
  searchText: string;
  run?: WorkflowRun;
  receipt?: Receipt;
  profile?: Profile;
  detail?: string;
  actionLabel: string;
  execute: () => void;
}

function highlightMatch(text: string, query: string): ReactNode {
  const q = query.trim();
  if (!q) return text;
  const lower = text.toLowerCase();
  const idx = lower.indexOf(q.toLowerCase());
  if (idx < 0) return text;
  return (
    <>
      {text.slice(0, idx)}
      <mark className="cmdk-match">{text.slice(idx, idx + q.length)}</mark>
      {text.slice(idx + q.length)}
    </>
  );
}

function formatTs(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

interface Props {
  open: boolean;
  onClose: () => void;
  runs: WorkflowRun[];
  receipts: Receipt[];
  activeProfileId: string;
  theme: 'light' | 'dark';
  detailMode: DetailMode;
  railCollapsed: boolean;
  onOpenRun: (id: string) => void;
  onOpenReceipt: (seq: number) => void;
  onView: (v: ViewKey) => void;
  onProfile: (id: string) => void;
  onGolden: () => void;
  onNewRequest: () => void;
  onToggleTheme: () => void;
  onDetailMode: (mode: DetailMode) => void;
  onOpenInbox: () => void;
  onOpenWalkthrough: () => void;
  onOpenShortcuts: () => void;
  onToggleRail: () => void;
}

export function CommandPalette({
  open,
  onClose,
  runs,
  receipts,
  activeProfileId,
  theme,
  detailMode,
  railCollapsed,
  onOpenRun,
  onOpenReceipt,
  onView,
  onProfile,
  onGolden,
  onNewRequest,
  onToggleTheme,
  onDetailMode,
  onOpenInbox,
  onOpenWalkthrough,
  onOpenShortcuts,
  onToggleRail,
}: Props) {
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState<Scope>('all');
  const [activeIndex, setActiveIndex] = useState(0);
  const dialogRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const prevFocusRef = useRef<HTMLElement | null>(null);
  const restoreFocusRef = useRef(true);

  useEffect(() => {
    if (!open) return;
    restoreFocusRef.current = true;
    prevFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setQuery('');
    setScope('all');
    setActiveIndex(0);
    const raf = window.requestAnimationFrame(() => {
      inputRef.current?.focus({ preventScroll: true });
    });
    return () => {
      window.cancelAnimationFrame(raf);
      if (restoreFocusRef.current) prevFocusRef.current?.focus({ preventScroll: true });
    };
  }, [open]);

  const allItems = useMemo<PaletteItem[]>(() => {
    const items: PaletteItem[] = [];

    for (const run of queueOrder(runs)) {
      const turn = turnOf(run.status);
      const vaulted = run.withheld.reduce((n, w) => n + w.count, 0);
      items.push({
        id: `case:${run.id}`,
        scope: 'cases',
        kindLabel: 'Case',
        title: run.title,
        subtitle: `${run.id} · ${TURN_LABEL[turn]} · ${vaulted} vaulted`,
        searchText: `${run.id} ${run.title} ${run.status} ${STATUS_LABEL[run.status]} ${TURN_LABEL[turn]} ${run.actor_role} ${run.sanitized}`.toLowerCase(),
        run,
        actionLabel: 'Open case in Desk',
        execute: () => onOpenRun(run.id),
      });
    }

    const recentReceipts = [...receipts].reverse();
    for (const r of recentReceipts) {
      const family = receiptFamilyOf(r.action);
      items.push({
        id: `receipt:${r.seq}`,
        scope: 'receipts',
        kindLabel: 'Receipt',
        title: `Receipt #${r.seq}: ${r.action}`,
        subtitle: `${r.actor.replace(/_/g, ' ')} · ${formatTs(r.ts)} · ${r.hash.slice(0, 10)}`,
        searchText: `#${r.seq} ${r.seq} ${r.action} ${r.actor} ${family} ${r.hash} ${JSON.stringify(r.payload)}`.toLowerCase(),
        receipt: r,
        actionLabel: 'Inspect receipt in Audit Ledger',
        execute: () => onOpenReceipt(r.seq),
      });
    }

    for (const v of VIEWS) {
      const displayLabel = detailMode === 'less' ? v.plainLabel : v.label;
      items.push({
        id: `view:${v.key}`,
        scope: 'actions',
        kindLabel: 'View',
        title: displayLabel,
        subtitle: `Navigate to ${displayLabel}`,
        searchText: `view navigate open ${v.key} ${v.label} ${v.nav} ${v.plainLabel} ${v.plainNav} ${v.key === 'mcp' ? 'mcp rbac sod two-person' : ''} ${v.key === 'pii' ? 'pii redaction firewall' : ''} ${v.key === 'ledger' ? 'sha-256 audit ledger proof' : ''}`.toLowerCase(),
        detail: `Switch the workspace canvas directly to ${displayLabel}.`,
        actionLabel: `Open ${displayLabel}`,
        execute: () => onView(v.key),
      });
    }

    for (const p of PROFILES) {
      const label = p.company_target || p.domain_archetype || p.name;
      const isCurrent = p.id === activeProfileId;
      items.push({
        id: `profile:${p.id}`,
        scope: 'actions',
        kindLabel: 'Scenario',
        title: `Scenario: ${label}`,
        subtitle: isCurrent ? 'Active scenario' : p.tagline,
        searchText: `scenario profile switch ${p.id} ${p.name} ${p.company_target} ${p.domain_archetype} ${p.tagline}`.toLowerCase(),
        profile: p,
        actionLabel: isCurrent ? 'Keep active scenario' : 'Switch scenario',
        execute: () => onProfile(p.id),
      });
    }

    const actions: Omit<PaletteItem, 'scope' | 'kindLabel'>[] = [
      {
        id: 'action:golden',
        title: 'Run Live SSN & Salary Shield test',
        subtitle: 'Create a synthetic case with SSN, salary, IBAN, and ADA details masked locally',
        searchText: 'run shield test golden path ssn salary demo',
        detail: 'Runs the synthetic HR onboarding note through the Web Worker PII Firewall and focuses the new pending case.',
        actionLabel: 'Run shield test',
        execute: onGolden,
      },
      {
        id: 'action:new-request',
        title: 'New HR request',
        subtitle: 'Jump to Workflow Desk composer to submit a governed request',
        searchText: 'new hr request compose create workflow draft prompt',
        detail: 'Switches to Workflow Desk and focuses the live-scanning request composer.',
        actionLabel: 'Focus composer',
        execute: onNewRequest,
      },
      {
        id: 'action:detail-mode',
        title: detailMode === 'less' ? 'Switch to More details (technical proof)' : 'Switch to Less details (plain English)',
        subtitle: detailMode === 'less' ? 'Show PII Lab, MCP, SOD-03, and JSON Receipt Inspector' : 'Show plain HR labels for Redaction Rules, AI Tool Controls, and Approval Proof',
        searchText: 'detail mode less details more details plain english technical proof developer pii mcp sha-256 sod-03',
        detail: 'Switches all workspace labels between HR plain-English mode and technical proof mode.',
        actionLabel: detailMode === 'less' ? 'Show More details' : 'Show Less details',
        execute: () => onDetailMode(detailMode === 'less' ? 'more' : 'less'),
      },
      {
        id: 'action:theme',
        title: theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme',
        subtitle: `Current theme: ${theme === 'dark' ? 'Dark' : 'Light'}`,
        searchText: 'toggle theme light dark appearance mode color',
        detail: 'Switches immediately between Warm Oat light mode and Warm Charcoal dark mode.',
        actionLabel: 'Toggle theme',
        execute: onToggleTheme,
      },
      {
        id: 'action:inbox',
        title: 'Open Activity Inbox',
        subtitle: 'Inspect recent audit receipts and jump to cases (I)',
        searchText: 'open activity inbox notifications receipts feed events',
        detail: 'Opens the right side-peek drawer showing recent SHA-256 chained workspace receipts.',
        actionLabel: 'Open inbox',
        execute: onOpenInbox,
      },
      {
        id: 'action:walkthrough',
        title: 'Open Guided Walkthrough',
        subtitle: 'Review GuardFlow safeguards step by step',
        searchText: 'guided walkthrough tour onboarding steps help',
        detail: 'Opens the interactive safeguard checklist with saved step progress.',
        actionLabel: 'Open walkthrough',
        execute: onOpenWalkthrough,
      },
      {
        id: 'action:shortcuts',
        title: 'Keyboard shortcuts',
        subtitle: 'View all workspace shortcuts (?)',
        searchText: 'keyboard shortcuts hotkeys keys help cheat sheet',
        detail: 'Shows the keyboard navigation reference for search, sidebar, queue, and matrix controls.',
        actionLabel: 'Open shortcuts',
        execute: onOpenShortcuts,
      },
      {
        id: 'action:rail',
        title: railCollapsed ? 'Expand workspace sidebar' : 'Collapse workspace sidebar',
        subtitle: 'Toggle the left navigation rail (Cmd/Ctrl+\\)',
        searchText: 'toggle collapse expand sidebar navigation rail',
        detail: 'Collapses or expands the left workspace navigation rail to maximize reading space.',
        actionLabel: railCollapsed ? 'Expand sidebar' : 'Collapse sidebar',
        execute: onToggleRail,
      },
    ];

    for (const a of actions) {
      items.push({ ...a, scope: 'actions', kindLabel: 'Action' });
    }

    return items;
  }, [
    runs,
    receipts,
    activeProfileId,
    theme,
    detailMode,
    railCollapsed,
    onOpenRun,
    onOpenReceipt,
    onView,
    onProfile,
    onGolden,
    onNewRequest,
    onToggleTheme,
    onDetailMode,
    onOpenInbox,
    onOpenWalkthrough,
    onOpenShortcuts,
    onToggleRail,
  ]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const scoped = scope === 'all' ? allItems : allItems.filter((item) => item.scope === scope);
    if (!q) {
      if (scope === 'all') {
        const cases = scoped.filter((i) => i.scope === 'cases').slice(0, 8);
        const actions = scoped.filter((i) => i.scope === 'actions').slice(0, 12);
        const rec = scoped.filter((i) => i.scope === 'receipts').slice(0, 6);
        return [...cases, ...actions, ...rec];
      }
      return scoped.slice(0, 30);
    }
    return scoped.filter((item) => item.searchText.includes(q)).slice(0, 35);
  }, [allItems, query, scope]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, scope]);

  const safeIndex = results.length ? Math.min(activeIndex, results.length - 1) : -1;
  const activeItem = safeIndex >= 0 ? results[safeIndex] : null;

  useEffect(() => {
    if (!open || safeIndex < 0) return;
    const node = listRef.current?.querySelector<HTMLElement>(`[data-cmdk-index="${safeIndex}"]`);
    node?.scrollIntoView({ block: 'nearest' });
  }, [open, safeIndex]);

  const runItem = useCallback(
    (item: PaletteItem) => {
      restoreFocusRef.current = false;
      onClose();
      item.execute();
    },
    [onClose],
  );

  const handleKeyDown = useCallback(
    (e: ReactKeyboardEvent<HTMLDivElement>) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
        return;
      }
      if (e.key === 'ArrowDown') {
        if (!results.length) return;
        e.preventDefault();
        setActiveIndex((i) => (i + 1) % results.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        if (!results.length) return;
        e.preventDefault();
        setActiveIndex((i) => (i - 1 + results.length) % results.length);
        return;
      }
      if (e.key === 'Enter' && document.activeElement === inputRef.current) {
        if (activeItem) {
          e.preventDefault();
          runItem(activeItem);
        }
        return;
      }
      if (e.key === 'Tab' && dialogRef.current) {
        const nodes = Array.from(dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
          (n) => !n.hidden && !n.classList.contains('sr-only') && n.getAttribute('aria-hidden') !== 'true',
        );
        if (!nodes.length) return;
        const first = nodes[0];
        const last = nodes[nodes.length - 1];
        const active = document.activeElement as HTMLElement | null;
        if (e.shiftKey) {
          if (!active || active === first || !dialogRef.current.contains(active)) {
            e.preventDefault();
            last.focus({ preventScroll: true });
          }
        } else if (!active || active === last || !dialogRef.current.contains(active)) {
          e.preventDefault();
          first.focus({ preventScroll: true });
        }
      }
    },
    [onClose, results.length, activeItem, runItem],
  );

  if (!open) return null;

  return (
    <div
      className="cmdk-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onKeyDown={handleKeyDown}
    >
      <div
        ref={dialogRef}
        className="cmdk-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="Quick search"
        data-testid="command-palette"
      >
        <div className="cmdk-head">
          <div className="cmdk-search-row">
            <svg
              className="cmdk-search-icon"
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
              focusable="false"
            >
              <circle cx="11" cy="11" r="7" />
              <path d="M20 20l-3.6-3.6" />
            </svg>
            <label htmlFor="cmdk-input" className="sr-only">
              Search cases, receipts, views, scenarios, and actions
            </label>
            <input
              ref={inputRef}
              id="cmdk-input"
              type="text"
              className="input cmdk-input"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search cases, receipts, views, or actions..."
              autoComplete="off"
              spellCheck={false}
              data-testid="cmdk-input"
            />
            {query && (
              <button
                type="button"
                className="btn btn-quiet btn-small cmdk-clear"
                onClick={() => {
                  setQuery('');
                  inputRef.current?.focus();
                }}
                aria-label="Clear search query"
              >
                Clear
              </button>
            )}
            <button
              type="button"
              className="btn btn-quiet btn-small cmdk-close"
              onClick={onClose}
              aria-label="Close quick search"
              data-testid="cmdk-close"
            >
              Close
            </button>
          </div>
          <div className="cmdk-scopes" role="group" aria-label="Search scope" data-testid="cmdk-scopes">
            {SCOPES.map((s) => (
              <button
                key={s.key}
                type="button"
                className="cmdk-scope-btn"
                aria-pressed={scope === s.key}
                onClick={() => setScope(s.key)}
                data-testid={`cmdk-scope-${s.key}`}
              >
                {s.label}
              </button>
            ))}
            <span className="cmdk-count num muted" aria-live="polite">
              {results.length} {results.length === 1 ? 'result' : 'results'}
            </span>
          </div>
        </div>

        <div className="cmdk-body">
          <div className="cmdk-list-pane">
            {results.length === 0 ? (
              <div className="cmdk-empty" data-testid="cmdk-empty">
                <p>No matching results for &ldquo;{query}&rdquo;.</p>
                <button
                  type="button"
                  className="btn btn-quiet btn-small"
                  onClick={() => {
                    setQuery('');
                    setScope('all');
                    inputRef.current?.focus();
                  }}
                >
                  Clear search
                </button>
              </div>
            ) : (
              <ul ref={listRef} className="cmdk-results" aria-label="Search results" data-testid="cmdk-results">
                {results.map((item, idx) => {
                  const selected = idx === safeIndex;
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        className={`cmdk-item${selected ? ' is-active' : ''}`}
                        data-testid="cmdk-item"
                        data-cmdk-index={idx}
                        data-active={selected ? 'true' : 'false'}
                        onMouseEnter={() => setActiveIndex(idx)}
                        onFocus={() => setActiveIndex(idx)}
                        onClick={() => runItem(item)}
                      >
                        <span className="cmdk-item-top">
                          <span className={`cmdk-kind cmdk-kind-${item.scope}`}>
                            {item.scope === 'cases' ? (
                              <DeskIcon width={14} height={14} />
                            ) : item.scope === 'receipts' ? (
                              <LedgerIcon width={14} height={14} />
                            ) : (
                              <SparkIcon width={14} height={14} />
                            )}
                            {item.kindLabel}
                          </span>
                          <span className="cmdk-item-title">{highlightMatch(item.title, query)}</span>
                        </span>
                        <span className="cmdk-item-sub">{highlightMatch(item.subtitle, query)}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className="cmdk-preview" aria-label="Selected result preview" data-testid="cmdk-preview">
            {activeItem ? (
              <div className="cmdk-preview-card">
                <div className="cmdk-preview-head">
                  <span className={`cmdk-kind cmdk-kind-${activeItem.scope}`}>{activeItem.kindLabel}</span>
                  {activeItem.run && <TurnChip run={activeItem.run} />}
                </div>
                <h3 className="cmdk-preview-title">{activeItem.title}</h3>
                {activeItem.run && (
                  <>
                    <dl className="cmdk-preview-facts">
                      <div>
                        <dt>Case ID</dt>
                        <dd className="mono">{activeItem.run.id}</dd>
                      </div>
                      <div>
                        <dt>Requester role</dt>
                        <dd>{activeItem.run.actor_role.replace(/_/g, ' ')}</dd>
                      </div>
                      <div>
                        <dt>Receipt</dt>
                        <dd className="mono">#{activeItem.run.receipt_seq}</dd>
                      </div>
                      <div>
                        <dt>Values withheld</dt>
                        <dd className="num">{activeItem.run.withheld.reduce((n, w) => n + w.count, 0)}</dd>
                      </div>
                    </dl>
                    <p className="cmdk-preview-label">Sanitized prompt snippet</p>
                    <p className="cmdk-preview-snippet mono">
                      {activeItem.run.sanitized.slice(0, 220) || '(Empty prompt)'}
                      {activeItem.run.sanitized.length > 220 ? '...' : ''}
                    </p>
                  </>
                )}
                {activeItem.receipt && (
                  <>
                    <dl className="cmdk-preview-facts">
                      <div>
                        <dt>Sequence</dt>
                        <dd className="mono">#{activeItem.receipt.seq}</dd>
                      </div>
                      <div>
                        <dt>Actor</dt>
                        <dd>{activeItem.receipt.actor.replace(/_/g, ' ')}</dd>
                      </div>
                      <div>
                        <dt>Timestamp</dt>
                        <dd>{formatTs(activeItem.receipt.ts)}</dd>
                      </div>
                      <div>
                        <dt>SHA-256</dt>
                        <dd className="mono">{activeItem.receipt.hash.slice(0, 18)}...</dd>
                      </div>
                    </dl>
                    <p className="cmdk-preview-label">Payload</p>
                    <pre className="cmdk-preview-code mono">
                      {JSON.stringify(activeItem.receipt.payload, null, 2)}
                    </pre>
                  </>
                )}
                {activeItem.profile && (
                  <>
                    <p className="cmdk-preview-text">{activeItem.profile.tagline}</p>
                    <dl className="cmdk-preview-facts">
                      <div>
                        <dt>Domain</dt>
                        <dd>{activeItem.profile.domain_archetype}</dd>
                      </div>
                      <div>
                        <dt>Default role</dt>
                        <dd>{activeItem.profile.default_role.replace(/_/g, ' ')}</dd>
                      </div>
                    </dl>
                  </>
                )}
                {activeItem.detail && <p className="cmdk-preview-text">{activeItem.detail}</p>}
                <div className="cmdk-preview-foot">
                  <button
                    type="button"
                    className="btn btn-primary btn-small cmdk-preview-open"
                    onClick={() => runItem(activeItem)}
                  >
                    <ShieldIcon aria-hidden="true" />
                    <span>{activeItem.actionLabel}</span>
                  </button>
                </div>
              </div>
            ) : (
              <p className="muted small">Select a case, receipt, or workspace action to inspect details.</p>
            )}
          </div>
        </div>

        <div className="cmdk-footer" aria-hidden="true">
          <span><kbd className="kbd">Up/Down</kbd> Select</span>
          <span>·</span>
          <span><kbd className="kbd">Enter</kbd> Open</span>
          <span>·</span>
          <span><kbd className="kbd">Esc</kbd> Close</span>
        </div>
      </div>
    </div>
  );
}
