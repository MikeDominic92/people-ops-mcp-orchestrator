import type { RunStatus, Turn, WorkflowRun } from './types';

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
  peer: 'Waiting on requester',
  finance: 'Waiting on Finance',
  blocked: 'Blocked by policy',
  done: 'Done',
};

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
