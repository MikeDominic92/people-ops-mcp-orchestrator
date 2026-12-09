// Resolve CSS color strings (including oklch()) to sRGB hex for standalone SVG export.
function oklchToHex(L: number, C: number, hDeg: number): string {
  const h = (hDeg * Math.PI) / 180;
  const a = C * Math.cos(h);
  const b = C * Math.sin(h);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const lin = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
  return (
    '#' +
    lin
      .map((x) => {
        const v = x <= 0.0031308 ? 12.92 * x : 1.055 * Math.pow(Math.max(x, 0), 1 / 2.4) - 0.055;
        return Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0');
      })
      .join('')
  );
}

export function resolveColor(css: string): { hex: string; alpha: number } {
  const v = css.trim();
  const m = v.match(/^oklch\(\s*([\d.]+)(%?)\s+([\d.]+)\s+([\d.]+)(?:deg)?\s*(?:\/\s*([\d.]+)(%?))?\s*\)$/i);
  if (m) {
    const L = parseFloat(m[1]) / (m[2] ? 100 : 1);
    const alpha = m[5] ? parseFloat(m[5]) / (m[6] ? 100 : 1) : 1;
    return { hex: oklchToHex(L, parseFloat(m[3]), parseFloat(m[4])), alpha };
  }
  const ctx = document.createElement('canvas').getContext('2d');
  if (ctx) {
    ctx.fillStyle = v;
    const out = String(ctx.fillStyle);
    if (out.startsWith('#')) return { hex: out, alpha: 1 };
    const rgba = out.match(/rgba?\(([^)]+)\)/);
    if (rgba) {
      const [r, g, b, a] = rgba[1].split(',').map((x) => parseFloat(x));
      return { hex: '#' + [r, g, b].map((x) => Math.round(x).toString(16).padStart(2, '0')).join(''), alpha: a ?? 1 };
    }
  }
  return { hex: 'currentColor', alpha: 1 };
}

export function tokenHex(name: string): string {
  const raw = getComputedStyle(document.documentElement).getPropertyValue(name);
  return resolveColor(raw || 'currentColor').hex;
}
