// Tamper-evident receipt chain.
//   entry_n.hash = SHA256(prev_hash_32B || UTF8(JCS({seq, ts, actor, action, payload})))
// with a genesis prev_hash of 64 zero hex characters.
import { GENESIS, fromHex, jcs, toHex, utf8 } from './crypto';
import type { Receipt } from './types';

export async function entryHash(prevHash: string, body: Pick<Receipt, 'seq' | 'ts' | 'actor' | 'action' | 'payload'>): Promise<string> {
  const prev = fromHex(prevHash);
  if (prev.length !== 32) throw new Error('prev_hash must be 32 bytes');
  const msg = utf8(jcs({ seq: body.seq, ts: body.ts, actor: body.actor, action: body.action, payload: body.payload }));
  const buf = new Uint8Array(32 + msg.length);
  buf.set(prev, 0);
  buf.set(msg, 32);
  return toHex(await crypto.subtle.digest('SHA-256', buf));
}

export async function buildReceipt(prev: Receipt | undefined, actor: string, action: string, payload: Record<string, unknown>, ts: string): Promise<Receipt> {
  const seq = (prev?.seq ?? 0) + 1;
  const prev_hash = prev?.hash ?? GENESIS;
  const hash = await entryHash(prev_hash, { seq, ts, actor, action, payload });
  return { seq, ts, actor, action, payload, prev_hash, hash };
}

export interface BrokenLink {
  seq: number;
  stored_hash: string;
  recomputed_hash: string;
  reason: 'payload_mismatch' | 'prev_link_mismatch' | 'sequence_gap';
}

export interface VerifyReport {
  valid: boolean;
  total: number;
  verified: number;
  first_broken_seq: number | null;
  head_hash: string;
  broken: BrokenLink[];
}

/** Recompute every entry from seq 1..N. Downstream entries are re-linked to the recomputed hash. */
export async function verifyChain(receipts: Receipt[]): Promise<VerifyReport> {
  const sorted = [...receipts].sort((a, b) => a.seq - b.seq);
  let prev = GENESIS;
  const broken: BrokenLink[] = [];
  let verified = 0;
  for (let i = 0; i < sorted.length; i++) {
    const r = sorted[i];
    const recomputed = await entryHash(prev, r);
    let reason: BrokenLink['reason'] | null = null;
    if (r.seq !== i + 1) reason = 'sequence_gap';
    else if (r.prev_hash !== prev) reason = 'prev_link_mismatch';
    else if (recomputed !== r.hash) reason = 'payload_mismatch';
    if (reason) broken.push({ seq: r.seq, stored_hash: r.hash, recomputed_hash: recomputed, reason });
    else if (!broken.length) verified += 1;
    prev = recomputed;
  }
  return {
    valid: broken.length === 0,
    total: sorted.length,
    verified,
    first_broken_seq: broken[0]?.seq ?? null,
    head_hash: sorted.at(-1)?.hash ?? GENESIS,
    broken,
  };
}

export interface TamperReport extends VerifyReport {
  target_seq: number;
  field: string;
  before: unknown;
  after: unknown;
}

/** Clone the chain into an in-memory sandbox, alter entry #2's payload, and run the same verifier. */
export async function simulateTamper(receipts: Receipt[], targetSeq = 2): Promise<TamperReport> {
  const sandbox: Receipt[] = structuredClone(receipts).sort((a, b) => a.seq - b.seq);
  const target = sandbox.find((r) => r.seq === targetSeq);
  if (!target) throw new Error(`Chain has fewer than ${targetSeq} entries`);
  const field = 'tampered_note';
  const before = target.payload[field];
  const after = 'payload edited after the fact';
  target.payload = { ...target.payload, [field]: after };
  const report = await verifyChain(sandbox);
  return { ...report, target_seq: targetSeq, field, before: before ?? null, after };
}
