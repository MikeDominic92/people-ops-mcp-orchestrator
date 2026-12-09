import { useCallback, useEffect, useRef, useState } from 'react';
import { ScanTimeoutError } from './engine/piiClient';
import { engine } from './engine/store';
import type { CustomRule, Policy, ScanResult } from './engine/types';

export const DEBOUNCE_MS = 150;

/** Short FNV-1a key of the scanned text, exposed as data-scan-key so tests know which input a verdict belongs to. */
export function scanKey(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `${text.length}:${h.toString(16)}`;
}

export interface LiveScan {
  text: string;
  result: ScanResult;
}

/**
 * Debounced (150 ms) worker scan. Stale responses are dropped by request id so a slow scan can
 * never overwrite a newer one. Timeouts and worker errors surface as an error string for role="alert".
 */
export function useLiveScan(text: string, policy: Policy | undefined, rules: CustomRule[] | undefined) {
  const [scan, setScan] = useState<LiveScan | null>(null);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const req = useRef(0);

  const run = useCallback(
    async (t: string) => {
      const id = ++req.current;
      try {
        const result = await engine.scan(t, policy, rules);
        if (id !== req.current) return;
        setScan({ text: t, result });
        setError('');
      } catch (e) {
        if (id !== req.current) return;
        setError(e instanceof ScanTimeoutError ? e.message : `Scan failed: ${(e as Error).message}`);
      } finally {
        if (id === req.current) setPending(false);
      }
    },
    [policy, rules],
  );

  useEffect(() => {
    setPending(true);
    const timer = window.setTimeout(() => void run(text), DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [text, run]);

  return { scan, error, pending };
}
