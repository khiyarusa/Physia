import { describe, expect, it } from 'vitest';
import { UI_SCALE_VALUES } from '../../src/config/app';
import { BUDGETS } from '../../src/config/budgets';
import {
  ADAPTIVE_QUALITY,
  guessInitialTier,
  QUALITY_TIERS,
  resolveQualityTier,
  TIER_CONFIG,
  type QualityTier,
} from '../../src/config/quality';

const EXPECTED_TIERS: Record<
  QualityTier,
  {
    dprCap: number;
    shadowMapSize: number;
    antialias: string;
    bloom: boolean;
    ssao: boolean;
    dof: boolean;
    maxParticles: number;
    maxDrawCalls: number;
    maxTriangles: number;
  }
> = {
  potato: {
    dprCap: 1.0,
    shadowMapSize: 0,
    antialias: 'none',
    bloom: false,
    ssao: false,
    dof: false,
    maxParticles: 2_000,
    maxDrawCalls: 80,
    maxTriangles: 150_000,
  },
  low: {
    dprCap: 1.0,
    shadowMapSize: 1024,
    antialias: 'fxaa',
    bloom: false,
    ssao: false,
    dof: false,
    maxParticles: 8_000,
    maxDrawCalls: 110,
    maxTriangles: 400_000,
  },
  medium: {
    dprCap: 1.5,
    shadowMapSize: 2048,
    antialias: 'fxaa',
    bloom: true,
    ssao: false,
    dof: false,
    maxParticles: 25_000,
    maxDrawCalls: 150,
    maxTriangles: 1_000_000,
  },
  high: {
    dprCap: 2.0,
    shadowMapSize: 2048,
    antialias: 'msaa4',
    bloom: true,
    ssao: true,
    dof: false,
    maxParticles: 60_000,
    maxDrawCalls: 220,
    maxTriangles: 2_500_000,
  },
  ultra: {
    dprCap: 2.0,
    shadowMapSize: 4096,
    antialias: 'msaa4',
    bloom: true,
    ssao: true,
    dof: true,
    maxParticles: 150_000,
    maxDrawCalls: 300,
    maxTriangles: 5_000_000,
  },
};

describe('quality tiers', () => {
  it.each(QUALITY_TIERS)('%s matches the stage 00 config table', (tier) => {
    expect(TIER_CONFIG[tier]).toMatchObject(EXPECTED_TIERS[tier]);
    expect(Object.isFrozen(TIER_CONFIG[tier])).toBe(true);
  });

  it('is frozen at the map and adaptive-config level', () => {
    expect(Object.isFrozen(TIER_CONFIG)).toBe(true);
    expect(Object.isFrozen(ADAPTIVE_QUALITY)).toBe(true);
  });

  it('uses the adaptive hysteresis thresholds from stage 01', () => {
    expect(ADAPTIVE_QUALITY.stepDownP95Ms).toBe(19);
    expect(ADAPTIVE_QUALITY.stepUpP95Ms).toBe(11);
    expect(ADAPTIVE_QUALITY.warmupMs).toBe(3_000);
    expect(ADAPTIVE_QUALITY.stepUpCooldownMs).toBe(30_000);
  });

  it('keeps budget numbers in one typed config', () => {
    expect(BUDGETS.bundle.initialJsGzipKb).toBe(350);
    expect(BUDGETS.bundle.initialCssGzipKb).toBe(60);
    expect(BUDGETS.bundle.fontsTotalKb).toBe(300);
    expect(BUDGETS.startup.coldStartMs).toBe(3_000);
    expect(BUDGETS.runtime.fpsPotatoFloor).toBe(30);
    expect(BUDGETS.ci.wallTimeTargetMin).toBe(12);
    expect(BUDGETS.desktop.windowsInstallerMbMax).toBe(25);
  });

  it('defines UI scale options from 80% to 150% within the interface union', () => {
    expect(UI_SCALE_VALUES[0]).toBe(0.8);
    expect(UI_SCALE_VALUES[UI_SCALE_VALUES.length - 1]).toBe(1.5);
    expect(UI_SCALE_VALUES).toContain(1.25);
  });
});

describe('initial tier guess', () => {
  const base = {
    webgl2: true,
    deviceMemoryGb: 8,
    hardwareConcurrency: 8,
    rendererString: 'NVIDIA GTX 1660',
  };

  it('returns null when WebGL2 is absent (capability screen)', () => {
    expect(guessInitialTier({ ...base, webgl2: false })).toBeNull();
  });

  it('chooses Low when device memory is 2 GB or less', () => {
    expect(guessInitialTier({ ...base, deviceMemoryGb: 2 })).toBe('low');
  });

  it('chooses Low when the CPU has 2 cores or fewer', () => {
    expect(guessInitialTier({ ...base, hardwareConcurrency: 2 })).toBe('low');
  });

  it('caps integrated GPUs at Medium', () => {
    expect(guessInitialTier({ ...base, rendererString: 'ANGLE (Intel UHD Graphics 620)' })).toBe(
      'medium',
    );
    expect(guessInitialTier({ ...base, rendererString: 'Mali-G78' })).toBe('medium');
    expect(guessInitialTier({ ...base, rendererString: 'Adreno 650' })).toBe('medium');
  });

  it('chooses High for capable devices and never auto-starts Ultra', () => {
    expect(guessInitialTier(base)).toBe('high');
    expect(guessInitialTier({ ...base, deviceMemoryGb: null, rendererString: null })).toBe('high');
  });

  it('lets a manual override win over Auto detection', () => {
    expect(resolveQualityTier('ultra', base)).toBe('ultra');
    expect(resolveQualityTier('potato', base)).toBe('potato');
    expect(resolveQualityTier('auto', base)).toBe('high');
  });
});
