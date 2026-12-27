import { TIER_GUESS } from './app';

export type QualityTier = 'potato' | 'low' | 'medium' | 'high' | 'ultra';

export type QualitySetting = 'auto' | QualityTier;

export interface TierConfig {
  readonly dprCap: number;
  readonly shadowMapSize: 0 | 1024 | 2048 | 4096;
  readonly antialias: 'none' | 'fxaa' | 'msaa2' | 'msaa4';
  readonly bloom: boolean;
  readonly ssao: boolean;
  readonly dof: boolean;
  readonly maxParticles: number;
  readonly maxDrawCalls: number;
  readonly maxTriangles: number;
  readonly anisotropy: 1 | 2 | 4 | 8 | 16;
}

export const QUALITY_TIERS: readonly QualityTier[] = Object.freeze([
  'potato',
  'low',
  'medium',
  'high',
  'ultra',
]);

const POTATO: TierConfig = Object.freeze({
  dprCap: 1.0,
  shadowMapSize: 0,
  antialias: 'none',
  bloom: false,
  ssao: false,
  dof: false,
  maxParticles: 2_000,
  maxDrawCalls: 80,
  maxTriangles: 150_000,
  anisotropy: 1,
});

const LOW: TierConfig = Object.freeze({
  dprCap: 1.0,
  shadowMapSize: 1024,
  antialias: 'fxaa',
  bloom: false,
  ssao: false,
  dof: false,
  maxParticles: 8_000,
  maxDrawCalls: 110,
  maxTriangles: 400_000,
  anisotropy: 2,
});

const MEDIUM: TierConfig = Object.freeze({
  dprCap: 1.5,
  shadowMapSize: 2048,
  antialias: 'fxaa',
  bloom: true,
  ssao: false,
  dof: false,
  maxParticles: 25_000,
  maxDrawCalls: 150,
  maxTriangles: 1_000_000,
  anisotropy: 4,
});

const HIGH: TierConfig = Object.freeze({
  dprCap: 2.0,
  shadowMapSize: 2048,
  antialias: 'msaa4',
  bloom: true,
  ssao: true,
  dof: false,
  maxParticles: 60_000,
  maxDrawCalls: 220,
  maxTriangles: 2_500_000,
  anisotropy: 8,
});

const ULTRA: TierConfig = Object.freeze({
  dprCap: 2.0,
  shadowMapSize: 4096,
  antialias: 'msaa4',
  bloom: true,
  ssao: true,
  dof: true,
  maxParticles: 150_000,
  maxDrawCalls: 300,
  maxTriangles: 5_000_000,
  anisotropy: 16,
});

export const TIER_CONFIG: Readonly<Record<QualityTier, TierConfig>> = Object.freeze({
  potato: POTATO,
  low: LOW,
  medium: MEDIUM,
  high: HIGH,
  ultra: ULTRA,
});

/** Adaptive quality controller thresholds (consumed from stage 01). */
export const ADAPTIVE_QUALITY = Object.freeze({
  emaAlpha: 0.05,
  rollingFrames: 120,
  evaluateEveryMs: 2_000,
  warmupMs: 3_000,
  ignoreFrameAboveMs: 250,
  stepDownP95Ms: 19,
  stepDownSustainedEvaluations: 2,
  stepUpP95Ms: 11,
  stepUpSustainedEvaluations: 5,
  stepUpCooldownMs: 30_000,
  batteryLowPercent: 20,
  maxAutoTier: 'high' as QualityTier,
  batteryCapTier: 'low' as QualityTier,
  batteryCapFps: 30,
  dprLadderStep: 0.25,
  dprFloor: 1,
  bloomSacrificeFactor: 0.5,
  nominalFrameMs: 16.6,
  ratioEpsilon: 0.0001,
  percentScale: 100,
  decisionLogSize: 50,
  /** Order of sacrifice inside a tier before dropping tier (deep/01 §10). */
  sacrificeLadder: Object.freeze([
    'dprMinusQuarter',
    'ssaoOff',
    'bloomHalfRes',
    'bloomQuarterRes',
    'shadowThrottle',
  ] as const),
});

export interface TierProbe {
  readonly webgl2: boolean;
  readonly deviceMemoryGb: number | null;
  readonly hardwareConcurrency: number;
  readonly rendererString: string | null;
}

/**
 * Deterministic capability fixture for screenshot runs (`?screenshot=1`).
 * Keeps UI readouts such as the suggested tier identical on local machines
 * and CI runners (see stage 01 deterministic screenshot mode).
 */
export const SCREENSHOT_CAPABILITY_FIXTURE = Object.freeze({
  webgl2: true,
  webgpu: false,
  maxTextureSize: 16_384,
  deviceMemoryGb: 8,
  hardwareConcurrency: 8,
  prefersReducedMotion: false,
  rendererString: null,
});

/**
 * Initial tier guess (stage 00 §9). WebGL2 absent => null (capability screen).
 * Never auto-starts Ultra.
 */
export function guessInitialTier(probe: TierProbe): QualityTier | null {
  if (!probe.webgl2) {
    return null;
  }
  const lowMemory = probe.deviceMemoryGb !== null && probe.deviceMemoryGb <= TIER_GUESS.lowMemoryGb;
  const lowCores = probe.hardwareConcurrency <= TIER_GUESS.lowCpuCores;
  if (lowMemory || lowCores) {
    return 'low';
  }
  if (probe.rendererString !== null) {
    const pattern = new RegExp(TIER_GUESS.integratedGpuPattern, 'i');
    if (pattern.test(probe.rendererString)) {
      return 'medium';
    }
  }
  return 'high';
}

export function resolveQualityTier(setting: QualitySetting, probe: TierProbe): QualityTier | null {
  if (setting !== 'auto') {
    return setting;
  }
  return guessInitialTier(probe);
}
