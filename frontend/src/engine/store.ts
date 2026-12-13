// GuardFlow browser engine state: two-tier persistence (localStorage prefs + IndexedDB ledger),
// cross-tab sync over BroadcastChannel, and every mutating action appended to the receipt chain.
import { DATA_STORES, STORES, dropLedger, openLedger, type DB, type KeyRow, type RwTx, type StoreName } from './db';
import { SEED, b64url, deriveWorkspaceKey, isDeterministicSeedMode, jcs, randomHex, sha256Hex, utf8 } from './crypto';
import { buildReceipt, verifyChain } from './ledger';
import { DEFAULT_POLICY, validatePattern } from './pii-core';
import { piiClient } from './piiClient';
import { cellKey, evaluateCall, RATE_LIMIT, sodViolations, toolResult, type Overrides } from './rbac';
import { DEFAULT_RULES, SEED_TEXT, checklistFor, seedRuns, seedTs, type SeedKind } from './seedData';
import {
  HANDOFF_KEY, LS_KEY, consumeHandoff, defaultPrefs, readPrefs, subscribePrefsStorage, writeHandoff, writePrefs,
  type DetailMode, type HandoffPayload, type HandoffTarget, type Prefs,
} from '../landing/preferences';
import type {
  CellOverride, ClarificationEntry, CustomRule, DetectorKey, HumanDecision, Invocation, OtelSpan, Policy, Receipt,
  Role, RoleId, RunStatus, ScanResult, ToolName, WorkflowRun,
} from './types';

export { HANDOFF_KEY, LS_KEY, consumeHandoff, readPrefs, subscribePrefsStorage, writeHandoff, type DetailMode, type HandoffPayload, type HandoffTarget, type Prefs };
const CHANNEL = 'guardflow-sync';
const NESTED_QUANTIFIER_RE = /^\^?\((?:\?:)?(?:\w|\\[dDsSwW]|\.)[+*]\)[+*]\$?$/;

export function validateCustomPattern(pattern: string): string | null {
  const problem = validatePattern(pattern);
  if (problem) return problem;
  return NESTED_QUANTIFIER_RE.test(pattern)
    ? 'Nested quantifiers can cause excessive backtracking (ReDoS). Use a single quantifier.'
    : null;
}

export interface Snapshot {
  status: 'booting' | 'ready' | 'error';
  error: string | null;
  prefs: Prefs;
  workflows: WorkflowRun[];
  receipts: Receipt[];
  invocations: Invocation[];
  overrides: Overrides;
  rules: CustomRule[];
  persistence: 'indexeddb' | 'memory';
  notice: string;
  seedHead: string;
  seedCount: number;
  canUndoReset: boolean;
  revision: number;
}

export interface Checkpoint {
  format: 'guardflow-checkpoint';
  v: 1;
  seq: number;
  head_hash: string;
  ts: string;
  algorithm: string;
  public_jwk: JsonWebKey;
  signature_b64url: string;
  verified_locally: boolean;
  notice: string;
}

export interface CheckpointVerifyResult {
  valid: boolean;
  signature_valid: boolean;
  matches_ledger: boolean | null;
  seq: number;
  head_hash: string;
  ts: string;
  algorithm: string;
  reason: string;
}

export const CHECKPOINT_NOTICE = 'Browser-generated key proves artifact integrity and consistency, not PKI identity attestation.';

function fromB64url(input: string): Uint8Array<ArrayBuffer> {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (input.length % 4)) % 4);
  const bin = atob(padded);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export async function verifyCheckpoint(data: unknown, receipts?: Receipt[]): Promise<CheckpointVerifyResult> {
  const c = data as Partial<Checkpoint> | null;
  if (
    !c || typeof c !== 'object' || c.format !== 'guardflow-checkpoint' || c.v !== 1 ||
    typeof c.seq !== 'number' || !Number.isInteger(c.seq) || c.seq < 1 ||
    typeof c.head_hash !== 'string' || !/^[0-9a-f]{64}$/i.test(c.head_hash) ||
    typeof c.ts !== 'string' || !c.ts ||
    (c.algorithm !== 'Ed25519' && c.algorithm !== 'ECDSA-P256-SHA256') ||
    !c.public_jwk || typeof c.public_jwk !== 'object' ||
    typeof c.signature_b64url !== 'string' || !c.signature_b64url
  ) {
    throw new Error('Not a valid GuardFlow v1 signed checkpoint JSON file.');
  }
  const isEd = c.algorithm === 'Ed25519';
  const signAlg = isEd ? { name: 'Ed25519' } : { name: 'ECDSA', hash: 'SHA-256' };
  const importAlg = isEd ? { name: 'Ed25519' } : { name: 'ECDSA', namedCurve: 'P-256' };
  let signatureValid = false;
  try {
    const pub = await crypto.subtle.importKey('jwk', c.public_jwk, importAlg, true, ['verify']);
    const message = utf8(jcs({ seq: c.seq, head_hash: c.head_hash, ts: c.ts }));
    signatureValid = await crypto.subtle.verify(signAlg, pub, fromB64url(c.signature_b64url), message);
  } catch {
    signatureValid = false;
  }
  let matchesLedger: boolean | null = null;
  if (receipts) {
    const entry = receipts.find((r) => r.seq === c.seq);
    matchesLedger = entry ? entry.hash === c.head_hash : null;
  }
  const valid = signatureValid && matchesLedger !== false;
  const reason = !signatureValid
    ? 'Cryptographic signature verification failed for this checkpoint payload.'
    : matchesLedger === false
      ? `Signature is valid, but head_hash does not match local receipt #${c.seq}.`
      : matchesLedger === true
        ? `Signature valid and matches local receipt #${c.seq}.`
        : `Signature valid; local ledger has no receipt #${c.seq} to compare.`;
  return {
    valid,
    signature_valid: signatureValid,
    matches_ledger: matchesLedger,
    seq: c.seq,
    head_hash: c.head_hash,
    ts: c.ts,
    algorithm: c.algorithm,
    reason,
  };
}

function prefsEqual(a: Prefs, b: Prefs): boolean {
  if (a.theme !== b.theme || a.profile !== b.profile || a.detailMode !== b.detailMode) return false;
  for (const k of Object.keys(DEFAULT_POLICY) as DetectorKey[]) {
    if (a.policy[k] !== b.policy[k]) return false;
  }
  return true;
}

interface UndoSnapshot {
  prefs: Prefs;
  workflows: WorkflowRun[];
  receipts: Receipt[];
  invocations: Invocation[];
  overrides: Overrides;
  rules: CustomRule[];
  seedHead: string;
  seedCount: number;
  session: Map<string, string>;
  calls: { role: Role; t: number }[];
  keyRows: KeyRow[];
  workspaceKey: CryptoKey | null;
}

type BroadcastType = 'changed' | 'reset-start' | 'reset-done' | 'restored';

const nowIso = () => new Date().toISOString();

async function buildOtel(runId: string, kind: 'governed' | 'blocked' | 'no_ai', scan: ScanResult, role: string, profileId: string): Promise<OtelSpan[]> {
  const trace = (await sha256Hex(`trace:${runId}`)).slice(0, 32);
  const steps: [string, Record<string, string | number | boolean>][] = [
    ['rbac.scope_check', { 'rbac.role': role, 'rbac.decision': kind === 'blocked' ? 'deny' : 'allow' }],
    ['pii_firewall.worker_scan', { 'pii.withheld': scan.spans.length, 'pii.leaks_after_rescan': scan.leaks, 'pii.worker_ms': scan.duration_ms }],
  ];
  if (kind === 'blocked') steps.push(['guardrail.injection_gate', { 'policy.verdict': 'blocked_policy', 'injection.patterns': scan.injection.join(', ') }]);
  else if (kind === 'no_ai') steps.push(['router.no_ai_rule', { 'llm.invoked': false, 'router.rule': scan.route?.rule ?? '', 'llm.cost_usd': 0 }]);
  else {
    steps.push(['mcp.read_context', { 'mcp.tools': 'read_hris_profile', 'mcp.mode': 'read_only', 'profile.id': profileId }]);
    steps.push(['workflow.draft_proposal', { 'llm.mode': 'deterministic_template', 'llm.cost_usd': 0, 'hitl.required': true }]);
  }
  steps.push(['receipt_ledger.append', { 'receipt.chain': 'sha256-jcs', 'idb.durability': 'strict' }]);
  const out: OtelSpan[] = [];
  for (let i = 0; i < steps.length; i++) {
    const [name, attributes] = steps[i];
    const h = await sha256Hex(`${runId}:${name}:${i}`);
    const base = name.startsWith('workflow') ? 14 : name.startsWith('mcp') ? 6 : 1.5;
    out.push({
      trace_id: trace,
      span_id: h.slice(0, 16),
      name,
      duration_ms: Math.round((base + (parseInt(h.slice(16, 20), 16) % 600) / 100) * 100) / 100,
      status: name === 'guardrail.injection_gate' ? 'ERROR' : 'OK',
      attributes: { 'service.name': 'guardflow-browser', ...attributes },
    });
  }
  return out;
}

function withheldSummary(scan: ScanResult): Record<string, number> {
  const out: Record<string, number> = {};
  for (const w of scan.withheld) out[w.rule ?? w.kind] = w.count;
  return out;
}

export function rawFor(run: WorkflowRun, session: Map<string, string>): string | null {
  if (run.raw_ref.startsWith('seed:')) return SEED_TEXT.get(run.raw_ref.slice(5)) ?? null;
  return session.get(run.id) ?? null;
}

class Engine {
  private snap: Snapshot = {
    status: 'booting', error: null, prefs: readPrefs(), workflows: [], receipts: [], invocations: [], overrides: {}, rules: [],
    persistence: 'indexeddb', notice: '', seedHead: '', seedCount: 0, canUndoReset: false, revision: 0,
  };
  private listeners = new Set<() => void>();
  private db: DB | null = null;
  private chan: BroadcastChannel | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private calls: { role: Role; t: number }[] = [];
  private keyMode: 'seed' | 'random' | null = null;
  private currentKey: CryptoKey | null = null;
  private undoSnapshot: UndoSnapshot | null = null;
  private stopStorageSync: (() => void) | null = null;
  readonly session = new Map<string, string>();

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  getSnapshot = () => this.snap;

  private set(patch: Partial<Snapshot>) {
    this.snap = { ...this.snap, ...patch, revision: this.snap.revision + 1 };
    for (const fn of this.listeners) fn();
  }

  private enqueue<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.queue.then(fn, fn);
    this.queue = next.catch(() => undefined);
    return next;
  }

  private policyForEngine(): Policy {
    return { ...DEFAULT_POLICY };
  }

  scan(text: string, policy?: Policy, rules?: CustomRule[]): Promise<ScanResult> {
    return piiClient.scan({ text, policy: policy ?? this.policyForEngine(), rules: rules ?? this.snap.rules });
  }

  // ---------------------------------------------------------------- boot + persistence
  async boot() {
    const mode = isDeterministicSeedMode() ? 'seed' : 'random';
    if (this.keyMode) {
      // A client-side navigation can re-enter the console with a different query.
      if (mode !== this.keyMode) window.location.reload();
      return;
    }
    this.keyMode = mode;
    if (!globalThis.crypto?.subtle) {
      this.set({ status: 'error', error: 'WebCrypto is unavailable. Open GuardFlow over https or on localhost so SHA-256 and HMAC can run.' });
      return;
    }
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        this.chan = new BroadcastChannel(CHANNEL);
        this.chan.onmessage = (ev: MessageEvent<{ type: string }>) => void this.onPeerMessage(ev.data.type);
      }
      if (!this.stopStorageSync) {
        this.stopStorageSync = subscribePrefsStorage((next) => {
          if (!prefsEqual(this.snap.prefs, next)) this.set({ prefs: next });
        });
      }
      await this.openDb();
      const key = await this.workspaceKey();
      this.currentKey = key;
      piiClient.init(key);
      if (!(await this.loadFromDb())) await this.seedAll();
      if (!writePrefs(this.snap.prefs)) this.set({ notice: 'Browser storage is full or blocked. Changes stay in this tab only.' });
      this.set({ status: 'ready' });
    } catch (e) {
      this.set({ status: 'error', error: `Engine failed to start: ${(e as Error).message}` });
    }
  }

  private async openDb() {
    try {
      this.db = await openLedger(() => {
        this.db?.close();
        this.db = null;
      });
      this.set({ persistence: 'indexeddb' });
    } catch {
      this.db = null;
      this.set({ persistence: 'memory', notice: 'IndexedDB is unavailable in this browser mode. State lives in this tab until it closes.' });
    }
  }

  private async workspaceKey(): Promise<CryptoKey> {
    const deterministic = this.keyMode === 'seed';
    const mode = deterministic ? 'seed' : 'random';
    const name = deterministic ? 'workspace-hmac-seed' : 'workspace-hmac';
    const db = this.db;
    if (!db) return deriveWorkspaceKey({ deterministic });
    // Older builds stored a public seed key under workspace-hmac without a mode.
    const row = await db.get('keys', name);
    if (row?.mode === mode) return row.key;
    const key = await deriveWorkspaceKey({ deterministic });
    // Recheck under the write lock in case two fresh tabs booted together.
    const tx = db.transaction(['keys', 'meta'], 'readwrite');
    const keys = tx.objectStore('keys');
    const existing = await keys.get(name);
    if (existing?.mode === mode) return existing.key;
    await keys.put({ name, key, mode, algorithm: 'HMAC-SHA-256' });
    const meta = tx.objectStore('meta');
    if ((await meta.get('seed_key_mode'))?.value === mode) await meta.delete('seed_key_mode');
    await tx.done;
    return key;
  }

  private async onPeerMessage(type: string) {
    if (type === 'reset-start') {
      this.db?.close();
      this.db = null;
    } else if (type === 'reset-done' || type === 'restored' || type === 'changed') {
      await this.enqueue(async () => {
        if (!this.db) await this.openDb();
        if (type === 'reset-done' || type === 'restored') {
          const key = await this.workspaceKey();
          this.currentKey = key;
          piiClient.init(key);
        }
        if (!(await this.loadFromDb())) {
          this.set({ notice: 'Another tab changed the workspace key mode. Reload to resume in this mode.' });
          return;
        }
        const notice =
          type === 'reset-done'
            ? 'Another tab reset the demo. This tab reloaded the seeded state.'
            : type === 'restored'
              ? 'Another tab restored the previous workspace state.'
              : this.snap.notice;
        this.set({ prefs: readPrefs(), notice });
      });
    }
  }

  private broadcast(type: BroadcastType) {
    try {
      this.chan?.postMessage({ type });
    } catch {
      /* channel closed */
    }
  }

  private async loadFromDb() {
    if (!this.db) return false;
    // Read mode and contents from one snapshot, including on peer notifications.
    const tx = this.db.transaction(DATA_STORES);
    const meta = tx.objectStore('meta');
    if ((await meta.get('seed'))?.value !== SEED || (await meta.get('seed_key_mode'))?.value !== this.keyMode) return false;
    const [workflows, receipts, invocations, rbac, rules, head, count] = await Promise.all([
      tx.objectStore('workflows').getAll(), tx.objectStore('receipts').getAll(), tx.objectStore('invocations').getAll(),
      tx.objectStore('rbac').getAll(), tx.objectStore('rules').getAll(), meta.get('seed_head'), meta.get('seed_count'),
    ]);
    const overrides: Overrides = {};
    for (const r of rbac) overrides[r.key] = r.state;
    this.set({
      workflows: workflows.sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id)),
      receipts: receipts.sort((a, b) => a.seq - b.seq),
      invocations: invocations.sort((a, b) => b.receipt_seq - a.receipt_seq),
      overrides,
      rules,
      seedHead: String(head?.value ?? ''),
      seedCount: Number(count?.value ?? 0),
    });
    return true;
  }

  /** Persist a batch in one strict-durability transaction, then notify other tabs. */
  private async persist(write: (tx: RwTx) => void, reseed = false, event: BroadcastType | null = 'changed') {
    if (!this.db) return;
    const tx = this.db.transaction([...STORES] as StoreName[], 'readwrite', { durability: 'strict' });
    if (!reseed && (await tx.objectStore('meta').get('seed_key_mode'))?.value !== this.keyMode) {
      throw new Error('Another tab changed the workspace key mode. Reload to resume in this mode.');
    }
    write(tx);
    await tx.done;
    if (event) this.broadcast(event);
  }

  // ---------------------------------------------------------------- workflow pipeline
  private async createRun(
    input: { id: string; profile_id: string; title: string; role: Role; text: string; raw_ref: string },
    ts: string,
    prev: Receipt | undefined,
  ): Promise<{ run: WorkflowRun; receipt: Receipt }> {
    const scan = await this.scan(input.text, this.policyForEngine(), this.snap.rules);
    const kind = scan.injection.length ? 'blocked' : scan.route ? 'no_ai' : 'governed';
    const status: RunStatus = kind === 'blocked' ? 'blocked_policy' : kind === 'no_ai' ? 'no_ai_deterministic_rule' : 'pending_human_approval';
    const receipt = await buildReceipt(prev, input.role, kind === 'blocked' ? 'workflow.blocked_policy' : kind === 'no_ai' ? 'workflow.no_ai_rule' : 'workflow.proposed', {
      workflow_id: input.id,
      profile_id: input.profile_id,
      status,
      sanitized_sha256: scan.sanitized_sha256,
      withheld: withheldSummary(scan),
      leaks_after_rescan: scan.leaks,
      ...(scan.injection.length ? { injection_patterns: scan.injection } : {}),
      ...(scan.route ? { no_ai_rule: scan.route.rule } : {}),
    }, ts);
    const run: WorkflowRun = {
      id: input.id,
      profile_id: input.profile_id,
      title: input.title,
      actor_role: input.role,
      created_at: ts,
      status,
      raw_ref: input.raw_ref,
      sanitized: scan.sanitized,
      sanitized_sha256: scan.sanitized_sha256,
      spans: scan.spans,
      withheld: scan.withheld,
      leaks: scan.leaks,
      injection: scan.injection,
      route: scan.route,
      checklist: kind === 'governed' ? checklistFor(input.profile_id, input.id) : [],
      otel: await buildOtel(input.id, kind, scan, input.role, input.profile_id),
      receipt_seq: receipt.seq,
      receipt_hash: receipt.hash,
      decision: null,
      llm_cost_usd: 0,
    };
    return { run, receipt };
  }

  private async decisionReceipt(run: WorkflowRun, decision: HumanDecision['decision'], reviewerRole: Role, notes: string, ts: string, prev: Receipt | undefined, handoff?: string) {
    const scan = notes ? await this.scan(notes) : null;
    const receipt = await buildReceipt(prev, reviewerRole, `human_gate.${decision}`, {
      workflow_id: run.id,
      decision,
      notes_sha256: scan?.sanitized_sha256 ?? '',
      notes_withheld: scan ? withheldSummary(scan) : {},
      ...(handoff ? { handoff } : {}),
    }, ts);
    const d: HumanDecision = { decision, reviewer: reviewerRole, notes: scan?.sanitized ?? '', ts, receipt_seq: receipt.seq, receipt_hash: receipt.hash };
    return { receipt, decision: d };
  }

  private async seedAll() {
    const receipts: Receipt[] = [];
    const workflows: WorkflowRun[] = [];
    let step = 0;
    this.snap = { ...this.snap, rules: structuredClone(DEFAULT_RULES), overrides: {} };
    for (const s of seedRuns()) {
      const { run, receipt } = await this.createRun({ id: s.id, profile_id: s.profile_id, title: s.title, role: s.role, text: s.text, raw_ref: `seed:${s.id}` }, seedTs(++step), receipts.at(-1));
      receipts.push(receipt);
      const decide = async (kind: SeedKind) => {
        const map: Record<string, [HumanDecision['decision'], RunStatus, Role, string, string?]> = {
          approved: ['approve', 'approved', 'hrbp_approver', 'Checked against the SOP citations. Approved.'],
          finance: ['approve', 'finance_countersign', 'people_ops', 'People Ops approved; payroll impact goes to Finance.', 'finance'],
          peer: ['request_edit', 'edits_requested', 'people_ops', 'Please add the missing context and resubmit.'],
        };
        const m = map[kind];
        if (!m) return;
        const { receipt: r2, decision } = await this.decisionReceipt(run, m[0], m[2], m[3], seedTs(++step), receipts.at(-1), m[4]);
        receipts.push(r2);
        run.status = m[1];
        run.decision = decision;
      };
      await decide(s.kind);
      workflows.push(run);
    }
    const head = receipts.at(-1)?.hash ?? '';
    await this.persist((tx) => {
      for (const name of DATA_STORES) void tx.objectStore(name).clear();
      for (const r of receipts) void tx.objectStore('receipts').put(r);
      for (const w of workflows) void tx.objectStore('workflows').put(w);
      for (const r of DEFAULT_RULES) void tx.objectStore('rules').put(r);
      void tx.objectStore('meta').put({ key: 'seed', value: SEED });
      void tx.objectStore('meta').put({ key: 'seed_key_mode', value: this.keyMode });
      void tx.objectStore('meta').put({ key: 'seed_head', value: head });
      void tx.objectStore('meta').put({ key: 'seed_count', value: receipts.length });
    }, true);
    this.set({ workflows, receipts, invocations: [], overrides: {}, rules: structuredClone(DEFAULT_RULES), seedHead: head, seedCount: receipts.length });
  }

  runWorkflow(profileId: string, title: string, text: string, actorRole: RoleId = 'people_ops'): Promise<WorkflowRun> {
    return this.enqueue(async () => {
      const id = `wf-${randomHex(4)}`;
      const { run, receipt } = await this.createRun({ id, profile_id: profileId, title: title.trim() || 'Untitled HR request', role: actorRole, text, raw_ref: 'session' }, nowIso(), this.snap.receipts.at(-1));
      this.session.set(id, text);
      await this.persist((tx) => {
        void tx.objectStore('workflows').put(run);
        void tx.objectStore('receipts').put(receipt);
      });
      this.set({ workflows: [...this.snap.workflows, run], receipts: [...this.snap.receipts, receipt] });
      return run;
    });
  }

  decide(runId: string, decision: HumanDecision['decision'], notes: string): Promise<WorkflowRun> {
    return this.enqueue(async () => {
      const run = this.snap.workflows.find((w) => w.id === runId);
      if (!run) throw new Error(`Workflow ${runId} not found`);
      if (run.status !== 'pending_human_approval') throw new Error(`Workflow is ${run.status.replace(/_/g, ' ')}; no human decision is pending.`);
      const { receipt, decision: d } = await this.decisionReceipt(run, decision, 'hrbp_approver', notes, nowIso(), this.snap.receipts.at(-1));
      const status: RunStatus = decision === 'approve' ? 'approved' : decision === 'reject' ? 'rejected' : 'edits_requested';
      const prevHistory = run.decision_history ?? (run.decision ? [run.decision] : []);
      const updated: WorkflowRun = { ...run, status, decision: d, decision_history: [...prevHistory, d] };
      await this.persist((tx) => {
        void tx.objectStore('workflows').put(updated);
        void tx.objectStore('receipts').put(receipt);
      });
      this.set({ workflows: this.snap.workflows.map((w) => (w.id === runId ? updated : w)), receipts: [...this.snap.receipts, receipt] });
      return updated;
    });
  }

  clarifyWorkflow(runId: string, replyText: string, actor?: RoleId): Promise<WorkflowRun> {
    return this.enqueue(async () => {
      const run = this.snap.workflows.find((w) => w.id === runId);
      if (!run) throw new Error(`Workflow ${runId} not found`);
      if (run.status !== 'edits_requested') throw new Error(`Workflow is ${run.status.replace(/_/g, ' ')}; clarification is only accepted when edits are requested.`);
      const trimmed = replyText.trim();
      if (!trimmed) throw new Error('Enter a clarification reply before resubmitting.');
      const scan = await this.scan(trimmed);
      if (scan.leaks > 0) throw new Error('Clarification failed the second-pass privacy scan.');
      const ts = nowIso();
      const replyActor = actor ?? run.actor_role;
      const receipt = await buildReceipt(
        this.snap.receipts.at(-1),
        replyActor,
        'workflow.clarified',
        {
          workflow_id: run.id,
          status: 'pending_human_approval',
          message_sha256: scan.sanitized_sha256,
          message_withheld: withheldSummary(scan),
          leaks_after_rescan: scan.leaks,
        },
        ts,
      );
      const entry: ClarificationEntry = {
        id: `clar-${randomHex(4)}`,
        actor: replyActor,
        message: scan.sanitized,
        timestamp: ts,
        receipt_seq: receipt.seq,
        receipt_hash: receipt.hash,
      };
      const decision_history = run.decision_history ?? (run.decision ? [run.decision] : undefined);
      const updated: WorkflowRun = {
        ...run,
        status: 'pending_human_approval',
        clarifications: [...(run.clarifications ?? []), entry],
        ...(decision_history ? { decision_history } : {}),
      };
      await this.persist((tx) => {
        void tx.objectStore('workflows').put(updated);
        void tx.objectStore('receipts').put(receipt);
      });
      this.set({ workflows: this.snap.workflows.map((w) => (w.id === runId ? updated : w)), receipts: [...this.snap.receipts, receipt] });
      return updated;
    });
  }

  countersignWorkflow(runId: string, notes = ''): Promise<WorkflowRun> {
    return this.enqueue(async () => {
      const run = this.snap.workflows.find((w) => w.id === runId);
      if (!run) throw new Error(`Workflow ${runId} not found`);
      if (run.status !== 'finance_countersign') throw new Error(`Workflow is ${run.status.replace(/_/g, ' ')}; no Finance countersign is pending.`);
      const trimmed = notes.trim();
      const scan = trimmed ? await this.scan(trimmed) : null;
      if (scan && scan.leaks > 0) throw new Error('Countersign notes failed the second-pass privacy scan.');
      const ts = nowIso();
      const reviewer = 'finance_approver';
      const receipt = await buildReceipt(
        this.snap.receipts.at(-1),
        reviewer,
        'human_gate.finance_countersign',
        {
          workflow_id: run.id,
          decision: 'approve',
          countersign: 'finance',
          notes_sha256: scan?.sanitized_sha256 ?? '',
          notes_withheld: scan ? withheldSummary(scan) : {},
        },
        ts,
      );
      const d: HumanDecision = {
        decision: 'approve',
        reviewer,
        notes: scan?.sanitized ?? '',
        ts,
        receipt_seq: receipt.seq,
        receipt_hash: receipt.hash,
      };
      const prevHistory = run.decision_history ?? (run.decision ? [run.decision] : []);
      const updated: WorkflowRun = {
        ...run,
        status: 'approved',
        decision: d,
        decision_history: [...prevHistory, d],
      };
      await this.persist((tx) => {
        void tx.objectStore('workflows').put(updated);
        void tx.objectStore('receipts').put(receipt);
      });
      this.set({ workflows: this.snap.workflows.map((w) => (w.id === runId ? updated : w)), receipts: [...this.snap.receipts, receipt] });
      return updated;
    });
  }

  toggleChecklistItem(runId: string, itemId: string): Promise<WorkflowRun> {
    return this.enqueue(async () => {
      const run = this.snap.workflows.find((w) => w.id === runId);
      if (!run) throw new Error(`Workflow ${runId} not found`);
      if (!run.checklist.some((c) => c.id === itemId)) return run;
      const checklist_checked = { ...(run.checklist_checked ?? {}) };
      checklist_checked[itemId] = !checklist_checked[itemId];
      const updated: WorkflowRun = { ...run, checklist_checked };
      await this.persist((tx) => {
        void tx.objectStore('workflows').put(updated);
      });
      this.set({ workflows: this.snap.workflows.map((w) => (w.id === runId ? updated : w)) });
      return updated;
    });
  }

  // ---------------------------------------------------------------- RBAC + MCP
  setOverride(role: Role, tool: ToolName, next: CellOverride | undefined): Promise<void> {
    return this.enqueue(async () => {
      const overrides = { ...this.snap.overrides };
      const key = cellKey(role, tool);
      if (next) overrides[key] = next;
      else delete overrides[key];
      const sod = sodViolations(overrides).filter((v) => v.role === role).map((v) => v.rule);
      const receipt = await buildReceipt(this.snap.receipts.at(-1), 'people_ops', next ? `rbac.${next}` : 'rbac.inherit', { role, tool, state: next ?? 'inherited', sod_conflict: sod }, nowIso());
      await this.persist((tx) => {
        if (next) void tx.objectStore('rbac').put({ key, state: next });
        else void tx.objectStore('rbac').delete(key);
        void tx.objectStore('receipts').put(receipt);
      });
      this.set({ overrides, receipts: [...this.snap.receipts, receipt] });
    });
  }

  resetOverrides(): Promise<number> {
    return this.enqueue(async () => {
      const cleared = Object.keys(this.snap.overrides).sort();
      const receipt = await buildReceipt(
        this.snap.receipts.at(-1),
        'people_ops',
        'rbac.reset',
        { cleared_count: cleared.length, cleared_cells: cleared, state: 'baseline', sod_conflict: [] },
        nowIso(),
      );
      await this.persist((tx) => {
        void tx.objectStore('rbac').clear();
        void tx.objectStore('receipts').put(receipt);
      });
      this.set({ overrides: {}, receipts: [...this.snap.receipts, receipt] });
      return cleared.length;
    });
  }

  invokeTool(role: Role, tool: ToolName, argsText: string): Promise<Invocation> {
    return this.enqueue(async () => {
      const t0 = performance.now();
      const now = Date.now();
      this.calls = this.calls.filter((c) => now - c.t < RATE_LIMIT.windowMs);
      const recent = this.calls.filter((c) => c.role === role).length;
      const scan = await this.scan(argsText);
      const sod = sodViolations(this.snap.overrides).filter((v) => v.role === role).map((v) => v.rule);
      const v = evaluateCall({ role, tool, overrides: this.snap.overrides, injection: scan.injection, recentCalls: recent });
      if (v.verdict !== 'RATE_LIMITED') this.calls.push({ role, t: now });
      const receipt = await buildReceipt(this.snap.receipts.at(-1), role, 'mcp.invoke', {
        tool, verdict: v.verdict, policy_rule: v.policy_rule, sod_conflict: sod, args_sha256: scan.sanitized_sha256, args_withheld: withheldSummary(scan),
      }, nowIso());
      const span: OtelSpan = {
        trace_id: randomHex(16),
        span_id: randomHex(8),
        name: `mcp.tools/call ${tool}`,
        duration_ms: Math.max(0.01, Math.round((performance.now() - t0) * 100) / 100),
        status: v.verdict === 'ALLOW_READ_ONLY' ? 'OK' : 'ERROR',
        attributes: { 'mcp.role': role, 'mcp.tool': tool, 'policy.rule': v.policy_rule, 'policy.verdict': v.verdict, 'sod.conflict': sod.join(',') || 'none', 'receipt.seq': receipt.seq },
      };
      const inv: Invocation = {
        id: `inv-${String(receipt.seq).padStart(4, '0')}`,
        ts: receipt.ts, role, tool, verdict: v.verdict, policy_rule: v.policy_rule, reason: v.reason, sod_conflict: sod,
        sanitized_args: scan.sanitized, result: toolResult(tool, v.verdict), span, receipt_seq: receipt.seq,
      };
      await this.persist((tx) => {
        void tx.objectStore('invocations').put(inv);
        void tx.objectStore('receipts').put(receipt);
      });
      this.set({ invocations: [inv, ...this.snap.invocations], receipts: [...this.snap.receipts, receipt] });
      return inv;
    });
  }

  // ---------------------------------------------------------------- PII rules + prefs
  addRule(name: string, pattern: string): Promise<CustomRule> {
    return this.enqueue(async () => {
      const problem = validateCustomPattern(pattern);
      if (problem) throw new Error(problem);
      const rule: CustomRule = { id: `rule-${randomHex(4)}`, name: name.trim() || 'CUSTOM', pattern, enabled: true };
      const receipt = await buildReceipt(this.snap.receipts.at(-1), 'people_ops', 'pii.rule_added', { rule_id: rule.id, name: rule.name, pattern }, nowIso());
      await this.persist((tx) => {
        void tx.objectStore('rules').put(rule);
        void tx.objectStore('receipts').put(receipt);
      });
      this.set({ rules: [...this.snap.rules, rule], receipts: [...this.snap.receipts, receipt] });
      return rule;
    });
  }

  updateCustomRule(id: string, name: string, pattern: string): Promise<CustomRule> {
    return this.enqueue(async () => {
      const rule = this.snap.rules.find((r) => r.id === id);
      if (!rule) throw new Error(`Custom rule ${id} not found`);
      const problem = validateCustomPattern(pattern);
      if (problem) throw new Error(problem);
      const next: CustomRule = { ...rule, name: name.trim() || 'CUSTOM', pattern };
      const receipt = await buildReceipt(
        this.snap.receipts.at(-1),
        'people_ops',
        'pii.rule_updated',
        { rule_id: id, name: next.name, pattern: next.pattern, previous_name: rule.name },
        nowIso(),
      );
      await this.persist((tx) => {
        void tx.objectStore('rules').put(next);
        void tx.objectStore('receipts').put(receipt);
      });
      this.set({ rules: this.snap.rules.map((r) => (r.id === id ? next : r)), receipts: [...this.snap.receipts, receipt] });
      return next;
    });
  }

  updateRule(id: string, patch: Partial<Pick<CustomRule, 'enabled'>>, remove = false): Promise<void> {
    return this.enqueue(async () => {
      const rule = this.snap.rules.find((r) => r.id === id);
      if (!rule) return;
      const next = { ...rule, ...patch };
      const receipt = await buildReceipt(this.snap.receipts.at(-1), 'people_ops', remove ? 'pii.rule_removed' : next.enabled ? 'pii.rule_enabled' : 'pii.rule_disabled', { rule_id: id, name: rule.name }, nowIso());
      await this.persist((tx) => {
        if (remove) void tx.objectStore('rules').delete(id);
        else void tx.objectStore('rules').put(next);
        void tx.objectStore('receipts').put(receipt);
      });
      this.set({ rules: remove ? this.snap.rules.filter((r) => r.id !== id) : this.snap.rules.map((r) => (r.id === id ? next : r)), receipts: [...this.snap.receipts, receipt] });
    });
  }

  setPrefs(patch: Partial<Omit<Prefs, 'v' | 'seed'>>) {
    const prefs = { ...this.snap.prefs, ...patch };
    const ok = writePrefs(prefs);
    this.set({ prefs, notice: ok ? this.snap.notice : 'Browser storage is full or blocked. Preferences stay in this tab only.' });
  }

  resetPolicy(): void {
    this.setPrefs({ policy: { ...DEFAULT_POLICY } });
  }

  // ---------------------------------------------------------------- ledger utilities
  async exportCheckpoint(): Promise<Checkpoint> {
    const head = this.snap.receipts.at(-1);
    if (!head) throw new Error('Ledger is empty');
    let row = this.db ? await this.db.get('keys', 'checkpoint-signing') : undefined;
    if (!row) {
      let pair: CryptoKeyPair;
      let algorithm = 'Ed25519';
      try {
        pair = (await crypto.subtle.generateKey({ name: 'Ed25519' }, false, ['sign', 'verify'])) as CryptoKeyPair;
      } catch {
        algorithm = 'ECDSA-P256-SHA256';
        pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify'])) as CryptoKeyPair;
      }
      const publicJwk = await crypto.subtle.exportKey('jwk', pair.publicKey);
      row = { name: 'checkpoint-signing', key: pair.privateKey, publicJwk, algorithm };
      if (this.db) await this.db.put('keys', row);
    }
    const ts = nowIso();
    const message = utf8(jcs({ seq: head.seq, head_hash: head.hash, ts }));
    const isEd = row.algorithm === 'Ed25519';
    const signAlg = isEd ? { name: 'Ed25519' } : { name: 'ECDSA', hash: 'SHA-256' };
    const signature = await crypto.subtle.sign(signAlg, row.key, message);
    const pub = await crypto.subtle.importKey('jwk', row.publicJwk!, isEd ? { name: 'Ed25519' } : { name: 'ECDSA', namedCurve: 'P-256' }, true, ['verify']);
    const verified = await crypto.subtle.verify(signAlg, pub, signature, message);
    return {
      format: 'guardflow-checkpoint', v: 1, seq: head.seq, head_hash: head.hash, ts, algorithm: row.algorithm ?? 'Ed25519',
      public_jwk: row.publicJwk!, signature_b64url: b64url(signature), verified_locally: verified, notice: CHECKPOINT_NOTICE,
    };
  }

  verifyCheckpoint(data: unknown): Promise<CheckpointVerifyResult> {
    return verifyCheckpoint(data, this.snap.receipts);
  }

  exportState() {
    const { prefs, workflows, receipts, invocations, overrides, rules } = this.snap;
    return {
      format: 'guardflow-state', v: 1, seed: SEED, seed_key_mode: this.keyMode, exported_at: nowIso(),
      note: 'Raw HR notes typed in this session are never exported; only sanitized prompts and hashes leave the tab.',
      prefs, workflows, receipts, invocations, rbac: overrides, rules,
    };
  }

  importState(data: unknown): Promise<{ receipts: number; workflows: number }> {
    return this.enqueue(async () => {
      const d = data as ReturnType<Engine['exportState']>;
      if (!d || typeof d !== 'object' || d.format !== 'guardflow-state' || d.v !== 1 || d.seed !== SEED) {
        throw new Error('Not a GuardFlow v1 state file for seed 20261207.');
      }
      if ((d.seed_key_mode ?? 'seed') !== this.keyMode) {
        throw new Error('Import refused. Open the console in the same key mode as the exported workspace.');
      }
      if (![d.workflows, d.receipts, d.invocations, d.rules].every(Array.isArray) || typeof d.rbac !== 'object' || d.rbac === null) {
        throw new Error('State file is missing workflows, receipts, invocations, rules, or rbac.');
      }
      const report = await verifyChain(d.receipts);
      if (!report.valid) throw new Error(`Import refused: receipt chain breaks at seq #${report.first_broken_seq}.`);
      const overrides: Overrides = {};
      for (const [k, v] of Object.entries(d.rbac)) if (v === 'grant' || v === 'revoke') overrides[k] = v;
      await this.persist((tx) => {
        for (const name of DATA_STORES) void tx.objectStore(name).clear();
        for (const r of d.receipts) void tx.objectStore('receipts').put(r);
        for (const w of d.workflows) void tx.objectStore('workflows').put(w);
        for (const i of d.invocations) void tx.objectStore('invocations').put(i);
        for (const r of d.rules) void tx.objectStore('rules').put(r);
        for (const [key, state] of Object.entries(overrides)) void tx.objectStore('rbac').put({ key, state });
        void tx.objectStore('meta').put({ key: 'seed', value: SEED });
        void tx.objectStore('meta').put({ key: 'seed_key_mode', value: this.keyMode });
        void tx.objectStore('meta').put({ key: 'seed_head', value: this.snap.seedHead });
        void tx.objectStore('meta').put({ key: 'seed_count', value: this.snap.seedCount });
      });
      this.undoSnapshot = null;
      this.set({
        workflows: d.workflows, receipts: [...d.receipts].sort((a, b) => a.seq - b.seq), invocations: d.invocations, rules: d.rules, overrides, canUndoReset: false,
      });
      if (d.prefs) this.setPrefs({ policy: { ...DEFAULT_POLICY, ...d.prefs.policy } });
      return { receipts: d.receipts.length, workflows: d.workflows.length };
    });
  }

  reset(): Promise<void> {
    return this.enqueue(async () => {
      const keyRows = this.db ? await this.db.getAll('keys').catch(() => [] as KeyRow[]) : [];
      const preReset: UndoSnapshot | null = this.snap.status === 'ready'
        ? {
            prefs: structuredClone(this.snap.prefs),
            workflows: structuredClone(this.snap.workflows),
            receipts: structuredClone(this.snap.receipts),
            invocations: structuredClone(this.snap.invocations),
            overrides: structuredClone(this.snap.overrides),
            rules: structuredClone(this.snap.rules),
            seedHead: this.snap.seedHead,
            seedCount: this.snap.seedCount,
            session: new Map(this.session),
            calls: [...this.calls],
            keyRows,
            workspaceKey: this.currentKey,
          }
        : null;
      this.broadcast('reset-start');
      this.db?.close();
      this.db = null;
      if (typeof indexedDB !== 'undefined') await dropLedger().catch(() => undefined);
      try {
        localStorage.removeItem(LS_KEY);
      } catch {
        /* storage blocked */
      }
      this.session.clear();
      this.calls = [];
      await this.openDb();
      const key = await this.workspaceKey();
      this.currentKey = key;
      piiClient.init(key);
      await this.seedAll();
      const prefs: Prefs = { ...defaultPrefs(), theme: this.snap.prefs.theme, profile: this.snap.prefs.profile };
      writePrefs(prefs);
      this.undoSnapshot = preReset;
      this.set({ prefs, notice: '', canUndoReset: preReset !== null });
      this.broadcast('reset-done');
    });
  }

  undoReset(): Promise<boolean> {
    return this.enqueue(async () => {
      const saved = this.undoSnapshot;
      if (!saved) return false;
      await this.persist((tx) => {
        for (const name of DATA_STORES) void tx.objectStore(name).clear();
        for (const r of saved.receipts) void tx.objectStore('receipts').put(r);
        for (const w of saved.workflows) void tx.objectStore('workflows').put(w);
        for (const i of saved.invocations) void tx.objectStore('invocations').put(i);
        for (const r of saved.rules) void tx.objectStore('rules').put(r);
        for (const [key, state] of Object.entries(saved.overrides)) void tx.objectStore('rbac').put({ key, state });
        if (saved.keyRows.length) {
          void tx.objectStore('keys').clear();
          for (const row of saved.keyRows) void tx.objectStore('keys').put(row);
        }
        void tx.objectStore('meta').put({ key: 'seed', value: SEED });
        void tx.objectStore('meta').put({ key: 'seed_key_mode', value: this.keyMode });
        void tx.objectStore('meta').put({ key: 'seed_head', value: saved.seedHead });
        void tx.objectStore('meta').put({ key: 'seed_count', value: saved.seedCount });
      }, true, null);
      this.undoSnapshot = null;
      const key = saved.workspaceKey ?? (await this.workspaceKey());
      this.currentKey = key;
      piiClient.init(key);
      this.session.clear();
      for (const [k, v] of saved.session) this.session.set(k, v);
      this.calls = [...saved.calls];
      const ok = writePrefs(saved.prefs);
      this.set({
        prefs: saved.prefs,
        workflows: saved.workflows,
        receipts: saved.receipts,
        invocations: saved.invocations,
        overrides: saved.overrides,
        rules: saved.rules,
        seedHead: saved.seedHead,
        seedCount: saved.seedCount,
        canUndoReset: false,
        notice: ok ? '' : 'Browser storage is full or blocked. Preferences stay in this tab only.',
      });
      this.broadcast('restored');
      return true;
    });
  }

  clearUndoReset(): void {
    if (!this.undoSnapshot && !this.snap.canUndoReset) return;
    this.undoSnapshot = null;
    this.set({ canUndoReset: false });
  }
}

export const engine = new Engine();
