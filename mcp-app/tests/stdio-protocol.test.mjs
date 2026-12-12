import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dirname } from 'node:path';
import { readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { canaries, leaks, note, start, uri } from './client.mjs';

const get = 'gf_app_get_state';
const submit = 'gf_app_submit_note';
const decide = 'gf_app_decide_workflow';
const toggle = 'gf_app_toggle_rbac_override';
const reset = 'gf_app_reset_demo';
const tamper = 'gf_app_simulate_tamper';
const open = 'open_guardflow_console';
const scan = 'scan_hr_note';
const check = 'check_tool_permission';
const verify = 'verify_audit_chain';

test('initialize, tools/list, Antigravity entrypoints and single-file resource over stdio', async t => {
  const { client, ok } = await start(t);
  assert.equal(client.getServerVersion().name, 'guardflow');
  assert.deepEqual(client.getServerCapabilities(), { tools: {}, resources: {} });
  const { tools } = await client.listTools();
  assert.equal(tools.length, 10);
  for (const name of [open, scan, check, verify, get, submit, decide, toggle, tamper, reset]) {
    const tool = tools.find(def => def.name === name);
    assert.equal(tool.inputSchema.additionalProperties, false);
    assert.deepEqual(tool._meta.ui.visibility, name.startsWith('gf_app_') ? ['app'] : ['model', 'app']);
  }
  const launch = tools.find(t => t.name === open);
  assert.deepEqual(launch.inputSchema.properties, {});
  assert.equal(launch._meta.ui.resourceUri, uri);
  const google = launch._meta['com.google.antigravity/ui'];
  assert.equal(google.surface, 'aux_pane');
  assert.equal(google.hideFloatingComposer, true);
  assert.deepEqual(google.entrypoints.map(e => e.type), ['aux_pane', 'global']);
  const summary = await ok(open, {});
  assert.equal(summary.synthetic, true);
  assert.equal(summary.seed, 20261207);
  assert.ok(summary.pending > 0);
  const { resources } = await client.listResources();
  const { contents } = await client.readResource({ uri });
  assert.equal(resources.length, 1);
  assert.equal(contents.length, 1);
  for (const resource of [resources[0], contents[0]]) {
    assert.equal(resource.uri, uri);
    assert.equal(resource.mimeType, 'text/html;profile=mcp-app');
    assert.deepEqual(resource._meta.ui.csp, { connectDomains: [], resourceDomains: [], frameDomains: [] });
  }
  const html = contents[0].text;
  assert.equal(html, await readFile('dist/ui/console.html', 'utf8'));
  assert.ok(Buffer.byteLength(html) < 10 * 1024 * 1024);
  assert.deepEqual(await readdir('dist/ui'), ['console.html']);
  assert.doesNotMatch(html, /<script[^>]+src=|<link[^>]+href=|fonts\.(googleapis|gstatic)\.com|[\u2013\u2014]/i);
  await assert.rejects(client.readResource({ uri: 'ui://guardflow/missing.html' }));
});

test('both build graphs contain rendered code from the five original engine files', async () => {
  const node = JSON.parse(await readFile('dist/server.meta.json', 'utf8'));
  const ui = JSON.parse(await readFile('dist/ui-graph.json', 'utf8'));
  assert.equal(ui.bytes, (await stat(ui.html)).size);
  for (const [file, symbol] of Object.entries({
    'pii-core': 'scanText', crypto: 'deriveWorkspaceKey', rbac: 'sodViolations',
    ledger: 'verifyChain', seedData: 'seedRuns',
  })) {
    const path = `../frontend/src/engine/${file}.ts`;
    assert.equal(node.inputs[path].bytes, (await stat(path)).size);
    assert.ok(node.outputs['dist/server.mjs'].inputs[path].bytesInOutput > 0);
    assert.ok(ui.modules[path].renderedLength > 0);
    assert.ok(ui.modules[path].renderedExports.includes(symbol));
  }
});

test('local canaries, server re-scan, positive leak controls and atomic token-only persistence', async t => {
  const { path, ok, refused } = await start(t);
  const state = await ok(get);
  const before = await stat(path);
  const single = await ok(scan, { text: canaries[0] });
  assert.equal(single.sanitized, 'SSN_SF67TZMVZW6Y');
  const result = await ok(scan, { text: note });
  assert.equal(result.redaction_count, canaries.length);
  assert.equal(result.leaks, 0);
  assert.deepEqual(leaks(JSON.stringify(result)), []);
  for (const raw of canaries) await refused(submit, { sanitized: raw }, 'UNSAFE_NOTE');
  await refused(submit, { sanitized: 'Safe', [note]: note }, 'INVALID_INPUT');
  await refused(check, { role: note, tool: 'update_comp_band' }, 'INVALID_INPUT');
  await refused(decide, { workflow_id: state.workflows[0].workflow_id,
    decision: 'approve', expected_revision: state.revision, reviewer: note }, 'INVALID_INPUT');
  assert.equal((await stat(path)).ino, before.ino);
  const saved = await ok(submit, { sanitized: 'Private prose canary ' + result.sanitized });
  assert.equal(saved.revision, state.revision + 1);
  assert.ok(saved.workflows.at(-1).tokens.includes(single.sanitized));
  const after = await stat(path);
  assert.notEqual(after.ino, before.ino, 'commit must replace the original inode');
  assert.equal(after.mode & 0o777, 0o600);
  assert.deepEqual(await readdir(dirname(path)), ['guardflow-mcp-state.json']);
  const bytes = await readFile(path, 'utf8');
  assert.deepEqual(leaks(bytes), []);
  assert.ok(!bytes.includes('Private prose canary'));
  assert.ok(bytes.includes(single.sanitized));
  // Positive control: the identical detector must find every injected value.
  const tainted = { ...JSON.parse(bytes), injected: { note } };
  assert.deepEqual(leaks(JSON.stringify(tainted)), canaries);
  assert.deepEqual(await (await start(t, path)).ok(get), saved);
});

test('separation of duties refuses grants and unsafe restoration of inherited permissions', async t => {
  const { ok, refused } = await start(t);
  const original = await ok(get);
  for (const [role, tool, conflicts] of [
    ['people_ops', 'update_comp_band', ['SOD-01', 'SOD-02']],
    ['audit_observer', 'revoke_okta_session', ['SOD-01']],
    ['hrbp_approver', 'draft_onboarding_checklist', ['SOD-02']],
    ['hiring_manager', 'export_ada_record', ['SOD-03']],
  ]) {
    const result = await refused(toggle, { role, tool, override: 'grant' }, 'SOD_CONFLICT');
    assert.deepEqual(result.sod_conflicts, conflicts);
    const permission = tool === 'revoke_okta_session' || tool === 'update_comp_band'
      ? await ok(check, { role, tool }) : await refused(check, { role, tool }, 'BLOCKED_RBAC');
    assert.equal(permission.effective, false);
    assert.deepEqual(permission.sod_conflicts, conflicts);
  }
  assert.deepEqual(await ok(get), original);
  const role = 'hrbp_approver';
  const write = { role, tool: 'update_comp_band' };
  const draft = { role, tool: 'draft_onboarding_checklist' };
  await ok(toggle, { ...write, override: 'revoke' });
  await ok(toggle, draft);
  assert.equal((await ok(check, draft)).verdict, 'PROPOSE_ONLY');
  await refused(toggle, { ...write, override: 'inherit' }, 'SOD_CONFLICT');
  assert.equal((await ok(check, write)).effective, false);
  assert.equal((await ok(verify)).valid, true);
});

test('server fixes the approver, serializes competing stdio clients and rejects stale decisions across reset', async t => {
  const first = await start(t);
  const second = await start(t, first.path);
  const state = await first.ok(get);
  const args = { workflow_id: state.workflows[0].workflow_id, decision: 'approve', expected_revision: state.revision };
  const results = await Promise.all([first.call(decide, args), second.call(decide, args)]);
  assert.equal(results.filter(r => !r.isError).length, 1);
  assert.equal(results.find(r => r.isError).structuredContent.code, 'STALE_REVISION');
  const updated = await first.ok(get);
  const decision = updated.workflows[0].decision;
  assert.equal(decision.label, 'synthetic human-approval simulation');
  assert.equal(decision.reviewer, 'Elena Vance');
  assert.equal(decision.role, 'hrbp_approver');
  assert.equal(updated.receipts.length, state.receipts.length + 1);
  await first.refused(decide, { ...args, expected_revision: updated.revision }, 'ALREADY_DECIDED');
  await first.refused(decide, { ...args, workflow_id: state.workflows[1].workflow_id }, 'STALE_REVISION');
  const fresh = await first.ok(reset);
  assert.deepEqual(fresh.workflows, state.workflows);
  await second.refused(decide, args, 'STALE_REVISION');
});

test('tamper proof runs on a copy, actual disk edit fails verification and blocks additional receipts', async t => {
  const { ok, refused, path } = await start(t);
  const clean = await ok(verify);
  assert.equal(clean.valid, true);
  const simulated = await ok(verify, { simulate_tamper: true });
  assert.equal(simulated.valid, false);
  assert.equal(simulated.first_broken_seq, 2);
  assert.deepEqual(await ok(tamper), simulated);
  assert.deepEqual(await ok(verify), clean);
  const log = JSON.parse(await readFile(path, 'utf8'));
  log.receipts[1].payload.sanitized_sha256 = '0'.repeat(64);
  await writeFile(path, JSON.stringify(log));
  assert.equal((await ok(verify)).first_broken_seq, 2);
  await refused(submit, { sanitized: 'HR intake' }, 'BROKEN_CHAIN');
  assert.equal((await ok(get)).receipts.length, clean.total);
  await writeFile(path, '{');
  await refused(get, {}, 'UNAVAILABLE');
  assert.equal(await readFile(path, 'utf8'), '{');
});
