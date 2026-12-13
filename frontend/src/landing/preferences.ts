// Shared route preferences and profiles. Keep the console's full case history out of the overview.
import profilesJson from '../data/profiles.json';
import { SEED } from '../engine/crypto';
import { DEFAULT_POLICY } from '../engine/pii-core';
import type { DetectorKey, Policy, Profile } from '../engine/types';

export const PROFILES = profilesJson as unknown as Profile[];
export const DEFAULT_PROFILE = 'deepgram-people-ai-ops';

export const LS_KEY = 'guardflow:v1:state';
export const HANDOFF_KEY = 'guardflow:v1:handoff';

export type HandoffTarget = 'workflows' | 'pii';
export type DetailMode = 'less' | 'more';

export interface HandoffPayload {
  text: string;
  target: HandoffTarget;
}

export interface Prefs {
  v: 1;
  seed: number;
  theme: 'light' | 'dark';
  profile: string;
  policy: Policy;
  detailMode: DetailMode;
}

export function defaultPrefs(): Prefs {
  return { v: 1, seed: SEED, theme: 'light', profile: DEFAULT_PROFILE, policy: { ...DEFAULT_POLICY }, detailMode: 'less' };
}

/** Runtime-validated read: any schema mismatch or parse error returns a clean seeded default. */
export function readPrefs(): Prefs {
  const base = defaultPrefs();
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (!raw) return base;
    const p = JSON.parse(raw) as Partial<Prefs>;
    if (!p || typeof p !== 'object' || p.v !== 1 || p.seed !== SEED) return base;
    const policy = { ...base.policy };
    if (p.policy && typeof p.policy === 'object') {
      for (const k of Object.keys(policy) as DetectorKey[]) if (typeof p.policy[k] === 'boolean') policy[k] = p.policy[k];
    }
    return {
      v: 1,
      seed: SEED,
      theme: p.theme === 'dark' ? 'dark' : 'light',
      profile: PROFILES.some((x) => x.id === p.profile) ? (p.profile as string) : DEFAULT_PROFILE,
      policy,
      detailMode: p.detailMode === 'more' ? 'more' : 'less',
    };
  } catch {
    return base;
  }
}

export function writePrefs(p: Prefs): boolean {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(p));
    return true;
  } catch {
    return false; // QuotaExceededError / SecurityError: keep running in memory
  }
}

export function writeHandoff(payload: HandoffPayload): boolean {
  try {
    sessionStorage.setItem(HANDOFF_KEY, JSON.stringify({ text: payload.text, target: payload.target }));
    return true;
  } catch {
    return false;
  }
}

export function consumeHandoff(expectedTarget?: HandoffTarget): HandoffPayload | null {
  try {
    const raw = sessionStorage.getItem(HANDOFF_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<HandoffPayload> | null;
    if (!parsed || typeof parsed !== 'object' || typeof parsed.text !== 'string' || (parsed.target !== 'workflows' && parsed.target !== 'pii')) {
      sessionStorage.removeItem(HANDOFF_KEY);
      return null;
    }
    if (expectedTarget && parsed.target !== expectedTarget) return null;
    sessionStorage.removeItem(HANDOFF_KEY);
    return { text: parsed.text, target: parsed.target };
  } catch {
    try {
      sessionStorage.removeItem(HANDOFF_KEY);
    } catch {
      /* storage blocked */
    }
    return null;
  }
}

/** Listen for cross-tab localStorage updates to guardflow:v1:state. */
export function subscribePrefsStorage(onChange: (prefs: Prefs) => void): () => void {
  if (typeof window === 'undefined') return () => undefined;
  const onStorage = (ev: StorageEvent) => {
    if (ev.key !== null && ev.key !== LS_KEY) return;
    onChange(readPrefs());
  };
  window.addEventListener('storage', onStorage);
  return () => window.removeEventListener('storage', onStorage);
}
