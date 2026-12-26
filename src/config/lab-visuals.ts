import { tokens } from '../design/tokens';

export type VisualLabId =
  | 'mechanics'
  | 'gravity'
  | 'fluids'
  | 'waves'
  | 'electricity'
  | 'thermo'
  | 'rq'
  | 'sandbox';

export interface LabVisualPreset {
  readonly lab: VisualLabId;
  readonly accentToken: string;
  readonly skyTop: string;
  readonly skyHorizon: string;
  readonly ground: string;
  readonly keyColor: string;
  readonly keyIntensity: number;
  readonly exposure: number;
  readonly fogColor: string;
  readonly fogDensity: number;
  readonly floorTint: string;
  readonly floorRoughness: number;
  readonly floorReflection: 'none' | 'fake' | 'planar';
  readonly causticColor: string;
  readonly shaftStrength: number;
}

const labs = tokens.color.labs;

/** Per-lab visual identity presets (stage 14 §5.7 / deep/08 §12). */
export const LAB_VISUALS: Readonly<Record<VisualLabId, LabVisualPreset>> = {
  mechanics: {
    lab: 'mechanics',
    accentToken: 'lab-mechanics',
    skyTop: '#1C2740',
    skyHorizon: '#6B4A2E',
    ground: '#3B2E22',
    keyColor: '#FFF2E0',
    keyIntensity: 2.9,
    exposure: 1.04,
    fogColor: '#3B2E22',
    fogDensity: 0.008,
    floorTint: '#D7DEEE',
    floorRoughness: 0.32,
    floorReflection: 'fake',
    causticColor: '#FFD7A8',
    shaftStrength: 0.18,
  },
  gravity: {
    lab: 'gravity',
    accentToken: 'lab-gravity',
    skyTop: '#070B1E',
    skyHorizon: '#26145C',
    ground: '#100A2E',
    keyColor: '#DCE8FF',
    keyIntensity: 2.3,
    exposure: 1.0,
    fogColor: '#140B3A',
    fogDensity: 0.01,
    floorTint: '#1B1636',
    floorRoughness: 0.2,
    floorReflection: 'planar',
    causticColor: '#A78BFA',
    shaftStrength: 0.24,
  },
  fluids: {
    lab: 'fluids',
    accentToken: 'lab-fluids',
    skyTop: '#062C3A',
    skyHorizon: '#0E7490',
    ground: '#063A42',
    keyColor: '#D8FBFF',
    keyIntensity: 2.6,
    exposure: 1.03,
    fogColor: '#064452',
    fogDensity: 0.011,
    floorTint: '#0E4C57',
    floorRoughness: 0.18,
    floorReflection: 'planar',
    causticColor: '#67E8F9',
    shaftStrength: 0.2,
  },
  waves: {
    lab: 'waves',
    accentToken: 'lab-waves',
    skyTop: '#12061F',
    skyHorizon: '#3B0F4D',
    ground: '#0B0514',
    keyColor: '#F5E8FF',
    keyIntensity: 2.2,
    exposure: 1.02,
    fogColor: '#150821',
    fogDensity: 0.013,
    floorTint: '#171024',
    floorRoughness: 0.16,
    floorReflection: 'fake',
    causticColor: '#F472B6',
    shaftStrength: 0.3,
  },
  electricity: {
    lab: 'electricity',
    accentToken: 'lab-electricity',
    skyTop: '#101622',
    skyHorizon: '#3F3A12',
    ground: '#15131C',
    keyColor: '#FFF7CC',
    keyIntensity: 2.5,
    exposure: 1.05,
    fogColor: '#1B1A22',
    fogDensity: 0.009,
    floorTint: '#22212B',
    floorRoughness: 0.24,
    floorReflection: 'fake',
    causticColor: '#FDE047',
    shaftStrength: 0.22,
  },
  thermo: {
    lab: 'thermo',
    accentToken: 'lab-thermo',
    skyTop: '#1A0A08',
    skyHorizon: '#7C2D12',
    ground: '#2A0F0A',
    keyColor: '#FFE4CC',
    keyIntensity: 2.8,
    exposure: 1.06,
    fogColor: '#3B120B',
    fogDensity: 0.01,
    floorTint: '#4A1E14',
    floorRoughness: 0.4,
    floorReflection: 'fake',
    causticColor: '#FB923C',
    shaftStrength: 0.26,
  },
  rq: {
    lab: 'rq',
    accentToken: 'lab-quantum',
    skyTop: '#0A0618',
    skyHorizon: '#4C1D95',
    ground: '#0E0822',
    keyColor: '#F3E8FF',
    keyIntensity: 2.4,
    exposure: 1.02,
    fogColor: '#170B31',
    fogDensity: 0.012,
    floorTint: '#1B1233',
    floorRoughness: 0.16,
    floorReflection: 'planar',
    causticColor: '#C084FC',
    shaftStrength: 0.34,
  },
  sandbox: {
    lab: 'sandbox',
    accentToken: 'lab-sandbox',
    skyTop: '#DDEBE2',
    skyHorizon: '#BFE3CC',
    ground: '#7FB894',
    keyColor: '#FFF8EC',
    keyIntensity: 2.4,
    exposure: 1.02,
    fogColor: '#BCD8C6',
    fogDensity: 0.007,
    floorTint: '#D7EEE1',
    floorRoughness: 0.46,
    floorReflection: 'fake',
    causticColor: '#86EFAC',
    shaftStrength: 0.16,
  },
};

export const LAB_VISUAL_IDS = Object.keys(LAB_VISUALS) as readonly VisualLabId[];

export function visualPreset(lab: string): LabVisualPreset {
  const normalized = lab === 'optics' ? 'waves' : lab === 'quantum' ? 'rq' : lab;
  return LAB_VISUALS[normalized as VisualLabId] ?? LAB_VISUALS.mechanics;
}

export function labAccentHex(lab: string): string {
  const preset = visualPreset(lab);
  return labs[preset.lab as keyof typeof labs];
}

export function labFromLocationSearch(search: string): VisualLabId {
  const lab = new URLSearchParams(search).get('lab') ?? '';
  if (lab === 'gravity') return 'gravity';
  if (lab === 'fluids') return 'fluids';
  if (lab === 'waves' || lab === 'optics') return 'waves';
  if (lab === 'electricity') return 'electricity';
  if (lab === 'thermo') return 'thermo';
  if (lab === 'rq') return 'rq';
  if (lab === 'sandbox') return 'sandbox';
  return 'mechanics';
}
