import { Dialog } from './Dialog';

interface ShortcutItem {
  keys: string[];
  description: string;
}

const NAV_SHORTCUTS: ShortcutItem[] = [
  { keys: ['Cmd/Ctrl', 'K'], description: 'Open quick search and command palette' },
  { keys: ['Cmd/Ctrl', '\\'], description: 'Collapse or expand workspace sidebar' },
  { keys: ['J', 'K'], description: 'Select next or previous case on Workflow Desk' },
  { keys: ['I'], description: 'Toggle Activity Inbox drawer' },
  { keys: ['?'], description: 'Show keyboard shortcuts reference' },
  { keys: ['Esc'], description: 'Close active dialog, drawer, or popover' },
];

const WORKSPACE_SHORTCUTS: ShortcutItem[] = [
  { keys: ['Tab'], description: 'Move focus across controls (first Tab opens Skip to workspace)' },
  { keys: ['Up/Down', 'Enter'], description: 'Navigate and open results in Quick Search' },
  { keys: ['Arrows', 'Space'], description: 'Navigate and toggle cells in Tool Permissions Matrix' },
];

interface Props {
  open: boolean;
  onClose: () => void;
}

export function ShortcutsDialog({ open, onClose }: Props) {
  return (
    <Dialog open={open} onClose={onClose} title="Keyboard shortcuts" testId="shortcuts-dialog" className="shortcuts-dialog">
      <p className="muted small shortcuts-intro">
        Shortcuts work anywhere in the workspace when focus is not inside a text field.
      </p>
      <section className="shortcuts-group" aria-labelledby="shortcuts-nav-title">
        <h3 id="shortcuts-nav-title" className="shortcuts-group-title">Workspace navigation</h3>
        <dl className="shortcuts-list">
          {NAV_SHORTCUTS.map((item) => (
            <div key={item.description} className="shortcuts-row">
              <dt className="shortcuts-desc">{item.description}</dt>
              <dd className="shortcuts-keys">
                {item.keys.map((k, idx) => (
                  <span key={`${k}-${idx}`} className="shortcuts-key-part">
                    {idx > 0 && <span className="shortcuts-sep" aria-hidden="true">{item.keys[0] === 'J' ? '/' : '+'}</span>}
                    <kbd className="kbd">{k}</kbd>
                  </span>
                ))}
              </dd>
            </div>
          ))}
        </dl>
      </section>
      <section className="shortcuts-group" aria-labelledby="shortcuts-tools-title">
        <h3 id="shortcuts-tools-title" className="shortcuts-group-title">Lists and matrix</h3>
        <dl className="shortcuts-list">
          {WORKSPACE_SHORTCUTS.map((item) => (
            <div key={item.description} className="shortcuts-row">
              <dt className="shortcuts-desc">{item.description}</dt>
              <dd className="shortcuts-keys">
                {item.keys.map((k, idx) => (
                  <span key={`${k}-${idx}`} className="shortcuts-key-part">
                    {idx > 0 && <span className="shortcuts-sep" aria-hidden="true">/</span>}
                    <kbd className="kbd">{k}</kbd>
                  </span>
                ))}
              </dd>
            </div>
          ))}
        </dl>
      </section>
    </Dialog>
  );
}
