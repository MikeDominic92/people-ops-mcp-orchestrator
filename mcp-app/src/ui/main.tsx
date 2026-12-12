import { useLayoutEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ClipboardList, KeyRound, Link2, Moon, RefreshCw, ScanLine, ScrollText, Sun, Unplug } from 'lucide-react';
import '@fontsource-variable/bricolage-grotesque';
import '@fontsource-variable/atkinson-hyperlegible-next';
import '@fontsource-variable/source-code-pro';
import './styles.css';
import logo from '../../logo.svg';
import { useWorkspace } from './bridge';
import { Review, Scanner } from './Review';
import { Audit, Permissions } from './Policy';

const views = [
  ['Review', ClipboardList], ['Scan', ScanLine], ['Tool Permissions', KeyRound], ['Audit', ScrollText],
] as const;
type View = typeof views[number][0];
const modeNames = { standalone: 'Preview', connected: 'Connected', limited: 'Read only', error: 'Disconnected' };

function Console() {
  const session = useWorkspace();
  const { state, theme, mode, notice, report } = session;
  const [view, setView] = useState<View>('Review');
  const [selected, select] = useState('');
  const queue = state?.workflows.slice().reverse() ?? [];
  const position = Math.max(0, queue.findIndex(run => run.workflow_id === selected));
  const pending = queue.filter(run => !run.decision).length;

  useLayoutEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  function go(name: View) {
    setView(name);
    session.setNotice('');
    window.scrollTo(0, 0);
  }
  const desk = state ? { ...session, state } : undefined;
  return <div className="console" data-mode={mode}>
    <header>
      <div className="mast">
        <div className="brand"><img src={logo} width="34" height="34" alt=""/>GuardFlow</div>
        <div className="connection" role="status">{mode ? modeNames[mode] : 'Connecting'}</div>
        <button className="quiet theme" aria-label={theme === 'light' ? 'Use dark theme' : 'Use light theme'}
          onClick={() => session.setTheme(theme === 'light' ? 'dark' : 'light')}>
          {theme === 'light' ? <Moon/> : <Sun/>}
        </button>
      </div>
      <nav aria-label="Workspace">
        {views.map(([name, Icon]) => <button key={name} aria-current={name === view ? 'page' : undefined}
          onClick={() => go(name)}><Icon/><span>{name}</span>
          {name === 'Review' && !!pending && <span aria-hidden="true" className="count">{pending}</span>}
        </button>)}
      </nav>
    </header>
    <main>
      {mode === 'error' && <section className="panel recovery">
        <Unplug/><h1>Host disconnected</h1><p>Reconnect to load the latest queue and check whether your changes were saved.</p>
        <button className="primary" onClick={session.reconnect}><RefreshCw/>Reconnect</button>
      </section>}
      {mode === 'limited' && <p className="banner">Read-only workspace. You can scan locally. The host has disabled changes.</p>}
      {notice && <p className="warning" role="alert">{notice}</p>}
      {!mode && <p className="banner" role="status">Opening the review desk...</p>}
      {desk && mode && <>
        {view === 'Review' && <Review desk={desk} position={position} run={queue[position]}
          navigate={step => select(queue[(position + step + queue.length) % queue.length].workflow_id)}/>}
        {view === 'Scan' && <Scanner desk={desk} submitted={id => { select(id); go('Review'); }}/>}
        {view === 'Tool Permissions' && <Permissions desk={desk}/>}
        {view === 'Audit' && <Audit desk={desk}/>}
        <footer>
          {view !== 'Audit' && <button className="quiet" onClick={() => go('Audit')}>
            <Link2/>{report?.valid ? `${report.verified} verified receipts` : 'Check audit chain'}
          </button>}
          <span>Synthetic data{mode === 'standalone' ? ' · In memory' : ''}</span>
        </footer>
      </>}
    </main>
  </div>;
}
createRoot(document.getElementById('root')!).render(<Console/>);
