import { ChevronDown, ChevronUp, PlayCircle } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import type { Profile } from '../lib/types';
import type { TabKey } from './GuidedTour';

type Demo = 'mask' | 'block';

interface Glance {
  solves: string;
  proofs: [string, string, string];
  action: string;
  demo: Demo;
}

// Plain-English, role-fit summary per workspace preset. Proof points use verified numbers only.
const GLANCE: Record<string, Glance> = {
  'deepgram-people-ai-ops': {
    solves: 'Lets the people team use an automated assistant to prepare new hire paperwork without it ever seeing social security numbers, salaries, or medical notes.',
    proofs: [
      '10+ years B2B support: 99% CSAT, 100% SLA',
      '122 live AI-assisted tickets, 47% zero-edit approval',
      '231 immutable audit receipts, 11 deterministic safety gates',
    ],
    action: 'See Private Info Masked',
    demo: 'mask',
  },
  'zscaler-security-workflow-ai': {
    solves: 'Makes sure automated helpers can only read what each person is allowed to see, blocks anything riskier, and keeps a tamper-proof record of every attempt.',
    proofs: [
      '10 active certifications: AWS Security, Okta, SailPoint, CyberArk',
      'Prior AWS Cloud Support Engineer experience',
      '11 deterministic safety gates, 231 immutable audit receipts',
    ],
    action: 'See Unsafe Pay Change Blocked',
    demo: 'block',
  },
  'gitlab-enterprise-ai-ops': {
    solves: 'Finds the requests that keep repeating, answers the simple ones with a fixed rule, and saves the assistant for work that needs judgment.',
    proofs: [
      '942-page knowledge library, 40 reusable workflow skills',
      '122 live AI-assisted tickets, 5x monthly volume growth',
      '480+ Python automation scripts, 500+ logged defect fixes',
    ],
    action: 'See Private Info Masked',
    demo: 'mask',
  },
  'motus-revops-automation': {
    solves: 'Processes sales system updates exactly once, so a repeated alert never double-pays commission or silently overwrites a customer record.',
    proofs: [
      '122 live AI-assisted tickets, only 3 reopened',
      '10+ years integration engineering, 100% SLA, 99% CSAT',
      '480+ Python automation scripts, 15,800+ agent runs',
    ],
    action: 'See Unsafe Pay Change Blocked',
    demo: 'block',
  },
  'honeycomb-ai-ops-handoffs': {
    solves: 'Hands new customers from sales to success with a step by step record, and stops any risky change before it ships.',
    proofs: [
      '1,170-run evaluation lab, 0 unhandled errors',
      'Calibrated Brier Skill Score 0.708, 15,800+ agent runs',
      '122 live AI-assisted tickets, 47% zero-edit approval',
    ],
    action: 'See Private Info Masked',
    demo: 'mask',
  },
};

const STORAGE_KEY = 'guardflow-glance-hidden';

function readHidden(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function AtAGlance({ profile, onJump, onChanged }: { profile: Profile; onJump: (t: TabKey) => void; onChanged: () => void }) {
  const g = GLANCE[profile.id] ?? GLANCE['deepgram-people-ai-ops'];
  const [hidden, setHidden] = useState(readHidden);
  const [busy, setBusy] = useState(false);
  const [takeaway, setTakeaway] = useState('');

  useEffect(() => setTakeaway(''), [profile.id]);

  function toggle() {
    setHidden((h) => {
      const next = !h;
      try {
        localStorage.setItem(STORAGE_KEY, next ? '1' : '0');
      } catch {
        /* storage unavailable */
      }
      return next;
    });
  }

  async function run() {
    setBusy(true);
    try {
      if (g.demo === 'mask') {
        const r = await api.redact(profile.sample_pii_input, profile.default_role, profile.id);
        const n = r.redaction_count;
        setTakeaway(`${n} private details (ID number, pay, health, contact) were swapped for safe placeholders before any assistant saw them, so employee data cannot leak.`);
        onJump('pii');
      } else {
        const inv = await api.invoke('people_ops', 'hris_write_compensation_direct', { employee_ref: 'EMP-1042', new_base: '$190,000' }, profile.id);
        const blocked = inv.decision !== 'ALLOW';
        setTakeaway(
          blocked
            ? 'An automated tool tried to change an employee’s pay directly. It was stopped and logged with a tamper-proof receipt, so only a person can approve pay changes.'
            : 'The pay change request was allowed. Check the Tool Permissions tab for details.',
        );
        onChanged();
        onJump('mcp');
      }
    } catch (e) {
      setTakeaway(`Demo could not run: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="glance mb-5" aria-labelledby="glance-h" data-testid="at-a-glance" data-hidden={hidden ? 'true' : 'false'}>
      <div className="glance-head">
        <h2 id="glance-h" className="meta-label !mb-0">At a glance</h2>
        <button type="button" className="btn btn-quiet glance-toggle" onClick={toggle} aria-expanded={!hidden} aria-controls="glance-body" data-testid="glance-toggle">
          {hidden ? <ChevronDown size={14} aria-hidden /> : <ChevronUp size={14} aria-hidden />}
          {hidden ? 'Show summary' : 'Hide summary'}
        </button>
      </div>
      {!hidden && (
        <div id="glance-body" className="glance-body">
          <div className="glance-cell">
            <div className="glance-label">What this solves</div>
            <p className="glance-solves" data-testid="glance-solves">{g.solves}</p>
          </div>
          <div className="glance-cell">
            <div className="glance-label">Why Michael Hoang fits this role</div>
            <ul className="glance-proofs" data-testid="glance-proofs">
              {g.proofs.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </div>
          <div className="glance-cell">
            <div className="glance-label">Watch it work</div>
            <button type="button" className="btn btn-primary w-full sm:w-auto" onClick={run} disabled={busy} data-testid="glance-action">
              <PlayCircle size={16} aria-hidden /> {g.action}
            </button>
            {takeaway && (
              <p className="glance-takeaway" role="status" data-testid="glance-takeaway">
                <span className="font-semibold text-ink">Takeaway:</span> {takeaway}
              </p>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
