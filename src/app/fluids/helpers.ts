import { FLUIDS_CONFIG } from '../../config/fluids';
import type { FluidDiagnostics } from '../../sim/fluids/solver';
import type { SceneDocument } from '../../sim/ir';

export interface FluidExperimentMeta {
  readonly file: string;
  readonly id: string;
}

export const FLUID_EXPERIMENTS: readonly FluidExperimentMeta[] =
  FLUIDS_CONFIG.experiments.files.map((file) => ({
    file,
    id: file.replace(/^\d+-/, '').replace(/\.physia\.json$/, ''),
  }));

export interface ColorStop {
  readonly t: number;
  readonly rgb: readonly [number, number, number];
}

/** Perceptually ordered colour maps (viridis-like for pressure/velocity, magma-like for dye); all labelled with units. */
export const COLOR_MAPS: Readonly<Record<string, readonly ColorStop[]>> = {
  viridis: [
    { t: 0, rgb: [68, 1, 84] },
    { t: 0.25, rgb: [59, 82, 139] },
    { t: 0.5, rgb: [33, 145, 140] },
    { t: 0.75, rgb: [94, 201, 98] },
    { t: 1, rgb: [253, 231, 37] },
  ],
  inferno: [
    { t: 0, rgb: [0, 0, 4] },
    { t: 0.25, rgb: [87, 16, 110] },
    { t: 0.5, rgb: [188, 55, 84] },
    { t: 0.75, rgb: [249, 142, 9] },
    { t: 1, rgb: [252, 255, 164] },
  ],
  cividis: [
    { t: 0, rgb: [0, 32, 76] },
    { t: 0.25, rgb: [45, 76, 118] },
    { t: 0.5, rgb: [113, 122, 126] },
    { t: 0.75, rgb: [182, 173, 125] },
    { t: 1, rgb: [255, 234, 70] },
  ],
};

export function interpolateStops(stops: readonly ColorStop[], t: number): [number, number, number] {
  const clamped = Math.max(0, Math.min(1, Number.isFinite(t) ? t : 0));
  let a = stops[0]!;
  let b = stops[stops.length - 1]!;
  for (let i = 0; i < stops.length - 1; i += 1) {
    const s0 = stops[i]!;
    const s1 = stops[i + 1]!;
    if (clamped >= s0.t && clamped <= s1.t) {
      a = s0;
      b = s1;
      break;
    }
  }
  const span = Math.max(1e-9, b.t - a.t);
  const f = Math.max(0, Math.min(1, (clamped - a.t) / span));
  return [
    a.rgb[0] + (b.rgb[0] - a.rgb[0]) * f,
    a.rgb[1] + (b.rgb[1] - a.rgb[1]) * f,
    a.rgb[2] + (b.rgb[2] - a.rgb[2]) * f,
  ];
}

export function colorMapCss(stops: readonly ColorStop[], t: number): string {
  const [r, g, b] = interpolateStops(stops, t);
  return `rgb(${Math.round(r)},${Math.round(g)},${Math.round(b)})`;
}

export function mapForMode(mode: string, colorBlindSafe: boolean): readonly ColorStop[] {
  if (mode === 'dye') return COLOR_MAPS.inferno!;
  return colorBlindSafe ? COLOR_MAPS.cividis! : COLOR_MAPS.viridis!;
}

export interface SphProbeReading {
  readonly pressurePa: number;
  readonly densityKgM3: number;
  readonly depthM: number;
  readonly sampleCount: number;
  readonly speedMps: number;
  readonly dye: number;
}

/** Kernel-weighted probe over the rendered SPH particle snapshot (same Wendland C2 kernel as the solver). */
export function probeSph(
  diag: FluidDiagnostics | null,
  x: number,
  y: number,
  spacingM: number,
  surfaceY: number,
): SphProbeReading {
  const sph = diag?.sph;
  if (!sph) {
    return {
      pressurePa: 0,
      densityKgM3: FLUIDS_CONFIG.water.restDensity,
      depthM: 0,
      sampleCount: 0,
      speedMps: 0,
      dye: 0,
    };
  }
  const h = FLUIDS_CONFIG.sph.smoothingRatio * spacingM;
  const support = 2 * h;
  const alpha = 7 / (4 * Math.PI * h * h);
  const particles = sph.particles;
  const stride = sph.particleStride;
  let sumW = 0;
  let sumP = 0;
  let sumRho = 0;
  let sumSpeed = 0;
  let sumDye = 0;
  let samples = 0;
  for (let k = 0; k + stride - 1 < particles.length; k += stride) {
    const dx = (particles[k] ?? 0) - x;
    const dy = (particles[k + 1] ?? 0) - y;
    const r2 = dx * dx + dy * dy;
    if (r2 >= support * support) continue;
    const q = Math.sqrt(r2) / h;
    if (q >= 2) continue;
    const t = 1 - q / 2;
    const w = alpha * t * t * t * t * (2 * q + 1);
    sumW += w;
    sumP += w * (particles[k + 4] ?? 0);
    sumRho += w * (particles[k + 6] ?? FLUIDS_CONFIG.water.restDensity);
    sumSpeed += w * Math.hypot(particles[k + 2] ?? 0, particles[k + 3] ?? 0);
    sumDye += w * (particles[k + 5] ?? 0);
    samples += 1;
  }
  if (sumW <= 0) {
    return {
      pressurePa: 0,
      densityKgM3: 0,
      depthM: Math.max(0, surfaceY - y),
      sampleCount: 0,
      speedMps: 0,
      dye: 0,
    };
  }
  return {
    pressurePa: sumP / sumW,
    densityKgM3: sumRho / sumW,
    depthM: Math.max(0, surfaceY - y),
    sampleCount: samples,
    speedMps: sumSpeed / sumW,
    dye: sumDye / sumW,
  };
}

export interface JetReading {
  readonly coreSpeedMps: number;
  readonly meanSpeedMps: number;
  readonly sampleCount: number;
}

/** Exiting jet statistics from SPH particles in a rectangular region (core = 90th percentile vx). */
export function jetStats(
  diag: FluidDiagnostics | null,
  x0: number,
  x1: number,
  y0: number,
  y1: number,
): JetReading {
  const sph = diag?.sph;
  if (!sph) return { coreSpeedMps: 0, meanSpeedMps: 0, sampleCount: 0 };
  const speeds: number[] = [];
  let sum = 0;
  for (let k = 0; k + sph.particleStride - 1 < sph.particles.length; k += sph.particleStride) {
    const x = sph.particles[k] ?? 0;
    const y = sph.particles[k + 1] ?? 0;
    if (x < x0 || x > x1 || y < y0 || y > y1) continue;
    const vx = sph.particles[k + 2] ?? 0;
    speeds.push(vx);
    sum += vx;
  }
  if (speeds.length === 0) return { coreSpeedMps: 0, meanSpeedMps: 0, sampleCount: 0 };
  speeds.sort((a, b) => b - a);
  const q90 = speeds[Math.max(0, Math.floor(speeds.length * 0.1))] ?? 0;
  return { coreSpeedMps: q90, meanSpeedMps: sum / speeds.length, sampleCount: speeds.length };
}

export function damFrontX(diag: FluidDiagnostics | null, floorBandM: number): number {
  const sph = diag?.sph;
  if (!sph) return 0;
  let front = 0;
  for (let k = 0; k + sph.particleStride - 1 < sph.particles.length; k += sph.particleStride) {
    const x = sph.particles[k] ?? 0;
    const y = sph.particles[k + 1] ?? 0;
    if (y <= floorBandM && x > front) front = x;
  }
  return front;
}

/** Flux across a vertical section x0 (smoothed by caller over a time window). */
export function flowAcrossSection(
  diag: FluidDiagnostics | null,
  x0: number,
  spacingM: number,
): number {
  const sph = diag?.sph;
  if (!sph) return 0;
  const band = 0.85 * spacingM;
  let flux = 0;
  for (let k = 0; k + sph.particleStride - 1 < sph.particles.length; k += sph.particleStride) {
    const x = sph.particles[k] ?? 0;
    if (Math.abs(x - x0) > band) continue;
    const vx = sph.particles[k + 2] ?? 0;
    flux += vx * spacingM;
  }
  return flux;
}

/** Mean water surface height from SPH particles near a vertical band. */
export function surfaceHeightFromParticles(
  diag: FluidDiagnostics | null,
  x: number,
  bandM: number,
): number {
  const sph = diag?.sph;
  if (!sph) return 0;
  let top = 0;
  for (let k = 0; k + sph.particleStride - 1 < sph.particles.length; k += sph.particleStride) {
    const px = sph.particles[k] ?? 0;
    if (Math.abs(px - x) > bandM) continue;
    const py = sph.particles[k + 1] ?? 0;
    if (py > top) top = py;
  }
  return top;
}

/** Crest travel speed from two eta time series (crest tracking with parabolic interpolation). */
export function waveCelerity(
  times: readonly number[],
  a: readonly number[],
  b: readonly number[],
  distanceM: number,
): number | null {
  const n = times.length;
  if (n < 24 || a.length !== n || b.length !== n) return null;
  const start = Math.max(2, Math.floor(n * 0.2));
  const crests = (series: readonly number[]): number[] => {
    let maxAbs = 0;
    for (let i = start; i < n; i += 1) maxAbs = Math.max(maxAbs, Math.abs(series[i] ?? 0));
    if (!(maxAbs > 1e-9)) return [];
    const peaks: number[] = [];
    for (let i = start; i < n - 1; i += 1) {
      const p = series[i - 1] ?? 0;
      const c = series[i] ?? 0;
      const nx = series[i + 1] ?? 0;
      if (c > p && c >= nx && c > 0.35 * maxAbs) {
        const denom = p - 2 * c + nx;
        const off =
          Math.abs(denom) > 1e-12 ? Math.max(-0.5, Math.min(0.5, (0.5 * (p - nx)) / denom)) : 0;
        const dt = (times[1] ?? 0) - (times[0] ?? 0);
        peaks.push((times[i] ?? 0) + off * dt);
      }
    }
    return peaks;
  };
  const pa = crests(a);
  const pb = crests(b);
  if (pa.length === 0 || pb.length === 0) return null;
  const lags: number[] = [];
  for (const ta of pa) {
    let best: number | null = null;
    for (const tb of pb) {
      const lag = tb - ta;
      if (lag > 0 && (best === null || lag < best)) best = lag;
    }
    if (best !== null && best < 2) lags.push(best);
  }
  if (lags.length === 0) return null;
  lags.sort((x, y) => x - y);
  const lag = lags[Math.floor(lags.length / 2)] ?? lags[0]!;
  return lag > 0 ? distanceM / lag : null;
}

export interface FluidProbeRow {
  readonly timeSec: number;
  readonly probeId: string;
  readonly xM: number;
  readonly yM: number;
  readonly depthM: number;
  readonly pressurePa: number;
  readonly densityKgM3: number;
  readonly speedMps: number;
  readonly dye: number;
  readonly sampleCount: number;
  readonly flowRateM3S: number;
}

export function buildFluidProbeCsv(
  rows: readonly FluidProbeRow[],
  meta: {
    readonly sceneId: string;
    readonly sceneName: string;
    readonly mode: string;
    readonly spacingM: number;
    readonly restDensity: number;
    readonly soundSpeed: number;
    readonly viscosityModel: string;
    readonly surfaceTension: number;
  },
): string {
  const lines = [
    `# Physia fluids probe scene="${meta.sceneName}" sceneId=${meta.sceneId} mode=${meta.mode}`,
    `# rest_density=${meta.restDensity} spacing_m=${meta.spacingM} c0_mps=${meta.soundSpeed} viscosity_model=${meta.viscosityModel} sigma_model_n_per_m=${meta.surfaceTension}`,
    't_s,probe_id,x_m,y_m,depth_m,pressure_pa,density_kg_m3,speed_mps,dye,sample_count,flow_rate_m3_s',
  ];
  for (const r of rows) {
    lines.push(
      [
        r.timeSec.toPrecision(9),
        r.probeId,
        r.xM.toPrecision(6),
        r.yM.toPrecision(6),
        r.depthM.toPrecision(6),
        r.pressurePa.toPrecision(8),
        r.densityKgM3.toPrecision(8),
        r.speedMps.toPrecision(6),
        r.dye.toPrecision(5),
        String(r.sampleCount),
        r.flowRateM3S.toPrecision(7),
      ].join(','),
    );
  }
  return `${lines.join('\n')}\n`;
}

export function predictedDraft(
  densityKgM3: number,
  fluidDensityKgM3 = FLUIDS_CONFIG.water.restDensity,
): {
  readonly floats: boolean;
  readonly draftFraction: number;
} {
  if (densityKgM3 >= fluidDensityKgM3) return { floats: false, draftFraction: 1 };
  return { floats: true, draftFraction: densityKgM3 / fluidDensityKgM3 };
}

export function experimentIdOf(doc: SceneDocument): string {
  return doc.meta?.preset?.id ?? doc.id.replace(/^fluids-/, '');
}

export function tankSpacingOf(doc: SceneDocument): number {
  return doc.fluid?.tank?.spacingM ?? FLUIDS_CONFIG.sph.defaultSpacingM;
}

export function tankDimsOf(doc: SceneDocument): {
  readonly widthM: number;
  readonly heightM: number;
} {
  const t = doc.fluid?.tank;
  return {
    widthM: t?.widthM ?? 1.2,
    heightM: t?.heightM ?? 0.9,
  };
}

export function densityLabel(density: number): string {
  return `${Math.round(density)} kg/m³`;
}
