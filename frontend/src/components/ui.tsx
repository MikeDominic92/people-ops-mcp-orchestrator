import { Check, type LucideIcon } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { copyText } from '../lib/clipboard';

const STATUS: Record<string, [string, string]> = {
  pending_human_approval: ['pill-warn', 'Pending human gate'],
  approved: ['pill-pass', 'Approved'],
  rejected: ['pill-block', 'Rejected'],
  edits_requested: ['pill-warn', 'Edits requested'],
  blocked_policy: ['pill-block', 'Blocked by policy'],
  no_ai_deterministic_rule: ['pill-accent', 'No AI needed'],
};

export function statusLabel(status: string): string {
  return STATUS[status]?.[1] ?? status.replace(/_/g, ' ');
}

export function StatusPill({ status, testId }: { status: string; testId?: string }) {
  const [cls, label] = STATUS[status] ?? ['pill-neutral', status.replace(/_/g, ' ')];
  return (
    <span className={`pill ${cls}`} data-testid={testId} data-status={status}>
      {label}
    </span>
  );
}

export function Pill({ tone = 'neutral', children, testId, title }: { tone?: 'pass' | 'warn' | 'block' | 'neutral' | 'accent'; children: ReactNode; testId?: string; title?: string }) {
  return (
    <span className={`pill pill-${tone}`} data-testid={testId} title={title}>
      {children}
    </span>
  );
}

/** Compact panel heading: one title line, optional quiet description, actions on the right. */
export function SectionHeader({ title, description, children, id }: { title: ReactNode; description?: ReactNode; children?: ReactNode; id?: string }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2 mb-4">
      <div className="min-w-0">
        <h2 id={id} className="panel-title">
          {title}
        </h2>
        {description && <p className="mt-0.5 text-[13px] text-ink-2">{description}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

export function Card({ children, className = '', testId, as: Tag = 'section', labelledBy }: { children: ReactNode; className?: string; testId?: string; as?: 'section' | 'div' | 'article'; labelledBy?: string }) {
  return (
    <Tag className={`panel p-4 sm:p-5 min-w-0 ${className}`} data-testid={testId} aria-labelledby={labelledBy}>
      {children}
    </Tag>
  );
}

export function JsonBlock({ value, testId }: { value: unknown; testId?: string }) {
  return (
    <pre className="well p-3 text-[12px] leading-relaxed overflow-x-auto whitespace-pre-wrap break-all mono text-ink" data-testid={testId}>
      {JSON.stringify(value, null, 2)}
    </pre>
  );
}

/**
 * Action button with instant in-place confirmation. `run` returns the confirmation label
 * (or throws). The label flips for 1.6s and the parent may also announce via the live region.
 */
export function ActionButton({
  icon: Icon,
  label,
  run,
  testId,
  className = 'btn',
  disabled,
  onDone,
}: {
  icon: LucideIcon;
  label: string;
  run: () => Promise<string> | string;
  testId?: string;
  className?: string;
  disabled?: boolean;
  onDone?: (message: string) => void;
}) {
  const [done, setDone] = useState('');
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  async function onClick() {
    try {
      const msg = await run();
      setDone(msg);
      onDone?.(msg);
    } catch (e) {
      const msg = `Failed: ${(e as Error).message}`;
      setDone(msg);
      onDone?.(msg);
    }
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setDone(''), 1600);
  }

  return (
    <button type="button" className={className} onClick={onClick} disabled={disabled} data-testid={testId} data-done={done ? '' : undefined}>
      {done ? <Check size={15} aria-hidden /> : <Icon size={15} aria-hidden />}
      <span>{done || label}</span>
    </button>
  );
}

export async function copyAction(text: string, doneLabel = 'Copied'): Promise<string> {
  await copyText(text);
  return doneLabel;
}
