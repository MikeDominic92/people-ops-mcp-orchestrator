import assert from 'node:assert/strict';
import { before, after, test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import axe from 'axe-core';
import { leaks, note, start } from './client.mjs';

const html = await readFile('dist/ui/console.html', 'utf8');
const host = new URL('./host.html', import.meta.url).href;
let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser?.close(); });

async function mount(t, width, height, theme, mode) {
  const server = await start(t);
  const page = await browser.newPage({ viewport: { width, height }, colorScheme: theme });
  page.setDefaultTimeout(6500);
  const errors = [];
  const requests = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
  page.on('request', request => { if (request.url() !== host) requests.push(request.url()); });
  t.after(async () => {
    await page.close();
    assert.deepEqual(requests, [], 'No external resources');
    assert.deepEqual(errors, [], 'No browser errors');
  });
  await page.exposeFunction('stdio', ({ name, arguments: args }) => server.call(name, args));
  await page.goto(host);
  await page.evaluate(({ html, mode, theme }) => {
    window.mode = mode;
    window.theme = theme;
    document.querySelector('iframe').srcdoc = html;
  }, { html, mode, theme });
  const frame = page.frames()[1];
  const ready = mode => frame.locator(`[data-mode="${mode}"]`).waitFor();
  await ready(mode);
  await frame.evaluate(axe.source);
  const button = name => frame.getByRole('button', { name, exact: true });
  const messages = () => page.evaluate(() => window.messages);
  return { server, page, frame, ready, messages, button };
}

async function inspect(frame, theme) {
  const layout = await frame.evaluate(async () => {
    await document.fonts.ready;
    const doc = document.documentElement;
    const targets = Array.from(document.querySelectorAll('button,summary,a[href],select,textarea,input'));
    return {
      theme: doc.dataset.theme,
      overflow: doc.scrollWidth - doc.clientWidth,
      small: targets.filter(el => {
        const { width, height } = el.getBoundingClientRect();
        return width > 0 && height > 0 && (width < 44 || height < 44);
      }).map(el => el.outerHTML.slice(0, 100)),
      copy: document.body.innerText,
      fonts: ['.brand', 'body', 'code'].map(selector => {
        const element = document.querySelector(selector);
        return element ? getComputedStyle(element).fontFamily : null;
      }),
    };
  });
  assert.equal(layout.theme, theme);
  assert.equal(layout.overflow, 0);
  assert.deepEqual(layout.small, []);
  assert.doesNotMatch(layout.copy, /[\u2013\u2014]|MCP RBAC/i);
  assert.match(layout.fonts[0], /Bricolage Grotesque/);
  assert.match(layout.fonts[1], /Atkinson Hyperlegible Next/);
  if (layout.fonts[2]) assert.match(layout.fonts[2], /Source Code Pro/);
  const violations = await frame.evaluate(async () => {
    const results = await window.axe.run(document, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] },
    });
    return results.violations.map(v => [v.id, v.nodes.map(n => [n.target, n.failureSummary])]);
  });
  assert.deepEqual(violations, []);
}

for (const [width, height] of [[360, 720], [720, 900]]) {
  for (const theme of ['light', 'dark']) {
    test(`sandbox ${width}x${height} ${theme} · real bridge, privacy, touch targets and axe AA`, async t => {
      const { frame, button, messages, server } = await mount(t, width, height, theme, 'connected');
      assert.equal(await frame.evaluate(() => window.innerWidth), width);
      await frame.getByText('Elena Vance (HRBP Approver)').waitFor();
      await inspect(frame, theme);
      await button('Scan').click();
      await frame.getByLabel('HR note', { exact: true }).fill('Unknown personal prose. ' + note);
      await frame.getByText('SSN_SF67TZMVZW6Y').waitFor();
      await inspect(frame, theme);
      assert.equal((await messages()).filter(m => m.method === 'tools/call').length, 1, 'keystrokes stay local');
      await button('Submit for review').click();
      await frame.getByRole('heading', { name: 'HR note review' }).waitFor();
      const bridge = await messages();
      const outgoing = bridge.find(m => m.params?.name === 'gf_app_submit_note');
      assert.deepEqual(Object.keys(outgoing.params.arguments), ['sanitized']);
      for (const prefix of ['SSN_SF67TZMVZW6Y', 'COMP_', 'PAN_', 'IBAN_', 'MED_', 'EMPID_', 'EMAIL_', 'PHONE_', 'ADDR_']) {
        assert.ok(outgoing.params.arguments.sanitized.includes(prefix), prefix);
      }
      assert.deepEqual(leaks(JSON.stringify(bridge)), []);
      assert.doesNotMatch(JSON.stringify(bridge), /Unknown personal prose/);
      await button('Approve').click();
      await frame.getByText('Approved · Receipt recorded').waitFor();
      assert.equal((await server.ok('gf_app_get_state')).workflows.at(-1).decision.reviewer, 'Elena Vance');
      await inspect(frame, theme);
      await button('Tool Permissions').click();
      const comp = frame.getByRole('combobox', { name: 'Change compensation band' });
      await comp.selectOption('grant');
      await frame.getByRole('alert').filter({ hasText: 'SOD-01 and SOD-02' }).waitFor();
      assert.equal(await comp.inputValue(), 'inherit');
      await inspect(frame, theme);
      await button('Audit').click();
      await button('Simulate tamper').click();
      await frame.getByText(/First broken link at receipt #2/).waitFor();
      await frame.locator('summary').first().click();
      await inspect(frame, theme);
      await button('Verify chain').click();
      await frame.getByText('All 5 receipts verified.').waitFor();
      await button('Reset demo').click();
      await button('Confirm reset').click();
      await frame.getByText('3 of 3 SHA-256 receipts verified').waitFor();
      assert.deepEqual(leaks(JSON.stringify(await messages())), []);
      const methods = (await messages()).filter(m => m.method === 'tools/call').map(m => m.params.name);
      assert.deepEqual(methods, ['gf_app_get_state', 'gf_app_submit_note', 'gf_app_decide_workflow',
        'gf_app_toggle_rbac_override', 'gf_app_simulate_tamper', 'verify_audit_chain', 'gf_app_reset_demo']);
    });
  }
}

test('iframe Tool Permissions verifies all 25 role-tool cells and blocks SOD-03', async t => {
  const { frame, button } = await mount(t, 720, 900, 'light', 'connected');
  await button('Tool Permissions').click();
  const expected = {
    people_ops: { read_hris_profile: 'Read only', draft_onboarding_checklist: 'Proposal only', update_comp_band: 'Denied', export_ada_record: 'Denied', revoke_okta_session: 'Denied' },
    hiring_manager: { read_hris_profile: 'Denied', draft_onboarding_checklist: 'Proposal only', update_comp_band: 'Denied', export_ada_record: 'Denied', revoke_okta_session: 'Denied' },
    employee_self_service: { read_hris_profile: 'Denied', draft_onboarding_checklist: 'Denied', update_comp_band: 'Denied', export_ada_record: 'Denied', revoke_okta_session: 'Denied' },
    hrbp_approver: { read_hris_profile: 'Read only', draft_onboarding_checklist: 'Denied', update_comp_band: 'Human only', export_ada_record: 'Read only', revoke_okta_session: 'Denied' },
    audit_observer: { read_hris_profile: 'Read only', draft_onboarding_checklist: 'Denied', update_comp_band: 'Denied', export_ada_record: 'Denied', revoke_okta_session: 'Denied' },
  };
  const roleSelect = frame.getByLabel('Review as');
  let checkedCells = 0;
  for (const [roleId, tools] of Object.entries(expected)) {
    await roleSelect.selectOption(roleId);
    for (const [toolCode, expectedStatus] of Object.entries(tools)) {
      const row = frame.locator('.permissions li').filter({ has: frame.locator('code', { hasText: new RegExp(`^${toolCode}$`) }) });
      const actualStatus = (await row.locator('small').first().textContent())?.trim();
      assert.equal(actualStatus, expectedStatus, `${roleId}:${toolCode}`);
      checkedCells += 1;
    }
  }
  assert.equal(checkedCells, 25);
  await roleSelect.selectOption('hiring_manager');
  const ada = frame.getByRole('combobox', { name: 'Export ADA record' });
  await ada.selectOption('grant');
  await frame.getByRole('alert').filter({ hasText: 'SOD-03' }).waitFor();
  assert.equal(await ada.inputValue(), 'inherit');
});

test('standalone iframe runs the shared engine in memory without a host', async t => {
  const { frame, button, messages } = await mount(t, 360, 720, 'light', 'standalone');
  await button('Use dark theme').click();
  await button('Request edits').click();
  await frame.getByText('Edits requested · Receipt recorded').waitFor();
  await button('Audit').click();
  await button('Simulate tamper').click();
  await frame.getByText(/First broken link at receipt #2/).waitFor();
  await inspect(frame, 'dark');
  assert.ok(!(await messages()).some(m => m.method === 'tools/call'));
});

test('limited host allows local scans and gates all server controls', async t => {
  const { frame, button, messages } = await mount(t, 360, 720, 'light', 'limited');
  for (const name of ['Approve', 'Request edits', 'Reject']) assert.ok(await button(name).isDisabled());
  await button('Scan').click();
  await button('Use sample').click();
  await frame.getByText('SSN_SF67TZMVZW6Y').waitFor();
  assert.ok(await button('Submit for review').isDisabled());
  await inspect(frame, 'light');
  await button('Tool Permissions').click();
  assert.ok(await frame.getByRole('combobox', { name: 'Read HR profile' }).isDisabled());
  await button('Audit').click();
  assert.ok(await button('Reset demo').isDisabled());
  assert.ok(!(await messages()).some(m => m.method === 'tools/call'));
});

test('host failures and disconnects require reconnection, with no local fallback writes', async t => {
  const { page, frame, button, ready } = await mount(t, 720, 900, 'dark', 'error');
  await inspect(frame, 'dark');
  await page.evaluate(() => { window.mode = 'connected'; });
  await button('Reconnect').click();
  await ready('connected');
  await page.evaluate(() => { window.mode = 'error'; });
  await button('Reject').click();
  await ready('error');
  assert.ok(await button('Approve').isDisabled());
  await page.evaluate(() => { window.mode = 'connected'; });
  await button('Reconnect').click();
  await ready('connected');
  assert.ok(await button('Approve').isEnabled());
});

test('stale review refreshes without a second decision and host context can revoke writes', async t => {
  const { server, frame, page, ready, button, messages } = await mount(t, 390, 800, 'light', 'connected');
  await server.ok('gf_app_submit_note', { sanitized: 'HR intake' });
  await button('Approve').click();
  await frame.getByRole('alert').filter({ hasText: 'The queue changed' }).waitFor();
  await frame.getByRole('heading', { name: 'HR note review' }).waitFor();
  assert.equal((await server.ok('gf_app_get_state')).receipts.length, 4);
  await page.evaluate(() => document.querySelector('iframe').contentWindow.postMessage({
    jsonrpc: '2.0', method: 'ui/notifications/host-context-changed', params: { readOnly: true, theme: 'dark' },
  }, '*'));
  await ready('limited');
  assert.ok(await button('Approve').isDisabled());
  await inspect(frame, 'dark');
  const calls = (await messages()).filter(m => m.params?.name === 'gf_app_decide_workflow');
  assert.equal(calls.length, 1);
});

test('responsive layouts stay within the pane between the two endpoint widths', async t => {
  const { page, frame, button } = await mount(t, 480, 800, 'light', 'connected');
  for (const view of ['Review', 'Scan', 'Tool Permissions', 'Audit']) {
    await button(view).click();
    for (const width of [375, 390, 412, 480, 481, 540, 600, 601, 640]) {
      await page.setViewportSize({ width, height: 800 });
      await frame.waitForFunction(w => innerWidth === w, width);
      const overflow = await frame.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      assert.equal(overflow, 0, `${view} at ${width}px`);
    }
  }
});
