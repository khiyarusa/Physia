#!/usr/bin/env node
/**
 * Stage 20 v2 budget gate. Validates the frozen V2_BUDGETS contract and fails
 * when any recorded baseline/report exceeds a frozen ceiling.
 */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { loadTsModule } from './utils/load-ts.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { V2_BUDGETS, BUDGETS } = loadTsModule(path.join(root, 'src/config/budgets.ts'));
const TIERS = ['potato', 'low', 'medium', 'high', 'ultra'];
const failures = [];

function readJsonIfExists(rel) {
  const file = path.join(root, rel);
  if (!fs.existsSync(file)) return null;
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function checkMax(label, value, max) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    failures.push(`${label} missing or non-finite (${value})`);
    return;
  }
  if (value > max) {
    failures.push(`${label} = ${value} exceeds frozen max ${max}`);
  }
}

// Contract sanity: monotonic tiers and no looser than v1 ceilings.
for (let i = 1; i < TIERS.length; i += 1) {
  const prevHero = V2_BUDGETS.fps.heroFpsFloor[TIERS[i - 1]];
  const hero = V2_BUDGETS.fps.heroFpsFloor[TIERS[i]];
  const prevLab = V2_BUDGETS.fps.heaviestLabFpsFloor[TIERS[i - 1]];
  const lab = V2_BUDGETS.fps.heaviestLabFpsFloor[TIERS[i]];
  if (hero < prevHero) failures.push(`heroFpsFloor not monotonic at ${TIERS[i]}`);
  if (lab < prevLab) failures.push(`heaviestLabFpsFloor not monotonic at ${TIERS[i]}`);
}
if (V2_BUDGETS.bundle.initialJsGzipKbMax > BUDGETS.bundle.initialJsGzipKb) {
  failures.push('v2 initial JS budget looser than v1');
}
if (V2_BUDGETS.bundle.initialCssGzipKbMax > BUDGETS.bundle.initialCssGzipKb) {
  failures.push('v2 initial CSS budget looser than v1');
}
if (V2_BUDGETS.layout.canvasMinRatio < 0.75) {
  failures.push('v2 canvas min ratio below 75% plan floor');
}

const baseline = readJsonIfExists('docs/qa/v2-baselines.json');
if (baseline) {
  const m = baseline.measured ?? {};
  if (m.initialJsGzipKb !== undefined) {
    checkMax('initialJsGzipKb', m.initialJsGzipKb, V2_BUDGETS.bundle.initialJsGzipKbMax);
  }
  if (m.initialCssGzipKb !== undefined) {
    checkMax('initialCssGzipKb', m.initialCssGzipKb, V2_BUDGETS.bundle.initialCssGzipKbMax);
  }
  if (m.fontsRawKb !== undefined) {
    checkMax('fontsRawKb', m.fontsRawKb, V2_BUDGETS.bundle.fontsTotalKbMax);
  }
  if (m.rendererChunkGzipKb !== undefined) {
    checkMax(
      'rendererChunkGzipKb',
      m.rendererChunkGzipKb,
      V2_BUDGETS.bundle.rendererChunkGzipKbMax,
    );
  }
  if (m.heapPeakMb !== undefined) {
    checkMax('heapPeakMb', m.heapPeakMb, V2_BUDGETS.memory.heapPeakMbMax);
  }
  if (m.longestTaskMs !== undefined) {
    checkMax('longestTaskMs', m.longestTaskMs, V2_BUDGETS.memory.longestTaskMsMax);
  }
}

const bundleReport = readJsonIfExists('dist/reports/bundle-report.json');
if (bundleReport?.measured) {
  const meas = bundleReport.measured;
  checkMax('dist initialJsGzipKb', meas.initialJsGzipKb, V2_BUDGETS.bundle.initialJsGzipKbMax);
  checkMax('dist initialCssGzipKb', meas.initialCssGzipKb, V2_BUDGETS.bundle.initialCssGzipKbMax);
  checkMax('dist fontsRawKb', meas.fontsRawKb, V2_BUDGETS.bundle.fontsTotalKbMax);
  checkMax(
    'dist rendererChunkGzipKb',
    meas.rendererChunkGzipKb,
    V2_BUDGETS.bundle.rendererChunkGzipKbMax,
  );
}

for (const rel of ['docs/qa/v2-inventory.json', 'docs/qa/v2-baselines.json']) {
  if (!fs.existsSync(path.join(root, rel))) {
    failures.push(`${rel} missing (stage 20 evidence artifact)`);
  }
}

if (failures.length > 0) {
  console.error(`v2 budget check failed (${failures.length}):`);
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}
console.log('v2 budget check passed: frozen budgets consistent and baselines within ceilings');
