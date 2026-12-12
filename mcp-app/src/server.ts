import { readFile } from 'node:fs/promises';
import { RESOURCE_MIME_TYPE } from '@modelcontextprotocol/ext-apps/server';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema, ErrorCode, ListResourcesRequestSchema, ListToolsRequestSchema,
  McpError, ReadResourceRequestSchema, type CallToolResult, type Tool,
} from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { SEED } from '@gf-engine/crypto';
import { simulateTamper, verifyChain } from '@gf-engine/ledger';
import { NOTE_LIMIT, scanNote } from './privacy';
import { workspace } from './storage';
import { checkPermission, decision, Refusal, role, setting, SIMULATION, tool, workflowId } from './workspace';

const uri = 'ui://guardflow/console.html';
const html = await readFile(new URL('./ui/console.html', import.meta.url), 'utf8');
if (Buffer.byteLength(html) >= 10 * 1024 * 1024) throw new Error('Console exceeds the host size limit');
const resource = {
  uri, name: 'GuardFlow', mimeType: RESOURCE_MIME_TYPE,
  _meta: { ui: { csp: { connectDomains: [], resourceDomains: [], frameDomains: [] } } },
};
const server = new Server({ name: 'guardflow', version: '1.0.0' }, {
  capabilities: { tools: {}, resources: {} },
});
server.setRequestHandler(ListResourcesRequestSchema, () => ({ resources: [resource] }));
server.setRequestHandler(ReadResourceRequestSchema, ({ params }) => {
  if (params.uri !== uri) throw new McpError(ErrorCode.InvalidParams, 'Unknown GuardFlow resource');
  return { contents: [{ ...resource, text: html }] };
});

const model = { ui: { visibility: ['model', 'app'] } };
const appOnly = { ui: { visibility: ['app'] } };
const consoleMeta = {
  ui: { ...model.ui, resourceUri: uri },
  'com.google.antigravity/ui': {
    surface: 'aux_pane', hideFloatingComposer: true,
    entrypoints: [
      { type: 'aux_pane', title: 'GuardFlow', hideFloatingComposer: true },
      { type: 'global', title: 'GuardFlow' },
    ],
  },
};
const definitions: Tool[] = [];
const handlers = new Map<string, (args: unknown) => Promise<CallToolResult>>();

function reply(structuredContent: Record<string, unknown>, text: string, isError = false): CallToolResult {
  return { content: [{ type: 'text', text }], structuredContent, isError };
}

// Validate against exactly the published schemas. Do not echo validation errors:
// unknown keys, as well as their values, could contain personal information.
function register<T extends z.ZodObject>(
  name: string, description: string, meta: Tool['_meta'], schema: T,
  run: (args: z.output<T>) => Promise<CallToolResult>, writes = false,
) {
  definitions.push({
    name, description, _meta: meta,
    inputSchema: z.toJSONSchema(schema, { target: 'draft-7' }) as Tool['inputSchema'],
    annotations: { readOnlyHint: !writes, destructiveHint: name === 'gf_app_reset_demo', openWorldHint: false },
  });
  handlers.set(name, async args => {
    const parsed = schema.safeParse(args);
    if (!parsed.success) throw new Refusal('INVALID_INPUT', 'Check the tool arguments and try again.');
    return run(parsed.data);
  });
}

const empty = z.strictObject({});
const revision = z.int().positive();
register('open_guardflow_console', 'Open the synthetic GuardFlow HR review workspace.', consoleMeta, empty, async () => {
  const { workflows, receipts, revision } = await workspace();
  const pending = workflows.filter(w => !w.decision).length;
  return reply({ synthetic: true, seed: SEED, resourceUri: uri, pending, receipts: receipts.length, revision },
    `GuardFlow synthetic workspace with ${pending} pending reviews and ${receipts.length} audit receipts.`);
});

register('scan_hr_note', 'Tokenize sensitive fields in a synthetic note without storing it.', model,
  z.strictObject({ text: z.string().min(1).max(NOTE_LIMIT) }), async ({ text }) => {
    const { sanitized, spans, withheld, leaks } = await scanNote(text);
    return reply({ sanitized, withheld, redaction_count: spans.length, leaks, seed: SEED }, sanitized);
  });

register('check_tool_permission', 'Check scope, proposal and human write limits. No tool executes.', model,
  z.strictObject({ role, tool }), async args => {
    const { verdict, ...scope } = checkPermission((await workspace()).overrides, args.role, args.tool);
    const text = [verdict, scope.policy_rule, ...scope.sod_conflicts].join(' · ');
    // Out-of-scope reads and drafts are refusals. Never label them as reads,
    // proposals or human-gated writes.
    if (verdict === 'BLOCKED_RBAC') return reply({ ...scope, code: verdict }, text, true);
    return reply({ ...scope, verdict }, text);
  });

async function verify(simulate: boolean) {
  const { receipts } = await workspace();
  const report = simulate ? await simulateTamper(receipts, 2) : await verifyChain(receipts);
  return reply({ ...report, simulated: simulate }, report.valid
    ? `All ${report.total} receipts verified.`
    : `${simulate ? 'Simulation. ' : ''}First broken link at receipt #${report.first_broken_seq}.`);
}
register('verify_audit_chain', 'Check SHA-256 receipts. Optionally change receipt #2 on a copy.', model,
  z.strictObject({ simulate_tamper: z.boolean().optional() }), args => verify(!!args.simulate_tamper));

register('gf_app_get_state', 'Load the current synthetic review queue and receipts.', appOnly, empty,
  async () => reply(await workspace(), 'Review queue loaded.'));
register('gf_app_submit_note', 'Submit only the locally sanitized intake.', appOnly,
  z.strictObject({ sanitized: z.string().trim().min(1).max(NOTE_LIMIT * 6) }),
  async args => reply(await workspace({ name: 'gf_app_submit_note', args }), 'Intake recorded.'), true);
register('gf_app_decide_workflow', `Record a ${SIMULATION} by Elena Vance (HRBP Approver).`, appOnly,
  z.strictObject({ workflow_id: workflowId, decision, expected_revision: revision }),
  async args => reply(await workspace({ name: 'gf_app_decide_workflow', args }), `Decision recorded in the ${SIMULATION}.`), true);
register('gf_app_toggle_rbac_override', 'Set or cycle one permission subject to separation of duties.', appOnly,
  z.strictObject({ role, tool, override: setting.optional(), expected_revision: revision.optional() }),
  async args => reply(await workspace({ name: 'gf_app_toggle_rbac_override', args }), 'Permission updated.'), true);
register('gf_app_simulate_tamper', 'Simulate an edit to receipt #2 without changing the log.', appOnly, empty, () => verify(true));
register('gf_app_reset_demo', 'Restore the synthetic review queue.', appOnly,
  z.strictObject({ expected_revision: revision.optional() }),
  async args => reply(await workspace({ name: 'gf_app_reset_demo', args }), 'Demo reset.'), true);

server.setRequestHandler(ListToolsRequestSchema, () => ({ tools: definitions }));
server.setRequestHandler(CallToolRequestSchema, async ({ params }) => {
  const handler = handlers.get(params.name);
  if (!handler) throw new McpError(ErrorCode.InvalidParams, 'Unknown GuardFlow tool');
  try {
    return await handler(params.arguments ?? {});
  } catch (error) {
    if (error instanceof Refusal) {
      return reply({ code: error.code, sod_conflicts: error.conflicts }, [error.message, ...error.conflicts].join(' '), true);
    }
    return reply({ code: 'UNAVAILABLE' }, 'GuardFlow could not complete the request. Check workspace access.', true);
  }
});
await server.connect(new StdioServerTransport());
