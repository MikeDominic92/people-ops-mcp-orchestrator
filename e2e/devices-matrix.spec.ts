import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { boot, go, guard, openUtility, setDetailMode, setTheme, settled, VIEW_KEYS } from './helpers';

const VIEWPORTS = [
  [320, 728], [360, 800], [375, 812], [390, 844], [430, 932],
  [768, 1024], [1024, 768], [1440, 900], [1920, 1080],
] as const;

async function checkLayoutAndAccessibility(page: Page, state: string) {
  const { scrollWidth, innerWidth } = await page.evaluate(async () => {
    await document.fonts.ready;
    return { scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth };
  });
  expect.soft(scrollWidth, `${state} document width`).toBeLessThanOrEqual(innerWidth);

  const controls = page.getByRole('button').or(page.getByRole('link')).or(page.getByRole('tab'));
  // Some visible labels have their own font size, including aria-hidden rail text.
  const labels = controls
    .or(page.locator('.rail-short, .rail-badge, .queue-row-id, .perm-sub, .stage-title, .decision-label'))
    .filter({ visible: true });
  const smallLabels = await labels.evaluateAll((elements) => elements.flatMap((el) => {
    const fontSize = parseFloat(getComputedStyle(el).fontSize);
    if (fontSize >= 11.9) return []; // Allow subpixel rounding at 12px.
    const name = el.getAttribute('data-testid') ?? el.getAttribute('aria-label') ?? el.textContent?.trim();
    return [{ name, className: el.className, fontSize }];
  }));
  expect.soft(smallLabels, `${state} control labels smaller than 12px`).toEqual([]);

  if (innerWidth <= 768) {
    const targets = controls.or(page.getByRole('radio')).filter({ visible: true });
    const undersized = await targets.evaluateAll((elements) => elements.flatMap((el) => {
      const radio = el.matches('input[type="radio"], [role="radio"]');
      const target = radio ? el.closest('label') ?? el : el;
      const { width, height } = target.getBoundingClientRect();
      if (width >= 44 && height >= 44) return [];
      const name = el.getAttribute('data-testid') ?? el.getAttribute('aria-label') ?? target.textContent?.trim();
      return [{ name, width, height }];
    }));
    expect.soft(undersized, `${state} touch targets smaller than 44×44px`).toEqual([]);
  }

  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect.soft(violations, `${state} axe WCAG 2.2 AA violations`).toEqual([]);
}

async function checkDecisionBar(page: Page) {
  const decision = page.locator('.decision');
  const submit = decision.getByTestId('decision-submit');
  await expect(decision).toBeVisible();
  await expect(submit).toBeVisible();
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  const box = await submit.boundingBox();
  expect.soft(box!.y).toBeGreaterThanOrEqual(0);
  expect.soft(box!.y + box!.height, 'Bottom of Record decision before scrolling').toBeLessThanOrEqual(900);
  const bar = await decision.boundingBox();
  expect.soft(bar!.y + bar!.height, 'Bottom of decision bar before scrolling').toBeLessThanOrEqual(900);

  // In default Less details: plain single-line hidden summary sits cleanly above the decision bar.
  await expect(page.getByTestId('withheld-plain-summary')).toBeVisible();
  await expect(submit).toBeDisabled();

  // In More details: full "Withheld from external AI" egress cards and receipt proof still sit cleanly without overlapping .decision.
  await setDetailMode(page, 'more');
  const withheld = /\bWithheld from (?:the|external) AI\b/i;
  await expect(page.getByTestId('run-detail').getByRole('heading', { name: withheld })).toBeVisible();
  await expect(page.getByTestId('run-egress').getByRole('listitem').first()).toBeVisible();
  const moreBar = await decision.boundingBox();
  const content = page.locator('.redaction-card, .egress-card, .withheld, .diff .pane')
    .or(page.getByText(withheld))
    .filter({ visible: true });
  // The composer below the case also mentions withheld values. Only intersecting boxes overlap.
  const overlaps = await content.evaluateAll((elements, rect) => elements.flatMap((el) => {
    const { left, right, top, bottom } = el.getBoundingClientRect();
    const width = Math.min(right, rect.x + rect.width) - Math.max(left, rect.x);
    const height = Math.min(bottom, rect.y + rect.height) - Math.max(top, rect.y);
    return width > 0 && height > 0 ? [{ element: el.id || el.className, width, height }] : [];
  }), moreBar!);
  expect.soft(overlaps, 'Decision bar overlaps redaction or withheld content').toEqual([]);
  await setDetailMode(page, 'less');
}

async function checkFaults(page: Page) {
  const bar = page.getByTestId('pii-fault-bar');
  const demos = bar.getByRole('button');
  await expect(demos).toHaveCount(5);
  for (const demo of await demos.all()) {
    const name = await demo.innerText();
    await demo.click();
    await expect(bar.getByRole('button', { pressed: true })).toHaveText(name);
    await settled(page);
    await checkLayoutAndAccessibility(page, name);
  }
}

for (const [width, height] of VIEWPORTS) {
  for (const theme of ['light', 'dark'] as const) {
    test(`${width}x${height} ${theme} layout, accessibility and browser health`, async ({ page, baseURL }) => {
      const health = guard(page, baseURL!);
      // The shared guard checks HTTP errors. A network failure can have no response at all.
      const origin = new URL(baseURL!).origin;
      const failed: string[] = [];
      page.on('requestfailed', (request) => {
        if (new URL(request.url()).origin === origin) {
          failed.push(`${request.failure()?.errorText} ${request.url()}`);
        }
      });

      await page.setViewportSize({ width, height });
      await boot(page);
      await setTheme(page, theme);
      expect(await page.evaluate(() => [window.innerWidth, window.innerHeight])).toEqual([width, height]);

      // Measure the initial case before any navigation or focus change can scroll it.
      await expect(page.getByTestId('decision-form').getByRole('radio')).toHaveCount(3);
      await settled(page, 'composer-preview', 'workflow-prompt');
      await checkLayoutAndAccessibility(page, 'workflows');
      if (width === 1440 && height === 900) await checkDecisionBar(page);

      for (const view of VIEW_KEYS) {
        if (view === 'workflows') continue;
        await go(page, view);
        if (view === 'pii') await settled(page);
        await checkLayoutAndAccessibility(page, view);
        if (view === 'pii') await checkFaults(page);
      }

      await openUtility(page);
      const panel = page.getByTestId('utility-panel');
      await expect(panel.locator('a')).toHaveCount(1);
      await expect(panel.getByRole('link')).toHaveAttribute('href', 'https://mikedominic-portfolio-26.netlify.app');
      await expect(panel.getByRole('link')).toBeVisible();
      await panel.evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished)));
      await checkLayoutAndAccessibility(page, 'Lab and state');
      expect(failed, 'Failed local requests').toEqual([]);
      health.assertClean();
    });
  }
}
