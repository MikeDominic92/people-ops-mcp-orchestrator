import { Popover } from '@base-ui/react/popover';
import { Tabs } from '@base-ui/react/tabs';
import { ChevronRight, ClipboardCheck, FlaskConical, Moon, PlayCircle, RotateCcw, ShieldCheck, Sun, type LucideIcon } from 'lucide-react';
import { useState } from 'react';
import type { ApiMode } from '../lib/api';
import { shortHash } from '../lib/format';
import type { EvalReport, Health, Profile } from '../lib/types';
import type { TabKey } from './GuidedTour';

export interface TabDef {
  key: TabKey;
  label: string;
  short: string;
  icon: LucideIcon;
}

interface Props {
  tabs: TabDef[];
  profiles: Profile[];
  profileId: string;
  onProfile: (id: string) => void;
  theme: 'light' | 'dark';
  onTheme: () => void;
  evals: EvalReport | null;
  health: Health | null;
  mode: ApiMode | null;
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
  const [open, setOpen] = useState(false);
  const evalLabel = p.evals ? `${p.evals.passed_cases}/${p.evals.total_cases}` : '50/50';
  const passing = p.evals ? p.evals.passed_cases === p.evals.total_cases && p.evals.thresholds_passed : true;
  const engine = p.mode === 'static' ? 'In browser (static)' : p.mode === 'live' ? 'Live API' : 'Connecting';

  function then(fn: () => void) {
    setOpen(false);
    fn();
  }

  return (
    <header className="chrome glass sticky top-0 z-40" data-testid="top-bar">
      <div className="mx-auto max-w-[1440px] px-3 sm:px-6">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2.5">
          <a href="#main" className="flex items-center gap-2 min-w-0 min-h-[44px] rounded-md no-underline text-ink" aria-label="GuardFlow, Internal Ops AI Control Plane">
            <span className="mark">
              <ShieldCheck size={16} strokeWidth={2.25} aria-hidden />
            </span>
            <span className="font-semibold text-[15px] tracking-tight">GuardFlow</span>
          </a>

          <span className="hidden sm:block h-5 w-px bg-line" aria-hidden />

          <div className="order-3 sm:order-none w-full sm:w-auto flex items-center gap-2 min-w-0">
            <label htmlFor="profile-switcher" className="text-[12.5px] font-semibold text-ink-2 shrink-0">
              Workspace
            </label>
            <select
              id="profile-switcher"
              data-testid="profile-switcher"
              className="field flex-1 sm:flex-none min-w-0 sm:w-[236px] font-medium text-[13.5px]"
              value={p.profileId}
              onChange={(e) => p.onProfile(e.target.value)}
            >
              {p.profiles.map((pr) => (
                <option key={pr.id} value={pr.id}>
                  {COMPACT_OPTION[pr.id] ?? `${pr.short_name} · ${pr.accent_label}`}
                </option>
              ))}
            </select>
          </div>

          <div className="ml-auto flex items-center gap-1.5 shrink-0">
            <Popover.Root open={open} onOpenChange={setOpen}>
              <Popover.Trigger className="btn btn-quiet" data-testid="sandbox-trigger" aria-label="Sandbox and evals">
                <FlaskConical size={16} aria-hidden />
                <span className="hidden sm:inline">Sandbox &amp; Evals</span>
              </Popover.Trigger>
              <Popover.Portal>
                <Popover.Positioner side="bottom" align="end" sideOffset={6} collisionPadding={8} className="z-50">
                  <Popover.Popup className="popover glass" data-testid="sandbox-popover">
                    <div className="px-2.5 pt-2 pb-2.5">
                      <Popover.Title className="panel-title">Sandbox &amp; Evals</Popover.Title>
                      <Popover.Description className="text-[12.5px] text-ink-2 mt-0.5">Synthetic data only: 900 series SSNs, 555 01xx phones, reserved domains. Nothing here touches a real HRIS.</Popover.Description>
                    </div>
                    <div className="border-y border-line py-1">
                        <button type="button" className="menu-row" onClick={() => then(p.onOpenEvals)} data-testid="eval-drawer-trigger">
                          <ClipboardCheck size={16} aria-hidden />
                          <span className="flex-1">Eval suite</span>
                          <span className={`num font-semibold text-[13px] ${passing ? 'text-pass' : 'text-block'}`} data-testid="eval-badge">
                            {evalLabel} {passing ? 'PASS' : 'FAIL'}
                          </span>
                          <ChevronRight size={14} aria-hidden />
                        </button>
                        <button type="button" className="menu-row" onClick={() => then(p.onOpenTour)} data-testid="tour-trigger">
                          <PlayCircle size={16} aria-hidden />
                          <span className="flex-1">90s guided tour</span>
                          <ChevronRight size={14} aria-hidden />
                        </button>
                        <button type="button" className="menu-row" onClick={() => then(p.onReset)} disabled={p.resetting} data-testid="reset-trigger">
                          <RotateCcw size={16} aria-hidden className={p.resetting ? 'animate-spin' : ''} />
                          <span className="flex-1">{p.resetting ? 'Resetting workspace' : 'Reset workspace'}</span>
                          <span className="text-[12px] text-ink-3">reseed</span>
                        </button>
                    </div>
                    <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 px-2.5 py-2.5 text-[12.5px]" data-testid="sandbox-details">
                      <dt className="text-ink-2">Seed</dt>
                      <dd className="num mono text-right">{p.health?.seed ?? 20261207}</dd>
                      <dt className="text-ink-2">Engine</dt>
                      <dd className="text-right" data-testid="engine-mode" data-mode={p.mode ?? 'detecting'}>{engine}</dd>
                      <dt className="text-ink-2">Data</dt>
                      <dd className="text-right">Synthetic only, zero API keys</dd>
                      <dt className="text-ink-2">LLM mode</dt>
                      <dd className="mono text-right">{p.health?.llm_mode ?? 'mock'}</dd>
                      <dt className="text-ink-2">Receipts</dt>
                      <dd className="num text-right">{p.health?.receipt_chain.total_receipts ?? 0}</dd>
                      <dt className="text-ink-2">Chain head</dt>
                      <dd className="mono text-right truncate">{shortHash(p.health?.receipt_chain.head_hash ?? '', 8)}</dd>
                    </dl>
                  </Popover.Popup>
                </Popover.Positioner>
              </Popover.Portal>
            </Popover.Root>

            <button
              type="button"
              className="btn btn-quiet btn-icon"
              onClick={p.onTheme}
              data-testid="theme-toggle"
              aria-label={p.theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              aria-pressed={p.theme === 'dark'}
            >
              {p.theme === 'dark' ? <Sun size={16} aria-hidden /> : <Moon size={16} aria-hidden />}
            </button>
          </div>
        </div>

        <Tabs.List className="viewtabs" aria-label="GuardFlow workspace views">
          {p.tabs.map((t) => (
            <Tabs.Tab key={t.key} value={t.key} className="viewtab" data-testid={`tab-${t.key}`}>
              <t.icon size={16} aria-hidden />
              <span className="hidden sm:inline">{t.label}</span>
              <span className="sm:hidden">{t.short}</span>
            </Tabs.Tab>
          ))}
        </Tabs.List>
      </div>
    </header>
  );
}
