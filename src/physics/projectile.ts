/**
 * Ideal projectile motion without drag (docs/deep/12 §3).
 * Scalar textbook form for level ground; SI units internally.
 * V01/V02 validation vectors in tests/unit/validation run against this module.
 */
export interface ProjectileInput {
  readonly v0: number;
  readonly angleRad: number;
  readonly g: number;
}

export interface ProjectileSummary {
  readonly rangeM: number;
  readonly apexM: number;
  readonly flightTimeS: number;
}

export function projectileSummary({ v0, angleRad, g }: ProjectileInput): ProjectileSummary {
  if (!Number.isFinite(v0) || !Number.isFinite(angleRad) || !Number.isFinite(g)) {
    throw new RangeError('Projectile inputs must be finite numbers.');
  }
  if (g <= 0) {
    throw new RangeError('Gravity must be greater than zero.');
  }
  if (v0 < 0) {
    throw new RangeError('Initial speed cannot be negative.');
  }
  const vx = v0 * Math.cos(angleRad);
  const vy = v0 * Math.sin(angleRad);
  const flightTimeS = vy > 0 ? (2 * vy) / g : 0;
  const rangeM = vx * flightTimeS;
  const apexM = vy > 0 ? (vy * vy) / (2 * g) : 0;
  return { rangeM, apexM, flightTimeS };
}
