import { deriveWorkspaceKey, isDeterministicSeedMode, utf8 } from '@gf-engine/crypto';
import { DEFAULT_POLICY, scanText, TOKEN_PREFIX } from '@gf-engine/pii-core';

export const NOTE_LIMIT = 1800;
export const TOKEN = new RegExp(`(?:${Object.values(TOKEN_PREFIX).join('|')})_[A-Z2-7]{12}`, 'g');

type KeyMode = 'seed' | 'random';
const keyCache = new Map<KeyMode, Promise<CryptoKey>>();

function workspaceKey(): Promise<CryptoKey> {
  const deterministic = isDeterministicSeedMode();
  const mode: KeyMode = deterministic ? 'seed' : 'random';
  const cached = keyCache.get(mode);
  if (cached) return cached;
  const pending = deriveWorkspaceKey({ deterministic }).catch((err) => {
    keyCache.delete(mode);
    throw err;
  });
  keyCache.set(mode, pending);
  return pending;
}

export async function scanNote(text: string) {
  const key = await workspaceKey();
  const result = await scanText(text, DEFAULT_POLICY, [], async message =>
    new Uint8Array(await crypto.subtle.sign('HMAC', key, utf8(message))),
  );
  if (result.leaks || result.rule_errors.length) throw new Error('Scan failed the second pass');
  return result;
}
