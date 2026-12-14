import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, type Page } from '@playwright/test';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const SEED_STATUS = '3 waiting on you · 1 waiting on requester · 2 waiting on Finance · 1 blocked (SSN & salary withheld from AI)';
export const FOOTER =
  'Runs locally in your browser · synthetic seed 20261207 · state persists in this browser profile until reset or evicted · full FastAPI + PostgreSQL 16 stack in repo.';
export const PROFILE_IDS = [
  'deepgram-people-ai-ops',
  'zscaler-security-workflow-ai',
  'gitlab-enterprise-ai-ops',
  'motus-revops-automation',
  'honeycomb-ai-ops-handoffs',
];
export const VIEW_KEYS = ['workflows', 'pii', 'mcp', 'ledger', 'architecture'] as const;

export const readJson = <T = unknown>(rel: string): T => JSON.parse(readFileSync(resolve(ROOT, rel), 'utf8')) as T;

export interface Guard {
  errors: string[];
  external: string[];
  failed: string[];
  assertClean: () => void;
}

/**
 * Fails the test on any console error, page error, non-same-origin request, or HTTP status >= 400.
 * The static build must never call /api/* (so zero /api/health 404s) and never leave the origin.
 */
export function guard(page: Page, baseURL: string): Guard {
  const origin = new URL(baseURL).origin;
  const g: Guard = {
    errors: [],
    external: [],
    failed: [],
    assertClean() {
      expect(g.errors, 'console/page errors').toEqual([]);
      expect(g.external, 'non-same-origin requests').toEqual([]);
      expect(g.failed, 'HTTP >= 400 responses').toEqual([]);
    },
  };
  page.on('console', (m) => {
    if (m.type() === 'error') g.errors.push(m.text());
  });
  page.on('pageerror', (e) => g.errors.push(`pageerror: ${e.message}`));
  page.on('request', (r) => {
    const url = r.url();
    if (url.startsWith('data:') || url.startsWith('blob:')) return;
    if (new URL(url).origin !== origin) g.external.push(url);
    if (new URL(url).pathname.startsWith('/api/')) g.external.push(`api call in static build: ${url}`);
  });
  page.on('response', (r) => {
    if (r.status() >= 400) g.failed.push(`${r.status()} ${r.url()}`);
  });
  page.on('requestfailed', (r) => {
    const error = r.failure()?.errorText;
    // Seeking or closing the player can cancel an in-flight media range.
    if (r.resourceType() === 'media' && error === 'net::ERR_ABORTED') return;
    g.failed.push(`${error} ${r.url()}`);
  });
  return g;
}

export async function boot(page: Page, path = '/console') {
  await page.goto(path);
  const shell = new URL(page.url()).pathname === '/' ? 'landing-page' : 'app-shell';
  await expect(page.getByTestId(shell)).toHaveAttribute('data-ready', 'true', { timeout: 20_000 });
}

export async function setTheme(page: Page, theme: 'light' | 'dark') {
  const current = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
  if (current !== theme) await page.getByTestId('theme-toggle').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
}

export async function setDetailMode(page: Page, mode: 'less' | 'more') {
  const btn = page.getByTestId(`detail-mode-${mode}`);
  if ((await btn.getAttribute('aria-pressed')) !== 'true') await btn.click();
  await expect(btn).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('app-shell')).toHaveAttribute('data-detail-mode', mode);
}

export async function go(page: Page, view: (typeof VIEW_KEYS)[number]) {
  await page.getByTestId(`nav-${view}`).click();
  await expect(page.getByTestId(`view-${view}`)).toBeVisible();
}

export function scanKey(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `${text.length}:${h.toString(16)}`;
}

/** Wait until the debounced worker scan has answered for exactly the text now in the input. */
export async function settled(page: Page, verdict = 'pii-verdict', input = 'pii-input') {
  const value = await page.getByTestId(input).inputValue();
  await expect(page.getByTestId(verdict)).toHaveAttribute('data-scan-key', scanKey(value));
  await expect(page.getByTestId(verdict)).toHaveAttribute('data-pending', 'false');
}

export async function openUtility(page: Page) {
  const trigger = page.getByTestId('utility-trigger');
  if ((await trigger.count()) === 0) await setDetailMode(page, 'more');
  if ((await trigger.getAttribute('aria-expanded')) !== 'true') await trigger.click();
  await expect(page.getByTestId('utility-panel')).toBeVisible();
}
