#!/usr/bin/env node
// Render docs/architecture.svg and docs/architecture-dark.svg to docs/arch-light.png and
// docs/arch-dark.png with headless Chromium. The self-hosted fonts are embedded as data URIs in a
// throwaway HTML page so the PNGs use the real Plus Jakarta Sans / Atkinson Hyperlegible Next /
// Source Code Pro faces. Nothing here touches the network.
//
//   python scripts/generate_svg_diagram.py && node scripts/render_arch_png.mjs
import { createRequire } from 'node:module';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(resolve(ROOT, 'e2e', 'package.json'));
const { chromium } = require('@playwright/test');

const FONT_DIR = resolve(ROOT, 'frontend', 'node_modules', '@fontsource-variable');
const FACES = [
  ['Plus Jakarta Sans Variable', 'plus-jakarta-sans/files/plus-jakarta-sans-latin-wght-normal.woff2', '200 800'],
  ['Atkinson Hyperlegible Next Variable', 'atkinson-hyperlegible-next/files/atkinson-hyperlegible-next-latin-wght-normal.woff2', '200 800'],
  ['Source Code Pro Variable', 'source-code-pro/files/source-code-pro-latin-wght-normal.woff2', '200 900'],
];

const css = FACES.map(([family, file, weight]) => {
  const b64 = readFileSync(resolve(FONT_DIR, file)).toString('base64');
  return `@font-face{font-family:'${family}';font-style:normal;font-weight:${weight};src:url(data:font/woff2;base64,${b64}) format('woff2');}`;
}).join('\n');

const SYSTEM_CHROME = '/usr/bin/google-chrome';
const browser = await chromium.launch(existsSync(SYSTEM_CHROME) ? { executablePath: SYSTEM_CHROME } : {});
const page = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
for (const [svgName, pngName] of [['architecture.svg', 'arch-light.png'], ['architecture-dark.svg', 'arch-dark.png']]) {
  const svg = readFileSync(resolve(ROOT, 'docs', svgName), 'utf8');
  await page.setContent(`<!doctype html><html><head><style>${css}\nhtml,body{margin:0;padding:0}</style></head><body>${svg}</body></html>`);
  await page.evaluate(async () => {
    await Promise.all(['Plus Jakarta Sans Variable', 'Atkinson Hyperlegible Next Variable', 'Source Code Pro Variable'].map((f) => document.fonts.load(`600 20px "${f}"`)));
    await document.fonts.ready;
  });
  const out = resolve(ROOT, 'docs', pngName);
  await page.locator('svg').first().screenshot({ path: out });
  const size = statSync(out).size;
  if (size >= 1_000_000) throw new Error(`${pngName} is ${size} bytes; must stay under 1 MB`);
  console.log(`wrote docs/${pngName} (${size.toLocaleString()} bytes)`);
}
await browser.close();
