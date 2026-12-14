import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { EgressList } from '../components/EgressList';
import { BlockIcon, CheckIcon, ChevronIcon, ClockIcon, EscalateIcon, LockIcon, NoteIcon, ReturnIcon, SealIcon, ShieldIcon, SparkIcon, TokenIcon } from '../components/Icons';
import { leakLabel, RedactedText, renderNoWrapIds, SanitizedText, WithheldBar } from '../components/Redaction';
import { TurnChip } from '../components/TurnQueue';
import { scanKey, useLiveScan } from '../hooks';
import { verifyChain } from '../engine/ledger';
import { ROLES } from '../engine/rbac';
import {
  checklistProgress, decisionHistoryOf, formatApproverFor, formatRequester, formatRoleLabel,
  queueOrder, STATUS_LABEL, TURN_LABEL, turnOf,
} from '../engine/selectors';
import { engine, rawFor, type DetailMode, type Snapshot } from '../engine/store';
import type { ClarificationEntry, CustomRule, HumanDecision, Profile, Receipt, RoleId, SpanKind, WithheldClass, WorkflowRun } from '../engine/types';

interface Props {
  snap: Snapshot;
  profile: Profile;
  runs: WorkflowRun[];
  selectedRunId: string;
  onSelect: (id: string) => void;
  focusSignal: number;
  notify: (m: string) => void;
  onOpenReceipt?: (seq: number) => void;
  handoffText?: string | null;
  onConsumeHandoff?: () => void;
  composerFocusSignal?: number;
  detailMode?: DetailMode;
}

const PRIVACY_EXPORT_NOTICE = 'Sanitized tokens and receipt hash only. Raw PII never leaves this browser tab.';

const SOP_CONTEXT: Record<string, string> = {
  'SOP-001': 'IT provisions hardware, SSO, and baseline apps before Day 1 using tokenized identity records.',
  'SOP-002': 'People Ops verifies I-9 eligibility from tokenized identity fields; raw SSN never leaves the browser.',
  'SOP-003': 'Compensation, equity, and leveling decisions stay with HR calibration and Total Rewards.',
  'SOP-004': 'ADA and medical accommodations are handled through the confidential HR interactive process.',
  'SOP-005': 'Hiring manager schedules the Day-1 intro and shares the 30/60/90 onboarding template.',
  'SOP-006': 'SecOps confirms business justification, least-privilege read scope, and named human IdP approval.',
  'SOP-007': 'Security Lead reviews separation-of-duties conflicts before approving privileged access.',
  'SOP-008': 'Contractor access expiry aligns with the contract end date and is audited on renewal.',
  'SOP-009': 'SecOps quarantines tickets containing prompt-injection or privilege-escalation patterns.',
  'SOP-010': 'Ops Analyst scores recurring requests with the diagnose-before-you-build rubric before publishing KB answers.',
  'SOP-011': 'RevOps Engineering verifies HMAC webhook signatures and idempotency keys prior to replay.',
  'SOP-012': 'Failed webhook deliveries route to dead-letter with an auditable replay plan.',
  'SOP-013': 'CRM write-backs apply to sandbox first and require named lead approval before production promotion.',
  'SOP-014': 'AI Ops attaches OpenTelemetry traces to every handoff; CS Lead owns customer commitments.',
  'SOP-015': 'Prompt changes require passing regression evals with Wilson 95% lower bound at or above 0.90.',
};

async function copyText(value: string, label: string, notify: (m: string) => void) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(value);
    } else {
      const ta = document.createElement('textarea');
      ta.value = value;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    notify(`Copied ${label} to clipboard.`);
  } catch {
    notify(`Could not copy ${label} in this browser context.`);
  }
}

function downloadText(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function sanitizedCaseJson(run: WorkflowRun) {
  const history = decisionHistoryOf(run);
  return {
    format: 'guardflow-case',
    v: 1,
    notice: PRIVACY_EXPORT_NOTICE,
    id: run.id,
    profile_id: run.profile_id,
    title: run.title,
    actor_role: run.actor_role,
    created_at: run.created_at,
    status: run.status,
    receipt_seq: run.receipt_seq,
    receipt_hash: run.receipt_hash,
    sanitized_sha256: run.sanitized_sha256,
    sanitized: run.sanitized,
    withheld: run.withheld,
    leaks: run.leaks,
    injection: run.injection,
    route: run.route,
    checklist: run.checklist.map((c) => ({ ...c, checked: !!run.checklist_checked?.[c.id] })),
    clarifications: run.clarifications ?? [],
    decisions: history,
  };
}

function sanitizedCaseMarkdown(run: WorkflowRun): string {
  const history = decisionHistoryOf(run);
  const progress = checklistProgress(run);
  const lines: string[] = [
    `# ${run.title}`,
    '',
    `> ${PRIVACY_EXPORT_NOTICE}`,
    '',
    `- **Case ID**: \`${run.id}\``,
    `- **Status**: ${STATUS_LABEL[run.status]} (\`${run.status}\`)`,
    `- **Requester role**: ${run.actor_role.replace(/_/g, ' ')}`,
    `- **Created**: ${run.created_at}`,
    `- **Receipt**: #${run.receipt_seq} (\`${run.receipt_hash}\`)`,
    `- **Sanitized SHA-256**: \`${run.sanitized_sha256}\``,
    `- **Re-scan leaks**: ${run.leaks}`,
    '',
    '## Sanitized Prompt',
    '',
    '```text',
    run.sanitized || '(empty)',
    '```',
    '',
    '## Withheld From External AI',
    '',
  ];
  if (run.withheld.length === 0) {
    lines.push('- None detected.');
  } else {
    for (const w of run.withheld) {
      lines.push(`- **${w.label}** (${w.count}): ${w.tokens.map((t) => `\`${t}\``).join(', ')}`);
    }
  }
  if (run.checklist.length > 0) {
    lines.push('', `## Draft Checklist (${progress.completed}/${progress.total})`, '');
    for (const c of run.checklist) {
      const box = run.checklist_checked?.[c.id] ? 'x' : ' ';
      lines.push(`- [${box}] ${c.item} (${c.sop_id} · ${c.owner})`);
    }
  }
  if (run.clarifications && run.clarifications.length > 0) {
    lines.push('', '## Clarification Thread', '');
    for (const c of run.clarifications) {
      lines.push(`- **${c.actor.replace(/_/g, ' ')}** (${c.timestamp}, receipt #${c.receipt_seq}): ${c.message}`);
    }
  }
  if (history.length > 0) {
    lines.push('', '## Human Decisions', '');
    for (const d of history) {
      lines.push(`- **${d.decision.replace('_', ' ')}** by ${formatReviewer(d.reviewer)} (${d.ts}, receipt #${d.receipt_seq})${d.notes ? `: ${d.notes}` : ''}`);
    }
  }
  lines.push('');
  return lines.join('\n');
}

const PLAIN_CATEGORY_SHORT: Record<SpanKind, string> = {
  ssn: 'SSN',
  compensation: 'pay',
  medical: 'medical',
  email: 'email',
  employee_id: 'employee ID',
  pan: 'card',
  iban: 'bank account',
  phone: 'phone',
  address: 'address',
  custom: 'custom field',
};

function plainHiddenSummary(withheld: WithheldClass[]): string {
  const total = withheld.reduce((n, w) => n + w.count, 0);
  if (total === 0) return 'No private values detected in this note.';
  const cats = withheld.map((w) => (w.kind === 'custom' ? (w.rule ?? 'custom rule').toLowerCase() : PLAIN_CATEGORY_SHORT[w.kind]));
  return `${total} private ${total === 1 ? 'value' : 'values'} hidden: ${cats.join(', ')}`;
}

function plainDeskSubtitle(run: WorkflowRun | undefined, profile: Profile): string {
  if (!run) return 'Private details hidden before AI drafting. Every decision stays with HR.';
  const isOnboarding = profile.id === 'deepgram-people-ai-ops';
  switch (run.status) {
    case 'pending_human_approval':
      return isOnboarding
        ? 'Onboarding request: private details hidden, waiting for your approval.'
        : 'HR request: private details hidden, waiting for your approval.';
    case 'edits_requested':
      return 'Private details hidden, waiting on Requester for clarification.';
    case 'finance_countersign':
      return 'People Ops approved this request. Waiting on Finance countersign.';
    case 'approved':
      return 'Human approval recorded locally with private details hidden.';
    case 'rejected':
      return 'Blocked by a human reviewer and saved locally.';
    case 'blocked_policy':
      return 'Blocked before AI access by safety policy.';
    case 'no_ai_deterministic_rule':
      return 'Answered locally by HR policy without using AI.';
  }
}

function formatReviewer(reviewer: string): string {
  if (reviewer === 'hrbp_approver') return 'Elena Vance · HRBP Approver (elena.vance@hrbp.invalid)';
  if (reviewer === 'finance_approver') return 'Finance Approver';
  return formatRoleLabel(reviewer);
}

export function WorkflowsView({
  snap,
  profile,
  runs,
  selectedRunId,
  onSelect,
  focusSignal,
  notify,
  onOpenReceipt,
  handoffText,
  onConsumeHandoff,
  composerFocusSignal,
  detailMode = 'less',
}: Props) {
  const plain = detailMode === 'less';
  const ordered = useMemo(() => queueOrder(runs), [runs]);
  const run = runs.find((r) => r.id === selectedRunId) ?? ordered[0];
  const heading = useRef<HTMLHeadingElement>(null);
  const promptRef = useRef<HTMLTextAreaElement>(null);

  const focusComposer = useCallback(() => {
    promptRef.current?.scrollIntoView({ behavior: 'auto', block: 'center' });
    promptRef.current?.focus();
  }, []);

  useEffect(() => {
    // Keep the initial case and its receipt in view when a decision reorders the queue.
    if (run && run.id !== selectedRunId) onSelect(run.id);
  }, [run, selectedRunId, onSelect]);

  useEffect(() => {
    if (focusSignal > 0) heading.current?.focus();
  }, [focusSignal, selectedRunId]);

  useEffect(() => {
    if (composerFocusSignal && composerFocusSignal > 0) focusComposer();
  }, [composerFocusSignal, focusComposer]);

  return (
    <section aria-labelledby="desk-title" className="view view-desk" data-testid="view-workflows">
      <header className="view-head">
        <div>
          <p className="eyebrow">{profile.company_target} · Workflow Desk</p>
          <h1 id="desk-title">Workflow Desk</h1>
          <p className="lead">{plain ? plainDeskSubtitle(run, profile) : profile.tagline}</p>
        </div>
      </header>

      {ordered.length > 0 && run && (
        <div className="mobile-case-switcher" data-testid="mobile-case-switcher">
          <label htmlFor="mobile-case-select" className="field-label mobile-case-label">
            Active case <span className="num">({ordered.length})</span>
          </label>
          <div className="select-wrap">
            <select
              id="mobile-case-select"
              className="select"
              value={run.id}
              onChange={(e) => onSelect(e.target.value)}
              data-testid="mobile-case-select"
            >
              {ordered.map((r) => (
                <option key={r.id} value={r.id}>
                  {TURN_LABEL[turnOf(r.status)]} · {r.title}{plain ? '' : ` (${r.id})`}
                </option>
              ))}
            </select>
            <ChevronIcon className="select-chevron" />
          </div>
        </div>
      )}

      {run ? (
        <RunDetail
          key={run.id}
          run={run}
          profile={profile}
          rules={snap.rules}
          receipts={snap.receipts}
          raw={rawFor(run, engine.session)}
          headingRef={heading}
          notify={notify}
          onOpenReceipt={onOpenReceipt}
          detailMode={detailMode}
        />
      ) : (
        <section className="card desk-empty" aria-labelledby="desk-empty-title" data-testid="desk-empty">
          <h2 id="desk-empty-title" className="card-title">No HR requests in this workspace yet</h2>
          <p className="muted small">
            {plain
              ? 'Start a new request below. GuardFlow replaces private fields with local placeholders before drafting a checklist for human review.'
              : 'Start a new request below. GuardFlow replaces sensitive fields with local HMAC vault tokens before drafting a checklist for human review.'}
          </p>
          <button type="button" className="btn btn-primary" onClick={focusComposer} data-testid="desk-empty-new">
            + New HR request
          </button>
        </section>
      )}

      <Composer
        profile={profile}
        snap={snap}
        onRan={(id) => onSelect(id)}
        notify={notify}
        handoffText={handoffText}
        onConsumeHandoff={onConsumeHandoff}
        promptRef={promptRef}
        detailMode={detailMode}
      />
    </section>
  );
}

// ------------------------------------------------------------------ pipeline bar
type StageState = 'done' | 'active' | 'waiting' | 'blocked';

function gateStage(run: WorkflowRun): [StageState, string] {
  switch (run.status) {
    case 'pending_human_approval':
      return ['active', 'Your decision is next'];
    case 'edits_requested':
      return ['waiting', 'Waiting for the requester to clarify'];
    case 'finance_countersign':
      return ['waiting', 'Finance approval is next'];
    case 'approved':
      return ['done', `Approved and sealed in receipt #${run.decision?.receipt_seq ?? run.receipt_seq}`];
    case 'rejected':
      return ['blocked', 'Blocked by a human reviewer'];
    case 'blocked_policy':
      return ['blocked', 'Policy stopped this request before drafting'];
    case 'no_ai_deterministic_rule':
      return ['done', `${run.route?.rule ?? 'Rule'} answered without AI`];
  }
}

function StageIcon({ state, n }: { state: StageState; n: number }) {
  return (
    <span className={`stage-icon stage-icon-${state}`} aria-hidden="true">
      {state === 'done' ? <CheckIcon /> : state === 'blocked' ? <BlockIcon /> : state === 'waiting' ? <ClockIcon /> : <span className="num">{n}</span>}
    </span>
  );
}

const STATE_WORD: Record<StageState, string> = { done: 'complete', active: 'in progress', waiting: 'waiting', blocked: 'stopped' };

function PipelineBar({ run, raw, detailMode }: { run: WorkflowRun; raw: string | null; detailMode: DetailMode }) {
  const plain = detailMode === 'less';
  const vaulted = run.withheld.reduce((n, w) => n + w.count, 0);
  const leakPct = ((run.leaks / Math.max(1, vaulted + run.leaks)) * 100).toFixed(2);
  const blocked = run.status === 'blocked_policy';
  const [gate, gateDetail] = gateStage(run);
  const stages: { title: string; detail: ReactNode; state: StageState; extra?: ReactNode }[] = [
    {
      title: 'Private HR request',
      detail: raw !== null ? 'Original note stays in this tab' : 'Original note no longer stored',
      state: 'done',
    },
    {
      title: plain ? 'Privacy shield' : 'PII firewall',
      detail: blocked
        ? 'Prompt injection blocked before AI access'
        : plain
          ? `${vaulted} private ${vaulted === 1 ? 'value' : 'values'} hidden`
          : (
            <>
              {vaulted} {vaulted === 1 ? 'value' : 'values'} tokenized · <span className="nowrap">{leakPct}% leak rate</span>
            </>
          ),
      state: blocked ? 'blocked' : 'done',
      extra: !plain && !blocked && vaulted > 0 ? <WithheldBar withheld={run.withheld} width={104} showLabel /> : undefined,
    },
    run.status === 'no_ai_deterministic_rule'
      ? { title: 'Local policy answer', detail: gateDetail, state: gate }
      : { title: 'Human review', detail: plain ? gateDetail : <>EU AI Act Art. 14 · {gateDetail}</>, state: gate },
  ];
  return (
    <ol className="pipeline-bar" aria-label="Privacy checks and approval steps" data-testid="pipeline-bar">
      {stages.map((s, i) => (
        <li key={s.title} className={`stage stage-${s.state}`} data-state={s.state}>
          <div className="stage-top">
            <StageIcon state={s.state} n={i + 1} />
            <p className="stage-title">
              <span className="stage-n num" aria-hidden="true">{i + 1}.</span> {s.title}
              <span className="sr-only">, {STATE_WORD[s.state]}</span>
            </p>
            {i < stages.length - 1 && <span className="stage-line" aria-hidden="true" />}
          </div>
          <div className="stage-body">
            <p className="stage-detail">{s.detail}</p>
            {s.extra}
          </div>
        </li>
      ))}
    </ol>
  );
}

// ------------------------------------------------------------------ case actions popover
function CaseActionsMenu({ run, notify, detailMode }: { run: WorkflowRun; notify: (m: string) => void; detailMode: DetailMode }) {
  const plain = detailMode === 'less';
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const wrapRef = useRef<HTMLDivElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const close = useCallback((returnFocus = false) => {
    setOpen(false);
    if (returnFocus) btnRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) close(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        close(true);
      }
    };
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('keydown', onKey);
    menuRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus();
    return () => {
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, close]);

  const onMenuKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const items = [...(menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? [])];
    if (!items.length) return;
    const idx = items.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      items[(idx + 1) % items.length]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      items[(idx - 1 + items.length) % items.length]?.focus();
    } else if (e.key === 'Home') {
      e.preventDefault();
      items[0]?.focus();
    } else if (e.key === 'End') {
      e.preventDefault();
      items[items.length - 1]?.focus();
    }
  };

  const exportMd = () => {
    downloadText(`guardflow-case-${run.id}.md`, sanitizedCaseMarkdown(run), 'text/markdown;charset=utf-8');
    notify(`Exported sanitized case ${run.id} as Markdown.`);
    close(true);
  };

  const exportJson = () => {
    downloadText(`guardflow-case-${run.id}.json`, JSON.stringify(sanitizedCaseJson(run), null, 2) + '\n', 'application/json');
    notify(`Exported sanitized case ${run.id} as JSON.`);
    close(true);
  };

  return (
    <div ref={wrapRef} className="case-actions-wrap">
      <button
        ref={btnRef}
        type="button"
        className="btn btn-quiet case-actions-btn"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        aria-label="Case actions"
        onClick={() => setOpen((v) => !v)}
        data-testid="case-actions-btn"
      >
        <span aria-hidden="true">⋯</span>
      </button>
      {open && (
        <div ref={menuRef} id={menuId} className="case-actions-menu" data-testid="case-actions-menu" onKeyDown={onMenuKeyDown}>
          <div role="menu" aria-label="Case actions" className="case-actions-list">
            <button
              type="button"
              role="menuitem"
              className="case-actions-item"
              onClick={() => {
                void copyText(run.sanitized, plain ? 'redacted prompt' : 'sanitized prompt', notify);
                close(true);
              }}
              data-testid="action-copy-sanitized"
            >
              {plain ? 'Copy redacted prompt' : 'Copy sanitized prompt'}
            </button>
            {!plain && (
              <button
                type="button"
                role="menuitem"
                className="case-actions-item"
                onClick={() => {
                  void copyText(run.sanitized_sha256, 'SHA-256 hash', notify);
                  close(true);
                }}
                data-testid="action-copy-hash"
              >
                Copy SHA-256 hash
              </button>
            )}
            <button
              type="button"
              role="menuitem"
              className="case-actions-item"
              onClick={exportMd}
              data-testid="action-export-md"
            >
              {plain ? 'Export redacted summary (Markdown)' : 'Export sanitized case (Markdown)'}
            </button>
            <button
              type="button"
              role="menuitem"
              className="case-actions-item"
              onClick={exportJson}
              data-testid="action-export-json"
            >
              {plain ? 'Export redacted summary (JSON)' : 'Export sanitized case (JSON)'}
            </button>
          </div>
          <p className="case-actions-notice" data-testid="case-actions-notice">
            {PRIVACY_EXPORT_NOTICE}
          </p>
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ cryptographic proof strip (More details)
function ReceiptProofStrip({
  run,
  receipts,
  isPending,
  onOpenReceipt,
  notify,
}: {
  run: WorkflowRun;
  receipts: Receipt[];
  isPending: boolean;
  onOpenReceipt?: (seq: number) => void;
  notify: (m: string) => void;
}) {
  const activeSeq = run.decision?.receipt_seq ?? run.receipt_seq;
  const entry = useMemo(() => receipts.find((r) => r.seq === activeSeq), [receipts, activeSeq]);
  const [verifying, setVerifying] = useState(false);
  const [verifiedText, setVerifiedText] = useState('');

  useEffect(() => {
    setVerifiedText('');
  }, [run.id, activeSeq, receipts.length]);

  const handleVerify = async () => {
    setVerifying(true);
    try {
      const report = await verifyChain(receipts);
      const msg = report.valid
        ? `Verified: #${activeSeq} intact (${report.verified}/${report.total} chained)`
        : `Chain mismatch at #${report.first_broken_seq}`;
      setVerifiedText(msg);
      notify(msg);
    } finally {
      setVerifying(false);
    }
  };

  const hash = entry?.hash ?? run.decision?.receipt_hash ?? run.receipt_hash;
  const prevHash = entry?.prev_hash ?? '';
  const vaulted = run.withheld.reduce((n, w) => n + w.count, 0);
  const payloadSummary = run.decision
    ? `${run.id} · decision=${run.decision.decision} · sanitized_sha256=${run.sanitized_sha256.slice(0, 12)}…`
    : `${run.id} · status=${run.status} · ${vaulted} tokenized · ${run.leaks} leaks`;

  return (
    <section className="receipt-proof-strip" aria-label="Cryptographic receipt proof" data-testid="run-receipt-proof">
      <div className="receipt-proof-head">
        <span className="receipt-proof-title">
          {isPending ? `Pending draft #${activeSeq} (proposal entry, unapproved)` : `Sealed receipt #${activeSeq}`}
        </span>
        <div className="receipt-proof-actions">
          {verifiedText && (
            <span className="pill pill-verified num" data-testid="run-verify-status">
              {verifiedText}
            </span>
          )}
          <button
            type="button"
            className="btn btn-quiet btn-small"
            disabled={verifying}
            onClick={() => void handleVerify()}
            data-testid="run-verify-receipt"
          >
            {verifying ? 'Verifying…' : 'Verify'}
          </button>
          {onOpenReceipt && (
            <button
              type="button"
              className="btn btn-quiet btn-small"
              onClick={() => onOpenReceipt(activeSeq)}
              data-testid="run-open-ledger"
            >
              Ledger
            </button>
          )}
        </div>
      </div>
      <dl className="receipt-proof-grid">
        <div>
          <dt>SHA-256</dt>
          <dd className="mono hash-wrap" data-testid="run-proof-hash">{hash}</dd>
        </div>
        <div>
          <dt>Prev hash</dt>
          <dd className="mono hash-wrap" data-testid="run-proof-prev">{prevHash || '0'.repeat(64)}</dd>
        </div>
        <div>
          <dt>Payload covered</dt>
          <dd className="mono" data-testid="run-proof-payload">{payloadSummary}</dd>
        </div>
      </dl>
    </section>
  );
}

// ------------------------------------------------------------------ case card
function RunDetail({
  run,
  profile,
  rules,
  receipts,
  raw,
  headingRef,
  notify,
  onOpenReceipt,
  detailMode,
}: {
  run: WorkflowRun;
  profile: Profile;
  rules: CustomRule[];
  receipts: Receipt[];
  raw: string | null;
  headingRef: React.RefObject<HTMLHeadingElement | null>;
  notify: (m: string) => void;
  onOpenReceipt?: (seq: number) => void;
  detailMode: DetailMode;
}) {
  const plain = detailMode === 'less';
  const [openSop, setOpenSop] = useState<string | null>(null);
  const vaulted = run.withheld.reduce((n, w) => n + w.count, 0);
  const progress = checklistProgress(run);
  const history = decisionHistoryOf(run);
  const hasClarifications = (run.clarifications?.length ?? 0) > 0;
  const isPending =
    run.status === 'pending_human_approval' ||
    run.status === 'edits_requested' ||
    run.status === 'finance_countersign';
  const activeSeq = run.decision?.receipt_seq ?? run.receipt_seq;
  const badgeLabel = isPending
    ? `Pending draft #${run.receipt_seq}`
    : run.decision
      ? plain
        ? `Approved record #${activeSeq}`
        : `Sealed receipt #${activeSeq}`
      : plain
        ? `Policy record #${run.receipt_seq}`
        : `Receipt #${run.receipt_seq}`;

  return (
    <article className="run card" aria-labelledby="run-heading" data-testid="run-detail" data-run={run.id} data-status={run.status}>
      <header className="run-head">
        <div className="run-head-top">
          <TurnChip run={run} />
          {!plain && <span className="case-id mono">{run.id}</span>}
          <div className="run-head-actions">
            <button
              type="button"
              className="receipt-jump mono num"
              onClick={() => onOpenReceipt?.(activeSeq)}
              title={
                isPending
                  ? `Open proposal entry #${run.receipt_seq} in ${plain ? 'Approval Proof' : 'Audit Ledger'}`
                  : `Open receipt #${activeSeq} in ${plain ? 'Approval Proof' : 'Audit Ledger'}`
              }
              data-testid="receipt-jump"
            >
              {badgeLabel}
            </button>
            <CaseActionsMenu run={run} notify={notify} detailMode={detailMode} />
          </div>
        </div>
        <h2 id="run-heading" ref={headingRef} tabIndex={-1}>
          {renderNoWrapIds(run.title)}
        </h2>
        <p className="run-meta" data-testid="run-sod-meta">
          <span className="sr-only" data-testid="run-status">{STATUS_LABEL[run.status]}</span>
          <span>Requester: <strong>{formatRequester(run.actor_role)}</strong></span>
          <span aria-hidden="true"> · </span>
          <span>Approver: <strong>{formatApproverFor(run.actor_role)}</strong></span>
          <span aria-hidden="true"> · </span>
          <span className="sod-rule-note">Self-approval blocked</span>
        </p>
      </header>

      <PipelineBar run={run} raw={raw} detailMode={detailMode} />

      <div className="diff" data-testid="redaction-diff">
        <section className="pane pane-raw" aria-labelledby="pane-raw-title">
          <header className="pane-head">
            <span className="pane-icon pane-icon-raw" aria-hidden="true">
              <LockIcon />
            </span>
            <h3 id="pane-raw-title">Original HR note <span className="pane-sub">(Never sent to AI)</span></h3>
            <span className="pill pill-quiet">Local only</span>
          </header>
          {raw !== null ? (
            <RedactedText text={raw} spans={run.spans} label="Original HR note with private values highlighted" testId="run-raw" />
          ) : (
            <p className="diff-text diff-missing" data-testid="run-raw-missing">
              {plain
                ? 'This note was entered in an earlier session. Only the redacted copy and its approval record were saved.'
                : 'This note was entered in an earlier session. Only the sanitized prompt and its SHA-256 fingerprint were saved.'}
            </p>
          )}
          <footer className="pane-foot">
            <span className="legend"><span className="legend-dot tone-comp" aria-hidden="true" />Pay</span>
            <span className="legend"><span className="legend-dot tone-shield" aria-hidden="true" />SSN / bank</span>
            <span className="legend"><span className="legend-dot tone-med" aria-hidden="true" />ADA / medical</span>
            <span className="legend"><span className="legend-dot tone-id" aria-hidden="true" />Identity</span>
          </footer>
        </section>

        <section className="pane pane-clean" aria-labelledby="pane-clean-title">
          <header className="pane-head">
            <span className="pane-icon pane-icon-clean" aria-hidden="true">
              <TokenIcon />
            </span>
            <h3 id="pane-clean-title">
              {run.status === 'blocked_policy' || run.route ? 'Local copy' : plain ? 'Redacted copy for AI' : 'Sanitized prompt'}
            </h3>
            {run.leaks === 0 && <span className="pill pill-verified" data-testid="no-raw-values-pill">No raw personal values sent</span>}
          </header>
          <SanitizedText text={run.sanitized} withheld={run.withheld} testId="run-sanitized" />
          <footer className="pane-foot">
            {!plain && (
              <button
                type="button"
                className="pill pill-hash pill-copy mono"
                title={`Copy SHA-256 hash: ${run.sanitized_sha256}`}
                onClick={() => void copyText(run.sanitized_sha256, 'SHA-256 hash', notify)}
                data-testid="copy-sha256"
              >
                <span className="sr-only">Copy </span>sha256 {run.sanitized_sha256.slice(0, 12)}…
              </button>
            )}
            <button
              type="button"
              className="btn-inline-copy"
              onClick={() => void copyText(run.sanitized, plain ? 'redacted prompt' : 'sanitized prompt', notify)}
              data-testid="copy-sanitized"
            >
              Copy
            </button>
            <span className={run.leaks === 0 ? 'pill pill-verified' : 'pill pill-blocked'} data-testid="run-leaks">
              <ShieldIcon aria-hidden="true" />
              {leakLabel(run.leaks)}
            </span>
          </footer>
        </section>
      </div>

      {plain ? (
        <div className="withheld withheld-plain" data-testid="withheld-plain-summary">
          <ShieldIcon aria-hidden="true" />
          <span>{plainHiddenSummary(run.withheld)}</span>
        </div>
      ) : (
        <section className="withheld" aria-labelledby="withheld-title">
          <h3 id="withheld-title" className="section-label">
            Withheld from external AI <span className="section-count num">{vaulted}</span>
          </h3>
          <EgressList withheld={run.withheld} testId="run-egress" />
        </section>
      )}

      {run.status === 'blocked_policy' && (
        <p className="banner banner-block" data-testid="run-blocked">
          <BlockIcon aria-hidden="true" />
          <span>Policy blocked this request before external AI routing. The firewall flagged “{run.injection.join('”, “')}”. No tool ran.</span>
        </p>
      )}
      {run.status === 'no_ai_deterministic_rule' && run.route && (
        <p className="banner banner-done" data-testid="run-no-ai">
          <CheckIcon aria-hidden="true" />
          <span>
            Handled locally by {run.route.rule}. {run.route.reason}
          </span>
        </p>
      )}

      {run.status === 'pending_human_approval' ? (
        <>
          {!plain && (
            <ReceiptProofStrip
              run={run}
              receipts={receipts}
              isPending={isPending}
              onOpenReceipt={onOpenReceipt}
              notify={notify}
            />
          )}
          <DecisionForm run={run} rules={rules} notify={notify} detailMode={detailMode} />
          {hasClarifications && <ClarificationThread clarifications={run.clarifications!} onOpenReceipt={onOpenReceipt} detailMode={detailMode} />}
          {history.length > 0 && <DecisionRecord history={history} onOpenReceipt={onOpenReceipt} detailMode={detailMode} />}
        </>
      ) : (
        <>
          {history.length > 0 && <DecisionRecord history={history} onOpenReceipt={onOpenReceipt} detailMode={detailMode} />}
          {!plain && (
            <ReceiptProofStrip
              run={run}
              receipts={receipts}
              isPending={isPending}
              onOpenReceipt={onOpenReceipt}
              notify={notify}
            />
          )}
          {hasClarifications && <ClarificationThread clarifications={run.clarifications!} onOpenReceipt={onOpenReceipt} detailMode={detailMode} />}
          {run.status === 'edits_requested' && <ClarifyForm run={run} rules={rules} notify={notify} detailMode={detailMode} />}
          {run.status === 'finance_countersign' && <CountersignBar run={run} rules={rules} notify={notify} detailMode={detailMode} />}
        </>
      )}

      <div className="run-more">
        <JudgmentBoundary profile={profile} detailMode={detailMode} />

        {run.checklist.length > 0 && (
          <section className="subcard" aria-labelledby="checklist-title">
            <div className="subcard-head">
              <h3 id="checklist-title" className="subcard-title">
                <SparkIcon aria-hidden="true" /> Draft checklist for human review
              </h3>
              <span className="pill pill-quiet num checklist-progress" data-testid="checklist-progress">
                {progress.completed} of {progress.total} done
              </span>
            </div>
            <ol className="checklist">
              {run.checklist.map((c) => {
                const checked = !!run.checklist_checked?.[c.id];
                const sopOpen = openSop === c.id;
                return (
                  <li key={c.id} className={checked ? 'checklist-row checklist-row-done' : 'checklist-row'}>
                    <label className="checklist-check">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => void engine.toggleChecklistItem(run.id, c.id)}
                        data-testid={`checklist-item-${c.id}`}
                      />
                      <span className="checklist-item">{c.item}</span>
                    </label>
                    <span className="checklist-meta">
                      <button
                        type="button"
                        className="cite cite-btn mono"
                        aria-expanded={sopOpen}
                        onClick={() => setOpenSop((prev) => (prev === c.id ? null : c.id))}
                        data-testid={`sop-toggle-${c.sop_id}`}
                      >
                        {c.sop_id}
                      </button>
                      <span className="checklist-owner">{c.owner}</span>
                    </span>
                    {sopOpen && (
                      <p className="sop-note" data-testid="sop-context">
                        <strong className="mono">{c.sop_id}</strong>: {SOP_CONTEXT[c.sop_id] ?? 'Standard operating procedure verified by human reviewer.'}
                      </p>
                    )}
                  </li>
                );
              })}
            </ol>
          </section>
        )}
      </div>

      <details className="details">
        <summary>{plain ? `Technical trace (${run.otel.length})` : `OpenTelemetry spans (${run.otel.length})`}</summary>
        <table className="table">
          <caption className="sr-only">Spans for {run.id}</caption>
          <thead>
            <tr>
              <th scope="col">Span</th>
              <th scope="col" className="num">ms</th>
              <th scope="col">Status</th>
            </tr>
          </thead>
          <tbody>
            {run.otel.map((s) => (
              <tr key={s.span_id}>
                <td className="mono">{s.name}</td>
                <td className="num">{s.duration_ms.toFixed(2)}</td>
                <td>{s.status}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="hash mono">trace_id {run.otel[0]?.trace_id}</p>
      </details>
    </article>
  );
}

const BOUNDARY = [
  ['Compensation & leveling calibration', 'An HR business partner decides pay and level changes.'],
  ['ADA / medical accommodation outcome', 'The employee and HR discuss accommodation needs together.'],
  ['Direct HRIS / payroll writes', 'Only an authorized person can change HR or payroll records.'],
];

function JudgmentBoundary({ profile, detailMode }: { profile: Profile; detailMode: DetailMode }) {
  const plain = detailMode === 'less';
  return (
    <section className="subcard boundary" aria-labelledby="boundary-title" data-testid="judgment-boundary">
      <h3 id="boundary-title" className="subcard-title">
        <LockIcon aria-hidden="true" /> {plain ? 'Human-Only Decisions' : 'EU AI Act Art. 14 Human Judgment Boundary'}
      </h3>
      <p className="muted small">AI can help draft a checklist. These decisions and changes stay with people.</p>
      <ul className="boundary-list">
        {BOUNDARY.map(([action, why], i) => (
          <li key={action}>
            <button type="button" className="btn btn-locked" disabled aria-describedby={`boundary-why-${i}`}>
              <LockIcon aria-hidden="true" />
              <span>AI: {action}</span>
            </button>
            <p id={`boundary-why-${i}`} className="boundary-why">
              {plain ? why : `Human-oversight gate aligned with EU AI Act Art. 14 (Annex III HR systems). ${why}`}
            </p>
          </li>
        ))}
      </ul>
      {(profile.ai_scope.length > 0 || profile.human_boundary.length > 0) && (
        <details className="details scope-note" data-testid="profile-scope-note">
          <summary>Profile scope for {profile.company_target}</summary>
          <div className="scope-columns">
            {profile.ai_scope.length > 0 && (
              <div>
                <p className="scope-label">AI may assist with</p>
                <ul className="plain scope-list">
                  {profile.ai_scope.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
            )}
            {profile.human_boundary.length > 0 && (
              <div>
                <p className="scope-label">Human approver owns</p>
                <ul className="plain scope-list">
                  {profile.human_boundary.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </details>
      )}
    </section>
  );
}

// ------------------------------------------------------------------ live notes scan hint
function NotesScanHint({ text, rules, testId = 'notes-scan-hint', detailMode = 'less' }: { text: string; rules: CustomRule[]; testId?: string; detailMode?: DetailMode }) {
  const plain = detailMode === 'less';
  const { scan, error, pending } = useLiveScan(text, undefined, rules);
  const withheld = scan?.result.withheld.reduce((n, w) => n + w.count, 0) ?? 0;
  return (
    <p className="notes-scan-hint muted small" aria-live="polite" data-testid={testId} data-pending={pending ? 'true' : 'false'}>
      {error
        ? error
        : scan
          ? withheld > 0
            ? `${plain ? 'Privacy shield preview' : 'PII firewall preview'}: ${withheld} ${withheld === 1 ? 'value' : 'values'} will be replaced by vault tokens · ${leakLabel(scan.result.leaks)}`
            : `${plain ? 'Privacy shield preview' : 'PII firewall preview'}: 0 sensitive values detected · ${leakLabel(scan.result.leaks)}`
          : 'Scanning notes locally...'}
    </p>
  );
}

// ------------------------------------------------------------------ decision bar
const DECISIONS: { v: HumanDecision['decision']; label: string; plainLabel: string; hint: string; tone: string; Icon: typeof SealIcon }[] = [
  { v: 'approve', label: 'Approve & Seal SHA-256 Receipt', plainLabel: 'Approve & Save Proof', hint: 'Sign off and save a verifiable audit record', tone: 'approve', Icon: SealIcon },
  { v: 'request_edit', label: 'Request Clarification', plainLabel: 'Request Clarification', hint: 'Send back to the requester with notes', tone: 'clarify', Icon: ReturnIcon },
  { v: 'reject', label: 'Block / Escalate', plainLabel: 'Block / Escalate', hint: 'Stop this case and record why', tone: 'block', Icon: EscalateIcon },
];

function DecisionForm({ run, rules, notify, detailMode }: { run: WorkflowRun; rules: CustomRule[]; notify: (m: string) => void; detailMode: DetailMode }) {
  const plain = detailMode === 'less';
  const [decision, setDecision] = useState<HumanDecision['decision'] | ''>('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!decision) {
      setErr(
        plain
          ? 'Choose Approve & Save Proof, Request Clarification, or Block / Escalate first.'
          : 'Choose Approve & Seal, Request Clarification, or Block / Escalate first.',
      );
      return;
    }
    setBusy(true);
    setErr('');
    try {
      const r = await engine.decide(run.id, decision, notes);
      notify(`Decision recorded · ${r.decision?.decision.replace('_', ' ')} · receipt #${r.decision?.receipt_seq} saved.`);
    } catch (ex) {
      setErr((ex as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="decision" onSubmit={submit} data-testid="decision-form">
      <fieldset className="decision-set">
        <legend className="decision-legend">
          <span className="decision-legend-title">Your decision</span>
          <span className="decision-legend-hint">
            One case at a time · Approver: {formatApproverFor(run.actor_role)} · Self-approval blocked
          </span>
        </legend>
        <div className="decision-options">
          {DECISIONS.map(({ v, label, plainLabel, hint, tone, Icon }) => (
            <label key={v} className={`decision-option decision-${tone}`}>
              <input type="radio" name={`decision-${run.id}`} value={v} checked={decision === v} onChange={() => setDecision(v)} data-testid={`decision-${v}`} />
              <span className="decision-icon" aria-hidden="true">
                <Icon />
              </span>
              <span className="decision-text">
                <span className="decision-label">{plain ? plainLabel : label}</span>
                <span className="decision-hint">{hint}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="decision-commit">
        <div className="decision-notes">
          <label htmlFor="reviewer-notes" className="field-label">
            Reviewer notes <span className="field-hint">(scanned before storage)</span>
          </label>
          <textarea id="reviewer-notes" className="textarea" rows={2} placeholder="Notes..." value={notes} onInput={(e) => setNotes(e.currentTarget.value)} onChange={() => undefined} spellCheck={false} autoComplete="off" data-testid="reviewer-notes" />
        </div>
        <button
          type="submit"
          className="btn btn-primary decision-submit"
          disabled={busy || !decision}
          title={!decision ? 'Choose an action above to enable recording' : undefined}
          data-testid="decision-submit"
        >
          <SealIcon aria-hidden="true" />
          <span>Record decision</span>
        </button>
      </div>
      {notes.trim().length > 0 && <NotesScanHint text={notes} rules={rules} detailMode={detailMode} />}
      <p role="alert" className="alert-slot">{err}</p>
    </form>
  );
}

// ------------------------------------------------------------------ clarification & finance countersign
function ClarificationThread({ clarifications, onOpenReceipt, detailMode }: { clarifications: ClarificationEntry[]; onOpenReceipt?: (seq: number) => void; detailMode: DetailMode }) {
  const plain = detailMode === 'less';
  return (
    <section className="clarify-thread" aria-label="Clarification history" data-testid="clarification-thread">
      <h3 className="section-label">
        Clarification replies <span className="section-count num">{clarifications.length}</span>
      </h3>
      <ol className="clarify-list">
        {clarifications.map((entry) => (
          <li key={entry.id} className="clarify-item">
            <div className="clarify-item-head">
              <span className="clarify-actor">{entry.actor.replace(/_/g, ' ')}</span>
              <time className="mono muted small" dateTime={entry.timestamp}>
                {entry.timestamp.replace('T', ' ').replace('Z', '')}
              </time>
              <button
                type="button"
                className="receipt-jump mono num"
                onClick={() => onOpenReceipt?.(entry.receipt_seq)}
              >
                {plain ? `record #${entry.receipt_seq}` : `receipt #${entry.receipt_seq}`}
              </button>
            </div>
            <p className="clarify-body">{entry.message}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

function ClarifyForm({ run, rules, notify, detailMode }: { run: WorkflowRun; rules: CustomRule[]; notify: (m: string) => void; detailMode: DetailMode }) {
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const inputId = `clarify-input-${run.id}`;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!msg.trim()) {
      setErr('Enter a clarification reply before resubmitting.');
      return;
    }
    setBusy(true);
    setErr('');
    try {
      const updated = await engine.clarifyWorkflow(run.id, msg);
      const last = updated.clarifications?.at(-1);
      setMsg('');
      notify(`Clarification submitted · receipt #${last?.receipt_seq ?? updated.receipt_seq} saved. Case returned for HRBP review.`);
    } catch (ex) {
      setErr((ex as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="clarify-box" onSubmit={submit} data-testid="clarify-form">
      <div className="clarify-head">
        <h3 className="subcard-title">
          <ReturnIcon aria-hidden="true" /> Requester clarification
        </h3>
        <p className="muted small">
          Private values in your reply are replaced with local vault tokens before returning this case to Elena Vance (HRBP Approver).
        </p>
      </div>
      <label htmlFor={inputId} className="field-label">
        Clarification reply <span className="field-hint">(scanned before storage)</span>
      </label>
      <textarea
        id={inputId}
        className="textarea"
        rows={3}
        placeholder="Add the requested context or policy detail..."
        value={msg}
        onInput={(e) => setMsg(e.currentTarget.value)}
        onChange={() => undefined}
        spellCheck={false}
        autoComplete="off"
        data-testid="clarify-input"
      />
      {msg.trim().length > 0 && <NotesScanHint text={msg} rules={rules} testId="clarify-scan-hint" detailMode={detailMode} />}
      <div className="row-actions">
        <button type="submit" className="btn btn-primary" disabled={busy || !msg.trim()} data-testid="clarify-submit">
          Resubmit for HRBP review
        </button>
      </div>
      <p role="alert" className="alert-slot">{err}</p>
    </form>
  );
}

function CountersignBar({ run, rules, notify, detailMode }: { run: WorkflowRun; rules: CustomRule[]; notify: (m: string) => void; detailMode: DetailMode }) {
  const plain = detailMode === 'less';
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const inputId = `countersign-notes-${run.id}`;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr('');
    try {
      const updated = await engine.countersignWorkflow(run.id, notes);
      setNotes('');
      notify(`Finance countersign sealed · receipt #${updated.decision?.receipt_seq ?? updated.receipt_seq} saved.`);
    } catch (ex) {
      setErr((ex as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="countersign-bar" onSubmit={submit} data-testid="countersign-form">
      <div className="countersign-head">
        <h3 className="subcard-title">
          <SealIcon aria-hidden="true" /> Finance countersign required
        </h3>
        <p className="muted small">
          {plain
            ? 'People Ops approved this case. Record Finance sign-off to save the final approval proof.'
            : 'People Ops approved this case. Record Finance sign-off to seal the final SHA-256 audit receipt.'}
        </p>
      </div>
      <div className="decision-commit">
        <div className="decision-notes">
          <label htmlFor={inputId} className="field-label">
            Finance notes <span className="field-hint">(optional, scanned before storage)</span>
          </label>
          <textarea
            id={inputId}
            className="textarea"
            rows={2}
            placeholder="Cost center or payroll confirmation..."
            value={notes}
            onInput={(e) => setNotes(e.currentTarget.value)}
            onChange={() => undefined}
            spellCheck={false}
            autoComplete="off"
            data-testid="countersign-notes"
          />
        </div>
        <button type="submit" className="btn btn-primary decision-submit" disabled={busy} data-testid="countersign-submit">
          <SealIcon aria-hidden="true" />
          <span>{plain ? 'Finance Countersign & Save' : 'Finance Countersign & Seal'}</span>
        </button>
      </div>
      {notes.trim().length > 0 && <NotesScanHint text={notes} rules={rules} testId="countersign-scan-hint" detailMode={detailMode} />}
      <p role="alert" className="alert-slot">{err}</p>
    </form>
  );
}

function DecisionRecord({ history, onOpenReceipt, detailMode }: { history: HumanDecision[]; onOpenReceipt?: (seq: number) => void; detailMode: DetailMode }) {
  const plain = detailMode === 'less';
  const d = history[history.length - 1];
  const prior = history.slice(0, -1);
  const tone = d.decision === 'approve' ? 'done' : d.decision === 'reject' ? 'block' : 'you';
  return (
    <section className={`sealed sealed-${tone}`} aria-label="Sealed human decision">
      <span className="sealed-icon" aria-hidden="true">
        {d.decision === 'approve' ? <SealIcon /> : d.decision === 'reject' ? <EscalateIcon /> : <NoteIcon />}
      </span>
      <div className="sealed-body">
        <dl className="facts sealed-facts" data-testid="decision-record">
          <div>
            <dt>Human decision</dt>
            <dd data-testid="decision-value">{d.decision.replace('_', ' ')}</dd>
          </div>
          <div>
            <dt>Reviewer role</dt>
            <dd>{formatReviewer(d.reviewer)}</dd>
          </div>
          {d.notes && (
            <div>
              <dt>Notes as stored</dt>
              <dd>{d.notes}</dd>
            </div>
          )}
          <div>
            <dt>{plain ? 'Approval proof' : 'Receipt'}</dt>
            <dd className="mono">
              <button
                type="button"
                className="receipt-jump mono num"
                onClick={() => onOpenReceipt?.(d.receipt_seq)}
                title={plain ? `Open approval record #${d.receipt_seq}` : `Open receipt #${d.receipt_seq} in Audit Ledger`}
              >
                {plain ? `Record #${d.receipt_seq}` : `#${d.receipt_seq} · ${d.receipt_hash.slice(0, 24)}…`}
              </button>
            </dd>
          </div>
        </dl>
        {prior.length > 0 && (
          <div className="decision-history" data-testid="decision-history">
            <p className="section-label">Earlier decisions ({prior.length})</p>
            <ol className="decision-history-list">
              {prior.map((item) => (
                <li key={item.receipt_seq} className="decision-history-item">
                  <strong>{item.decision.replace('_', ' ')}</strong>
                  <span> · {formatReviewer(item.reviewer)}</span>
                  {item.notes && <span> · {item.notes}</span>}
                  <span> · </span>
                  <button type="button" className="receipt-jump mono num" onClick={() => onOpenReceipt?.(item.receipt_seq)}>
                    #{item.receipt_seq}
                  </button>
                </li>
              ))}
            </ol>
          </div>
        )}
      </div>
    </section>
  );
}

// ------------------------------------------------------------------ composer
function Composer({
  profile,
  snap,
  onRan,
  notify,
  handoffText,
  onConsumeHandoff,
  promptRef,
  detailMode,
}: {
  profile: Profile;
  snap: Snapshot;
  onRan: (id: string) => void;
  notify: (m: string) => void;
  handoffText?: string | null;
  onConsumeHandoff?: () => void;
  promptRef: React.RefObject<HTMLTextAreaElement | null>;
  detailMode: DetailMode;
}) {
  const plain = detailMode === 'less';
  const [title, setTitle] = useState(handoffText ? 'Note sent to Workflow Desk' : profile.sample_workflow_title);
  const [text, setText] = useState(handoffText ?? profile.sample_workflow_prompt);
  const [role, setRole] = useState<RoleId>('people_ops');
  const [key, setKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const prevProfileRef = useRef(profile.id);
  const { scan, error, pending } = useLiveScan(text, undefined, snap.rules);

  useEffect(() => {
    if (prevProfileRef.current !== profile.id) {
      prevProfileRef.current = profile.id;
      setTitle(profile.sample_workflow_title);
      setText(profile.sample_workflow_prompt);
      setKey((k) => k + 1);
    }
  }, [profile.id, profile.sample_workflow_title, profile.sample_workflow_prompt]);

  useEffect(() => {
    if (!handoffText) return;
    setTitle('Note sent to Workflow Desk');
    setText(handoffText);
    setKey((k) => k + 1);
    onConsumeHandoff?.();
    window.setTimeout(() => {
      promptRef.current?.scrollIntoView({ behavior: 'auto', block: 'center' });
      promptRef.current?.focus();
    }, 0);
  }, [handoffText, onConsumeHandoff, promptRef]);

  const run = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await engine.runWorkflow(profile.id, title, text, role);
      onRan(r.id);
      notify(`Run ${r.id}: ${STATUS_LABEL[r.status]}. Receipt #${r.receipt_seq} appended.`);
    } catch (ex) {
      notify(`Run failed: ${(ex as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  const withheld = scan?.result.withheld.reduce((n, w) => n + w.count, 0) ?? 0;
  const tone = !scan ? 'quiet' : scan.result.injection.length ? 'blocked' : withheld ? 'verified' : 'quiet';
  return (
    <form className="composer card" onSubmit={run} aria-labelledby="composer-title" data-testid="composer">
      <div className="card-head">
        <h2 id="composer-title">New HR request</h2>
        <p className="muted small">
          {plain
            ? 'The privacy shield hides private details before drafting. A person reviews each proposal.'
            : 'The firewall tokenizes sensitive values before drafting. A person reviews each proposal.'}
        </p>
      </div>
      <div className="composer-grid">
        <div className="composer-meta-row">
          <div>
            <label htmlFor="wf-title" className="field-label">Title</label>
            <input key={`t${key}`} id="wf-title" className="input" defaultValue={title} onInput={(e) => setTitle(e.currentTarget.value)} spellCheck={false} autoComplete="off" />
          </div>
          <div>
            <label htmlFor="wf-role" className="field-label">Requester role</label>
            <div className="select-wrap">
              <select id="wf-role" className="select" value={role} onChange={(e) => setRole(e.target.value as RoleId)} data-testid="workflow-role">
                {ROLES.map((r) => (
                  <option key={r.id} value={r.id}>{r.label}</option>
                ))}
              </select>
              <ChevronIcon className="select-chevron" />
            </div>
          </div>
        </div>
        <div className="composer-prompt">
          <label htmlFor="wf-prompt" className="field-label">HR request</label>
          <textarea
            ref={promptRef}
            key={`p${key}`}
            id="wf-prompt"
            className="textarea"
            rows={4}
            defaultValue={text}
            onInput={(e) => setText(e.currentTarget.value)}
            spellCheck={false}
            autoComplete="off"
            data-testid="workflow-prompt"
          />
        </div>
      </div>
      <div className="composer-foot">
        <p className={`verdict verdict-${tone}`} aria-live="polite" data-testid="composer-preview" data-pending={pending ? 'true' : 'false'} data-scan-key={scan ? scanKey(scan.text) : ''}>
          {scan
            ? `${withheld} ${withheld === 1 ? 'value' : 'values'} withheld from external AI · ${scan.result.injection.length ? 'Policy will block this request before drafting' : scan.result.route ? `${scan.result.route.rule} answers this without AI` : 'A person reviews the draft'}`
            : 'Checking the request locally'}
        </p>
        <button type="submit" className="btn btn-primary" disabled={busy} data-testid="workflow-run">
          Run governed workflow
        </button>
      </div>
      <p role="alert" className="alert-slot">{error}</p>
    </form>
  );
}
