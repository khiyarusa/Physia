#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { loadTsModule } from './utils/load-ts.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { BUDGETS } = loadTsModule(path.join(root, 'src/config/budgets.ts'));
const { TIER_CONFIG } = loadTsModule(path.join(root, 'src/config/quality.ts'));
const reportDir = path.join(root, 'test-results', 'render-bench');
const baselineFile = path.join(root, 'tests', 'render-baseline.json');

if (!fs.existsSync(reportDir)) {
  console.error('No render-bench reports found. Run Playwright render tests first.');
  process.exit(1);
}

const reports = new Map();
for (const file of fs.readdirSync(reportDir)) {
  if (!file.endsWith('.json') || file === 'summary.json') {
    continue;
  }
  reports.set(
    file.replace(/\.json$/, ''),
    JSON.parse(fs.readFileSync(path.join(reportDir, file), 'utf8')),
  );
}

const failures = [];
const check = (condition, message) => {
  if (!condition) {
    failures.push(message);
  }
};

// Budget gates (deep/01 §4, §11, stage 01 §12)
for (const [name, report] of reports) {
  if (name.startsWith('hero-low-')) {
    const stats = report.stats;
    check(
      stats.drawCalls <= BUDGETS.renderer.heroDrawCallsLowMax,
      `${name} drawCalls ${stats.drawCalls} > ${BUDGETS.renderer.heroDrawCallsLowMax}`,
    );
    check(
      stats.triangles <= BUDGETS.renderer.heroTrianglesLowMax,
      `${name} triangles ${stats.triangles} > ${BUDGETS.renderer.heroTrianglesLowMax}`,
    );
  }
  if (name.startsWith('hero-high-')) {
    const stats = report.stats;
    check(
      stats.drawCalls <= TIER_CONFIG.high.maxDrawCalls,
      `${name} drawCalls ${stats.drawCalls} > ${TIER_CONFIG.high.maxDrawCalls}`,
    );
    check(
      stats.triangles <= TIER_CONFIG.high.maxTriangles,
      `${name} triangles ${stats.triangles} > ${TIER_CONFIG.high.maxTriangles}`,
    );
  }
}
const medium = reports.get('hero-medium');
check(Boolean(medium), 'missing hero-medium report');
if (medium) {
  check(
    medium.before.drawCalls <= BUDGETS.renderer.heroDrawCallsMediumMax,
    `hero-medium drawCalls ${medium.before.drawCalls} > ${BUDGETS.renderer.heroDrawCallsMediumMax}`,
  );
  check(
    medium.before.triangles <= BUDGETS.renderer.heroTrianglesMediumMax,
    `hero-medium triangles ${medium.before.triangles} > ${BUDGETS.renderer.heroTrianglesMediumMax}`,
  );
  check(
    medium.p95Low <= BUDGETS.renderer.cpuFrameP95MsMax,
    `hero-low CPU p95 ${medium.p95Low} ms > ${BUDGETS.renderer.cpuFrameP95MsMax} ms`,
  );
  const baselineMem = Math.max(0.001, medium.before.memoryEstimateMb);
  const tierGrowth = (medium.afterTiers.memoryEstimateMb - baselineMem) / baselineMem;
  const sceneGrowth = (medium.afterScenes.memoryEstimateMb - baselineMem) / baselineMem;
  check(
    tierGrowth <= BUDGETS.renderer.gpuMemoryGrowthRatioMax,
    `tier-switch memory growth ${(tierGrowth * 100).toFixed(1)}% > 5%`,
  );
  check(
    sceneGrowth <= BUDGETS.renderer.gpuMemoryGrowthRatioMax,
    `scene-rebuild memory growth ${(sceneGrowth * 100).toFixed(1)}% > 5%`,
  );
}
const instancing = reports.get('instancing');
check(Boolean(instancing), 'missing instancing report');
if (instancing) {
  check(
    instancing.stats.bodyDrawCalls <= BUDGETS.renderer.instancingBodyDrawCallsMax,
    `instancing bodyDrawCalls ${instancing.stats.bodyDrawCalls} > ${BUDGETS.renderer.instancingBodyDrawCallsMax}`,
  );
  check(
    instancing.stats.drawCalls <= BUDGETS.renderer.heroDrawCallsLowMax,
    `instancing drawCalls ${instancing.stats.drawCalls} > ${BUDGETS.renderer.heroDrawCallsLowMax}`,
  );
  check(
    instancing.stats.triangles <= TIER_CONFIG.low.maxTriangles,
    `instancing triangles ${instancing.stats.triangles} > ${TIER_CONFIG.low.maxTriangles}`,
  );
  check(
    instancing.p95 <= BUDGETS.renderer.cpuFrameP95MsMax,
    `instancing CPU p95 ${instancing.p95} ms > ${BUDGETS.renderer.cpuFrameP95MsMax} ms`,
  );
}
const restore = reports.get('context-restore');
check(Boolean(restore), 'missing context-restore report');
if (restore) {
  check(
    restore.restoreMs <= BUDGETS.renderer.contextRestoreBudgetMs,
    `context restore ${restore.restoreMs} ms > ${BUDGETS.renderer.contextRestoreBudgetMs} ms`,
  );
}

// Regression gate (>10% vs committed previous baseline)
if (!fs.existsSync(baselineFile)) {
  failures.push('tests/render-baseline.json missing');
} else {
  const baseline = JSON.parse(fs.readFileSync(baselineFile, 'utf8'));
  const compare = (name, key, current, previous) => {
    if (typeof current !== 'number' || typeof previous !== 'number' || previous <= 0) {
      return;
    }
    const ratio = (current - previous) / previous;
    if (ratio > BUDGETS.renderer.perfRegressionRatioMax) {
      failures.push(
        `${name} ${key} regressed ${(ratio * 100).toFixed(1)}% (${previous} -> ${current}), limit 10%`,
      );
    }
  };
  if (medium && baseline.heroMedium) {
    compare('hero-medium', 'cpuLowP95Ms', medium.p95Low, baseline.heroMedium.cpuLowP95Ms);
    compare('hero-medium', 'drawCalls', medium.before.drawCalls, baseline.heroMedium.drawCalls);
    compare('hero-medium', 'triangles', medium.before.triangles, baseline.heroMedium.triangles);
  }
  if (instancing && baseline.instancing) {
    compare('instancing', 'cpuP95Ms', instancing.p95, baseline.instancing.cpuP95Ms);
    compare('instancing', 'drawCalls', instancing.stats.drawCalls, baseline.instancing.drawCalls);
    compare('instancing', 'triangles', instancing.stats.triangles, baseline.instancing.triangles);
    compare(
      'instancing',
      'bodyDrawCalls',
      instancing.stats.bodyDrawCalls,
      baseline.instancing.bodyDrawCalls,
    );
  }
}

const summary = {
  measured: {
    ...(medium
      ? {
          heroMedium: {
            cpuLowP95Ms: Number(medium.p95Low.toFixed(2)),
            cpuMediumP95Ms: Number(medium.p95Medium.toFixed(2)),
            drawCalls: medium.before.drawCalls,
            triangles: medium.before.triangles,
            bodyDrawCalls: medium.before.bodyDrawCalls,
          },
        }
      : {}),
    ...(instancing
      ? {
          instancing: {
            cpuP95Ms: Number(instancing.p95.toFixed(2)),
            drawCalls: instancing.stats.drawCalls,
            triangles: instancing.stats.triangles,
            bodyDrawCalls: instancing.stats.bodyDrawCalls,
          },
        }
      : {}),
    ...(restore ? { contextRestoreMs: Number(restore.restoreMs.toFixed(1)) } : {}),
  },
  budgets: BUDGETS.renderer,
};
fs.writeFileSync(path.join(reportDir, 'summary.json'), JSON.stringify(summary, null, 2));
console.log('RENDER_BENCH_SUMMARY', JSON.stringify(summary.measured));

if (failures.length > 0) {
  console.error('Render bench check failed:');
  for (const failure of failures) {
    console.error(`  - ${failure}`);
  }
  process.exit(1);
}
console.log('Render bench check passed (budgets + <=10% regression)');
