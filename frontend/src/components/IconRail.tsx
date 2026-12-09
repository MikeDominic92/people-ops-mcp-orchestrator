import type { ComponentType, SVGProps } from 'react';
import type { ViewKey } from '../engine/types';
import { ArchIcon, DeskIcon, GridIcon, LabIcon, LedgerIcon } from './Icons';

export const VIEWS: { key: ViewKey; label: string; short: string; Icon: ComponentType<SVGProps<SVGSVGElement>> }[] = [
  { key: 'workflows', label: 'Workflow Desk', short: 'Desk', Icon: DeskIcon },
  { key: 'pii', label: 'PII Firewall Lab', short: 'PII', Icon: LabIcon },
  { key: 'mcp', label: 'RBAC Permission Grid', short: 'RBAC', Icon: GridIcon },
  { key: 'ledger', label: 'Receipt Ledger', short: 'Ledger', Icon: LedgerIcon },
  { key: 'architecture', label: 'Architecture', short: 'Arch', Icon: ArchIcon },
];

export function IconRail({ view, onView }: { view: ViewKey; onView: (v: ViewKey) => void }) {
  return (
    <nav className="rail" aria-label="Workspace views" data-testid="icon-rail">
      <ul>
        {VIEWS.map(({ key, label, short, Icon }) => (
          <li key={key}>
            <button
              type="button"
              className="rail-btn"
              aria-current={view === key ? 'page' : undefined}
              onClick={() => onView(key)}
              data-testid={`nav-${key}`}
            >
              <Icon />
              <span className="rail-short" aria-hidden="true">{short}</span>
              <span className="sr-only">{label}</span>
              <span className="rail-tip" aria-hidden="true">{label}</span>
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}
