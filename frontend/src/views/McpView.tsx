import { useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { BASELINE, cellKey, conflictedCells, effective, nextOverride, ROLES, SOD_RULES, sodViolations, TOOLS, type Overrides } from '../engine/rbac';
import { engine, type Snapshot } from '../engine/store';
import { ChevronIcon } from '../components/Icons';
import type { CellOverride, Invocation, Role, ToolName } from '../engine/types';

const MODE_LABEL: Record<string, string> = { read_only: 'read only', propose_only: 'propose only', sensitive_read: 'sensitive read', write: 'write' };

function stateLabel(o: CellOverride | undefined, inherited: boolean) {
  if (o === 'grant') return 'Granted';
  if (o === 'revoke') return 'Revoked';
  return inherited ? 'Inherited: allowed' : 'Inherited: denied';
}

export function McpView({ snap, notify }: { snap: Snapshot; notify: (m: string) => void }) {
  const violations = useMemo(() => sodViolations(snap.overrides), [snap.overrides]);
  const conflicts = useMemo(() => conflictedCells(violations), [violations]);
  return (
    <section aria-labelledby="mcp-title" className="view view-mcp" data-testid="view-mcp">
      <header className="view-head">
        <div>
          <p className="eyebrow">Read-first MCP tools · SoD-01 to SoD-03 · write boundary</p>
          <h1 id="mcp-title">MCP RBAC Matrix</h1>
          <p className="lead">
            Decide which role may call which MCP tool. Untouched cells inherit the baseline and show as mixed. Arrow keys move between cells; Space or
            Enter cycles inherited, granted, revoked. Every change is written to the receipt chain.
          </p>
        </div>
      </header>
      <section className="card" aria-labelledby="matrix-title">
        <div className="card-head card-head-row">
          <h2 id="matrix-title" className="card-title">Role × tool permissions</h2>
          <ul className="perm-legend" aria-label="Legend">
            <li><span className="perm-key perm-read" aria-hidden="true" />Read or propose</li>
            <li><span className="perm-key perm-gate" aria-hidden="true" />Human gate (write)</li>
            <li><span className="perm-key perm-deny" aria-hidden="true" />Denied</li>
          </ul>
        </div>
        <RbacGrid overrides={snap.overrides} conflicts={conflicts} />
      </section>
      <div role="alert" className={violations.length ? 'sod-alert sod-alert-on' : 'sod-alert'} data-testid="sod-alert">
        {violations.length > 0 && (
          <>
            <p className="sod-alert-title">Separation-of-duties conflict</p>
            <ul>
              {violations.map((v) => (
                <li key={`${v.rule}:${v.role}:${v.tools.join()}`}>{v.message}</li>
              ))}
            </ul>
          </>
        )}
      </div>
      <details className="details details-card">
        <summary>Separation-of-duties rules</summary>
        <ul className="plain">
          {SOD_RULES.map((r) => (
            <li key={r.id}>
              <span className="mono">{r.id}</span> {r.text}
            </li>
          ))}
        </ul>
      </details>
      <McpRunner snap={snap} notify={notify} />
    </section>
  );
}

function Cell({ role, tool, override, inherited, invalid, active, onFocusCell, onCycle, onKey, register }: {
  role: Role; tool: ToolName; override: CellOverride | undefined; inherited: boolean; invalid: boolean; active: boolean;
  onFocusCell: () => void; onCycle: () => void; onKey: (e: KeyboardEvent<HTMLInputElement>) => void; register: (el: HTMLInputElement | null) => void;
}) {
  const ref = useRef<HTMLInputElement | null>(null);
  useLayoutEffect(() => {
    if (ref.current) ref.current.indeterminate = override === undefined;
  }, [override]);
  const label = stateLabel(override, inherited);
  const roleLabel = ROLES.find((r) => r.id === role)!.label;
  const allowed = override === 'grant' ? true : override === 'revoke' ? false : inherited;
  const mode = TOOLS.find((t) => t.name === tool)!.mode;
  const perm = !allowed ? 'deny' : mode === 'write' ? 'gate' : 'read';
  const permText = perm === 'deny' ? 'Denied' : perm === 'gate' ? 'Human gate' : mode === 'propose_only' ? 'Propose' : 'Read';
  const origin = override === 'grant' ? 'Granted' : override === 'revoke' ? 'Revoked' : 'Inherited';
  return (
    <td role="gridcell" className={invalid ? 'cell cell-invalid' : 'cell'} aria-invalid={invalid ? true : undefined} data-cell={cellKey(role, tool)}>
      <label className={`cell-inner perm perm-${perm}`} data-perm={perm}>
        <input
          ref={(el) => {
            ref.current = el;
            register(el);
          }}
          type="checkbox"
          className="cell-box"
          checked={override === 'grant'}
          aria-checked={override === undefined ? 'mixed' : override === 'grant'}
          aria-invalid={invalid ? true : undefined}
          aria-label={`${roleLabel} on ${tool}: ${label}${invalid ? ', separation-of-duties conflict' : ''}`}
          tabIndex={active ? 0 : -1}
          onFocus={onFocusCell}
          onClick={onCycle}
          onChange={() => undefined}
          onKeyDown={onKey}
          data-testid={`cell-${role}-${tool}`}
          data-state={override ?? 'inherit'}
          data-effective={effective({ [cellKey(role, tool)]: override } as Overrides, role, tool) ? 'allow' : 'deny'}
        />
        <span className="perm-text" aria-hidden="true">
          <span className="perm-main">{invalid ? 'SoD conflict' : permText}</span>
          <span className="perm-sub">{origin}</span>
        </span>
      </label>
    </td>
  );
}

function RbacGrid({ overrides, conflicts }: { overrides: Overrides; conflicts: Set<string> }) {
  const [pos, setPos] = useState<[number, number]>([0, 0]);
  const refs = useRef<(HTMLInputElement | null)[][]>(ROLES.map(() => TOOLS.map(() => null)));
  const rows = ROLES.length;
  const cols = TOOLS.length;

  const move = (r: number, c: number) => {
    const nr = Math.max(0, Math.min(rows - 1, r));
    const nc = Math.max(0, Math.min(cols - 1, c));
    setPos([nr, nc]);
    refs.current[nr][nc]?.focus();
  };

  const cycle = (role: Role, tool: ToolName) => {
    void engine.setOverride(role, tool, nextOverride(overrides[cellKey(role, tool)]));
  };

  const onKey = (r: number, c: number) => (e: KeyboardEvent<HTMLInputElement>) => {
    const map: Record<string, () => void> = {
      ArrowUp: () => move(r - 1, c),
      ArrowDown: () => move(r + 1, c),
      ArrowLeft: () => move(r, c - 1),
      ArrowRight: () => move(r, c + 1),
      Home: () => (e.ctrlKey ? move(0, 0) : move(r, 0)),
      End: () => (e.ctrlKey ? move(rows - 1, cols - 1) : move(r, cols - 1)),
      Enter: () => cycle(ROLES[r].id, TOOLS[c].name),
    };
    const fn = map[e.key];
    if (fn) {
      e.preventDefault();
      fn();
    }
  };

  return (
    <div className="grid-wrap">
      <table role="grid" className="rbac" aria-label="Role by MCP tool permissions" aria-rowcount={rows + 1} aria-colcount={cols + 1} data-testid="rbac-grid">
        <thead>
          <tr role="row">
            <th scope="col" role="columnheader" className="rbac-corner">Role</th>
            {TOOLS.map((t) => (
              <th key={t.name} scope="col" role="columnheader">
                <span className="tool-name mono">{t.name.split('_').join('_​')}</span>
                <span className="tool-mode">{MODE_LABEL[t.mode]}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {ROLES.map((role, r) => (
            <tr key={role.id} role="row">
              <th scope="row" role="rowheader" className="rbac-role">
                {role.label}
                <span className="role-id mono">{role.id}</span>
              </th>
              {TOOLS.map((tool, c) => (
                <Cell
                  key={tool.name}
                  role={role.id}
                  tool={tool.name}
                  override={overrides[cellKey(role.id, tool.name)]}
                  inherited={BASELINE[role.id][tool.name]}
                  invalid={conflicts.has(cellKey(role.id, tool.name))}
                  active={pos[0] === r && pos[1] === c}
                  onFocusCell={() => setPos([r, c])}
                  onCycle={() => cycle(role.id, tool.name)}
                  onKey={onKey(r, c)}
                  register={(el) => {
                    refs.current[r][c] = el;
                  }}
                />
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function McpRunner({ snap, notify }: { snap: Snapshot; notify: (m: string) => void }) {
  const [role, setRole] = useState<Role>('hiring_manager');
  const [tool, setTool] = useState<ToolName>('read_hris_profile');
  const [args, setArgs] = useState('{"employee": "EMP-1042", "fields": ["start_date", "manager"]}');
  const [busy, setBusy] = useState(false);
  const [last, setLast] = useState<Invocation | null>(null);

  const run = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const inv = await engine.invokeTool(role, tool, args);
      setLast(inv);
      notify(`${inv.verdict} for ${inv.role} calling ${inv.tool}. Receipt #${inv.receipt_seq} appended.`);
    } catch (ex) {
      notify(`Tool call failed: ${(ex as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card" aria-labelledby="runner-title" data-testid="mcp-runner">
      <h2 id="runner-title" className="card-title">Test Tool Call as Role</h2>
      <p className="muted small">The runner reads the live grid above, then applies the write boundary, an 8-calls-per-minute rate limit, and the prompt-injection gate.</p>
      <form onSubmit={run} className="runner-form">
        <div className="runner-row">
          <div>
            <label htmlFor="mcp-role" className="field-label">Actor role</label>
            <div className="select-wrap">
            <select id="mcp-role" className="select" value={role} onChange={(e) => setRole(e.target.value as Role)} data-testid="mcp-role">
              {ROLES.map((r) => (
                <option key={r.id} value={r.id}>{r.label}</option>
              ))}
            </select>
            <ChevronIcon className="select-chevron" />
            </div>
          </div>
          <div>
            <label htmlFor="mcp-tool" className="field-label">MCP tool</label>
            <div className="select-wrap">
            <select id="mcp-tool" className="select" value={tool} onChange={(e) => setTool(e.target.value as ToolName)} data-testid="mcp-tool">
              {TOOLS.map((t) => (
                <option key={t.name} value={t.name}>{t.name}</option>
              ))}
            </select>
            <ChevronIcon className="select-chevron" />
            </div>
          </div>
        </div>
        <label htmlFor="mcp-args" className="field-label">Arguments (JSON or text)</label>
        <textarea id="mcp-args" className="textarea mono-input" rows={3} defaultValue={args} onInput={(e) => setArgs(e.currentTarget.value)} spellCheck={false} autoComplete="off" data-testid="mcp-args" />
        <button type="submit" className="btn btn-primary" disabled={busy} data-testid="mcp-run">
          Run MCP Tool Call
        </button>
      </form>
      {last && <InvocationResult inv={last} />}
      {snap.invocations.length > 0 && (
        <details className="details">
          <summary>Recent tool calls ({snap.invocations.length})</summary>
          <table className="table">
            <caption className="sr-only">Recent MCP tool calls</caption>
            <thead>
              <tr>
                <th scope="col">Receipt</th>
                <th scope="col">Role</th>
                <th scope="col">Tool</th>
                <th scope="col">Verdict</th>
              </tr>
            </thead>
            <tbody>
              {snap.invocations.slice(0, 10).map((i) => (
                <tr key={i.id}>
                  <td className="num mono">#{i.receipt_seq}</td>
                  <td>{i.role}</td>
                  <td className="mono">{i.tool}</td>
                  <td className="mono">{i.verdict}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      )}
    </section>
  );
}

function InvocationResult({ inv }: { inv: Invocation }) {
  const tone = inv.verdict === 'ALLOW_READ_ONLY' ? 'done' : inv.verdict === 'RATE_LIMITED' ? 'you' : 'blocked';
  return (
    <div className="result" aria-live="polite" data-testid="mcp-result">
      <p>
        <span className={`chip chip-${tone} mono`} data-testid="mcp-verdict">{inv.verdict}</span> <span data-testid="mcp-reason">{inv.reason}</span>
      </p>
      <dl className="facts span-facts" data-testid="mcp-span">
        <div><dt>trace_id</dt><dd className="mono" data-testid="span-trace">{inv.span.trace_id}</dd></div>
        <div><dt>span_id</dt><dd className="mono">{inv.span.span_id}</dd></div>
        <div><dt>duration_ms</dt><dd className="mono num">{inv.span.duration_ms.toFixed(2)}</dd></div>
        <div><dt>policy_rule</dt><dd className="mono" data-testid="span-rule">{inv.policy_rule}</dd></div>
        <div><dt>sod_conflict</dt><dd className="mono" data-testid="span-sod">{inv.sod_conflict.join(', ') || 'none'}</dd></div>
        <div><dt>receipt</dt><dd className="mono num">#{inv.receipt_seq}</dd></div>
      </dl>
      <h3>Arguments after the firewall</h3>
      <pre className="sanitized">{inv.sanitized_args || ' '}</pre>
      <h3>Tool result</h3>
      <pre className="sanitized">{JSON.stringify(inv.result, null, 2)}</pre>
    </div>
  );
}
