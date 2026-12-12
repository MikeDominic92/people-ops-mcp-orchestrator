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
      const output = page.getByTestId('mirror-output');
      await expect(output).toHaveText(/^Check this record: SSN_[A-Z2-7]{12}$/);
      await expect(output).not.toContainText('SSN_SF67TZMVZW6Y');
      const verdict = page.getByTestId('mirror-verdict');
      await expect(verdict).toHaveAttribute('data-pending', 'false');
      await expect(verdict).toContainText('1 field masked');
      await expect(verdict).toContainText('0 leaks after re-scan');
    });
  }
}

test('mirror joins repeated values within a session and isolates fresh contexts from the public seed', async ({ page, browser, baseURL }) => {
  const other = await browser.newContext({ baseURL });
  const secondPage = await other.newPage();
  const secondGuard = guard(secondPage, baseURL!);
  async function token(tab: Page, path: string) {
    await boot(tab, path);
    const input = tab.getByTestId('mirror-input');
    const output = tab.getByTestId('mirror-output');
    await input.fill('123-45-6789');
    await expect(output).toHaveText(/^SSN_[A-Z2-7]{12}$/);
    const first = await output.innerText();
    await input.fill('Again 123-45-6789 and 123-45-6789.');
    await expect(output).toHaveText('Again ' + first + ' and ' + first + '.');
    return first;
  }
  try {
    const a = await token(page, '/');
    const b = await token(secondPage, '/');
    const seed = await token(page, '/?seed=20261207');
    expect(seed).toBe('SSN_SF67TZMVZW6Y');
    expect(new Set([a, b, seed]).size).toBe(3);
    secondGuard.assertClean();
  } finally {
    await other.close();
  }
});

test('landing scorecard covers all 10 numeric eval claims exactly once', async ({ page }) => {
  await boot(page, '/');
  const claims = readJson<Record<string, unknown>>('claims.json');
  const expected = Object.entries(claims).filter(([key, value]) => key !== 'seed' && typeof value === 'number')
    .map(([key, value]) => [key, String(value)]);
  expect(expected).toHaveLength(10);
  const card = page.locator('#scorecard');
  await expect(card.getByRole('heading')).toHaveText('Verified Security Benchmark (50 Cases)');
  await expect(card).not.toContainText(String(claims.seed));
  await expect(card.locator(':scope > dl dd')).toHaveText(['50/50', '100%', '100%', '0%', '100%']);
  await page.getByText('More test results', { exact: true }).click();
  await expect(card.locator('details dd')).toHaveText(['0%', '100%', '100%', '0.9287']);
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
  const mode = () => video.evaluate((v: HTMLVideoElement) => v.textTracks[0].mode);
  const caption = inline.getByTestId('pitch-caption');
  const toggle = inline.getByRole('button', { name: 'Captions' });
  await expect.poll(mode).toBe('hidden');
  await video.evaluate((v: HTMLVideoElement) => { v.currentTime = 6; });
  await expect(caption).toContainText('SSNs, cards, IBANs, pay figures, contact details, and configured ADA or medical terms');
  expect((await caption.boundingBox())!.y).toBeGreaterThanOrEqual(await video.evaluate(v => v.getBoundingClientRect().bottom));
  await toggle.click();
  await expect.poll(mode).toBe('disabled');
  await expect(caption).toBeHidden();
  await toggle.click();
  await expect.poll(mode).toBe('hidden');
  await expect(caption).toContainText('before AI sees a word');
  const chapters = inline.getByRole('group', { name: 'Chapters' }).getByRole('button');
  const starts = [0, 3.3, 12.2, 16.3, 19.8, 25.4];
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
  await expect(transcript).toContainText('GuardFlow keeps HR AI safe with human oversight.');
  const allCues = await video.evaluate((v: HTMLVideoElement) =>
    Array.from(v.textTracks[0].cues ?? [], cue => (cue as VTTCue).text).join(' '));
  await expect(transcript).toHaveText(allCues);

  const watch = page.getByRole('button', { name: 'Watch 30s pitch' });
  await watch.click();
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('video')).toHaveJSProperty('paused', false);
  await expect(dialog.getByTestId('pitch-caption')).toContainText('GuardFlow keeps HR AI safe with human oversight.');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(page.locator('dialog video')).toHaveJSProperty('paused', true);
  await expect(watch).toBeFocused();
});

test('landing footer links to the repository and portfolio', async ({ page }) => {
  await boot(page, '/');
  const footer = page.getByRole('contentinfo');
  for (const [name, href] of [
    ['GitHub', 'https://github.com/MikeDominic92/people-ops-mcp-orchestrator'],
    ['Portfolio Hub', 'https://mikedominic-portfolio-26.netlify.app'],
  ]) {
    const link = footer.getByRole('link', { name });
    await expect(link).toHaveAttribute('href', href);
    await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  }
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
    await expect(page.getByTestId('utility-panel').locator('a')).toHaveAttribute('href', 'https://mikedominic-portfolio-26.netlify.app');
    expect(downloads).toEqual([]);
  });
}
