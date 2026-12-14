import type { HumanDecision, Role, RunStatus, Turn, WorkflowRun } from './types';

export function turnOf(status: RunStatus): Turn {
  switch (status) {
    case 'pending_human_approval':
      return 'you';
    case 'edits_requested':
      return 'peer';
    case 'finance_countersign':
      return 'finance';
    case 'blocked_policy':
      return 'blocked';
    default:
      return 'done';
  }
}

export const TURN_LABEL: Record<Turn, string> = {
  you: 'Your turn',
  peer: 'Waiting on Requester',
  finance: 'Waiting on Finance',
  blocked: 'Blocked by policy',
  done: 'Done',
};

export const ROLE_LABEL: Record<Role, string> = {
  people_ops: 'People Ops',
  hiring_manager: 'Hiring Manager',
  employee_self_service: 'Employee Self-Service',
  hrbp_approver: 'HRBP Approver',
  audit_observer: 'Audit Observer',
};

const REQUESTER_BY_ROLE: Record<Role, string> = {
  people_ops: 'Maya Patel (People Ops)',
  hiring_manager: 'Devon Brooks (Hiring Manager)',
  employee_self_service: 'Jordan Kim (Employee Self-Service)',
  hrbp_approver: 'Elena Vance (HRBP)',
  audit_observer: 'Samira Shah (Audit Observer)',
};

export function formatRoleLabel(role: string): string {
  return ROLE_LABEL[role as Role] ?? role.replace(/_/g, ' ');
}

export function formatRequester(role: string): string {
  return REQUESTER_BY_ROLE[role as Role] ?? formatRoleLabel(role);
}

export function formatApproverFor(role: string): string {
  return role === 'hrbp_approver' ? 'Marcus Chen (HRBP Lead)' : 'Elena Vance (HRBP)';
}

export const STATUS_LABEL: Record<RunStatus, string> = {
  pending_human_approval: 'Waiting for your decision',
  edits_requested: 'Edits requested from the requester',
  finance_countersign: 'Approved by People Ops, waiting on Finance countersign',
  approved: 'Approved by a human reviewer',
  rejected: 'Rejected by a human reviewer',
  blocked_policy: 'Blocked by the prompt-injection gate',
  no_ai_deterministic_rule: 'Answered by a deterministic rule, no AI used',
};

/** Queue order: amber (your turn) -> slate (waiting on someone else) -> sage (done). */
const RANK: Record<Turn, number> = { you: 0, peer: 1, finance: 1, done: 2, blocked: 2 };

export function queueOrder(runs: WorkflowRun[]): WorkflowRun[] {
  return [...runs].sort((a, b) => RANK[turnOf(a.status)] - RANK[turnOf(b.status)] || b.created_at.localeCompare(a.created_at) || a.id.localeCompare(b.id));
}

const SHORT: Record<string, string> = {
  ssn: 'SSN', compensation: 'salary', medical: 'medical', pan: 'card', iban: 'IBAN', address: 'address', phone: 'phone', email: 'email',
};
const SHORT_ORDER = ['ssn', 'compensation', 'medical', 'pan', 'iban', 'address', 'phone', 'email'];

export function withheldPhrase(runs: WorkflowRun[]): string {
  const kinds = new Set(runs.flatMap((r) => r.withheld.map((w) => w.kind as string)));
  const picked = SHORT_ORDER.filter((k) => kinds.has(k)).slice(0, 2).map((k) => SHORT[k]);
  return picked.length ? `${picked.join(' & ')} withheld from AI` : 'nothing sensitive withheld';
}

export function turnCounts(runs: WorkflowRun[]) {
  const c = { you: 0, peer: 0, finance: 0, blocked: 0, done: 0 };
  for (const r of runs) c[turnOf(r.status)] += 1;
  return c;
}

export function statusLine(runs: WorkflowRun[]): string {
  const c = turnCounts(runs);
  const parts = [`${c.you} waiting on you`];
  if (c.peer) parts.push(`${c.peer} waiting on requester`);
  if (c.finance) parts.push(`${c.finance} waiting on Finance`);
  parts.push(`${c.blocked} blocked`);
  return `${parts.join(' · ')} (${withheldPhrase(runs)})`;
}

export type QueueSort = 'priority' | 'newest' | 'oldest' | 'title';

export interface QueueFilter {
  query?: string;
  turn?: Turn | 'all';
  role?: Role | 'all';
  sort?: QueueSort;
}

export function filterAndSortRuns(runs: WorkflowRun[], filter: QueueFilter = {}): WorkflowRun[] {
  const q = filter.query?.trim().toLowerCase() ?? '';
  const filtered = runs.filter((r) => {
    if (filter.turn && filter.turn !== 'all' && turnOf(r.status) !== filter.turn) return false;
    if (filter.role && filter.role !== 'all' && r.actor_role !== filter.role) return false;
    if (!q) return true;
    const hay = `${r.id} ${r.title} ${r.actor_role} ${r.actor_role.replace(/_/g, ' ')} ${r.status} ${STATUS_LABEL[r.status]} ${r.sanitized}`.toLowerCase();
    return hay.includes(q);
  });
  switch (filter.sort ?? 'priority') {
    case 'newest':
      return [...filtered].sort((a, b) => b.created_at.localeCompare(a.created_at) || a.id.localeCompare(b.id));
    case 'oldest':
      return [...filtered].sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id));
    case 'title':
      return [...filtered].sort((a, b) => a.title.localeCompare(b.title) || a.id.localeCompare(b.id));
    case 'priority':
    default:
      return queueOrder(filtered);
  }
}

export function checklistProgress(run: WorkflowRun): { completed: number; total: number } {
  const total = run.checklist.length;
  if (!total || !run.checklist_checked) return { completed: 0, total };
  let completed = 0;
  for (const item of run.checklist) {
    if (run.checklist_checked[item.id]) completed += 1;
  }
  return { completed, total };
}

export function decisionHistoryOf(run: WorkflowRun): HumanDecision[] {
  if (run.decision_history && run.decision_history.length > 0) return run.decision_history;
  return run.decision ? [run.decision] : [];
}

export type ReceiptFamily = 'workflow' | 'human_gate' | 'rbac' | 'mcp' | 'pii' | 'other';

export function receiptFamilyOf(action: string): ReceiptFamily {
  const prefix = action.split('.')[0];
  if (prefix === 'workflow' || prefix === 'human_gate' || prefix === 'rbac' || prefix === 'mcp' || prefix === 'pii') {
    return prefix;
  }
  return 'other';
}
