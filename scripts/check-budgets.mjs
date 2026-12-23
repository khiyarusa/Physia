#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { loadTsModule } from './utils/load-ts.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const { BUDGETS } = loadTsModule(path.join(root, 'src/config/budgets.ts'));

if (!fs.existsSync(path.join(dist, 'index.html'))) {
  console.error('dist/index.html not found. Run: pnpm build');
  process.exit(1);
}

const html = fs.readFileSync(path.join(dist, 'index.html'), 'utf8');
const assetRefs = [...html.matchAll(/(?:src|href)="(\.?\/?assets\/[^"]+)"/g)].map((m) => m[1]);
const uniqueRefs = [...new Set(assetRefs)];

const gzipSize = (file) => zlib.gzipSync(fs.readFileSync(file), { level: 9 }).length;
const resolveAsset = (ref) => path.join(dist, ref.replace(/^\.?\//, ''));

let initialJsBytes = 0;
let initialCssBytes = 0;
const rows = [];
for (const ref of uniqueRefs) {
  const file = resolveAsset(ref);
  if (!fs.existsSync(file)) {
    continue;
  }
  const raw = fs.statSync(file).size;
  const gz = gzipSize(file);
  if (file.endsWith('.js')) {
    initialJsBytes += gz;
  } else if (file.endsWith('.css')) {
    initialCssBytes += gz;
  }
  rows.push({
    asset: ref.replace(/^\.\//, ''),
    rawKb: Number((raw / 1024).toFixed(1)),
    gzipKb: Number((gz / 1024).toFixed(1)),
  });
}

const assetsDir = path.join(dist, 'assets');
let fontRawBytes = 0;
let fontGzipBytes = 0;
if (fs.existsSync(assetsDir)) {
  for (const name of fs.readdirSync(assetsDir)) {
    if (name.endsWith('.woff2')) {
      const file = path.join(assetsDir, name);
      fontRawBytes += fs.statSync(file).size;
      fontGzipBytes += gzipSize(file);
    }
  }
}

const initialJsKb = initialJsBytes / 1024;
const initialCssKb = initialCssBytes / 1024;
const fontRawKb = fontRawBytes / 1024;
const fontGzipKb = fontGzipBytes / 1024;

let rendererRawKb = 0;
let rendererGzipKb = 0;
let rendererLazy = false;
const initialHtml = html;
if (fs.existsSync(assetsDir)) {
  for (const name of fs.readdirSync(assetsDir)) {
    if (/^three-.*\.js$/.test(name)) {
      const file = path.join(assetsDir, name);
      rendererRawKb = fs.statSync(file).size / 1024;
      rendererGzipKb = gzipSize(file) / 1024;
      rendererLazy = !initialHtml.includes(`assets/${name}`);
    }
  }
}

const failures = [];
if (initialJsKb > BUDGETS.bundle.initialJsGzipKb) {
  failures.push(
    `initial JS ${initialJsKb.toFixed(1)} KB gzip > ${BUDGETS.bundle.initialJsGzipKb} KB`,
  );
}
if (initialCssKb > BUDGETS.bundle.initialCssGzipKb) {
  failures.push(
    `initial CSS ${initialCssKb.toFixed(1)} KB gzip > ${BUDGETS.bundle.initialCssGzipKb} KB`,
  );
}
if (fontRawKb > BUDGETS.bundle.fontsTotalKb) {
  failures.push(`fonts ${fontRawKb.toFixed(1)} KB > ${BUDGETS.bundle.fontsTotalKb} KB`);
}
if (rendererGzipKb === 0) {
  failures.push('renderer chunk (three-*.js) was not found in dist/assets');
} else {
  if (rendererGzipKb > BUDGETS.renderer.chunkMaxGzipKb) {
    failures.push(
      `renderer chunk ${rendererGzipKb.toFixed(1)} KB gzip > ${BUDGETS.renderer.chunkMaxGzipKb} KB`,
    );
  }
  if (!rendererLazy) {
    failures.push('renderer chunk is referenced by index.html and is not lazy-loaded');
  }
}

const report = {
  budgets: BUDGETS.bundle,
  measured: {
    initialJsGzipKb: Number(initialJsKb.toFixed(2)),
    initialCssGzipKb: Number(initialCssKb.toFixed(2)),
    fontsRawKb: Number(fontRawKb.toFixed(2)),
    fontsGzipKb: Number(fontGzipKb.toFixed(2)),
    rendererChunkGzipKb: Number(rendererGzipKb.toFixed(2)),
    rendererChunkRawKb: Number(rendererRawKb.toFixed(2)),
    rendererChunkLazy: rendererLazy,
  },
  assets: rows,
};

fs.mkdirSync(path.join(dist, 'reports'), { recursive: true });
fs.writeFileSync(path.join(dist, 'reports', 'bundle-report.json'), JSON.stringify(report, null, 2));

console.log('Bundle report:');
for (const row of rows) {
  console.log(`  ${row.asset}: ${row.rawKb} KB raw, ${row.gzipKb} KB gzip`);
}
console.log(
  `  initial JS: ${initialJsKb.toFixed(2)} KB gzip (budget ${BUDGETS.bundle.initialJsGzipKb})`,
);
console.log(
  `  initial CSS: ${initialCssKb.toFixed(2)} KB gzip (budget ${BUDGETS.bundle.initialCssGzipKb})`,
);
console.log(
  `  fonts: ${fontRawKb.toFixed(2)} KB raw / ${fontGzipKb.toFixed(2)} KB gzip (budget ${BUDGETS.bundle.fontsTotalKb} KB)`,
);
console.log(
  `  renderer chunk (three): ${rendererGzipKb.toFixed(2)} KB gzip / ${rendererRawKb.toFixed(2)} KB raw (budget ${BUDGETS.renderer.chunkMaxGzipKb} KB, lazy=${rendererLazy})`,
);

if (failures.length > 0) {
  console.error('Bundle budget failed:');
  for (const failure of failures) {
    console.error(`  - ${failure}`);
  }
  process.exit(1);
}
console.log('Bundle budget passed');
