import { WAVES_CONFIG, type WaveColorMode } from '../../config/waves';
import type { SceneDocument } from '../../sim/ir';
import type { WaveDiagnostics } from '../../sim/waves/solver';

export interface WaveExperimentMeta {
  readonly file: string;
  readonly id: string;
}

export const WAVE_EXPERIMENTS: readonly WaveExperimentMeta[] = WAVES_CONFIG.experiments.files.map(
  (file) => ({
    file,
    id: file.replace(/^\d+-/, '').replace(/\.physia\.json$/, ''),
  }),
);

export interface ColorStop {
  readonly t: number;
  readonly rgb: readonly [number, number, number];
}
const VIRIDIS: readonly ColorStop[] = [
  { t: 0, rgb: [68, 1, 84] },
  { t: 0.25, rgb: [59, 82, 139] },
  { t: 0.5, rgb: [33, 145, 140] },
  { t: 0.75, rgb: [94, 201, 98] },
  { t: 1, rgb: [253, 231, 37] },
];
const CIVIDIS: readonly ColorStop[] = [
  { t: 0, rgb: [0, 32, 76] },
  { t: 0.25, rgb: [45, 76, 118] },
  { t: 0.5, rgb: [113, 122, 126] },
  { t: 0.75, rgb: [182, 173, 125] },
  { t: 1, rgb: [255, 234, 70] },
];
const INFERNO: readonly ColorStop[] = [
  { t: 0, rgb: [0, 0, 4] },
  { t: 0.25, rgb: [87, 16, 110] },
  { t: 0.5, rgb: [188, 55, 84] },
  { t: 0.75, rgb: [249, 142, 9] },
  { t: 1, rgb: [252, 255, 164] },
];

export function mapForWaveMode(mode: WaveColorMode, colorBlindSafe: boolean): readonly ColorStop[] {
  if (mode === 'energy') return INFERNO;
  return colorBlindSafe ? CIVIDIS : VIRIDIS;
}

export function colorMapCss(stops: readonly ColorStop[], t: number): string {
  const c = Math.max(0, Math.min(1, Number.isFinite(t) ? t : 0));
  let a = stops[0]!;
  let b = stops[stops.length - 1]!;
  for (let i = 0; i < stops.length - 1; i += 1) {
    if (c >= stops[i]!.t && c <= stops[i + 1]!.t) {
      a = stops[i]!;
      b = stops[i + 1]!;
      break;
    }
  }
  const f = Math.max(0, Math.min(1, (c - a.t) / Math.max(1e-9, b.t - a.t)));
  const r = a.rgb[0] + (b.rgb[0] - a.rgb[0]) * f;
  const g = a.rgb[1] + (b.rgb[1] - a.rgb[1]) * f;
  const bl = a.rgb[2] + (b.rgb[2] - a.rgb[2]) * f;
  return `rgb(${Math.round(r)},${Math.round(g)},${Math.round(bl)})`;
}

export function sampleEtaAt(
  eta: Float32Array,
  gridSize: number,
  sizeM: number,
  xM: number,
  yM: number,
): number {
  const dx = sizeM / gridSize;
  const gx = Math.max(0, Math.min(gridSize - 1.001, xM / dx));
  const gy = Math.max(0, Math.min(gridSize - 1.001, yM / dx));
  const ix = Math.floor(gx);
  const iy = Math.floor(gy);
  const fx = gx - ix;
  const fy = gy - iy;
  const ix1 = Math.min(gridSize - 1, ix + 1);
  const iy1 = Math.min(gridSize - 1, iy + 1);
  const a = eta[iy * gridSize + ix] ?? 0;
  const b = eta[iy * gridSize + ix1] ?? 0;
  const c = eta[iy1 * gridSize + ix] ?? 0;
  const d = eta[iy1 * gridSize + ix1] ?? 0;
  return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
}

export function experimentIdOf(doc: SceneDocument): string {
  return doc.meta?.preset?.id ?? doc.id.replace(/^waves-/, '');
}

export interface WaveProbeRow {
  readonly timeSec: number;
  readonly metric: string;
  readonly measured: number;
  readonly analytic: number;
  readonly unit: string;
}

export function buildWaveCsv(
  rows: readonly WaveProbeRow[],
  meta: { readonly sceneId: string; readonly sceneName: string; readonly mode: string },
): string {
  const lines = [
    `# Physia waves/optics measurement scene="${meta.sceneName}" sceneId=${meta.sceneId} mode=${meta.mode}`,
    't_s,metric,measured,analytic,unit',
  ];
  for (const r of rows) {
    lines.push(
      [
        r.timeSec.toPrecision(9),
        r.metric,
        r.measured.toPrecision(9),
        r.analytic.toPrecision(9),
        r.unit,
      ].join(','),
    );
  }
  return `${lines.join('\n')}\n`;
}

export function probeLineFromTank(
  diag: WaveDiagnostics | null,
  xM: number,
  y0M: number,
  y1M: number,
  samples = 151,
): { readonly intensity: number[]; readonly positions: number[] } {
  const tank = diag?.tank;
  if (!tank) return { intensity: [], positions: [] };
  const intensity: number[] = [];
  const positions: number[] = [];
  for (let i = 0; i < samples; i += 1) {
    const frac = samples > 1 ? i / (samples - 1) : 0.5;
    const y = y0M + (y1M - y0M) * frac;
    positions.push(y);
    // instantaneous intensity fallback for display (time-averaged reading comes from solver estimate)
    const v = sampleEtaAt(tank.eta, tank.gridSize, tank.sizeM, xM, y);
    intensity.push(v * v);
  }
  return { intensity, positions };
}

/** Lightweight visibility contrast from a set of values. */
export function visibility(values: readonly number[]): number {
  if (values.length < 2) return 0;
  const max = Math.max(...values);
  const min = Math.min(...values);
  return max > 0 ? (max - min) / (max + min) : 0;
}
