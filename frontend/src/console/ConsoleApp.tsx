import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Footer } from '../components/Footer';
import { IconRail, VIEWS } from '../components/IconRail';
import { Scorecard } from '../components/Scorecard';
import { TurnQueue } from '../components/TurnQueue';
import { TurnStrip } from '../components/TurnStrip';
import { Walkthrough } from '../components/Walkthrough';
import { DEFAULT_PROFILE, GOLDEN_PATH_TEXT, PROFILES } from '../engine/seedData';
import { queueOrder, statusLine, turnCounts, turnOf } from '../engine/selectors';
import { sodViolations } from '../engine/rbac';
import { engine } from '../engine/store';
import type { Turn, ViewKey } from '../engine/types';
import type { RailBadge } from '../components/IconRail';
import { ArchitectureView } from '../views/ArchitectureView';
import { LedgerView } from '../views/LedgerView';
import { McpView } from '../views/McpView';
import { PiiView } from '../views/PiiView';
import { WorkflowsView } from '../views/WorkflowsView';
import '../styles/app.css';

function viewFromUrl(): ViewKey {
  const q = new URLSearchParams(window.location.search);
  const v = q.get('view') ?? q.get('tab');
  return VIEWS.some((x) => x.key === v) ? (v as ViewKey) : 'workflows';
}

function profileFromUrl(): string | null {
  const q = new URLSearchParams(window.location.search).get('profile');
  return q && PROFILES.some((p) => p.id === q) ? q : null;
}

function syncUrl(patch: Record<string, string>) {
  const url = new URL(window.location.href);
  if (url.pathname === '/') return;
  for (const [k, v] of Object.entries(patch)) url.searchParams.set(k, v);
  if (patch.view) url.searchParams.delete('tab');
  window.history.replaceState(null, '', url);
}

export default function ConsoleApp() {
  const snap = useSyncExternalStore(engine.subscribe, engine.getSnapshot);
  const [view, setView] = useState<ViewKey>(viewFromUrl);
  const [selectedRunId, setSelectedRunId] = useState('');
  const [focusRun, setFocusRun] = useState(0);
  const [toast, setToast] = useState('');
  const [golden, setGolden] = useState(false);
  const [scoreOpen, setScoreOpen] = useState(false);
  const [tourOpen, setTourOpen] = useState(false);
  const toastTimer = useRef<number | undefined>(undefined);

  const profileId = snap.prefs.profile;
  const profile = useMemo(() => PROFILES.find((p) => p.id === profileId) ?? PROFILES[0], [profileId]);
  const runs = useMemo(() => snap.workflows.filter((w) => w.profile_id === profile.id), [snap.workflows, profile.id]);
  const status = useMemo(() => statusLine(runs), [runs]);
  const counts = useMemo(() => turnCounts(runs), [runs]);
  const conflicts = useMemo(() => sodViolations(snap.overrides).length, [snap.overrides]);
  const detectorsOn = Object.values(snap.prefs.policy).filter(Boolean).length;
  const badges = useMemo<Partial<Record<ViewKey, RailBadge>>>(() => {
    const b: Partial<Record<ViewKey, RailBadge>> = {
      workflows: { value: String(counts.you), tone: counts.you ? 'you' : 'quiet', desc: `${counts.you} waiting on you` },
      pii: { value: String(detectorsOn), tone: 'quiet', desc: `${detectorsOn} of 9 detectors on in the lab` },
      ledger: { value: String(snap.receipts.length), tone: 'quiet', desc: `${snap.receipts.length} receipts in the chain` },
    };
    if (conflicts) b.mcp = { value: String(conflicts), tone: 'blocked', desc: `${conflicts} separation-of-duties ${conflicts === 1 ? 'conflict' : 'conflicts'}` };
    return b;
  }, [counts.you, detectorsOn, snap.receipts.length, conflicts]);

  useLayoutEffect(() => {
    // The store can outlive a route change. Honor the landing theme and scenario on re-entry.
    const prefs = engine.getSnapshot().prefs;
    const theme = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
    const profile = profileFromUrl() ?? prefs.profile;
    if (profile !== prefs.profile || theme !== prefs.theme) engine.setPrefs({ profile, theme });
    void engine.boot();
    return () => window.clearTimeout(toastTimer.current);
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', snap.prefs.theme);
    document.documentElement.style.colorScheme = snap.prefs.theme;
  }, [snap.prefs.theme]);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(''), 5000);
  }, []);

  const go = useCallback((v: ViewKey) => {
    setView(v);
    syncUrl({ view: v });
  }, []);

  const openRun = useCallback((id: string) => {
    setSelectedRunId(id);
    go('workflows');
    setFocusRun((n) => n + 1);
  }, [go]);

  const switchProfile = useCallback((id: string) => {
    const profile = PROFILES.some((p) => p.id === id) ? id : DEFAULT_PROFILE;
    engine.setPrefs({ profile });
    syncUrl({ profile });
    setSelectedRunId('');
  }, []);

  const openLane = useCallback((turn: Turn) => {
    const first = queueOrder(runs).find((r) => turnOf(r.status) === turn);
    if (first) openRun(first.id);
  }, [runs, openRun]);

  const runGolden = useCallback(async () => {
    setGolden(true);
    try {
      const run = await engine.runWorkflow(profile.id, 'Live SSN & salary shield test', GOLDEN_PATH_TEXT);
      openRun(run.id);
      notify(`Shield test ran: ${run.withheld.reduce((n, w) => n + w.count, 0)} values withheld, ${run.leaks} leaks after re-scan, receipt #${run.receipt_seq} appended.`);
    } catch (e) {
      notify(`Shield test failed: ${(e as Error).message}`);
    } finally {
      setGolden(false);
    }
  }, [profile.id, openRun, notify]);

  const ready = snap.status === 'ready';

  return (
    <div className="shell" data-testid="app-shell" data-view={view} data-profile={profile.id} data-ready={ready ? 'true' : 'false'}>
      <a href="#workspace" className="skip-link">Skip to workspace</a>
      <TurnStrip
        status={ready ? status : 'Starting the local engine'}
        counts={counts}
        onLane={openLane}
        profileId={profile.id}
        onProfile={switchProfile}
        theme={snap.prefs.theme}
        onTheme={() => engine.setPrefs({ theme: snap.prefs.theme === 'dark' ? 'light' : 'dark' })}
        onGolden={runGolden}
        goldenBusy={golden || !ready}
        onScorecard={() => setScoreOpen(true)}
        onWalkthrough={() => setTourOpen(true)}
        notify={notify}
      />
      <IconRail view={view} onView={go} badges={ready ? badges : {}} engineNote={snap.persistence === 'memory' ? 'In-memory engine · seed 20261207' : 'Local engine · IndexedDB · seed 20261207'} />
      <main id="workspace" className="spine" tabIndex={-1} aria-busy={!ready}>
        {snap.status === 'error' && (
          <p role="alert" className="banner banner-block">{snap.error}</p>
        )}
        {snap.notice && <p className="banner" role="status">{snap.notice}</p>}
        {!ready && snap.status !== 'error' && <p className="lead">Seeding the synthetic workspace (seed 20261207) and starting the PII worker.</p>}
        {ready && view === 'workflows' && (
          <WorkflowsView snap={snap} profile={profile} runs={runs} selectedRunId={selectedRunId} onSelect={setSelectedRunId} focusSignal={focusRun} notify={notify} />
        )}
        {ready && view === 'pii' && <PiiView snap={snap} profile={profile} notify={notify} />}
        {ready && view === 'mcp' && <McpView snap={snap} notify={notify} />}
        {ready && view === 'ledger' && <LedgerView snap={snap} notify={notify} />}
        {ready && view === 'architecture' && <ArchitectureView snap={snap} />}
      </main>
      <TurnQueue runs={runs} selectedRunId={view === 'workflows' ? selectedRunId : ''} onOpen={openRun} />
      <Footer />
      <Scorecard open={scoreOpen} onClose={() => setScoreOpen(false)} />
      <Walkthrough open={tourOpen} onClose={() => setTourOpen(false)} onGo={go} onGolden={runGolden} />
      <div className="toast-region" role="status" aria-live="polite" data-testid="toast">
        {toast}
      </div>
    </div>
  );
}
