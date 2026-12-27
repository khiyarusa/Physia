import { THERMO_CONFIG } from '../../config/thermo';

const { R, avogadro } = THERMO_CONFIG.constants;

export function speedStats(
  molarMassKg: number,
  temperatureK: number,
): {
  readonly vRms: number;
  readonly vMean: number;
  readonly vMp: number;
} {
  const T = Math.max(THERMO_CONFIG.gas.minTemperatureK, temperatureK);
  const M = Math.max(1e-9, molarMassKg);
  return {
    vRms: Math.sqrt((3 * R * T) / M),
    vMean: Math.sqrt((8 * R * T) / (Math.PI * M)),
    vMp: Math.sqrt((2 * R * T) / M),
  };
}

export function temperatureFromMeanSqSpeed(molarMassKg: number, meanSqSpeed: number): number {
  const M = Math.max(1e-9, molarMassKg);
  return Math.max(0, (M * meanSqSpeed) / (3 * R));
}

/** Maxwell–Boltzmann speed pdf f(v). */
export function maxwellBoltzmannPdf(v: number, molarMassKg: number, temperatureK: number): number {
  if (v <= 0) return 0;
  const M = Math.max(1e-9, molarMassKg);
  const T = Math.max(THERMO_CONFIG.gas.minTemperatureK, temperatureK);
  const a = M / (2 * R * T);
  return 4 * Math.PI * Math.pow(a / Math.PI, 1.5) * v * v * Math.exp(-a * v * v);
}

export interface SpeedHistogram {
  readonly edges: Float64Array;
  readonly centers: Float64Array;
  readonly pdf: Float64Array;
  readonly counts: Float64Array;
  readonly analytic: Float64Array;
  readonly binWidth: number;
  readonly vMax: number;
  readonly chiSquare: number;
  readonly samples: number;
}

/** Histogram a flat [vx,vy,vz,...] or speeds array into normalized pdf bins. */
export function buildSpeedHistogram(
  speeds: Float64Array,
  molarMassKg: number,
  temperatureK: number,
  bins = THERMO_CONFIG.gas.histogramBins,
): SpeedHistogram {
  const stats = speedStats(molarMassKg, temperatureK);
  const vMax = Math.max(1e-6, stats.vRms * THERMO_CONFIG.gas.histogramMaxVrmsMultiple);
  const binWidth = vMax / bins;
  const edges = new Float64Array(bins + 1);
  const centers = new Float64Array(bins);
  const counts = new Float64Array(bins);
  const pdf = new Float64Array(bins);
  const analytic = new Float64Array(bins);
  for (let i = 0; i <= bins; i += 1) edges[i] = i * binWidth;
  for (let i = 0; i < bins; i += 1) {
    centers[i] = (i + 0.5) * binWidth;
    analytic[i] = maxwellBoltzmannPdf(centers[i]!, molarMassKg, temperatureK);
  }
  let samples = 0;
  for (let i = 0; i < speeds.length; i += 1) {
    const v = speeds[i]!;
    if (!Number.isFinite(v) || v < 0 || v >= vMax) continue;
    const b = Math.min(bins - 1, Math.max(0, Math.floor(v / binWidth)));
    counts[b] = (counts[b] ?? 0) + 1;
    samples += 1;
  }
  const norm = samples > 0 ? 1 / (samples * binWidth) : 0;
  let chi = 0;
  let used = 0;
  for (let i = 0; i < bins; i += 1) {
    const p = (counts[i] ?? 0) * norm;
    pdf[i] = p;
    const expectedCount = analytic[i]! * binWidth * samples;
    if (expectedCount > 5) {
      chi += ((counts[i] ?? 0) - expectedCount) ** 2 / expectedCount;
      used += 1;
    }
  }
  return {
    edges,
    centers,
    pdf,
    counts,
    analytic,
    binWidth,
    vMax,
    chiSquare: used > 0 ? chi / (used * Math.max(1, samples) * 1e-6 + used) : 0,
    samples,
  };
}

/** Reduced chi²-style agreement metric used for the UI meter. */
export function histogramAgreement(hist: SpeedHistogram): number {
  if (hist.samples <= 0) return 0;
  let sumAbs = 0;
  let sumRef = 0;
  for (let i = 0; i < hist.pdf.length; i += 1) {
    const obs = hist.pdf[i]!;
    const exp = hist.analytic[i]!;
    sumAbs += Math.abs(obs - exp);
    sumRef += exp;
  }
  return sumRef > 0 ? Math.max(0, 1 - sumAbs / sumRef) : 0;
}

export function meanFreePath(
  molarMassKg: number,
  diameterM: number,
  numberDensityPerM3: number,
): number {
  void molarMassKg;
  const n = Math.max(1e-30, numberDensityPerM3);
  const d = Math.max(1e-15, diameterM);
  return 1 / (Math.SQRT2 * n * Math.PI * d * d);
}

export function moleculesPerDot(moles: number, particleCount: number): number {
  return (moles * avogadro) / Math.max(1, particleCount);
}

export function thermalSpeedScale(molarMassKg: number, temperatureK: number): number {
  return Math.sqrt(
    (R * Math.max(THERMO_CONFIG.gas.minTemperatureK, temperatureK)) / Math.max(1e-9, molarMassKg),
  );
}

export function boilingPointAtPressureAtm(pressureAtm: number): number {
  const mWater = 0.018015;
  const lv = THERMO_CONFIG.phase.latentVaporizationJkg;
  const t1 = 373.15;
  const invT = 1 / t1 - (R / mWater / lv) * Math.log(Math.max(1e-6, pressureAtm));
  return 1 / invT - 273.15;
}

/** Van der Waals equation of state p = nRT/(V − nb) − a n²/V² (advanced comparison). */
export function vdwPressurePa(
  moles: number,
  temperatureK: number,
  volumeM3: number,
  species: keyof typeof THERMO_CONFIG.vdw,
): number {
  const n = Math.max(0, moles);
  const T = Math.max(THERMO_CONFIG.gas.minTemperatureK, temperatureK);
  const V = Math.max(1e-12, volumeM3);
  const coeff = THERMO_CONFIG.vdw[species] ?? THERMO_CONFIG.vdw.N2;
  if (V <= n * coeff.b) return 1e9;
  const p = (n * R * T) / (V - n * coeff.b) - (coeff.a * n * n) / (V * V);
  return Math.max(0, p);
}

export function vdwCompressibilityZ(
  moles: number,
  temperatureK: number,
  volumeM3: number,
  species: keyof typeof THERMO_CONFIG.vdw,
): number {
  const n = Math.max(0, moles);
  const ideal = n * R * Math.max(THERMO_CONFIG.gas.minTemperatureK, temperatureK);
  if (!(ideal > 0) || !(volumeM3 > 0)) return 0;
  return (vdwPressurePa(n, temperatureK, volumeM3, species) * volumeM3) / ideal;
}
