import { Ban, CheckCircle2, Lock, PlayCircle } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Card, JsonBlock, Pill, SectionHeader } from '../components/ui';
import { api } from '../lib/api';
import { ms, shortHash, timeOf } from '../lib/format';
import type { Invocation, McpToolsResponse, Profile } from '../lib/types';
import { ROLE_LABEL, ROLES } from '../lib/types';

function toolStatus(t: { mode: string; allowed: boolean }) {
  if (t.mode === 'write_blocked') return { tone: 'block' as const, label: 'Write Blocked' };
  return t.allowed ? { tone: 'pass' as const, label: 'Allowed' } : { tone: 'block' as const, label: 'Denied' };
}

const SAMPLE_ARGS: Record<string, unknown> = {
  hris_read_onboarding_status: { employee_ref: 'EMP-1042' },
  ats_read_interview_stage: { candidate_ref: 'CAND-007' },
  kb_search_people_policy: { query: 'Day-1 onboarding checklist' },
  workflow_propose_checklist: { workflow: 'new_hire_onboarding' },
  hris_write_compensation_direct: { employee_ref: 'EMP-1042', new_base: '$190,000' },
};

export function McpView({ profile, version, onChanged }: { profile: Profile; version: number; onChanged: () => void }) {
  const [role, setRole] = useState<string>(profile.default_role);
  const [data, setData] = useState<McpToolsResponse | null>(null);
  const [last, setLast] = useState<Invocation | null>(null);
  const [busy, setBusy] = useState('');

  useEffect(() => {
    api.tools(role).then(setData).catch(() => undefined);
  }, [role, version]);

  async function invoke(tool: string) {
    setBusy(tool);
    try {
      const inv = await api.invoke(role, tool, SAMPLE_ARGS[tool] ?? {}, profile.id);
      setLast(inv);
      onChanged();
    } finally {
      setBusy('');
    }
  }

  return (
    <div className="space-y-5">
      <Card testId="mcp-matrix" labelledBy="mcp-h">
        <SectionHeader description="Read first MCP registry. RBAC is enforced before any call." title="Tool capability matrix" id="mcp-h" />
        <div className="flex flex-wrap items-center gap-2 mb-4" role="radiogroup" aria-label="Active role">
          <span className="label !mb-0 mr-1">Live role:</span>
          {ROLES.map((r) => (
            <button key={r} type="button" role="radio" aria-checked={role === r} className={`btn text-[13px] ${role === r ? 'btn-primary' : ''}`} onClick={() => setRole(r)} data-testid={`role-${r}`}>
              <span className="mono">{r}</span>
            </button>
          ))}
        </div>
        <ul className="divide-y divide-line border-y border-line" data-testid="mcp-tools">
          {(data?.tools ?? []).map((t) => {
            const st = toolStatus(t);
            return (
              <li key={t.name} className="py-3 grid grid-cols-1 md:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_auto_auto] gap-x-4 gap-y-2 items-center" data-testid={`tool-row-${t.name}`} data-status={st.label.toUpperCase()}>
                <div className="min-w-0">
                  <div className="mono text-[13.5px] font-semibold break-all">{t.name}</div>
                  <div className="text-[13px] text-ink-2 mt-0.5">{t.description}</div>
                </div>
                <div className="min-w-0 text-[12.5px]">
                  <div className="flex flex-wrap gap-1.5 items-center">
                    <Pill tone="neutral"><Lock size={11} aria-hidden /> <span className="mono normal-case tracking-normal">{t.scope}</span></Pill>
                  </div>
                  <div className="mt-1 text-ink-2">mode: <span className="mono">{t.mode}</span> · roles: {t.allowed_roles.length ? t.allowed_roles.map((r) => ROLE_LABEL[r] ?? r).join(', ') : 'none (human-only)'}</div>
                </div>
                <span className={`pill pill-${st.tone} justify-self-start`} data-testid={`tool-status-${t.name}`}>
                  {st.tone === 'pass' ? <CheckCircle2 size={12} aria-hidden /> : <Ban size={12} aria-hidden />} {st.label}
                </span>
                <button type="button" className="btn text-[13px] justify-self-start" onClick={() => invoke(t.name)} disabled={busy === t.name} data-testid={`invoke-${t.name}`}>
                  <PlayCircle size={16} aria-hidden /> Simulate Invoke
                </button>
              </li>
            );
          })}
        </ul>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Card className="lg:col-span-7" testId="mcp-result" labelledBy="inv-h">
          <SectionHeader description="Live invocation result" title={last ? last.tool_name : 'Invoke a tool to see the verdict'} id="inv-h">
            {last && (
              <span className={`pill ${last.decision === 'ALLOW' ? 'pill-pass' : 'pill-block'}`} data-testid="inv-decision">
                {last.decision === 'ALLOW' ? 'ALLOWED' : 'DENIED'} · {last.http_equivalent}
              </span>
            )}
          </SectionHeader>
          {!last ? (
            <p className="text-[14px] text-ink-2">Try <span className="mono">hiring_manager</span> → <span className="mono">hris_read_onboarding_status</span> for a deterministic 403, or any role → <span className="mono">hris_write_compensation_direct</span>.</p>
          ) : (
            <div className="space-y-3 text-[14px]">
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="well p-2.5"><dt className="meta-label">Role</dt><dd className="mono mt-0.5">{last.role}</dd></div>
                <div className="well p-2.5"><dt className="meta-label">Policy rule</dt><dd className="mono mt-0.5" data-testid="inv-rule">{last.policy_rule}</dd></div>
              </dl>
              <p className="text-ink-2" data-testid="inv-reason">{last.reason}</p>
              <div className="well p-2.5">
                <div className="meta-label mb-1">SHA-256 receipt</div>
                <div className="hash" data-testid="inv-receipt-hash">{last.receipt_hash}</div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div><div className="label">Redacted arguments</div><JsonBlock value={last.redacted_arguments} /></div>
                <div><div className="label">Result</div><JsonBlock value={last.result} /></div>
              </div>
              <div className="text-[12.5px] text-ink-2 num">{last.invocation_id} · {ms(last.duration_ms)} · {timeOf(last.timestamp)}</div>
            </div>
          )}
        </Card>

        <Card className="lg:col-span-5" testId="mcp-audit" labelledBy="audit-h">
          <SectionHeader description="Every allow and deny is logged." title="Audit trail" id="audit-h" />
          <ul className="border-y border-line rule-y">
            {(data?.recent_invocations ?? []).length === 0 && <li className="text-[13.5px] text-ink-2 py-3">No invocations yet this session.</li>}
            {(data?.recent_invocations ?? []).slice(0, 8).map((i) => (
              <li key={i.invocation_id} className="py-2.5 text-[13px]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="mono font-medium break-all">{i.tool_name}</span>
                  <span className={`pill ${i.decision === 'ALLOW' ? 'pill-pass' : 'pill-block'}`}>{i.decision}</span>
                </div>
                <div className="mt-1 text-ink-2 flex flex-wrap gap-x-3">
                  <span className="mono">{i.role}</span>
                  <span className="mono">{i.policy_rule}</span>
                  <span className="mono num">{shortHash(i.receipt_hash, 10)}</span>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}
