import { execFileSync, spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { start } from './client.mjs';

const root = resolve(import.meta.dirname, '../..');
const options = { cwd: root, env: { ...process.env, PYTHONPATH: root }, encoding: 'utf8' };

// Non-login npm runners may put a different Python first on PATH. Probe only
// the dependency here so failures in the real backend probe always surface.
function backendPython() {
  const configured = process.env.PYTHON || process.env.PY;
  if (configured) return configured;
  const venvs = [process.env.VIRTUAL_ENV, join(root, '.venv'), join(root, 'venv'), join(homedir(), 'venv')];
  const binary = process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python';
  const candidates = ['python3', 'python', ...venvs.filter(Boolean).map(dir => join(dir, binary))];
  const python = candidates.find(cmd =>
    spawnSync(cmd, ['-B', '-c', 'import sqlalchemy'], options).status === 0);
  assert.ok(python, 'Set PYTHON to an interpreter with SQLAlchemy from the repository requirements.txt');
  return python;
}

const reference = JSON.parse(execFileSync(backendPython(), ['-B', 'mcp-app/tests/python_reference.py'], options));

test('backend SSN detection + repository Python HMAC match Node stdio', async t => {
  const { ok } = await start(t);
  const result = await ok('scan_hr_note', { text: '123-45-6789' });
  assert.equal(reference.token, 'SSN_SF67TZMVZW6Y');
  assert.equal(result.sanitized, reference.token);
});

test('measure native backend scope differences and compare SHA-256 tamper detection', async t => {
  const { ok, call } = await start(t);
  const differences = [];
  assert.equal(reference.native.length, 9);
  for (const [role, tool, allowed] of reference.native) {
    const { structuredContent: check } = await call('check_tool_permission', { role, tool });
    if (check.allowed !== allowed) differences.push({ role, tool, python: allowed, node: check.allowed });
  }
  t.diagnostic(`Native permission differences: ${JSON.stringify(differences)}`);
  for (const diff of differences) {
    assert.deepEqual(diff, { role: 'hiring_manager', tool: 'draft_onboarding_checklist', python: false, node: true });
  }
  const reports = [];
  for (const simulate_tamper of [false, true]) {
    const result = await ok('verify_audit_chain', { simulate_tamper });
    reports.push([result.valid, result.verified, result.first_broken_seq]);
  }
  assert.deepEqual(reference.audit, [[true, 3, null], [false, 1, 2]]);
  assert.deepEqual(reports, reference.audit);
});

test('Python CP5 policy fixtures vs stdio for all 25 scopes and SOD-01 through SOD-03', async t => {
  const { ok, refused, call } = await start(t);
  assert.equal(reference.matrix.length, 25);
  for (const [role, tool, effective, verdict, conflicts] of reference.matrix) {
    const result = verdict === 'BLOCKED_RBAC'
      ? await refused('check_tool_permission', { role, tool }, verdict)
      : await ok('check_tool_permission', { role, tool });
    assert.equal(result.effective, effective, [role, tool].join(' '));
    assert.equal(result.verdict ?? result.code, verdict, [role, tool].join(' '));
    assert.deepEqual(result.sod_conflicts, conflicts);
    if (!conflicts.length) continue;
    const denial = await refused('gf_app_toggle_rbac_override', { role, tool, override: 'grant' }, 'SOD_CONFLICT');
    assert.deepEqual(denial.sod_conflicts, conflicts);
    assert.equal((await call('check_tool_permission', { role, tool })).structuredContent.effective, false);
  }
});
