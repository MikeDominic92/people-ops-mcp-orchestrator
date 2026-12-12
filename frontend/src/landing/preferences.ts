// Shared route preferences and profiles. Keep the console's full case history out of the overview.
import profilesJson from '../data/profiles.json';
import { SEED } from '../engine/crypto';
import { DEFAULT_POLICY } from '../engine/pii-core';
import type { DetectorKey, Policy, Profile } from '../engine/types';

export const PROFILES = profilesJson as unknown as Profile[];
export const DEFAULT_PROFILE = 'deepgram-people-ai-ops';

export const LS_KEY = 'guardflow:v1:state';

export interface Prefs {
  v: 1;
  seed: number;
  theme: 'light' | 'dark';
  profile: string;
  policy: Policy;
}

export function defaultPrefs(): Prefs {
  return { v: 1, seed: SEED, theme: 'light', profile: DEFAULT_PROFILE, policy: { ...DEFAULT_POLICY } };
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
