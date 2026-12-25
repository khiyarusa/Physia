import { RQ_CONFIG } from '../../config/relativity-quantum';
import { createSimRng, type SimRng } from '../rng';
import {
  angularWavefunction,
  doubleSlitIntensity,
  whichPathIntensity,
  radialProbability,
  type gaussianPacketMoments,
  gaussianPacketMoments as packetMoments,
} from './wave';

const Q = RQ_CONFIG.quantum;

export interface SlitSampler {
  readonly ys: Float64Array;
  readonly cdf: Float64Array;
  readonly yMaxM: number;
  readonly fringeSpacingM: number;
  readonly lambdaM: number;
  readonly dM: number;
  readonly Lm: number;
  readonly slitWidthM: number;
  readonly visibility: number;
}

export function createSlitSampler(params: {
  readonly lambdaM: number;
  readonly dM: number;
  readonly Lm: number;
  readonly slitWidthM: number;
  readonly visibility: number;
  readonly bins?: number;
}): SlitSampler {
  const fringe = (params.lambdaM * params.Lm) / Math.max(1e-12, params.dM);
  const yMax = fringe * Q.doubleSlit.yMaxFringes;
  const bins = params.bins ?? Q.doubleSlit.gridBins;
  const ys = new Float64Array(bins + 1);
  const cdf = new Float64Array(bins + 1);
  let total = 0;
  for (let i = 0; i <= bins; i += 1) {
    const y = -yMax + (2 * yMax * i) / bins;
    ys[i] = y;
    if (i > 0) {
      const yPrev = ys[i - 1]!;
      const mid = (y + yPrev) / 2;
      const val =
        params.visibility >= 0.999
          ? doubleSlitIntensity(mid, params.lambdaM, params.dM, params.Lm, params.slitWidthM, 1)
          : params.visibility <= 0.001
            ? whichPathIntensity(mid, params.lambdaM, params.dM, params.Lm, params.slitWidthM)
            : doubleSlitIntensity(
                mid,
                params.lambdaM,
                params.dM,
                params.Lm,
                params.slitWidthM,
                params.visibility,
              );
      total += val * Math.abs(y - yPrev);
    }
    cdf[i] = total;
  }
  for (let i = 0; i <= bins; i += 1) cdf[i] = cdf[i]! / Math.max(1e-30, total);
  return {
    ys,
    cdf,
    yMaxM: yMax,
    fringeSpacingM: fringe,
    lambdaM: params.lambdaM,
    dM: params.dM,
    Lm: params.Lm,
    slitWidthM: params.slitWidthM,
    visibility: params.visibility,
  };
}

export function sampleSlitY(sampler: SlitSampler, rng: SimRng): number {
  const u = rng.next();
  const cdf = sampler.cdf;
  const ys = sampler.ys;
  let lo = 0;
  let hi = cdf.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (cdf[mid]! < u) lo = mid;
    else hi = mid;
  }
  const span = cdf[hi]! - cdf[lo]!;
  const f = span > 0 ? (u - cdf[lo]!) / span : 0;
  return ys[lo]! + (ys[hi]! - ys[lo]!) * f;
}

/** Batch-sample n hits; writes into out starting at offset; returns new offset. */
export function sampleSlitHits(
  sampler: SlitSampler,
  rng: SimRng,
  n: number,
  out?: Float32Array,
  offset = 0,
): { readonly hits: Float32Array; readonly offset: number } {
  const buf = out ?? new Float32Array(n);
  const start = out ? offset : 0;
  for (let i = 0; i < n; i += 1) {
    if (start + i < buf.length) buf[start + i] = sampleSlitY(sampler, rng);
  }
  return { hits: buf, offset: start + n };
}

/** Histogram of hit positions over [-yMax, yMax]. */
export function slitHistogram(
  hits: Float32Array,
  yMaxM: number,
  bins: number,
): { readonly counts: Uint32Array; readonly centers: Float64Array; readonly binWidthM: number } {
  const counts = new Uint32Array(bins);
  const centers = new Float64Array(bins);
  const binWidthM = (2 * yMaxM) / bins;
  for (let i = 0; i < bins; i += 1) {
    centers[i] = -yMaxM + (i + 0.5) * binWidthM;
  }
  for (let i = 0; i < hits.length; i += 1) {
    const y = hits[i]!;
    const idx = Math.floor((y + yMaxM) / binWidthM);
    if (idx >= 0 && idx < bins) counts[idx] = (counts[idx] ?? 0) + 1;
  }
  return { counts, centers, binWidthM };
}

/**
 * Measured visibility from accumulated hits: 2|mean(cos(2π y / Δy))|.
 * For I(y)=1+V cos(2π y/Δy) this converges to V; for which-path sum of
 * single-slit envelopes it converges to 0 (within 1/sqrt(N) statistics).
 */
export function measuredVisibility(hits: Float32Array, fringeSpacingM: number): number {
  if (hits.length === 0 || fringeSpacingM <= 0) return 0;
  let sum = 0;
  const k = (2 * Math.PI) / fringeSpacingM;
  for (let i = 0; i < hits.length; i += 1) sum += Math.cos(k * hits[i]!);
  return Math.min(1, Math.abs((2 * sum) / hits.length));
}

/** Sample visibility of detector-on / partial distribution at fixed seed. */
export function sampleVisibility(
  sampler: SlitSampler,
  seed: number,
  hitsCount: number = Q.doubleSlit.visibilityHits,
): number {
  const rng = createSimRng(seed);
  const hits = new Float32Array(hitsCount);
  for (let i = 0; i < hitsCount; i += 1) hits[i] = sampleSlitY(sampler, rng);
  return measuredVisibility(hits, sampler.fringeSpacingM);
}

/** Reduced chi-square between measured histogram counts and expected probabilities. */
export function chiSquareFromHistogram(
  counts: Uint32Array,
  expectedProb: Float64Array,
  totalHits: number,
): { readonly chi2: number; readonly dof: number; readonly reduced: number } {
  let chi2 = 0;
  let dof = 0;
  for (let i = 0; i < counts.length; i += 1) {
    const e = (expectedProb[i] ?? 0) * totalHits;
    if (e < 5) continue;
    const o = counts[i] ?? 0;
    chi2 += ((o - e) * (o - e)) / e;
    dof += 1;
  }
  const effectiveDof = Math.max(1, dof - 1);
  return { chi2, dof: effectiveDof, reduced: chi2 / effectiveDof };
}

/** Peak-finding fringe spacing estimator on a histogram. */
export function fringeSpacingFromHistogram(counts: Uint32Array, binWidthM: number): number {
  let maxCount = 0;
  for (let i = 0; i < counts.length; i += 1) maxCount = Math.max(maxCount, counts[i] ?? 0);
  if (maxCount <= 0) return 0;
  const threshold = maxCount * 0.25;
  const peaks: number[] = [];
  const span = counts.length;
  const radius = 4;
  const raw: number[] = [];
  for (let i = radius; i < span - radius; i += 1) {
    const c = counts[i] ?? 0;
    if (c < threshold) continue;
    let isMax = true;
    for (let j = i - radius; j <= i + radius; j += 1) {
      if (j !== i && (counts[j] ?? 0) > c) {
        isMax = false;
        break;
      }
    }
    if (isMax && i > span * 0.15 && i < span * 0.85) {
      if (raw.length === 0 || i - raw[raw.length - 1]! > radius) {
        raw.push(i);
      } else {
        // keep the stronger of two adjacent plateau maxima
        const last = raw[raw.length - 1]!;
        if ((counts[i] ?? 0) > (counts[last] ?? 0)) raw[raw.length - 1] = i;
      }
    }
  }
  // Parabolic sub-bin refinement of each peak.
  for (const i of raw) {
    const y0 = counts[i - 1] ?? 0;
    const y1 = counts[i] ?? 0;
    const y2 = counts[i + 1] ?? 0;
    const denom = y0 - 2 * y1 + y2;
    const delta =
      Math.abs(denom) > 1e-9 ? Math.max(-0.5, Math.min(0.5, (0.5 * (y0 - y2)) / denom)) : 0;
    peaks.push((i + delta) * binWidthM);
  }
  if (peaks.length < 2) return 0;
  // Coarse period from linear regression of peak positions on fringe index.
  let sumI = 0;
  let sumX = 0;
  let sumIX = 0;
  let sumII = 0;
  const n = peaks.length;
  for (let i = 0; i < n; i += 1) {
    const x = peaks[i]!;
    sumI += i;
    sumX += x;
    sumIX += i * x;
    sumII += i * i;
  }
  const denomFit = n * sumII - sumI * sumI;
  if (Math.abs(denomFit) < 1e-12) return 0;
  const coarse = Math.abs((n * sumIX - sumI * sumX) / denomFit);
  if (!(coarse > 0)) return 0;
  // Refine by maximising the Fourier amplitude at the fringe frequency:
  // a smooth single-slit envelope changes amplitude, not frequency, so it
  // does not bias this estimator the way peak-position fitting does.
  const amplitudeAt = (period: number): number => {
    const k = (2 * Math.PI) / period;
    let re = 0;
    let im = 0;
    for (let i = 0; i < span; i += 1) {
      const c = counts[i] ?? 0;
      if (c === 0) continue;
      const y = (i + 0.5 - span / 2) * binWidthM;
      const phase = k * y;
      re += c * Math.cos(phase);
      im += c * Math.sin(phase);
    }
    return Math.hypot(re, im);
  };
  let lo = coarse * 0.85;
  let hi = coarse * 1.15;
  for (let pass = 0; pass < 3; pass += 1) {
    const steps = 48;
    let bestP = coarse;
    let bestA = -1;
    for (let j = 0; j <= steps; j += 1) {
      const p = lo + ((hi - lo) * j) / steps;
      const a = amplitudeAt(p);
      if (a > bestA) {
        bestA = a;
        bestP = p;
      }
    }
    const half = ((hi - lo) / steps) * 2;
    lo = Math.max(coarse * 0.5, bestP - half);
    hi = bestP + half;
    if (pass === 2) return bestP;
  }
  return coarse;
}

// ---------------------------------------------------------------------------
// Hydrogen orbital sampling (rejection sampling from |psi|^2)
// ---------------------------------------------------------------------------

interface RadialTable {
  readonly rMaxA0: number;
  readonly rA0: Float64Array;
  readonly cdf: Float64Array;
}

const radialTables = new Map<string, RadialTable>();

function radialTable(n: number, l: number): RadialTable {
  const key = `${n}:${l}`;
  const existing = radialTables.get(key);
  if (existing) return existing;
  const rMaxA0 = 60;
  const steps = 2400;
  const rA0 = new Float64Array(steps + 1);
  const cdf = new Float64Array(steps + 1);
  let total = 0;
  const dr = rMaxA0 / steps;
  for (let i = 0; i <= steps; i += 1) {
    const r = i * dr;
    rA0[i] = r;
    if (i > 0) {
      const mid = (i - 0.5) * dr;
      const a0 = RQ_CONFIG.constants.a0;
      total += radialProbability(n, l, mid * a0) * dr * a0;
    }
    cdf[i] = total;
  }
  for (let i = 0; i <= steps; i += 1) cdf[i] = cdf[i]! / Math.max(1e-300, total);
  const table = { rMaxA0, rA0, cdf };
  radialTables.set(key, table);
  return table;
}

export function orbitalRadialSample(n: number, l: number, rng: SimRng): number {
  const table = radialTable(n, l);
  const u = rng.next();
  let lo = 0;
  let hi = table.cdf.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (table.cdf[mid]! < u) lo = mid;
    else hi = mid;
  }
  const span = table.cdf[hi]! - table.cdf[lo]!;
  const f = span > 0 ? (u - table.cdf[lo]!) / span : 0;
  return table.rA0[lo]! + (table.rA0[hi]! - table.rA0[lo]!) * f;
}

export interface OrbitalCloud {
  readonly key: string;
  readonly n: number;
  readonly l: number;
  readonly m: number;
  readonly count: number;
  readonly xyzA0: Float32Array; // x,y,z triplets in units of a0
  readonly meanR: number;
  readonly meanRA0: number;
  readonly fractionInsideA0: number;
  readonly rMaxA0: number;
  readonly radialCounts: Uint32Array;
  readonly radialEdgesA0: Float64Array;
  readonly nodalPlaneFraction: number;
  readonly seed: number;
}

const cloudCache = new Map<string, OrbitalCloud>();

function maxAngularDensity(l: number, m: number): number {
  let max = 1e-12;
  for (let it = 0; it <= 48; it += 1) {
    const theta = (Math.PI * it) / 48;
    for (let ip = 0; ip < 48; ip += 1) {
      const phi = (2 * Math.PI * ip) / 48;
      const y = angularWavefunction(l, m, theta, phi);
      const d = y * y;
      if (d > max) max = d;
    }
  }
  return max;
}

const angularMaxCache = new Map<string, number>();

export function sampleOrbitalCloud(
  n: number,
  l: number,
  m: number,
  count: number,
  seed: number,
  cache = true,
): OrbitalCloud {
  const key = `orb:${n}:${l}:${m}:${count}:${seed}`;
  if (cache) {
    const hit = cloudCache.get(key);
    if (hit) return hit;
  }
  const rng = createSimRng(seed);
  const xyz = new Float32Array(count * 3);
  const rMaxA0 = 45;
  const radialBins = Q.hydrogen.radialHistogramBins;
  const radialCounts = new Uint32Array(radialBins);
  const radialEdgesA0 = new Float64Array(radialBins + 1);
  for (let i = 0; i <= radialBins; i += 1) radialEdgesA0[i] = (rMaxA0 * i) / radialBins;
  const amKey = `${l}:${m}`;
  let maxY2 = angularMaxCache.get(amKey);
  if (maxY2 === undefined) {
    maxY2 = maxAngularDensity(l, m);
    angularMaxCache.set(amKey, maxY2);
  }
  // Plane where angular part vanishes (nodal plane) depending on state.
  let meanR = 0;
  let inside = 0;
  let nodalCount = 0;
  let produced = 0;
  let guard = 0;
  const maxGuard = Math.max(200, count * 200);
  while (produced < count && guard < maxGuard) {
    guard += 1;
    const r = orbitalRadialSample(n, l, rng);
    if (r > rMaxA0) continue;
    // rejection sampling on sphere for angular density |Y_lm|^2
    const cosTheta = 2 * rng.next() - 1;
    const sinTheta = Math.sqrt(Math.max(0, 1 - cosTheta * cosTheta));
    const theta = Math.acos(cosTheta);
    const phi = 2 * Math.PI * rng.next();
    const y = angularWavefunction(l, m, theta, phi);
    const d = y * y;
    if (rng.next() * maxY2 > d) continue;
    const x = r * sinTheta * Math.cos(phi);
    const yy = r * sinTheta * Math.sin(phi);
    const z = r * cosTheta;
    xyz[produced * 3] = x;
    xyz[produced * 3 + 1] = yy;
    xyz[produced * 3 + 2] = z;
    produced += 1;
    meanR += r;
    if (r < 1) inside += 1;
    const bin = Math.min(radialBins - 1, Math.floor((r / rMaxA0) * radialBins));
    radialCounts[bin] = (radialCounts[bin] ?? 0) + 1;
    if (l === 1 && m === 0) {
      if (Math.abs(z) < 0.08 * Math.max(0.5, r)) nodalCount += 1;
    } else if (l === 2 && m === 2) {
      if (Math.abs(x) < 0.08 || Math.abs(yy) < 0.08) nodalCount += 1;
    }
  }
  const actual = Math.max(1, produced);
  const cloud: OrbitalCloud = {
    key,
    n,
    l,
    m,
    count: produced,
    xyzA0: xyz.subarray(0, produced * 3),
    meanR: meanR / actual,
    meanRA0: meanR / actual,
    fractionInsideA0: inside / actual,
    rMaxA0,
    radialCounts,
    radialEdgesA0,
    nodalPlaneFraction: nodalCount / actual,
    seed,
  };
  if (cache) {
    if (cloudCache.size >= Q.hydrogen.orbitalCacheMax) {
      const first = cloudCache.keys().next().value;
      if (first !== undefined) cloudCache.delete(first);
    }
    cloudCache.set(key, cloud);
  }
  return cloud;
}

export function clearOrbitalCache(): void {
  cloudCache.clear();
}

export function orbitalCacheSize(): number {
  return cloudCache.size;
}

/** Analytic radial-distribution samples for P(r) graph comparisons. */
export function radialProfile(
  n: number,
  l: number,
  samples = Q.hydrogen.radialSamples,
): {
  readonly rA0: Float64Array;
  readonly p: Float64Array;
  readonly peakRA0: number;
  readonly meanRA0: number;
} {
  const rMax = Q.hydrogen.radialMaxA0;
  const rA0 = new Float64Array(samples + 1);
  const p = new Float64Array(samples + 1);
  const a0 = RQ_CONFIG.constants.a0;
  let peakR = 0;
  let peakP = -1;
  let norm = 0;
  const dr = rMax / samples;
  for (let i = 0; i <= samples; i += 1) {
    const r = i * dr;
    rA0[i] = r;
    const val = radialProbability(n, l, r * a0) * a0;
    p[i] = val;
    norm += val * dr;
    if (val > peakP) {
      peakP = val;
      peakR = r;
    }
  }
  let mean = 0;
  for (let i = 0; i <= samples; i += 1) mean += rA0[i]! * (p[i]! / Math.max(1e-30, norm)) * dr;
  if (norm > 0) for (let i = 0; i <= samples; i += 1) p[i] = p[i]! / norm;
  return { rA0, p, peakRA0: peakR, meanRA0: mean };
}

// ---------------------------------------------------------------------------
// Uncertainty Gaussian momentum sampling
// ---------------------------------------------------------------------------

export function sampleMomentumHistogram(
  sigmaXM: number,
  seed: number,
  bins = Q.uncertainty.momentumBins,
): {
  readonly counts: Uint32Array;
  readonly centers: Float64Array;
  readonly sigmaPM: number;
  readonly sigmaMeasuredPM: number;
  readonly binWidth: number;
  readonly productJ: number;
  readonly analytic: ReturnType<typeof packetMoments>;
} {
  const moments = packetMoments(sigmaXM);
  const sigmaP = moments.deltaPM;
  const rng = createSimRng(seed);
  const n = RQ_CONFIG.sampling.gaussianSampleCount;
  const samples = new Float64Array(n);
  let sumP = 0;
  let sumP2 = 0;
  for (let i = 0; i < n; i += 1) {
    const u1 = Math.max(1e-12, rng.next());
    const u2 = rng.next();
    const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
    const p = z * sigmaP;
    samples[i] = p;
    sumP += p;
    sumP2 += p * p;
  }
  const mean = sumP / n;
  const variance = Math.max(0, sumP2 / n - mean * mean);
  const sigmaMeasured = Math.sqrt(variance);
  const range = 4 * sigmaP;
  const binWidth = (2 * range) / bins;
  const centers = new Float64Array(bins);
  const counts = new Uint32Array(bins);
  for (let i = 0; i < bins; i += 1) centers[i] = -range + (i + 0.5) * binWidth;
  for (let i = 0; i < n; i += 1) {
    const idx = Math.floor((samples[i]! + range) / binWidth);
    if (idx >= 0 && idx < bins) counts[idx] = (counts[idx] ?? 0) + 1;
  }
  return {
    counts,
    centers,
    sigmaPM: sigmaP,
    sigmaMeasuredPM: sigmaMeasured,
    binWidth,
    productJ: moments.productJ,
    analytic: moments,
  };
}

export type { gaussianPacketMoments };
