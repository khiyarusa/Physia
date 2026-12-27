import { GRAVITY_CONFIG } from '../../config/gravity';
import type { Vec3 } from '../ir';

export interface KeplerElements {
  readonly a: number;
  readonly e: number;
  readonly period: number | null;
  readonly periapsis: number | null;
  readonly apoapsis: number | null;
  readonly inclination: number;
  readonly specificEnergy: number;
  readonly specificAngularMomentum: number;
  readonly bound: boolean;
  readonly escaping: boolean;
}

export interface OrbitState {
  readonly position: Vec3;
  readonly velocity: Vec3;
}

const G: number = GRAVITY_CONFIG.G;

export function circularSpeed(mu: number, r: number): number {
  return r > 0 && mu > 0 ? Math.sqrt(mu / r) : 0;
}

export function escapeSpeed(mu: number, r: number): number {
  return r > 0 && mu > 0 ? Math.sqrt((2 * mu) / r) : 0;
}

export function keplerPeriod(mu: number, a: number): number {
  return a > 0 && mu > 0 ? 2 * Math.PI * Math.sqrt((a * a * a) / mu) : 0;
}

export function keplerThirdLaw(a: number, mu: number): number {
  return (4 * Math.PI * Math.PI * a * a * a) / mu;
}

export function visViva(mu: number, r: number, a: number): number {
  if (mu <= 0 || r <= 0 || a <= 0) return 0;
  return Math.sqrt(Math.max(0, mu * (2 / r - 1 / a)));
}

export function specificEnergy(mu: number, r: number, v: number): number {
  if (r <= 0) return 0;
  return 0.5 * v * v - mu / r;
}

export function orbitalElements(state: OrbitState, mu: number): KeplerElements {
  const r: Vec3 = [...state.position];
  const v: Vec3 = [...state.velocity];
  const rMag = Math.hypot(r[0], r[1], r[2]);
  const v2 = v[0] * v[0] + v[1] * v[1] + v[2] * v[2];
  const h: Vec3 = [r[1] * v[2] - r[2] * v[1], r[2] * v[0] - r[0] * v[2], r[0] * v[1] - r[1] * v[0]];
  const hMag = Math.hypot(h[0], h[1], h[2]);
  const energy = rMag > 0 ? 0.5 * v2 - mu / rMag : 0;
  if (!(rMag > 0) || !(mu > 0)) {
    return {
      a: 0,
      e: 0,
      period: null,
      periapsis: null,
      apoapsis: null,
      inclination: 0,
      specificEnergy: energy,
      specificAngularMomentum: hMag,
      bound: false,
      escaping: false,
    };
  }
  const rHat: Vec3 = [r[0] / rMag, r[1] / rMag, r[2] / rMag];
  const vxh: Vec3 = [
    v[1] * h[2] - v[2] * h[1],
    v[2] * h[0] - v[0] * h[2],
    v[0] * h[1] - v[1] * h[0],
  ];
  const eVec: Vec3 = [vxh[0] / mu - rHat[0], vxh[1] / mu - rHat[1], vxh[2] / mu - rHat[2]];
  const e = Math.hypot(eVec[0], eVec[1], eVec[2]);
  const denom = 2 / rMag - v2 / mu;
  const a = Math.abs(denom) > 1e-15 ? 1 / denom : Number.POSITIVE_INFINITY;
  const bound = energy < -1e-12 * Math.max(1e-30, Math.abs(mu / rMag));
  const period = bound && a > 0 ? keplerPeriod(mu, a) : null;
  const periapsis = e < 1 && a > 0 ? a * (1 - e) : e >= 1 && a !== 0 ? Math.abs(a) * (e - 1) : null;
  const apoapsis = bound && a > 0 ? a * (1 + e) : null;
  const inclination = hMag > 1e-15 ? Math.acos(Math.min(1, Math.max(-1, h[2] / hMag))) : 0;
  return {
    a: Number.isFinite(a) ? a : 0,
    e,
    period,
    periapsis,
    apoapsis,
    inclination,
    specificEnergy: energy,
    specificAngularMomentum: hMag,
    bound,
    escaping: !bound && energy > 0,
  };
}

export function barycentre(
  bodies: readonly { readonly massKg: number; readonly position: Vec3; readonly fixed?: boolean }[],
): { readonly position: Vec3; readonly mass: number } {
  let m = 0;
  const p: Vec3 = [0, 0, 0];
  for (const body of bodies) {
    if (body.fixed) continue;
    m += body.massKg;
    p[0] += body.position[0] * body.massKg;
    p[1] += body.position[1] * body.massKg;
    p[2] += body.position[2] * body.massKg;
  }
  if (m <= 0) return { position: [0, 0, 0], mass: 0 };
  return { position: [p[0] / m, p[1] / m, p[2] / m], mass: m };
}

export function hohmannTransfer(
  mu: number,
  r1: number,
  r2: number,
): {
  readonly dv1: number;
  readonly dv2: number;
  readonly totalDv: number;
  readonly transferTimeSec: number;
  readonly aTransfer: number;
} {
  const a = (r1 + r2) / 2;
  const v1 = Math.sqrt(mu / r1);
  const v2 = Math.sqrt(mu / r2);
  const dv1 = v1 * (Math.sqrt((2 * r2) / (r1 + r2)) - 1);
  const dv2 = v2 * (1 - Math.sqrt((2 * r1) / (r1 + r2)));
  const transferTimeSec = Math.PI * Math.sqrt((a * a * a) / mu);
  return { dv1, dv2, totalDv: dv1 + dv2, transferTimeSec, aTransfer: a };
}

export function geostationaryRadius(mu: number, periodSec: number): number {
  return Math.cbrt(mu * (periodSec / (2 * Math.PI)) ** 2);
}

export function tidalAcceleration(massKg: number, radiusM: number, distanceM: number): number {
  if (distanceM <= 0) return 0;
  return (2 * G * massKg * radiusM) / (distanceM * distanceM * distanceM);
}

export function rocheLimit(
  primaryRadiusM: number,
  primaryDensity: number,
  satelliteDensity: number,
  fluid: boolean,
): number {
  if (!(primaryRadiusM > 0) || !(primaryDensity > 0) || !(satelliteDensity > 0)) return 0;
  const coeff = fluid ? 2.44 : 1.26;
  return coeff * primaryRadiusM * Math.cbrt(primaryDensity / satelliteDensity);
}

export function hillRadius(a: number, moonMass: number, primaryMass: number): number {
  if (!(a > 0) || !(primaryMass > 0) || !(moonMass > 0)) return 0;
  return a * Math.cbrt(moonMass / (3 * primaryMass));
}

/** Collinear Lagrange points from mass ratio q = m2/(m1+m2); bracket-safe Newton/bisection. */
export function lagrangePoints(
  m1: number,
  m2: number,
  separation: number,
): {
  readonly L1: Vec3;
  readonly L2: Vec3;
  readonly L3: Vec3;
  readonly L4: Vec3;
  readonly L5: Vec3;
  readonly stable: boolean;
} {
  return lagrangeRelative(m1, m2, separation);
}

/** Lagrange points in primary-centred (primary at origin, secondary at +separation) coordinates. */
export function lagrangeRelative(
  m1: number,
  m2: number,
  separation: number,
): {
  readonly L1: Vec3;
  readonly L2: Vec3;
  readonly L3: Vec3;
  readonly L4: Vec3;
  readonly L5: Vec3;
  readonly stable: boolean;
} {
  const total = m1 + m2;
  const q = m2 / total;
  // Solve in normalized units where separation=1, barycentre at q from primary.
  const fn = (x: number): number => {
    const r1 = Math.abs(x + q);
    const r2 = Math.abs(x - (1 - q));
    const s1 = x > -q ? 1 : -1;
    const s2 = x > 1 - q ? 1 : -1;
    return x - (1 - q) * (s1 / Math.max(r1, 1e-12) ** 2) - q * (s2 / Math.max(r2, 1e-12) ** 2);
  };
  const solve = (lo: number, hi: number): number => {
    let a = lo;
    let b = hi;
    let fa = fn(a);
    for (let i = 0; i < 120; i += 1) {
      const mid = (a + b) / 2;
      const fm = fn(mid);
      if (!Number.isFinite(fm)) break;
      if (Math.abs(fm) < 1e-13 || b - a < 1e-13) return mid;
      if (Math.sign(fm) === Math.sign(fa)) {
        a = mid;
        fa = fm;
      } else {
        b = mid;
      }
    }
    return (a + b) / 2;
  };
  const x1 = solve(-q + 1e-7, 1 - q - 1e-7) + q;
  const x2 = solve(1 - q + 1e-7, 2.5) + q;
  const x3 = solve(-2.5, -q - 1e-7) + q;
  return {
    L1: [x1 * separation, 0, 0],
    L2: [x2 * separation, 0, 0],
    L3: [x3 * separation, 0, 0],
    L4: [0.5 * separation, (Math.sqrt(3) / 2) * separation, 0],
    L5: [0.5 * separation, (-Math.sqrt(3) / 2) * separation, 0],
    stable: q < 0.0385,
  };
}

/** Kepler equation M = E - e sin E annotation solver (Newton with bisection guard). */
export function solveKeplerEquation(meanAnomaly: number, e: number): number {
  const M = ((meanAnomaly % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
  const eClamped = Math.min(0.999999, Math.max(0, e));
  let E = M + eClamped * Math.sin(M);
  for (let i = 0; i < 60; i += 1) {
    const f = E - eClamped * Math.sin(E) - M;
    const fp = 1 - eClamped * Math.cos(E);
    const next = E - f / (fp || 1);
    if (Math.abs(next - E) < 1e-13) return next;
    E = next;
  }
  return E;
}

export function orbitalPeriodFromSemiMajor(mu: number, a: number): number {
  return keplerPeriod(mu, a);
}

export function surfaceGravity(massKg: number, radiusM: number): number {
  return radiusM > 0 ? (G * massKg) / (radiusM * radiusM) : 0;
}

export function rk4ReferenceStep(
  r: Vec3,
  v: Vec3,
  mu: number,
  dt: number,
): { readonly r: Vec3; readonly v: Vec3 } {
  const acc = (p: Vec3): Vec3 => {
    const d = Math.hypot(p[0], p[1], p[2]);
    const k = d > 1e-12 ? -mu / (d * d * d) : 0;
    return [k * p[0], k * p[1], k * p[2]];
  };
  const k1r = v;
  const k1v = acc(r);
  const r2: Vec3 = [r[0] + (dt / 2) * k1r[0], r[1] + (dt / 2) * k1r[1], r[2] + (dt / 2) * k1r[2]];
  const v2: Vec3 = [v[0] + (dt / 2) * k1v[0], v[1] + (dt / 2) * k1v[1], v[2] + (dt / 2) * k1v[2]];
  const k2r = v2;
  const k2v = acc(r2);
  const r3: Vec3 = [r[0] + (dt / 2) * k2r[0], r[1] + (dt / 2) * k2r[1], r[2] + (dt / 2) * k2r[2]];
  const v3: Vec3 = [v[0] + (dt / 2) * k2v[0], v[1] + (dt / 2) * k2v[1], v[2] + (dt / 2) * k2v[2]];
  const k3r = v3;
  const k3v = acc(r3);
  const r4: Vec3 = [r[0] + dt * k3r[0], r[1] + dt * k3r[1], r[2] + dt * k3r[2]];
  const v4: Vec3 = [v[0] + dt * k3v[0], v[1] + dt * k3v[1], v[2] + dt * k3v[2]];
  const k4r = v4;
  const k4v = acc(r4);
  return {
    r: [
      r[0] + (dt / 6) * (k1r[0] + 2 * k2r[0] + 2 * k3r[0] + k4r[0]),
      r[1] + (dt / 6) * (k1r[1] + 2 * k2r[1] + 2 * k3r[1] + k4r[1]),
      r[2] + (dt / 6) * (k1r[2] + 2 * k2r[2] + 2 * k3r[2] + k4r[2]),
    ],
    v: [
      v[0] + (dt / 6) * (k1v[0] + 2 * k2v[0] + 2 * k3v[0] + k4v[0]),
      v[1] + (dt / 6) * (k1v[1] + 2 * k2v[1] + 2 * k3v[1] + k4v[1]),
      v[2] + (dt / 6) * (k1v[2] + 2 * k2v[2] + 2 * k3v[2] + k4v[2]),
    ],
  };
}

/** Fraction of a small disk of radius r covered by a large disk of radius R at centre distance d. */
export function diskOverlapFraction(
  radiusBig: number,
  radiusSmall: number,
  distance: number,
): number {
  const R = radiusBig;
  const r = radiusSmall;
  if (!(R > 0) || !(r > 0)) return 0;
  if (!(distance > 0)) return R >= r ? 1 : (R * R) / (r * r);
  if (distance >= R + r) return 0;
  if (distance <= Math.abs(R - r)) {
    return R >= r ? 1 : (R * R) / (r * r);
  }
  const d = distance;
  const a1 = Math.acos(Math.max(-1, Math.min(1, (d * d + r * r - R * R) / (2 * d * r))));
  const a2 = Math.acos(Math.max(-1, Math.min(1, (d * d + R * R - r * r) / (2 * d * R))));
  const k = Math.max(0, (-d + r + R) * (d + r - R) * (d - r + R) * (d + r + R));
  const area = r * r * a1 + R * R * a2 - 0.5 * Math.sqrt(k);
  return Math.max(0, Math.min(1, area / (Math.PI * r * r)));
}

export interface TransitFluxResult {
  readonly flux: number;
  readonly separation: number;
  readonly inFront: boolean;
  readonly overlapFraction: number;
}

/** Uniform-disk transit flux for observer along +z; planet in front when planet.z > star.z. */
export function transitFluxAt(
  planet: Vec3,
  star: Vec3,
  starRadiusM: number,
  planetRadiusM: number,
): TransitFluxResult {
  const dx = planet[0] - star[0];
  const dy = planet[1] - star[1];
  const separation = Math.hypot(dx, dy);
  const inFront = planet[2] > star[2];
  if (!inFront || !(starRadiusM > 0) || !(planetRadiusM > 0)) {
    return { flux: 1, separation, inFront, overlapFraction: 0 };
  }
  const overlapFraction = diskOverlapFraction(starRadiusM, planetRadiusM, separation);
  const depth = (planetRadiusM / starRadiusM) ** 2;
  const flux = Math.max(0, 1 - depth * overlapFraction);
  return { flux, separation, inFront, overlapFraction };
}

export interface TransitCurveSample {
  readonly phase: number;
  readonly timeSec: number;
  readonly flux: number;
  readonly separation: number;
  readonly inFront: boolean;
}

/** Analytic uniform-disk light curve for a circular orbit inclined about the x-axis. */
export function transitCurve(options: {
  readonly mu: number;
  readonly orbitRadiusM: number;
  readonly starRadiusM: number;
  readonly planetRadiusM: number;
  readonly inclinationDeg: number;
  readonly samples: number;
}): TransitCurveSample[] {
  const { mu, orbitRadiusM, starRadiusM, planetRadiusM } = options;
  if (!(mu > 0) || !(orbitRadiusM > 0) || !(starRadiusM > 0) || !(planetRadiusM > 0)) {
    return [];
  }
  const samples = Math.max(8, Math.floor(options.samples));
  const inc = (options.inclinationDeg * Math.PI) / 180;
  const period = keplerPeriod(mu, orbitRadiusM);
  const cosInc = Math.cos(inc);
  const sinInc = Math.sin(inc);
  const out: TransitCurveSample[] = [];
  for (let i = 0; i < samples; i += 1) {
    const phase = (i / samples) * Math.PI * 2;
    const pos: Vec3 = [
      orbitRadiusM * Math.cos(phase),
      orbitRadiusM * Math.sin(phase) * cosInc,
      orbitRadiusM * Math.sin(phase) * sinInc,
    ];
    const r = transitFluxAt(pos, [0, 0, 0], starRadiusM, planetRadiusM);
    out.push({
      phase,
      timeSec: (phase / (Math.PI * 2)) * period,
      flux: r.flux,
      separation: r.separation,
      inFront: r.inFront,
    });
  }
  return out;
}
