import {
  MATERIAL_PRESETS,
  MATERIAL_PRESET_IDS,
  MECHANICS_CONFIG,
  type MaterialPresetId,
} from '../../config/mechanics';
import type { EntityIR, MaterialRef, MaterialSpec } from '../ir';

export interface ResolvedMaterial extends MaterialSpec {
  readonly presetId: MaterialPresetId | null;
}

export function isMaterialPresetId(value: string): value is MaterialPresetId {
  return (MATERIAL_PRESET_IDS as readonly string[]).includes(value);
}

export function resolveMaterial(ref: MaterialRef | undefined): ResolvedMaterial {
  if (typeof ref === 'string' && isMaterialPresetId(ref)) {
    const preset = MATERIAL_PRESETS[ref];
    return {
      presetId: ref,
      density: preset.density,
      friction: preset.friction,
      restitution: preset.restitution,
    };
  }
  if (ref && typeof ref === 'object') {
    return {
      presetId: null,
      density: clampNumber(
        ref.density,
        MECHANICS_CONFIG.solver.bodyLimits.densityMin,
        MECHANICS_CONFIG.solver.bodyLimits.densityMax,
        700,
      ),
      friction: clampNumber(
        ref.friction,
        MECHANICS_CONFIG.solver.bodyLimits.frictionMin,
        MECHANICS_CONFIG.solver.bodyLimits.frictionMax,
        0.4,
      ),
      restitution: clampNumber(
        ref.restitution,
        MECHANICS_CONFIG.solver.bodyLimits.restitutionMin,
        MECHANICS_CONFIG.solver.bodyLimits.restitutionMax,
        0.3,
      ),
    };
  }
  const fallback = MATERIAL_PRESETS.wood;
  return {
    presetId: 'wood',
    density: fallback.density,
    friction: fallback.friction,
    restitution: fallback.restitution,
  };
}

export function materialForEntity(entity: EntityIR): ResolvedMaterial {
  const base = resolveMaterial(entity.material);
  const params = entity.params;
  return {
    presetId: base.presetId,
    density: clampNumber(
      params.density ?? base.density,
      MECHANICS_CONFIG.solver.bodyLimits.densityMin,
      MECHANICS_CONFIG.solver.bodyLimits.densityMax,
      base.density,
    ),
    friction: clampNumber(
      params.friction ?? base.friction,
      MECHANICS_CONFIG.solver.bodyLimits.frictionMin,
      MECHANICS_CONFIG.solver.bodyLimits.frictionMax,
      base.friction,
    ),
    restitution: clampNumber(
      params.restitution ?? base.restitution,
      MECHANICS_CONFIG.solver.bodyLimits.restitutionMin,
      MECHANICS_CONFIG.solver.bodyLimits.restitutionMax,
      base.restitution,
    ),
  };
}

export function clampNumber(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, value));
}

/**
 * Combined coefficient is Rapier's default Average rule (deep/03 §3.2),
 * stated in the Advanced UI so "μ of the pair" is never hidden.
 */
export function combineAverage(a: number, b: number): number {
  return (a + b) / 2;
}

export function materialTotals() {
  return {
    presets: MATERIAL_PRESET_IDS.length,
    combineRule: MECHANICS_CONFIG.materials.combineRule,
  };
}
