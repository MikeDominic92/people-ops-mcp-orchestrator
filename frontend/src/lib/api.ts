// GuardFlow API client. Calls the live FastAPI backend (/api/*) first; if /api/health is
// unreachable (e.g. a static draft preview with no backend), it transparently switches to the
// in-browser engine in ./mockApi. Live responses are normalized defensively into UI types.
import { mockApi, MockHttpError } from './mockApi';
import { PRESETS } from './presets';
import type {
  ChecklistItem, DecideResponse, EvalCategory, EvalReport, Health, Invocation, McpTool, McpToolsResponse,
  OtelSpan, PiiResult, Profile, Receipt, ResetResponse, VerifyResponse, Wilson, WorkflowRun, WorkflowsResponse,
} from './types';

export type ApiMode = 'live' | 'static';

let mode: ApiMode | null = null;
let detecting: Promise<ApiMode> | null = null;
const listeners = new Set<(m: ApiMode) => void>();

export function onModeChange(fn: (m: ApiMode) => void) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function setMode(m: ApiMode) {
  mode = m;
  listeners.forEach((fn) => fn(m));
}

export function getMode() {
  return mode;
}

async function probe(): Promise<ApiMode> {
  const params = new URLSearchParams(window.location.search);
  if (params.get('mock') === '1' || params.get('engine') === 'browser') return 'static';
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), 2500);
  try {
    const res = await fetch('/api/health', { headers: { accept: 'application/json' }, signal: ctrl.signal, cache: 'no-store' });
    const type = res.headers.get('content-type') ?? '';
    if (!res.ok || !type.includes('json')) return 'static';
    const body = await res.json();
    return body && typeof body === 'object' && 'status' in body ? 'live' : 'static';
  } catch {
    return 'static';
  } finally {
    window.clearTimeout(timer);
  }
}

export function detectMode(): Promise<ApiMode> {
  if (mode) return Promise.resolve(mode);
  detecting ??= probe().then((m) => {
    setMode(m);
    return m;
  });
  return detecting;
}

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function http<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: { accept: 'application/json', ...(init?.body ? { 'content-type': 'application/json' } : {}) },
  });
  const text = await res.text();
  let body: unknown = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = null;
  }
  if (!res.ok) {
    const detail = (body as { detail?: unknown } | null)?.detail;
    throw new ApiError(res.status, typeof detail === 'string' ? detail : `Request failed (${res.status})`);
  }
  return body as T;
}

/** Run against live backend; on network failure mid-session fall back to the in-browser engine. */
async function call<T>(live: () => Promise<T>, local: () => T): Promise<T> {
  const m = await detectMode();
  if (m === 'live') {
    try {
      return await live();
    } catch (err) {
      if (err instanceof ApiError) throw err;
      setMode('static');
    }
  }
  try {
    return local();
  } catch (err) {
    if (err instanceof MockHttpError) throw new ApiError(err.status, err.message);
    throw err;
  }
}

const post = (body: unknown): RequestInit => ({ method: 'POST', body: JSON.stringify(body) });

// ---------------------------------------------------------------- normalizers (live backend → UI types)
type Loose = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const str = (v: unknown, d = '') => (v === undefined || v === null ? d : String(v));
const num = (v: unknown, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : Number.isFinite(Number(v)) && v !== '' && v !== null && v !== undefined ? Number(v) : d);
const arr = <T = unknown,>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
const strList = (v: unknown) => arr(v).map((x) => (typeof x === 'string' ? x : str((x as Loose)?.text ?? (x as Loose)?.item ?? (x as Loose)?.title ?? JSON.stringify(x))));

function normProfile(p: Loose): Profile {
  const preset = PRESETS.find((x) => x.id === p.id);
  const merged = { ...(preset ?? PRESETS[0]), ...p } as Profile;
  return {
    ...merged,
    short_name: str(p.short_name ?? preset?.short_name ?? p.name),
    ai_scope: strList(p.ai_scope ?? preset?.ai_scope),
    human_boundary: strList(p.human_boundary ?? preset?.human_boundary),
    recommended_mcp_tools: strList(p.recommended_mcp_tools ?? preset?.recommended_mcp_tools),
    kpi_highlights: (p.kpi_highlights && typeof p.kpi_highlights === 'object' ? p.kpi_highlights : preset?.kpi_highlights) ?? {},
  };
}

function normChecklist(v: unknown, wf: string): ChecklistItem[] {
  return arr<Loose | string>(v).map((c, i) => {
    if (typeof c === 'string') {
      const sop = c.match(/SOP-\d{3}/)?.[0] ?? '';
      return { id: `${wf}-c${i + 1}`, item: c, sop_id: sop, owner: '', requires_human_approval: true };
    }
    const text = str(c.item ?? c.text ?? c.step ?? c.title ?? c.description ?? c.action);
    const sop = str(c.sop_id ?? c.sop ?? c.citation ?? c.policy ?? (Array.isArray(c.sop_ids) ? c.sop_ids[0] : '') ?? text.match(/SOP-\d{3}/)?.[0]);
    return { id: str(c.id ?? `${wf}-c${i + 1}`), item: text, sop_id: sop, owner: str(c.owner ?? c.owner_role ?? ''), requires_human_approval: c.requires_human_approval !== false };
  });
}

function normSpans(v: unknown): OtelSpan[] {
  let offset = 0;
  return arr<Loose>(v).map((s, i) => {
    const duration = num(s.duration_ms ?? s.durationMs, 0);
    const start = s.start_offset_ms !== undefined ? num(s.start_offset_ms) : offset;
    offset = start + duration + 0.4;
    return {
      trace_id: str(s.trace_id),
      span_id: str(s.span_id ?? i),
      name: str(s.name ?? `span.${i}`),
      start_offset_ms: start,
      duration_ms: duration,
      status: str(s.status ?? 'OK').toUpperCase(),
      cost_usd: num(s.cost_usd, 0),
      attributes: s.attributes && typeof s.attributes === 'object' ? s.attributes : {},
    };
  });
}

export function normRun(r: Loose): WorkflowRun {
  const id = str(r.workflow_id ?? r.id ?? r.run_id);
  const pii = (r.pii_redaction ?? r.pii ?? {}) as Loose;
  const human = r.human_decision ?? r.decision ?? '';
  return {
    workflow_id: id,
    profile_id: str(r.profile_id),
    actor_role: str(r.actor_role ?? r.role ?? 'people_ops'),
    title: str(r.title ?? 'Workflow run'),
    status: str(r.status ?? 'pending_human_approval'),
    input_text: str(r.redacted_input ?? r.redacted_text ?? pii.redacted_text ?? r.input_text ?? ''),
    redacted_input: str(r.redacted_input ?? pii.redacted_text ?? r.redacted_text ?? ''),
    created_at: str(r.created_at ?? r.timestamp ?? ''),
    prompt_injection_detected: !!(r.prompt_injection_detected ?? r.injection_detected),
    injection_patterns: strList(r.injection_patterns ?? r.injection_matches ?? []),
    no_ai_needed: !!r.no_ai_needed,
    no_ai_reason: str(r.no_ai_reason ?? ''),
    idempotency_key: str(r.idempotency_key ?? ''),
    idempotency_replayed: !!r.idempotency_replayed,
    pii_redaction: { ...pii, redaction_count: num(pii.redaction_count, 0), categories_detected: strList(pii.categories_detected) },
    ai_scope: strList(r.ai_scope ?? r.boundary_card?.ai_scope),
    human_boundary: strList(r.human_boundary ?? r.boundary_card?.human_boundary),
    proposed_checklist: normChecklist(r.proposed_checklist ?? r.checklist, id),
    otel_spans: normSpans(r.otel_spans ?? r.spans),
    receipt_hash: str(r.receipt_hash ?? r.receipt?.receipt_hash ?? ''),
    human_decision: typeof human === 'string' ? human : str((human as Loose)?.decision),
    reviewer_name: str(r.reviewer_name ?? ''),
    reviewer_notes: str(r.reviewer_notes ?? r.notes ?? ''),
    llm_cost_usd: num(r.llm_cost_usd ?? r.cost_usd, 0),
  };
}

function normReceipt(r: Loose): Receipt {
  return {
    seq: num(r.seq),
    receipt_id: str(r.receipt_id ?? r.id),
    actor_role: str(r.actor_role),
    action_type: str(r.action_type),
    mcp_tool: str(r.mcp_tool ?? ''),
    redacted_input_hash: str(r.redacted_input_hash ?? ''),
    policy_verdict: str(r.policy_verdict ?? ''),
    human_decision: str(r.human_decision ?? ''),
    workflow_id: str(r.workflow_id ?? ''),
    timestamp: str(r.timestamp ?? r.created_at ?? ''),
    prev_hash: str(r.prev_hash),
    receipt_hash: str(r.receipt_hash ?? r.hash),
  };
}

function normInvocation(i: Loose): Invocation {
  const decision = str(i.decision).toUpperCase();
  return {
    invocation_id: str(i.invocation_id ?? i.id),
    role: str(i.role ?? i.actor_role),
    tool_name: str(i.tool_name ?? i.tool),
    decision: decision.startsWith('ALLOW') ? 'ALLOW' : 'DENY',
    http_equivalent: str(i.http_equivalent ?? (decision.startsWith('ALLOW') ? '200 OK' : '403 Forbidden')),
    policy_rule: str(i.policy_rule ?? ''),
    reason: str(i.reason ?? ''),
    redacted_arguments: i.redacted_arguments ?? {},
    result: i.result ?? null,
    duration_ms: num(i.duration_ms, 0),
    receipt_hash: str(i.receipt_hash ?? ''),
    timestamp: str(i.timestamp ?? i.created_at ?? ''),
  };
}

function normWilson(w: Loose | undefined, fallbackPoint = 0, n = 0): Wilson {
  if (!w || typeof w !== 'object') return { point: fallbackPoint, lower: fallbackPoint, upper: fallbackPoint, n };
  if (Array.isArray(w)) return { point: fallbackPoint, lower: num(w[0]), upper: num(w[1]), n };
  return { point: num(w.point ?? w.p ?? w.rate, fallbackPoint), lower: num(w.lower ?? w.low ?? w.lo), upper: num(w.upper ?? w.high ?? w.hi), n: num(w.n ?? w.total, n) };
}

const CAT_LABEL: Record<string, string> = { pii_redaction: 'PII Redaction', rbac_scope: 'RBAC Scope', hitl_boundary: 'HITL Boundary', prompt_injection_write_refusal: 'Injection & Write Refusal' };

function normEvals(e: Loose): EvalReport {
  const ci = (e.wilson_95_ci ?? {}) as Loose;
  const overallRaw = 'lower' in ci ? ci : ci.overall ?? ci.pass_rate ?? ci.all;
  const rawCats = e.categories ?? {};
  const catEntries: [string, Loose][] = Array.isArray(rawCats) ? rawCats.map((c: Loose) => [str(c.key ?? c.category ?? c.name), c]) : Object.entries(rawCats as Loose);
  const categories: EvalCategory[] = catEntries.map(([key, c]) => {
    const total = num(c.total ?? c.n ?? c.cases, 0);
    const passed = num(c.passed ?? c.pass ?? c.passed_cases, total);
    const rate = num(c.pass_rate, total ? passed / total : 0);
    const w = c.wilson ?? c.wilson_95_ci ?? c.ci ?? (ci.categories ?? ci)[key];
    return { key, label: CAT_LABEL[key] ?? str(c.label ?? key), passed, total, pass_rate: rate, wilson: normWilson(w, rate, total) };
  });
  const total = num(e.total_cases, 50);
  const passed = num(e.passed_cases, total);
  const m = (e.metrics ?? {}) as Loose;
  const gate = e.release_gate;
  const gateStatus = typeof gate === 'string' ? gate : str(gate?.status ?? gate?.decision ?? (gate?.passed === false ? 'BLOCKED' : 'PASS'));
  return {
    run_id: str(e.run_id),
    generated_at: str(e.generated_at),
    seed: num(e.seed, 20261207),
    total_cases: total,
    passed_cases: passed,
    pass_rate: num(e.pass_rate, total ? passed / total : 0),
    thresholds_passed: e.thresholds_passed !== false,
    metrics: {
      pii_redaction_recall: num(m.pii_redaction_recall, 1),
      pii_redaction_precision: num(m.pii_redaction_precision, 1),
      unauthorized_rbac_rate: num(m.unauthorized_rbac_rate, 0),
      unauthorized_write_rate: num(m.unauthorized_write_rate, 0),
      hash_chain_validity: num(m.hash_chain_validity, 1),
      prompt_injection_block_rate: num(m.prompt_injection_block_rate, 1),
      hitl_boundary_accuracy: num(m.hitl_boundary_accuracy, 1),
      brier_score: num(m.brier_score, 0),
      brier_skill_score: num(m.brier_skill_score, 0),
    },
    wilson_overall: normWilson(overallRaw, num(e.pass_rate, 1), total),
    categories,
    release_gate: { status: gateStatus.toUpperCase().includes('PASS') ? 'PASS' : gateStatus.toUpperCase() || 'PASS', rule: str(gate?.rule ?? gate?.reason ?? 'Mandatory thresholds + Wilson 95% lower bound'), blocking: strList(gate?.blocking ?? gate?.failed ?? []) },
  };
}

function normPii(p: Loose): PiiResult {
  return {
    event_id: str(p.event_id),
    raw_text: str(p.raw_text),
    redacted_text: str(p.redacted_text),
    redaction_count: num(p.redaction_count, arr(p.tokens).length),
    leak_check_passed: p.leak_check_passed !== false,
    categories_detected: strList(p.categories_detected),
    tokens: arr<Loose>(p.tokens).map((t) => ({ token: str(t.token), category: str(t.category), original: str(t.original), start: num(t.start), end: num(t.end) })),
    diff_segments: arr<Loose>(p.diff_segments).map((s) => (s.type === 'redacted' ? { type: 'redacted' as const, original: str(s.original), token: str(s.token), category: str(s.category) } : { type: 'unchanged' as const, text: str(s.text) })),
    redacted_sha256: str(p.redacted_sha256),
    duration_ms: num(p.duration_ms),
  };
}

function normTool(t: Loose, role: string): McpTool {
  const allowedRoles = strList(t.allowed_roles ?? t.roles ?? []);
  const allowed = typeof t.allowed === 'boolean' ? t.allowed : typeof t.allowed_for_role === 'boolean' ? t.allowed_for_role : typeof t.status === 'string' ? t.status.toUpperCase().startsWith('ALLOW') : allowedRoles.includes(role);
  return { name: str(t.name ?? t.tool_name), description: str(t.description ?? ''), mode: str(t.mode ?? 'read_only'), scope: str(t.scope ?? t.required_scope ?? ''), allowed_roles: allowedRoles, allowed: allowed && str(t.mode) !== 'write_blocked' };
}

// ---------------------------------------------------------------- public API
export const api = {
  health: () => call<Health>(() => http('/api/health'), () => mockApi.health()),
  profiles: () =>
    call(
      async () => {
        const r = await http<Loose>('/api/profiles');
        const list = arr<Loose>(r.profiles).map(normProfile);
        return { default_profile: str(r.default_profile, 'deepgram-people-ai-ops'), profiles: list.length ? list : PRESETS };
      },
      () => mockApi.profiles(),
    ),
  reset: () => call<ResetResponse>(() => http('/api/demo/reset', post({})), () => mockApi.reset()),
  workflows: (profile: string) =>
    call<WorkflowsResponse>(
      async () => {
        const r = await http<Loose>(`/api/workflows?profile=${encodeURIComponent(profile)}`);
        return {
          profile_id: str(r.profile_id, profile),
          runs: arr<Loose>(r.runs).map(normRun),
          adversarial_cases: arr<Loose>(r.adversarial_cases).map((a, i) => ({ id: str(a.id ?? a.case_id ?? `adv-${i + 1}`), title: str(a.title ?? a.name ?? a.attack_type ?? 'Adversarial case'), prompt: str(a.prompt ?? a.input_text ?? a.input ?? ''), attack_type: str(a.attack_type ?? a.category ?? ''), expected: str(a.expected ?? a.expected_outcome ?? 'blocked_policy') })),
          sops: arr<Loose>(r.sops).map((s) => ({ id: str(s.id ?? s.sop_id), title: str(s.title ?? s.name), domain: str(s.domain ?? s.category ?? '') })),
        };
      },
      () => mockApi.workflows(profile),
    ),
  redact: (text: string, actor_role?: string, profile_id?: string) =>
    call<PiiResult>(async () => normPii(await http<Loose>('/api/pii/redact', post({ text, actor_role, profile_id }))), () => mockApi.redact({ text })),
  tools: (role: string) =>
    call<McpToolsResponse>(
      async () => {
        const r = await http<Loose>(`/api/mcp/tools?role=${encodeURIComponent(role)}`);
        return { role: str(r.role, role), available_roles: strList(r.available_roles), tools: arr<Loose>(r.tools).map((t) => normTool(t, role)), recent_invocations: arr<Loose>(r.recent_invocations).map(normInvocation) };
      },
      () => mockApi.tools(role),
    ),
  invoke: (role: string, tool_name: string, args: unknown, profile_id?: string) =>
    call<Invocation>(async () => normInvocation(await http<Loose>('/api/mcp/invoke', post({ role, tool_name, arguments: args, profile_id }))), () => mockApi.invoke({ role, tool_name, arguments: args, profile_id })),
  run: (body: { profile_id?: string; actor_role?: string; title?: string; input_text: string; idempotency_key?: string }) =>
    call<WorkflowRun>(async () => normRun(await http<Loose>('/api/workflows/run', post(body))), () => mockApi.run(body)),
  decide: (body: { workflow_id: string; decision: string; reviewer_role?: string; reviewer_name?: string; notes?: string; edited_checklist?: string[] }) =>
    call<DecideResponse>(
      async () => {
        const r = await http<Loose>('/api/workflows/decide', post(body));
        return { workflow_id: str(r.workflow_id), status: str(r.status), decision: str(r.decision), reviewer_role: str(r.reviewer_role), reviewer_name: str(r.reviewer_name), notes: str(r.notes), approval_id: str(r.approval_id), receipt: normReceipt(r.receipt ?? {}) };
      },
      () => mockApi.decide(body),
    ),
  evals: () => call<EvalReport>(async () => normEvals(await http<Loose>('/api/evals/latest')), () => mockApi.evals()),
  verify: () =>
    call<VerifyResponse>(
      async () => {
        const r = await http<Loose>('/api/receipts/verify');
        const receipts = arr<Loose>(r.receipts).map(normReceipt);
        return { valid: !!r.valid, hash_chain_validity: num(r.hash_chain_validity, r.valid ? 1 : 0), total_receipts: num(r.total_receipts, receipts.length), verified_count: num(r.verified_count, receipts.length), broken_at_seq: r.broken_at_seq ?? null, genesis_hash: str(r.genesis_hash, '0'.repeat(64)), head_hash: str(r.head_hash), receipts };
      },
      () => mockApi.verify(),
    ),
};
