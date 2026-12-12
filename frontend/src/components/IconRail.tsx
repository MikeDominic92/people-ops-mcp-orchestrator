import type { ComponentType, SVGProps } from 'react';
import type { ViewKey } from '../engine/types';
import { ArchIcon, DeskIcon, GridIcon, LabIcon, LedgerIcon } from './Icons';

/** label = accessible name; nav = visible rail label (always a substring of label); short = phone tab bar. */
export const VIEWS: { key: ViewKey; label: string; nav: string; short: string; Icon: ComponentType<SVGProps<SVGSVGElement>> }[] = [
  { key: 'workflows', label: 'Workflow Desk', nav: 'Desk', short: 'Desk', Icon: DeskIcon },
  { key: 'pii', label: 'PII Lab', nav: 'PII Lab', short: 'PII', Icon: LabIcon },
  { key: 'mcp', label: 'Tool Permissions Matrix', nav: 'Tool Permissions', short: 'Tools', Icon: GridIcon },
  { key: 'ledger', label: 'Audit Ledger', nav: 'Audit Ledger', short: 'Ledger', Icon: LedgerIcon },
  { key: 'architecture', label: 'Architecture', nav: 'Architecture', short: 'Arch', Icon: ArchIcon },
];

export interface RailBadge {
  value: string;
  tone: 'you' | 'blocked' | 'quiet';
  desc: string;
}

interface Props {
  view: ViewKey;
  onView: (v: ViewKey) => void;
  badges: Partial<Record<ViewKey, RailBadge>>;
  engineNote: string;
}

export function IconRail({ view, onView, badges, engineNote }: Props) {
  return (
    <nav className="rail" aria-label="Workspace views" data-testid="icon-rail">
      <p className="rail-eyebrow" aria-hidden="true">Workspace</p>
      <ul>
        {VIEWS.map(({ key, label, nav, short, Icon }) => {
          const b = badges[key];
          return (
            <li key={key}>
              <button
                type="button"
                className="rail-btn"
                aria-current={view === key ? 'page' : undefined}
                aria-describedby={b ? `rail-desc-${key}` : undefined}
                onClick={() => onView(key)}
                data-testid={`nav-${key}`}
              >
                <Icon />
                <span className="rail-label" aria-hidden="true">{nav}</span>
                <span className="rail-short" aria-hidden="true">{short}</span>
                <span className="sr-only">{label}</span>
                {b && (
                  <span className={`rail-badge rail-badge-${b.tone} num`} aria-hidden="true" data-testid={`badge-${key}`}>
                    {b.value}
                  </span>
                )}
              </button>
              {b && (
                <span id={`rail-desc-${key}`} hidden>
                  {b.desc}
                </span>
              )}
            </li>
          );
        })}
      </ul>
      <div className="rail-foot">
        <span className="rail-foot-dot" aria-hidden="true" />
        <span>{engineNote}</span>
      </div>
    </nav>
  );
}
