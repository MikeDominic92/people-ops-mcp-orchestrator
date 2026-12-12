import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

export const uri = 'ui://guardflow/console.html';
export const canaries = [
  '123-45-6789', '$195,000', '4111 1111 1111 1111', 'DE89370400440532013000',
  'ADA ergonomic accommodation', 'chronic migraine', 'canary@review.invalid',
  'EMP-1042', '555-014-8821', '742 Evergreen Terrace',
];
export const note = canaries.join('. ');
export const leaks = text => canaries.filter(value => text.includes(value));

export async function start(t, path) {
  if (!path) {
    await mkdir('test-results', { recursive: true });
    const dir = await mkdtemp(resolve('test-results/run-'));
    t.after(() => rm(dir, { recursive: true, force: true }));
    path = join(dir, 'guardflow-mcp-state.json');
  }
  const transport = new StdioClientTransport({
    command: process.execPath, args: ['dist/server.mjs'],
    env: { GUARDFLOW_MCP_STATE_PATH: path }, stderr: 'pipe',
  });
  let stderr = '';
  transport.stderr.on('data', bytes => { stderr += bytes; });
  const client = new Client({ name: 'guardflow-test-host', version: '1.0.0' }, {
    capabilities: { extensions: { 'io.modelcontextprotocol/ui': { mimeTypes: ['text/html;profile=mcp-app'] } } },
  });
  t.after(async () => {
    await client.close();
    assert.equal(stderr, '');
  });
  // The SDK exchanges initialize and notifications/initialized over real stdio.
  await client.connect(transport);
  assert.ok(transport.pid);
  const call = (name, args = {}) => client.callTool({ name, arguments: args });
  async function ok(name, args) {
    const result = await call(name, args);
    assert.equal(result.isError, false, result.content[0].text);
    return result.structuredContent;
  }
  async function refused(name, args, code) {
    const result = await call(name, args);
    assert.equal(result.isError, true);
    assert.equal(result.structuredContent.code, code);
    assert.deepEqual(leaks(JSON.stringify(result)), []);
    return result.structuredContent;
  }
  return { client, call, ok, refused, path };
}
