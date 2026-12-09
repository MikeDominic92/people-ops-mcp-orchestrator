// Read-only live viewer for detected PII. Uses the CSS Custom Highlight API when the browser has it
// (ranges over a single text node, no DOM mutation), and mirrors the text into <mark> spans when it
// does not. The editable <textarea> is never touched, so the caret never jumps while typing.
import { useId, useLayoutEffect, useRef } from 'react';
import { HIGHLIGHT_GROUP, egressLabel } from '../engine/pii-core';
import type { ScanSpan } from '../engine/types';

const GROUPS = ['pii-ssn', 'pii-pan', 'pii-iban', 'pii-comp', 'pii-medical', 'pii-contact'];
const registry = new Map<string, Map<string, Range[]>>();

export const highlightSupported = () => typeof CSS !== 'undefined' && 'highlights' in CSS && typeof Highlight !== 'undefined';

function publish() {
  if (!highlightSupported()) return;
  for (const g of GROUPS) {
    const ranges = [...registry.values()].flatMap((m) => m.get(g) ?? []);
    if (ranges.length) CSS.highlights.set(g, new Highlight(...ranges));
    else CSS.highlights.delete(g);
  }
}

export function HighlightViewer({ text, spans, label, testId }: { text: string; spans: ScanSpan[]; label: string; testId: string }) {
  const id = useId();
  const ref = useRef<HTMLDivElement>(null);
  const native = highlightSupported();

  useLayoutEffect(() => {
    if (!native) return;
    const node = ref.current?.firstChild;
    const groups = new Map<string, Range[]>();
    if (node && node.nodeType === Node.TEXT_NODE) {
      const len = (node as Text).length;
      for (const s of spans) {
        if (s.end > len) continue;
        const r = new Range();
        r.setStart(node, s.start);
        r.setEnd(node, s.end);
        const g = HIGHLIGHT_GROUP[s.kind];
        groups.set(g, [...(groups.get(g) ?? []), r]);
      }
    }
    registry.set(id, groups);
    publish();
    return () => {
      registry.delete(id);
      publish();
    };
  }, [native, text, spans, id]);

  const common = {
    className: 'viewer',
    role: 'region' as const,
    'aria-label': label,
    'data-testid': testId,
    'data-highlight-mode': native ? 'css-custom-highlight' : 'mark',
    'data-span-count': spans.length,
  };

  if (native) {
    return (
      <div ref={ref} {...common}>
        {text}
      </div>
    );
  }
  const parts: React.ReactNode[] = [];
  let last = 0;
  spans.forEach((s, i) => {
    if (s.start < last || s.end > text.length) return;
    parts.push(text.slice(last, s.start));
    parts.push(
      <mark key={i} className={`mark ${HIGHLIGHT_GROUP[s.kind]}`} title={egressLabel(s.kind, s.rule)}>
        {text.slice(s.start, s.end)}
      </mark>,
    );
    last = s.end;
  });
  parts.push(text.slice(last));
  return (
    <div ref={ref} {...common}>
      {parts}
    </div>
  );
}
