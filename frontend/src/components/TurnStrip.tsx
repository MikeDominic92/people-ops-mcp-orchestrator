import { useLayoutEffect, useRef } from 'react';
import { PROFILES } from '../engine/seedData';
import { Mark, MoonIcon, SunIcon } from './Icons';
import { UtilityPopover } from './UtilityPopover';

interface Props {
  status: string;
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
      <div className="strip-brand">
        <Mark />
        <span className="strip-name">GuardFlow</span>
      </div>
      <p className="strip-status" data-testid="turn-status" aria-live="polite">
        {p.status}
      </p>
      <button type="button" className="btn btn-primary strip-cta" onClick={p.onGolden} disabled={p.goldenBusy} data-testid="golden-cta">
        Test Live SSN &amp; Salary Shield
      </button>
      <div className="strip-controls">
        <label className="sr-only" htmlFor="profile-select">Scenario preset</label>
        <select id="profile-select" className="select" value={p.profileId} onChange={(e) => p.onProfile(e.target.value)} data-testid="profile-select">
          {PROFILES.map((x) => (
            <option key={x.id} value={x.id}>
              {x.company_target || x.domain_archetype || x.name}
            </option>
          ))}
        </select>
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
