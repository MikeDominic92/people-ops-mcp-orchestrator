import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { ActivityInbox } from '../components/ActivityInbox';
import { CommandPalette } from '../components/CommandPalette';
import { Footer } from '../components/Footer';
import { IconRail, VIEWS, type RailBadge } from '../components/IconRail';
import { Scorecard } from '../components/Scorecard';
import { ShortcutsDialog } from '../components/ShortcutsDialog';
import { applyQueueFilter, TurnQueue, type QueueTurnGroup } from '../components/TurnQueue';
import { TurnStrip } from '../components/TurnStrip';
import { Walkthrough } from '../components/Walkthrough';
import { DEFAULT_PROFILE, GOLDEN_PATH_TEXT, PROFILES } from '../engine/seedData';
import { queueOrder, statusLine, turnCounts, turnOf, type QueueFilter } from '../engine/selectors';
import { sodViolations } from '../engine/rbac';
import { consumeHandoff, engine, readPrefs, type DetailMode } from '../engine/store';
import type { Turn, ViewKey, WorkflowRun } from '../engine/types';
import { ArchitectureView } from '../views/ArchitectureView';
import { LedgerView } from '../views/LedgerView';
import { McpView } from '../views/McpView';
import { PiiView } from '../views/PiiView';
import { WorkflowsView } from '../views/WorkflowsView';
import '../styles/app.css';

const INBOX_READ_KEY = 'guardflow:v1:inbox-read';
const DEFAULT_QUEUE_FILTER: QueueFilter = { query: '', turn: 'all', role: 'all', sort: 'priority' };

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

function readStoredInboxSeq(): number | null {
  try {
    const raw = localStorage.getItem(INBOX_READ_KEY);
    if (raw === null) return null;
    const n = Number(raw);
    return Number.isInteger(n) && n >= 0 ? n : null;
  } catch {
    return null;
  }
}

function writeStoredInboxSeq(seq: number): void {
  try {
    localStorage.setItem(INBOX_READ_KEY, String(seq));
  } catch {
    /* storage unavailable */
  }
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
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
  const [railCollapsed, setRailCollapsed] = useState(false);
  const [cmdkOpen, setCmdkOpen] = useState(false);
  const [inboxOpen, setInboxOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [selectedReceiptSeq, setSelectedReceiptSeq] = useState<number | null>(null);
  const [composerFocusSignal, setComposerFocusSignal] = useState(0);
  const [handoffText, setHandoffText] = useState<string | null>(null);
  const [queueFilter, setQueueFilter] = useState<QueueFilter>(DEFAULT_QUEUE_FILTER);
  const [queueTurnGroup, setQueueTurnGroup] = useState<QueueTurnGroup>('all');
  const [readReceiptSeq, setReadReceiptSeq] = useState<number | null>(readStoredInboxSeq);
  const [undoBusy, setUndoBusy] = useState(false);
  const toastTimer = useRef<number | undefined>(undefined);
  const handoffCheckedRef = useRef(false);

  const profileId = snap.prefs.profile;
  const detailMode = snap.prefs.detailMode;
  const profile = useMemo(() => PROFILES.find((p) => p.id === profileId) ?? PROFILES[0], [profileId]);
  const runs = useMemo(() => snap.workflows.filter((w) => w.profile_id === profile.id), [snap.workflows, profile.id]);
  const visibleQueueRuns = useMemo(() => applyQueueFilter(runs, queueFilter, queueTurnGroup), [runs, queueFilter, queueTurnGroup]);
  const status = useMemo(() => statusLine(runs), [runs]);
  const counts = useMemo(() => turnCounts(runs), [runs]);
  const conflicts = useMemo(() => sodViolations(snap.overrides).length, [snap.overrides]);
  const detectorsOn = Object.values(snap.prefs.policy).filter(Boolean).length;
  const ready = snap.status === 'ready';

  const latestReceiptSeq = snap.receipts.at(-1)?.seq ?? 0;
  const effectiveReadSeq = useMemo(() => {
    if (!ready) return latestReceiptSeq;
    if (readReceiptSeq === null) return Math.max(0, latestReceiptSeq - 3);
    return Math.min(readReceiptSeq, latestReceiptSeq);
  }, [ready, readReceiptSeq, latestReceiptSeq]);

  const unreadCount = useMemo(
    () => (ready ? snap.receipts.reduce((n, r) => (r.seq > effectiveReadSeq ? n + 1 : n), 0) : 0),
    [ready, snap.receipts, effectiveReadSeq],
  );

  const badges = useMemo<Partial<Record<ViewKey, RailBadge>>>(() => {
    const b: Partial<Record<ViewKey, RailBadge>> = {
      workflows: { value: String(counts.you), tone: counts.you ? 'you' : 'quiet', desc: `${counts.you} waiting on you` },
      pii: {
        value: String(detectorsOn),
        tone: 'quiet',
        desc: detailMode === 'less' ? `${detectorsOn} of 9 redaction rules active` : `${detectorsOn} of 9 detectors on in the lab`,
      },
      ledger: {
        value: String(snap.receipts.length),
        tone: 'quiet',
        desc: detailMode === 'less' ? `${snap.receipts.length} saved approval records` : `${snap.receipts.length} receipts in the chain`,
      },
    };
    if (conflicts) {
      b.mcp = {
        value: String(conflicts),
        tone: 'blocked',
        desc:
          detailMode === 'less'
            ? `${conflicts} two-person approval ${conflicts === 1 ? 'conflict' : 'conflicts'}`
            : `${conflicts} separation-of-duties ${conflicts === 1 ? 'conflict' : 'conflicts'}`,
      };
    }
    return b;
  }, [counts.you, detectorsOn, snap.receipts.length, conflicts, detailMode]);

  useLayoutEffect(() => {
    // The store can outlive a route change. Honor the landing theme, detail mode, and scenario on re-entry.
    const prefs = engine.getSnapshot().prefs;
    const stored = readPrefs();
    const theme = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
    const profile = profileFromUrl() ?? prefs.profile;
    const storedDetail = stored.detailMode;
    if (profile !== prefs.profile || theme !== prefs.theme || storedDetail !== prefs.detailMode) {
      engine.setPrefs({ profile, theme, detailMode: storedDetail });
    }
    void engine.boot();
    return () => window.clearTimeout(toastTimer.current);
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', snap.prefs.theme);
    document.documentElement.style.colorScheme = snap.prefs.theme;
  }, [snap.prefs.theme]);

  useEffect(() => {
    if (!ready || readReceiptSeq !== null) return;
    const initial = Math.max(0, (snap.seedCount || latestReceiptSeq) - 3);
    setReadReceiptSeq(initial);
  }, [ready, readReceiptSeq, snap.seedCount, latestReceiptSeq]);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(''), 5000);
  }, []);

  const go = useCallback((v: ViewKey) => {
    setView(v);
    syncUrl({ view: v });
  }, []);

  useEffect(() => {
    if (!ready || handoffCheckedRef.current) return;
    handoffCheckedRef.current = true;
    const payload = consumeHandoff();
    if (payload && payload.text.trim().length > 0) {
      setHandoffText(payload.text);
      go('workflows');
      setComposerFocusSignal((n) => n + 1);
      notify('Note loaded into the Workflow Desk composer.');
    }
  }, [ready, go, notify]);

  useEffect(() => {
    if (!snap.canUndoReset) return;
    const timer = window.setTimeout(() => engine.clearUndoReset(), 12_000);
    return () => window.clearTimeout(timer);
  }, [snap.canUndoReset]);

  const openRun = useCallback((id: string) => {
    setSelectedRunId(id);
    go('workflows');
    setFocusRun((n) => n + 1);
  }, [go]);

  const openReceipt = useCallback((seq: number) => {
    setSelectedReceiptSeq(seq);
    go('ledger');
  }, [go]);

  const clearSelectedReceipt = useCallback(() => {
    setSelectedReceiptSeq(null);
  }, []);

  const switchProfile = useCallback((id: string) => {
    const nextProfile = PROFILES.some((p) => p.id === id) ? id : DEFAULT_PROFILE;
    engine.setPrefs({ profile: nextProfile });
    syncUrl({ profile: nextProfile });
    setSelectedRunId('');
    setQueueTurnGroup('all');
    setQueueFilter(DEFAULT_QUEUE_FILTER);
  }, []);

  const openRunFromInbox = useCallback((run: WorkflowRun) => {
    if (run.profile_id !== profile.id) {
      switchProfile(run.profile_id);
    }
    setQueueTurnGroup('all');
    setQueueFilter((prev) => ({ ...prev, query: '', turn: 'all', role: 'all' }));
    openRun(run.id);
  }, [profile.id, switchProfile, openRun]);

  const openLane = useCallback((turn: Turn) => {
    const first = queueOrder(runs).find((r) => turnOf(r.status) === turn);
    if (first) openRun(first.id);
    const nextGroup: QueueTurnGroup =
      turn === 'you' ? 'you' : turn === 'peer' || turn === 'finance' ? 'waiting' : 'closed';
    setQueueTurnGroup(nextGroup);
    setQueueFilter((prev) => ({ ...prev, turn }));
  }, [runs, openRun]);

  const handleTurnGroupChange = useCallback((next: QueueTurnGroup) => {
    setQueueTurnGroup(next);
    setQueueFilter((prev) => ({ ...prev, turn: next === 'you' ? 'you' : 'all' }));
  }, []);

  const handleClearQueueFilters = useCallback(() => {
    setQueueTurnGroup('all');
    setQueueFilter(DEFAULT_QUEUE_FILTER);
  }, []);

  const handleFocusComposer = useCallback(() => {
    go('workflows');
    setComposerFocusSignal((n) => n + 1);
  }, [go]);

  const handleSendToDesk = useCallback((text: string) => {
    setHandoffText(text);
    go('workflows');
    setComposerFocusSignal((n) => n + 1);
    notify('Note sent to the Workflow Desk composer.');
  }, [go, notify]);

  const handleConsumeHandoff = useCallback(() => {
    setHandoffText(null);
  }, []);

  const toggleTheme = useCallback(() => {
    engine.setPrefs({ theme: snap.prefs.theme === 'dark' ? 'light' : 'dark' });
  }, [snap.prefs.theme]);

  const setDetailMode = useCallback((mode: DetailMode) => {
    engine.setPrefs({ detailMode: mode });
  }, []);

  const toggleRail = useCallback(() => {
    setRailCollapsed((v) => !v);
  }, []);

  const openSearch = useCallback(() => {
    setInboxOpen(false);
    setShortcutsOpen(false);
    setCmdkOpen(true);
  }, []);

  const openInbox = useCallback(() => {
    setCmdkOpen(false);
    setShortcutsOpen(false);
    setInboxOpen(true);
  }, []);

  const markAllRead = useCallback(() => {
    setReadReceiptSeq(latestReceiptSeq);
    writeStoredInboxSeq(latestReceiptSeq);
    notify('Activity inbox marked as read.');
  }, [latestReceiptSeq, notify]);

  const handleUndoReset = useCallback(async () => {
    setUndoBusy(true);
    try {
      const restored = await engine.undoReset();
      if (restored) {
        notify(`Previous workspace restored: ${engine.getSnapshot().receipts.length} receipts back in the chain.`);
      }
    } catch (e) {
      notify(`Restore failed: ${(e as Error).message}`);
    } finally {
      setUndoBusy(false);
    }
  }, [notify]);

  const runGolden = useCallback(async () => {
    setGolden(true);
    try {
      const run = await engine.runWorkflow(profile.id, 'Live SSN & salary shield test', GOLDEN_PATH_TEXT);
      setQueueTurnGroup('all');
      setQueueFilter((prev) => ({ ...prev, query: '', turn: 'all', role: 'all' }));
      openRun(run.id);
      notify(`Shield test ran: ${run.withheld.reduce((n, w) => n + w.count, 0)} values withheld, ${run.leaks} leaks after re-scan, receipt #${run.receipt_seq} appended.`);
    } catch (e) {
      notify(`Shield test failed: ${(e as Error).message}`);
    } finally {
      setGolden(false);
    }
  }, [profile.id, openRun, notify]);

  useEffect(() => {
    if (!ready) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      if ((e.metaKey || e.ctrlKey) && key === 'k') {
        e.preventDefault();
        setInboxOpen(false);
        setShortcutsOpen(false);
        setCmdkOpen((open) => !open);
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key === '\\') {
        e.preventDefault();
        setRailCollapsed((v) => !v);
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (isTypingTarget(e.target)) return;
      const modalOpen =
        cmdkOpen ||
        inboxOpen ||
        shortcutsOpen ||
        scoreOpen ||
        tourOpen ||
        Boolean(document.querySelector('dialog[open]')) ||
        Boolean(document.querySelector('[data-testid="utility-panel"][data-lg-state="open"]'));
      if (modalOpen) return;

      if (e.key === '?') {
        e.preventDefault();
        setShortcutsOpen(true);
        return;
      }
      if (key === 'i') {
        e.preventDefault();
        setInboxOpen(true);
        return;
      }
      if ((key === 'j' || key === 'k') && view === 'workflows' && visibleQueueRuns.length > 0) {
        e.preventDefault();
        const curIdx = visibleQueueRuns.findIndex((r) => r.id === selectedRunId);
        const start = curIdx < 0 ? 0 : curIdx;
        const nextIdx = key === 'j' ? Math.min(visibleQueueRuns.length - 1, start + 1) : Math.max(0, start - 1);
        const targetRun = visibleQueueRuns[nextIdx];
        if (targetRun) openRun(targetRun.id);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [ready, cmdkOpen, inboxOpen, shortcutsOpen, scoreOpen, tourOpen, view, visibleQueueRuns, selectedRunId, openRun]);

  return (
    <div
      className="shell"
      data-testid="app-shell"
      data-view={view}
      data-profile={profile.id}
      data-ready={ready ? 'true' : 'false'}
      data-rail-collapsed={railCollapsed ? 'true' : 'false'}
      data-detail-mode={detailMode}
    >
      <a href="#workspace" className="skip-link">Skip to workspace</a>
      <TurnStrip
        status={ready ? status : 'Starting the local engine'}
        counts={counts}
        activeLane={queueFilter.turn ?? 'all'}
        onLane={openLane}
        profileId={profile.id}
        onProfile={switchProfile}
        theme={snap.prefs.theme}
        onTheme={toggleTheme}
        detailMode={detailMode}
        onDetailMode={setDetailMode}
        onGolden={runGolden}
        goldenBusy={golden || !ready}
        onScorecard={() => setScoreOpen(true)}
        onWalkthrough={() => setTourOpen(true)}
        onShortcuts={() => setShortcutsOpen(true)}
        onOpenSearch={openSearch}
        onOpenInbox={openInbox}
        unreadCount={unreadCount}
        railCollapsed={railCollapsed}
        onToggleRail={toggleRail}
        notify={notify}
      />
      <IconRail
        view={view}
        onView={go}
        badges={ready ? badges : {}}
        engineNote={
          detailMode === 'less'
            ? snap.persistence === 'memory'
              ? 'Saved in this browser tab'
              : 'Private browser storage'
            : snap.persistence === 'memory'
              ? 'Local browser engine · In-memory'
              : 'Local browser engine · IndexedDB'
        }
        detailMode={detailMode}
        collapsed={railCollapsed}
        onToggleCollapse={toggleRail}
        onOpenSearch={openSearch}
        onOpenInbox={openInbox}
        unreadCount={unreadCount}
      />
      <main id="workspace" className="spine" tabIndex={-1} aria-busy={!ready}>
        {snap.status === 'error' && (
          <p role="alert" className="banner banner-block">{snap.error}</p>
        )}
        {snap.notice && <p className="banner" role="status">{snap.notice}</p>}
        {!ready && snap.status !== 'error' && <p className="lead">Seeding the synthetic workspace (seed 20261207) and starting the PII worker.</p>}
        {ready && view === 'workflows' && (
          <WorkflowsView
            snap={snap}
            profile={profile}
            runs={runs}
            selectedRunId={selectedRunId}
            onSelect={setSelectedRunId}
            focusSignal={focusRun}
            notify={notify}
            onOpenReceipt={openReceipt}
            handoffText={handoffText}
            onConsumeHandoff={handleConsumeHandoff}
            composerFocusSignal={composerFocusSignal}
            detailMode={detailMode}
          />
        )}
        {ready && view === 'pii' && <PiiView snap={snap} profile={profile} notify={notify} onSendToDesk={handleSendToDesk} detailMode={detailMode} />}
        {ready && view === 'mcp' && <McpView snap={snap} notify={notify} detailMode={detailMode} onDetailMode={setDetailMode} />}
        {ready && view === 'ledger' && (
          <LedgerView
            snap={snap}
            notify={notify}
            selectedReceiptSeq={selectedReceiptSeq}
            onClearSelectedReceipt={clearSelectedReceipt}
            detailMode={detailMode}
            onDetailMode={setDetailMode}
          />
        )}
        {ready && view === 'architecture' && <ArchitectureView snap={snap} detailMode={detailMode} />}
      </main>
      <TurnQueue
        runs={runs}
        selectedRunId={view === 'workflows' ? selectedRunId : ''}
        onOpen={openRun}
        filter={queueFilter}
        turnGroup={queueTurnGroup}
        onFilterChange={setQueueFilter}
        onTurnGroupChange={handleTurnGroupChange}
        onClearFilters={handleClearQueueFilters}
        onNewRequest={handleFocusComposer}
        detailMode={detailMode}
      />
      <Footer />
      <Scorecard open={scoreOpen} onClose={() => setScoreOpen(false)} />
      <Walkthrough open={tourOpen} onClose={() => setTourOpen(false)} onGo={go} onGolden={runGolden} />
      <ShortcutsDialog open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
      <CommandPalette
        open={cmdkOpen}
        onClose={() => setCmdkOpen(false)}
        runs={runs}
        receipts={snap.receipts}
        activeProfileId={profile.id}
        theme={snap.prefs.theme}
        detailMode={detailMode}
        railCollapsed={railCollapsed}
        onOpenRun={openRun}
        onOpenReceipt={openReceipt}
        onView={go}
        onProfile={switchProfile}
        onGolden={runGolden}
        onNewRequest={handleFocusComposer}
        onToggleTheme={toggleTheme}
        onDetailMode={setDetailMode}
        onOpenInbox={openInbox}
        onOpenWalkthrough={() => setTourOpen(true)}
        onOpenShortcuts={() => setShortcutsOpen(true)}
        onToggleRail={toggleRail}
      />
      <ActivityInbox
        open={inboxOpen}
        onClose={() => setInboxOpen(false)}
        receipts={snap.receipts}
        workflows={snap.workflows}
        readReceiptSeq={effectiveReadSeq}
        onMarkAllRead={markAllRead}
        onOpenRun={openRunFromInbox}
        onOpenReceipt={openReceipt}
      />
      {snap.canUndoReset && (
        <div className="undo-toast" role="status" aria-live="polite" data-testid="undo-reset-banner">
          <span className="undo-toast-text">Demo reset to seed 20261207</span>
          <div className="undo-toast-actions">
            <button
              type="button"
              className="btn btn-primary btn-small undo-toast-btn"
              disabled={undoBusy}
              onClick={() => void handleUndoReset()}
              data-testid="undo-reset-btn"
            >
              Undo restore
            </button>
            <button
              type="button"
              className="btn btn-quiet btn-small undo-toast-dismiss"
              disabled={undoBusy}
              onClick={() => engine.clearUndoReset()}
              data-testid="undo-reset-dismiss"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}
      <div className="toast-region" role="status" aria-live="polite" data-testid="toast">
        {toast}
      </div>
    </div>
  );
}
