import { ArrowRight, Lock, ShieldCheck, ShieldX } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Card, Pill, SectionHeader } from '../components/ui';
import { api } from '../lib/api';
import { ms } from '../lib/format';
import type { PiiResult, Profile } from '../lib/types';

const LOADERS: { key: string; label: string; text: (p: Profile) => string }[] = [
  { key: 'full', label: 'Full preset', text: (p) => p.sample_pii_input },
  { key: 'ssn', label: 'SSN', text: () => 'I-9 packet for EMP-1042 lists SSN 900-12-3456; backup form shows ssn 900 12 3456.' },
  { key: 'salary', label: 'Salary', text: () => 'Final offer: base pay $185,000/yr, bonus $25,000, equity $45,000 (alt quote $185k).' },
  { key: 'medical', label: 'Medical ADA', text: () => 'Employee requested an ADA ergonomic accommodation after surgery; FMLA leave approved for physical therapy.' },
  { key: 'address', label: 'Street address', text: () => 'Courier the badge to 742 Evergreen Terrace, or the office at 1200 Market St, Suite 400.' },
  { key: 'email', label: '.invalid email', text: () => 'Loop in dana.whitfield@people.invalid and the manager at m.okafor@eng.invalid; call 555-014-8821.' },
];

const CATEGORY_LABEL: Record<string, string> = {
  email: 'Email', ssn: 'SSN', phone: 'Phone', compensation: 'Compensation', employee_id: 'Employee ID', address: 'Address', medical: 'Medical/ADA',
};

export function PiiView({ profile }: { profile: Profile }) {
  const [text, setText] = useState(profile.sample_pii_input);
  const [result, setResult] = useState<PiiResult | null>(null);
  const [pending, setPending] = useState(false);
  const seq = useRef(0);

  useEffect(() => setText(profile.sample_pii_input), [profile]);

  useEffect(() => {
    const my = ++seq.current;
    setPending(true);
    const t = window.setTimeout(() => {
      api.redact(text, profile.default_role, profile.id).then((r) => {
        if (my === seq.current) {
          setResult(r);
          setPending(false);
        }
      }).catch(() => setPending(false));
    }, 180);
    return () => window.clearTimeout(t);
  }, [text, profile]);

  const leaks = result ? (result.leak_check_passed ? 0 : 1) : 0;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Card testId="pii-raw" labelledBy="pii-raw-h">
          <SectionHeader description="Never leaves the firewall." title="Raw internal input" id="pii-raw-h">
            <Pill tone="block">Contains PII</Pill>
          </SectionHeader>
          <div className="flex flex-wrap gap-2 mb-3" role="group" aria-label="Load synthetic PII samples">
            {LOADERS.map((l) => (
              <button key={l.key} type="button" className="btn btn-quiet !px-2.5 text-[13px]" onClick={() => setText(l.text(profile))} data-testid={`pii-load-${l.key}`}>
                {l.label}
              </button>
            ))}
          </div>
          <label htmlFor="pii-input" className="label">Raw text (edit freely; redaction runs live)</label>
          <textarea id="pii-input" className="field min-h-[220px] mono text-[13px]" value={text} onChange={(e) => setText(e.target.value)} data-testid="pii-input" spellCheck={false} />
        </Card>

        <Card testId="pii-safe" labelledBy="pii-safe-h">
          <SectionHeader description="The only text a model may see." title="Tokenized safe prompt" id="pii-safe-h">
            {result && (
              <span className={`pill ${leaks === 0 ? 'pill-pass' : 'pill-block'}`} data-testid="pii-leak-badge">
                {leaks === 0 ? <ShieldCheck size={13} aria-hidden /> : <ShieldX size={13} aria-hidden />}
                {leaks === 0 ? '0 leaks remaining' : 'Leak detected'}
              </span>
            )}
          </SectionHeader>
          <div className="well p-3 min-h-[220px] text-[14px] leading-[1.9] break-words" data-testid="pii-redacted" aria-live="polite" aria-busy={pending}>
            {result?.diff_segments.map((s, i) =>
              s.type === 'unchanged' ? (
                <span key={i}>{s.text}</span>
              ) : (
                <span key={i} className={`token-chip tok-${s.category}`} title={`${CATEGORY_LABEL[s.category] ?? s.category} tokenized`} data-testid="pii-token-chip">
                  <Lock size={10} strokeWidth={2.5} className="tok-lock" aria-hidden />
                  {s.token}
                </span>
              ),
            )}
          </div>
          <dl className="mt-3 grid grid-cols-3 border-y border-line divide-x divide-line text-[13px]">
            <div className="py-2.5 pr-3">
              <dt className="meta-label">Redactions</dt>
              <dd className="text-[18px] font-semibold num mt-0.5" data-testid="pii-count">{result?.redaction_count ?? 0}</dd>
            </div>
            <div className="py-2.5 px-3">
              <dt className="meta-label">Categories</dt>
              <dd className="text-[18px] font-semibold num mt-0.5">{result?.categories_detected.length ?? 0}</dd>
            </div>
            <div className="py-2.5 pl-3 min-w-0">
              <dt className="meta-label">Latency</dt>
              <dd className="text-[18px] font-semibold num mt-0.5 truncate">{result ? ms(result.duration_ms) : '0.00 ms'}</dd>
            </div>
          </dl>
          <div className="mt-3 well p-2.5">
            <div className="meta-label mb-1 flex items-center gap-1.5"><Lock size={12} aria-hidden /> SHA-256 of redacted input</div>
            <div className="hash text-ink" data-testid="pii-hash">{result?.redacted_sha256 ?? 'computing'}</div>
          </div>
        </Card>
      </div>

      <Card testId="pii-vault" labelledBy="vault-h">
        <SectionHeader description="Vault only mapping. Never sent to a model." title="Token vault" id="vault-h">
          {result?.categories_detected.map((c) => (
            <span key={c} className={`token-chip tok-${c} text-[12px]`}>{CATEGORY_LABEL[c] ?? c}</span>
          ))}
        </SectionHeader>
        {!result || result.tokens.length === 0 ? (
          <p className="text-[14px] text-ink-2">No PII detected in the current input.</p>
        ) : (
          <ul className="divide-y divide-line border-y border-line" data-testid="pii-vault-rows">
            {result.tokens.map((t, i) => (
              <li key={`${t.token}-${i}`} className="grid grid-cols-1 sm:grid-cols-[minmax(0,1.1fr)_minmax(0,0.8fr)_minmax(0,1.4fr)_auto] gap-x-4 gap-y-1 py-2.5 items-center text-[13.5px]">
                <span><span className={`token-chip tok-${t.category}`}><Lock size={10} strokeWidth={2.5} className="tok-lock" aria-hidden />{t.token}</span></span>
                <span className="text-ink-2">{CATEGORY_LABEL[t.category] ?? t.category}</span>
                <span className="flex items-center gap-2 min-w-0">
                  <ArrowRight size={14} className="text-ink-3 shrink-0" aria-hidden />
                  <span className="mono text-[12.5px] break-all text-ink-2">{t.original}</span>
                </span>
                <span className="num mono text-[12px] text-ink-3">[{t.start}, {t.end})</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
