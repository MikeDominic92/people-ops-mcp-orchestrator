export const FOOTER_TEXT =
  'Runs locally in your browser · synthetic seed 20261207 · state persists in this browser profile until reset or evicted · full FastAPI + PostgreSQL 16 stack in repo.';

export function Footer() {
  return (
    <footer className="footer" data-testid="engine-footer">
      <p>{FOOTER_TEXT}</p>
    </footer>
  );
}
