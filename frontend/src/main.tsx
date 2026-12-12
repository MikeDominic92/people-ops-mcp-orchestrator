import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/bricolage-grotesque';
import '@fontsource-variable/atkinson-hyperlegible-next';
import '@fontsource-variable/source-code-pro';
import './styles/tokens.css';
import './landing/shared.css';
import { App } from './App';

const { pathname, search, hash } = window.location;
if (pathname === '/' && /[?&](?:view|tab|profile)=/.test(search)) {
  window.history.replaceState(null, '', '/console' + search + hash);
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
