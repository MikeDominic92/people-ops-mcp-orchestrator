import type { ComponentType, SVGProps } from 'react';
import type { DetailMode } from '../landing/preferences';
import type { ViewKey } from '../engine/types';
import { ArchIcon, DeskIcon, GridIcon, LabIcon, LedgerIcon } from './Icons';

/** label = accessible name; nav = visible rail label (always a substring of label); short = phone tab bar. */
export const VIEWS: {
  key: ViewKey;
  label: string;
  nav: string;
  short: string;
  plainLabel: string;
  plainNav: string;
  plainShort: string;
  Icon: ComponentType<SVGProps<SVGSVGElement>>;
}[] = [
  { key: 'workflows', label: 'Workflow Desk', nav: 'Desk', short: 'Desk', plainLabel: 'Workflow Desk', plainNav: 'Desk', plainShort: 'Desk', Icon: DeskIcon },
  { key: 'pii', label: 'PII Lab', nav: 'PII Lab', short: 'PII', plainLabel: 'Redaction Rules', plainNav: 'Redaction Rules', plainShort: 'Rules', Icon: LabIcon },
  { key: 'mcp', label: 'Tool Permissions Matrix', nav: 'Tool Permissions', short: 'Tools', plainLabel: 'AI Tool Controls', plainNav: 'AI Tool Controls', plainShort: 'Controls', Icon: GridIcon },
  { key: 'ledger', label: 'Audit Ledger', nav: 'Audit Ledger', short: 'Ledger', plainLabel: 'Approval Proof', plainNav: 'Approval Proof', plainShort: 'Proof', Icon: LedgerIcon },
  { key: 'architecture', label: 'Architecture', nav: 'Architecture', short: 'Arch', plainLabel: 'How It Works', plainNav: 'How It Works', plainShort: 'How', Icon: ArchIcon },
];

export interface RailBadge {
  value: string;
  tone: 'you' | 'blocked' | 'quiet';
  desc: string;
}

function SearchIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <circle cx="11" cy="11" r="7" />
      <path d="M20 20l-3.6-3.6" />
    </svg>
  );
}

function InboxIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M4 13l2.2-7.5A1.5 1.5 0 0 1 7.6 4.5h8.8a1.5 1.5 0 0 1 1.4 1L20 13" />
      <path d="M4 13h4.6a2 2 0 0 1 1.8 1.1l.4.8a1.3 1.3 0 0 0 2.4 0l.4-.8a2 2 0 0 1 1.8-1.1H20v5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-5Z" />
    </svg>
  );
}

function CollapseIcon({ collapsed }: { collapsed: boolean }) {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {collapsed ? (
        <>
          <path d="M7 6l5 6-5 6" />
          <path d="M13 6l5 6-5 6" />
        </>
      ) : (
        <>
          <path d="M11 6l-5 6 5 6" />
          <path d="M17 6l-5 6 5 6" />
        </>
      )}
    </svg>
  );
}

interface Props {
  view: ViewKey;
  onView: (v: ViewKey) => void;
  badges: Partial<Record<ViewKey, RailBadge>>;
  engineNote: string;
  detailMode?: DetailMode;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
  onOpenSearch?: () => void;
  onOpenInbox?: () => void;
  unreadCount?: number;
}

export function IconRail({
  view,
  onView,
  badges,
  engineNote,
  detailMode = 'less',
  collapsed = false,
  onToggleCollapse,
  onOpenSearch,
  onOpenInbox,
  unreadCount = 0,
}: Props) {
  const plain = detailMode === 'less';
  return (
    <nav className="rail" aria-label="Workspace views" data-testid="icon-rail" data-collapsed={collapsed ? 'true' : 'false'}>
      <div className="rail-top">
        <div className="rail-head">
          <p className="rail-eyebrow" aria-hidden="true">Workspace</p>
          {onToggleCollapse && (
            <button
              type="button"
              className="rail-collapse"
              onClick={onToggleCollapse}
              aria-expanded={!collapsed}
              aria-label={collapsed ? 'Open sidebar' : 'Close sidebar'}
              title={collapsed ? 'Open sidebar (Cmd/Ctrl+\\)' : 'Close sidebar (Cmd/Ctrl+\\)'}
              data-testid="rail-collapse"
            >
              <CollapseIcon collapsed={collapsed} />
            </button>
          )}
        </div>
        {(onOpenSearch || onOpenInbox) && (
          <div className="rail-utils" role="group" aria-label="Quick utilities">
            {onOpenSearch && (
              <button
                type="button"
                className="rail-util-btn"
                onClick={onOpenSearch}
                title="Quick search (Cmd/Ctrl+K)"
                data-testid="rail-search"
              >
                <SearchIcon />
                <span className="rail-label" aria-hidden="true">Search</span>
                <span className="sr-only">Quick search (Cmd/Ctrl+K)</span>
                <kbd className="rail-kbd" aria-hidden="true">⌘K</kbd>
              </button>
            )}
            {onOpenInbox && (
              <button
                type="button"
                className="rail-util-btn"
                onClick={onOpenInbox}
                title="Activity inbox (I)"
                data-testid="rail-inbox"
              >
                <InboxIcon />
                <span className="rail-label" aria-hidden="true">Inbox</span>
                <span className="sr-only">
                  {unreadCount > 0 ? `Activity inbox (${unreadCount} unread)` : 'Activity inbox'}
                </span>
                {unreadCount > 0 && (
                  <span className="rail-badge rail-badge-you num" aria-hidden="true" data-testid="rail-inbox-badge">
                    {unreadCount > 99 ? '99+' : unreadCount}
                  </span>
                )}
              </button>
            )}
          </div>
        )}
      </div>

      <ul>
        {VIEWS.map(({ key, label, nav, short, plainLabel, plainNav, plainShort, Icon }) => {
          const b = badges[key];
          const viewLabel = plain ? plainLabel : label;
          const viewNav = plain ? plainNav : nav;
          const viewShort = plain ? plainShort : short;
          return (
            <li key={key}>
              <button
                type="button"
                className="rail-btn"
                aria-current={view === key ? 'page' : undefined}
                aria-describedby={b ? `rail-desc-${key}` : undefined}
                onClick={() => onView(key)}
                data-testid={`nav-${key}`}
              >
                <Icon />
                <span className="rail-label" aria-hidden="true">{viewNav}</span>
                <span className="rail-short" aria-hidden="true">{viewShort}</span>
                <span className="sr-only">{viewLabel}</span>
                {b && (
                  <span className={`rail-badge rail-badge-${b.tone} num`} aria-hidden="true" data-testid={`badge-${key}`}>
                    {b.value}
                  </span>
                )}
              </button>
              {b && (
                <span id={`rail-desc-${key}`} hidden>
                  {b.desc}
                </span>
              )}
            </li>
          );
        })}
      </ul>

      <div className="rail-foot">
        <span className="rail-foot-dot" aria-hidden="true" />
        <span>{engineNote}</span>
      </div>
    </nav>
  );
}
