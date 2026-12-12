// WebCrypto helpers: SHA-256, hex, RFC 8785 JSON canonicalization, workspace HMAC key.
export const SEED = 20261207;
export const GENESIS = '0'.repeat(64);

const enc = new TextEncoder();

export function utf8(s: string): Uint8Array<ArrayBuffer> {
  return enc.encode(s) as Uint8Array<ArrayBuffer>;
}

export function toHex(bytes: ArrayBuffer | Uint8Array): string {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let out = '';
  for (const b of view) out += b.toString(16).padStart(2, '0');
  return out;
}

export function fromHex(hex: string): Uint8Array<ArrayBuffer> {
  if (!/^[0-9a-f]*$/i.test(hex) || hex.length % 2) throw new Error('invalid hex');
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

export async function sha256Hex(data: string | Uint8Array<ArrayBuffer>): Promise<string> {
  const bytes = typeof data === 'string' ? utf8(data) : data;
  return toHex(await crypto.subtle.digest('SHA-256', bytes));
}

/**
 * RFC 8785 JSON Canonicalization Scheme. Object keys sort by UTF-16 code units (the default
 * Array#sort order), numbers use the ECMAScript shortest round-trip form (JSON.stringify),
 * and strings use JSON.stringify escaping, which matches the JCS string rules.
 */
export function jcs(value: unknown): string {
  if (value === null) return 'null';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error('JCS forbids NaN and Infinity');
    return JSON.stringify(value);
  }
  if (typeof value === 'string' || typeof value === 'boolean') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((v) => (v === undefined ? 'null' : jcs(v))).join(',')}]`;
  if (typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    const keys = Object.keys(obj).filter((k) => obj[k] !== undefined).sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${jcs(obj[k])}`).join(',')}}`;
  }
  throw new Error(`JCS cannot encode ${typeof value}`);
}

export function isDeterministicSeedMode(): boolean {
  if (typeof window === 'undefined' || !window.location || window.location.protocol === 'about:') return true;
  return new URLSearchParams(window.location.search).get('seed') === String(SEED);
}

export async function deriveWorkspaceKey(opts?: { deterministic?: boolean }): Promise<CryptoKey> {
  const deterministic = opts?.deterministic ?? isDeterministicSeedMode();
  const raw = deterministic
    ? await crypto.subtle.digest('SHA-256', utf8(`guardflow-workspace-hmac:${SEED}`))
    : crypto.getRandomValues(new Uint8Array(32));
  return crypto.subtle.importKey('raw', raw, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
}

export function randomHex(bytes: number): string {
  const a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  return toHex(a);
}

export function b64url(bytes: ArrayBuffer): string {
  let s = '';
  for (const b of new Uint8Array(bytes)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
