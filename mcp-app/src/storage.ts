import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { lock } from 'proper-lockfile';
import { applyChange, journal, project, seedWorkspace, type Change, type Workspace } from './workspace';

const path = process.env.GUARDFLOW_MCP_STATE_PATH
  ? resolve(process.env.GUARDFLOW_MCP_STATE_PATH)
  : fileURLToPath(new URL('../guardflow-mcp-state.json', import.meta.url));

async function persist({ revision, receipts }: Workspace) {
  const contents = JSON.stringify(journal.parse({ revision, receipts }));
  const temp = `${path}.${crypto.randomUUID()}.tmp`;
  try {
    await writeFile(temp, contents, { flag: 'wx', mode: 0o600, flush: true });
    await rename(temp, path);
  } finally {
    await rm(temp, { force: true });
  }
}

// Different host views may use separate stdio processes. Read the latest revision
// under the same lock as the commit, and never replace an unreadable file with seeds.
export async function workspace(change?: Change) {
  await mkdir(dirname(path), { recursive: true });
  const release = await lock(path, {
    realpath: false, retries: { retries: 40, minTimeout: 10, maxTimeout: 100, randomize: true },
  });
  try {
    let state: Workspace;
    try {
      state = project(journal.parse(JSON.parse(await readFile(path, 'utf8'))));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      state = await seedWorkspace();
      await persist(state);
    }
    if (!change) return state;
    const next = await applyChange(state, change);
    await persist(next);
    return next;
  } finally {
    await release();
  }
}
