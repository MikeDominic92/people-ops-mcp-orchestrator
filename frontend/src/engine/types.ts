// Shared types for the GuardFlow browser engine.

export type DetectorKey =
  | 'ssn'
  | 'pan'
  | 'iban'
  | 'phone'
  | 'email'
  | 'employee_id'
  | 'address'
  | 'compensation'
  | 'medical';

export type SpanKind = DetectorKey | 'custom';

export type Policy = Record<DetectorKey, boolean>;

export interface CustomRule {
  id: string;
  name: string;
  pattern: string;
  enabled: boolean;
}

export interface ScanSpan {
  start: number;
  end: number;
  kind: SpanKind;
  rule?: string;
  token: string;
}

export interface WithheldClass {
  kind: SpanKind;
  rule?: string;
  label: string;
  count: number;
  tokens: string[];
}

export interface RouteVerdict {
  rule: string;
  reason: string;
}

export interface RuleError {
  id: string;
  name: string;
  message: string;
}

export interface ScanRequest {
  text: string;
  policy: Policy;
  rules: CustomRule[];
}

export interface ScanResult {
  text_length: number;
  sanitized: string;
  sanitized_sha256: string;
  spans: ScanSpan[];
  withheld: WithheldClass[];
  leaks: number;
  injection: string[];
  route: RouteVerdict | null;
  rule_errors: RuleError[];
  duration_ms: number;
}

export type Role = 'people_ops' | 'hiring_manager' | 'employee_self_service' | 'hrbp_approver' | 'audit_observer';
export type RoleId = Role;
export type ToolName =
  | 'read_hris_profile'
  | 'draft_onboarding_checklist'
  | 'update_comp_band'
  | 'export_ada_record'
  | 'revoke_okta_session';

export type CellOverride = 'grant' | 'revoke';

export type McpVerdict = 'ALLOW_READ_ONLY' | 'BLOCKED_RBAC' | 'BLOCKED_SOD' | 'BLOCKED_WRITE_REQUIRES_HUMAN' | 'RATE_LIMITED';

export interface OtelSpan {
  trace_id: string;
  span_id: string;
  name: string;
  duration_ms: number;
  status: 'OK' | 'ERROR';
  attributes: Record<string, string | number | boolean>;
}

export interface Invocation {
  id: string;
  ts: string;
  role: Role;
  tool: ToolName;
  verdict: McpVerdict;
  policy_rule: string;
  reason: string;
  sod_conflict: string[];
  sanitized_args: string;
  result: unknown;
  span: OtelSpan;
  receipt_seq: number;
}

export type RunStatus =
  | 'pending_human_approval'
  | 'edits_requested'
  | 'finance_countersign'
  | 'approved'
  | 'rejected'
  | 'blocked_policy'
  | 'no_ai_deterministic_rule';

export type Turn = 'you' | 'peer' | 'finance' | 'done' | 'blocked';

export interface ChecklistItem {
  id: string;
  item: string;
  sop_id: string;
  owner: string;
}

export interface HumanDecision {
  decision: 'approve' | 'request_edit' | 'reject';
  reviewer: string;
  notes: string;
  ts: string;
  receipt_seq: number;
  receipt_hash: string;
}

export interface ClarificationEntry {
  id: string;
  actor: string;
  message: string;
  timestamp: string;
  receipt_seq: number;
  receipt_hash?: string;
}

export interface WorkflowRun {
  id: string;
  profile_id: string;
  title: string;
  actor_role: Role;
  created_at: string;
  status: RunStatus;
  /** Seeded runs re-derive their synthetic raw note from code; live runs keep raw text in memory only. */
  raw_ref: string;
  sanitized: string;
  sanitized_sha256: string;
  spans: ScanSpan[];
  withheld: WithheldClass[];
  leaks: number;
  injection: string[];
  route: RouteVerdict | null;
  checklist: ChecklistItem[];
  otel: OtelSpan[];
  receipt_seq: number;
  receipt_hash: string;
  decision: HumanDecision | null;
  decision_history?: HumanDecision[];
  clarifications?: ClarificationEntry[];
  checklist_checked?: Record<string, boolean>;
  llm_cost_usd: number;
}

export interface Receipt {
  seq: number;
  ts: string;
  actor: string;
  action: string;
  payload: Record<string, unknown>;
  prev_hash: string;
  hash: string;
}

export interface Profile {
  id: string;
  name: string;
  company_target: string;
  domain_archetype: string;
  tagline: string;
  default_role: string;
  primary_workflow_type: string;
  accent_label: string;
  sample_pii_input: string;
  sample_workflow_title: string;
  sample_workflow_prompt: string;
  ai_scope: string[];
  human_boundary: string[];
  recommended_mcp_tools: string[];
  no_ai_rule_applicable: boolean;
  kpi_highlights: Record<string, string | number>;
  proof_anchor: string;
  sample_webhook_idempotency_key: string;
  no_ai_sample_prompt: string;
}

export type ViewKey = 'workflows' | 'pii' | 'mcp' | 'ledger' | 'architecture';
