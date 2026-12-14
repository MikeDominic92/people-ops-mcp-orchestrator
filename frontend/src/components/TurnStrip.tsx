import { useLayoutEffect, useRef } from 'react';
import { followRoute } from '../router';
import { PROFILES } from '../engine/seedData';
import type { Turn } from '../engine/types';
import type { DetailMode } from '../landing/preferences';
import { ChevronIcon, Mark, MoonIcon, ShieldIcon, SunIcon } from './Icons';
import { UtilityPopover } from './UtilityPopover';

export type LaneCounts = Record<Turn, number>;

const LANES: { turn: Turn; label: string; tone: string; hint: string }[] = [
  { turn: 'you', label: 'Your turn', tone: 'you', hint: 'waiting for your review and decision' },
  { turn: 'peer', label: 'Requester', tone: 'peer', hint: 'waiting for clarification from the requester' },
  { turn: 'finance', label: 'Finance', tone: 'finance', hint: 'waiting for Finance approval' },
  { turn: 'blocked', label: 'Blocked', tone: 'blocked', hint: 'blocked by policy before external AI routing' },
  { turn: 'done', label: 'Closed', tone: 'done', hint: 'completed or approved cases' },
];

function SearchIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <circle cx="11" cy="11" r="7" />
      <path d="M20 20l-3.6-3.6" />
    </svg>
  );
}

function InboxIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M4 13l2.2-7.5A1.5 1.5 0 0 1 7.6 4.5h8.8a1.5 1.5 0 0 1 1.4 1L20 13" />
      <path d="M4 13h4.6a2 2 0 0 1 1.8 1.1l.4.8a1.3 1.3 0 0 0 2.4 0l.4-.8a2 2 0 0 1 1.8-1.1H20v5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-5Z" />
    </svg>
  );
}

function SidebarExpandIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M4 7h16M4 12h16M4 17h16" />
    </svg>
  );
}

interface Props {
  status: string;
  counts: LaneCounts;
  activeLane?: Turn | 'all';
  onLane: (turn: Turn) => void;
  profileId: string;
  onProfile: (id: string) => void;
  theme: 'light' | 'dark';
  onTheme: () => void;
  detailMode: DetailMode;
  onDetailMode: (mode: DetailMode) => void;
  onGolden: () => void;
  goldenBusy: boolean;
  onScorecard: () => void;
  onWalkthrough: () => void;
  onShortcuts?: () => void;
  onOpenSearch?: () => void;
  onOpenInbox?: () => void;
  unreadCount?: number;
  railCollapsed?: boolean;
  onToggleRail?: () => void;
  notify: (msg: string) => void;
}

export function TurnStrip(p: Props) {
  const ref = useRef<HTMLElement>(null);
  const unread = p.unreadCount ?? 0;

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => document.documentElement.style.setProperty('--strip-h', `${Math.ceil(el.getBoundingClientRect().height)}px`));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    <header ref={ref} className="strip" data-testid="turn-strip">
      <div className="strip-brand-slot">
        {p.railCollapsed && p.onToggleRail && (
          <button
            type="button"
            className="btn btn-icon strip-rail-open"
            onClick={p.onToggleRail}
            aria-label="Open sidebar"
            aria-expanded="false"
            title="Open sidebar (Cmd/Ctrl+\)"
            data-testid="rail-expand"
          >
            <SidebarExpandIcon />
          </button>
        )}
        <a className="strip-brand" href="/" onClick={followRoute} aria-label="GuardFlow Overview" title="Overview">
          <Mark />
          <span className="strip-name">GuardFlow</span>
          <span className="strip-tag" aria-hidden="true">People Desk</span>
        </a>
      </div>
      <p className="sr-only" data-testid="turn-status" aria-live="polite">
        {p.status}
      </p>
      <div className="lanes" role="group" aria-label="Live queue status" data-testid="lane-pills">
        {LANES.map((l) => {
          const n = p.counts[l.turn];
          const active = p.activeLane === l.turn;
          return (
            <button
              key={l.turn}
              type="button"
              className={`lane lane-${l.tone}`}
              onClick={() => p.onLane(l.turn)}
              disabled={n === 0}
              aria-pressed={active}
              data-active={active ? 'true' : 'false'}
              title={`${n} ${l.hint}`}
              data-testid={`lane-${l.turn}`}
              data-count={n}
            >
              {l.turn === 'blocked' ? <ShieldIcon className="lane-icon" /> : <span className="lane-dot" aria-hidden="true" />}
              <span className="lane-n num">{n}</span>
              <span className="lane-label">{l.label}</span>
            </button>
          );
        })}
      </div>
      <button
        type="button"
        className="btn btn-quiet strip-cta strip-cta-outline"
        onClick={p.onGolden}
        disabled={p.goldenBusy}
        title="See how GuardFlow hides a new hire’s Social Security number and salary during drafting."
        data-testid="golden-cta"
      >
        <ShieldIcon aria-hidden="true" />
        <span>Test Live SSN &amp; Salary Shield</span>
      </button>
      <div className="strip-controls">
        <div className="select-field">
          <label className="select-eyebrow" htmlFor="profile-select">
            Scenario
          </label>
          <div className="select-wrap">
            <select id="profile-select" className="select" value={p.profileId} onChange={(e) => p.onProfile(e.target.value)} data-testid="profile-select">
              {PROFILES.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.company_target || x.domain_archetype || x.name}
                </option>
              ))}
            </select>
            <ChevronIcon className="select-chevron" />
          </div>
        </div>
        <div className="detail-toggle" role="group" aria-label="Detail level" data-testid="detail-mode-toggle">
          <button
            type="button"
            className="detail-btn"
            aria-pressed={p.detailMode === 'less'}
            onClick={() => p.onDetailMode('less')}
            data-testid="detail-mode-less"
          >
            Less details
          </button>
          <button
            type="button"
            className="detail-btn"
            aria-pressed={p.detailMode === 'more'}
            onClick={() => p.onDetailMode('more')}
            data-testid="detail-mode-more"
          >
            More details
          </button>
        </div>
        {(p.onOpenSearch || p.onOpenInbox) && (
          <div className="strip-utils" role="group" aria-label="Search and activity">
            {p.onOpenSearch && (
              <button
                type="button"
                className="btn btn-quiet strip-util-btn strip-search-btn"
                onClick={p.onOpenSearch}
                title="Quick search (Cmd/Ctrl+K)"
                data-testid="strip-search"
              >
                <SearchIcon />
                <span className="strip-util-label" aria-hidden="true">Search</span>
                <span className="sr-only">Quick search (Cmd/Ctrl+K)</span>
              </button>
            )}
            {p.onOpenInbox && (
              <button
                type="button"
                className="btn btn-quiet strip-util-btn strip-inbox-btn"
                onClick={p.onOpenInbox}
                title="Activity inbox (I)"
                data-testid="strip-inbox"
              >
                <InboxIcon />
                <span className="strip-util-label" aria-hidden="true">Inbox</span>
                <span className="sr-only">
                  {unread > 0 ? `Activity inbox (${unread} unread)` : 'Activity inbox'}
                </span>
                {unread > 0 && (
                  <span className="strip-badge num" aria-hidden="true" data-testid="inbox-badge">
                    {unread > 99 ? '99+' : unread}
                  </span>
                )}
              </button>
            )}
          </div>
        )}
        <button
          type="button"
          className="btn btn-icon"
          onClick={p.onTheme}
          aria-label={p.theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          aria-pressed={p.theme === 'dark'}
          data-testid="theme-toggle"
        >
          {p.theme === 'dark' ? <SunIcon /> : <MoonIcon />}
        </button>
        {p.detailMode === 'more' && (
          <UtilityPopover onScorecard={p.onScorecard} onWalkthrough={p.onWalkthrough} onShortcuts={p.onShortcuts} notify={p.notify} />
        )}
      </div>
    </header>
  );
}
