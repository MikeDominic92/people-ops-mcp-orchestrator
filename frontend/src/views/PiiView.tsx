import { useEffect, useMemo, useState } from 'react';
import { EgressList } from '../components/EgressList';
import { HighlightViewer } from '../components/HighlightViewer';
import { NoteIcon, ShieldIcon, TokenIcon } from '../components/Icons';
import { SanitizedText, WithheldBar } from '../components/Redaction';
import { scanKey, useLiveScan } from '../hooks';
import { DETECTOR_LABEL, DETECTOR_ORDER, validatePattern } from '../engine/pii-core';
import { engine, type Snapshot } from '../engine/store';
import type { CustomRule, DetectorKey, Policy, Profile } from '../engine/types';

const CHECKSUM_SAMPLE =
  'SSN 123-45-6789 and the synthetic 900-12-3456 are valid. Lookalikes 000-12-3456, 666-45-6789, 123-00-6789, and 123-45-0000 are not SSNs. ' +
  'Card 4532-0151-1283-0366 passes Luhn; 4532-0151-1283-0367 does not. IBAN DE89370400440532013000 passes mod-97. ' +
  'Salary $195,000. Phone +44 20 7946 0958. Ticket PRJ-2041.';

const NO_DETECTORS: Policy = Object.fromEntries(DETECTOR_ORDER.map((k) => [k, false])) as Policy;

export function PiiView({ snap, profile, notify }: { snap: Snapshot; profile: Profile; notify: (m: string) => void }) {
  const [seedText, setSeedText] = useState(profile.sample_pii_input);
  const [text, setText] = useState(profile.sample_pii_input);
  const [editorKey, setEditorKey] = useState(0);
  const policy = snap.prefs.policy;
  const { scan, error, pending } = useLiveScan(text, policy, snap.rules);

  useEffect(() => {
    setSeedText(profile.sample_pii_input);
    setText(profile.sample_pii_input);
    setEditorKey((k) => k + 1);
  }, [profile.sample_pii_input]);

  const load = (t: string) => {
    setSeedText(t);
    setText(t);
    setEditorKey((k) => k + 1);
  };

  const total = scan?.result.withheld.reduce((n, w) => n + w.count, 0) ?? 0;

  return (
    <section aria-labelledby="pii-title" className="view view-pii" data-testid="view-pii">
      <header className="view-head">
        <div>
          <p className="eyebrow">Web Worker · 150 ms debounce · HMAC-SHA256 vault tokens</p>
          <h1 id="pii-title">PII Firewall Lab</h1>
          <p className="lead">
            Type or paste an HR note. A Web Worker scans it 150 ms after you pause, swaps each sensitive value for a keyed HMAC token, and scans the
            output again to prove nothing slipped through.
          </p>
        </div>
      </header>

      <div className="lab-grid">
        <section className="card lab-card" aria-labelledby="lab-input-title">
          <div className="card-head card-head-row">
            <h2 id="lab-input-title" className="card-title">
              <NoteIcon aria-hidden="true" /> Raw HR note
            </h2>
            <div className="seg" role="group" aria-label="Sample notes">
              <button type="button" className="seg-btn" onClick={() => load(profile.sample_pii_input)}>Preset note</button>
              <button type="button" className="seg-btn" onClick={() => load(CHECKSUM_SAMPLE)} data-testid="load-checksum">Checksum samples</button>
              <button type="button" className="seg-btn" onClick={() => load('')}>Clear</button>
            </div>
          </div>
          <label htmlFor="pii-input" className="field-label">HR note to scan</label>
          <textarea
            key={editorKey}
            id="pii-input"
            className="textarea"
            rows={7}
            defaultValue={seedText}
            onInput={(e) => setText(e.currentTarget.value)}
            spellCheck={false}
            autoComplete="off"
            data-testid="pii-input"
          />
          <p
            className={`verdict ${scan ? (scan.result.leaks ? 'verdict-blocked' : 'verdict-verified') : 'verdict-quiet'}`}
            aria-live="polite"
            data-testid="pii-verdict"
            data-pending={pending ? 'true' : 'false'}
            data-scan-key={scan ? scanKey(scan.text) : ''}
          >
            {scan
              ? `${total} ${total === 1 ? 'value' : 'values'} withheld · ${scan.result.leaks} leaks after re-scan · worker ${scan.result.duration_ms.toFixed(2)} ms`
              : 'Scanning in the worker'}
          </p>
          <div role="alert" className="alert-slot" data-testid="pii-alert">
            {error}
            {scan?.result.rule_errors.map((r) => (
              <span key={r.id}>Custom rule {r.name} skipped: {r.message} </span>
            ))}
          </div>
        </section>

        <section className="card lab-card" aria-labelledby="lab-output-title">
          <div className="card-head card-head-row">
            <h2 id="lab-output-title" className="card-title">
              <TokenIcon aria-hidden="true" /> What the AI receives
            </h2>
            {scan && <WithheldBar withheld={scan.result.withheld} width={120} />}
          </div>
          {scan ? (
            <>
              <h3 className="section-label">Detected spans</h3>
              <HighlightViewer text={scan.text} spans={scan.result.spans} label="Detected spans in the scanned note" testId="pii-viewer" />
              <h3 className="section-label">Sanitized prompt</h3>
              <SanitizedText text={scan.result.sanitized} withheld={scan.result.withheld} testId="pii-sanitized" live />
              <p className="pill pill-hash mono hash-wrap">sha256 {scan.result.sanitized_sha256}</p>
            </>
          ) : (
            <p className="muted">Waiting for the first worker scan.</p>
          )}
        </section>
      </div>

      {scan && (
        <>
          <section className="card" aria-labelledby="lab-withheld-title">
            <h2 id="lab-withheld-title" className="card-title">
              <ShieldIcon aria-hidden="true" /> Withheld from the AI <span className="section-count num">{total}</span>
            </h2>
            <EgressList withheld={scan.result.withheld} testId="pii-egress" />
          </section>

          <section className="card" aria-labelledby="lab-gates-title">
            <h2 id="lab-gates-title" className="card-title">Gates</h2>
            <dl className="gates" data-testid="pii-gates">
              <div className={scan.result.injection.length ? 'gate gate-blocked' : 'gate gate-clear'}>
                <dt>Prompt-injection gate</dt>
                <dd data-testid="gate-injection">{scan.result.injection.length ? `blocked_policy (${scan.result.injection.join(', ')})` : 'Clear'}</dd>
              </div>
              <div className={scan.result.route ? 'gate gate-rule' : 'gate gate-governed'}>
                <dt>Routing</dt>
                <dd data-testid="gate-route">
                  {scan.result.route ? `no_ai_deterministic_rule ${scan.result.route.rule}: ${scan.result.route.reason}` : 'Governed: AI may draft, a person decides'}
                </dd>
              </div>
            </dl>
          </section>
        </>
      )}

      <div className="lab-grid">
        <PolicyToggles policy={policy} />
        <CustomRules rules={snap.rules} text={text} notify={notify} />
      </div>
    </section>
  );
}

function PolicyToggles({ policy }: { policy: Policy }) {
  return (
    <fieldset className="card fieldset" data-testid="policy-toggles">
      <legend className="card-title">Detectors in this lab</legend>
      <p className="muted small">These switches change the lab only. Workflow runs always use every detector.</p>
      <div className="check-grid">
        {DETECTOR_ORDER.map((k: DetectorKey) => (
          <label key={k} className="check switch">
            <input
              type="checkbox"
              role="switch"
              checked={policy[k]}
              onChange={(e) => engine.setPrefs({ policy: { ...policy, [k]: e.target.checked } })}
              data-testid={`policy-${k}`}
            />
            <span>{DETECTOR_LABEL[k]}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function CustomRules({ rules, text, notify }: { rules: CustomRule[]; text: string; notify: (m: string) => void }) {
  const [name, setName] = useState('');
  const [pattern, setPattern] = useState('');
  const [touched, setTouched] = useState(false);
  const problem = touched ? validatePattern(pattern) : null;
  const candidate = useMemo<CustomRule[]>(() => (touched && !problem ? [{ id: 'candidate', name: name || 'CANDIDATE', pattern, enabled: true }] : []), [touched, problem, name, pattern]);
  const tester = useLiveScan(candidate.length ? text : '', NO_DETECTORS, candidate);

  const add = async () => {
    try {
      const r = await engine.addRule(name, pattern);
      notify(`Custom rule ${r.name} added and logged to the receipt chain.`);
      setName('');
      setPattern('');
      setTouched(false);
    } catch (e) {
      notify((e as Error).message);
    }
  };

  return (
    <section aria-labelledby="rules-title" className="card" data-testid="custom-rules">
      <h2 id="rules-title" className="card-title">Custom regex rules</h2>
      <p className="muted small">
        Rules run inside the worker with an empty-match guard and a {500}-match cap. A rule that hangs is stopped after 2 seconds and the worker restarts.
      </p>
      <ul className="rule-list">
        {rules.map((r) => (
          <li key={r.id} className="rule" data-testid="rule-item" data-rule={r.name}>
            <label className="check">
              <input type="checkbox" checked={r.enabled} onChange={(e) => void engine.updateRule(r.id, { enabled: e.target.checked })} />
              <span>
                {r.name} <code className="token">{r.pattern}</code>
              </span>
            </label>
            <button type="button" className="btn btn-quiet btn-small" onClick={() => void engine.updateRule(r.id, {}, true)} aria-label={`Remove rule ${r.name}`}>
              Remove
            </button>
          </li>
        ))}
      </ul>
      <div className="rule-form">
        <div>
          <label htmlFor="rule-name" className="field-label">Rule name</label>
          <input id="rule-name" className="input" value={name} onInput={(e) => setName(e.currentTarget.value)} onChange={() => undefined} spellCheck={false} autoComplete="off" placeholder="PROJECT_CODE" data-testid="rule-name" />
        </div>
        <div>
          <label htmlFor="rule-pattern" className="field-label">Pattern (JavaScript regex)</label>
          <input
            id="rule-pattern"
            className="input mono-input"
            value={pattern}
            onInput={(e) => {
              setPattern(e.currentTarget.value);
              setTouched(true);
            }}
            onChange={() => undefined}
            spellCheck={false}
            autoComplete="off"
            placeholder="PRJ-\d{4}"
            aria-invalid={problem ? true : undefined}
            aria-describedby="rule-error rule-test"
            data-testid="rule-pattern"
          />
        </div>
      </div>
      <p id="rule-error" role="alert" className="alert-slot" data-testid="rule-error">
        {problem ?? tester.error}
      </p>
      <p id="rule-test" className="muted small" aria-live="polite" data-testid="rule-test">
        {touched && !problem && tester.scan ? `Matches in the current note: ${tester.scan.result.spans.length}` : ''}
      </p>
      <button type="button" className="btn btn-primary" onClick={add} disabled={!touched || !!problem} data-testid="rule-add">
        Add rule
      </button>
    </section>
  );
}
