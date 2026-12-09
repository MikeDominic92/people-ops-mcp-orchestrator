// Bespoke 24px line icons drawn for GuardFlow (no icon library).
import type { SVGProps } from 'react';

type P = SVGProps<SVGSVGElement>;
const base = (p: P) => ({
  width: 22, height: 22, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.6,
  strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true, focusable: 'false' as const, ...p,
});

export function Mark(p: P) {
  return (
    <svg {...base({ width: 28, height: 28, viewBox: '0 0 28 28', ...p })}>
      <rect x="2.5" y="2.5" width="23" height="23" rx="6" fill="var(--accent)" stroke="none" />
      <path d="M7 10.5h4.2M16.8 10.5H21M7 17.5h14" stroke="var(--on-accent)" strokeWidth="2" />
      <path d="M14 6.5v15" stroke="var(--on-accent)" strokeWidth="2.2" />
    </svg>
  );
}

export function DeskIcon(p: P) {
  return (
    <svg {...base(p)}>
      <rect x="5" y="4.5" width="14" height="16" rx="2.5" />
      <path d="M9 4.5V3.5h6v1M8.5 10h7M8.5 13.5h7M8.5 17h4" />
    </svg>
  );
}

export function LabIcon(p: P) {
  return (
    <svg {...base(p)}>
      <rect x="3" y="6" width="18" height="12" rx="2.5" />
      <path d="M6.5 10h3M6.5 14h5" />
      <rect x="13" y="9" width="5" height="2.4" rx="0.6" fill="currentColor" />
      <rect x="14.5" y="12.8" width="3.5" height="2.4" rx="0.6" fill="currentColor" />
    </svg>
  );
}

export function GridIcon(p: P) {
  return (
    <svg {...base(p)}>
      <rect x="3.5" y="3.5" width="17" height="17" rx="2.5" />
      <path d="M3.5 9.2h17M3.5 14.8h17M9.2 3.5v17M14.8 3.5v17" />
      <rect x="15.6" y="10" width="4.1" height="4" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function LedgerIcon(p: P) {
  return (
    <svg {...base(p)}>
      <rect x="4" y="3.5" width="9" height="6" rx="1.8" />
      <rect x="11" y="14.5" width="9" height="6" rx="1.8" />
      <path d="M8.5 9.5v3.5a1.5 1.5 0 0 0 1.5 1.5h5.5" />
    </svg>
  );
}

export function ArchIcon(p: P) {
  return (
    <svg {...base(p)}>
      <circle cx="5.5" cy="12" r="2.3" />
      <circle cx="18.5" cy="6" r="2.3" />
      <circle cx="18.5" cy="18" r="2.3" />
      <path d="M7.7 11l8.6-4M7.7 13l8.6 4" />
    </svg>
  );
}

export function SunIcon(p: P) {
  return (
    <svg {...base(p)}>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2.8v2M12 19.2v2M2.8 12h2M19.2 12h2M5.5 5.5l1.4 1.4M17.1 17.1l1.4 1.4M5.5 18.5l1.4-1.4M17.1 6.9l1.4-1.4" />
    </svg>
  );
}

export function MoonIcon(p: P) {
  return (
    <svg {...base(p)}>
      <path d="M19.5 14.6A7.8 7.8 0 0 1 9.4 4.5a7.8 7.8 0 1 0 10.1 10.1Z" />
    </svg>
  );
}

export function LabStateIcon(p: P) {
  return (
    <svg {...base(p)}>
      <path d="M4 7h9M17 7h3M4 17h3M11 17h9" />
      <circle cx="15" cy="7" r="2" />
      <circle cx="9" cy="17" r="2" />
    </svg>
  );
}
