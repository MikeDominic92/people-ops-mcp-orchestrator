import { useSyncExternalStore, type MouseEvent } from 'react';

function subscribe(onChange: () => void) {
  window.addEventListener('popstate', onChange);
  window.addEventListener('guardflow:navigate', onChange);
  return () => {
    window.removeEventListener('popstate', onChange);
    window.removeEventListener('guardflow:navigate', onChange);
  };
}

function currentRoute() {
  return /^\/console(?:\/|$)/.test(window.location.pathname) ? 'console' : 'landing';
}

export function useRoute() {
  return useSyncExternalStore(subscribe, currentRoute);
}

export function navigate(path: string) {
  window.history.pushState(null, '', path);
  const hash = window.location.hash;
  window.dispatchEvent(new Event('guardflow:navigate'));
  if (hash.length > 1) {
    const id = hash.slice(1);
    window.requestAnimationFrame(() => {
      const target = document.getElementById(id);
      if (target) target.scrollIntoView();
      else window.scrollTo(0, 0);
    });
  } else {
    window.scrollTo(0, 0);
  }
}

// Keep native open-in-new-tab and modified clicks on route links.
export function followRoute(event: MouseEvent<HTMLAnchorElement>) {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
  event.preventDefault();
  navigate(event.currentTarget.href);
}
