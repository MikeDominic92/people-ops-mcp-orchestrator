import type { ReactNode } from 'react';

const STATUS: Record<string, [string, string]> = {
  pending_human_approval: ['pill-warn', 'Pending Human Gate'],
  approved: ['pill-pass', 'Approved'],
  rejected: ['pill-block', 'Rejected'],
  edits_requested: ['pill-warn', 'Edits Requested'],
  blocked_policy: ['pill-block', 'Blocked · Policy'],
  no_ai_deterministic_rule: ['pill-accent', 'No AI Needed'],
};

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

export function SectionHeader({ eyebrow, title, children, id }: { eyebrow?: string; title: string; children?: ReactNode; id?: string }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3 mb-4">
      <div className="min-w-0">
        {eyebrow && <div className="eyebrow mb-1">{eyebrow}</div>}
        <h2 id={id} className="text-lg sm:text-xl font-semibold leading-tight">
          {title}
        </h2>
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

export function Card({ children, className = '', testId, as: Tag = 'section', labelledBy }: { children: ReactNode; className?: string; testId?: string; as?: 'section' | 'div' | 'article'; labelledBy?: string }) {
  return (
    <Tag className={`card p-4 sm:p-5 min-w-0 ${className}`} data-testid={testId} aria-labelledby={labelledBy}>
      {children}
    </Tag>
  );
}

export function Kpi({ label, value, hint, tone = 'pass', testId }: { label: string; value: string; hint: string; tone?: 'pass' | 'warn' | 'block'; testId?: string }) {
  const dotColor = tone === 'pass' ? 'var(--status-pass-fg)' : tone === 'warn' ? 'var(--status-warn-fg)' : 'var(--status-block-fg)';
  return (
    <div className="card p-4 min-w-0" data-testid={testId}>
      <div className="flex items-center justify-between gap-2">
        <span className="eyebrow">{label}</span>
        <span className="size-2 rounded-full shrink-0" style={{ background: dotColor }} aria-hidden />
      </div>
      <div className="mt-2 text-3xl font-semibold tracking-tight num">{value}</div>
      <div className="mt-1 text-[13px] text-ink-2">{hint}</div>
    </div>
  );
}

export function JsonBlock({ value, testId }: { value: unknown; testId?: string }) {
  return (
    <pre className="inset p-3 text-[12px] leading-relaxed overflow-x-auto whitespace-pre-wrap break-all mono text-ink" data-testid={testId}>
      {JSON.stringify(value, null, 2)}
    </pre>
  );
}
