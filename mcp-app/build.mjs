import { readdir, stat, writeFile } from 'node:fs/promises';
import { relative, resolve } from 'node:path';
import { build as esbuild } from 'esbuild';
import { build as vite } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

const alias = { '@gf-engine': resolve('../frontend/src/engine') };
const { metafile } = await esbuild({
  entryPoints: ['src/server.ts'],
  outfile: 'dist/server.mjs',
  bundle: true,
  alias,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  banner: { js: 'import { createRequire } from "node:module"; const require = createRequire(import.meta.url);' },
  metafile: true,
});
await writeFile('dist/server.meta.json', JSON.stringify(metafile, null, 2));

// Capture Rollup's rendered modules before singlefile removes the inlined chunk.
const modules = {};
await vite({
  root: 'src/ui',
  esbuild: { charset: 'ascii' },
  resolve: { alias },
  plugins: [
    {
      name: 'guardflow-rendered-modules',
      generateBundle(_, bundle) {
        for (const chunk of Object.values(bundle)) {
          if (chunk.type !== 'chunk') continue;
          for (const [id, { renderedLength, renderedExports }] of Object.entries(chunk.modules)) {
            if (!renderedLength || id.startsWith('\0')) continue;
            const path = relative(process.cwd(), id).replaceAll('\\', '/');
            modules[path] = { renderedLength, renderedExports };
          }
        }
      },
    },
    viteSingleFile(),
  ],
  build: {
    outDir: resolve('dist/ui'),
    emptyOutDir: true,
    target: 'es2022',
    modulePreload: false,
    rollupOptions: { input: resolve('src/ui/console.html') },
  },
});
const html = 'dist/ui/console.html';
const bytes = (await stat(html)).size;
if (bytes >= 10 * 1024 * 1024 || (await readdir('dist/ui')).length !== 1) {
  throw new Error('Expected one HTML file under 10 MiB');
}
await writeFile('dist/ui-graph.json', JSON.stringify({ html, bytes, modules }, null, 2));
