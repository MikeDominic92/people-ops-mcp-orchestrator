import { useCallback, useEffect, useMemo, useRef, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { receiptFamilyOf, type ReceiptFamily } from '../engine/selectors';
import type { Receipt, WorkflowRun } from '../engine/types';
import { CheckIcon, ClockIcon, LedgerIcon, ShieldIcon } from './Icons';

const FOCUSABLE = ':is(button,input,select,textarea,a[href],[tabindex]):not(:disabled):not([tabindex="-1"])';

const FAMILY_LABEL: Record<ReceiptFamily, string> = {
  workflow: 'Workflow',
  human_gate: 'Human gate',
  rbac: 'RBAC',
  mcp: 'MCP',
  pii: 'PII rules',
  other: 'System',
};

function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function summarizeReceipt(r: Receipt): string {
  const wf = typeof r.payload.workflow_id === 'string' ? r.payload.workflow_id : '';
  const tool = typeof r.payload.tool === 'string' ? r.payload.tool : '';
  const ruleName = typeof r.payload.name === 'string' ? r.payload.name : '';
  switch (r.action) {
    case 'workflow.proposed':
      return wf ? `Workflow proposed (${wf})` : 'Workflow proposed';
    case 'workflow.blocked_policy':
      return wf ? `Policy blocked prompt (${wf})` : 'Policy blocked prompt';
    case 'workflow.no_ai_rule':
      return wf ? `Deterministic no-AI route (${wf})` : 'Deterministic no-AI route';
    case 'workflow.clarified':
      return wf ? `Requester clarification submitted (${wf})` : 'Requester clarification submitted';
    case 'human_gate.approve':
      return wf ? `Approved by reviewer (${wf})` : 'Approved by reviewer';
    case 'human_gate.request_edit':
      return wf ? `Clarification requested (${wf})` : 'Clarification requested';
    case 'human_gate.reject':
      return wf ? `Rejected by reviewer (${wf})` : 'Rejected by reviewer';
    case 'human_gate.finance_countersign':
      return wf ? `Finance countersign sealed (${wf})` : 'Finance countersign sealed';
    case 'rbac.grant':
      return tool ? `Granted tool ${tool}` : 'Tool permission granted';
    case 'rbac.revoke':
      return tool ? `Revoked tool ${tool}` : 'Tool permission revoked';
    case 'rbac.inherit':
      return tool ? `Inherited baseline for ${tool}` : 'Tool permission reset to inherited';
    case 'rbac.reset':
      return 'Tool permissions matrix reset to baseline';
    case 'mcp.invoke': {
      const verdict = typeof r.payload.verdict === 'string' ? r.payload.verdict : '';
      return tool ? `${tool}${verdict ? ` (${verdict})` : ''}` : 'MCP tool call evaluated';
    }
    case 'pii.rule_added':
      return ruleName ? `Added custom PII rule ${ruleName}` : 'Added custom PII rule';
    case 'pii.rule_updated':
      return ruleName ? `Updated custom PII rule ${ruleName}` : 'Updated custom PII rule';
    case 'pii.rule_removed':
      return ruleName ? `Removed custom PII rule ${ruleName}` : 'Removed custom PII rule';
    case 'pii.rule_enabled':
      return ruleName ? `Enabled custom PII rule ${ruleName}` : 'Enabled custom PII rule';
    case 'pii.rule_disabled':
      return ruleName ? `Disabled custom PII rule ${ruleName}` : 'Disabled custom PII rule';
    default:
      return r.action.replace(/[._]/g, ' ');
  }
}

interface Props {
  open: boolean;
  onClose: () => void;
  receipts: Receipt[];
  workflows: WorkflowRun[];
  readReceiptSeq: number;
  onMarkAllRead: () => void;
  onOpenRun: (run: WorkflowRun) => void;
  onOpenReceipt: (seq: number) => void;
}

export function ActivityInbox({
  open,
  onClose,
  receipts,
  workflows,
  readReceiptSeq,
  onMarkAllRead,
  onOpenRun,
  onOpenReceipt,
}: Props) {
  const drawerRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const prevFocusRef = useRef<HTMLElement | null>(null);
  const restoreFocusRef = useRef(true);

  const recent = useMemo(() => [...receipts].reverse().slice(0, 40), [receipts]);
  const workflowById = useMemo(() => {
    const map = new Map<string, WorkflowRun>();
    for (const w of workflows) map.set(w.id, w);
    return map;
  }, [workflows]);

  const unreadCount = useMemo(
    () => receipts.reduce((n, r) => (r.seq > readReceiptSeq ? n + 1 : n), 0),
    [receipts, readReceiptSeq],
  );

  useEffect(() => {
    if (!open) return;
    restoreFocusRef.current = true;
    prevFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeRef.current?.focus({ preventScroll: true });
    return () => {
      if (restoreFocusRef.current) prevFocusRef.current?.focus({ preventScroll: true });
    };
  }, [open]);

  const handleKeyDown = useCallback(
    (e: ReactKeyboardEvent<HTMLDivElement>) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
        return;
      }
      if (e.key === 'Tab' && drawerRef.current) {
        const nodes = Array.from(drawerRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
          (n) => !n.hidden && !n.classList.contains('sr-only') && n.getAttribute('aria-hidden') !== 'true',
        );
        if (!nodes.length) return;
        const first = nodes[0];
        const last = nodes[nodes.length - 1];
        const active = document.activeElement as HTMLElement | null;
        if (e.shiftKey) {
          if (!active || active === first || !drawerRef.current.contains(active)) {
            e.preventDefault();
            last.focus({ preventScroll: true });
          }
        } else if (!active || active === last || !drawerRef.current.contains(active)) {
          e.preventDefault();
          first.focus({ preventScroll: true });
        }
      }
    },
    [onClose],
  );

  if (!open) return null;

  return (
    <div
      className="inbox-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onKeyDown={handleKeyDown}
    >
      <div
        ref={drawerRef}
        className="inbox-drawer"
        role="dialog"
        aria-modal="true"
        aria-label="Activity inbox"
        data-testid="activity-inbox"
      >
        <div className="inbox-head">
          <div className="inbox-head-title">
            <h2>Activity inbox</h2>
            <span className="inbox-unread-pill num" data-testid="inbox-unread-count">
              {unreadCount > 0 ? `${unreadCount} unread` : 'All caught up'}
            </span>
          </div>
          <div className="inbox-head-actions">
            <button
              type="button"
              className="btn btn-quiet btn-small inbox-mark-btn"
              onClick={onMarkAllRead}
              disabled={unreadCount === 0}
              data-testid="inbox-mark-read"
            >
              <CheckIcon aria-hidden="true" />
              <span>Mark all read</span>
            </button>
            <button
              ref={closeRef}
              type="button"
              className="btn btn-quiet btn-small inbox-close-btn"
              onClick={onClose}
              aria-label="Close activity inbox"
              data-testid="inbox-close"
            >
              Close
            </button>
          </div>
        </div>
        <div className="inbox-body">
          {recent.length === 0 ? (
            <div className="inbox-empty" data-testid="inbox-empty">
              <p>No audit receipts recorded yet.</p>
              <p className="muted small">Actions in the desk, PII Lab, or Tool Permissions appear here.</p>
            </div>
          ) : (
            <ol className="inbox-list" aria-label="Recent audit events">
              {recent.map((r) => {
                const family = receiptFamilyOf(r.action);
                const unread = r.seq > readReceiptSeq;
                const wfId = typeof r.payload.workflow_id === 'string' ? r.payload.workflow_id : '';
                const matchedRun = wfId ? workflowById.get(wfId) : undefined;
                const jumpLabel = matchedRun ? 'Open case' : `Inspect receipt #${r.seq}`;
                return (
                  <li key={r.seq}>
                    <button
                      type="button"
                      className="inbox-item"
                      data-testid="inbox-item"
                      data-seq={r.seq}
                      data-unread={unread ? 'true' : 'false'}
                      onClick={() => {
                        restoreFocusRef.current = false;
                        onClose();
                        if (matchedRun) onOpenRun(matchedRun);
                        else onOpenReceipt(r.seq);
                      }}
                    >
                      <span className="inbox-item-top">
                        <span className="inbox-item-status">
                          {unread && <span className="inbox-dot" aria-hidden="true" />}
                          <span className="sr-only">{unread ? 'Unread: ' : 'Read: '}</span>
                          <span className={`inbox-family inbox-family-${family}`}>
                            {family === 'human_gate' || family === 'pii' ? (
                              <ShieldIcon className="inbox-family-icon" />
                            ) : (
                              <LedgerIcon className="inbox-family-icon" />
                            )}
                            {FAMILY_LABEL[family]}
                          </span>
                        </span>
                        <span className="inbox-seq mono">#{r.seq}</span>
                      </span>
                      <span className="inbox-summary">{summarizeReceipt(r)}</span>
                      <span className="inbox-meta">
                        <span>{r.actor.replace(/_/g, ' ')}</span>
                        <span aria-hidden="true">·</span>
                        <span className="inbox-time">
                          <ClockIcon aria-hidden="true" />
                          {formatTime(r.ts)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="inbox-jump">{jumpLabel}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
          )}
        </div>
        <div className="inbox-foot">
          <span className="muted small">Showing latest {recent.length} of {receipts.length} SHA-256 chained receipts.</span>
        </div>
      </div>
    </div>
  );
}
