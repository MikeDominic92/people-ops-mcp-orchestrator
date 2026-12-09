// Dedicated ES module worker: runs the PII firewall off the main thread so typing never blocks,
// and so a catastrophically backtracking custom regex can be terminated by the page.
import { detectInjection, routeNoAi, scanText } from '../engine/pii-core';
import type { ScanRequest, ScanResult } from '../engine/types';

interface WorkerScope {
  postMessage(message: unknown): void;
  onmessage: ((ev: MessageEvent<Inbound>) => void) | null;
}
const scope = self as unknown as WorkerScope;

let workspaceKey: CryptoKey | null = null;

type Inbound = { type: 'init'; key: CryptoKey } | { type: 'scan'; id: number; req: ScanRequest };

async function mac(message: string): Promise<Uint8Array> {
  if (!workspaceKey) throw new Error('workspace key not initialised');
  return new Uint8Array(await crypto.subtle.sign('HMAC', workspaceKey, new TextEncoder().encode(message)));
}

async function hex(text: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, '0')).join('');
}

scope.onmessage = async (ev: MessageEvent<Inbound>) => {
  const msg = ev.data;
  if (msg.type === 'init') {
    workspaceKey = msg.key;
    scope.postMessage({ type: 'ready' });
    return;
  }
  const t0 = performance.now();
  try {
    const { text, policy, rules } = msg.req;
    const core = await scanText(text, policy, rules, mac);
    const result: ScanResult = {
      text_length: text.length,
      sanitized: core.sanitized,
      sanitized_sha256: await hex(core.sanitized),
      spans: core.spans,
      withheld: core.withheld,
      leaks: core.leaks,
      injection: detectInjection(text),
      route: routeNoAi(text),
      rule_errors: core.rule_errors,
      duration_ms: Math.round((performance.now() - t0) * 100) / 100,
    };
    scope.postMessage({ type: 'result', id: msg.id, result });
  } catch (e) {
    scope.postMessage({ type: 'error', id: msg.id, message: (e as Error).message });
  }
};
