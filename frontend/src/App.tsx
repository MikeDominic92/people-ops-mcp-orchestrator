import { Tabs } from '@base-ui/react/tabs';
import { Fingerprint, GitBranch, KeyRound, Network, ScrollText, Workflow } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { EvalDrawer } from './components/EvalDrawer';
import { GuidedTour, type TabKey } from './components/GuidedTour';
import { TopBar } from './components/TopBar';
import { api, detectMode, onModeChange, type ApiMode } from './lib/api';
import { shortHash } from './lib/format';
import { DEFAULT_PROFILE, PRESETS } from './lib/presets';
import type { EvalReport, Health, Profile, WorkflowsResponse } from './lib/types';
import { ArchitectureView } from './views/ArchitectureView';
import { LedgerView } from './views/LedgerView';
import { McpView } from './views/McpView';
import { PiiView } from './views/PiiView';
import { WorkflowsView } from './views/WorkflowsView';

const TABS: { key: TabKey; label: string; short: string; icon: typeof Workflow }[] = [
  { key: 'workflows', label: 'Workflow Studio', short: 'Workflows', icon: Workflow },
  { key: 'pii', label: 'PII Firewall', short: 'PII', icon: Fingerprint },
  { key: 'mcp', label: 'MCP & RBAC', short: 'RBAC', icon: KeyRound },
  { key: 'ledger', label: 'Trace & Ledger', short: 'Ledger', icon: ScrollText },
  { key: 'architecture', label: 'Architecture & Proof', short: 'Architecture', icon: Network },
];

function initialTheme(): 'light' | 'dark' {
  const attr = document.documentElement.getAttribute('data-theme');
  return attr === 'dark' ? 'dark' : 'light';
}

function initialProfile(): string {
  const q = new URLSearchParams(window.location.search).get('profile');
  return q && PRESETS.some((p) => p.id === q) ? q : DEFAULT_PROFILE;
}

function initialTab(): TabKey {
  const t = new URLSearchParams(window.location.search).get('tab');
  return TABS.some((x) => x.key === t) ? (t as TabKey) : 'workflows';
}

export function App() {
  const [theme, setTheme] = useState<'light' | 'dark'>(initialTheme);
  const [profiles, setProfiles] = useState<Profile[]>(PRESETS);
  const [profileId, setProfileId] = useState<string>(initialProfile);
  const [tab, setTab] = useState<TabKey>(initialTab);
  const [mode, setMode] = useState<ApiMode | null>(null);
  const [health, setHealth] = useState<Health | null>(null);
  const [evals, setEvals] = useState<EvalReport | null>(null);
  const [data, setData] = useState<WorkflowsResponse | null>(null);
  const [selectedRunId, setSelectedRunId] = useState<string>('');
  const [version, setVersion] = useState(0);
  const [toast, setToast] = useState<string>('');
  const [evalOpen, setEvalOpen] = useState(false);
  const [tourOpen, setTourOpen] = useState(false);
  const [resetting, setResetting] = useState(false);
  const toastTimer = useRef<number | undefined>(undefined);

  const profile = useMemo(() => profiles.find((p) => p.id === profileId) ?? profiles[0] ?? PRESETS[0], [profiles, profileId]);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(''), 3200);
  }, []);

  const bump = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      localStorage.setItem('guardflow-theme', theme);
    } catch {
      /* storage unavailable */
    }
  }, [theme]);

  useEffect(() => {
    const off = onModeChange(setMode);
    detectMode().then(setMode);
    api.profiles().then((r) => {
      if (r.profiles.length) setProfiles(r.profiles);
    }).catch(() => undefined);
    return () => {
      off();
    };
  }, []);

  useEffect(() => {
    api.health().then(setHealth).catch(() => undefined);
    api.evals().then(setEvals).catch(() => undefined);
  }, [version]);

  useEffect(() => {
    let alive = true;
    api.workflows(profileId).then((r) => {
      if (!alive) return;
      setData(r);
      setSelectedRunId((cur) => (r.runs.some((x) => x.workflow_id === cur) ? cur : (r.runs.find((x) => x.status === 'pending_human_approval') ?? r.runs[0])?.workflow_id ?? ''));
    }).catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [profileId, version]);

  const switchProfile = useCallback((id: string) => {
    setProfileId(id);
    const url = new URL(window.location.href);
    url.searchParams.set('profile', id);
    window.history.replaceState(null, '', url);
  }, []);

  const reset = useCallback(async () => {
    setResetting(true);
    try {
      const r = await api.reset();
      setSelectedRunId('');
      bump();
      notify(`Demo data reset · seed ${r.seed} · ${r.counts.workflow_runs} runs · ${r.counts.receipts} receipts · chain ${r.receipt_chain_valid ? 'valid' : 'INVALID'}`);
    } catch (e) {
      notify(`Reset failed: ${(e as Error).message}`);
    } finally {
      setResetting(false);
    }
  }, [bump, notify]);

  return (
    <div className="min-h-dvh flex flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[70] btn">
        Skip to content
      </a>
      <TopBar
        profiles={profiles}
        profileId={profileId}
        onProfile={switchProfile}
        theme={theme}
        onTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
        evals={evals}
        onOpenEvals={() => setEvalOpen(true)}
        onOpenTour={() => setTourOpen(true)}
        onReset={reset}
        resetting={resetting}
      />

      <main id="main" className="flex-1 mx-auto w-full max-w-[1440px] px-3 sm:px-6 pt-5 pb-10 min-w-0" data-testid="app-main" data-profile={profileId}>
        <section className="mb-5 flex flex-wrap items-end justify-between gap-3" aria-labelledby="profile-heading">
          <div className="min-w-0 max-w-3xl">
            <div className="flex flex-wrap items-center gap-2 mb-1.5">
              <span className="pill pill-accent" data-testid="active-profile-pill">{profile.accent_label}</span>
              <span className="text-[13px] text-ink-2">Deterministic Seed 20261207 · {profile.domain_archetype}</span>
            </div>
            <h1 id="profile-heading" className="text-[22px] sm:text-[28px] font-semibold leading-tight" data-testid="profile-name">
              {profile.name}
            </h1>
            <p className="mt-1 text-[15px] text-ink-2">{profile.tagline}</p>
          </div>
        </section>

        <Tabs.Root value={tab} onValueChange={(v) => setTab(v as TabKey)}>
          <div className="card p-1.5 mb-5">
            <Tabs.List className="tabs-list" aria-label="GuardFlow workspace views">
              {TABS.map((t) => (
                <Tabs.Tab key={t.key} value={t.key} className="tab" data-testid={`tab-${t.key}`}>
                  <t.icon size={17} aria-hidden />
                  <span className="hidden sm:inline">{t.label}</span>
                  <span className="sm:hidden">{t.short}</span>
                </Tabs.Tab>
              ))}
            </Tabs.List>
          </div>

          <Tabs.Panel value="workflows" data-testid="panel-workflows">
            <WorkflowsView profile={profile} data={data} evals={evals} selectedRunId={selectedRunId} onSelectRun={setSelectedRunId} onChanged={bump} notify={notify} />
          </Tabs.Panel>
          <Tabs.Panel value="pii" data-testid="panel-pii">
            <PiiView profile={profile} />
          </Tabs.Panel>
          <Tabs.Panel value="mcp" data-testid="panel-mcp">
            <McpView profile={profile} version={version} onChanged={bump} />
          </Tabs.Panel>
          <Tabs.Panel value="ledger" data-testid="panel-ledger">
            <LedgerView profile={profile} data={data} evals={evals} selectedRunId={selectedRunId} onSelectRun={setSelectedRunId} version={version} />
          </Tabs.Panel>
          <Tabs.Panel value="architecture" data-testid="panel-architecture">
            <ArchitectureView evals={evals} health={health} theme={theme} />
          </Tabs.Panel>
        </Tabs.Root>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto max-w-[1440px] px-3 sm:px-6 py-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-[13px] text-ink-2">
          {mode === 'static' ? (
            <span className="pill pill-accent" data-testid="engine-mode" data-mode="static" title="No backend detected; every endpoint runs deterministically in this browser.">
              <GitBranch size={12} aria-hidden /> Static Preview Mode (In-Browser Engine)
            </span>
          ) : (
            <span className="pill pill-pass" data-testid="engine-mode" data-mode={mode ?? 'detecting'}>
              {mode === 'live' ? 'Live API · FastAPI' : 'Connecting…'}
            </span>
          )}
          <span className="num">seed {health?.seed ?? 20261207}</span>
          <span>LLM mode: {health?.llm_mode ?? 'mock'}</span>
          <span className="num">
            Receipts {health?.receipt_chain.total_receipts ?? '—'} · head <span className="mono">{shortHash(health?.receipt_chain.head_hash ?? '', 10)}</span>
          </span>
          <span className="sm:ml-auto">Synthetic data only · RFC 2606 domains · zero API keys</span>
        </div>
      </footer>

      <EvalDrawer open={evalOpen} onOpenChange={setEvalOpen} evals={evals} />
      <GuidedTour open={tourOpen} onOpenChange={setTourOpen} onJump={setTab} />
      <div aria-live="polite" role="status" className="sr-only-if-empty">
        {toast && (
          <div className="toast" data-testid="toast">
            {toast}
          </div>
        )}
      </div>
    </div>
  );
}
