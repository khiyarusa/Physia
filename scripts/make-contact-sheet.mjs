#!/usr/bin/env node
/**
 * Builds human-readable contact sheets from test-results/audit-matrix PNGs
 * using Playwright Chromium. Usage: node scripts/make-contact-sheet.mjs [outDir]
 */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const srcDir = path.join(root, 'test-results/audit-matrix');
const outDir = process.argv[2] ? path.resolve(process.argv[2]) : path.join(root, 'docs/qa');
if (!fs.existsSync(srcDir)) {
  console.error(`Missing ${srcDir}. Run the audit matrix first.`);
  process.exit(1);
}
const files = fs
  .readdirSync(srcDir)
  .filter((f) => f.endsWith('.png'))
  .sort();
if (files.length === 0) {
  console.error('No screenshots found.');
  process.exit(1);
}

const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });

const groups = [
  { viewport: '1280x800', theme: 'light', name: '1280x800-light' },
  { viewport: '1280x800', theme: 'dark', name: '1280x800-dark' },
  { viewport: '1920x1080', theme: 'light', name: '1920x1080-light' },
  { viewport: '1920x1080', theme: 'dark', name: '1920x1080-dark' },
];

for (const group of groups) {
  const items = files.filter(
    (f) => f.includes(`-${group.viewport}-`) && f.endsWith(`-${group.theme}.png`),
  );
  if (items.length === 0) continue;
  const cards = items
    .map((file) => {
      const label = file.replace(`-${group.viewport}`, '').replace(`-${group.theme}.png`, '');
      return `<figure><img src="file://${path.join(srcDir, file)}" alt="${label}"/><figcaption>${label}</figcaption></figure>`;
    })
    .join('\n');
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
    body{margin:24px;background:#0f1526;color:#edf1fa;font:14px/1.4 system-ui,sans-serif}
    h1{font-size:20px;margin:0 0 16px}
    .grid{display:grid;grid-template-columns:repeat(4,1fr);gap:14px}
    figure{margin:0;background:#151b2d;border-radius:10px;overflow:hidden;border:1px solid #2a3552}
    img{width:100%;display:block}
    figcaption{padding:6px 8px;font-size:12px;color:#9aa8c7}
  </style></head><body><h1>Physia stage 20 audit contact sheet — ${group.name} (${items.length} screens)</h1><div class="grid">${cards}</div></body></html>`;
  const tmp = path.join(outDir, `_contact-${group.name}.html`);
  fs.writeFileSync(tmp, html, 'utf8');
  await page.goto(`file://${tmp}`);
  await page.waitForLoadState('networkidle');
  const out = path.join(outDir, `stage-20-contact-sheet-${group.name}.png`);
  await page.screenshot({ path: out, fullPage: true });
  fs.unlinkSync(tmp);
  console.log(`Wrote ${path.relative(root, out)} (${items.length} screens)`);
}
await browser.close();
