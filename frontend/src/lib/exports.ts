// Operator exports. Everything here is built from tokenized text only: free text typed by a
// reviewer (title, notes) is passed back through the pre prompt tokenizer before it leaves.
import { ROLE_LABEL } from './types';
import { redact } from './pii';
import type { Profile, VerifyResponse, WorkflowRun } from './types';

const STATUS_TEXT: Record<string, string> = {
  pending_human_approval: 'Pending human gate',
  approved: 'Approved',
  rejected: 'Rejected',
  edits_requested: 'Edits requested',
  blocked_policy: 'Blocked by policy',
  no_ai_deterministic_rule: 'No AI needed (deterministic rule)',
};

const safe = (s: string) => redact(s).redacted_text;

const OWNER_LABEL: Record<string, string> = { ai_draft: 'AI draft', human_reviewer: 'Human reviewer' };
export const ownerLabel = (o: string) => OWNER_LABEL[o] ?? o.replace(/_/g, ' ');

export function buildApprovalMemo(o: {
  run: WorkflowRun;
  profile: Profile;
  checked: Record<string, boolean>;
  reviewer: string;
  notes: string;
  receiptHash: string;
  decision?: string;
}): string {
  const { run, profile } = o;
  const cats = run.pii_redaction.categories_detected ?? [];
  const decided = o.decision ?? (run.human_decision && run.human_decision !== 'not_required' ? run.human_decision : '');
  const lines: string[] = [
    'GUARDFLOW HR APPROVAL MEMO',
    '',
    `Workspace:     ${profile.name}`,
    `Workflow:      ${safe(run.title)}`,
    `Run ID:        ${run.workflow_id}`,
    `Status:        ${STATUS_TEXT[run.status] ?? run.status.replace(/_/g, ' ')}`,
    `Requested by:  ${ROLE_LABEL[run.actor_role] ?? run.actor_role}`,
    `PII tokenized: ${run.pii_redaction.redaction_count} value(s)${cats.length ? ` (${cats.join(', ')})` : ''} before any prompt`,
  ];
  if (run.prompt_injection_detected) lines.push(`Injection:     quarantined (${run.injection_patterns.join(', ') || 'policy match'})`);
  if (run.no_ai_needed) lines.push(`Routing:       no AI needed. ${run.no_ai_reason}`);
  lines.push('', 'SANITIZED REQUEST', run.redacted_input || '(no model prompt was built for this run)');

  if (run.proposed_checklist.length) {
    lines.push('', 'POLICY CITED CHECKLIST');
    for (const c of run.proposed_checklist) {
      const mark = o.checked[c.id] === false ? '[ ]' : '[x]';
      const meta = [c.sop_id, c.owner && ownerLabel(c.owner)].filter(Boolean).join(', ');
      lines.push(`${mark} ${c.item}${meta ? `  (${meta})` : ''}`);
    }
  }

  lines.push('', 'HUMAN JUDGMENT BOUNDARY (reviewer confirms each)');
  for (const b of profile.human_boundary) lines.push(`[ ] ${b}`);
  lines.push('', 'AI SCOPE (drafted automatically from redacted context)');
  for (const a of profile.ai_scope) lines.push(`  • ${a}`);

  lines.push(
    '',
    `Reviewer:      ${safe(o.reviewer) || '________________'}`,
    `Notes:         ${safe(o.notes) || '________________'}`,
    `Decision:      ${decided ? decided.replace(/_/g, ' ') : 'Approve / Request edit / Reject'}`,
    `Receipt:       ${o.receiptHash || 'written on decision'}`,
    '',
    'Synthetic data only. Tokens map to originals in the GuardFlow vault, never in this memo.',
  );
  return lines.join('\n');
}

export function buildReceiptExport(run: WorkflowRun, profile: Profile, receiptHash: string, chain: VerifyResponse, decision?: string) {
  const idx = chain.receipts.findIndex((r) => r.receipt_hash === receiptHash);
  const record = idx >= 0 ? chain.receipts[idx] : null;
  const runReceipts = chain.receipts.filter((r) => r.workflow_id === run.workflow_id).map((r) => ({ seq: r.seq, action_type: r.action_type, receipt_hash: r.receipt_hash }));
  return {
    schema: 'guardflow.receipt.v1',
    algorithm: 'SHA-256',
    hashed_fields: ['prev_hash', 'seq', 'receipt_id', 'actor_role', 'action_type', 'mcp_tool', 'redacted_input_hash', 'policy_verdict', 'human_decision', 'workflow_id', 'timestamp'],
    workspace: profile.id,
    workflow: {
      workflow_id: run.workflow_id,
      title: redact(run.title).redacted_text,
      status: run.status,
      actor_role: run.actor_role,
      human_decision: decision ?? run.human_decision,
      pii_redaction_count: run.pii_redaction.redaction_count,
      pii_categories: run.pii_redaction.categories_detected ?? [],
    },
    receipt: record ?? { receipt_hash: receiptHash },
    workflow_receipts: runReceipts,
    chain: {
      valid: chain.valid,
      hash_chain_validity: chain.hash_chain_validity,
      verified_count: chain.verified_count,
      total_receipts: chain.total_receipts,
      genesis_hash: chain.genesis_hash,
      head_hash: chain.head_hash,
      receipt_in_chain: idx >= 0,
      position: idx >= 0 ? idx + 1 : null,
    },
    verify: 'receipt_hash = sha256 of the hashed_fields as JSON with sorted keys and compact separators; prev_hash links each receipt to the one before it. Recompute from genesis to head; any edit breaks every later hash.',
  };
}
