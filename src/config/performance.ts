import type { QualityTier } from './quality';

/** Stage 15 unified performance budget table (single source for code + CI scripts). */
export const PERF_BUDGETS = {
  tiers: {
    potato: {
      frameP95Ms: 33.3,
      frameP99Ms: 50,
      solverMs: 8,
      renderSubmitMs: 6,
      uiMs: 2.5,
      recorderMs: 0.3,
      drawCallsHero: 80,
      drawCallsStress: 160,
      trianglesHero: 150_000,
      heapMb: 350,
      particleCap: 2_000,
    },
    low: {
      frameP95Ms: 20,
      frameP99Ms: 33,
      solverMs: 5,
      renderSubmitMs: 5,
      uiMs: 2,
      recorderMs: 0.25,
      drawCallsHero: 110,
      drawCallsStress: 200,
      trianglesHero: 400_000,
      heapMb: 450,
      particleCap: 8_000,
    },
    medium: {
      frameP95Ms: 16.6,
      frameP99Ms: 25,
      solverMs: 4,
      renderSubmitMs: 4,
      uiMs: 1.5,
      recorderMs: 0.2,
      drawCallsHero: 150,
      drawCallsStress: 260,
      trianglesHero: 1_000_000,
      heapMb: 600,
      particleCap: 25_000,
    },
    high: {
      frameP95Ms: 16.6,
      frameP99Ms: 25,
      solverMs: 4,
      renderSubmitMs: 4,
      uiMs: 1.5,
      recorderMs: 0.2,
      drawCallsHero: 220,
      drawCallsStress: 340,
      trianglesHero: 2_500_000,
      heapMb: 900,
      particleCap: 60_000,
    },
    ultra: {
      frameP95Ms: 16.6,
      frameP99Ms: 25,
      solverMs: 4,
      renderSubmitMs: 5,
      uiMs: 1.5,
      recorderMs: 0.2,
      drawCallsHero: 300,
      drawCallsStress: 420,
      trianglesHero: 5_000_000,
      heapMb: 1_200,
      particleCap: 150_000,
    },
  } as const,
  common: {
    leakSlopeMbPerMin: 0.5,
    gcPauseP99Ms: 8,
    longTaskMs: 50,
    workerRestartMs: 1_000,
    autosaveMs: 150,
    coldStartMs: 3_000,
    perLabChunkGzipKb: 220,
    totalGzipKb: 650,
    regressionRatio: 0.1,
  },
  throttlingProfiles: {
    potatoApprox: { cpuRate: 4, label: '4× CPU throttle, screenshot fixture capabilities' },
    lowApprox: { cpuRate: 2, label: '2× CPU throttle, screenshot fixture capabilities' },
    medium: { cpuRate: 1, label: 'no throttle (headless software GPU)' },
  },
  meter: {
    frameWindow: 90,
    updateMs: 400,
    p50: 50,
    p95: 95,
    msPerSecond: 1_000,
    bytesPerMb: 1_048_576,
    percentScale: 100,
  },
  soak: {
    sampleWindowSec: 12,
    sampleIntervalMs: 1_000,
    maxHeapGrowthMb: 8,
    labTourGrowthMbMax: 12,
  },
  scenes: {
    hero: 'hero',
    stress: 'bench-instancing',
    recording: 'bench-data-8series',
    mechStarter: 'mechanics-starter',
  },
} as const;

export type PerfTierConfig = (typeof PERF_BUDGETS.tiers)[QualityTier];

export function perfBudgetsFor(tier: QualityTier): PerfTierConfig {
  return PERF_BUDGETS.tiers[tier];
}

/** Returns true when the budget table is monotonic (weaker tiers never get tighter limits). */
export function budgetsAreMonotonic(): boolean {
  const order: readonly QualityTier[] = ['potato', 'low', 'medium', 'high', 'ultra'];
  for (let i = 1; i < order.length; i += 1) {
    const prev = PERF_BUDGETS.tiers[order[i - 1]!];
    const next = PERF_BUDGETS.tiers[order[i]!];
    if (
      next.frameP95Ms > prev.frameP95Ms ||
      next.frameP99Ms > prev.frameP99Ms ||
      next.solverMs > prev.solverMs ||
      next.uiMs > prev.uiMs ||
      next.recorderMs > prev.recorderMs ||
      next.drawCallsHero < prev.drawCallsHero ||
      next.trianglesHero < prev.trianglesHero ||
      next.heapMb < prev.heapMb ||
      next.particleCap < prev.particleCap
    ) {
      return false;
    }
  }
  return true;
}

/** Linear regression slope in MB/min over (tSec, heapMb) samples. */
export function leakSlopeMbPerMin(
  samples: readonly { readonly tSec: number; readonly heapMb: number }[],
): {
  readonly slopeMbPerMin: number;
  readonly r2: number;
} {
  if (samples.length < 2) return { slopeMbPerMin: 0, r2: 1 };
  const n = samples.length;
  let sx = 0;
  let sy = 0;
  let sxx = 0;
  let sxy = 0;
  let syy = 0;
  for (const sample of samples) {
    sx += sample.tSec;
    sy += sample.heapMb;
    sxx += sample.tSec * sample.tSec;
    sxy += sample.tSec * sample.heapMb;
    syy += sample.heapMb * sample.heapMb;
  }
  const denom = n * sxx - sx * sx;
  if (Math.abs(denom) < 1e-12) return { slopeMbPerMin: 0, r2: 1 };
  const slopePerSec = (n * sxy - sx * sy) / denom;
  const intercept = (sy - slopePerSec * sx) / n;
  const num = n * sxy - sx * sy;
  const varX = n * sxx - sx * sx;
  const varY = n * syy - sy * sy;
  const r2 = varX > 0 && varY > 0 ? (num * num) / (varX * varY) : 1;
  void intercept;
  return { slopeMbPerMin: slopePerSec * 60, r2: Math.min(1, Math.max(0, r2)) };
}
