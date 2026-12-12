// IndexedDB tier (idb@8.0.4). Every write that touches the receipt chain uses a
// { durability: 'strict' } transaction so the entry is flushed before the UI reports success.
import { deleteDB, openDB, type DBSchema, type IDBPDatabase, type IDBPTransaction } from 'idb';
import type { CellOverride, CustomRule, Invocation, Receipt, WorkflowRun } from './types';

export const DB_NAME = 'guardflow-ledger-v1';
export const DB_VERSION = 1;

export interface RbacRow {
  key: string;
  state: CellOverride;
}

export interface KeyRow {
  name: string;
  key: CryptoKey;
  mode?: 'random' | 'seed';
  publicJwk?: JsonWebKey;
  algorithm?: string;
}

export interface MetaRow {
  key: string;
  value: unknown;
}

export interface GuardflowDB extends DBSchema {
  receipts: { key: number; value: Receipt };
  workflows: { key: string; value: WorkflowRun };
  invocations: { key: string; value: Invocation };
  rbac: { key: string; value: RbacRow };
  rules: { key: string; value: CustomRule };
  keys: { key: string; value: KeyRow };
  meta: { key: string; value: MetaRow };
}

export type DB = IDBPDatabase<GuardflowDB>;
export const STORES = ['receipts', 'workflows', 'invocations', 'rbac', 'rules', 'keys', 'meta'] as const;
export type StoreName = (typeof STORES)[number];
export type RwTx = IDBPTransaction<GuardflowDB, StoreName[], 'readwrite'>;
export const DATA_STORES = ['receipts', 'workflows', 'invocations', 'rbac', 'rules', 'meta'] as const;

export function openLedger(onVersionChange: () => void): Promise<DB> {
  return openDB<GuardflowDB>(DB_NAME, DB_VERSION, {
    upgrade(db) {
      db.createObjectStore('receipts', { keyPath: 'seq' });
      db.createObjectStore('workflows', { keyPath: 'id' });
      db.createObjectStore('invocations', { keyPath: 'id' });
      db.createObjectStore('rbac', { keyPath: 'key' });
      db.createObjectStore('rules', { keyPath: 'id' });
      db.createObjectStore('keys', { keyPath: 'name' });
      db.createObjectStore('meta', { keyPath: 'key' });
    },
    blocking() {
      onVersionChange();
    },
    terminated() {
      onVersionChange();
    },
  });
}

export function dropLedger(): Promise<void> {
  return deleteDB(DB_NAME);
}
