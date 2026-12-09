export const pct = (v: number, digits = 2) => `${(v * 100).toFixed(digits)}%`;
export const fixed = (v: number, digits = 2) => v.toFixed(digits);
export const ms = (v: number) => `${v.toFixed(2)} ms`;
export const usd = (v: number) => `$${v.toFixed(4)}`;
export const shortHash = (h: string, n = 12) => (h ? `${h.slice(0, n)}…${h.slice(-6)}` : 'pending');
export const humanize = (s: string) => s.replace(/[_.]/g, ' ').replace(/\s+/g, ' ').trim();
export function timeOf(iso: string) {
  if (!iso) return 'n/a';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toISOString().replace('T', ' ').slice(0, 19) + 'Z';
}
