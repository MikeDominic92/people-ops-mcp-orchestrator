import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/bricolage-grotesque';
import '@fontsource-variable/atkinson-hyperlegible-next';
import '@fontsource-variable/source-code-pro';
import './styles/tokens.css';
import './landing/shared.css';
import { App } from './App';

const { pathname, search, hash } = window.location;
if (pathname === '/' || pathname === '/index.html') {
  const params = new URLSearchParams(search);
  const hasLegacyParam = ['view', 'tab', 'profile', 'backend'].some((k) => (params.get(k) ?? '').trim().length > 0);
  if (hasLegacyParam) {
    window.history.replaceState(null, '', '/console' + search + hash);
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
