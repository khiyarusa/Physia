/** Analytic wave/interference/optics formulas shared by labs, panels and tests (SI units). */
export function waveRelation(frequencyHz: number, wavelengthM: number): number {
  return frequencyHz * wavelengthM;
}

export function doubleSlitFringeSpacing(
  wavelengthM: number,
  screenDistanceM: number,
  slitSpacingM: number,
): number {
  return (wavelengthM * screenDistanceM) / Math.max(1e-12, slitSpacingM);
}

export function singleSlitMinimaAngle(
  wavelengthM: number,
  slitWidthM: number,
  order: number,
): number | null {
  const s = (order * wavelengthM) / Math.max(1e-12, slitWidthM);
  if (Math.abs(s) > 1) return null;
  return Math.asin(s);
}

export function gratingAngle(
  wavelengthM: number,
  lineSpacingM: number,
  order: number,
): number | null {
  const s = (order * wavelengthM) / Math.max(1e-12, lineSpacingM);
  if (Math.abs(s) > 1) return null;
  return Math.asin(s);
}

export function malusIntensity(i0: number, angleRad: number): number {
  const c = Math.cos(angleRad);
  return i0 * c * c;
}

export function thinLensFormula(
  focalM: number,
  dObjectM: number,
): { dImageM: number; magnification: number } {
  const denom = dObjectM - focalM;
  if (Math.abs(denom) < 1e-12)
    return { dImageM: Number.POSITIVE_INFINITY, magnification: Number.POSITIVE_INFINITY };
  const dImageM = (dObjectM * focalM) / denom;
  return { dImageM, magnification: -dImageM / dObjectM };
}

export function lensmaker(focalM: number, n: number, r1M: number, r2M: number): number {
  return (n - 1) * (1 / r1M - 1 / r2M) - 1 / focalM;
}

export function mirrorFormula(
  focalM: number,
  dObjectM: number,
): { dImageM: number; magnification: number } {
  return thinLensFormula(focalM, dObjectM);
}

export function angularFrequency(frequencyHz: number): number {
  return 2 * Math.PI * frequencyHz;
}

export function waveNumber(wavelengthM: number): number {
  return (2 * Math.PI) / Math.max(1e-12, wavelengthM);
}

export function pathDifference(d: number, thetaRad: number): number {
  return d * Math.sin(thetaRad);
}

export function stringFrequency(
  tensionN: number,
  densityKgM: number,
  lengthM: number,
  n: number,
  ends: 'fixed-fixed' | 'fixed-free' = 'fixed-fixed',
): number {
  if (!(tensionN > 0) || !(densityKgM > 0) || !(lengthM > 0)) return 0;
  const c = Math.sqrt(tensionN / densityKgM);
  const harmonic = ends === 'fixed-free' ? (2 * n - 1) / 2 : n;
  return (harmonic * c) / (2 * lengthM);
}

export function membraneFrequency(c: number, a: number, b: number, m: number, n: number): number {
  return (c / 2) * Math.sqrt((m / a) ** 2 + (n / b) ** 2);
}

export function closedTubeLength(frequencyHz: number, speedMps: number, mode: number): number {
  const odd = 2 * mode - 1;
  return (odd * speedMps) / (4 * Math.max(1e-9, frequencyHz));
}

export function openTubeLength(frequencyHz: number, speedMps: number, mode: number): number {
  return (mode * speedMps) / (2 * Math.max(1e-9, frequencyHz));
}
