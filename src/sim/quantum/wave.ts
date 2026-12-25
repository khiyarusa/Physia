import { RQ_CONFIG } from '../../config/relativity-quantum';
import type { SimRng } from '../rng';

const { c, h, hbar, e, mElectron, a0, rydbergEv } = RQ_CONFIG.constants;

export function electronWavelengthM(energyEv: number): number {
  const eJ = Math.max(1e-12, energyEv) * e;
  return h / Math.sqrt(2 * mElectron * eJ);
}
export function doubleSlitFringeSpacingM(lambdaM: number, dM: number, Lm: number): number {
  return (lambdaM * Lm) / Math.max(1e-12, dM);
}
export function sinc(x: number): number {
  if (Math.abs(x) < 1e-9) return 1;
  return Math.sin(x) / x;
}
export function doubleSlitIntensity(
  yM: number,
  lambdaM: number,
  dM: number,
  Lm: number,
  slitWidthM = 0,
  visibility = 1,
): number {
  const theta = Math.atan2(yM, Math.max(1e-9, Lm));
  const phase = (Math.PI * dM * Math.sin(theta)) / Math.max(1e-15, lambdaM);
  const fringe = 1 + visibility * Math.cos(2 * phase);
  const env =
    slitWidthM > 0
      ? sinc((Math.PI * slitWidthM * Math.sin(theta)) / Math.max(1e-15, lambdaM)) ** 2
      : 1;
  return 0.5 * fringe * env;
}
export function whichPathIntensity(
  yM: number,
  lambdaM: number,
  dM: number,
  Lm: number,
  slitWidthM: number,
): number {
  void dM;
  const theta = Math.atan2(yM, Math.max(1e-9, Lm));
  return Math.abs(sinc((Math.PI * slitWidthM * Math.sin(theta)) / Math.max(1e-15, lambdaM))) ** 2;
}
export function partialVisibility(whichPathInfo: number): number {
  const D = Math.max(0, Math.min(1, whichPathInfo));
  return Math.sqrt(Math.max(0, 1 - D * D));
}
export function buildSlitCdf(
  lambdaM: number,
  dM: number,
  Lm: number,
  yMaxM: number,
  bins: number,
  slitWidthM: number,
  visibility: number,
): { readonly ys: Float64Array; readonly cdf: Float64Array; readonly norm: number } {
  const ys = new Float64Array(bins + 1);
  const cdf = new Float64Array(bins + 1);
  let total = 0;
  for (let i = 0; i <= bins; i += 1) {
    const y = -yMaxM + (2 * yMaxM * i) / bins;
    ys[i] = y;
    if (i > 0) {
      const yPrev = ys[i - 1]!;
      const mid = (y + yPrev) / 2;
      const val =
        visibility >= 0.999
          ? doubleSlitIntensity(mid, lambdaM, dM, Lm, slitWidthM, 1)
          : slitWidthM > 0 && visibility <= 0.001
            ? whichPathIntensity(mid, lambdaM, dM, Lm, slitWidthM)
            : doubleSlitIntensity(mid, lambdaM, dM, Lm, slitWidthM, visibility);
      total += val * Math.abs(y - yPrev);
    }
    cdf[i] = total;
  }
  for (let i = 0; i <= bins; i += 1) cdf[i] = cdf[i]! / Math.max(1e-30, total);
  return { ys, cdf, norm: total };
}
export function sampleSlitHit(cdf: Float64Array, ys: Float64Array, rng: SimRng): number {
  const u = rng.next();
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
export function boxEnergyEv(n: number, lengthM: number, massKg = mElectron): number {
  const nn = Math.max(1, Math.round(n));
  return (nn * nn * h * h) / (8 * massKg * lengthM * lengthM) / e;
}
export function boxPsi(n: number, xM: number, lengthM: number): number {
  return Math.sqrt(2 / lengthM) * Math.sin((Math.max(1, Math.round(n)) * Math.PI * xM) / lengthM);
}
export function boxDensity(n: number, xM: number, lengthM: number): number {
  return boxPsi(n, xM, lengthM) ** 2;
}
export function boxNodes(n: number, lengthM: number): number[] {
  const out: number[] = [];
  for (let k = 1; k < n; k += 1) out.push((k * lengthM) / n);
  return out;
}
export function boxSuperpositionPeriodSec(
  n1: number,
  n2: number,
  lengthM: number,
  massKg = mElectron,
): number {
  const e1 = boxEnergyEv(n1, lengthM, massKg) * e;
  const e2 = boxEnergyEv(n2, lengthM, massKg) * e;
  return h / Math.abs(e2 - e1);
}
export function boxSuperpositionDensity(xM: number, lengthM: number, phase: number): number {
  const p1 = boxPsi(1, xM, lengthM);
  const p2 = boxPsi(2, xM, lengthM);
  const psi = (p1 + p2 * Math.cos(phase)) / Math.SQRT2;
  return psi * psi;
}
export function tunnelingKappaPerM(
  barrierEv: number,
  energyEv: number,
  massKg = mElectron,
): number {
  const diff = Math.max(0, (barrierEv - energyEv) * e);
  return Math.sqrt(2 * massKg * diff) / hbar;
}
export function tunnelingApprox(
  barrierEv: number,
  energyEv: number,
  widthM: number,
  massKg = mElectron,
): number {
  if (energyEv >= barrierEv) return 1;
  return Math.exp(-2 * tunnelingKappaPerM(barrierEv, energyEv, massKg) * widthM);
}
export function tunnelingExact(
  barrierEv: number,
  energyEv: number,
  widthM: number,
  massKg = mElectron,
): number {
  if (energyEv <= 0) return 0;
  if (energyEv >= barrierEv) return 1;
  const kappa = tunnelingKappaPerM(barrierEv, energyEv, massKg);
  const k = Math.sqrt(2 * massKg * energyEv * e) / hbar;
  const sinh = Math.sinh(kappa * widthM);
  const denom = 1 + (barrierEv * barrierEv * sinh * sinh) / (4 * energyEv * (barrierEv - energyEv));
  return 1 / denom + 0 * k;
}
export function hydrogenEnergyEv(n: number): number {
  return -rydbergEv / (Math.max(1, n) * n);
}
export function balmerWavelengthNm(nUpper: number, nLower = 2): number {
  const e1 = hydrogenEnergyEv(nLower);
  const e2 = hydrogenEnergyEv(nUpper);
  const dE = Math.abs(e2 - e1) * e;
  return ((h * c) / dE) * 1e9;
}
export function photonEnergyEv(wavelengthNm: number): number {
  return (h * c) / (wavelengthNm * 1e-9) / e;
}
export function maxPhotoelectronEv(workFunctionEv: number, wavelengthNm: number): number {
  return photonEnergyEv(wavelengthNm) - workFunctionEv;
}
export function stoppingPotentialV(workFunctionEv: number, wavelengthNm: number): number {
  return Math.max(0, maxPhotoelectronEv(workFunctionEv, wavelengthNm));
}
export function thresholdWavelengthNm(workFunctionEv: number): number {
  return ((h * c) / (workFunctionEv * e)) * 1e9;
}
export function radialWavefunction(n: number, l: number, rM: number): number {
  const rho = Math.max(0, rM) / a0;
  const nn = Math.round(n);
  const ll = Math.round(l);
  if (nn === 1 && ll === 0) return 2 * Math.exp(-rho);
  if (nn === 2 && ll === 0) return (1 / (2 * Math.SQRT2)) * (2 - rho) * Math.exp(-rho / 2);
  if (nn === 2 && ll === 1) return (1 / (2 * Math.sqrt(6))) * rho * Math.exp(-rho / 2);
  if (nn === 3 && ll === 0)
    return (2 / (81 * Math.sqrt(3))) * (27 - 18 * rho + 2 * rho * rho) * Math.exp(-rho / 3);
  if (nn === 3 && ll === 1) return (4 / (81 * Math.sqrt(6))) * rho * (6 - rho) * Math.exp(-rho / 3);
  if (nn === 3 && ll === 2) return (4 / (81 * Math.sqrt(30))) * rho * rho * Math.exp(-rho / 3);
  return 0;
}
export function angularWavefunction(l: number, m: number, theta: number, phi: number): number {
  const ll = Math.round(l);
  const mm = Math.round(m);
  if (ll === 0) return Math.sqrt(1 / (4 * Math.PI));
  if (ll === 1 && mm === 0) return Math.sqrt(3 / (4 * Math.PI)) * Math.cos(theta);
  if (ll === 1 && mm === 1) return -Math.sqrt(3 / (8 * Math.PI)) * Math.sin(theta) * Math.cos(phi);
  if (ll === 1 && mm === -1) return Math.sqrt(3 / (8 * Math.PI)) * Math.sin(theta) * Math.sin(phi);
  if (ll === 2 && mm === 0) return Math.sqrt(5 / (16 * Math.PI)) * (3 * Math.cos(theta) ** 2 - 1);
  if (ll === 2 && mm === 1)
    return -Math.sqrt(15 / (8 * Math.PI)) * Math.sin(theta) * Math.cos(theta) * Math.cos(phi);
  if (ll === 2 && mm === -1)
    return Math.sqrt(15 / (8 * Math.PI)) * Math.sin(theta) * Math.cos(theta) * Math.sin(phi);
  if (ll === 2 && mm === 2)
    return Math.sqrt(15 / (32 * Math.PI)) * Math.sin(theta) ** 2 * Math.cos(2 * phi);
  if (ll === 2 && mm === -2)
    return Math.sqrt(15 / (32 * Math.PI)) * Math.sin(theta) ** 2 * Math.sin(2 * phi);
  return 0;
}
export function hydrogenDensity(
  n: number,
  l: number,
  m: number,
  rM: number,
  theta: number,
  phi: number,
): number {
  const R = radialWavefunction(n, l, rM);
  const Y = angularWavefunction(l, m, theta, phi);
  return R * R * Y * Y;
}
export function radialProbability(n: number, l: number, rM: number): number {
  const R = radialWavefunction(n, l, rM);
  return rM * rM * R * R;
}
export function gaussianPacketMoments(sigmaXM: number): {
  readonly deltaXM: number;
  readonly deltaPM: number;
  readonly productJ: number;
  readonly minProductJ: number;
  readonly aboveMinimum: boolean;
} {
  const sx = Math.max(1e-15, sigmaXM);
  const dx = sx;
  const dp = hbar / (2 * sx);
  const productJ = dx * dp;
  return {
    deltaXM: dx,
    deltaPM: dp,
    productJ,
    minProductJ: hbar / 2,
    aboveMinimum: productJ >= (hbar / 2) * (1 - 1e-12),
  };
}
export function orbitalSampleRadiusMaxA0(n: number, l: number): number {
  void l;
  return (2.5 * n * n + 6) * 1.2;
}
export function radialCdf99(n: number, l: number): number {
  const max = orbitalSampleRadiusMaxA0(n, l);
  const steps = 600;
  let total = 0;
  const vals: number[] = [];
  for (let i = 0; i <= steps; i += 1) {
    const r = (max * i) / steps;
    const p = radialProbability(n, l, r * a0) * (max / steps);
    vals.push(p);
    total += p;
  }
  let acc = 0;
  for (let i = 0; i <= steps; i += 1) {
    acc += vals[i]!;
    if (acc >= 0.999 * total) return (max * i) / steps;
  }
  return max;
}
