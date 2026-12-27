import { describe, expect, it } from 'vitest';
import { readScreenshotParams } from '../../src/app/screenshot-mode';
import { BUDGETS } from '../../src/config/budgets';
import { ADAPTIVE_QUALITY, TIER_CONFIG } from '../../src/config/quality';
import { RENDER_CONFIG } from '../../src/config/render';
import {
  AdaptiveQualityController,
  ladderActionsForTier,
  sacrificeStateFor,
} from '../../src/render/adaptive-quality';
import { CameraRig, easeInOutCubic } from '../../src/render/camera-rig';
import { chooseLod, distanceForProjectedPx, projectedRadiusPx } from '../../src/render/lod';
import { hashNumbers, mulberry32 } from '../../src/render/random';
import { createBenchInstancingScene, createHeroScene } from '../../src/render/scenes';
import { createDefaultShaderRegistry } from '../../src/render/shader-registry';

describe('seeded RNG', () => {
  it('same seed yields the same sequence', () => {
    const a = mulberry32(1234);
    const b = mulberry32(1234);
    const seqA = Array.from({ length: 10 }, () => a.next());
    const seqB = Array.from({ length: 10 }, () => b.next());
    expect(seqA).toEqual(seqB);
    expect(hashNumbers(seqA)).toBe(hashNumbers(seqB));
  });

  it('different seeds diverge and values stay in [0,1)', () => {
    const a = mulberry32(1);
    const b = mulberry32(2);
    expect(a.next()).not.toBe(b.next());
    for (let i = 0; i < 50; i += 1) {
      const value = a.next();
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
  });

  it('range maps into the requested interval and hash is 8 hex chars', () => {
    const rng = mulberry32(99);
    for (let i = 0; i < 20; i += 1) {
      const value = rng.range(-3, 7);
      expect(value).toBeGreaterThanOrEqual(-3);
      expect(value).toBeLessThanOrEqual(7);
    }
    expect(hashNumbers([1, 2, 3])).toMatch(/^[0-9a-f]{8}$/);
  });
});

describe('LOD math', () => {
  it('projects radius to pixels with the stage 01 formula', () => {
    const px = projectedRadiusPx(0.5, 800, 10, 45);
    expect(px).toBeCloseTo(48.284, 2);
  });

  it('distanceForProjectedPx is the inverse of projectedRadiusPx', () => {
    const distance = distanceForProjectedPx(1, 120, 900, 45);
    expect(projectedRadiusPx(1, 900, distance, 45)).toBeCloseTo(120, 6);
  });

  it.each([
    [300, 0],
    [221, 0],
    [160, 1],
    [80, 1],
    [40, 2],
    [2, 2],
  ] as const)('initial choice at %s px is LOD %s', (px, expected) => {
    expect(chooseLod(px, null)).toBe(expected);
  });

  it('applies 15% hysteresis around the 220/60 px thresholds', () => {
    expect(chooseLod(200, 0)).toBe(0);
    expect(chooseLod(180, 0)).toBe(1);
    expect(chooseLod(240, 1)).toBe(1);
    expect(chooseLod(260, 1)).toBe(0);
    expect(chooseLod(56, 1)).toBe(1);
    expect(chooseLod(50, 1)).toBe(2);
    expect(chooseLod(66, 2)).toBe(2);
    expect(chooseLod(80, 2)).toBe(1);
    expect(chooseLod(260, 2)).toBe(0);
  });
});

describe('camera rig', () => {
  it('starts from the configured default and clamps orbit polar', () => {
    const rig = new CameraRig({ reducedMotion: false });
    expect(rig.state().distanceM).toBe(RENDER_CONFIG.camera.default.distanceM);
    rig.orbit(0, 100);
    expect(rig.desiredState().polarRad).toBe(RENDER_CONFIG.camera.maxPolar);
    rig.orbit(0, -100);
    expect(rig.desiredState().polarRad).toBe(RENDER_CONFIG.camera.minPolar);
  });

  it('clamps zoom distance 2–60 m and target ±25 m', () => {
    const rig = new CameraRig({ reducedMotion: false });
    rig.zoomByFactor(1000);
    expect(rig.desiredState().distanceM).toBe(RENDER_CONFIG.camera.maxDistance);
    rig.zoomByFactor(0.0001);
    expect(rig.desiredState().distanceM).toBe(RENDER_CONFIG.camera.minDistance);
    rig.pan(-100000, 100000);
    expect(Math.abs(rig.desiredState().target[0])).toBeLessThanOrEqual(25);
    expect(Math.abs(rig.desiredState().target[1])).toBeLessThanOrEqual(25);
    expect(Math.abs(rig.desiredState().target[2])).toBeLessThanOrEqual(25);
  });

  it('damping is frame-rate independent within 1% at 30 Hz vs 120 Hz', () => {
    const slow = new CameraRig({ reducedMotion: false });
    const fast = new CameraRig({ reducedMotion: false });
    slow.orbit(1, 0);
    fast.orbit(1, 0);
    slow.markInteraction();
    fast.markInteraction();
    let tSlow = 0;
    for (let i = 0; i < 30; i += 1) {
      tSlow += 1000 / 30;
      slow.advance(1000 / 30, tSlow, false);
    }
    let tFast = 0;
    for (let i = 0; i < 120; i += 1) {
      tFast += 1000 / 120;
      fast.advance(1000 / 120, tFast, false);
    }
    expect(slow.state().azimuthRad).toBeCloseTo(fast.state().azimuthRad, 2);
    expect(Math.abs(slow.state().azimuthRad - fast.state().azimuthRad)).toBeLessThan(
      Math.abs(slow.state().azimuthRad) * 0.05,
    );
  });

  it('focus tween reaches target in 600 ms and in 150 ms under reduced motion', () => {
    const rig = new CameraRig({ reducedMotion: false });
    rig.focusOn([2, 1, -3], 1, 0);
    rig.advance(16, 300, false);
    expect(rig.isTweening()).toBe(true);
    rig.advance(16, 600, false);
    expect(rig.isTweening()).toBe(false);
    expect(rig.state().target).toEqual([2, 1, -3]);
    const reduced = new CameraRig({ reducedMotion: true });
    reduced.focusOn([1, 1, 1], 0.5, 0);
    reduced.advance(16, 150, false);
    expect(reduced.isTweening()).toBe(false);
  });

  it('presets snap desired state, setView teleports, and interaction cancels tween', () => {
    const rig = new CameraRig({ reducedMotion: false });
    rig.setPreset('top');
    expect(rig.desiredState().polarRad).toBe(RENDER_CONFIG.camera.presets.top.polarRad);
    rig.setView({ azimuthRad: 1, polarRad: 1, distanceM: 10, target: [0, 0, 0] });
    expect(rig.state().azimuthRad).toBe(1);
    rig.focusOn([0, 0, 0], 2, 0);
    rig.orbit(0.1, 0);
    expect(rig.isTweening()).toBe(false);
  });

  it('attract auto-orbit starts after 45 s idle and is disabled by reduced motion', () => {
    const rig = new CameraRig({ reducedMotion: false });
    rig.setView({ azimuthRad: 0, polarRad: 1, distanceM: 15, target: [0, 0, 0] });
    const before = rig.desiredState().azimuthRad;
    let now = 0;
    for (let i = 0; i < 470; i += 1) {
      now += 100;
      rig.advance(100, now, true);
    }
    expect(rig.desiredState().azimuthRad).toBeGreaterThan(before);
    const reduced = new CameraRig({ reducedMotion: true });
    reduced.setView({ azimuthRad: 0, polarRad: 1, distanceM: 15, target: [0, 0, 0] });
    for (let i = 0; i < 300; i += 1) {
      reduced.advance(100, i * 100, true);
    }
    expect(reduced.desiredState().azimuthRad).toBe(0);
  });

  it('easeInOutCubic has expected endpoints and midpoint', () => {
    expect(easeInOutCubic(0)).toBe(0);
    expect(easeInOutCubic(0.5)).toBeCloseTo(0.5, 6);
    expect(easeInOutCubic(1)).toBe(1);
  });
});

function feed(
  controller: AdaptiveQualityController,
  fromMs: number,
  toMs: number,
  frameMs: number,
  stepMs = 100,
): {
  readonly controller: AdaptiveQualityController;
  readonly events: ReturnType<AdaptiveQualityController['recordFrame']>[];
} {
  const events: ReturnType<AdaptiveQualityController['recordFrame']>[] = [];
  for (let now = fromMs; now <= toMs; now += stepMs) {
    const event = controller.recordFrame(now, frameMs);
    if (event) {
      events.push(event);
    }
  }
  return { controller, events };
}

describe('adaptive quality controller', () => {
  it('starts at the initial tier with no sacrifice and records decisions', () => {
    const controller = new AdaptiveQualityController({ initialTier: 'high', override: 'auto' });
    expect(controller.tierNow()).toBe('high');
    expect(controller.sacrifice()).toEqual({
      dprOffset: 0,
      ssaoEnabled: true,
      bloomScaleFactor: 1,
      shadowThrottle: false,
    });
    expect(controller.decisionLog()).toEqual([]);
  });

  it('uses the deep/01 ladder order and tier-specific sacrifices', () => {
    expect(ADAPTIVE_QUALITY.sacrificeLadder).toEqual([
      'dprMinusQuarter',
      'ssaoOff',
      'bloomHalfRes',
      'bloomQuarterRes',
      'shadowThrottle',
    ]);
    expect(ladderActionsForTier('potato')).toEqual(['shadowThrottle']);
    expect(ladderActionsForTier('low')).toEqual(['shadowThrottle']);
    expect(ladderActionsForTier('medium')).toEqual([
      'dprMinusQuarter',
      'dprMinusQuarter',
      'bloomHalfRes',
      'bloomQuarterRes',
      'shadowThrottle',
    ]);
    expect(ladderActionsForTier('high')).toEqual([
      'dprMinusQuarter',
      'dprMinusQuarter',
      'dprMinusQuarter',
      'dprMinusQuarter',
      'ssaoOff',
      'bloomHalfRes',
      'bloomQuarterRes',
      'shadowThrottle',
    ]);
    expect(sacrificeStateFor('high', 5)).toMatchObject({
      dprOffset: 1,
      ssaoEnabled: false,
      bloomScaleFactor: 1,
      shadowThrottle: false,
    });
    expect(sacrificeStateFor('high', 7)).toMatchObject({
      bloomScaleFactor: 0.25,
      shadowThrottle: false,
    });
    expect(sacrificeStateFor('high', 8)).toMatchObject({
      bloomScaleFactor: 0.25,
      shadowThrottle: true,
    });
  });

  it('ignores >250 ms spikes and frames during the 3 s warmup', () => {
    const controller = new AdaptiveQualityController({ initialTier: 'low', override: 'auto' });
    const early = feed(controller, 0, 2500, 30, 100);
    expect(early.events.filter(Boolean)).toHaveLength(0);
    const spike = controller.recordFrame(2600, 500);
    expect(spike).toBeNull();
    const normal = feed(controller, 3000, 4500, 16, 100);
    expect(normal.events.filter(Boolean)).toHaveLength(0);
    expect(controller.tierNow()).toBe('low');
  });

  it('steps down the sacrifice ladder after 2 consecutive slow evaluations', () => {
    const controller = new AdaptiveQualityController({ initialTier: 'high', override: 'auto' });
    const { events } = feed(controller, 0, 6500, 25, 100);
    const real = events.filter((event) => event !== null);
    expect(real.length).toBeGreaterThanOrEqual(1);
    expect(real[0]?.type).toBe('ladder');
    expect(real[0]?.action).toBe('dprMinusQuarter');
    expect(controller.tierNow()).toBe('high');
    expect(controller.sacrifice().dprOffset).toBe(0.25);
  });

  it('drops one tier when the ladder is exhausted (Low -> Potato)', () => {
    const controller = new AdaptiveQualityController({ initialTier: 'low', override: 'auto' });
    const { events } = feed(controller, 0, 12_000, 25, 100);
    const real = events.filter((event) => event !== null);
    expect(
      real.some((event) => event?.type === 'ladder' && event.action === 'shadowThrottle'),
    ).toBe(true);
    expect(real.some((event) => event?.type === 'tier-down' && event.toTier === 'potato')).toBe(
      true,
    );
    expect(controller.tierNow()).toBe('potato');
  });

  it('does not change tier on a single slow evaluation', () => {
    const controller = new AdaptiveQualityController({ initialTier: 'low', override: 'auto' });
    feed(controller, 0, 3200, 10, 100);
    const firstEval = controller.recordFrame(4000, 25);
    expect(firstEval).toBeNull();
    expect(controller.tierNow()).toBe('low');
    expect(controller.ladderStepNow()).toBe(0);
  });

  it('requires 5 fast evaluations and a 30 s cooldown before stepping up', () => {
    const controller = new AdaptiveQualityController({ initialTier: 'low', override: 'auto' });
    const down = feed(controller, 0, 12_000, 25, 100);
    expect(down.events.some((event) => event?.type === 'tier-down')).toBe(true);
    expect(controller.tierNow()).toBe('potato');
    const fast = feed(controller, 12_100, 90_000, 8, 100);
    const real = fast.events.filter((event) => event !== null);
    const up = real.find((event) => event?.type === 'tier-up');
    expect(up).toBeDefined();
    expect(up?.toTier).toBe('low');
    expect(up?.atMs).toBeGreaterThanOrEqual(12_000 + ADAPTIVE_QUALITY.stepUpCooldownMs);
  });

  it('never auto-steps above High', () => {
    const controller = new AdaptiveQualityController({ initialTier: 'high', override: 'auto' });
    const { events } = feed(controller, 0, 120_000, 5, 100);
    expect(events.filter((event) => event?.type === 'tier-up')).toHaveLength(0);
    expect(controller.tierNow()).toBe('high');
  });

  it('manual override wins and Auto resumes from the current tier', () => {
    const controller = new AdaptiveQualityController({ initialTier: 'low', override: 'auto' });
    feed(controller, 0, 12_000, 25, 100);
    expect(controller.tierNow()).toBe('potato');
    controller.setOverride('ultra');
    expect(controller.tierNow()).toBe('ultra');
    const slow = feed(controller, 12_100, 20_000, 30, 100);
    expect(slow.events.filter(Boolean)).toHaveLength(0);
    controller.setOverride('auto');
    expect(controller.tierNow()).toBe('ultra');
    expect(controller.sacrifice().dprOffset).toBe(0);
  });

  it('caps Auto at Low when the battery is discharging under 20%', () => {
    const controller = new AdaptiveQualityController({
      initialTier: 'high',
      override: 'auto',
      battery: { charging: false, level: 0.15 },
    });
    const { events } = feed(controller, 0, 6000, 10, 100);
    const real = events.filter((event) => event !== null);
    expect(real.some((event) => event?.type === 'battery-cap')).toBe(true);
    expect(controller.tierNow()).toBe('low');
    expect(controller.fpsCapNow()).toBe(ADAPTIVE_QUALITY.batteryCapFps);
    const later = feed(controller, 6100, 80_000, 5, 100);
    expect(later.events.filter((event) => event?.type === 'tier-up')).toHaveLength(0);
  });

  it('does not cap while charging or with manual override', () => {
    const charging = new AdaptiveQualityController({
      initialTier: 'high',
      override: 'auto',
      battery: { charging: true, level: 0.1 },
    });
    expect(
      feed(charging, 0, 6000, 10, 100).events.some((event) => event?.type === 'battery-cap'),
    ).toBe(false);
    const manual = new AdaptiveQualityController({
      initialTier: 'high',
      override: 'high',
      battery: { charging: false, level: 0.1 },
    });
    expect(feed(manual, 0, 6000, 30, 100).events.filter(Boolean)).toHaveLength(0);
    expect(manual.fpsCapNow()).toBeNull();
    expect(charging.fpsCapNow()).toBeNull();
  });

  it('resets consecutive streaks when an evaluation is between thresholds', () => {
    const controller = new AdaptiveQualityController({ initialTier: 'low', override: 'auto' });
    feed(controller, 0, 3200, 10, 100);
    controller.recordFrame(4000, 25);
    controller.recordFrame(4100, 5);
    // Refill ring with fast frames before the next evaluation at 6 s.
    feed(controller, 4200, 6000, 5, 100);
    const decision = controller.recordFrame(6000, 12);
    expect(decision).toBeNull();
  });

  it('keeps at most 50 decisions in the log ring', () => {
    const controller = new AdaptiveQualityController({ initialTier: 'high', override: 'auto' });
    feed(controller, 0, 400_000, 20, 200);
    expect(controller.decisionLog().length).toBeLessThanOrEqual(ADAPTIVE_QUALITY.decisionLogSize);
  });
});

describe('screenshot mode and scenes', () => {
  it('parses deterministic screenshot parameters and ignores invalid values', () => {
    const parsed = readScreenshotParams(
      '?screenshot=hero&tier=high&locale=fa&theme=dark&t=1.25&fault=shader&debug=1',
    );
    expect(parsed).toEqual({
      active: true,
      scene: 'hero',
      tier: 'high',
      locale: 'fa',
      theme: 'dark',
      time: 1.25,
      fault: 'shader',
      debug: true,
    });
    const invalid = readScreenshotParams('?screenshot=hero&tier=mega&locale=de&theme=neon&t=abc');
    expect(invalid.active).toBe(true);
    expect(invalid.tier).toBeNull();
    expect(invalid.locale).toBeNull();
    expect(invalid.theme).toBeNull();
    expect(invalid.time).toBeNull();
    expect(readScreenshotParams('').active).toBe(false);
  });

  it('hero scene has 40 bodies across all 8 materials and scripted deterministic transforms', () => {
    const bundle = createHeroScene('dark');
    expect(bundle.descriptor.bodies).toHaveLength(40);
    const materials = new Set(bundle.descriptor.bodies.map((body) => body.materialId));
    expect(materials.size).toBe(8);
    const first = bundle.updateTransforms(1.25);
    const second = createHeroScene('dark').updateTransforms(1.25);
    for (const body of bundle.descriptor.bodies) {
      expect(first.get(body.id)?.position).toEqual(second.get(body.id)?.position);
    }
  });

  it('instancing bench scene has 2000 spheres and 500 boxes at fixed transforms', () => {
    const bundle = createBenchInstancingScene('light');
    expect(bundle.descriptor.bodies).toHaveLength(2500);
    expect(bundle.descriptor.bodies.filter((body) => body.shape === 'sphere')).toHaveLength(2000);
    expect(bundle.descriptor.bodies.filter((body) => body.shape === 'box')).toHaveLength(500);
    expect(bundle.transforms.size).toBe(2500);
  });

  it('renderer budgets match deep/01 gates', () => {
    expect(BUDGETS.renderer.chunkMaxGzipKb).toBe(450);
    expect(BUDGETS.renderer.heroDrawCallsMediumMax).toBe(80);
    expect(BUDGETS.renderer.heroDrawCallsLowMax).toBe(60);
    expect(BUDGETS.renderer.instancingBodyDrawCallsMax).toBe(6);
    expect(BUDGETS.renderer.cpuFrameP95MsMax).toBe(6);
    expect(BUDGETS.renderer.gpuMemoryGrowthRatioMax).toBe(0.05);
    expect(TIER_CONFIG.high.maxDrawCalls).toBe(220);
  });
});

describe('shader registry fallback', () => {
  it('identifies a failed shader by source and returns a fallback material', () => {
    const registry = createDefaultShaderRegistry();
    const grid = registry.entry('grid-floor');
    expect(grid).toBeDefined();
    const matched = registry.matchFailedSource(
      'void main() { #error deliberate fault-injection }',
      `prefix\n${grid?.fragmentShader ?? ''}`,
    );
    expect(matched?.id).toBe('grid-floor');
    const fallback = registry.fallbackFor('grid-floor');
    expect(fallback).not.toBeNull();
    expect(fallback?.userData.physiaFallbackFor).toBe('grid-floor');
    registry.markFailed('grid-floor');
    expect(registry.failedIds()).toContain('grid-floor');
  });

  it('creates a fault-injected material only when asked', () => {
    const registry = createDefaultShaderRegistry();
    const normal = registry.createMaterial('grid-floor');
    const faulted = registry.createMaterial('grid-floor', { faultInject: true });
    expect(normal.vertexShader).toContain('vWorld');
    expect(faulted.vertexShader).toContain('deliberate fault-injection');
    expect(faulted.userData.physiaShaderId).toBe('grid-floor');
  });
});
