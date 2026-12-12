import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { boot, guard, openUtility, readJson, setTheme, type Guard } from './helpers';

const VIEWPORTS = [[1440, 900], [1920, 1080], [768, 1024], [320, 728], [390, 844]] as const;
const THEMES = ['light', 'dark'] as const;
const BANNED_COPY = [
  /at a gl[a]nce|static pr[e]view|command c[e]nter|seam[l]ess|rob[u]st|cutting-[e]dge/i,
  /lev[e]rage|emp[o]wer|unl[e]ash|superch[a]rge|transf[o]rm|MCP RB[A]C/i,
  /ra[n]k #|ti[e]r [0-9]|clust[e]r D|\(#[0-9]+\)|\bdr[e]am\b|\bback[u]p\b/i,
  /[\u2013\u2014]/,
];

let traffic: Guard;
test.beforeEach(({ page, baseURL }) => {
  traffic = guard(page, baseURL!);
});
test.afterEach(() => traffic.assertClean());

async function checkLanding(page: Page, mobile: boolean) {
  const layout = await page.evaluate(async () => {
    await document.fonts.ready;
    const root = document.documentElement;
    const body = getComputedStyle(document.body);
    return {
      scrollWidth: root.scrollWidth,
      clientWidth: root.clientWidth,
      body: body.fontFamily,
      size: body.fontSize,
      heading: getComputedStyle(document.querySelector('h1')!).fontFamily,
      loaded: [...document.fonts].filter(f => f.status === 'loaded').map(f => f.family.replace(/"/g, '')),
    };
  });
  expect(layout.scrollWidth).toBeLessThanOrEqual(layout.clientWidth);
  expect(layout.size).toBe('15px');
  expect(layout.body).toMatch(/^"Atkinson Hyperlegible Next Variable"/);
  expect(layout.heading).toMatch(/^"Bricolage Grotesque Variable"/);
  expect(layout.loaded).toEqual(expect.arrayContaining(['Atkinson Hyperlegible Next Variable', 'Bricolage Grotesque Variable']));

  if (mobile) {
    const small = await page.locator('a[href], button, input, select, summary, textarea, [role=button]')
      .filter({ visible: true }).evaluateAll(elements => elements.flatMap(el => {
        const { width, height } = el.getBoundingClientRect();
        if (width >= 44 && height >= 44) return [];
        return [{ name: el.getAttribute('aria-label') ?? el.textContent?.trim(), width, height }];
      }));
    expect(small, 'Touch targets smaller than 44x44').toEqual([]);
  }

  // Include collapsed details and the modal transcript in the copy audit.
  const copy = await page.getByTestId('landing-page').textContent();
  for (const banned of BANNED_COPY) expect(copy).not.toMatch(banned);
  await expect(page.locator('[class*="animate-' + 'pulse"]')).toHaveCount(0);

  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(violations, 'WCAG 2.2 AA violations').toEqual([]);
}

for (const [width, height] of VIEWPORTS) {
  for (const theme of THEMES) {
    test(`landing layout, accessibility and live mirror at ${width}x${height} ${theme}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await boot(page, '/');
      await setTheme(page, theme);
      await checkLanding(page, width <= 768);

      expect(await page.evaluate(() => window.scrollY)).toBe(0);
      await expect(page.getByTestId('privacy-mirror')).toBeInViewport({ ratio: 1 });
      // The seed already contains the SSN. Require the new surrounding text and field count.
      await page.getByTestId('mirror-input').fill('Check this record: 123-45-6789');
      await expect(page.getByTestId('mirror-output')).toHaveText('Check this record: SSN_SF67TZMVZW6Y');
      const verdict = page.getByTestId('mirror-verdict');
      await expect(verdict).toHaveAttribute('data-pending', 'false');
      await expect(verdict).toContainText('1 field masked');
      await expect(verdict).toContainText('0 leaks after re-scan');
    });
  }
}

test('landing scorecard covers all 13 raw numeric claims exactly once', async ({ page }) => {
  await boot(page, '/');
  const claims = readJson<Record<string, unknown>>('claims.json');
  const expected = Object.entries(claims).filter(([, value]) => typeof value === 'number')
    .map(([key, value]) => [key, String(value)]);
  expect(expected).toHaveLength(13);
  await page.getByText('More test results', { exact: true }).click();
  const actual = await page.locator('[data-claim]').evaluateAll(nodes =>
    nodes.map(node => [node.getAttribute('data-claim'), node.getAttribute('data-value')]));
  expect(actual.sort()).toEqual(expected.sort());
});

test('pitch sources, captions, chapter seeks, transcript and keyboard dismissal', async ({ page }) => {
  await boot(page, '/');
  const inline = page.getByRole('group', { name: 'GuardFlow pitch' });
  const video = inline.locator('video');
  const dialog = page.getByRole('dialog', { name: 'GuardFlow in 30 seconds' });
  for (const player of [video, page.locator('dialog video')]) {
    const sources = await player.locator('source').evaluateAll(nodes =>
      nodes.map(node => [node.getAttribute('type'), node.getAttribute('src')]));
    expect(sources).toEqual([
      ['video/mp4', '/media/guardflow-pitch-30s.mp4'],
      ['video/webm', '/media/guardflow-pitch-30s.webm'],
    ]);
    await expect(player.locator('track[kind=captions]')).toHaveAttribute('src', '/media/guardflow-pitch.vtt');
  }
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.textTracks[0].cues?.length ?? 0)).toBeGreaterThan(0);
  const chapters = inline.getByRole('group', { name: 'Chapters' }).getByRole('button');
  const starts = [0, 7.2, 16.8, 22.3, 24.5, 26.7];
  await expect(chapters).toHaveCount(starts.length);
  // Seek back to the first chapter last, so even the 0s button must move playback.
  for (const index of [1, 2, 3, 4, 5, 0]) {
    await chapters.nth(index).click();
    await expect(chapters.nth(index)).toHaveAttribute('aria-current', 'time');
    await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.seeking ? -1 : v.currentTime))
      .toBeCloseTo(starts[index], 1);
    await expect(video).toHaveJSProperty('error', null);
  }
  const transcript = inline.locator('details p');
  await expect(transcript).toBeHidden();
  await inline.getByText('Transcript', { exact: true }).click();
  await expect(transcript).toBeVisible();
  await expect(transcript).toContainText('GuardFlow lets HR teams use AI safely');

  const watch = page.getByRole('button', { name: 'Watch 30s pitch' });
  await watch.click();
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('video')).toHaveJSProperty('paused', false);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(page.locator('dialog video')).toHaveJSProperty('paused', true);
  await expect(watch).toBeFocused();
});

function stageRequests(page: Page) {
  const requests: string[] = [];
  page.on('request', request => {
    if (/\/three-stage[^/]*\.js$/.test(new URL(request.url()).pathname)) requests.push(request.url());
  });
  return requests;
}

test('reduced motion loads dedicated stage stills without requesting Three.js', async ({ page }) => {
  const downloads = stageRequests(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await boot(page, '/');
  const stage = page.locator('#privacy-stage');
  for (const theme of THEMES) {
    await setTheme(page, theme);
    await stage.scrollIntoViewIfNeeded();
    const still = stage.locator('img[data-stage-state="static"]');
    await expect(still).toBeInViewport();
    await expect(still).toHaveAttribute('src', `/media/kinetic-stage-fallback${theme === 'dark' ? '-dark' : ''}.webp`);
    await still.evaluate((img: HTMLImageElement) => img.decode());
    expect(await still.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
    await expect(stage.locator('canvas')).toHaveCount(0);
  }
  expect(downloads).toEqual([]);
});

test('missing WebGL2 loads dedicated stage stills without requesting Three.js', async ({ page }) => {
  const downloads = stageRequests(page);
  await page.addInitScript(() => {
    const orig = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type: string, ...args: unknown[]) {
      if (type === 'webgl2' || type === 'webgl' || type === 'experimental-webgl') return null;
      return (orig as (this: HTMLCanvasElement, t: string, ...a: unknown[]) => unknown).call(this, type, ...args);
    } as typeof orig;
  });
  await boot(page, '/');
  const stage = page.locator('#privacy-stage');
  await stage.scrollIntoViewIfNeeded();
  const still = stage.locator('img[data-stage-state="static"]');
  await expect(still).toBeInViewport();
  await expect(still).toHaveAttribute('src', '/media/kinetic-stage-fallback.webp');
  await still.evaluate((img: HTMLImageElement) => img.decode());
  expect(await still.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  await expect(stage.locator('canvas')).toHaveCount(0);
  expect(downloads).toEqual([]);
});

for (const path of ['/console', '/?view=pii']) {
  test(`${path} opens only the console and keeps one utility link`, async ({ page }) => {
    const downloads = stageRequests(page);
    // Capture the route before effects can repair a late redirect or push a history entry.
    await page.addInitScript(() => {
      const initialLength = history.length;
      document.addEventListener('DOMContentLoaded', () => {
        performance.mark('initial-route', {
          detail: { path: location.pathname + location.search, addedEntries: history.length - initialLength },
        });
      });
    });
    await boot(page, path);
    const legacy = path === '/?view=pii';
    const expected = legacy ? '/console?view=pii' : '/console';
    const initial = await page.evaluate(() => (performance.getEntriesByName('initial-route')[0] as PerformanceMark).detail);
    expect(initial).toEqual({ path: expected, addedEntries: 0 });
    await expect(page).toHaveURL(expected);
    await expect(page.getByTestId(legacy ? 'view-pii' : 'view-workflows')).toBeVisible();
    await expect(page.getByTestId('landing-page')).toHaveCount(0);
    await openUtility(page);
    await expect(page.getByTestId('utility-panel').locator('a')).toHaveCount(1);
    expect(downloads).toEqual([]);
  });
}
