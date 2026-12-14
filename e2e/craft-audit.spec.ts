// Craft gates: multi-viewport overflow and touch targets, axe WCAG 2.2 AA in both themes across all
// views, locked font stack, glass-only-on-chrome, motion law, anti-slop DOM checks, and screenshots.
import { existsSync, mkdirSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { boot, go, guard, ROOT, setDetailMode, setTheme, VIEW_KEYS, type Guard } from './helpers';

const VIEWPORTS = [
  { width: 360, height: 800, mobile: true },
  { width: 390, height: 844, mobile: true },
  { width: 1440, height: 900, mobile: false },
];
const SHOTS = resolve(ROOT, 'e2e', 'screenshots');
// Denylists are assembled from fragments so this file never matches the repo-wide slop grep itself.
const j = (...p: string[]) => p.join('');
const BANNED_COPY = [
  j('At a ', 'glance'), j('Static ', 'preview'), j('command ', 'center'), j('seam', 'less'), j('rob', 'ust'), j('cutting', '-edge'),
  j('lever', 'age'), j('em', 'power'), j('un', 'leash'), j('super', 'charge'), j('trans', 'form'),
];
const PULSE = j('animate', '-pulse');
const BANNED_FONTS = new RegExp([j('\\bIn', 'ter\\b'), j('DM ', 'Sans'), j('Jet', 'Brains Mono'), j('Fraun', 'ces'), j('Play', 'fair')].join('|'));

let g: Guard;
test.beforeEach(async ({ page, baseURL }) => {
  g = guard(page, baseURL!);
});
test.afterEach(async () => {
  g.assertClean();
});

async function targetViolations(page: Page, min: number) {
  return page.evaluate((minSize) => {
    const bad: string[] = [];
    const els = document.querySelectorAll<HTMLElement>('button, a[href], select, summary, input, textarea');
    for (const el of els) {
      if (el.closest('.sr-only') || el.classList.contains('sr-only') || el.classList.contains('skip-link')) continue;
      const input = el as HTMLInputElement;
      const target = el.tagName === 'INPUT' && (input.type === 'checkbox' || input.type === 'radio') ? (el.closest('label') ?? el) : el;
      const r = target.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue; // not rendered (closed popover or details)
      if (Math.round(r.width) < minSize || Math.round(r.height) < minSize) {
        bad.push(`${el.tagName.toLowerCase()}${el.dataset.testid ? `[${el.dataset.testid}]` : ''} "${(el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 30)}" ${Math.round(r.width)}x${Math.round(r.height)}`);
      }
    }
    return bad;
  }, min);
}

for (const vp of VIEWPORTS) {
  for (const theme of ['light', 'dark'] as const) {
    test(`layout, targets, and axe WCAG 2.2 AA at ${vp.width}x${vp.height} ${theme}`, async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await boot(page);
      await setTheme(page, theme);
      for (const view of VIEW_KEYS) {
        await go(page, view);
        await page.waitForTimeout(200);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        expect(overflow, `${view} horizontal overflow`).toBeLessThanOrEqual(0);
        expect(await targetViolations(page, vp.mobile ? 44 : 24), `${view} target sizes`).toEqual([]);
        const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
        const summary = axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).slice(0, 4).join(' | ')}`);
        expect(summary, `${view} axe violations`).toEqual([]);
      }
      if (vp.mobile) {
        const inputFont = await page.evaluate(() => {
          document.querySelector<HTMLButtonElement>('[data-testid=nav-pii]')!.click();
          return new Promise<string>((res) => setTimeout(() => res(getComputedStyle(document.querySelector('[data-testid=pii-input]')!).fontSize), 100));
        });
        expect(inputFont).toBe('16px');
      }
    });
  }
}

for (const [w, h] of [[1440, 900], [390, 844]] as const) {
  test(`populated states pass axe in both themes at ${w}x${h}`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await boot(page);
    await setDetailMode(page, 'more');
    await page.getByTestId('golden-cta').click();
    await expect(page.getByTestId('run-detail')).toHaveAttribute('data-status', 'pending_human_approval');
    await page.getByTestId('decision-approve').check();
    await page.getByTestId('decision-submit').click();
    await expect(page.getByTestId('decision-record')).toBeVisible();
    await go(page, 'pii');
    await page.getByTestId('load-checksum').click();
    await page.getByTestId('rule-pattern').fill('([a-z');
    await expect(page.getByTestId('rule-error')).not.toHaveText('');
    await go(page, 'mcp');
    await page.getByTestId('cell-people_ops-update_comp_band').click();
    await page.getByTestId('mcp-role').selectOption('people_ops');
    await page.getByTestId('mcp-tool').selectOption('update_comp_band');
    await page.getByTestId('mcp-run').click();
    await expect(page.getByTestId('mcp-verdict')).toHaveText('BLOCKED_WRITE_REQUIRES_HUMAN');
    for (const theme of ['light', 'dark'] as const) {
      await setTheme(page, theme);
      for (const view of VIEW_KEYS) {
        await go(page, view);
        if (view === 'ledger') {
          await page.getByTestId('tamper-test').click();
          await page.getByTestId('verify-chain').click();
          await expect(page.getByTestId('verify-result')).toBeVisible();
        }
        if (view === 'mcp') await expect(page.getByTestId('sod-alert')).toContainText('SOD-01');
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        expect(overflow, `${view} overflow`).toBeLessThanOrEqual(0);
        const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
        expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).slice(0, 4).join(' | ')}`), `${theme} ${view}`).toEqual([]);
      }
    }
  });
}

test('open popover and dialogs pass axe and keep glass on chrome only', async ({ page }) => {
  await boot(page);
  await setDetailMode(page, 'more');
  for (const theme of ['light', 'dark'] as const) {
    await setTheme(page, theme);
    await page.getByTestId('utility-trigger').click();
    const pop = page.getByTestId('utility-panel');
    await expect(pop).toBeVisible();
    expect(await pop.evaluate((el) => getComputedStyle(el).backdropFilter)).toContain('blur(20px)');
    expect(await page.getByTestId('utility-trigger').getAttribute('data-glass-morphing')).toBe('true');
    expect(await page.getByTestId('turn-strip').evaluate((el) => getComputedStyle(el).backdropFilter)).toBe('none');
    await expect(pop.locator('[data-hub-link="true"]')).toBeVisible();
    let axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag22aa']).analyze();
    expect(axe.violations.map((v) => v.id)).toEqual([]);
    await page.getByTestId('open-walkthrough').click();
    await expect(page.getByTestId('walkthrough')).toBeVisible();
    axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag22aa']).analyze();
    expect(axe.violations.map((v) => v.id)).toEqual([]);
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('walkthrough')).toBeHidden();
  }
});

test('font lock: Atkinson Hyperlegible Next body, Bricolage Grotesque headings, Source Code Pro mono', async ({ page }) => {
  await boot(page);
  await page.evaluate(() => document.fonts.ready);
  const fonts = await page.evaluate(() => ({
    body: getComputedStyle(document.body).fontFamily,
    h1: getComputedStyle(document.querySelector('h1')!).fontFamily,
    mono: getComputedStyle(document.querySelector('[data-testid=run-sanitized]')!).fontFamily,
    loaded: [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family.replace(/"/g, '')),
    all: [...new Set([...document.querySelectorAll('*')].map((el) => getComputedStyle(el).fontFamily))],
  }));
  expect(fonts.body.startsWith('"Atkinson Hyperlegible Next Variable"')).toBe(true);
  expect(fonts.h1.startsWith('"Bricolage Grotesque Variable"')).toBe(true);
  expect(fonts.mono.startsWith('"Source Code Pro Variable"')).toBe(true);
  for (const fam of ['Atkinson Hyperlegible Next Variable', 'Bricolage Grotesque Variable', 'Source Code Pro Variable']) expect(fonts.loaded).toContain(fam);
  for (const f of fonts.all) {
    expect(f).not.toMatch(BANNED_FONTS);
    expect(f.split(',').map((x) => x.trim())).not.toContain('serif');
  }
  const bodySize = await page.evaluate(() => parseFloat(getComputedStyle(document.body).fontSize));
  expect(bodySize).toBeGreaterThanOrEqual(14.5);
  expect(bodySize).toBeLessThanOrEqual(15);
  await setDetailMode(page, 'more');
  const monoSize = await page.evaluate(() => getComputedStyle(document.querySelector('.token')!).fontSize);
  expect(monoSize).toBe('12.5px');
});

test('anti-slop DOM, glass boundary, focus ring, and motion law', async ({ page }) => {
  await boot(page);
  for (const view of VIEW_KEYS) {
    await go(page, view);
    const text = await page.locator('body').innerText();
    for (const banned of BANNED_COPY) {
      expect(text.toLowerCase()).not.toContain(banned.toLowerCase());
    }
    expect(text).not.toMatch(/[\u2014\u2013]/);
    expect(await page.locator(`[class*="${PULSE}"]`).count()).toBe(0);
    // Glass only on the Turn Strip: never behind prose, tables, forms, logs, or the grid.
    const glassy = await page.evaluate(() => {
      const hits: string[] = [];
      const reading = document.querySelectorAll('main p, main table, main form, main textarea, main pre, main dl, main ol, main ul, [role=grid], .viewer, aside, footer');
      for (const el of reading) {
        let node: Element | null = el;
        while (node && node !== document.documentElement) {
          const bf = getComputedStyle(node).backdropFilter;
          if (bf && bf !== 'none') hits.push(`${el.tagName} under ${node.className}`);
          node = node.parentElement;
        }
      }
      return hits;
    });
    expect(glassy).toEqual([]);
  }
  // Top Turn Bar is opaque matte (zero glass-on-glass); only the floating popover carries backdrop-filter.
  expect(await page.getByTestId('turn-strip').evaluate((el) => getComputedStyle(el).backdropFilter)).toBe('none');
  expect(await page.locator('h1, h2, h3').evaluateAll((els) => els.filter((e) => /^\s*\d+\s*[\u2014-]/.test(e.textContent ?? '')).length)).toBe(0);
  // Instant view switching: the view swaps without any running animation.
  await go(page, 'pii');
  expect(await page.getByTestId('view-pii').evaluate((el) => el.getAnimations({ subtree: true }).length)).toBe(0);
  expect(await page.getByTestId('view-pii').evaluate((el) => getComputedStyle(el).opacity)).toBe('1');
  // Focus ring.
  await page.keyboard.press('Tab');
  const outline = await page.evaluate(() => {
    const el = document.activeElement as HTMLElement;
    const cs = getComputedStyle(el);
    return `${cs.outlineStyle} ${cs.outlineWidth}`;
  });
  expect(outline).toBe('solid 2px');
  // Interruptible 150ms hover transitions, killed under reduced motion.
  const dur = await page.getByTestId('nav-mcp').evaluate((el) => getComputedStyle(el).transitionDuration);
  expect(dur.split(',')[0].trim()).toBe('0.15s');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const reduced = await page.getByTestId('nav-mcp').evaluate((el) => getComputedStyle(el).transitionDuration);
  expect(reduced.split(',')[0].trim()).toBe('0s');
  await page.emulateMedia({ reducedMotion: 'no-preference', contrast: 'more' });
  await setDetailMode(page, 'more');
  await page.getByTestId('utility-trigger').click();
  await expect(page.getByTestId('utility-panel')).toBeVisible();
  expect(await page.getByTestId('utility-panel').evaluate((el) => getComputedStyle(el).backdropFilter)).toBe('none');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('utility-panel')).toBeHidden();
  await expect(page.getByTestId('utility-trigger')).toBeFocused();
});

test('captures the 3-zone spine screenshots and checks the architecture PNGs', async ({ page }) => {
  mkdirSync(SHOTS, { recursive: true });
  const shots: [number, number, 'light' | 'dark', string][] = [
    [1440, 900, 'light', '1440x900-light.png'],
    [1440, 900, 'dark', '1440x900-dark.png'],
    [390, 844, 'light', '390x844-light.png'],
  ];
  for (const [w, h, theme, name] of shots) {
    await page.setViewportSize({ width: w, height: h });
    // Reproducible tokens keep the checked-in screenshots stable.
    await boot(page, '/console?seed=20261207');
    await setTheme(page, theme);
    await page.evaluate(() => document.fonts.ready);
    await page.mouse.move(w - 2, h - 2);
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.waitForTimeout(250);
    await page.screenshot({ path: resolve(SHOTS, name) });
    expect(statSync(resolve(SHOTS, name)).size).toBeGreaterThan(20_000);
  }
  for (const f of ['docs/arch-light.png', 'docs/arch-dark.png']) {
    const p = resolve(ROOT, f);
    expect(existsSync(p), f).toBe(true);
    expect(statSync(p).size, f).toBeLessThan(1_000_000);
  }
});
