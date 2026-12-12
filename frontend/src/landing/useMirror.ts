import { useEffect, useState } from 'react';
import { deriveWorkspaceKey, utf8 } from '../engine/crypto';
import { DEFAULT_POLICY, scanText, type CoreScan } from '../engine/pii-core';
import type { CustomRule } from '../engine/types';

// The standard medical detector covers ADA accommodations. The pitch also uses
// the shorthand "ADA leave", so include it in both detection and the leak check.
const rules: CustomRule[] = [{
  id: 'ada-leave', name: 'MED', pattern: String.raw`\b[Aa][Dd][Aa]\s+[Ll][Ee][Aa][Vv][Ee]\b`, enabled: true,
}];

let key: Promise<CryptoKey> | undefined;

async function scanNote(text: string) {
  const workspaceKey = await (key ??= deriveWorkspaceKey());
  const result = await scanText(text, DEFAULT_POLICY, rules, async (message) =>
    new Uint8Array(await crypto.subtle.sign('HMAC', workspaceKey, utf8(message))));
  for (const field of [...result.spans, ...result.withheld]) {
    if (field.rule === 'MED') field.kind = 'medical';
  }
  return result;
}

export function useMirror(text: string) {
  const [result, setResult] = useState<{ text: string; scan: CoreScan | null }>();
  useEffect(() => {
    let current = true;
    scanNote(text).then(
      (scan) => { if (current) setResult({ text, scan }); },
      () => { if (current) setResult({ text, scan: null }); },
    );
    return () => { current = false; };
  }, [text]);

  // Never present an earlier note's verdict while its replacement is being signed.
  return result?.text === text ? result.scan : undefined;
}
