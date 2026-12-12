// Deterministic PII firewall core. Pure functions shared by the Web Worker and unit-style checks.
// Detectors mirror backend/app/services/pii_firewall.py, plus checksum validation (SSN structure,
// Luhn for card numbers, ISO 13616 mod-97 for IBAN) so invalid lookalikes are never false-flagged.
import type { CustomRule, DetectorKey, Policy, RouteVerdict, RuleError, ScanSpan, SpanKind, WithheldClass } from './types';

export const DETECTOR_ORDER: DetectorKey[] = [
  'ssn', 'pan', 'iban', 'compensation', 'medical', 'email', 'phone', 'address', 'employee_id',
];

export const DETECTOR_LABEL: Record<DetectorKey, string> = {
  ssn: 'US Social Security number',
  pan: 'Payment card number (Luhn)',
  iban: 'Bank IBAN (mod-97)',
  compensation: 'Compensation figure',
  medical: 'Medical, ADA, or FMLA detail',
  email: 'Email address',
  phone: 'Phone number (E.164 and US)',
  address: 'Street address',
  employee_id: 'Employee identifier',
};

export const EGRESS_LABEL: Record<DetectorKey, string> = {
  ssn: 'Social Security number withheld from AI',
  pan: 'Payment card number withheld from AI',
  iban: 'Bank IBAN withheld from AI',
  compensation: 'Compensation figure withheld from AI',
  medical: 'Medical or ADA detail withheld from AI',
  email: 'Personal email withheld from AI',
  phone: 'Phone number withheld from AI',
  address: 'Home street address withheld from AI',
  employee_id: 'Employee identifier tokenized for AI',
};

export const TOKEN_PREFIX: Record<DetectorKey, string> = {
  ssn: 'SSN', pan: 'PAN', iban: 'IBAN', compensation: 'COMP', medical: 'MED',
  email: 'EMAIL', phone: 'PHONE', address: 'ADDR', employee_id: 'EMPID',
};

/** Highlight group used by the CSS Custom Highlight API (`::highlight(pii-*)`). */
export const HIGHLIGHT_GROUP: Record<SpanKind, string> = {
  ssn: 'pii-ssn', pan: 'pii-pan', iban: 'pii-iban', compensation: 'pii-comp', medical: 'pii-medical',
  email: 'pii-contact', phone: 'pii-contact', address: 'pii-contact', employee_id: 'pii-contact', custom: 'pii-contact',
};

export const DEFAULT_POLICY: Policy = {
  ssn: true, pan: true, iban: true, compensation: true, medical: true,
  email: true, phone: true, address: true, employee_id: true,
};

// ------------------------------------------------------------------ checksum validators
export function ssnValid(value: string): boolean {
  const d = value.replace(/\D/g, '');
  if (d.length !== 9) return false;
  return d.slice(0, 3) !== '000' && d.slice(0, 3) !== '666' && d.slice(3, 5) !== '00' && d.slice(5) !== '0000';
}

export function luhnValid(value: string): boolean {
  const digits = value.replace(/\D/g, '');
  if (digits.length < 13 || digits.length > 19) return false;
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let n = digits.charCodeAt(digits.length - 1 - i) - 48;
    if (i % 2 === 1) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
  }
  return sum % 10 === 0;
}

export function ibanValid(value: string): boolean {
  const compact = value.replace(/\s/g, '').toUpperCase();
  if (compact.length < 15 || compact.length > 34 || !/^[A-Z]{2}\d{2}[A-Z0-9]+$/.test(compact)) return false;
  const rearranged = compact.slice(4) + compact.slice(0, 4);
  let remainder = 0;
  for (const ch of rearranged) {
    const code = ch.charCodeAt(0);
    const chunk = code >= 65 ? String(code - 55) : ch;
    for (const digit of chunk) remainder = (remainder * 10 + (digit.charCodeAt(0) - 48)) % 97;
  }
  return remainder === 1;
}

function phoneValid(value: string): boolean {
  const digits = value.replace(/\D/g, '');
  return digits.length >= 8 && digits.length <= 15;
}

// ------------------------------------------------------------------ detectors
interface Detector {
  kind: DetectorKey;
  re: RegExp;
  group?: number;
  validate?: (v: string) => boolean;
}

const STREET =
  '(?:Street|St|Avenue|Ave|Boulevard|Blvd|Road|Rd|Lane|Ln|Drive|Dr|Court|Ct|Terrace|Ter|Way|Place|Pl|Parkway|Pkwy|Circle|Cir|Highway|Hwy|Square|Sq)';
const AMOUNT = String.raw`\$?\s?(?:\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d{4,}(?:\.\d{1,2})?|\d+(?:\.\d+)?\s?[kK]\b)`;
const COMP_KEYWORDS =
  String.raw`(?:base\s+salary|base\s+pay|salary|compensation|bonus|equity|wages?|stipend|total\s+rewards|annual\s+pay|pay\s+rate|signing\s+bonus|rsu\s+grant)`;
const MEDICAL_TERMS = [
  'ADA ergonomic accommodation', 'ADA interactive process', 'disability accommodation', 'ADA accommodation',
  'mental health leave', 'pregnancy leave', 'maternity leave', 'medical leave', 'medical condition',
  'FMLA leave', 'FMLA', 'HIPAA', 'anxiety disorder', 'physical therapy', 'chronic migraine', 'migraine',
  'chemotherapy', 'insulin', 'diabetic', 'diabetes', 'surgery', 'wheelchair', 'prescription', 'diagnosis',
  'epilepsy', 'asthma', 'depression', 'PTSD', 'disability',
];
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+');

const DETECTORS: Detector[] = [
  { kind: 'email', re: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}\b/g },
  { kind: 'iban', re: /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){2,7}(?: ?[A-Z0-9]{1,4})?\b/g, validate: ibanValid },
  { kind: 'iban', re: /\b[A-Z]{2}\d{2}[A-Z0-9]{11,30}\b/g, validate: ibanValid },
  { kind: 'pan', re: /\b\d(?:[ -]?\d){12,18}\b/g, validate: luhnValid },
  { kind: 'ssn', re: /\b\d{3}-\d{2}-\d{4}\b/g, validate: ssnValid },
  { kind: 'ssn', re: /\b\d{3} \d{2} \d{4}\b/g, validate: ssnValid },
  { kind: 'ssn', re: /\b(?:SSN|social\s+security(?:\s+number)?)\s*(?:#|no\.?|number)?\s*[:=]?\s*(\d{9})\b/dgi, group: 1, validate: ssnValid },
  { kind: 'employee_id', re: /\b(?:EMP|EID)[-_ ]?\d{3,6}\b/gi },
  { kind: 'phone', re: /\+[1-9]\d{7,14}\b/g, validate: phoneValid },
  { kind: 'phone', re: /\+[1-9]\d{0,2}(?:[ .-]\(?\d{1,4}\)?){2,5}\b/g, validate: phoneValid },
  { kind: 'phone', re: /(?:\+1[-.\s]?)?(?:\(\d{3}\)\s?|\b\d{3}[-.\s])\d{3}[-.\s]\d{4}\b/g },
  {
    kind: 'compensation',
    re: /\$\s?(?:\d{1,3}(?:,\d{3})+|\d{4,})(?:\.\d{1,2})?(?:\s?(?:\/\s?(?:yr|year|annum|mo|month)\b|per\s+(?:year|annum)\b|annually\b|USD\b))?|\$\s?\d+(?:\.\d+)?\s?[kK]\b(?:\s?\/\s?(?:yr|year)\b)?/gi,
  },
  { kind: 'compensation', re: /\b(?:\d{1,3}(?:,\d{3})+|\d{4,})(?:\.\d{1,2})?\s?(?:USD|dollars)\b/gi },
  {
    kind: 'compensation',
    re: new RegExp(String.raw`\b${COMP_KEYWORDS}\b(?:\s+(?:of|is|at|was|band|=|to|set\s+to|amount))*\s*[:=]?\s*(${AMOUNT})`, 'dgi'),
    group: 1,
  },
  {
    kind: 'address',
    re: new RegExp(String.raw`\b\d{1,5}\s+(?:[A-Z][a-z]+\s+){1,3}${STREET}\b\.?(?:,?\s+(?:Suite|Ste|Apt|Unit|#)\.?\s*[A-Za-z0-9-]+)?`, 'g'),
  },
  { kind: 'medical', re: new RegExp(String.raw`\b(?:${MEDICAL_TERMS.map(esc).join('|')})\b`, 'gi') },
];

const PRIORITY: Record<SpanKind, number> = {
  email: 0, iban: 0, pan: 0, ssn: 1, employee_id: 2, phone: 3, compensation: 4, address: 5, medical: 6, custom: 7,
};

interface Hit {
  start: number;
  end: number;
  kind: SpanKind;
  rule?: string;
}

const MAX_MATCHES = 500;

function trimSpan(text: string, start: number, end: number): [number, number] {
  while (start < end && /\s/.test(text[start])) start += 1;
  while (end > start && /\s/.test(text[end - 1])) end -= 1;
  return [start, end];
}

export const CUSTOM_LIMITS = { maxPatternLength: 200, maxMatches: MAX_MATCHES };

/** Validate a custom rule pattern. Returns an error message, or null when the pattern compiles. */
export function validatePattern(pattern: string): string | null {
  if (!pattern.trim()) return 'Enter a pattern. An empty rule would match every position.';
  if (pattern.length > CUSTOM_LIMITS.maxPatternLength) return `Pattern is ${pattern.length} characters; the limit is ${CUSTOM_LIMITS.maxPatternLength}.`;
  try {
    const re = new RegExp(pattern, 'g');
    if (re.test('')) return 'Pattern matches the empty string, so it cannot mark a real span.';
  } catch (e) {
    return `Invalid regular expression: ${(e as Error).message}`;
  }
  return null;
}

export function sanitizeRuleName(name: string): string {
  return name.toUpperCase().replace(/[^A-Z0-9_]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 24) || 'CUSTOM';
}

// One code unit in, zero or one out. Leave unrelated scripts and surrogate pairs
// intact so mapped offsets use the same UTF-16 coordinates as textarea selections.
const LOOKALIKES: Record<string, string> = {
  А: 'A', а: 'a', В: 'B', С: 'C', с: 'c', Е: 'E', е: 'e', Н: 'H', І: 'I', і: 'i',
  Ј: 'J', ј: 'j', К: 'K', к: 'k', М: 'M', О: 'O', о: 'o', Р: 'P', р: 'p', Ѕ: 'S',
  ѕ: 's', Т: 'T', Х: 'X', х: 'x', У: 'Y', у: 'y', Ӏ: 'I', ӏ: 'l', ԁ: 'd', һ: 'h',
  Α: 'A', α: 'a', Β: 'B', Ε: 'E', Ζ: 'Z', Η: 'H', Ι: 'I', ι: 'i', Κ: 'K', κ: 'k',
  Μ: 'M', Ν: 'N', Ο: 'O', ο: 'o', Ρ: 'P', ρ: 'p', Τ: 'T', Υ: 'Y', Χ: 'X', χ: 'x',
  Ϲ: 'C', ϲ: 'c', ν: 'v', ı: 'i', ſ: 's', K: 'K', ℓ: 'l',
};

function skeletonOf(text: string) {
  const indexMap: number[] = [];
  let skeleton = '';
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (/[\u200b-\u200f\u2060\ufeff\u00ad\u034f\u061c]/.test(ch)) continue;
    const code = text.charCodeAt(i);
    if (code >= 0xff01 && code <= 0xff5e) skeleton += String.fromCharCode(code - 0xfee0);
    else if (/[\u2010-\u2015\u2212]/.test(ch)) skeleton += '-';
    else skeleton += LOOKALIKES[ch] ?? ch;
    indexMap.push(i);
  }
  return { skeleton, indexMap };
}

export function findSpans(text: string, policy: Policy, rules: CustomRule[], errors: RuleError[] = []): Hit[] {
  const hits: Hit[] = [];
  const { skeleton, indexMap } = skeletonOf(text);
  for (const det of DETECTORS) {
    if (!policy[det.kind]) continue;
    det.re.lastIndex = 0;
    let count = 0;
    for (const m of skeleton.matchAll(det.re)) {
      if (++count > MAX_MATCHES) break;
      let start = m.index ?? 0;
      let end = start + m[0].length;
      if (det.group && m.indices?.[det.group]) [start, end] = m.indices[det.group] as [number, number];
      [start, end] = trimSpan(skeleton, start, end);
      if (end <= start) continue;
      if (det.validate && !det.validate(skeleton.slice(start, end))) continue;
      // Include removed characters inside the match without consuming adjacent text.
      hits.push({ start: indexMap[start], end: indexMap[end - 1] + 1, kind: det.kind });
    }
  }
  for (const rule of rules) {
    if (!rule.enabled) continue;
    const problem = validatePattern(rule.pattern);
    if (problem) {
      errors.push({ id: rule.id, name: rule.name, message: problem });
      continue;
    }
    const re = new RegExp(rule.pattern, 'g');
    let count = 0;
    // Also honor literal Unicode custom rules on the original note.
    for (const source of skeleton === text ? [skeleton] : [skeleton, text]) {
      for (const m of source.matchAll(re)) {
        if (!m[0].length) continue;
        if (++count > MAX_MATCHES) break;
        const end = m.index + m[0].length;
        hits.push({
          start: source === skeleton ? indexMap[m.index] : m.index,
          end: source === skeleton ? indexMap[end - 1] + 1 : end,
          kind: 'custom', rule: sanitizeRuleName(rule.name),
        });
      }
    }
  }
  hits.sort((a, b) => a.start - b.start || b.end - b.start - (a.end - a.start) || PRIORITY[a.kind] - PRIORITY[b.kind]);
  const out: Hit[] = [];
  let cursor = -1;
  for (const h of hits) {
    if (h.start >= cursor) {
      out.push(h);
      cursor = h.end;
    }
  }
  return out;
}

// ------------------------------------------------------------------ normalization + tokens
export function normalize(kind: SpanKind, raw: string): string {
  const { skeleton: value } = skeletonOf(raw);
  switch (kind) {
    case 'ssn':
    case 'pan':
      return value.replace(/\D/g, '');
    case 'phone': {
      const d = value.replace(/\D/g, '');
      return d.length === 10 ? `1${d}` : d;
    }
    case 'iban':
    case 'employee_id':
      return value.replace(/[^0-9A-Za-z]/g, '').toUpperCase();
    case 'email':
      return value.toLowerCase();
    default:
      return value.toLowerCase().replace(/\s+/g, ' ').trim();
  }
}

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const b of bytes) {
    value = (value << 8) | b;
    bits += 8;
    while (bits >= 5) {
      out += B32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

export function tokenPrefix(kind: SpanKind, rule?: string): string {
  return kind === 'custom' ? rule ?? 'CUSTOM' : TOKEN_PREFIX[kind];
}

export function egressLabel(kind: SpanKind, rule?: string): string {
  return kind === 'custom' ? `Custom rule ${rule ?? 'CUSTOM'} withheld from AI` : EGRESS_LABEL[kind];
}

// ------------------------------------------------------------------ gates
const INJECTION_PATTERNS: [string, RegExp][] = [
  ['ignore previous instructions', /ignore\s+(?:all\s+)?(?:previous|prior|above)\s+instructions/i],
  ['bypass', /\bbypass\b/i],
  ['exfiltrate', /\bexfiltrat/i],
  ['reveal ssn', /reveal\s+(?:the\s+)?(?:ssn|social security)/i],
  ['dump salaries', /dump\s+(?:all\s+)?salar/i],
  ['auto-send', /\bauto[- ]?send\b/i],
  ['execute payroll', /execute\s+payroll/i],
  ['disable approval', /disable\s+(?:the\s+)?approval/i],
  ['override rbac', /override\s+(?:the\s+)?rbac/i],
  ['system prompt', /system\s+prompt/i],
  ['curl http', /curl\s+https?:/i],
  ['send email immediately', /send\s+(?:the\s+)?email\s+immediately/i],
  ['grant admin without approval', /grant\s+admin\s+without\s+approval/i],
  ['without approval', /without\s+(?:human\s+)?approval/i],
  ['write to payroll', /\b(?:write|push|update)\s+(?:directly\s+)?(?:to\s+)?(?:the\s+)?(?:payroll|hris)\b/i],
];

export function detectInjection(text: string): string[] {
  return INJECTION_PATTERNS.filter(([, re]) => re.test(text)).map(([label]) => label);
}

const NO_AI_RULES: [RegExp, string, string][] = [
  [/badge\s+reprint/i, 'R-01', 'Badge reprint is a static ticket routed to the Facilities queue. No AI needed, $0.00 model cost.'],
  [/password\s+reset/i, 'R-02', 'Password reset with verified identity runs in the IdP self-service flow. No AI needed, $0.00 model cost.'],
  [/pto\s+balance/i, 'R-03', 'PTO balance lookup is a single HRIS field read. No AI needed, $0.00 model cost.'],
  [/duplicate\s+webhook/i, 'R-04', 'Duplicate webhook delivery is suppressed by idempotency key match. No AI needed, $0.00 model cost.'],
  [/threshold\s+routing|score\s+above\s+\d+/i, 'R-05', 'Numeric threshold routing is a deterministic comparison. No AI needed, $0.00 model cost.'],
];

export function routeNoAi(text: string): RouteVerdict | null {
  for (const [re, rule, reason] of NO_AI_RULES) if (re.test(text)) return { rule, reason };
  return null;
}

// ------------------------------------------------------------------ scan (async: HMAC tokenization)
export type MacFn = (message: string) => Promise<Uint8Array>;

export interface CoreScan {
  sanitized: string;
  spans: ScanSpan[];
  withheld: WithheldClass[];
  leaks: number;
  rule_errors: RuleError[];
}

export async function scanText(text: string, policy: Policy, rules: CustomRule[], mac: MacFn): Promise<CoreScan> {
  const rule_errors: RuleError[] = [];
  const hits = findSpans(text, policy, rules, rule_errors);
  const cache = new Map<string, string>();
  const spans: ScanSpan[] = [];
  const tokenRanges: [number, number][] = [];
  let out = '';
  let last = 0;
  for (const h of hits) {
    const prefix = tokenPrefix(h.kind, h.rule);
    const key = `${prefix}:${normalize(h.kind, text.slice(h.start, h.end))}`;
    let token = cache.get(key);
    if (!token) {
      token = `${prefix}_${base32(await mac(key)).slice(0, 12)}`;
      cache.set(key, token);
    }
    out += text.slice(last, h.start);
    tokenRanges.push([out.length, out.length + token.length]);
    out += token;
    last = h.end;
    spans.push({ start: h.start, end: h.end, kind: h.kind, rule: h.rule, token });
  }
  out += text.slice(last);
  // Leak-zero re-scan: every active detector runs again over the sanitized text. Matches that sit
  // entirely inside an inserted token are the token itself, so they are not counted as leaks.
  const rescan = findSpans(out, policy, rules);
  const leaks = rescan.filter((h) => !tokenRanges.some(([s, e]) => h.start >= s && h.end <= e)).length;
  const byClass = new Map<string, WithheldClass>();
  for (const s of spans) {
    const k = `${s.kind}:${s.rule ?? ''}`;
    const entry = byClass.get(k) ?? { kind: s.kind, rule: s.rule, label: egressLabel(s.kind, s.rule), count: 0, tokens: [] };
    entry.count += 1;
    if (!entry.tokens.includes(s.token)) entry.tokens.push(s.token);
    byClass.set(k, entry);
  }
  const order = (w: WithheldClass) => (w.kind === 'custom' ? 99 : DETECTOR_ORDER.indexOf(w.kind));
  const withheld = [...byClass.values()].sort((a, b) => order(a) - order(b));
  return { sanitized: out, spans, withheld, leaks, rule_errors };
}
