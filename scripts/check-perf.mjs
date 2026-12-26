#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { loadTsModule } from './utils/load-ts.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { PERF_BUDGETS } = loadTsModule(path.join(root, 'src/config/performance.ts'));
const reportFile = path.join(root, 'test-results', 'perf', 'report.json');
if (!fs.existsSync(reportFile)) {
  console.error('Perf report missing: run perf.spec first');
  process.exit(1);
}
const report = JSON.parse(fs.readFileSync(reportFile, 'utf8'));
const failures = [];
const check = (ok, message) => {
  if (!ok) failures.push(message);
};
check(
  report.heapPeakMb <= PERF_BUDGETS.tiers.medium.heapMb,
  `heap peak ${report.heapPeakMb} MB > ${PERF_BUDGETS.tiers.medium.heapMb} MB`,
);
check(
  Math.abs(report.leakSlopeMbPerMin) <= PERF_BUDGETS.common.leakSlopeMbPerMin,
  `leak slope ${report.leakSlopeMbPerMin} MB/min > ${PERF_BUDGETS.common.leakSlopeMbPerMin} MB/min`,
);
check(
  report.longestLongTaskMs <= PERF_BUDGETS.common.longTaskMs,
  `longest long task ${report.longestLongTaskMs} ms > ${PERF_BUDGETS.common.longTaskMs} ms`,
);
const baselineFile = path.join(root, 'tests', 'perf-baseline.json');
if (fs.existsSync(baselineFile)) {
  const baseline = JSON.parse(fs.readFileSync(baselineFile, 'utf8'));
  if (typeof baseline.heapPeakMb === 'number') {
    check(
      report.heapPeakMb <= baseline.heapPeakMb * (1 + PERF_BUDGETS.common.regressionRatio),
      `heap peak ${report.heapPeakMb} regressed >10% vs baseline ${baseline.heapPeakMb}`,
    );
  }
}
console.log(
  `Perf soak (${report.profile}): heap ${report.heapStartMb}→peak ${report.heapPeakMb} MB, slope ${report.leakSlopeMbPerMin} MB/min (R² ${report.leakR2}), long tasks ${report.longTaskCount} max ${report.longestLongTaskMs} ms`,
);
if (failures.length > 0) {
  console.error('Performance gate failed:');
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}
console.log('Performance gate passed');
