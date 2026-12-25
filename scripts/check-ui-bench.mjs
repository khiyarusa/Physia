#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { loadTsModule } from './utils/load-ts.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { UI_CONFIG } = loadTsModule(path.join(root, 'src/config/ui.ts'));
const reportDir = path.join(root, 'test-results', 'ui-bench');
const baselineFile = path.join(root, 'tests', 'ui-baseline.json');
const failures = [];
const measured = {};
const check = (condition, message) => {
  if (!condition) failures.push(message);
};

const paletteFile = path.join(reportDir, 'palette.json');
const panelFile = path.join(reportDir, 'panel.json');
let found = 0;
if (fs.existsSync(paletteFile)) {
  found += 1;
  const report = JSON.parse(fs.readFileSync(paletteFile, 'utf8'));
  measured.paletteOpenMs = report.paletteOpenMs;
  measured.paletteQueryMs = report.paletteQueryMs;
  check(
    report.paletteOpenMs <= UI_CONFIG.budgets.paletteOpenMs,
    `palette open ${report.paletteOpenMs} ms > ${UI_CONFIG.budgets.paletteOpenMs} ms`,
  );
  check(
    report.paletteQueryMs <= UI_CONFIG.budgets.paletteQueryMs,
    `palette query ${report.paletteQueryMs} ms > ${UI_CONFIG.budgets.paletteQueryMs} ms`,
  );
  console.log(
    `UI palette bench: open p50 ${report.paletteOpenMs} ms p95 ${report.paletteOpenP95Ms} ms (budget ${UI_CONFIG.budgets.paletteOpenMs}), query p50 ${report.paletteQueryMs} ms p95 ${report.paletteQueryP95Ms} ms (budget ${UI_CONFIG.budgets.paletteQueryMs})`,
  );
}
if (fs.existsSync(panelFile)) {
  found += 1;
  const report = JSON.parse(fs.readFileSync(panelFile, 'utf8'));
  measured.panelOpenMs = report.panelOpenMs;
  check(
    report.panelOpenMs <= UI_CONFIG.budgets.panelOpenMs,
    `panel open ${report.panelOpenMs} ms > ${UI_CONFIG.budgets.panelOpenMs} ms`,
  );
  console.log(
    `UI panel bench: open ${report.panelOpenMs} ms (budget ${UI_CONFIG.budgets.panelOpenMs} ms, headless SwiftShader)`,
  );
}
if (found === 0) failures.push('No UI benchmark reports found');
if (fs.existsSync(baselineFile)) {
  const baseline = JSON.parse(fs.readFileSync(baselineFile, 'utf8'));
  for (const key of ['paletteOpenMs', 'paletteQueryMs', 'panelOpenMs']) {
    if (typeof measured[key] === 'number' && typeof baseline[key] === 'number') {
      check(
        measured[key] <= baseline[key] * (1 + UI_CONFIG.budgets.regressionRatio),
        `${key} ${measured[key]} regressed >10% vs baseline ${baseline[key]}`,
      );
    }
  }
}
if (failures.length > 0) {
  console.error('UI benchmark gate failed:');
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}
console.log('UI benchmark gate passed');
