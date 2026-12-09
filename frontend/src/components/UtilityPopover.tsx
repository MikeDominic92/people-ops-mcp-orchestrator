import { useEffect, useId, useRef, useState } from 'react';
import { engine } from '../engine/store';
import { LabStateIcon } from './Icons';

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
  notify: (msg: string) => void;
}

export function UtilityPopover({ onScorecard, onWalkthrough, notify }: Props) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const panelId = useId();
  const wrap = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const file = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        trigger.current?.focus();
      }
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const close = () => setOpen(false);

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

  return (
    <div className="utility" ref={wrap}>
      <button
        ref={trigger}
        type="button"
        className="btn btn-quiet"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((o) => !o)}
        data-testid="utility-trigger"
      >
        <LabStateIcon />
        <span>Lab &amp; State</span>
      </button>
      <div id={panelId} className="popover glass" role="group" aria-label="Lab and state" hidden={!open} data-testid="utility-panel">
        <button type="button" className="pop-item" onClick={() => { close(); onScorecard(); }} data-testid="open-scorecard">
          50/50 Eval Scorecard
        </button>
        <button type="button" className="pop-item" onClick={() => { close(); onWalkthrough(); }} data-testid="open-walkthrough">
          Guided Walkthrough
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
  );
}
