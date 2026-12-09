// Deterministic pre-prompt PII firewall (in-browser engine). Mirrors the backend
// `services/pii_firewall.py` categories and token vocabulary.
import { sha256 } from './sha256';
import type { DiffSegment, PiiResult, PiiToken } from './types';

type Category = 'email' | 'ssn' | 'phone' | 'compensation' | 'employee_id' | 'address' | 'medical';

const MEDICAL_TERMS = [
  'ADA ergonomic accommodation', 'disability accommodation', 'mental health leave', 'anxiety disorder',
  'physical therapy', 'pregnancy leave', 'chronic migraine', 'medical condition', 'ADA accommodation',
  'medical leave', 'FMLA leave', 'chemotherapy', 'prescription', 'wheelchair', 'diagnosis', 'diabetic',
  'diabetes', 'epilepsy', 'insulin', 'surgery', 'asthma', 'HIPAA',
];

const STREET = '(?:St|Street|Ave|Avenue|Blvd|Boulevard|Rd|Road|Ln|Lane|Dr|Drive|Ct|Court|Terrace|Way|Pl|Place|Pkwy)';

const DETECTORS: { category: Category; re: RegExp }[] = [
  { category: 'email', re: /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g },
  { category: 'ssn', re: /\b\d{3}[- ]\d{2}[- ]\d{4}\b/g },
  { category: 'ssn', re: /(?<=\bssn\s*[:#]?\s*)\d{9}\b/gi },
  { category: 'phone', re: /(?:\+1[-.\s]?)?(?:\(\d{3}\)\s?|\b\d{3}[-.])\d{3}[-.]\d{4}\b/g },
  { category: 'compensation', re: /\$\s?\d{1,3}(?:,\d{3})+(?:\.\d{2})?(?:\s?\/\s?(?:yr|year|annum))?/g },
  { category: 'compensation', re: /\$\s?\d+(?:\.\d+)?\s?[kK]\b(?:\s?\/\s?(?:yr|year))?/g },
  { category: 'compensation', re: /\$\s?\d{4,}(?:\.\d{2})?(?:\s?\/\s?(?:yr|year))?/g },
  { category: 'compensation', re: /\b\d{1,3}(?:,\d{3})+\s?USD\b/g },
  { category: 'compensation', re: /(?<=\b(?:salary|compensation|base pay|bonus|equity)(?:\s+of)?\s{1,3})\d{5,7}\b/gi },
  { category: 'employee_id', re: /\b(?:EMP|EID)-\d{3,5}\b/g },
  {
    category: 'address',
    re: new RegExp(`\\b\\d{1,5}\\s+(?:[A-Z][a-z]+\\s+){1,3}${STREET}\\b\\.?(?:,?\\s+(?:Suite|Ste|Apt|Unit)\\s*[A-Za-z0-9-]+)?`, 'g'),
  },
  {
    category: 'medical',
    re: new RegExp(`\\b(?:${MEDICAL_TERMS.map((t) => t.replace(/ /g, '\\s+')).join('|')})\\b`, 'gi'),
  },
];

const FIXED_TOKEN: Record<Category, string> = {
  email: 'EMP_EMAIL',
  employee_id: 'EMP_ID',
  ssn: '[SSN_REDACTED]',
  phone: '[PHONE_REDACTED]',
  compensation: '[COMP_REDACTED]',
  address: '[ADDR_REDACTED]',
  medical: '[MED_REDACTED]',
};

interface Hit {
  category: Category;
  start: number;
  end: number;
  original: string;
}

function detect(text: string): Hit[] {
  const hits: Hit[] = [];
  for (const { category, re } of DETECTORS) {
    re.lastIndex = 0;
    for (const m of text.matchAll(re)) {
      if (m.index === undefined || !m[0].trim()) continue;
      hits.push({ category, start: m.index, end: m.index + m[0].length, original: m[0] });
    }
  }
  // Earliest start wins; on ties the longer span wins; drop overlaps.
  hits.sort((a, b) => a.start - b.start || b.end - b.start - (a.end - a.start));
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

let eventCounter = 0;

export function redact(text: string): PiiResult {
  const t0 = performance.now();
  const hits = detect(text);
  const numbered = new Map<string, string>();
  const counters: Partial<Record<Category, number>> = {};
  const tokens: PiiToken[] = [];
  const segments: DiffSegment[] = [];
  let out = '';
  let last = 0;
  for (const h of hits) {
    if (h.start > last) {
      const chunk = text.slice(last, h.start);
      segments.push({ type: 'unchanged', text: chunk });
      out += chunk;
    }
    let token = FIXED_TOKEN[h.category];
    if (h.category === 'email' || h.category === 'employee_id') {
      const key = `${h.category}:${h.original.toLowerCase()}`;
      if (!numbered.has(key)) {
        const n = (counters[h.category] ?? 0) + 1;
        counters[h.category] = n;
        numbered.set(key, `[${FIXED_TOKEN[h.category]}_${String(n).padStart(3, '0')}]`);
      }
      token = numbered.get(key)!;
    }
    tokens.push({ token, category: h.category, original: h.original, start: h.start, end: h.end });
    segments.push({ type: 'redacted', original: h.original, token, category: h.category });
    out += token;
    last = h.end;
  }
  if (last < text.length) {
    segments.push({ type: 'unchanged', text: text.slice(last) });
    out += text.slice(last);
  }
  const leaks = detect(out).length;
  eventCounter += 1;
  const digest = sha256(out);
  return {
    event_id: `pii-${digest.slice(0, 8)}-${String(eventCounter).padStart(4, '0')}`,
    raw_text: text,
    redacted_text: out,
    redaction_count: tokens.length,
    leak_check_passed: leaks === 0,
    categories_detected: Array.from(new Set(tokens.map((t) => t.category))),
    tokens,
    diff_segments: segments,
    redacted_sha256: digest,
    duration_ms: Math.max(0.1, Math.round((performance.now() - t0) * 100) / 100),
  };
}

export function containsPii(text: string): boolean {
  return detect(text).length > 0;
}
