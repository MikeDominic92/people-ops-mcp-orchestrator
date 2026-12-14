// Notion Unified Flows: end-to-end verification of every new Notion workspace flow from Sprint Contract #60
// in Light & Dark themes with axe-core WCAG 2.2 AA = 0 violations on every new dialog, drawer, and lifecycle panel.
import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { boot, go, guard, openUtility, setDetailMode, settled, setTheme, type Guard } from './helpers';

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

let g: Guard;

test.beforeEach(async ({ page, baseURL }) => {
  g = guard(page, baseURL!);
});

test.afterEach(async () => {
  g.assertClean();
});

async function assertAxeClean(page: Page, label: string) {
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))));
  const axe = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  const summary = axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).slice(0, 4).join(' | ')}`);
  expect(summary, `${label} axe WCAG 2.2 AA violations`).toEqual([]);
}

async function assertMatte(page: Page, selector: string, label: string) {
  const bf = await page.locator(selector).evaluate((el) => {
    const s = getComputedStyle(el);
    return {
      backdropFilter: s.backdropFilter,
      webkitBackdropFilter: s.getPropertyValue('-webkit-backdrop-filter') || 'none',
    };
  });
  expect(bf.backdropFilter, `${label} backdropFilter must be matte`).toBe('none');
  expect(['none', ''], `${label} -webkit-backdrop-filter must be matte`).toContain(bf.webkitBackdropFilter);
}

test('landing mirror: Clear, Copy sanitized, and Open in Console handoff (Light & Dark)', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await boot(page, '/');

  for (const theme of ['light', 'dark'] as const) {
    await setTheme(page, theme);
    await assertAxeClean(page, `landing mirror ${theme}`);
  }
  await setTheme(page, 'light');

  const input = page.getByTestId('mirror-input');
  const verdict = page.getByTestId('mirror-verdict');
  await expect(verdict).toHaveAttribute('data-pending', 'false');

  // Clear clears the textarea and refocuses it
  await page.getByTestId('mirror-clear').click();
  await expect(input).toHaveValue('');
  await expect(input).toBeFocused();
  await expect(page.getByTestId('mirror-clear')).toBeDisabled();

  // Type a custom synthetic HR note with SSN + salary and verify Copy sanitized
  const handoffNote = 'Onboard EMP-9088 with SSN 123-45-6789 and salary $185,000/yr.';
  await input.fill(handoffNote);
  await expect(verdict).toHaveAttribute('data-pending', 'false');
  await expect(page.getByTestId('mirror-output')).toContainText(/SSN_[A-Z2-7]{12}/);
  await expect(page.getByTestId('mirror-output')).not.toContainText('123-45-6789');

  await page.getByTestId('mirror-copy').click();
  await expect(page.getByTestId('mirror-copy')).toHaveText('Copied');
  const copiedText = await page.evaluate(() => navigator.clipboard.readText());
  expect(copiedText).toMatch(/SSN_[A-Z2-7]{12}/);
  expect(copiedText).not.toContain('123-45-6789');
  expect(copiedText).not.toContain('$185,000');

  // Open in Console hands off the note into Workflow Desk Composer
  await page.getByTestId('mirror-open-console').click();
  await expect(page.getByTestId('app-shell')).toHaveAttribute('data-ready', 'true', { timeout: 20_000 });
  await expect(page.getByTestId('view-workflows')).toBeVisible();
  await expect(page.getByTestId('workflow-prompt')).toHaveValue(handoffNote);
  await expect(page.getByTestId('toast')).toContainText(/Workflow Desk composer/i);
  await settled(page, 'composer-preview', 'workflow-prompt');
});

test('collapsible Notion sidebar via rail-collapse, rail-expand, and Cmd/Ctrl+\\', async ({ page }) => {
  await boot(page);
  const shell = page.getByTestId('app-shell');
  const rail = page.getByTestId('icon-rail');

  await expect(shell).toHaveAttribute('data-rail-collapsed', 'false');
  await expect(rail).toHaveAttribute('data-collapsed', 'false');
  await expect(page.getByTestId('rail-expand')).toHaveCount(0);

  // Collapse via sidebar button
  await page.getByTestId('rail-collapse').click();
  await expect(shell).toHaveAttribute('data-rail-collapsed', 'true');
  await expect(rail).toHaveAttribute('data-collapsed', 'true');
  await expect(page.getByTestId('rail-expand')).toBeVisible();

  // Expand via top strip button
  await page.getByTestId('rail-expand').click();
  await expect(shell).toHaveAttribute('data-rail-collapsed', 'false');
  await expect(page.getByTestId('rail-expand')).toHaveCount(0);

  // Toggle via keyboard shortcut Ctrl+\
  await page.keyboard.press('Control+Backslash');
  await expect(shell).toHaveAttribute('data-rail-collapsed', 'true');
  await expect(page.getByTestId('rail-expand')).toBeVisible();

  await page.keyboard.press('Control+Backslash');
  await expect(shell).toHaveAttribute('data-rail-collapsed', 'false');
});

test('Cmd+K Command Palette: matte surface, scope filters, arrow nav, Enter jump, axe = 0 (Light & Dark)', async ({ page }) => {
  await boot(page);

  for (const theme of ['light', 'dark'] as const) {
    await setTheme(page, theme);
    await page.keyboard.press('Control+k');
    const palette = page.getByTestId('command-palette');
    await expect(palette).toBeVisible();
    await expect(page.getByTestId('cmdk-input')).toBeFocused();
    await assertMatte(page, '[data-testid="command-palette"]', `command-palette ${theme}`);
    await assertMatte(page, '.cmdk-backdrop', `cmdk-backdrop ${theme}`);
    expect(await page.locator('[role="tablist"]').count(), 'zero tablists on /console').toBe(0);
    await assertAxeClean(page, `command-palette ${theme}`);
    await page.keyboard.press('Escape');
    await expect(palette).toHaveCount(0);
  }

  await setTheme(page, 'light');
  await page.keyboard.press('Control+k');
  await expect(page.getByTestId('command-palette')).toBeVisible();

  // Scope filter pills: All | Cases | Receipts | Actions
  for (const scope of ['all', 'cases', 'receipts', 'actions'] as const) {
    await page.getByTestId(`cmdk-scope-${scope}`).click();
    await expect(page.getByTestId(`cmdk-scope-${scope}`)).toHaveAttribute('aria-pressed', 'true');
    expect(await page.getByTestId('cmdk-item').count()).toBeGreaterThan(0);
  }

  // Filter to Cases, search, arrow-navigate, and Enter-jump to a case
  await page.getByTestId('cmdk-scope-cases').click();
  const cmdkInput = page.getByTestId('cmdk-input');
  await cmdkInput.focus();
  await cmdkInput.fill('EMP-');
  const items = page.getByTestId('cmdk-item');
  const count = await items.count();
  expect(count).toBeGreaterThan(1);

  await expect(items.nth(0)).toHaveAttribute('data-active', 'true');
  await page.keyboard.press('ArrowDown');
  await expect(items.nth(1)).toHaveAttribute('data-active', 'true');
  const targetSub = await items.nth(1).locator('.cmdk-item-sub').innerText();
  const targetRunId = targetSub.split('·')[0].trim();
  expect(targetRunId.length).toBeGreaterThan(0);

  await page.keyboard.press('Enter');
  await expect(page.getByTestId('command-palette')).toHaveCount(0);
  await expect(page.getByTestId('run-detail')).toHaveAttribute('data-run', targetRunId);

  // Jump directly to a receipt via Receipts scope
  await page.keyboard.press('Control+k');
  await page.getByTestId('cmdk-scope-receipts').click();
  await page.getByTestId('cmdk-input').focus();
  await page.getByTestId('cmdk-input').fill('#65');
  await expect(page.getByTestId('cmdk-item').first()).toContainText('Receipt #65');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('view-ledger')).toBeVisible();
  await expect(page.getByTestId('receipt-inspector')).toBeVisible();
  await expect(page.locator('[data-seq="65"] [data-testid="receipt-inspector"]')).toBeVisible();

  // Jump via Actions scope to PII Lab
  await page.keyboard.press('Control+k');
  await page.getByTestId('cmdk-scope-actions').click();
  await page.getByTestId('cmdk-input').focus();
  await page.getByTestId('cmdk-input').fill('PII Lab');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('view-pii')).toBeVisible();
});

test('case queue search, filter pills, sort, empty-filter state, and mobile switcher at 390x844', async ({ page }) => {
  await boot(page);

  // Desktop: mobile-case-switcher must stay hidden (>= 1100px)
  const switcherDisplayDesktop = await page.getByTestId('mobile-case-switcher').evaluate((el) => getComputedStyle(el).display);
  expect(switcherDisplayDesktop).toBe('none');

  const initialCount = await page.getByTestId('queue-row').count();
  expect(initialCount).toBeGreaterThanOrEqual(7);

  // Filter pills
  await page.getByTestId('queue-filter-you').click();
  await expect(page.getByTestId('queue-filter-you')).toHaveAttribute('aria-pressed', 'true');
  const youTurns = await page.getByTestId('queue-row').evaluateAll((els) => els.map((e) => e.getAttribute('data-turn')));
  expect(youTurns.length).toBe(3);
  expect(youTurns.every((t) => t === 'you')).toBe(true);

  await page.getByTestId('queue-filter-waiting').click();
  const waitTurns = await page.getByTestId('queue-row').evaluateAll((els) => els.map((e) => e.getAttribute('data-turn')));
  expect(waitTurns.length).toBe(3);
  expect(waitTurns.every((t) => t === 'peer' || t === 'finance')).toBe(true);

  await page.getByTestId('queue-filter-closed').click();
  const closedTurns = await page.getByTestId('queue-row').evaluateAll((els) => els.map((e) => e.getAttribute('data-turn')));
  expect(closedTurns.length).toBeGreaterThan(0);
  expect(closedTurns.every((t) => t === 'done' || t === 'blocked')).toBe(true);

  await page.getByTestId('queue-filter-all').click();
  expect(await page.getByTestId('queue-row').count()).toBe(initialCount);

  // Sort by Title
  await page.getByTestId('queue-sort').selectOption('title');
  const titles = await page.locator('[data-testid="queue-row"] .queue-row-title').allInnerTexts();
  const sortedTitles = [...titles].sort((a, b) => a.localeCompare(b));
  expect(titles).toEqual(sortedTitles);

  // Sort back to Priority restores lane grouping
  await page.getByTestId('queue-sort').selectOption('priority');
  await expect(page.locator('.lane-group').first()).toBeVisible();

  // Inline search + empty-filter state + Clear filters
  await page.getByTestId('queue-search').fill('EMP-1077');
  await expect(page.getByTestId('queue-row')).toHaveCount(1);
  await expect(page.getByTestId('queue-count')).toContainText(`1 of ${initialCount}`);

  await page.getByTestId('queue-search').fill('zzzz-nonexistent-case-query');
  await expect(page.getByTestId('queue-empty')).toBeVisible();
  await page.getByTestId('queue-clear-filters').click();
  await expect(page.getByTestId('queue-row')).toHaveCount(initialCount);

  // Mobile 390x844: mobile-case-switcher visible and switches active case
  await page.setViewportSize({ width: 390, height: 844 });
  const switcher = page.getByTestId('mobile-case-switcher');
  await expect(switcher).toBeVisible();
  const select = page.getByTestId('mobile-case-select');
  const options = await select.locator('option').evaluateAll((els) => els.map((o) => (o as HTMLOptionElement).value));
  expect(options.length).toBe(initialCount);
  const currentId = await page.getByTestId('run-detail').getAttribute('data-run');
  const nextId = options.find((id) => id !== currentId)!;
  await select.selectOption(nextId);
  await expect(page.getByTestId('run-detail')).toHaveAttribute('data-run', nextId);

  for (const theme of ['light', 'dark'] as const) {
    await setTheme(page, theme);
    await assertAxeClean(page, `mobile-case-switcher 390x844 ${theme}`);
  }
});

test('clarification lifecycle and Finance countersign lifecycle with PII-scanned replies (Light & Dark)', async ({ page }) => {
  await boot(page);

  // 1. Clarification lifecycle: pending_human_approval -> edits_requested -> pending_human_approval + workflow.clarified receipt
  await expect(page.getByTestId('run-detail')).toHaveAttribute('data-status', 'pending_human_approval');
  const clarifiedRunId = (await page.getByTestId('run-detail').getAttribute('data-run'))!;

  await page.getByTestId('decision-request_edit').check();
  await page.getByTestId('reviewer-notes').fill('Please verify manager approval for EMP-1077.');
  await page.getByTestId('decision-submit').click();

  await expect(page.getByTestId('run-detail')).toHaveAttribute('data-status', 'edits_requested');
  await expect(page.getByTestId('clarify-form')).toBeVisible();

  for (const theme of ['light', 'dark'] as const) {
    await setTheme(page, theme);
    await assertAxeClean(page, `clarify-form ${theme}`);
  }
  await setTheme(page, 'light');

  await page.getByTestId('clarify-input').fill('Manager approved for SSN 123-45-6789 and salary $185,000/yr.');
  await expect(page.getByTestId('clarify-scan-hint')).toHaveAttribute('data-pending', 'false');
  await expect(page.getByTestId('clarify-scan-hint')).toContainText(/replaced by vault tokens/i);
  await page.getByTestId('clarify-submit').click();

  await expect(page.getByTestId('run-detail')).toHaveAttribute('data-run', clarifiedRunId);
  await expect(page.getByTestId('run-detail')).toHaveAttribute('data-status', 'pending_human_approval');
  const thread = page.getByTestId('clarification-thread');
  await expect(thread).toBeVisible();
  await expect(thread).toContainText(/SSN_[A-Z2-7]{12}/);
  await expect(thread).not.toContainText('123-45-6789');
  await expect(thread).not.toContainText('$185,000');

  // Verify workflow.clarified receipt exists in Audit Ledger (More details shows exact action key)
  await setDetailMode(page, 'more');
  await go(page, 'ledger');
  await expect(page.getByTestId('ledger-table')).toContainText('workflow.clarified');

  // 2. Finance Countersign lifecycle: finance_countersign -> approved + human_gate.finance_countersign receipt
  await page.getByTestId('lane-finance').click();
  await expect(page.getByTestId('view-workflows')).toBeVisible();
  await expect(page.getByTestId('run-detail')).toHaveAttribute('data-status', 'finance_countersign');
  await expect(page.getByTestId('countersign-form')).toBeVisible();

  for (const theme of ['light', 'dark'] as const) {
    await setTheme(page, theme);
    await assertAxeClean(page, `countersign-form ${theme}`);
  }
  await setTheme(page, 'light');

  await page.getByTestId('countersign-notes').fill('Finance verified cost center for IBAN DE89370400440532013000.');
  await expect(page.getByTestId('countersign-scan-hint')).toHaveAttribute('data-pending', 'false');
  await page.getByTestId('countersign-submit').click();

  await expect(page.getByTestId('run-detail')).toHaveAttribute('data-status', 'approved');
  await expect(page.getByTestId('decision-record')).toBeVisible();
  await expect(page.getByTestId('decision-value')).toHaveText('approve');
  await expect(page.getByTestId('decision-record')).not.toContainText('DE89370400440532013000');

  await go(page, 'ledger');
  await expect(page.getByTestId('ledger-table')).toContainText('human_gate.finance_countersign');
});

test('interactive draft checklist, SOP note, case-actions-btn popover, and clickable receipt-jump', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await boot(page);

  // Interactive Draft Checklist toggle + "X of Y done" rollup
  const progress = page.getByTestId('checklist-progress');
  const initialProgress = (await progress.innerText()).trim();
  const match = initialProgress.match(/^(\d+) of (\d+) done$/);
  expect(match, `unexpected checklist progress "${initialProgress}"`).not.toBeNull();
  const total = Number(match![2]);
  expect(total).toBeGreaterThan(0);

  const firstCheckbox = page.locator('[data-testid^="checklist-item-"]').first();
  await firstCheckbox.click();
  await expect(firstCheckbox).toBeChecked();
  await expect(progress).toHaveText(`1 of ${total} done`);

  // Persists across view switches
  await go(page, 'pii');
  await go(page, 'workflows');
  await expect(progress).toHaveText(`1 of ${total} done`);

  // Clickable SOP citation expands inline SOP note
  const firstSop = page.locator('[data-testid^="sop-toggle-"]').first();
  const sopId = (await firstSop.innerText()).trim();
  await firstSop.click();
  await expect(firstSop).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByTestId('sop-context')).toBeVisible();
  await expect(page.getByTestId('sop-context')).toContainText(sopId);
  await firstSop.click();
  await expect(page.getByTestId('sop-context')).toHaveCount(0);

  // Case actions popover: matte, axe = 0 in Light & Dark, Copy + Markdown/JSON exports
  for (const theme of ['light', 'dark'] as const) {
    await setTheme(page, theme);
    await page.getByTestId('case-actions-btn').click();
    await expect(page.getByTestId('case-actions-menu')).toBeVisible();
    await assertMatte(page, '[data-testid="case-actions-menu"]', `case-actions-menu ${theme}`);
    await expect(page.getByTestId('case-actions-notice')).toContainText(/Raw PII never leaves/i);
    await assertAxeClean(page, `case-actions-menu ${theme}`);
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('case-actions-menu')).toHaveCount(0);
  }
  await setTheme(page, 'light');

  // Export Markdown
  await page.getByTestId('case-actions-btn').click();
  const [mdDownload] = await Promise.all([
    page.waitForEvent('download'),
    page.getByTestId('action-export-md').click(),
  ]);
  expect(mdDownload.suggestedFilename()).toMatch(/^guardflow-case-.*\.md$/);
  const mdPath = await mdDownload.path();
  const mdContent = readFileSync(mdPath!, 'utf8');
  expect(mdContent).toContain('## Sanitized Prompt');
  expect(mdContent).toContain(`## Draft Checklist (1/${total})`);

  // Export JSON
  await page.getByTestId('case-actions-btn').click();
  const [jsonDownload] = await Promise.all([
    page.waitForEvent('download'),
    page.getByTestId('action-export-json').click(),
  ]);
  expect(jsonDownload.suggestedFilename()).toMatch(/^guardflow-case-.*\.json$/);
  const jsonPath = await jsonDownload.path();
  const exported = JSON.parse(readFileSync(jsonPath!, 'utf8')) as { format: string; v: number; sanitized: string };
  expect(exported.format).toBe('guardflow-case');
  expect(exported.v).toBe(1);

  // Clickable receipt-jump opens Audit Ledger and auto-expands receipt-inspector for that exact seq
  const jumpBtn = page.getByTestId('receipt-jump');
  const jumpText = await jumpBtn.innerText();
  const seqMatch = jumpText.match(/#(\d+)/);
  expect(seqMatch).not.toBeNull();
  const expectedSeq = seqMatch![1];
  await jumpBtn.click();
  await expect(page.getByTestId('view-ledger')).toBeVisible();
  await expect(page.locator(`[data-seq="${expectedSeq}"] [data-testid="receipt-inspector"]`)).toBeVisible();
});

test('Audit Ledger: .chain-sandbox-broken computed highlight, filters, search, payload JSON inspector, and checkpoint verify', async ({ page }) => {
  await boot(page);
  await setDetailMode(page, 'more');
  await go(page, 'ledger');

  // Capture default computed styles of top chain-card BEFORE tamper
  const topEntry = page.locator('[data-testid="ledger-table"] > li').first();
  const topCard = topEntry.locator('.chain-card');
  const beforeStyle = await topCard.evaluate((el) => {
    const s = getComputedStyle(el);
    return { borderLeftWidth: s.borderLeftWidth, borderLeftColor: s.borderLeftColor, backgroundColor: s.backgroundColor };
  });

  // Trigger sandbox tamper test -> .chain-sandbox-broken applied with unmistakable border/bg change
  await page.getByTestId('tamper-test').click();
  await expect(page.getByTestId('tamper-seq')).toContainText('Tamper detected at seq #2');
  await expect(topEntry).toHaveClass(/chain-sandbox-broken/);
  await expect(topEntry.locator('.chain-broken-badge')).toBeVisible();

  const afterStyle = await topCard.evaluate((el) => {
    const s = getComputedStyle(el);
    return { borderLeftWidth: s.borderLeftWidth, borderLeftColor: s.borderLeftColor, backgroundColor: s.backgroundColor };
  });
  expect(afterStyle.borderLeftWidth).toBe('3px');
  expect(afterStyle.borderLeftColor).not.toBe(beforeStyle.borderLeftColor);
  expect(afterStyle.backgroundColor).not.toBe(beforeStyle.backgroundColor);

  // Expand top receipt payload inspector while tamper is active and verify axe = 0 in Light & Dark
  const topRowBtn = topEntry.locator('.receipt-row-btn');
  await topRowBtn.click();
  await expect(topEntry.getByTestId('receipt-inspector')).toBeVisible();
  const payloadJson = await topEntry.getByTestId('receipt-payload').innerText();
  expect(() => JSON.parse(payloadJson)).not.toThrow();

  for (const theme of ['light', 'dark'] as const) {
    await setTheme(page, theme);
    await assertAxeClean(page, `ledger tampered + inspector ${theme}`);
  }
  await setTheme(page, 'light');

  // Dismiss tamper preview clears tampered highlight; collapsing inspector restores exact baseline border
  await page.getByTestId('tamper-dismiss').click();
  await expect(topEntry).not.toHaveClass(/chain-sandbox-broken/);
  const openRestoredColor = await topCard.evaluate((el) => getComputedStyle(el).borderLeftColor);
  expect(openRestoredColor).not.toBe(afterStyle.borderLeftColor);
  await topRowBtn.click();
  await expect(topEntry.getByTestId('receipt-inspector')).toHaveCount(0);
  await page.locator('h1').click();
  await expect(topCard).toHaveCSS('border-left-width', beforeStyle.borderLeftWidth);
  await expect(topCard).toHaveCSS('border-left-color', beforeStyle.borderLeftColor);
  await expect(topCard).toHaveCSS('background-color', beforeStyle.backgroundColor);

  // Action-family filters
  await page.getByTestId('ledger-filter-human_gate').click();
  await expect(page.getByTestId('ledger-filter-human_gate')).toHaveAttribute('aria-pressed', 'true');
  const gateActions = await page.locator('[data-testid="ledger-table"] .chain-action').allInnerTexts();
  expect(gateActions.length).toBeGreaterThan(0);
  expect(gateActions.every((a) => a.startsWith('human_gate.'))).toBe(true);

  await page.getByTestId('ledger-filter-all').click();

  // Ledger search + empty state + Clear filters
  await page.getByTestId('ledger-search').fill('#2');
  await expect(page.locator('[data-testid="ledger-table"] [data-seq="2"]')).toBeVisible();

  await page.getByTestId('ledger-search').fill('zzzz-no-such-receipt');
  await expect(page.getByTestId('ledger-empty')).toBeVisible();
  await page.getByTestId('ledger-clear-filters').click();
  await expect(page.getByTestId('ledger-table')).toBeVisible();

  // Export Signed Checkpoint -> Verify Signed Checkpoint upload (valid + tampered)
  const [cpDownload] = await Promise.all([
    page.waitForEvent('download'),
    page.getByTestId('export-checkpoint').click(),
  ]);
  expect(cpDownload.suggestedFilename()).toBe('guardflow-checkpoint-seq65.json');
  const cpPath = await cpDownload.path();
  const cpRaw = readFileSync(cpPath!, 'utf8');

  await page.getByTestId('verify-checkpoint-input').setInputFiles(cpPath!);
  await expect(page.getByTestId('checkpoint-verify-result')).toHaveAttribute('data-valid', 'true');

  // Upload a tampered checkpoint JSON and verify invalid verdict
  const tamperedCp = JSON.parse(cpRaw) as Record<string, unknown>;
  tamperedCp.head_hash = '0'.repeat(64);
  await page.getByTestId('verify-checkpoint-input').setInputFiles({
    name: 'tampered-checkpoint.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(tamperedCp), 'utf8'),
  });
  await expect(page.getByTestId('checkpoint-verify-result')).toHaveAttribute('data-valid', 'false');
});

test('Activity Inbox (matte, unread, Mark all read, jump, axe = 0) and Shortcuts dialog (? key, axe = 0) in Light & Dark', async ({ page }) => {
  await boot(page);

  // Activity Inbox via sidebar button
  for (const theme of ['light', 'dark'] as const) {
    await setTheme(page, theme);
    await page.getByTestId('rail-inbox').click();
    const inbox = page.getByTestId('activity-inbox');
    await expect(inbox).toBeVisible();
    await assertMatte(page, '[data-testid="activity-inbox"]', `activity-inbox ${theme}`);
    await assertMatte(page, '.inbox-backdrop', `inbox-backdrop ${theme}`);
    await assertAxeClean(page, `activity-inbox ${theme}`);
    await page.keyboard.press('Escape');
    await expect(inbox).toHaveCount(0);
  }
  await setTheme(page, 'light');

  // Open Inbox via keyboard shortcut 'i', verify unread count, Mark all read, click-to-jump
  await page.locator('h1').click();
  await page.keyboard.press('i');
  await expect(page.getByTestId('activity-inbox')).toBeVisible();
  await expect(page.getByTestId('inbox-unread-count')).toContainText(/\d+ unread/);
  await expect(page.getByTestId('inbox-mark-read')).toBeEnabled();

  await page.getByTestId('inbox-mark-read').click();
  await expect(page.getByTestId('inbox-unread-count')).toHaveText('All caught up');
  await expect(page.getByTestId('inbox-mark-read')).toBeDisabled();
  await expect(page.getByTestId('rail-inbox-badge')).toHaveCount(0);

  // Click first inbox item -> closes drawer and navigates to matching case or ledger receipt
  const firstItem = page.getByTestId('inbox-item').first();
  const jumpText = await firstItem.locator('.inbox-jump').innerText();
  await firstItem.click();
  await expect(page.getByTestId('activity-inbox')).toHaveCount(0);
  if (jumpText.includes('Open case')) {
    await expect(page.getByTestId('view-workflows')).toBeVisible();
  } else {
    await expect(page.getByTestId('view-ledger')).toBeVisible();
    await expect(page.getByTestId('receipt-inspector')).toBeVisible();
  }

  // Shortcuts dialog via '?' key in Light & Dark
  for (const theme of ['light', 'dark'] as const) {
    await setTheme(page, theme);
    await page.locator('h1').click();
    await page.keyboard.press('?');
    const dlg = page.getByTestId('shortcuts-dialog');
    await expect(dlg).toBeVisible();
    await assertMatte(page, '[data-testid="shortcuts-dialog"]', `shortcuts-dialog ${theme}`);
    await assertAxeClean(page, `shortcuts-dialog ${theme}`);
    await page.keyboard.press('Escape');
    await expect(dlg).not.toBeVisible();
  }
});

test('reversible Undo Reset: reset-demo immediately restores 65 + .undo-toast restores prior count', async ({ page }) => {
  await boot(page);

  // Mutate state so chain-count becomes 66
  await page.getByTestId('golden-cta').click();
  await go(page, 'ledger');
  await expect(page.getByTestId('chain-count')).toHaveText('66');

  // Single-click reset-demo immediately restores seed count 65 and shows matte .undo-toast
  await openUtility(page);
  await page.getByTestId('reset-demo').click();
  await expect(page.getByTestId('chain-count')).toHaveText('65');

  const undoToast = page.locator('.undo-toast');
  await expect(undoToast).toBeVisible();
  await assertMatte(page, '.undo-toast', 'undo-toast');

  for (const theme of ['light', 'dark'] as const) {
    await setTheme(page, theme);
    await assertAxeClean(page, `undo-toast ${theme}`);
  }
  await setTheme(page, 'light');

  // Click Undo restore -> restores prior chain count 66 and dismisses banner
  await page.getByTestId('undo-reset-btn').click();
  await expect(page.getByTestId('chain-count')).toHaveText('66');
  await expect(undoToast).toHaveCount(0);
});

test('PII Lab (Reset detectors, custom rule edit, Send to Workflow Desk) and MCP (Reset matrix to baseline, runner presets)', async ({ page }) => {
  await boot(page);

  // --- PII Lab ---
  await go(page, 'pii');
  await expect(page.getByTestId('policy-reset')).toBeDisabled();

  // Disable one detector -> Reset detectors activates and restores all 9
  await page.getByTestId('policy-ssn').uncheck();
  await expect(page.getByTestId('policy-ssn')).not.toBeChecked();
  await expect(page.getByTestId('policy-reset')).toBeEnabled();
  await page.getByTestId('policy-reset').click();
  await expect(page.getByTestId('policy-ssn')).toBeChecked();
  await expect(page.getByTestId('policy-reset')).toBeDisabled();

  // Add a custom rule and edit it inline
  await page.getByTestId('rule-name').fill('BADGE_ID');
  await page.getByTestId('rule-pattern').fill('BDG-\\d{4}');
  await page.getByTestId('rule-add').click();
  await expect(page.locator('[data-testid="rule-item"][data-rule="BADGE_ID"]')).toBeVisible();

  await page.getByTestId('rule-edit-BADGE_ID').click();
  await page.getByTestId('rule-edit-name').fill('BADGE_CODE');
  await page.getByTestId('rule-edit-pattern').fill('BDG-\\d{5}');
  await page.getByTestId('rule-edit-save').click();
  await expect(page.locator('[data-testid="rule-item"][data-rule="BADGE_CODE"]')).toBeVisible();

  const labNote = 'Check contractor badge BDG-54321 and SSN 123-45-6789.';
  await page.getByTestId('pii-input').fill(labNote);
  await settled(page, 'pii-verdict', 'pii-input');
  await expect(page.getByTestId('pii-sanitized')).not.toContainText('BDG-54321');
  await expect(page.getByTestId('pii-sanitized')).toContainText(/BADGE_CODE_[A-Z2-7]{12}/);

  // Send to Workflow Desk hands note into composer
  await page.getByTestId('pii-send-to-desk').click();
  await expect(page.getByTestId('view-workflows')).toBeVisible();
  await expect(page.getByTestId('workflow-prompt')).toHaveValue(labNote);

  // --- MCP Tool Permissions ---
  await setDetailMode(page, 'more');
  await go(page, 'mcp');
  await expect(page.getByTestId('rbac-reset')).toBeDisabled();

  // Create an override -> Reset matrix to baseline clears it
  const cell = page.getByTestId('cell-people_ops-update_comp_band');
  await cell.click();
  await expect(cell).toHaveAttribute('data-state', 'grant');
  await expect(page.getByTestId('rbac-reset')).toBeEnabled();
  await expect(page.getByTestId('rbac-reset')).toContainText('(1)');

  await page.getByTestId('rbac-reset').click();
  await expect(cell).toHaveAttribute('data-state', 'inherit');
  await expect(page.getByTestId('rbac-reset')).toBeDisabled();

  // Runner preset: Prompt injection test
  await page.getByTestId('mcp-preset-injection').click();
  await expect(page.getByTestId('mcp-role')).toHaveValue('people_ops');
  await expect(page.getByTestId('mcp-tool')).toHaveValue('read_hris_profile');
  await page.getByTestId('mcp-run').click();
  await expect(page.getByTestId('mcp-verdict')).toHaveText('BLOCKED_RBAC');
  await expect(page.getByTestId('span-rule')).toHaveText('INJ-01');

  // Runner preset: Safe read -> ALLOW_READ_ONLY + expandable recent invocation row
  await page.getByTestId('mcp-preset-read').click();
  await page.getByTestId('mcp-run').click();
  await expect(page.getByTestId('mcp-verdict')).toHaveText('ALLOW_READ_ONLY');

  await page.locator('details:has(summary:has-text("Recent tool calls")) summary').click();
  const inspectBtn = page.locator('[data-testid^="inv-toggle-"]').first();
  await inspectBtn.click();
  await expect(page.getByTestId('inv-detail')).toBeVisible();
});

test('Council Polish: Less details default, 1-click More details toggle, cross-route sync, and zero duplicate desktop Search/Inbox', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await boot(page);

  // 1. Default is Less details with plain HR labels and ZERO duplicate top-right Search/Inbox at 1440px expanded rail
  await expect(page.getByTestId('app-shell')).toHaveAttribute('data-detail-mode', 'less');
  await expect(page.getByTestId('detail-mode-less')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('detail-mode-more')).toHaveAttribute('aria-pressed', 'false');
  expect(await page.locator('.strip-utils').evaluate((el) => getComputedStyle(el).display)).toBe('none');
  await expect(page.getByTestId('rail-search')).toBeVisible();
  await expect(page.getByTestId('rail-inbox')).toBeVisible();

  const lessRail = await page.locator('.rail-label').allTextContents();
  expect(lessRail).toEqual(['Search', 'Inbox', 'Desk', 'Redaction Rules', 'AI Tool Controls', 'Approval Proof', 'How It Works']);
  await expect(page.locator('label').filter({ has: page.getByTestId('decision-approve') })).toContainText('Approve & Save Proof');
  await expect(page.getByTestId('copy-sha256')).toHaveCount(0);
  await expect(page.getByTestId('utility-trigger')).toHaveCount(0);
  await expect(page.getByTestId('no-raw-values-pill')).toHaveText('No raw personal values sent');
  await expect(page.getByTestId('run-sod-meta')).toContainText('Requester: Maya Patel (People Ops)');
  await expect(page.getByTestId('run-sod-meta')).toContainText('Approver: Elena Vance (HRBP)');
  await expect(page.getByTestId('run-sod-meta')).toContainText('Self-approval blocked');
  await expect(page.getByTestId('receipt-jump')).toContainText('Pending draft #13');
  await expect(page.getByTestId('withheld-plain-summary')).toContainText('5 private values hidden: SSN, pay, medical, email, employee ID');
  await expect(page.getByTestId('judgment-boundary')).toContainText('Human-Only Decisions');
  await expect(page.getByTestId('judgment-boundary')).not.toContainText('EU AI Act');
  await expect(page.getByTestId('decision-submit')).toBeDisabled();
  await page.getByTestId('decision-approve').check();
  await expect(page.getByTestId('decision-submit')).toBeEnabled();

  // More details: verify inline cryptographic proof strip + 1-click Verify action
  await setDetailMode(page, 'more');
  await expect(page.getByTestId('utility-trigger')).toBeVisible();
  await expect(page.getByTestId('run-receipt-proof')).toBeVisible();
  await expect(page.getByTestId('run-proof-hash')).toHaveText(/^[0-9a-f]{64}$/);
  await expect(page.getByTestId('run-proof-prev')).toHaveText(/^[0-9a-f]{64}$/);
  await page.getByTestId('run-verify-receipt').click();
  await expect(page.getByTestId('run-verify-status')).toContainText('Verified: #13 intact');
  await setDetailMode(page, 'less');

  // Collapsing rail restores top-right Search/Inbox icons on a single row with zero overflow
  await page.getByTestId('rail-collapse').click();
  expect(['flex', 'inline-flex']).toContain(await page.locator('.strip-utils').evaluate((el) => getComputedStyle(el).display));
  await expect(page.getByTestId('strip-search')).toBeVisible();
  await expect(page.getByTestId('strip-inbox')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  await page.getByTestId('rail-expand').click();
  expect(await page.locator('.strip-utils').evaluate((el) => getComputedStyle(el).display)).toBe('none');

  // Plain-English AI Tool Controls + Two-Person Approval Rule + 1-click More details button
  await go(page, 'mcp');
  await expect(page.locator('#mcp-title')).toHaveText('AI Tool Controls');
  await page.getByTestId('cell-audit_observer-export_ada_record').click();
  await expect(page.getByTestId('sod-alert')).toContainText('Two-Person Approval Rule');
  await expect(page.getByTestId('sod-alert')).not.toContainText('SOD-03');
  await page.getByTestId('mcp-role').selectOption('audit_observer');
  await page.getByTestId('mcp-tool').selectOption('export_ada_record');
  await expect(page.getByTestId('mcp-run')).toHaveText('Test AI Tool Access');
  await page.getByTestId('mcp-run').click();
  await expect(page.getByTestId('mcp-verdict')).toHaveText('Blocked: Two-Person Approval Rule');
  await expect(page.getByTestId('mcp-switch-more')).toBeVisible();

  // Plain-English Approval Proof + plain Approval Record Summary + 1-click JSON Receipt Inspector
  await go(page, 'ledger');
  await expect(page.locator('#ledger-title')).toHaveText('Approval Proof');
  await page.locator('[data-testid="ledger-table"] > li .receipt-row-btn').first().click();
  await expect(page.getByTestId('receipt-plain-summary')).toBeVisible();
  await expect(page.getByTestId('receipt-payload')).toHaveCount(0);
  await page.getByTestId('ledger-switch-more').click();

  // 2. 1-click switch to More details reveals full Staff-engineer proofs immediately and persists across reload
  await expect(page.getByTestId('app-shell')).toHaveAttribute('data-detail-mode', 'more');
  await expect(page.locator('#ledger-title')).toHaveText('Audit Ledger');
  await expect(page.getByTestId('receipt-payload')).toBeVisible();
  const moreRail = await page.locator('.rail-label').allTextContents();
  expect(moreRail).toEqual(['Search', 'Inbox', 'Desk', 'PII Lab', 'Tool Permissions', 'Audit Ledger', 'Architecture']);

  await page.reload();
  await expect(page.getByTestId('app-shell')).toHaveAttribute('data-ready', 'true', { timeout: 20_000 });
  await expect(page.getByTestId('app-shell')).toHaveAttribute('data-detail-mode', 'more');

  // Verify axe = 0 in BOTH Less details and More details across Light & Dark
  for (const mode of ['more', 'less'] as const) {
    await setDetailMode(page, mode);
    for (const theme of ['light', 'dark'] as const) {
      await setTheme(page, theme);
      await assertAxeClean(page, `detail-mode ${mode} ${theme}`);
    }
  }

  // Verify persistence syncs quietly to Landing page (/) and back
  await setDetailMode(page, 'more');
  await boot(page, '/');
  await expect(page.getByTestId('landing-page')).toHaveAttribute('data-detail-mode', 'more');
  await expect(page.getByTestId('landing-detail-more')).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('landing-detail-less').click();
  await expect(page.getByTestId('landing-page')).toHaveAttribute('data-detail-mode', 'less');
  await expect(page.getByTestId('trust-strip')).toContainText('Tamper-evident approval proof');
});
