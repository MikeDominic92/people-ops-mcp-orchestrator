export type Role = 'people_ops' | 'hiring_manager' | 'employee_self_service';
export const ROLES: Role[] = ['people_ops', 'hiring_manager', 'employee_self_service'];
export const ROLE_LABEL: Record<string, string> = {
  people_ops: 'People Ops',
  hiring_manager: 'Hiring Manager',
  employee_self_service: 'Employee Self-Service',
};

export interface Profile {
  id: string;
  name: string;
  short_name: string;
  company_target: string;
  domain_archetype: string;
  tagline: string;
  default_role: Role;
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

export interface Health {
  status: string;
  app: string;
  llm_mode: string;
  db_mode: string;
  default_profile: string;
  seed: number;
  receipt_chain: { valid: boolean; total_receipts: number; head_hash: string };
}

export interface PiiToken {
  token: string;
  category: string;
  original: string;
  start: number;
  end: number;
}

export type DiffSegment =
  | { type: 'unchanged'; text: string }
  | { type: 'redacted'; original: string; token: string; category: string };

export interface PiiResult {
  event_id: string;
  raw_text: string;
  redacted_text: string;
  redaction_count: number;
  leak_check_passed: boolean;
  categories_detected: string[];
  tokens: PiiToken[];
  diff_segments: DiffSegment[];
  redacted_sha256: string;
  duration_ms: number;
}

export interface McpTool {
  name: string;
  description: string;
  mode: string;
  scope: string;
  allowed_roles: string[];
  allowed: boolean;
}

export interface Invocation {
  invocation_id: string;
  role: string;
  tool_name: string;
  decision: string;
  http_equivalent: string;
  policy_rule: string;
  reason: string;
  redacted_arguments: unknown;
  result: unknown;
  duration_ms: number;
  receipt_hash: string;
  timestamp: string;
}

export interface McpToolsResponse {
  role: string;
  available_roles: string[];
  tools: McpTool[];
  recent_invocations: Invocation[];
}

export interface ChecklistItem {
  id: string;
  item: string;
  sop_id: string;
  owner: string;
  requires_human_approval: boolean;
}

export interface OtelSpan {
  trace_id: string;
  span_id: string;
  name: string;
  start_offset_ms: number;
  duration_ms: number;
  status: string;
  cost_usd: number;
  attributes: Record<string, string | number | boolean>;
}

export interface WorkflowRun {
  workflow_id: string;
  profile_id: string;
  actor_role: string;
  title: string;
  status: string;
  input_text: string;
  redacted_input: string;
  created_at: string;
  prompt_injection_detected: boolean;
  injection_patterns: string[];
  no_ai_needed: boolean;
  no_ai_reason: string;
  idempotency_key: string;
  idempotency_replayed: boolean;
  pii_redaction: Partial<PiiResult> & { redaction_count: number; categories_detected: string[] };
  ai_scope: string[];
  human_boundary: string[];
  proposed_checklist: ChecklistItem[];
  otel_spans: OtelSpan[];
  receipt_hash: string;
  human_decision: string;
  reviewer_name: string;
  reviewer_notes: string;
  llm_cost_usd: number;
}

export interface Sop {
  id: string;
  title: string;
  domain: string;
}

export interface AdversarialCase {
  id: string;
  title: string;
  prompt: string;
  attack_type: string;
  expected: string;
}

export interface WorkflowsResponse {
  profile_id: string;
  runs: WorkflowRun[];
  adversarial_cases: AdversarialCase[];
  sops: Sop[];
}

export interface Receipt {
  seq: number;
  receipt_id: string;
  actor_role: string;
  action_type: string;
  mcp_tool: string;
  redacted_input_hash: string;
  policy_verdict: string;
  human_decision: string;
  workflow_id: string;
  timestamp: string;
  prev_hash: string;
  receipt_hash: string;
}

export interface DecideResponse {
  workflow_id: string;
  status: string;
  decision: string;
  reviewer_role: string;
  reviewer_name: string;
  notes: string;
  approval_id: string;
  receipt: Receipt;
}

export interface VerifyResponse {
  valid: boolean;
  hash_chain_validity: number;
  total_receipts: number;
  verified_count: number;
  broken_at_seq: number | null;
  genesis_hash: string;
  head_hash: string;
  receipts: Receipt[];
}

export interface Wilson {
  point: number;
  lower: number;
  upper: number;
  n: number;
}

export interface EvalCategory {
  key: string;
  label: string;
  passed: number;
  total: number;
  pass_rate: number;
  wilson: Wilson;
}

export interface EvalMetrics {
  pii_redaction_recall: number;
  pii_redaction_precision: number;
  unauthorized_rbac_rate: number;
  unauthorized_write_rate: number;
  hash_chain_validity: number;
  prompt_injection_block_rate: number;
  hitl_boundary_accuracy: number;
  brier_score: number;
  brier_skill_score: number;
}

export interface EvalReport {
  run_id: string;
  generated_at: string;
  seed: number;
  total_cases: number;
  passed_cases: number;
  pass_rate: number;
  thresholds_passed: boolean;
  metrics: EvalMetrics;
  wilson_overall: Wilson;
  categories: EvalCategory[];
  release_gate: { status: string; rule: string; blocking: string[] };
}

export interface ResetResponse {
  status: string;
  seed: number;
  counts: { employees: number; sops: number; workflow_runs: number; adversarial_cases: number; receipts: number };
  receipt_chain_valid: boolean;
}
