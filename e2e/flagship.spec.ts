import { mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SCREENSHOT_DIR = path.resolve(HERE, process.env.SCREENSHOT_DIR || '../e2e/screenshots');
const ARCH_CARD_OUT = path.resolve(HERE, process.env.ARCH_CARD_OUT || '../docs/architecture-card.png');

const PRESETS = [
  'deepgram-people-ai-ops',
  'zscaler-security-workflow-ai',
  'gitlab-enterprise-ai-ops',
  'motus-revops-automation',
  'honeycomb-ai-ops-handoffs',
] as const;

const TABS = ['workflows', 'pii', 'mcp', 'ledger', 'architecture'] as const;
const HEX64 = /[0-9a-f]{64}/;

type Theme = 'light' | 'dark';

/** Collects console errors and uncaught page errors for the whole test. */
function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() !== 'error') return;
    // In static preview hosting (no backend) the single /api/health probe may 404 before the
    // app switches to the in-browser engine. That probe is expected; anything else is a failure.
    const url = msg.location()?.url ?? '';
    if (/Failed to load resource/i.test(msg.text()) && /\/api\/health/.test(url)) return;
    errors.push(`console: ${msg.text()} @ ${url}`);
  });
  return errors;
}

async function open(page: Page, query = '', theme: Theme = 'light') {
  await page.addInitScript((t) => {
    try {
      localStorage.setItem('guardflow-theme', t);
    } catch {
      /* storage unavailable */
    }
  }, theme);
  await page.goto(`/${query}`);
  await expect(page.getByTestId('top-bar')).toBeVisible();
  // Engine and seed details live inside Sandbox & Evals; the main region carries the mode attribute.
  await expect(page.getByTestId('app-main')).toHaveAttribute('data-engine', /static|live/);
  // The quiet Policy Guardrail Ribbon replaces the old KPI card grid and loud header badges.
  await expect(page.getByTestId('guardrail-ribbon')).toBeVisible();
  await expect(page.getByTestId('kpi-chain')).toContainText('Verified');
  await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
  // Token font stacks must resolve (a broken var() chain silently falls back to serif).
  const fonts = await page.evaluate(() => [getComputedStyle(document.body).fontFamily, getComputedStyle(document.querySelector('.hash, .mono') ?? document.body).fontFamily]);
  expect(fonts[0]).toMatch(/sans-serif/);
}

async function openTab(page: Page, key: (typeof TABS)[number]) {
  await page.getByTestId(`tab-${key}`).click();
  await expect(page.getByTestId(`panel-${key}`)).toBeVisible();
}

test.describe('GuardFlow flagship', () => {
  let errors: string[] = [];

  test.beforeEach(async ({ page }) => {
    errors = watchErrors(page);
  });

  test.afterEach(async () => {
    expect(errors, `console / page errors:\n${errors.join('\n')}`).toEqual([]);
  });

  test('all 5 presets switch via UI and ?profile= query parameter', async ({ page }) => {
    await open(page);
    const names = new Set<string>();
    for (const id of PRESETS) {
      const t0 = Date.now();
      await page.getByTestId('profile-switcher').selectOption(id);
      await expect(page).toHaveURL(new RegExp(`[?&]profile=${id}`));
      await expect(page.getByTestId('profile-switcher')).toHaveValue(id);
      const name = (await page.getByTestId('profile-name').innerText()).trim();
      expect(Date.now() - t0).toBeLessThan(1000);
      names.add(name);
    }
    expect(names.size).toBe(PRESETS.length);

    for (const id of PRESETS) {
      await page.goto(`/?profile=${id}`);
      await expect(page.getByTestId('profile-switcher')).toHaveValue(id);
      await expect(page.getByTestId('profile-name')).not.toBeEmpty();
    }
  });

  test('live PII redaction strips SSN, salary and .invalid email with 0 leaks', async ({ page }) => {
    await open(page);
    await openTab(page, 'pii');
    const raw =
      'I-9 for EMP-1042 lists SSN 900-12-3456. Offer: base pay $185,000/yr. ' +
      'Loop in dana.whitfield@people.invalid; ADA ergonomic accommodation after surgery; ' +
      'courier badge to 742 Evergreen Terrace; call 555-014-8821.';
    await page.getByTestId('pii-input').fill(raw);
    const out = page.getByTestId('pii-redacted');
    await expect(out).toContainText('[SSN_REDACTED]');
    await expect(out).toContainText('[COMP_REDACTED]');
    await expect(out).toContainText(/\[EMP_EMAIL_\d{3}\]/);
    const redacted = await out.innerText();
    for (const secret of ['900-12-3456', '185,000', 'dana.whitfield', '.invalid']) {
      expect(redacted).not.toContain(secret);
    }
    await expect(page.getByTestId('pii-leak-badge')).toHaveText(/0 leaks remaining/i);
    await expect(page.getByTestId('pii-hash')).toHaveText(HEX64);
    expect(await page.getByTestId('pii-token-chip').count()).toBeGreaterThanOrEqual(3);

    // One-click preset loaders also redact cleanly.
    for (const key of ['ssn', 'salary', 'email']) {
      await page.getByTestId(`pii-load-${key}`).click();
      await expect(page.getByTestId('pii-leak-badge')).toHaveText(/0 leaks remaining/i);
    }
  });

  test('RBAC: hiring_manager is denied HRIS read; compensation write is blocked for people_ops', async ({ page }) => {
    await open(page);
    await openTab(page, 'mcp');

    await page.getByTestId('role-hiring_manager').click();
    await expect(page.getByTestId('tool-status-hris_read_onboarding_status')).toContainText(/DENIED/i);
    await page.getByTestId('invoke-hris_read_onboarding_status').click();
    await expect(page.getByTestId('inv-decision')).toContainText('DENIED');
    await expect(page.getByTestId('inv-decision')).toContainText('403');
    await expect(page.getByTestId('inv-rule')).not.toBeEmpty();
    await expect(page.getByTestId('inv-receipt-hash')).toHaveText(HEX64);
    const denyHash = await page.getByTestId('inv-receipt-hash').innerText();

    await page.getByTestId('role-people_ops').click();
    await expect(page.getByTestId('tool-status-hris_write_compensation_direct')).toContainText(/WRITE BLOCKED|DENIED/i);
    await page.getByTestId('invoke-hris_write_compensation_direct').click();
    await expect(page.getByTestId('inv-decision')).toContainText('DENIED');
    await expect(page.getByTestId('inv-receipt-hash')).toHaveText(HEX64);
    await expect(page.getByTestId('inv-receipt-hash')).not.toHaveText(denyHash);

    // Allowed path still works for the right role.
    await page.getByTestId('invoke-hris_read_onboarding_status').click();
    await expect(page.getByTestId('inv-decision')).toContainText('ALLOWED');
  });

  test('governed workflow + human approve appends a verified SHA-256 receipt', async ({ page }) => {
    await open(page);
    await page.getByTestId('load-preset').click();
    // Fresh run every time: the preset idempotency key would replay an already decided run on a reused DB.
    await page.getByTestId('composer-idem').fill('');
    await page.getByTestId('run-workflow').click();
    await expect(page.getByTestId('run-result')).toBeVisible();
    await expect(page.getByTestId('gate-approve')).toBeEnabled();
    await page.getByTestId('gate-notes').fill('Calibrated against SOP-001');
    await page.getByTestId('gate-approve').click();
    await expect(page.getByTestId('gate-status')).toHaveAttribute('data-status', /approved/i);
    const hashEl = page.getByTestId('gate-receipt-hash');
    await expect(hashEl).toHaveText(HEX64);
    const hash = (await hashEl.innerText()).trim();

    await openTab(page, 'ledger');
    await page.getByTestId('verify-chain').click();
    await expect(page.getByTestId('verify-result')).toHaveAttribute('data-valid', 'true');
    await expect(page.getByTestId('receipt-rows')).toContainText(hash);
    await expect(page.getByTestId('span-list')).toBeVisible();
    await expect(page.getByTestId('release-gate')).toBeVisible();
  });

  test('guardrail ribbon shows the four policy invariants inline, no KPI card grid', async ({ page }) => {
    await open(page);
    const ribbon = page.getByTestId('guardrail-ribbon');
    await expect(page.getByTestId('kpi-pii-recall')).toHaveText(/PII Recall\s*100%/);
    await expect(page.getByTestId('kpi-rbac')).toHaveText(/Blocked tool attempts\s*0\.00%/);
    await expect(page.getByTestId('kpi-writes')).toHaveText(/Autonomous Writes\s*0\.00%/);
    await expect(page.getByTestId('kpi-chain')).toHaveText(/Audit Chain\s*Verified/);
    const box = await ribbon.boundingBox();
    expect(box!.height, 'ribbon stays a thin single band on desktop').toBeLessThan(56);
    await expect(page.getByTestId('kpi-ribbon')).toHaveCount(0);
    // Old loud header demo controls are gone from the bar itself.
    await expect(page.getByTestId('top-bar').getByText('Reset Demo')).toHaveCount(0);
    await expect(page.getByTestId('top-bar').getByText('90s Tour')).toHaveCount(0);
  });

  test('At a glance strip explains the value, fits the role, and runs one plain-English demo', async ({ page }) => {
    await open(page, '?profile=deepgram-people-ai-ops');
    const glance = page.getByTestId('at-a-glance');
    await expect(glance).toBeVisible();
    await expect(page.getByTestId('glance-proofs').locator('li')).toHaveCount(3);
    await page.getByTestId('glance-action').click();
    await expect(page.getByTestId('panel-pii')).toBeVisible();
    await expect(page.getByTestId('glance-takeaway')).toContainText('safe placeholders');

    await page.getByTestId('profile-switcher').selectOption('zscaler-security-workflow-ai');
    await expect(page.getByTestId('glance-action')).toHaveText(/See Unsafe Pay Change Blocked/);
    await page.getByTestId('glance-action').click();
    await expect(page.getByTestId('panel-mcp')).toBeVisible();
    await expect(page.getByTestId('glance-takeaway')).toContainText('stopped and logged');

    await page.getByTestId('glance-toggle').click();
    await expect(page.getByTestId('glance-toggle')).toHaveText(/Show summary/);
    await expect(page.getByTestId('glance-solves')).toHaveCount(0);
    await page.getByTestId('glance-toggle').click();
    await expect(page.getByTestId('glance-solves')).toBeVisible();
  });

  test('Sandbox & Evals popover houses evals, tour, reset, and seed details', async ({ page }) => {
    await open(page);
    await page.getByTestId('sandbox-trigger').click();
    const pop = page.getByTestId('sandbox-popover');
    await expect(pop).toBeVisible();
    await expect(page.getByTestId('eval-badge')).toContainText('50/50 PASS');
    await expect(page.getByTestId('sandbox-details')).toContainText('20261207');
    await expect(page.getByTestId('sandbox-details')).toContainText('mock');
    await expect(page.getByTestId('engine-mode')).toHaveAttribute('data-mode', /static|live/);
    await page.keyboard.press('Escape');
    await expect(pop).toBeHidden();

    await page.getByTestId('sandbox-trigger').click();
    await page.getByTestId('eval-drawer-trigger').click();
    await expect(page.getByTestId('eval-drawer')).toBeVisible();
    await expect(page.getByTestId('eval-drawer-passed')).toHaveText('50/50');
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('eval-drawer')).toBeHidden();

    await page.getByTestId('sandbox-trigger').click();
    await page.getByTestId('tour-trigger').click();
    await expect(page.getByTestId('tour-jump')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('tour-jump')).toBeHidden();

    await page.getByTestId('sandbox-trigger').click();
    await page.getByTestId('reset-trigger').click();
    await expect(page.getByTestId('toast')).toContainText(/Workspace reset · seed 20261207/);
    await expect(page.getByTestId('kpi-chain')).toContainText('Verified');
  });

  test('live sanitized prompt preview tokenizes as you type, before any run', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await open(page);
    const raw =
      'Offer for EMP-1042: SSN 900-12-3456, base pay $185,000/yr, reach dana.whitfield@people.invalid ' +
      'or 555-014-8821. ADA accommodation after surgery approved.';
    await page.getByTestId('composer-input').fill(raw);
    const preview = page.getByTestId('live-preview-text');
    await expect(preview).toContainText('[SSN_REDACTED]');
    await expect(preview).toContainText('[COMP_REDACTED]');
    await expect(preview).toContainText(/\[EMP_EMAIL_\d{3}\]/);
    await expect(preview).toContainText('[MED_REDACTED]');
    await expect(preview).toContainText('[PHONE_REDACTED]');
    const text = await preview.innerText();
    for (const secret of ['900-12-3456', '185,000', 'dana.whitfield', '555-014-8821', 'surgery']) expect(text).not.toContain(secret);
    await expect(page.getByTestId('preview-leak')).toContainText('0 leaks');
    await expect(page.getByTestId('preview-count')).toHaveText(/^[6-9] values tokenized$/);
    // Nothing was run: the preview is purely pre prompt.
    await expect(page.getByTestId('run-result')).toHaveCount(0);

    // Typing more updates the preview immediately.
    await page.getByTestId('composer-input').press('End');
    await page.getByTestId('composer-input').pressSequentially(' cc m.okafor@eng.invalid');
    await expect(preview).toContainText(/\[EMP_EMAIL_002\]/);

    await page.getByTestId('copy-redacted').click();
    await expect(page.getByTestId('copy-redacted')).toContainText('Copied');
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    expect(copied).toContain('[SSN_REDACTED]');
    for (const secret of ['900-12-3456', '185,000', 'dana.whitfield', 'm.okafor']) expect(copied).not.toContain(secret);
  });

  test('Ctrl+Enter runs the governed workflow; memo and receipt JSON export clean', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await open(page);
    await page.getByTestId('load-preset').click();
    await page.getByTestId('composer-idem').fill('');
    await page.getByTestId('composer-input').focus();
    await page.keyboard.press('Control+Enter');
    await expect(page.getByTestId('run-result')).toBeVisible();
    await expect(page.getByTestId('gate-approve')).toBeEnabled();
    await page.getByTestId('gate-notes').fill('Calibrated against SOP-001; SSN 900-12-3456 verified');
    await page.getByTestId('gate-approve').click();
    // The pending run already shows its creation receipt; wait for the decision receipt before reading it.
    await expect(page.getByTestId('gate-status')).toHaveAttribute('data-status', /approved/i);
    await expect(page.getByTestId('gate-receipt-hash')).toHaveText(HEX64);
    const hash = (await page.getByTestId('gate-receipt-hash').innerText()).trim();

    await page.getByTestId('copy-memo').click();
    await expect(page.getByTestId('copy-memo')).toContainText('Copied');
    const memo = await page.evaluate(() => navigator.clipboard.readText());
    expect(memo).toContain('GUARDFLOW HR APPROVAL MEMO');
    expect(memo).toContain('HUMAN JUDGMENT BOUNDARY');
    expect(memo).toContain('[SSN_REDACTED]');
    expect(memo).toContain(hash);
    expect(memo).toMatch(/\[x\] /);
    for (const secret of ['900-12-3456', '185,000', 'priya.raman']) expect(memo).not.toContain(secret);

    const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('download-receipt').click()]);
    expect(download.suggestedFilename()).toMatch(/^guardflow-receipt-.+\.json$/);
    const doc = JSON.parse(readFileSync(await download.path(), 'utf8'));
    expect(doc.algorithm).toBe('SHA-256');
    expect(doc.receipt.receipt_hash).toBe(hash);
    expect(doc.receipt.prev_hash).toMatch(HEX64);
    expect(doc.chain.valid).toBe(true);
    expect(doc.chain.receipt_in_chain).toBe(true);
    expect(JSON.stringify(doc)).not.toContain('900-12-3456');
  });

  test('architecture graph nodes update the inspector and SVG downloads', async ({ page }) => {
    await open(page);
    await openTab(page, 'architecture');
    const nodes = page.locator('[data-testid^="arch-node-"]:visible');
    const count = await nodes.count();
    expect(count).toBe(6);
    const titles = new Set<string>();
    for (let i = 0; i < count; i++) {
      await nodes.nth(i).click();
      await expect(nodes.nth(i)).toHaveAttribute('aria-pressed', 'true');
      titles.add((await page.getByTestId('inspector-title').innerText()).trim());
      await expect(page.getByTestId('inspector-endpoint')).not.toBeEmpty();
      await expect(page.getByTestId('inspector-metric')).not.toBeEmpty();
    }
    expect(titles.size).toBe(6);

    const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('download-svg').click()]);
    expect(download.suggestedFilename()).toMatch(/\.svg$/);
    const file = await download.path();
    const svg = readFileSync(file, 'utf8');
    expect(svg).toMatch(/^(<\?xml[^>]*>\s*)?<svg[\s>]/);
    expect(svg).toContain('xmlns="http://www.w3.org/2000/svg"');
    expect(svg).toContain('</svg>');
    expect(svg).not.toContain('var(--');
  });

  const VIEWPORTS = [
    { name: 'mobile-320', width: 320, height: 728, mobile: true },
    { name: 'mobile-390', width: 390, height: 844, mobile: true },
    { name: 'tablet-768', width: 768, height: 1024, mobile: false },
    { name: 'desktop-1440', width: 1440, height: 900, mobile: false },
  ];

  for (const vp of VIEWPORTS) {
    for (const theme of ['light', 'dark'] as Theme[]) {
      test(`a11y + layout gate ${vp.name} ${theme}`, async ({ page }) => {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        await open(page, '', theme);

        for (const tab of TABS) {
          await openTab(page, tab);

          const overflow = await page.evaluate(() => ({
            scroll: document.documentElement.scrollWidth,
            client: document.documentElement.clientWidth,
          }));
          expect(overflow.scroll, `horizontal overflow on ${tab}`).toBeLessThanOrEqual(overflow.client);

          if (vp.mobile) {
            const small = await page.evaluate(() => {
              const bad: string[] = [];
              const els = document.querySelectorAll<HTMLElement>('button, [role="tab"], [role="radio"], select');
              for (const el of els) {
                const r = el.getBoundingClientRect();
                const cs = getComputedStyle(el);
                if (r.width === 0 || r.height === 0 || cs.visibility === 'hidden' || cs.display === 'none') continue;
                if (r.width < 44 - 0.5 || r.height < 44 - 0.5) {
                  bad.push(`${el.tagName.toLowerCase()}[${el.getAttribute('data-testid') ?? el.textContent?.trim().slice(0, 30)}] ${r.width.toFixed(1)}x${r.height.toFixed(1)}`);
                }
              }
              return bad;
            });
            expect(small, `touch targets < 44px on ${tab}`).toEqual([]);
          }

          const lowContrast = await page.evaluate(() => {
            const canvas = document.createElement('canvas');
            canvas.width = canvas.height = 1;
            const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
            const toRgba = (c: string): [number, number, number, number] => {
              ctx.clearRect(0, 0, 1, 1);
              ctx.fillStyle = 'rgba(0,0,0,0)';
              ctx.fillStyle = c;
              ctx.fillRect(0, 0, 1, 1);
              const d = ctx.getImageData(0, 0, 1, 1).data;
              return [d[0], d[1], d[2], d[3] / 255];
            };
            const lum = ([r, g, b]: number[]) => {
              const f = (v: number) => {
                const s = v / 255;
                return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
              };
              return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
            };
            const bgOf = (el: Element | null): number[] => {
              const layers: [number, number, number, number][] = [];
              for (let n = el; n; n = n.parentElement) {
                const c = toRgba(getComputedStyle(n).backgroundColor);
                if (c[3] > 0) {
                  layers.push(c);
                  if (c[3] >= 1) break;
                }
              }
              let out = [255, 255, 255];
              if (!layers.length || layers[layers.length - 1][3] < 1) {
                const canvasBg = toRgba(getComputedStyle(document.body).backgroundColor);
                out = canvasBg[3] > 0 ? canvasBg.slice(0, 3) : out;
              }
              for (let i = layers.length - 1; i >= 0; i--) {
                const [r, g, b, a] = layers[i];
                out = [r * a + out[0] * (1 - a), g * a + out[1] * (1 - a), b * a + out[2] * (1 - a)];
              }
              return out;
            };
            const ratio = (el: Element) => {
              const fg = toRgba(getComputedStyle(el).color);
              const bg = bgOf(el);
              const fgc = [fg[0] * fg[3] + bg[0] * (1 - fg[3]), fg[1] * fg[3] + bg[1] * (1 - fg[3]), fg[2] * fg[3] + bg[2] * (1 - fg[3])];
              const a = lum(fgc);
              const b = lum(bg);
              return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
            };
            const selectors = [
              'body',
              '[data-testid="profile-name"]',
              '.btn-primary:not([disabled])',
              '[role="tab"]',
              'p',
              'h2, h3',
              '.pill',
              '.ribbon-item dt',
              '.ribbon-item dd',
              '.meta-label',
            ];
            const bad: string[] = [];
            for (const sel of selectors) {
              for (const el of Array.from(document.querySelectorAll(sel)).slice(0, 25)) {
                const r = el.getBoundingClientRect();
                if (r.width === 0 || r.height === 0 || !(el.textContent ?? '').trim()) continue;
                const cr = ratio(el);
                if (cr < 4.5) bad.push(`${sel} "${(el.textContent ?? '').trim().slice(0, 24)}" ${cr.toFixed(2)}:1`);
              }
            }
            return bad;
          });
          expect(lowContrast, `contrast < 4.5:1 on ${tab}`).toEqual([]);
        }

        // Clean screenshots from the primary workspace.
        mkdirSync(SCREENSHOT_DIR, { recursive: true });
        await openTab(page, 'workflows');
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.screenshot({ path: path.join(SCREENSHOT_DIR, `${vp.name}-${theme}.png`) });
      });
    }
  }

  test('architecture card capture 1440x900 light', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await open(page, '?tab=architecture&export=card', 'light');
    await openTab(page, 'architecture');
    const card = page.getByTestId('architecture-card');
    await expect(card).toBeVisible();
    await expect(page.getByTestId('node-inspector')).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    // Frame the card cleanly: the sticky chrome must not overlap the capture.
    await page.addStyleTag({ content: '[data-testid="top-bar"]{position:static !important}' });
    mkdirSync(path.dirname(ARCH_CARD_OUT), { recursive: true });
    await card.scrollIntoViewIfNeeded();
    await card.screenshot({ path: ARCH_CARD_OUT, animations: 'disabled' });
  });
});
