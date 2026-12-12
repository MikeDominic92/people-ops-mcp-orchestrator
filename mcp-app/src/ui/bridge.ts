import { App } from '@modelcontextprotocol/ext-apps';
import { useEffect, useState } from 'react';
import { simulateTamper, verifyChain, type VerifyReport } from '@gf-engine/ledger';
import { applyChange, journal, project, Refusal, seedWorkspace, type Change, type Workspace } from '../workspace';

type Mode = 'standalone' | 'connected' | 'limited' | 'error';
type Theme = 'light' | 'dark';

async function call(host: App, name: string, args: Record<string, unknown> = {}) {
  const result = await host.callServerTool({ name, arguments: args }, { timeout: 5000 });
  const data = result.structuredContent;
  if (!data || data.code === 'UNAVAILABLE') throw new Error('Missing workspace');
  if (result.isError) {
    const conflicts = Array.isArray(data.sod_conflicts) ? data.sod_conflicts : [];
    throw new Refusal(String(data.code), 'The server refused this change.', conflicts);
  }
  return data;
}

function readState({ revision, receipts }: Record<string, unknown>) {
  return project(journal.parse({ revision, receipts }));
}

export function useWorkspace() {
  const [theme, setTheme] = useState<Theme>(() => matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  const [mode, setMode] = useState<Mode>();
  const [host, setHost] = useState<App>();
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<Workspace>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [report, setReport] = useState<VerifyReport>();

  useEffect(() => {
    let active = true;
    let app: App | undefined;
    const fail = () => { if (active) setMode('error'); };
    async function preview(mode: 'standalone' | 'limited') {
      const local = await seedWorkspace();
      if (active) {
        setState(local);
        setMode(mode);
      }
    }
    async function connect() {
      if (window.parent === window) return preview('standalone');
      const bridge = app = new App({ name: 'GuardFlow', version: '1.0.0' }, {}, { autoResize: false, strict: true });
      bridge.addEventListener('hostcontextchanged', ctx => {
        if (ctx.theme) setTheme(ctx.theme);
        if (ctx.readOnly === true) setMode('limited');
      });
      bridge.addEventListener('toolresult', result => {
        if (!active || !bridge.getHostCapabilities()?.serverTools || bridge.getHostContext()?.readOnly ||
            !result.structuredContent?.resourceUri) return;
        void call(bridge, 'gf_app_get_state').then(readState).then(next => {
          if (active) setState(current => !current || next.revision > current.revision ? next : current);
        }).catch(fail);
      });
      bridge.onteardown = async () => { fail(); return {}; };
      try {
        await bridge.connect(undefined, { timeout: 2000 });
      } catch (error) {
        // A plain iframe may have no MCP parent at all. Never fall back to local
        // writes on a host refusal or after a connection has been established.
        if ((error as { code?: number }).code === -32001 && attempt === 0) return preview('standalone');
        throw error;
      }
      if (!active) return;
      bridge.onclose = fail;
      const context = bridge.getHostContext();
      if (context?.theme) setTheme(context.theme);
      if (!bridge.getHostCapabilities()?.serverTools || context?.readOnly) return preview('limited');
      const remote = readState(await call(bridge, 'gf_app_get_state'));
      if (!active) return;
      setHost(bridge);
      setState(remote);
      setMode('connected');
    }
    void connect().catch(fail);
    return () => { active = false; void app?.close(); };
  }, [attempt]);

  useEffect(() => {
    if (!state) return;
    let active = true;
    void verifyChain(state.receipts).then(result => {
      if (active) setReport(result);
    }).catch(() => setMode('error'));
    return () => { active = false; };
  }, [state]);

  const writable = mode === 'standalone' || mode === 'connected';
  async function change(request: Change) {
    if (!state || !writable || busy) return;
    setBusy(true);
    setNotice('');
    try {
      const next = host
        ? readState(await call(host, request.name, request.args))
        : await applyChange(state, request);
      setState(next);
      return next;
    } catch (error) {
      if (!(error instanceof Refusal)) {
        setMode('error');
      } else if (error.code === 'SOD_CONFLICT') {
        setNotice(`Change refused by ${error.conflicts.join(' and ')}. Permissions are unchanged.`);
      } else if (host && ['STALE_REVISION', 'ALREADY_DECIDED', 'UNKNOWN_WORKFLOW'].includes(error.code)) {
        setNotice('The queue changed. Review the latest version before trying again.');
        try { setState(readState(await call(host, 'gf_app_get_state'))); } catch { setMode('error'); }
      } else {
        setNotice('Change refused. Check the note and the audit chain.');
      }
    } finally {
      setBusy(false);
    }
  }

  async function audit(tamper: boolean) {
    if (!state || !writable || busy) return;
    setBusy(true);
    setNotice('');
    try {
      const result = host
        ? await call(host, tamper ? 'gf_app_simulate_tamper' : 'verify_audit_chain')
        : await (tamper ? simulateTamper(state.receipts, 2) : verifyChain(state.receipts));
      if (typeof result.valid !== 'boolean') throw new Error('Invalid report');
      return result as VerifyReport;
    } catch {
      setMode('error');
    } finally {
      setBusy(false);
    }
  }

  function reconnect() {
    setMode(undefined);
    setHost(undefined);
    setState(undefined);
    setNotice('');
    setAttempt(value => value + 1);
  }

  return { state, mode, theme, setTheme, report, disabled: !writable || busy,
    change, audit, notice, setNotice, reconnect };
}
export type Desk = ReturnType<typeof useWorkspace> & { state: Workspace };
