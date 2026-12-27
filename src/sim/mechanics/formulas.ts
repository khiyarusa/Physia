/**
 * Analytic mechanics formulas (deep/03 §2–§4, deep/12 validation vectors).
 * Pure functions; no solver or UI imports. Tests assert the deep/03 §15
 * regression vectors and the stage-03 §12 acceptance checks.
 */

export type Vec3 = readonly [number, number, number];

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;
const TWO_PI = Math.PI * 2;
const G_DEFAULT = 9.81;

export function degToRad(deg: number): number {
  return deg * DEG_TO_RAD;
}

export function radToDeg(rad: number): number {
  return rad * RAD_TO_DEG;
}

export interface ProjectileSolution {
  readonly rangeM: number;
  readonly apexM: number;
  readonly flightTimeS: number;
}

/** Vacuum projectile: R=v0²sin2θ/g, H=(v0 sinθ)²/(2g), T=2v0 sinθ/g. */
export function projectileAnalytic(
  v0: number,
  angleDeg: number,
  g = G_DEFAULT,
): ProjectileSolution {
  const angle = degToRad(angleDeg);
  const gAbs = Math.abs(g);
  const vx = v0 * Math.cos(angle);
  const vy = v0 * Math.sin(angle);
  if (gAbs === 0) {
    return {
      rangeM: Number.POSITIVE_INFINITY,
      apexM: Number.POSITIVE_INFINITY,
      flightTimeS: Infinity,
    };
  }
  const flightTimeS = (2 * vy) / gAbs;
  return {
    rangeM: vx * flightTimeS,
    apexM: (vy * vy) / (2 * gAbs),
    flightTimeS,
  };
}

export function freeFall(h: number, g = G_DEFAULT): { readonly t: number; readonly v: number } {
  const gAbs = Math.abs(g);
  if (gAbs === 0 || h <= 0) {
    return { t: 0, v: 0 };
  }
  return { t: Math.sqrt((2 * h) / gAbs), v: Math.sqrt(2 * gAbs * h) };
}

/** Small-angle pendulum period T=2π√(L/g). */
export function pendulumPeriod(lengthM: number, g = G_DEFAULT): number {
  return TWO_PI * Math.sqrt(Math.max(0, lengthM) / Math.abs(g));
}

/**
 * Large-amplitude correction:
 * T ≈ T0 (1 + θ0²/16 + 11θ0⁴/3072), θ0 in radians (deep/03 §4.3).
 */
export function pendulumPeriodCorrected(
  lengthM: number,
  amplitudeRad: number,
  g = G_DEFAULT,
): number {
  const t0 = pendulumPeriod(lengthM, g);
  const a2 = amplitudeRad * amplitudeRad;
  return t0 * (1 + a2 / 16 + (11 * a2 * a2) / 3072);
}

export function springPeriod(massKg: number, stiffness: number): number {
  return TWO_PI * Math.sqrt(Math.max(0, massKg) / Math.max(Number.EPSILON, stiffness));
}

export function springStaticStretch(massKg: number, stiffness: number, g = G_DEFAULT): number {
  return (massKg * Math.abs(g)) / Math.max(Number.EPSILON, stiffness);
}

export function criticalDamping(massKg: number, stiffness: number): number {
  return 2 * Math.sqrt(Math.max(0, massKg) * Math.max(0, stiffness));
}

export function dampingRatio(damping: number, massKg: number, stiffness: number): number {
  const cc = criticalDamping(massKg, stiffness);
  return cc === 0 ? 0 : damping / cc;
}

export function dampingRegime(zeta: number): 'underdamped' | 'critical' | 'overdamped' {
  if (Math.abs(zeta - 1) < 1e-6) {
    return 'critical';
  }
  return zeta < 1 ? 'underdamped' : 'overdamped';
}

export function restitutionFromBounce(h1: number, h2: number): number {
  if (h1 <= 0 || h2 < 0) {
    return 0;
  }
  return Math.sqrt(h2 / h1);
}

/** 1D collision with restitution e: §3.3. */
export function collide1D(
  m1: number,
  v1: number,
  m2: number,
  v2: number,
  e: number,
): { readonly v1: number; readonly v2: number } {
  const mTotal = m1 + m2;
  if (mTotal <= 0) {
    return { v1: 0, v2: 0 };
  }
  return {
    v1: ((m1 - e * m2) * v1 + (1 + e) * m2 * v2) / mTotal,
    v2: ((m2 - e * m1) * v2 + (1 + e) * m1 * v1) / mTotal,
  };
}

export function momentum(massKg: number, velocity: number): number {
  return massKg * velocity;
}

export function kineticEnergy(massKg: number, velocity: number): number {
  return 0.5 * massKg * velocity * velocity;
}

export function rotationalKineticEnergy(inertia: number, omega: number): number {
  return 0.5 * inertia * omega * omega;
}

export function kineticEnergyWithRotation(
  massKg: number,
  velocity: number,
  inertia: number,
  omega: number,
): number {
  return kineticEnergy(massKg, velocity) + rotationalKineticEnergy(inertia, omega);
}

export function potentialEnergy(massKg: number, heightM: number, g = G_DEFAULT): number {
  return massKg * Math.abs(g) * heightM;
}

export function inclinationSlipAngleRad(muStatic: number): number {
  return Math.atan(muStatic);
}

export function inclinationAccel(angleDeg: number, muKinetic: number, g = G_DEFAULT): number {
  const theta = degToRad(angleDeg);
  return Math.abs(g) * (Math.sin(theta) - muKinetic * Math.cos(theta));
}

export function frictionStoppingDistance(v: number, muKinetic: number, g = G_DEFAULT): number {
  const denom = 2 * muKinetic * Math.abs(g);
  return denom === 0 ? Number.POSITIVE_INFINITY : (v * v) / denom;
}

export function torque(rMeters: number, forceN: number, angleDeg = 90): number {
  return rMeters * forceN * Math.sin(degToRad(angleDeg));
}

export function seesawBalance(m1: number, d1: number, m2: number, d2: number): number {
  return m1 * d1 - m2 * d2;
}

export interface MassPoint {
  readonly mass: number;
  readonly position: Vec3;
}

export function centerOfMass(points: readonly MassPoint[]): Vec3 {
  let total = 0;
  let x = 0;
  let y = 0;
  let z = 0;
  for (const point of points) {
    const m = point.mass;
    total += m;
    x += m * point.position[0];
    y += m * point.position[1];
    z += m * point.position[2];
  }
  if (total <= 0) {
    return [0, 0, 0];
  }
  return [x / total, y / total, z / total];
}

export type RollingShape = 'solid-sphere' | 'hollow-sphere' | 'solid-cylinder' | 'hoop';

/** Rolling without slipping acceleration factor k in a = k·g·sinθ. */
export function rollingFactor(shape: RollingShape): number {
  switch (shape) {
    case 'solid-sphere':
      return 5 / 7;
    case 'hollow-sphere':
      return 3 / 5;
    case 'solid-cylinder':
      return 2 / 3;
    case 'hoop':
      return 1 / 2;
  }
}

export function rollingAccel(shape: RollingShape, angleDeg: number, g = G_DEFAULT): number {
  return rollingFactor(shape) * Math.abs(g) * Math.sin(degToRad(angleDeg));
}

export function atwoodAccel(m1: number, m2: number, g = G_DEFAULT): number {
  const total = m1 + m2;
  return total === 0 ? 0 : (Math.abs(g) * (m1 - m2)) / total;
}

export function atwoodTension(m1: number, m2: number, g = G_DEFAULT): number {
  const total = m1 + m2;
  return total === 0 ? 0 : (2 * m1 * m2 * Math.abs(g)) / total;
}

export function terminalVelocity(
  massKg: number,
  density: number,
  dragCoeff: number,
  areaM2: number,
  g = G_DEFAULT,
): number {
  const denom = density * dragCoeff * areaM2;
  return denom === 0 ? Number.POSITIVE_INFINITY : Math.sqrt((2 * massKg * Math.abs(g)) / denom);
}

export function conveyorAccel(muKinetic: number, g = G_DEFAULT): number {
  return muKinetic * Math.abs(g);
}

export function loopMinSpeed(radiusM: number, g = G_DEFAULT): number {
  return Math.sqrt(Math.abs(g) * radiusM);
}

export function centripetalAccel(v: number, radiusM: number): number {
  return radiusM === 0 ? Number.POSITIVE_INFINITY : (v * v) / radiusM;
}

export function angularMomentum(inertia: number, omega: number): number {
  return inertia * omega;
}

export function conservedAngularSpeed(
  inertiaFrom: number,
  omegaFrom: number,
  inertiaTo: number,
): number {
  return inertiaTo === 0 ? 0 : (inertiaFrom * omegaFrom) / inertiaTo;
}

export function percentError(measured: number, analytic: number): number {
  if (!Number.isFinite(measured) || !Number.isFinite(analytic)) {
    return Number.POSITIVE_INFINITY;
  }
  if (Math.abs(analytic) < 1e-12) {
    return Math.abs(measured - analytic) < 1e-12 ? 0 : Number.POSITIVE_INFINITY;
  }
  return (Math.abs(measured - analytic) / Math.abs(analytic)) * 100;
}

/** Shape inertia formulas from deep/03 §2 (about COM, principal axes). */
export const inertiaFormula = Object.freeze({
  solidSphere: (m: number, r: number): number => (2 / 5) * m * r * r,
  hollowSphere: (m: number, r: number): number => (2 / 3) * m * r * r,
  box: (m: number, a: number, b: number, c: number): Vec3 => [
    (m * (b * b + c * c)) / 12,
    (m * (a * a + c * c)) / 12,
    (m * (a * a + b * b)) / 12,
  ],
  solidCylinder: (
    m: number,
    r: number,
    h: number,
  ): { readonly axial: number; readonly transverse: number } => ({
    axial: 0.5 * m * r * r,
    transverse: (m * (3 * r * r + h * h)) / 12,
  }),
  rodCenter: (m: number, length: number): number => (m * length * length) / 12,
  rodEnd: (m: number, length: number): number => (m * length * length) / 3,
  disc: (m: number, r: number): number => 0.5 * m * r * r,
});

/** Physical (rod) pendulum pivoted at one end: T = 2π√(2L/3g). */
export function physicalRodPeriod(lengthM: number, g = G_DEFAULT): number {
  return TWO_PI * Math.sqrt((2 * Math.abs(lengthM)) / (3 * Math.abs(g)));
}

/** Underdamped oscillation period T_d = 2π/(ω₀√(1−ζ²)); 0 for critical/overdamped. */
export function dampedPeriod(massKg: number, stiffness: number, damping: number): number {
  const km = Math.abs(massKg * stiffness);
  if (!(km > 0) || !(massKg > 0)) return 0;
  const omega0 = Math.sqrt(stiffness / massKg);
  const zeta = dampingRatio(damping, massKg, stiffness);
  if (zeta >= 1) return 0;
  return TWO_PI / (omega0 * Math.sqrt(1 - zeta * zeta));
}
