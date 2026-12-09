import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';

// Visual craft audit: captures the qa-craft PNG set and writes qa-craft/audit.json with
// console errors, horizontal overflow, right-edge clipped header controls, and mobile
// touch targets below 44px. Every count must be 0.

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(HERE, process.env.QA_CRAFT_DIR || '../qa-craft');
const BASE = process.env.BASE_URL || 'http://127.0.0.1:8000';
const TABS = ['workflows', 'pii', 'mcp', 'ledger', 'architecture'] as const;

const SHOTS = [
  { file: '1440x900-light-workflows.png', width: 1440, height: 900, theme: 'light', tab: 'workflows', mobile: false },
  { file: '1440x900-dark-workflows.png', width: 1440, height: 900, theme: 'dark', tab: 'workflows', mobile: false },
  { file: '1440x900-light-pii.png', width: 1440, height: 900, theme: 'light', tab: 'pii', mobile: false },
  { file: '390x844-light-workflows.png', width: 390, height: 844, theme: 'light', tab: 'workflows', mobile: true },
  { file: '390x844-dark-workflows.png', width: 390, height: 844, theme: 'dark', tab: 'workflows', mobile: true },
] as const;

interface ShotAudit {
  file: string;
  viewport: string;
  theme: string;
  tab: string;
  engine_mode: string;
  console_errors: string[];
  horizontal_overflow: { tab: string; scroll: number; client: number }[];
  clipped_header_controls: string[];
  small_touch_targets: string[];
  punctuation_dashes: string[];
}

const results: ShotAudit[] = [];

async function headerClipped(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const bad: string[] = [];
    const header = document.querySelector('[data-testid="top-bar"]');
    if (!header) return ['top-bar missing'];
    for (const el of header.querySelectorAll<HTMLElement>('button, select, a, [role="tab"], input')) {
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      if (r.width === 0 || r.height === 0 || cs.display === 'none' || cs.visibility === 'hidden') continue;
      if (r.right > vw + 0.5 || r.left < -0.5 || el.scrollWidth > el.clientWidth + 1) {
        bad.push(`${el.tagName.toLowerCase()}[${el.getAttribute('data-testid') ?? el.textContent?.trim().slice(0, 24)}] left=${r.left.toFixed(1)} right=${r.right.toFixed(1)} vw=${vw}`);
      }
    }
    return bad;
  });
}

/** Visible copy (rendered text plus placeholders and labels) must not use em/en dashes or spaced hyphens. */
async function dashes(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const re = /[\u2014\u2013]| - /;
    const hits: string[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const el = n.parentElement;
      if (!el || el.closest('textarea, script, style, svg [aria-hidden]')) continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      const t = n.textContent ?? '';
      if (re.test(t)) hits.push(t.trim().slice(0, 80));
    }
    for (const el of document.querySelectorAll<HTMLElement>('[placeholder], [aria-label], [title]')) {
      for (const a of ['placeholder', 'aria-label', 'title']) {
        const v = el.getAttribute(a);
        if (v && re.test(v)) hits.push(`${a}: ${v.slice(0, 80)}`);
      }
    }
    return hits;
  });
}

async function smallTargets(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const bad: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>('button, a[href], [role="tab"], [role="radio"], select, input, textarea')) {
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      if (r.width === 0 || r.height === 0 || cs.visibility === 'hidden' || cs.display === 'none') continue;
      if (el.classList.contains('sr-only') || el.closest('.sr-only')) continue;
      // Native checkboxes sit inside a full-row 44px label, which is the real hit target.
      if (el instanceof HTMLInputElement && el.type === 'checkbox') {
        const lab = el.closest('label');
        if (lab && lab.getBoundingClientRect().height >= 43.5) continue;
      }
      if (r.width < 43.5 || r.height < 43.5) {
        bad.push(`${el.tagName.toLowerCase()}[${el.getAttribute('data-testid') ?? el.textContent?.trim().slice(0, 24)}] ${r.width.toFixed(1)}x${r.height.toFixed(1)}`);
      }
    }
    return bad;
  });
}

test.describe('qa-craft visual audit', () => {
  test.afterAll(() => {
    mkdirSync(OUT, { recursive: true });
    const totals = {
      console_errors: results.reduce((n, r) => n + r.console_errors.length, 0),
      horizontal_overflow: results.reduce((n, r) => n + r.horizontal_overflow.length, 0),
      clipped_header_controls: results.reduce((n, r) => n + r.clipped_header_controls.length, 0),
      mobile_touch_targets_below_44px: results.reduce((n, r) => n + r.small_touch_targets.length, 0),
      punctuation_dashes_in_visible_copy: results.reduce((n, r) => n + r.punctuation_dashes.length, 0),
    };
    writeFileSync(
      path.join(OUT, 'audit.json'),
      JSON.stringify(
        {
          app: 'GuardFlow',
          base_url: BASE,
          seed: 20261207,
          screenshots: results.map((r) => r.file),
          totals,
          pass: Object.values(totals).every((v) => v === 0) && results.length === SHOTS.length,
          shots: results,
        },
        null,
        2,
      ) + '\n',
    );
  });

  for (const shot of SHOTS) {
    test(`capture ${shot.file}`, async ({ browser }) => {
      const context = await browser.newContext({
        baseURL: BASE,
        viewport: { width: shot.width, height: shot.height },
        deviceScaleFactor: 1,
        isMobile: shot.mobile,
        hasTouch: shot.mobile,
      });
      const page = await context.newPage();
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
      page.on('console', (msg) => {
        if (msg.type() !== 'error') return;
        const url = msg.location()?.url ?? '';
        if (/Failed to load resource/i.test(msg.text()) && /\/api\/health/.test(url)) return;
        errors.push(`console: ${msg.text()}`);
      });
      await page.addInitScript((t) => localStorage.setItem('guardflow-theme', t), shot.theme);
      await page.goto('/');
      await expect(page.getByTestId('top-bar')).toBeVisible();
      await expect(page.getByTestId('kpi-chain')).toContainText('Verified');
      await expect(page.locator('html')).toHaveAttribute('data-theme', shot.theme);
      await page.evaluate(() => document.fonts.ready);
      // Self hosted fonts must actually load (zero CDN).
      const fontsOk = await page.evaluate(() => document.fonts.check('14px "DM Sans Variable"') && document.fonts.check('12px "JetBrains Mono Variable"'));
      expect(fontsOk).toBe(true);

      const overflow: ShotAudit['horizontal_overflow'] = [];
      const small = new Set<string>();
      const clipped = new Set<string>(await headerClipped(page));
      const dash = new Set<string>();
      // Every view is audited for overflow; mobile shots also gate touch targets per view.
      for (const tab of TABS) {
        await page.getByTestId(`tab-${tab}`).click();
        await expect(page.getByTestId(`panel-${tab}`)).toBeVisible();
        const o = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
        if (o.scroll > o.client) overflow.push({ tab, ...o });
        if (shot.mobile) for (const s of await smallTargets(page)) small.add(`${tab}: ${s}`);
        for (const c of await headerClipped(page)) clipped.add(`${tab}: ${c}`);
        for (const d of await dashes(page)) dash.add(`${tab}: ${d}`);
      }
      if (shot.mobile) {
        await page.getByTestId('sandbox-trigger').click();
        await expect(page.getByTestId('sandbox-popover')).toBeVisible();
        await expect(page.getByTestId('sandbox-popover')).not.toHaveAttribute('data-starting-style', /.*/);
        await page.waitForTimeout(300);
        for (const s of await smallTargets(page)) small.add(`sandbox: ${s}`);
        await page.keyboard.press('Escape');
        await expect(page.getByTestId('sandbox-popover')).toBeHidden();
      }

      await page.getByTestId(`tab-${shot.tab}`).click();
      await expect(page.getByTestId(`panel-${shot.tab}`)).toBeVisible();
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.mouse.move(0, shot.height - 1);
      await page.waitForTimeout(250);
      mkdirSync(OUT, { recursive: true });
      await page.screenshot({ path: path.join(OUT, shot.file), animations: 'disabled' });

      const engine = (await page.getByTestId('engine-mode').getAttribute('data-mode')) ?? 'unknown';
      const audit: ShotAudit = {
        file: shot.file,
        viewport: `${shot.width}x${shot.height}`,
        theme: shot.theme,
        tab: shot.tab,
        engine_mode: engine,
        console_errors: errors,
        horizontal_overflow: overflow,
        clipped_header_controls: [...clipped],
        small_touch_targets: [...small],
        punctuation_dashes: [...dash],
      };
      results.push(audit);
      await context.close();

      expect(audit.console_errors, 'console errors').toEqual([]);
      expect(audit.horizontal_overflow, 'horizontal overflow').toEqual([]);
      expect(audit.clipped_header_controls, 'clipped header controls').toEqual([]);
      expect(audit.small_touch_targets, 'touch targets < 44px').toEqual([]);
      expect(audit.punctuation_dashes, 'punctuation dashes in visible copy').toEqual([]);
    });
  }
});
