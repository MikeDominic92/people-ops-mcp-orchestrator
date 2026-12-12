import { z } from 'zod';
import { sha256Hex } from '@gf-engine/crypto';
import { buildReceipt, verifyChain } from '@gf-engine/ledger';
import { detectInjection } from '@gf-engine/pii-core';
import {
  cellKey, effective, evaluateCall, nextOverride, ROLES, sodViolations, TOOLS, type Overrides,
} from '@gf-engine/rbac';
import { DEFAULT_PROFILE, seedRuns, seedTs } from '@gf-engine/seedData';
import type { Role, ToolName } from '@gf-engine/types';
import { scanNote, TOKEN } from './privacy';

export const REVIEWER = 'Elena Vance';
export const REVIEW_ROLE = 'hrbp_approver';
export const SIMULATION = 'synthetic human-approval simulation';
export const role = z.enum(ROLES.map(r => r.id));
export const tool = z.enum(TOOLS.map(t => t.name));
export const decision = z.enum(['approve', 'request_edit', 'reject']);
export const setting = z.enum(['grant', 'revoke', 'inherit']);
export const workflowId = z.string().regex(/^wf-\d{3,12}$/);
const digest = z.string().regex(/^[0-9a-f]{64}$/);
const intake = z.strictObject({
  workflow_id: workflowId,
  sanitized_sha256: digest,
  tokens: z.array(z.string().regex(new RegExp(`^${TOKEN.source}$`))).max(500),
});
const review = z.strictObject({
  workflow_id: workflowId, decision,
  reviewer: z.literal(REVIEWER), role: z.literal(REVIEW_ROLE), label: z.literal(SIMULATION),
});
const permission = z.strictObject({ role, tool, override: setting });
const entry = z.object({
  seq: z.int().positive(), ts: z.iso.datetime(), prev_hash: digest, hash: digest,
}).strict();
const receipt = z.discriminatedUnion('action', [
  entry.extend({ action: z.literal('workflow.submitted'), actor: z.literal('people_ops'), payload: intake }),
  entry.extend({ action: z.literal('workflow.decided'), actor: z.literal(REVIEW_ROLE), payload: review }),
  entry.extend({ action: z.literal('permission.changed'), actor: z.literal(REVIEW_ROLE), payload: permission }),
]);

// Only the typed receipt log is durable. No note prose, arbitrary arguments or raw spans.
export const journal = z.strictObject({
  revision: z.int().positive(),
  receipts: z.array(receipt).min(3),
});
type Journal = z.infer<typeof journal>;
type Workflow = z.infer<typeof intake> & { decision?: z.infer<typeof review> };
export type Workspace = Journal & { workflows: Workflow[]; overrides: Overrides };
export type Change =
  | { name: 'gf_app_submit_note'; args: { sanitized: string } }
  | { name: 'gf_app_decide_workflow'; args: { workflow_id: string; decision: z.infer<typeof decision>; expected_revision: number } }
  | { name: 'gf_app_toggle_rbac_override'; args: { role: Role; tool: ToolName; override?: z.infer<typeof setting>; expected_revision?: number } }
  | { name: 'gf_app_reset_demo'; args: { expected_revision?: number } };

export class Refusal extends Error {
  constructor(readonly code: string, message: string, readonly conflicts: string[] = []) {
    super(message);
  }
}

function withOverride(overrides: Overrides, change: z.infer<typeof permission>) {
  const result = { ...overrides };
  const key = cellKey(change.role, change.tool);
  if (change.override === 'inherit') delete result[key];
  else result[key] = change.override;
  return result;
}

export function checkPermission(overrides: Overrides, role: Role, tool: ToolName) {
  const mode = TOOLS.find(t => t.name === tool)!.mode;
  const call = evaluateCall({ role, tool, overrides, recentCalls: 0, injection: [] });
  const held = effective(overrides, role, tool);
  const allowed = call.verdict === 'ALLOW_READ_ONLY';
  const proposed = withOverride(overrides, { role, tool, override: 'grant' });
  // A write always requires a human, including when the role also lacks scope.
  const verdict = mode === 'write' ? 'BLOCKED_WRITE_REQUIRES_HUMAN'
    : String(call.verdict) === 'BLOCKED_SOD' ? 'BLOCKED_SOD'
    : !allowed ? 'BLOCKED_RBAC' : mode === 'propose_only' ? 'PROPOSE_ONLY' : 'ALLOW_READ_ONLY';
  return {
    role, tool, mode, effective: held, allowed, verdict, policy_rule: call.policy_rule,
    sod_conflicts: sodViolations(proposed).map(c => c.rule),
  };
}

export function project(log: Journal): Workspace {
  const workflows = new Map<string, Workflow>();
  let overrides: Overrides = {};
  for (const event of log.receipts) {
    if (event.action === 'workflow.submitted') {
      workflows.set(event.payload.workflow_id, { ...event.payload });
    } else if (event.action === 'workflow.decided') {
      const run = workflows.get(event.payload.workflow_id);
      if (!run || run.decision) throw new Error('Invalid review history');
      run.decision = event.payload;
    } else {
      overrides = withOverride(overrides, event.payload);
      if (sodViolations(overrides).length) throw new Error('Invalid permission history');
    }
  }
  return { ...log, workflows: [...workflows.values()], overrides };
}

async function submit(log: Journal, workflow_id: string, sanitized: string, ts: string) {
  const tokens = sanitized.match(TOKEN) ?? [];
  const payload = { workflow_id, tokens, sanitized_sha256: await sha256Hex(sanitized) };
  log.receipts.push(receipt.parse(await buildReceipt(log.receipts.at(-1), 'people_ops', 'workflow.submitted', payload, ts)));
}

export async function seedWorkspace(revision = 1) {
  const log: Journal = { revision, receipts: [] };
  const queue = seedRuns().filter(r => r.profile_id === DEFAULT_PROFILE && r.kind === 'you');
  for (const run of queue) {
    const scan = await scanNote(run.text);
    await submit(log, run.id, scan.sanitized, seedTs(log.receipts.length + 1));
  }
  return project(log);
}

export async function applyChange(state: Workspace, change: Change): Promise<Workspace> {
  if ('expected_revision' in change.args && change.args.expected_revision !== undefined &&
      change.args.expected_revision !== state.revision) {
    throw new Refusal('STALE_REVISION', 'The workspace changed. Refresh before making a decision.');
  }
  const revision = state.revision + 1;
  if (change.name === 'gf_app_reset_demo') return seedWorkspace(revision);
  if (!(await verifyChain(state.receipts)).valid) {
    throw new Refusal('BROKEN_CHAIN', 'The receipt chain is broken. Reset the demo to start over.');
  }

  const log = { revision, receipts: [...state.receipts] };
  const ts = new Date().toISOString();
  const last = log.receipts.at(-1);
  if (change.name === 'gf_app_submit_note') {
    const { sanitized } = change.args;
    const scan = await scanNote(sanitized);
    if (scan.spans.length || scan.sanitized !== sanitized || detectInjection(sanitized).length) {
      throw new Refusal('UNSAFE_NOTE', 'Only locally sanitized notes are accepted.');
    }
    await submit(log, `wf-${1000 + revision}`, sanitized, ts);
  } else if (change.name === 'gf_app_decide_workflow') {
    const { workflow_id, decision } = change.args;
    const run = state.workflows.find(w => w.workflow_id === workflow_id);
    if (!run) throw new Refusal('UNKNOWN_WORKFLOW', 'This item is no longer in the queue.');
    if (run.decision) throw new Refusal('ALREADY_DECIDED', 'A decision has already been recorded.');
    const payload = { workflow_id, decision, reviewer: REVIEWER, role: REVIEW_ROLE, label: SIMULATION };
    log.receipts.push(receipt.parse(await buildReceipt(last, REVIEW_ROLE, 'workflow.decided', payload, ts)));
  } else {
    const { role, tool } = change.args;
    const current = state.overrides[cellKey(role, tool)];
    const override = change.args.override ?? nextOverride(current) ?? 'inherit';
    const payload = { role, tool, override };
    const conflicts = sodViolations(withOverride(state.overrides, payload));
    if (conflicts.length) {
      throw new Refusal('SOD_CONFLICT', 'Separation of duties prevents this change.', conflicts.map(c => c.rule));
    }
    log.receipts.push(receipt.parse(await buildReceipt(last, REVIEW_ROLE, 'permission.changed', payload, ts)));
  }
  return project(log);
}
