import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { STAGE_FALLBACK_DARK, STAGE_FALLBACK_LIGHT } from '../data/mediaConstants';
import { DEFAULT_POLICY, DETECTOR_LABEL, findSpans } from '../engine/pii-core';
import type { ScanSpan } from '../engine/types';
import type { PrivacyMirrorScene } from './PrivacyMirrorScene';
import './stage.css';

export interface PrivacyMirrorStageProps {
  theme?: 'light' | 'dark';
  /** Supply the landing editor's text to replace the built-in sample editor. */
  text?: string;
  /** A host with its own scan can pass the detected fields directly. */
  spans?: readonly Pick<ScanSpan, 'kind'>[];
  className?: string;
}

const SAMPLE = '123-45-6789, $85,000, medical leave';

export function PrivacyMirrorStage({ theme = 'light', text, spans, className = '' }: PrivacyMirrorStageProps) {
  const [sample, setSample] = useState(SAMPLE);
  const [paused, setPaused] = useState(false);
  const [ready, setReady] = useState(false);
  const [reduced, setReduced] = useState(true);
  const inputId = useId();
  const host = useRef<HTMLDivElement>(null);
  const scene = useRef<PrivacyMirrorScene | null>(null);
  const note = text ?? sample;
  const fields = useMemo(() => (spans ?? findSpans(note, DEFAULT_POLICY, [])).map(({ kind }) => kind), [note, spans]);
  const latest = useRef({ fields, paused });

  useEffect(() => {
    latest.current = { fields, paused };
    scene.current?.update(fields, paused);
  }, [fields, paused]);

  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReduced(preference.matches);
    sync();
    preference.addEventListener('change', sync);
    return () => preference.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    if (reduced) return;
    const canvas = document.createElement('canvas');
    let cancelled = false;

    function release() {
      if (cancelled) return;
      cancelled = true;
      canvas.removeEventListener('webglcontextlost', release);
      scene.current?.dispose();
      scene.current = null;
      canvas.remove();
      setReady(false);
    }

    async function mount() {
      const context = canvas.getContext('webgl2', { alpha: false, antialias: true, powerPreference: 'low-power' });
      if (!context) return;
      canvas.addEventListener('webglcontextlost', release);
      const { createPrivacyMirrorScene } = await import('./PrivacyMirrorScene');
      if (cancelled || !host.current) return;
      host.current.append(canvas);
      const mirror = createPrivacyMirrorScene(canvas, context, theme);
      scene.current = mirror;
      mirror.update(latest.current.fields, latest.current.paused);
      setReady(true);
    }

    // The editorial plate stays in place if graphics or the lazy chunk are unavailable.
    void mount().catch(release);
    return release;
  }, [reduced, theme]);

  const status = fields.length === 0 ? 'No matches' : `${fields.length} ${fields.length === 1 ? 'field' : 'fields'} masked`;
  const categories = [...new Set(fields)].map((kind) => kind === 'custom' ? 'Custom field' : DETECTOR_LABEL[kind]);
  return (
    <div className={`gf-mirror ${className}`} data-theme={theme}>
      <div className="gf-mirror-art">
        <div role="img" aria-label={`Personal details are masked on this device. ${status}. ${categories.join(', ')}`}>
          <div ref={host} />
          {!ready && <img src={theme === 'dark' ? STAGE_FALLBACK_DARK : STAGE_FALLBACK_LIGHT} alt="" width="1920" height="1080" />}
        </div>
        {ready && (
          <button type="button" aria-label={paused ? 'Resume animation' : 'Pause animation'} onClick={() => setPaused(!paused)}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d={paused ? 'M6 4v16l14-8Z' : 'M5 4h5v16H5zm9 0h5v16h-5z'} />
            </svg>
          </button>
        )}
      </div>
      {text === undefined && spans === undefined && (
        <div className="gf-mirror-editor">
          <label htmlFor={inputId}>Edit the sample note</label>
          <span role="status">{status}</span>
          <input id={inputId} type="text" value={sample} maxLength={500} onChange={(event) => setSample(event.currentTarget.value)}
            autoComplete="off" spellCheck={false} placeholder="Try a sample salary or email" />
        </div>
      )}
    </div>
  );
}
