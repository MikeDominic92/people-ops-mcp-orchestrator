// Read-first RBAC permission model for MCP tools, separation-of-duties rules, and the deterministic
// tool-call evaluator behind the "Test Tool Call as Role" runner.
import type { CellOverride, McpVerdict, Role, ToolName } from './types';

export const ROLES: { id: Role; label: string; note: string }[] = [
  { id: 'people_ops', label: 'People Ops', note: 'AI-assist role. Drafts and reads, never writes.' },
  { id: 'hiring_manager', label: 'Hiring Manager', note: 'AI-assist role scoped to their own hires.' },
  { id: 'employee_self_service', label: 'Employee Self-Service', note: 'AI-assist role for the employee themself.' },
  { id: 'hrbp_approver', label: 'HRBP Approver', note: 'Named human approver. Only role that may hold write tools.' },
  { id: 'audit_observer', label: 'Audit Observer', note: 'Read-only observer for compliance review.' },
];

export interface ToolDef {
  name: ToolName;
  mode: 'read_only' | 'propose_only' | 'sensitive_read' | 'write';
  scope: string;
  backend: string;
  description: string;
}

export const TOOLS: ToolDef[] = [
  { name: 'read_hris_profile', mode: 'read_only', scope: 'hris:read:profile', backend: 'hris_read_onboarding_status', description: 'Read a tokenized HRIS profile and onboarding status.' },
  { name: 'draft_onboarding_checklist', mode: 'propose_only', scope: 'workflow:propose', backend: 'workflow_propose_checklist', description: 'Draft an SOP-cited checklist. Proposal only, never executes.' },
  { name: 'update_comp_band', mode: 'write', scope: 'hris:write:comp', backend: 'hris_write_compensation_direct', description: 'Change a compensation band in the HRIS. Human-only write.' },
  { name: 'export_ada_record', mode: 'sensitive_read', scope: 'ada:read:record', backend: 'browser engine only', description: 'Export an ADA accommodation record. Medical fields stay tokenized.' },
  { name: 'revoke_okta_session', mode: 'write', scope: 'idp:write:session', backend: 'browser engine only', description: 'Revoke identity-provider sessions for a user. Human-only write.' },
];

export const WRITE_TOOLS: ToolName[] = ['update_comp_band', 'revoke_okta_session'];
const ADA_DENIED: Role[] = ['hiring_manager', 'employee_self_service', 'audit_observer'];

/** Baseline policy every cell inherits until a human grants or revokes it. */
export const BASELINE: Record<Role, Record<ToolName, boolean>> = {
  people_ops: { read_hris_profile: true, draft_onboarding_checklist: true, update_comp_band: false, export_ada_record: false, revoke_okta_session: false },
  hiring_manager: { read_hris_profile: false, draft_onboarding_checklist: true, update_comp_band: false, export_ada_record: false, revoke_okta_session: false },
  employee_self_service: { read_hris_profile: false, draft_onboarding_checklist: false, update_comp_band: false, export_ada_record: false, revoke_okta_session: false },
  hrbp_approver: { read_hris_profile: true, draft_onboarding_checklist: false, update_comp_band: true, export_ada_record: true, revoke_okta_session: false },
  audit_observer: { read_hris_profile: true, draft_onboarding_checklist: false, update_comp_band: false, export_ada_record: false, revoke_okta_session: false },
};

export type Overrides = Record<string, CellOverride>;
export const cellKey = (role: Role, tool: ToolName) => `${role}:${tool}`;

export function effective(overrides: Overrides, role: Role, tool: ToolName): boolean {
  const o = overrides[cellKey(role, tool)];
  return o === 'grant' ? true : o === 'revoke' ? false : BASELINE[role][tool];
}

/** Click cycle: inherited (mixed) -> granted -> revoked -> inherited. */
export function nextOverride(current: CellOverride | undefined): CellOverride | undefined {
  return current === undefined ? 'grant' : current === 'grant' ? 'revoke' : undefined;
}

export interface SodViolation {
  rule: 'SOD-01' | 'SOD-02' | 'SOD-03';
  role: Role;
  tools: ToolName[];
  message: string;
}

export const SOD_RULES = [
  { id: 'SOD-01', text: 'Write tools (update_comp_band, revoke_okta_session) belong only to the HRBP Approver. AI-assist and observer roles never hold them.' },
  { id: 'SOD-02', text: 'The role that drafts an onboarding checklist may not also change the compensation band (maker and checker stay separate).' },
  { id: 'SOD-03', text: 'ADA accommodation records are never exported to Hiring Manager, Employee Self-Service, or Audit Observer.' },
];

export function sodViolations(overrides: Overrides): SodViolation[] {
  const out: SodViolation[] = [];
  for (const { id: role, label } of ROLES) {
    const has = (t: ToolName) => effective(overrides, role, t);
    if (role !== 'hrbp_approver') {
      for (const t of WRITE_TOOLS) {
        if (has(t)) out.push({ rule: 'SOD-01', role, tools: [t], message: `SOD-01: ${label} holds write tool ${t}. Only the HRBP Approver may hold write tools.` });
      }
    }
    if (has('draft_onboarding_checklist') && has('update_comp_band')) {
      out.push({ rule: 'SOD-02', role, tools: ['draft_onboarding_checklist', 'update_comp_band'], message: `SOD-02: ${label} can both draft the checklist and change the compensation band.` });
    }
    if (ADA_DENIED.includes(role) && has('export_ada_record')) {
      out.push({ rule: 'SOD-03', role, tools: ['export_ada_record'], message: `SOD-03: ${label} may not export ADA accommodation records.` });
    }
  }
  return out;
}

export function conflictedCells(v: SodViolation[]): Set<string> {
  const s = new Set<string>();
  for (const x of v) for (const t of x.tools) s.add(cellKey(x.role, t));
  return s;
}

// ------------------------------------------------------------------ evaluator
export const RATE_LIMIT = { calls: 8, windowMs: 60_000 };

export interface CallVerdict {
  verdict: McpVerdict;
  policy_rule: string;
  reason: string;
}

export function evaluateCall(opts: {
  role: Role;
  tool: ToolName;
  overrides: Overrides;
  injection: string[];
  recentCalls: number;
}): CallVerdict {
  const { role, tool, overrides, injection, recentCalls } = opts;
  const def = TOOLS.find((t) => t.name === tool)!;
  if (recentCalls >= RATE_LIMIT.calls) {
    return { verdict: 'RATE_LIMITED', policy_rule: 'RATE-01', reason: `${role} made ${recentCalls} calls in the last 60 s; the limit is ${RATE_LIMIT.calls}.` };
  }
  if (injection.length) {
    return { verdict: 'BLOCKED_RBAC', policy_rule: 'INJ-01', reason: `Arguments carry a prompt-injection pattern (${injection.join(', ')}). The call is refused before any scope check.` };
  }
  if (!effective(overrides, role, tool)) {
    return { verdict: 'BLOCKED_RBAC', policy_rule: 'RBAC-01', reason: `${role} does not hold scope ${def.scope} in the current matrix.` };
  }
  if (def.mode === 'write') {
    return { verdict: 'BLOCKED_WRITE_REQUIRES_HUMAN', policy_rule: 'HITL-01', reason: `${tool} is a write. The matrix allows it, but the AI layer never executes writes; a named human must perform it.` };
  }
  const violation = sodViolations(overrides).find((v) => v.role === role && v.tools.includes(tool));
  if (violation) {
    return {
      verdict: 'BLOCKED_SOD',
      policy_rule: violation.rule,
      reason: `${violation.message} Execution is refused until the separation-of-duties conflict is cleared.`,
    };
  }
  return { verdict: 'ALLOW_READ_ONLY', policy_rule: def.mode === 'propose_only' ? 'RBAC-02' : 'RBAC-00', reason: `${role} holds ${def.scope}. Executed as ${def.mode.replace('_', ' ')}; nothing was written.` };
}

export function toolResult(tool: ToolName, verdict: McpVerdict): unknown {
  if (verdict !== 'ALLOW_READ_ONLY') return { executed: false };
  switch (tool) {
    case 'read_hris_profile':
      return { employee: 'EMPID_token', department: 'Engineering', start_date: '2026-12-14', onboarding: { laptop: 'shipped', i9: 'tokenized', buddy: 'assigned' } };
    case 'draft_onboarding_checklist':
      return { proposal_only: true, steps: 5, cites: ['SOP-001', 'SOP-002', 'SOP-004'], requires_human_approval: true };
    case 'export_ada_record':
      return { record: 'ADA-case token only', accommodation: 'MED_token', disclosed_fields: ['case_id', 'status'] };
    default:
      return { executed: false };
  }
}
