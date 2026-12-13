import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { LockIcon, NoteIcon, ShieldIcon } from '../components/Icons';
import { RedactedText, SanitizedText, leakLabel } from '../components/Redaction';
import type { CoreScan } from '../engine/pii-core';
import { followRoute } from '../router';

const HANDOFF_KEY = 'guardflow:v1:handoff';

export const SAMPLES = [
  {
    label: 'New hire',
    text: 'New hire needs ADA leave.\nSSN 123-45-6789, $185,000/yr.\nCard 4532 0151 1283 0366.',
  },
  {
    label: 'Salary',
    text: 'Prepare a pay review for EMP-1042.\nBase salary $185,000/yr plus a $12,000 bonus.\nSend the draft to hr@people.invalid for approval.',
  },
  {
    label: 'Leave',
    text: 'Draft a reply to lee@people.invalid about ADA leave.\nKeep the diagnosis and physical therapy schedule private.\nCall 555-014-8821 to confirm the return date.',
  },
  {
    label: 'Lookalikes',
    text: 'Check the card number before filing this expense.\nValid card 4532 0151 1283 0366.\nOne digit off 4532 0151 1283 0367. Invalid SSN 000-12-3456.',
  },
];

interface Props {
  text: string;
  onEdit: (value: string) => void;
  scan: CoreScan | null | undefined;
}

export function PrivacyMirror({ text, onEdit, scan }: Props) {
  const highlights = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const [copied, setCopied] = useState(false);
  const count = scan?.spans.length;

  useEffect(() => {
    setCopied(false);
  }, [text]);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1800);
    return () => window.clearTimeout(timer);
  }, [copied]);

  function handleClear() {
    onEdit('');
    input.current?.focus();
  }

  async function handleCopySanitized() {
    const value = scan?.sanitized ?? '';
    if (!value) return;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(value);
      } else {
        const helper = document.createElement('textarea');
        helper.value = value;
        helper.setAttribute('readonly', '');
        helper.style.position = 'fixed';
        helper.style.opacity = '0';
        document.body.appendChild(helper);
        helper.select();
        document.execCommand('copy');
        helper.remove();
      }
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  function handleOpenConsole(event: MouseEvent<HTMLAnchorElement>) {
    try {
      sessionStorage.setItem(HANDOFF_KEY, JSON.stringify({ text, target: 'workflows' }));
    } catch {
      // Proceed cleanly even when sessionStorage is restricted.
    }
    followRoute(event);
  }

  return (
    <section id="mirror" className="privacy-desk" aria-labelledby="mirror-title" data-testid="privacy-mirror">
      <div className="mirror-toolbar">
        <h2 id="mirror-title"><span className="live-dot" />Live privacy mirror</h2>
        <div className="sample-choices" role="group" aria-label="Try a sample HR note">
          <span className="sample-label">Try a sample</span>
          <div className="sample-tabs">
            {SAMPLES.map((sample) => (
              <button key={sample.label} type="button" aria-pressed={text === sample.text} onClick={() => onEdit(sample.text)}>
                {sample.label}
              </button>
            ))}
          </div>
        </div>
      </div>
      <div className="mirror-panels">
        <div className="mirror-source">
          <label className="mirror-label" htmlFor="mirror-input">
            <NoteIcon width={20} height={20} />Your HR note
            <span className="edit-hint">
              <svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                <path d="m3 13 10-10c2-2 6 2 4 4L7 17l-5 1zM11 5l4 4" />
              </svg>
              Edit text
            </span>
          </label>
          <div className="mirror-input-wrap">
            <div className="mirror-highlights" aria-hidden="true" ref={highlights}>
              <RedactedText text={text} spans={scan?.spans ?? []} testId="mirror-raw" label="Detected fields" />
            </div>
            <textarea ref={input} id="mirror-input" data-testid="mirror-input" value={text} maxLength={2000}
              placeholder="Type a synthetic HR note here" autoComplete="off" autoCorrect="off" spellCheck={false}
              onChange={(event) => onEdit(event.currentTarget.value)}
              onScroll={(event) => {
                if (highlights.current) highlights.current.scrollTop = event.currentTarget.scrollTop;
              }} />
          </div>
        </div>
        <svg className="mirror-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M4 12h16m-6-6 6 6-6 6" />
        </svg>
        <div className="mirror-result" aria-busy={scan === undefined}>
          <h3 className="mirror-label"><ShieldIcon width={21} height={21} />What AI sees</h3>
          {scan ? (
            <SanitizedText text={scan.sanitized} withheld={scan.withheld} testId="mirror-output" live />
          ) : scan === null ? (
            <p role="alert">Unable to scan this note. Open GuardFlow over HTTPS or on localhost to use WebCrypto.</p>
          ) : null}
        </div>
      </div>
      <div className="mirror-status">
        <div className="mirror-meta">
          <span className="mirror-local"><LockIcon />Runs on this device<span className="synthetic-hint"> · Synthetic examples</span></span>
          <span className="mirror-verdict" role="status" data-testid="mirror-verdict" data-pending={scan === undefined}>
            {scan && <>
              <span className="masked-count">{count} {count === 1 ? 'field' : 'fields'} masked</span>
              <strong className={scan.leaks ? 'leak-warning' : ''}>
                <ShieldIcon />{leakLabel(scan.leaks)}
              </strong>
            </>}
          </span>
        </div>
        <div className="mirror-actions" role="group" aria-label="Privacy mirror actions">
          <button type="button" className="mirror-action" data-testid="mirror-clear" disabled={!text} onClick={handleClear}>
            Clear
          </button>
          <button
            type="button"
            className={`mirror-action${copied ? ' is-copied' : ''}`}
            data-testid="mirror-copy"
            disabled={!scan?.sanitized}
            onClick={() => void handleCopySanitized()}
          >
            {copied ? 'Copied' : 'Copy sanitized'}
          </button>
          <a href="/console" className="mirror-action mirror-action-primary" data-testid="mirror-open-console" onClick={handleOpenConsole}>
            Open in Console
          </a>
          <span className="sr-only" role="status" aria-live="polite">
            {copied ? 'Sanitized note copied to clipboard.' : ''}
          </span>
        </div>
      </div>
    </section>
  );
}
