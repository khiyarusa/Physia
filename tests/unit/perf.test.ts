import { describe, expect, it } from 'vitest';
import { DATA_CONFIG } from '../../src/config/data';
import {
  PERF_BUDGETS,
  budgetsAreMonotonic,
  leakSlopeMbPerMin,
  perfBudgetsFor,
} from '../../src/config/performance';
import { QUALITY_TIERS, TIER_CONFIG } from '../../src/config/quality';
import { Recorder } from '../../src/data/recorder';
import { AdaptiveQualityController } from '../../src/render/adaptive-quality';
import { createDefaultSceneDocument, createProjectileEntity } from '../../src/sim/ir';
import type { ProbeContext } from '../../src/data/quantities';

function makeCtx(): ProbeContext {
  const doc = createDefaultSceneDocument({ name: 'soak', seed: 1, lab: 'mechanics' });
  doc.entities = [createProjectileEntity('b', { position: [0, 5, 0], velocity: [0, 0, 0] })];
  return {
    doc,
    time: 0,
    dt: 1 / 60,
    stepIndex: 0,
    state: new Float64Array(13),
    prevState: new Float64Array(13),
    mechanics: null,
    gravity: null,
    fluid: null,
    wave: null,
    electricity: null,
    thermo: null,
    rq: null,
  };
}

describe('stage 15 performance budgets and soak helpers', () => {
  it('keeps one monotonic budget table aligned with quality tiers', () => {
    expect(budgetsAreMonotonic()).toBe(true);
    for (const tier of QUALITY_TIERS) {
      const perf = perfBudgetsFor(tier);
      const quality = TIER_CONFIG[tier];
      expect(perf.drawCallsHero).toBe(quality.maxDrawCalls);
      expect(perf.trianglesHero).toBe(quality.maxTriangles);
      expect(perf.particleCap).toBe(quality.maxParticles);
    }
    expect(PERF_BUDGETS.common.longTaskMs).toBe(50);
    expect(PERF_BUDGETS.common.regressionRatio).toBe(0.1);
    expect(PERF_BUDGETS.tiers.potato.frameP95Ms).toBe(33.3);
    expect(PERF_BUDGETS.tiers.medium.frameP95Ms).toBe(16.6);
    // Corrupting monotonicity detection: synthetic check of ordered arrays.
    const frameLimits = QUALITY_TIERS.map((t) => PERF_BUDGETS.tiers[t].frameP95Ms);
    expect(frameLimits).toEqual([33.3, 20, 16.6, 16.6, 16.6]);
  });

  it('computes leak slopes in MB/min with R² and handles flat/noisy series', () => {
    const flat = Array.from({ length: 10 }, (_, i) => ({ tSec: i, heapMb: 100 }));
    expect(leakSlopeMbPerMin(flat).slopeMbPerMin).toBeCloseTo(0, 9);
    const growth = Array.from({ length: 13 }, (_, i) => ({
      tSec: i * 5,
      heapMb: 100 + (i * 5 * 0.5) / 60,
    }));
    const fit = leakSlopeMbPerMin(growth);
    expect(fit.slopeMbPerMin).toBeCloseTo(0.5, 9);
    expect(fit.r2).toBeCloseTo(1, 9);
    expect(leakSlopeMbPerMin([]).slopeMbPerMin).toBe(0);
  });

  it('adaptive controller resists oscillation and respects user override', () => {
    const controller = new AdaptiveQualityController({ initialTier: 'medium', override: 'auto' });
    let now = 0;
    // Warmup healthy then alternate spikes and smooth frames around thresholds.
    for (let i = 0; i < 40; i += 1) {
      now += 100;
      controller.recordFrame(now, 12);
    }
    for (let i = 0; i < 200; i += 1) {
      now += 100;
      controller.recordFrame(now, i % 2 === 0 ? 30 : 8);
    }
    const log = controller.decisionLog();
    expect(log.length).toBeLessThan(8);
    const override = new AdaptiveQualityController({ initialTier: 'medium', override: 'low' });
    for (let i = 0; i < 100; i += 1) {
      override.recordFrame((i + 1) * 100, 40);
    }
    expect(override.tierNow()).toBe('low');
  });

  it('recorder soak: 10 simulated minutes at 60 Hz with 12 probes stays bounded with zero drops', () => {
    const probes = Array.from({ length: 12 }, (_, i) => ({
      id: `soak-${i}`,
      targetId: 'b',
      quantity: i % 2 === 0 ? 'body.y' : 'body.speed',
      colorToken: DATA_CONFIG.graph.palette[i % DATA_CONFIG.graph.palette.length]!,
    }));
    const rec = new Recorder();
    rec.configure(probes, { samplePeriodSec: 1 / 60 });
    rec.start({ simTime: 0, dt: 1 / 120, sceneHash: 'soak', seed: 1 });
    const ctx = makeCtx();
    const startMem = rec.memoryBytes();
    const start = performance.now();
    const samples = 600 * 60;
    for (let i = 0; i < samples; i += 1) {
      (ctx as { time: number }).time = i / 60;
      rec.sample(ctx);
    }
    const elapsed = performance.now() - start;
    expect(rec.sampleCount()).toBe(samples);
    expect(rec.memoryBytes()).toBe(startMem);
    expect(rec.memoryBytes()).toBeLessThanOrEqual(PERF_BUDGETS.tiers.medium.heapMb * 1024 * 1024);
    expect(rec.session().droppedSamples).toBe(0);
    // Generous CI guard: 36k samples across 12 probes should stay well under 5 s locally/CI.
    expect(elapsed).toBeLessThan(5000);
  });
});
