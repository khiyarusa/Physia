import { describe, expect, it } from 'vitest';
import {
  EFFECT_DEFS,
  effectEnabled,
  effectSupportedAtTier,
  effectsForTier,
  getEffectDef,
} from '../../src/config/effects';
import {
  LAB_VISUAL_IDS,
  LAB_VISUALS,
  labAccentHex,
  labFromLocationSearch,
  visualPreset,
} from '../../src/config/lab-visuals';
import { en } from '../../src/i18n/en';
import { fa } from '../../src/i18n/fa';
import { createGravityShowcaseScene } from '../../src/render/scenes';
import { createDefaultShaderRegistry } from '../../src/render/shader-registry';
import { TrailSystem } from '../../src/render/trails';
import { hasWebGpuApi, probeWebGpu } from '../../src/render/webgpu';

describe('stage 14 lab visual presets and effect registry', () => {
  it('defines 8 token-driven lab presets with valid colors and numeric ranges', () => {
    expect(LAB_VISUAL_IDS).toHaveLength(8);
    const accents = new Set<string>();
    for (const id of LAB_VISUAL_IDS) {
      const preset = LAB_VISUALS[id];
      expect(preset.lab).toBe(id);
      accents.add(labAccentHex(id));
      for (const color of [
        preset.skyTop,
        preset.skyHorizon,
        preset.ground,
        preset.keyColor,
        preset.fogColor,
        preset.floorTint,
        preset.causticColor,
      ]) {
        expect(color).toMatch(/^#[0-9a-f]{6}$/i);
      }
      expect(preset.keyIntensity).toBeGreaterThan(1);
      expect(preset.keyIntensity).toBeLessThan(5);
      expect(preset.exposure).toBeGreaterThan(0.8);
      expect(preset.exposure).toBeLessThan(1.3);
      expect(preset.fogDensity).toBeGreaterThan(0);
      expect(preset.floorRoughness).toBeGreaterThan(0);
      expect(preset.floorRoughness).toBeLessThan(1);
      expect(['none', 'fake', 'planar']).toContain(preset.floorReflection);
      expect(preset.shaftStrength).toBeGreaterThan(0);
    }
    expect(accents.size).toBe(8);
    expect(visualPreset('optics').lab).toBe('waves');
    expect(visualPreset('quantum').lab).toBe('rq');
    expect(visualPreset('unknown').lab).toBe('mechanics');
    expect(labFromLocationSearch('?lab=gravity')).toBe('gravity');
    expect(labFromLocationSearch('?lab=optics')).toBe('waves');
    expect(labFromLocationSearch('?lab=rq')).toBe('rq');
    expect(labFromLocationSearch('')).toBe('mechanics');
  });

  it('declares every effect with min tier, cost class, explanation and honesty note keys in fa/en', () => {
    const ids = EFFECT_DEFS.map((def) => def.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBeGreaterThanOrEqual(10);
    for (const def of EFFECT_DEFS) {
      expect(['cheap', 'medium', 'heavy']).toContain(def.costClass);
      expect(['potato', 'low', 'medium', 'high', 'ultra']).toContain(def.minTier);
      expect(en[def.labelKey as keyof typeof en].length).toBeGreaterThan(2);
      expect(en[def.explanationKey as keyof typeof en].length).toBeGreaterThan(10);
      expect(en[def.contractKey as keyof typeof en].length).toBeGreaterThan(10);
      expect(fa[def.labelKey as keyof typeof fa]).toBeTruthy();
      expect(fa[def.explanationKey as keyof typeof fa]).toBeTruthy();
      expect(fa[def.contractKey as keyof typeof fa]).toBeTruthy();
      expect(def.ladderOrder).toBeGreaterThan(0);
    }
    expect(getEffectDef('bloom')?.minTier).toBe('medium');
    expect(getEffectDef('volumetrics')?.minTier).toBe('high');
    expect(getEffectDef('taa')?.minTier).toBe('ultra');
    expect(getEffectDef('missing' as never)).toBeNull();
  });

  it('enforces min tiers and user overrides without enabling unsupported effects', () => {
    expect(effectSupportedAtTier('volumetrics', 'medium')).toBe(false);
    expect(effectSupportedAtTier('volumetrics', 'high')).toBe(true);
    expect(effectEnabled('volumetrics', 'medium')).toBe(false);
    expect(effectEnabled('volumetrics', 'medium', { volumetrics: true })).toBe(false);
    expect(effectEnabled('bloom', 'high', { bloom: false })).toBe(false);
    expect(effectEnabled('bloom', 'high')).toBe(true);
    expect(effectEnabled('trails', 'potato')).toBe(true);
    expect(effectsForTier('potato')).not.toContain('bloom');
    expect(effectsForTier('high')).toContain('volumetrics');
    expect(effectsForTier('high', { volumetrics: false })).not.toContain('volumetrics');
  });

  it('registers volumetrics and caustics shaders with fallback materials', () => {
    const registry = createDefaultShaderRegistry();
    for (const id of [
      'volumetrics',
      'caustics',
      'grid-floor',
      'floor-lite',
      'backdrop',
      'composite',
    ]) {
      const entry = registry.entry(id);
      expect(entry, id).toBeDefined();
      expect(entry?.fragmentShader.length).toBeGreaterThan(10);
      const material = registry.createMaterial(id);
      expect(material.userData.physiaShaderId).toBe(id);
      expect(registry.fallbackFor(id)).not.toBeNull();
      material.dispose();
    }
    const caustics = registry.entry('caustics')!;
    expect(registry.matchFailedSource(caustics.vertexShader, caustics.fragmentShader)).toBe(
      caustics,
    );
  });

  it('probes WebGPU availability safely and keeps WebGL2 as baseline', async () => {
    expect(hasWebGpuApi()).toBe(false);
    const capability = await probeWebGpu();
    expect(capability.available).toBe(false);
    expect(capability.reason).toBe('no-api');
  });
});

describe('stage 14 pooled trails system', () => {
  it('records exact past positions in a fixed pool and clears without allocation growth', () => {
    const trails = new TrailSystem({ maxBodies: 2, segments: 4, color: '#38bdf8' });
    const t = (x: number) =>
      new Map([['ball', { position: [x, 1, 0] as const, quaternion: [0, 0, 0, 1] as const }]]);
    trails.update(t(0), 0, true);
    trails.update(t(1), 0.1);
    trails.update(t(2), 0.1);
    const attr = trails.mesh.geometry.getAttribute('position') as {
      array: Float32Array;
      needsUpdate: boolean;
    };
    expect(attr.array.length).toBe(2 * 4 * 2 * 3);
    expect(Array.from(attr.array).some((v) => v > 0)).toBe(true);
    const before = attr.array.length;
    for (let i = 0; i < 50; i += 1) trails.update(t(i), 0.1);
    expect(
      (trails.mesh.geometry.getAttribute('position') as { array: Float32Array }).array.length,
    ).toBe(before);
    trails.clear();
    expect(
      Array.from(
        (trails.mesh.geometry.getAttribute('position') as { array: Float32Array }).array,
      ).every((v) => v === 0),
    ).toBe(true);
    trails.dispose();
  });
});

describe('stage 23 gravity showcase scene', () => {
  it('builds a deterministic live orbital scene with star, planets, moon, belt and starfield', () => {
    const a = createGravityShowcaseScene('dark');
    const b = createGravityShowcaseScene('dark');
    expect(a.descriptor.id).toBe('showcase-gravity');
    expect(a.descriptor.lab).toBe('gravity');
    expect(a.descriptor.floor).toBe(false);
    expect(a.descriptor.grid).toBe(false);
    expect(a.transforms).toEqual(b.transforms);
    const bodies = a.descriptor.bodies;
    expect(bodies.some((body) => body.id === 'sun' && body.materialId === 'emissive')).toBe(true);
    expect(bodies.filter((body) => body.id.startsWith('planet-')).length).toBeGreaterThanOrEqual(5);
    expect(bodies.filter((body) => body.id.startsWith('moon-')).length).toBe(1);
    expect(bodies.filter((body) => body.id.startsWith('belt-')).length).toBeGreaterThan(20);
    expect(bodies.filter((body) => body.id.startsWith('star-')).length).toBeGreaterThan(30);
    const before = a.transforms.get('planet-lagoon')?.position.slice() ?? [];
    const moonBefore = a.transforms.get('moon-ochre')?.position.slice() ?? [];
    const moved = a.updateTransforms(2.5);
    const after = moved.get('planet-lagoon')?.position ?? [];
    const moonAfter = moved.get('moon-ochre')?.position ?? [];
    expect(after).not.toEqual(before);
    expect(moonAfter).not.toEqual(moonBefore);
    expect(Number.isFinite(after[0])).toBe(true);
    expect(Math.hypot(after[0]!, after[2]!)).toBeLessThan(10);
    // Same time -> same transforms (deterministic screenshot/seek).
    const again = createGravityShowcaseScene('dark');
    again.updateTransforms(2.5);
    expect(again.transforms.get('planet-lagoon')?.position).toEqual(after);
  });
});
