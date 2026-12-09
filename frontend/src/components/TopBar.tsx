import { Moon, PlayCircle, RotateCcw, ShieldCheck, Sun } from 'lucide-react';
import type { EvalReport, Profile } from '../lib/types';

interface Props {
  profiles: Profile[];
  profileId: string;
  onProfile: (id: string) => void;
  theme: 'light' | 'dark';
  onTheme: () => void;
  evals: EvalReport | null;
  onOpenEvals: () => void;
  onOpenTour: () => void;
  onReset: () => void;
  resetting: boolean;
}

const COMPACT_OPTION: Record<string, string> = {
  'deepgram-people-ai-ops': 'Deepgram · People Ops',
  'zscaler-security-workflow-ai': 'Zscaler · SecOps',
  'gitlab-enterprise-ai-ops': 'GitLab · Enterprise AI',
  'motus-revops-automation': 'Motus · RevOps',
  'honeycomb-ai-ops-handoffs': 'Honeycomb · AI Ops',
};

export function TopBar(p: Props) {
  const evalLabel = p.evals ? `${p.evals.passed_cases}/${p.evals.total_cases}` : '50/50';
  const passing = p.evals ? p.evals.passed_cases === p.evals.total_cases && p.evals.thresholds_passed : true;
  return (
    <header className="surface-chrome sticky top-0 z-40" data-testid="top-bar">
      <div className="mx-auto max-w-[1440px] px-3 sm:px-6 py-2 flex flex-wrap items-center gap-x-2.5 gap-y-2">
        <a href="#main" className="flex items-center gap-2 min-w-0 mr-auto rounded-md no-underline text-ink" aria-label="GuardFlow, Internal Ops AI Control Plane">
          <span className="grid place-items-center size-9 rounded-[10px] bg-accent text-[var(--gf-on-accent)] shrink-0">
            <ShieldCheck size={20} strokeWidth={2.2} aria-hidden />
          </span>
          <span className="min-w-0 leading-tight">
            <span className="block font-semibold text-[15.5px] sm:text-[16px] tracking-tight">GuardFlow</span>
            <span className="hidden min-[440px]:block text-[11.5px] text-ink-2 truncate">Internal Ops AI Control Plane</span>
          </span>
        </a>

        <div className="order-3 lg:order-none w-full lg:w-auto flex items-center gap-2">
          <label htmlFor="profile-switcher" className="sr-only">
            Scenario preset
          </label>
          <select
            id="profile-switcher"
            data-testid="profile-switcher"
            className="field flex-1 min-w-0 lg:w-[250px] xl:w-[270px] font-medium text-[13.5px] sm:text-[14px]"
            value={p.profileId}
            onChange={(e) => p.onProfile(e.target.value)}
          >
            {p.profiles.map((pr) => (
              <option key={pr.id} value={pr.id}>
                {COMPACT_OPTION[pr.id] ?? `${pr.short_name} · ${pr.accent_label}`}
              </option>
            ))}
          </select>
          <button type="button" className="btn btn-icon md:hidden" onClick={p.onOpenTour} aria-label="Open 90-second guided tour" data-testid="tour-trigger-mobile">
            <PlayCircle size={18} aria-hidden />
          </button>
          <button type="button" className="btn btn-icon md:hidden" onClick={p.onReset} disabled={p.resetting} aria-label="Reset demo data" data-testid="reset-trigger-mobile">
            <RotateCcw size={18} aria-hidden className={p.resetting ? 'animate-spin' : ''} />
          </button>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            className={`btn !px-2.5 sm:!px-3.5 ${passing ? 'btn-pass' : 'btn-block'}`}
            onClick={p.onOpenEvals}
            data-testid="eval-drawer-trigger"
            aria-label={`Open eval status: ${evalLabel} ${passing ? 'pass' : 'fail'}`}
          >
            <span className="num font-semibold text-[13px]" data-testid="eval-badge">
              {evalLabel}
              <span className="hidden min-[380px]:inline"> {passing ? 'PASS' : 'FAIL'}</span>
            </span>
            <span className="hidden xl:inline text-[13px] font-medium">· Evals</span>
          </button>
          <button type="button" className="btn hidden md:inline-flex !px-3" onClick={p.onOpenTour} data-testid="tour-trigger">
            <PlayCircle size={16} aria-hidden /> 90s Tour
          </button>
          <button type="button" className="btn hidden md:inline-flex !px-3" onClick={p.onReset} disabled={p.resetting} data-testid="reset-trigger">
            <RotateCcw size={15} aria-hidden className={p.resetting ? 'animate-spin' : ''} /> Reset Demo
          </button>
          <button
            type="button"
            className="btn btn-icon"
            onClick={p.onTheme}
            data-testid="theme-toggle"
            aria-label={p.theme === 'dark' ? 'Switch to day theme' : 'Switch to night theme'}
            aria-pressed={p.theme === 'dark'}
          >
            {p.theme === 'dark' ? <Sun size={18} aria-hidden /> : <Moon size={18} aria-hidden />}
          </button>
        </div>
      </div>
    </header>
  );
}
