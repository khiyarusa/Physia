import { QUALITY_TIERS, type QualityTier } from './quality';

export type EffectId =
  | 'bloom'
  | 'ssao'
  | 'dof'
  | 'grain'
  | 'vignette'
  | 'volumetrics'
  | 'caustics'
  | 'trails'
  | 'contactShadows'
  | 'fieldLines'
  | 'shockwave'
  | 'taa';

export interface EffectDef {
  readonly id: EffectId;
  readonly labelKey: string;
  readonly explanationKey: string;
  readonly contractKey: string;
  readonly minTier: QualityTier;
  readonly costClass: 'cheap' | 'medium' | 'heavy';
  readonly defaultEnabled: boolean;
  readonly ladderOrder: number;
}

/** Effect registry: min tier, cost class, honesty/human explanation keys, ladder order. */
export const EFFECT_DEFS: readonly EffectDef[] = [
  {
    id: 'vignette',
    labelKey: 'fx.vignette',
    explanationKey: 'fx.vignetteDesc',
    contractKey: 'fx.note.artistic',
    minTier: 'low',
    costClass: 'cheap',
    defaultEnabled: true,
    ladderOrder: 1,
  },
  {
    id: 'grain',
    labelKey: 'fx.grain',
    explanationKey: 'fx.grainDesc',
    contractKey: 'fx.note.artistic',
    minTier: 'low',
    costClass: 'cheap',
    defaultEnabled: true,
    ladderOrder: 1,
  },
  {
    id: 'dof',
    labelKey: 'fx.dof',
    explanationKey: 'fx.dofDesc',
    contractKey: 'fx.note.artistic',
    minTier: 'ultra',
    costClass: 'heavy',
    defaultEnabled: true,
    ladderOrder: 2,
  },
  {
    id: 'volumetrics',
    labelKey: 'fx.volumetrics',
    explanationKey: 'fx.volumetricsDesc',
    contractKey: 'fx.note.volumetrics',
    minTier: 'high',
    costClass: 'heavy',
    defaultEnabled: true,
    ladderOrder: 3,
  },
  {
    id: 'bloom',
    labelKey: 'fx.bloom',
    explanationKey: 'fx.bloomDesc',
    contractKey: 'fx.note.artistic',
    minTier: 'medium',
    costClass: 'medium',
    defaultEnabled: true,
    ladderOrder: 4,
  },
  {
    id: 'ssao',
    labelKey: 'fx.ssao',
    explanationKey: 'fx.ssaoDesc',
    contractKey: 'fx.note.artistic',
    minTier: 'high',
    costClass: 'medium',
    defaultEnabled: true,
    ladderOrder: 5,
  },
  {
    id: 'caustics',
    labelKey: 'fx.caustics',
    explanationKey: 'fx.causticsDesc',
    contractKey: 'fx.note.caustics',
    minTier: 'medium',
    costClass: 'medium',
    defaultEnabled: true,
    ladderOrder: 6,
  },
  {
    id: 'trails',
    labelKey: 'fx.trails',
    explanationKey: 'fx.trailsDesc',
    contractKey: 'fx.note.trails',
    minTier: 'potato',
    costClass: 'cheap',
    defaultEnabled: true,
    ladderOrder: 7,
  },
  {
    id: 'contactShadows',
    labelKey: 'fx.contactShadows',
    explanationKey: 'fx.contactShadowsDesc',
    contractKey: 'fx.note.contact',
    minTier: 'potato',
    costClass: 'cheap',
    defaultEnabled: true,
    ladderOrder: 8,
  },
  {
    id: 'fieldLines',
    labelKey: 'fx.fieldLines',
    explanationKey: 'fx.fieldLinesDesc',
    contractKey: 'fx.note.fieldLines',
    minTier: 'low',
    costClass: 'medium',
    defaultEnabled: true,
    ladderOrder: 9,
  },
  {
    id: 'shockwave',
    labelKey: 'fx.shockwave',
    explanationKey: 'fx.shockwaveDesc',
    contractKey: 'fx.note.shockwave',
    minTier: 'low',
    costClass: 'cheap',
    defaultEnabled: true,
    ladderOrder: 10,
  },
  {
    id: 'taa',
    labelKey: 'fx.taa',
    explanationKey: 'fx.taaDesc',
    contractKey: 'fx.note.taa',
    minTier: 'ultra',
    costClass: 'heavy',
    defaultEnabled: true,
    ladderOrder: 11,
  },
];

const EFFECT_BY_ID = new Map(EFFECT_DEFS.map((def) => [def.id, def]));
const TIER_ORDER = new Map<QualityTier, number>(QUALITY_TIERS.map((tier, index) => [tier, index]));

export function getEffectDef(id: EffectId): EffectDef | null {
  return EFFECT_BY_ID.get(id) ?? null;
}

export function effectSupportedAtTier(id: EffectId, tier: QualityTier): boolean {
  const def = getEffectDef(id);
  if (!def) return false;
  return (TIER_ORDER.get(tier) ?? 0) >= (TIER_ORDER.get(def.minTier) ?? 0);
}

/** User override (true/false) wins over defaults; auto = default only if tier supports it. */
export function effectEnabled(
  id: EffectId,
  tier: QualityTier,
  overrides: Readonly<Partial<Record<EffectId, boolean>>> = {},
): boolean {
  const def = getEffectDef(id);
  if (!def) return false;
  if (!effectSupportedAtTier(id, tier)) return false;
  const override = overrides[id];
  if (override !== undefined) return override;
  return def.defaultEnabled;
}

export function effectsForTier(
  tier: QualityTier,
  overrides: Readonly<Partial<Record<EffectId, boolean>>> = {},
): readonly EffectId[] {
  return EFFECT_DEFS.filter((def) => effectEnabled(def.id, tier, overrides)).map((def) => def.id);
}
