#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { loadTsModule } from './utils/load-ts.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { DATA_CONFIG } = loadTsModule(path.join(root, 'src/config/data.ts'));
const reportDir = path.join(root, 'test-results', 'data-bench');
const baselineFile = path.join(root, 'tests', 'data-baseline.json');
const failures = [];
const measured = {};
const check = (condition, message) => {
  if (!condition) failures.push(message);
};

const recorderFile = path.join(reportDir, 'recorder.json');
const graphFile = path.join(reportDir, 'graph.json');
let found = 0;

if (fs.existsSync(recorderFile)) {
  found += 1;
  const report = JSON.parse(fs.readFileSync(recorderFile, 'utf8'));
  measured.recorderMeanMs = report.recorderMeanMs;
  measured.recorderP95Ms = report.recorderP95Ms;
  measured.csvExportMs = report.csvExportMs;
  check(
    report.recorderMeanMs <= DATA_CONFIG.benchmark.recorderBudgetMs,
    `recorder mean ${report.recorderMeanMs} ms > budget ${DATA_CONFIG.benchmark.recorderBudgetMs} ms`,
  );
  check(
    report.csvExportMs <= DATA_CONFIG.benchmark.csvBudgetMs,
    `CSV export ${report.csvExportMs} ms > budget ${DATA_CONFIG.benchmark.csvBudgetMs} ms`,
  );
  if (report.csvRows !== DATA_CONFIG.benchmark.csvRows) {
    failures.push(`CSV benchmark rows ${report.csvRows} != ${DATA_CONFIG.benchmark.csvRows}`);
  }
  console.log(
    `Data recorder bench: mean ${report.recorderMeanMs} ms p50 ${report.recorderP50Ms} ms p95 ${report.recorderP95Ms} ms (budget ${DATA_CONFIG.benchmark.recorderBudgetMs}), CSV ${report.csvExportMs} ms for ${report.csvRows} rows (budget ${DATA_CONFIG.benchmark.csvBudgetMs} ms)`,
  );
}

if (fs.existsSync(graphFile)) {
  found += 1;
  const report = JSON.parse(fs.readFileSync(graphFile, 'utf8'));
  measured.graphP50Ms = report.graphP50Ms;
  measured.graphP95Ms = report.graphP95Ms;
  measured.graphColdP50Ms = report.graphColdP50Ms;
  check(
    report.graphP50Ms <= DATA_CONFIG.benchmark.graphRedrawBudgetMs,
    `graph redraw p50 ${report.graphP50Ms} ms > budget ${DATA_CONFIG.benchmark.graphRedrawBudgetMs} ms`,
  );
  if (report.series !== 8 || report.points !== 80_000) {
    failures.push(`graph bench shape ${report.series}x${report.points} != 8x80000`);
  }
  console.log(
    `Data graph bench (${report.rendererNote ?? 'headless canvas'}): warm p50 ${report.graphP50Ms} ms p95 ${report.graphP95Ms} ms (budget p50 ${DATA_CONFIG.benchmark.graphRedrawBudgetMs} ms), cold p50 ${report.graphColdP50Ms} ms`,
  );
}

if (found === 0) {
  failures.push('No data benchmark reports found (run data-bench unit/screenshot tests first)');
}

if (fs.existsSync(baselineFile)) {
  const baseline = JSON.parse(fs.readFileSync(baselineFile, 'utf8'));
  const ratioMax = 1.1;
  for (const key of ['recorderMeanMs', 'csvExportMs', 'graphP50Ms']) {
    if (typeof measured[key] === 'number' && typeof baseline[key] === 'number') {
      check(
        measured[key] <= baseline[key] * ratioMax,
        `${key} ${measured[key]} regressed >10% vs baseline ${baseline[key]}`,
      );
    }
  }
}

if (failures.length > 0) {
  console.error('Data benchmark gate failed:');
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}
console.log('Data benchmark gate passed');
