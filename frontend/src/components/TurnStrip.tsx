import { useLayoutEffect, useRef } from 'react';
import { followRoute } from '../router';
import { PROFILES } from '../engine/seedData';
import type { Turn } from '../engine/types';
import { ChevronIcon, Mark, MoonIcon, ShieldIcon, SunIcon } from './Icons';
import { UtilityPopover } from './UtilityPopover';

export type LaneCounts = Record<Turn, number>;

const LANES: { turn: Exclude<Turn, 'done'>; label: string; tone: string; hint: string }[] = [
  { turn: 'you', label: 'Your turn', tone: 'you', hint: 'waiting for your review and decision' },
  { turn: 'peer', label: 'Requester', tone: 'peer', hint: 'waiting for clarification from the requester' },
  { turn: 'finance', label: 'Finance', tone: 'finance', hint: 'waiting for Finance approval' },
  { turn: 'blocked', label: 'Blocked', tone: 'blocked', hint: 'blocked by policy before external AI routing' },
];

interface Props {
  status: string;
  counts: LaneCounts;
  onLane: (turn: Turn) => void;
  profileId: string;
  onProfile: (id: string) => void;
  theme: 'light' | 'dark';
  onTheme: () => void;
  onGolden: () => void;
  goldenBusy: boolean;
  onScorecard: () => void;
  onWalkthrough: () => void;
  notify: (msg: string) => void;
}

export function TurnStrip(p: Props) {
  const ref = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => document.documentElement.style.setProperty('--strip-h', `${Math.ceil(el.getBoundingClientRect().height)}px`));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <header ref={ref} className="strip" data-testid="turn-strip">
      <a className="strip-brand" href="/" onClick={followRoute} aria-label="GuardFlow Overview" title="Overview">
        <Mark />
        <span className="strip-name">GuardFlow</span>
        <span className="strip-tag" aria-hidden="true">People Desk</span>
      </a>
      <p className="sr-only" data-testid="turn-status" aria-live="polite">
        {p.status}
      </p>
      <div className="lanes" role="group" aria-label="Live queue status" data-testid="lane-pills">
        {LANES.map((l) => {
          const n = p.counts[l.turn];
          return (
            <button
              key={l.turn}
              type="button"
              className={`lane lane-${l.tone}`}
              onClick={() => p.onLane(l.turn)}
              disabled={n === 0}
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
        className="btn btn-primary strip-cta"
        onClick={p.onGolden}
        disabled={p.goldenBusy}
        title="See how tokens keep a new hire’s Social Security number and salary private during drafting."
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
        <UtilityPopover onScorecard={p.onScorecard} onWalkthrough={p.onWalkthrough} notify={p.notify} />
      </div>
    </header>
  );
}
