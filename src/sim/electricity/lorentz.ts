import { ELECTRICITY_CONFIG } from '../../config/electricity';
import type { Vec3 } from '../ir';

export interface LorentzFields {
  readonly electric: Vec3;
  readonly magnetic: Vec3;
}

export interface LorentzParticle {
  readonly chargeC: number;
  readonly massKg: number;
  position: Vec3;
  velocity: Vec3;
}

export interface LorentzStepResult {
  readonly position: Vec3;
  readonly velocity: Vec3;
  readonly substeps: number;
}

export function lorentzParams(particle: 'proton' | 'electron'): {
  readonly chargeC: number;
  readonly massKg: number;
  readonly cyclotronSign: -1 | 1;
} {
  const cfg = ELECTRICITY_CONFIG.constants;
  if (particle === 'electron') {
    return { chargeC: -cfg.e, massKg: cfg.mElectron, cyclotronSign: -1 };
  }
  return { chargeC: cfg.e, massKg: cfg.mProton, cyclotronSign: 1 };
}

export function cyclotronAngularFrequency(chargeC: number, massKg: number, bTesla: number): number {
  return (Math.abs(chargeC) * Math.abs(bTesla)) / Math.max(1e-40, massKg);
}

export function cyclotronRadius(
  chargeC: number,
  massKg: number,
  speedMps: number,
  bTesla: number,
): number {
  const omega = cyclotronAngularFrequency(chargeC, massKg, bTesla);
  if (omega <= 0) return Infinity;
  return speedMps / omega;
}

export function cyclotronPeriod(chargeC: number, massKg: number, bTesla: number): number {
  const omega = cyclotronAngularFrequency(chargeC, massKg, bTesla);
  if (omega <= 0) return Infinity;
  return (2 * Math.PI) / omega;
}

export function helixPitch(
  speedMps: number,
  angleDeg: number,
  chargeC: number,
  massKg: number,
  bTesla: number,
): number {
  const angle = (angleDeg * Math.PI) / 180;
  const vParallel = Math.abs(speedMps * Math.cos(angle));
  return vParallel * cyclotronPeriod(chargeC, massKg, bTesla);
}

export function driftVelocityEcrossB(electric: Vec3, magnetic: Vec3): Vec3 {
  const b2 = magnetic[0] ** 2 + magnetic[1] ** 2 + magnetic[2] ** 2;
  if (b2 < 1e-30) return [0, 0, 0];
  return [
    (electric[1] * magnetic[2] - electric[2] * magnetic[1]) / b2,
    (electric[2] * magnetic[0] - electric[0] * magnetic[2]) / b2,
    (electric[0] * magnetic[1] - electric[1] * magnetic[0]) / b2,
  ];
}

export function cross(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function addScaled(a: Vec3, b: Vec3, s: number): Vec3 {
  return [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
}

/** One Boris step (volume-preserving, energy-stable for pure B). */
export function borisDonor(
  particle: LorentzParticle,
  fields: LorentzFields,
  dt: number,
): LorentzStepResult {
  const q = particle.chargeC;
  const m = particle.massKg;
  const half = (q * dt) / (2 * m);
  const vMinus: Vec3 = [
    particle.velocity[0] + half * fields.electric[0],
    particle.velocity[1] + half * fields.electric[1],
    particle.velocity[2] + half * fields.electric[2],
  ];
  const t: Vec3 = [half * fields.magnetic[0], half * fields.magnetic[1], half * fields.magnetic[2]];
  const t2 = t[0] ** 2 + t[1] ** 2 + t[2] ** 2;
  const denom = 1 + t2;
  const s: Vec3 = [(2 * t[0]) / denom, (2 * t[1]) / denom, (2 * t[2]) / denom];
  const vPrime = addScaled(vMinus, cross(vMinus, t), 1);
  const vPlus = addScaled(vMinus, cross(vPrime, s), 1);
  const velocity: Vec3 = [
    vPlus[0] + half * fields.electric[0],
    vPlus[1] + half * fields.electric[1],
    vPlus[2] + half * fields.electric[2],
  ];
  const position: Vec3 = [
    particle.position[0] + velocity[0] * dt,
    particle.position[1] + velocity[1] * dt,
    particle.position[2] + velocity[2] * dt,
  ];
  return { position, velocity, substeps: 1 };
}

export function advanceLorentz(
  particle: LorentzParticle,
  fields: LorentzFields,
  dt: number,
): { readonly particle: LorentzParticle; readonly substeps: number } {
  const cfg = ELECTRICITY_CONFIG.lorentz;
  const omega = cyclotronAngularFrequency(
    particle.chargeC,
    particle.massKg,
    Math.hypot(...fields.magnetic),
  );
  const dtSub = omega > 0 ? Math.min(dt, cfg.maxCyclotronPhase / omega) : dt;
  const substeps = Math.max(1, Math.min(cfg.maxSubsteps, Math.ceil(dt / dtSub)));
  const h = dt / substeps;
  let current = particle;
  for (let i = 0; i < substeps; i += 1) {
    const next = borisDonor(current, fields, h);
    current = {
      chargeC: current.chargeC,
      massKg: current.massKg,
      position: next.position,
      velocity: next.velocity,
    };
  }
  return { particle: current, substeps };
}

export function kineticEnergyJ(particle: Pick<LorentzParticle, 'massKg' | 'velocity'>): number {
  const v2 = particle.velocity[0] ** 2 + particle.velocity[1] ** 2 + particle.velocity[2] ** 2;
  return 0.5 * particle.massKg * v2;
}

export function speedOf(velocity: Vec3): number {
  return Math.hypot(velocity[0], velocity[1], velocity[2]);
}

export function velocitySelectorFields(eMagnitude: number, bMagnitude: number): LorentzFields {
  return {
    electric: [0, eMagnitude, 0],
    magnetic: [0, 0, bMagnitude],
  };
}

export function velocitySelectorPassSpeed(eMagnitude: number, bMagnitude: number): number {
  if (Math.abs(bMagnitude) < 1e-30) return Infinity;
  return eMagnitude / bMagnitude;
}

export function magneticForce(chargeC: number, velocity: Vec3, magnetic: Vec3): Vec3 {
  const c = cross(velocity, magnetic);
  return [chargeC * c[0], chargeC * c[1], chargeC * c[2]];
}

export function hallVoltage(
  currentA: number,
  bTesla: number,
  densityPerM3: number,
  thicknessM: number,
): number {
  const q = ELECTRICITY_CONFIG.constants.e;
  const denom = densityPerM3 * q * thicknessM;
  if (Math.abs(denom) < 1e-30) return 0;
  return (currentA * bTesla) / denom;
}

export interface ParticleTrajectory {
  readonly points: readonly Vec3[];
  readonly particle: LorentzParticle;
  readonly radiusMeasuredM: number;
  readonly energyDriftRel: number;
  readonly hash: string;
  readonly substepsTotal: number;
}

export function hashParticle(particle: LorentzParticle, steps: number): string {
  const parts = [
    particle.position[0],
    particle.position[1],
    particle.position[2],
    particle.velocity[0],
    particle.velocity[1],
    particle.velocity[2],
    steps,
  ];
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (const part of parts) {
    const bits = new DataView(new ArrayBuffer(8));
    bits.setFloat64(0, part === 0 ? 0 : part, true);
    for (let i = 0; i < 8; i += 1) {
      const byte = bits.getUint8(i);
      h1 = Math.imul(h1 ^ byte, 0x01000193) >>> 0;
      h2 = Math.imul(h2 ^ byte, 0x85ebca6b) >>> 0;
    }
  }
  return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}

export function simulateLorentz(
  initial: LorentzParticle,
  fields: LorentzFields,
  dt: number,
  steps: number,
  options?: { readonly recordEvery?: number; readonly maxTrail?: number },
): ParticleTrajectory {
  let particle = initial;
  const points: Vec3[] = [initial.position];
  const every = Math.max(1, options?.recordEvery ?? 1);
  const maxTrail = options?.maxTrail ?? ELECTRICITY_CONFIG.lorentz.trailPoints;
  const e0 = kineticEnergyJ(initial);
  let substepsTotal = 0;
  let minX = initial.position[0];
  let maxX = initial.position[0];
  let minY = initial.position[1];
  let maxY = initial.position[1];
  for (let i = 1; i <= steps; i += 1) {
    const result = advanceLorentz(particle, fields, dt);
    particle = result.particle;
    substepsTotal += result.substeps;
    minX = Math.min(minX, particle.position[0]);
    maxX = Math.max(maxX, particle.position[0]);
    minY = Math.min(minY, particle.position[1]);
    maxY = Math.max(maxY, particle.position[1]);
    if (i % every === 0 || i === steps) {
      points.push(particle.position);
      if (points.length > maxTrail) points.shift();
    }
  }
  const e1 = kineticEnergyJ(particle);
  const drift = e0 > 0 ? Math.abs(e1 - e0) / e0 : 0;
  return {
    points,
    particle,
    radiusMeasuredM: Math.min(maxX - minX, maxY - minY) / 2,
    energyDriftRel: drift,
    hash: hashParticle(particle, steps),
    substepsTotal,
  };
}
