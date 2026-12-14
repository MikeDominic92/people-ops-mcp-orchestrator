// Redaction diff primitives: semantic PII chips over the raw note, matching vault-token badges over the
// sanitized prompt, and a small SVG share bar of what was withheld. Read-only rendering: the text is
// split on exact span offsets and on the run's own token set, so no regex guesses at user text.
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import type { ScanSpan, SpanKind, WithheldClass } from '../engine/types';

export type Tone = 'shield' | 'comp' | 'med' | 'id' | 'custom';

export const TONE: Record<SpanKind, Tone> = {
  ssn: 'shield', pan: 'shield', iban: 'shield', compensation: 'comp', medical: 'med',
  email: 'id', phone: 'id', address: 'id', employee_id: 'id', custom: 'custom',
};

export const CATEGORY: Record<SpanKind, string> = {
  ssn: 'SSN', pan: 'Payment card', iban: 'Bank account (IBAN)', compensation: 'Pay', medical: 'Medical or ADA',
  email: 'Email', phone: 'Phone', address: 'Street address', employee_id: 'Employee ID', custom: 'Custom rule',
};

export const categoryOf = (w: { kind: SpanKind; rule?: string }) => (w.kind === 'custom' ? w.rule ?? 'Custom rule' : CATEGORY[w.kind]);

export const leakLabel = (leaks: number) => `${leaks} ${leaks === 1 ? 'leak' : 'leaks'} after re-scan`;

/** Prevent employee/case IDs like EMP-1042 or EMP-1077 from splitting across lines. */
export function renderNoWrapIds(text: string): ReactNode {
  const re = /\b(?:EMP|EID)-\d{3,6}\b/g;
  const parts: ReactNode[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    parts.push(
      <span key={i++} className="nowrap">
        {m[0]}
      </span>,
    );
    last = m.index + m[0].length;
  }
  if (!parts.length) return text;
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

/** Raw note with each detected value wrapped in a rounded semantic chip. */
export function RedactedText({ text, spans, testId, label }: { text: string; spans: ScanSpan[]; testId: string; label: string }) {
  const parts: ReactNode[] = [];
  let last = 0;
  const sorted = [...spans].sort((a, b) => a.start - b.start);
  sorted.forEach((s, i) => {
    if (s.start < last || s.end > text.length) return;
    parts.push(text.slice(last, s.start));
    parts.push(
      <mark
        key={i}
        className={`pii-chip tone-${TONE[s.kind]}`}
        title={`${categoryOf(s)} · Withheld from external AI and replaced by ${s.token}`}
        data-kind={s.kind}
      >
        {text.slice(s.start, s.end)}
      </mark>,
    );
    last = s.end;
  });
  parts.push(text.slice(last));
  return (
    <div className="diff-text" role="region" aria-label={label} data-testid={testId} data-span-count={spans.length}>
      {parts}
    </div>
  );
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Sanitized prompt with every vault token rendered as a color-coded monospace badge. */
export function SanitizedText({ text, withheld, testId, live = false }: { text: string; withheld: WithheldClass[]; testId: string; live?: boolean }) {
  const [copied, setCopied] = useState<string | null>(null);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const copyToken = (token: string) => {
    void navigator.clipboard?.writeText(token).then(
      () => {
        setCopied(token);
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => setCopied(null), 1500);
      },
      () => undefined,
    );
  };

  const kindOf = new Map<string, WithheldClass>();
  for (const w of withheld) for (const t of w.tokens) kindOf.set(t, w);
  const tokens = [...kindOf.keys()].sort((a, b) => b.length - a.length);
  const parts: ReactNode[] = [];
  if (tokens.length && text) {
    const re = new RegExp(tokens.map(escapeRe).join('|'), 'g');
    let last = 0;
    let m: RegExpExecArray | null;
    let i = 0;
    while ((m = re.exec(text))) {
      parts.push(text.slice(last, m.index));
      const token = m[0];
      const w = kindOf.get(token)!;
      const prevChar = m.index > 0 ? text.slice(m.index - 1, m.index) : '';
      const nextChar = text.slice(m.index + token.length, m.index + token.length + 1);
      const afterOpen = /^[([{"']$/.test(prevChar);
      const beforePunct = /^[.,;:!?)\]]$/.test(nextChar);
      parts.push(
        <span
          key={i++}
          className={`vault-token tone-${TONE[w.kind]}${afterOpen ? ' vault-token-open' : ''}${beforePunct ? ' vault-token-punct' : ''}`}
          title={`${categoryOf(w)} · Click to copy token. Keeps the original value private.`}
          data-copied={copied === token ? 'true' : undefined}
          onPointerUp={(e) => {
            if (e.button === 0) copyToken(token);
          }}
        >
          {token}
        </span>,
      );
      last = m.index + token.length;
    }
    parts.push(text.slice(last));
  } else {
    parts.push(text || ' ');
  }
  return (
    <pre className="sanitized" data-testid={testId} aria-live={live ? 'polite' : undefined}>
      {parts}
    </pre>
  );
}

/** SVG stacked share bar: one segment per withheld class, sized by count. */
export function WithheldBar({ withheld, width = 160, showLabel = false }: { withheld: WithheldClass[]; width?: number; showLabel?: boolean }) {
  const total = withheld.reduce((n, w) => n + w.count, 0);
  const desc = total ? withheld.map((w) => `${w.count} ${categoryOf(w)}`).join(', ') : 'no sensitive values detected';
  const clip = useId();
  let x = 0;
  const svg = (
    <svg className="share-bar" width={width} height="6" viewBox={`0 0 ${width} 6`} role="img" aria-label={`Category mix · ${desc}`}>
      <clipPath id={clip}>
        <rect x="0" y="0" width={width} height="6" rx="3" />
      </clipPath>
      <rect x="0" y="0" width={width} height="6" rx="3" className="share-track" />
      <g clipPath={`url(#${CSS.escape(clip)})`}>
      {total > 0 &&
        withheld.map((w, i) => {
          const wpx = (w.count / total) * width;
          const seg = <rect key={i} x={x + (i ? 1 : 0)} y="0" width={Math.max(2, wpx - (i ? 1 : 0))} height="6" className={`share-seg tone-${TONE[w.kind]}`} />;
          x += wpx;
          return seg;
        })}
      </g>
    </svg>
  );
  if (!showLabel) return svg;
  return (
    <span className="share-bar-wrap" title={`Category mix: ${desc}`}>
      <span className="share-bar-label">Category mix</span>
      {svg}
    </span>
  );
}
