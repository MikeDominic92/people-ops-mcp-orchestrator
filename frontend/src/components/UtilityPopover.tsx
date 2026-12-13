import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { navigate } from '../router';
import { engine } from '../engine/store';
import claims from '../data/claims.json';
import { LabStateIcon } from './Icons';

const OPEN_DURATION = 250;
const CLOSE_DURATION = 200;
const OPEN_EASE = 'cubic-bezier(0.22, 1.12, 0.36, 1)';
const CLOSE_EASE = 'cubic-bezier(0.23, 1, 0.32, 1)';
const VIEWPORT_PAD = 12;
const FOCUSABLE = '[data-lg-autofocus],:is(button,input,select,textarea):not(:disabled),[href],[tabindex]:not([tabindex="-1"])';
const HUB_URL = 'https://mikedominic-portfolio-26.netlify.app';

function getFocusableNodes(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
    (node) =>
      !node.hidden &&
      node.tabIndex >= 0 &&
      !node.classList.contains('sr-only') &&
      node.getAttribute('aria-hidden') !== 'true',
  );
}

function prefersReducedMotion(): boolean {
  if (typeof document === 'undefined') return true;
  return (
    document.documentElement.matches('.stop-motion') ||
    (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
  );
}

function computeFlip(from: DOMRect, to: DOMRect): string {
  const bw = Math.max(1, to.width);
  const bh = Math.max(1, to.height);
  const dx = Math.round(from.left + (from.width - bw) / 2 - to.left);
  const dy = Math.round(from.top + (from.height - bh) / 2 - to.top);
  const sx = Math.max(0.16, from.width / bw);
  const sy = Math.max(0.16, from.height / bh);
  return `translate3d(${dx}px, ${dy}px, 0) scale(${sx}, ${sy})`;
}

export function download(filename: string, data: unknown) {
  const blob = new Blob([JSON.stringify(data, null, 2) + '\n'], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

interface Props {
  onScorecard: () => void;
  onWalkthrough: () => void;
  onShortcuts?: () => void;
  notify: (msg: string) => void;
}

export function UtilityPopover({ onScorecard, onWalkthrough, onShortcuts, notify }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const panelId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const file = useRef<HTMLInputElement>(null);

  const stateRef = useRef<0 | 1 | 2>(0); // 0 = closed, 1 = open, 2 = closing
  const seqRef = useRef(0);
  const animRef = useRef<Animation | null>(null);
  const acRef = useRef<AbortController | null>(null);

  const stopAnim = useCallback(() => {
    animRef.current?.cancel();
    animRef.current = null;
  }, []);

  const detachListeners = useCallback(() => {
    acRef.current?.abort();
    acRef.current = null;
  }, []);

  const place = useCallback(() => {
    const btn = triggerRef.current;
    const el = panelRef.current;
    if (!btn || !el) return;
    const tr = btn.getBoundingClientRect();
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const left = Math.round(Math.max(VIEWPORT_PAD, Math.min(vw - w - VIEWPORT_PAD, tr.right - w)));
    const top = Math.round(
      Math.max(
        VIEWPORT_PAD,
        Math.min(vh - h - VIEWPORT_PAD, tr.top + h + VIEWPORT_PAD > vh && tr.bottom - h >= VIEWPORT_PAD ? tr.bottom - h : tr.top),
      ),
    );
    el.style.left = `${left}px`;
    el.style.top = `${top}px`;
  }, []);

  const resetDom = useCallback(() => {
    stopAnim();
    detachListeners();
    const btn = triggerRef.current;
    const el = panelRef.current;
    if (el) {
      el.hidden = true;
      el.dataset.lgState = 'closed';
    }
    if (btn) {
      btn.removeAttribute('data-glass-morphing');
      btn.setAttribute('aria-expanded', 'false');
    }
    stateRef.current = 0;
  }, [stopAnim, detachListeners]);

  const closePopover = useCallback(
    ({ restoreFocus = true }: { restoreFocus?: boolean } = {}) => {
      if (stateRef.current !== 1) return;
      const btn = triggerRef.current;
      const el = panelRef.current;
      if (!btn || !el) return;
      const id = ++seqRef.current;
      stopAnim();
      detachListeners();
      stateRef.current = 2;
      btn.setAttribute('aria-expanded', 'false');

      const finish = () => {
        resetDom();
        if (restoreFocus) btn.focus({ preventScroll: true });
      };

      if (prefersReducedMotion() || typeof el.animate !== 'function') {
        finish();
        return;
      }

      el.dataset.lgState = 'closing';
      const anim = el.animate(
        [
          { transform: 'none', opacity: 1 },
          { transform: computeFlip(btn.getBoundingClientRect(), el.getBoundingClientRect()), opacity: 0 },
        ],
        { duration: CLOSE_DURATION, easing: CLOSE_EASE, fill: 'forwards' },
      );
      animRef.current = anim;
      anim.finished
        .then(() => {
          if (seqRef.current === id) finish();
        })
        .catch(() => undefined);
    },
    [stopAnim, detachListeners, resetDom],
  );

  const openPopover = useCallback(() => {
    if (stateRef.current === 1) return;
    const btn = triggerRef.current;
    const el = panelRef.current;
    if (!btn || !el) return;
    const id = ++seqRef.current;
    stopAnim();
    stateRef.current = 1;

    const tr = btn.getBoundingClientRect();
    el.hidden = false;
    el.dataset.lgState = 'measuring';
    place();
    btn.setAttribute('aria-expanded', 'true');
    btn.setAttribute('data-glass-morphing', 'true');
    el.dataset.lgState = 'open';

    detachListeners();
    const ac = new AbortController();
    acRef.current = ac;
    const captureOpts = { capture: true, signal: ac.signal };
    document.addEventListener(
      'pointerdown',
      (e) => {
        const target = e.target as Node | null;
        if (target && !el.contains(target) && !btn.contains(target)) {
          closePopover({ restoreFocus: false });
        }
      },
      captureOpts,
    );
    document.addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          closePopover({ restoreFocus: true });
          return;
        }
        if (e.key === 'Tab') {
          const nodes = getFocusableNodes(el);
          if (!nodes.length) {
            e.preventDefault();
            el.focus({ preventScroll: true });
            return;
          }
          const first = nodes[0];
          const last = nodes[nodes.length - 1];
          const active = document.activeElement as HTMLElement | null;
          if (e.shiftKey) {
            if (!active || active === first || !el.contains(active)) {
              e.preventDefault();
              last.focus({ preventScroll: true });
            }
          } else if (!active || active === last || !el.contains(active)) {
            e.preventDefault();
            first.focus({ preventScroll: true });
          }
        }
      },
      captureOpts,
    );
    window.addEventListener('resize', place, { signal: ac.signal });
    window.addEventListener('scroll', place, { passive: true, signal: ac.signal });

    if (!prefersReducedMotion() && typeof el.animate === 'function') {
      const anim = el.animate(
        [
          { transform: computeFlip(tr, el.getBoundingClientRect()), opacity: 0.92 },
          { transform: 'none', opacity: 1 },
        ],
        { duration: OPEN_DURATION, easing: OPEN_EASE, fill: 'none' },
      );
      animRef.current = anim;
      anim.finished
        .then(() => {
          if (seqRef.current === id) stopAnim();
        })
        .catch(() => undefined);
    }

    const focusTarget = getFocusableNodes(el)[0] ?? el;
    focusTarget.focus({ preventScroll: true });
  }, [stopAnim, detachListeners, place, closePopover]);

  const togglePopover = useCallback(() => {
    if (stateRef.current === 1) closePopover({ restoreFocus: true });
    else openPopover();
  }, [openPopover, closePopover]);

  useLayoutEffect(() => {
    resetDom();
    return () => resetDom();
  }, [resetDom]);

  useEffect(() => {
    if (stateRef.current === 1) place();
  }, [error, place]);

  const close = () => closePopover({ restoreFocus: false });

  const reset = async () => {
    setBusy(true);
    setError('');
    try {
      await engine.reset();
      notify(`Demo reset to seed 20261207: ${engine.getSnapshot().receipts.length} receipts, chain head restored.`);
      close();
    } catch (e) {
      setError(`Reset failed: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  const exportState = () => {
    download('guardflow-state-20261207.json', engine.exportState());
    notify('State exported as guardflow-state-20261207.json. Raw notes typed in this session are not included.');
    close();
  };

  const importState = async (f: File | undefined) => {
    if (!f) return;
    setBusy(true);
    setError('');
    try {
      const text = await f.text();
      let parsed: unknown;
      try {
        parsed = JSON.parse(text);
      } catch {
        throw new Error('That file is not valid JSON.');
      }
      const r = await engine.importState(parsed);
      notify(`Imported ${r.workflows} workflows and ${r.receipts} receipts. Chain verified before import.`);
      close();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
      if (file.current) file.current.value = '';
    }
  };

  const snap = engine.getSnapshot();
  const storageLabel = snap.persistence === 'memory' ? 'In-memory' : 'IndexedDB';

  return (
    <div className="utility">
      <button
        ref={triggerRef}
        type="button"
        className="btn btn-quiet lg-trigger"
        aria-controls={panelId}
        aria-haspopup="dialog"
        onClick={togglePopover}
        data-testid="utility-trigger"
      >
        <span className="lg-trigger-face">
          <LabStateIcon />
          <span>Lab &amp; State</span>
        </span>
      </button>
      <div
        ref={panelRef}
        id={panelId}
        className="popover glass lg-popover"
        role="dialog"
        aria-label="Lab and state"
        tabIndex={-1}
        data-testid="utility-panel"
      >
        <div className="lg-popover-content">
          <dl className="pop-facts" aria-label="Local engine telemetry">
            <div>
              <dt>Seed</dt>
              <dd className="mono num">{claims.seed}</dd>
            </div>
            <div>
              <dt>Verification</dt>
              <dd className="num">{claims.passed_cases}/{claims.total_cases} evals passed</dd>
            </div>
            <div>
              <dt>Storage</dt>
              <dd>{storageLabel}</dd>
            </div>
          </dl>
          <div className="pop-actions">
            <button type="button" className="pop-item" onClick={() => { close(); onScorecard(); }} data-testid="open-scorecard">
              {claims.passed_cases}/{claims.total_cases} Eval Scorecard
            </button>
            <button type="button" className="pop-item" onClick={() => { close(); onWalkthrough(); }} data-testid="open-walkthrough">
              Guided Walkthrough
            </button>
            {onShortcuts && (
              <button type="button" className="pop-item pop-item-split" onClick={() => { close(); onShortcuts(); }} data-testid="open-shortcuts">
                <span>Keyboard shortcuts</span>
                <kbd className="kbd" aria-hidden="true">?</kbd>
              </button>
            )}
            <button type="button" className="pop-item" onClick={() => navigate('/#pitch')} data-testid="open-overview">
              Overview &amp; 30s pitch
            </button>
            <hr className="pop-rule" />
            <button type="button" className="pop-item" onClick={reset} disabled={busy} data-testid="reset-demo">
              Reset Demo
            </button>
            <button type="button" className="pop-item" onClick={exportState} disabled={busy} data-testid="export-state">
              Export State (.json)
            </button>
            <button type="button" className="pop-item" onClick={() => file.current?.click()} disabled={busy} data-testid="import-state">
              Import State (.json)
            </button>
            <hr className="pop-rule" />
            <a
              className="pop-item pop-hub-link"
              href={HUB_URL}
              target="_blank"
              rel="noopener noreferrer"
              data-hub-link="true"
              onClick={close}
            >
              ← Portfolio Hub (6 Systems)
            </a>
          </div>
          <input
            ref={file}
            type="file"
            accept="application/json,.json"
            className="sr-only"
            tabIndex={-1}
            aria-hidden="true"
            onChange={(e) => void importState(e.target.files?.[0])}
            data-testid="import-input"
          />
          <div role="alert" className="pop-alert" data-testid="import-error">
            {error}
          </div>
        </div>
      </div>
    </div>
  );
}
