// Main-thread client for the PII Web Worker. Requests are id-tagged; a scan that does not answer
// within SCAN_TIMEOUT_MS (for example a catastrophically backtracking custom regex) terminates the
// worker, respawns a fresh one, and rejects with ScanTimeoutError so the UI can raise a role="alert".
import type { ScanRequest, ScanResult } from './types';

export const SCAN_TIMEOUT_MS = 2000;

export class ScanTimeoutError extends Error {
  constructor() {
    super(`Scan stopped after ${SCAN_TIMEOUT_MS} ms. A custom rule is likely backtracking; it was paused.`);
  }
}

type Pending = { resolve: (r: ScanResult) => void; reject: (e: Error) => void; timer: number };

class PiiClient {
  private worker: Worker | null = null;
  private key: CryptoKey | null = null;
  private seq = 0;
  private pending = new Map<number, Pending>();

  init(key: CryptoKey) {
    this.key = key;
    this.spawn();
  }

  private spawn() {
    this.worker?.terminate();
    const w = new Worker(new URL('../workers/pii.worker.ts', import.meta.url), { type: 'module', name: 'guardflow-pii' });
    w.onmessage = (ev: MessageEvent<{ type: string; id?: number; result?: ScanResult; message?: string }>) => {
      const { type, id } = ev.data;
      if (type === 'ready' || id === undefined) return;
      const p = this.pending.get(id);
      if (!p) return;
      this.pending.delete(id);
      window.clearTimeout(p.timer);
      if (type === 'result' && ev.data.result) p.resolve(ev.data.result);
      else p.reject(new Error(ev.data.message ?? 'scan failed'));
    };
    w.onerror = (ev) => {
      ev.preventDefault();
      this.failAll(new Error('PII worker crashed and was restarted.'));
      this.spawn();
    };
    if (this.key) w.postMessage({ type: 'init', key: this.key });
    this.worker = w;
  }

  private failAll(err: Error) {
    for (const [, p] of this.pending) {
      window.clearTimeout(p.timer);
      p.reject(err);
    }
    this.pending.clear();
  }

  scan(req: ScanRequest): Promise<ScanResult> {
    if (!this.worker) return Promise.reject(new Error('PII worker not started'));
    const id = ++this.seq;
    return new Promise<ScanResult>((resolve, reject) => {
      const timer = window.setTimeout(() => {
        this.pending.delete(id);
        reject(new ScanTimeoutError());
        this.failAll(new ScanTimeoutError());
        this.spawn();
      }, SCAN_TIMEOUT_MS);
      this.pending.set(id, { resolve, reject, timer });
      this.worker!.postMessage({ type: 'scan', id, req });
    });
  }
}

export const piiClient = new PiiClient();
