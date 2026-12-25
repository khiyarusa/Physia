import { ELECTRICITY_CONFIG } from '../../config/electricity';
import type { FieldSourceIR, Vec3, Vec4 } from '../ir';

export const COULOMB_K = ELECTRICITY_CONFIG.constants.k;
export const EPSILON0 = ELECTRICITY_CONFIG.constants.epsilon0;
export const MU0 = ELECTRICITY_CONFIG.constants.mu0;

export interface FieldSample {
  readonly ex: number;
  readonly ey: number;
  readonly ez: number;
  readonly bx: number;
  readonly by: number;
  readonly bz: number;
  readonly potentialV: number;
  readonly capped: boolean;
}

function quatRotate(q: Vec4, v: Vec3): Vec3 {
  const [qx, qy, qz, qw] = q;
  const x = v[0];
  const y = v[1];
  const z = v[2];
  // v' = q * v * q^-1
  const ix = qw * x + qy * z - qz * y;
  const iy = qw * y + qz * x - qx * z;
  const iz = qw * z + qx * y - qy * x;
  const iw = -qx * x - qy * y - qz * z;
  return [
    ix * qw + iw * -qx + iy * -qz - iz * -qy,
    iy * qw + iw * -qy + iz * -qx - ix * -qz,
    iz * qw + iw * -qz + ix * -qy - iy * -qx,
  ];
}

function quatAxis(q: Vec4): Vec3 {
  return quatRotate(q, [1, 0, 0]);
}

function addSample(a: FieldSample, b: FieldSample): FieldSample {
  return {
    ex: a.ex + b.ex,
    ey: a.ey + b.ey,
    ez: a.ez + b.ez,
    bx: a.bx + b.bx,
    by: a.by + b.by,
    bz: a.bz + b.bz,
    potentialV: a.potentialV + b.potentialV,
    capped: a.capped || b.capped,
  };
}

const ZERO: FieldSample = {
  ex: 0,
  ey: 0,
  ez: 0,
  bx: 0,
  by: 0,
  bz: 0,
  potentialV: 0,
  capped: false,
};

export function pointChargeField(
  q: number,
  source: Vec3,
  x: number,
  y: number,
  z: number,
  softeningRadius = ELECTRICITY_CONFIG.fields.softeningRadiusM,
): FieldSample {
  let dx = x - source[0];
  let dy = y - source[1];
  let dz = z - source[2];
  let r = Math.hypot(dx, dy, dz);
  let capped = false;
  if (r < softeningRadius) {
    capped = true;
    if (r < 1e-12) {
      dx = softeningRadius;
      dy = 0;
      dz = 0;
      r = softeningRadius;
    } else {
      const s = softeningRadius / r;
      dx *= s;
      dy *= s;
      dz *= s;
      r = softeningRadius;
    }
  }
  const r2 = r * r;
  const r3 = r2 * r;
  const kq = COULOMB_K * q;
  return {
    ex: (kq * dx) / r3,
    ey: (kq * dy) / r3,
    ez: (kq * dz) / r3,
    bx: 0,
    by: 0,
    bz: 0,
    potentialV: kq / r,
    capped,
  };
}

export function dipoleField(
  q: number,
  center: Vec3,
  separationM: number,
  axis: Vec3,
  x: number,
  y: number,
  z: number,
): FieldSample {
  const half = separationM / 2;
  const a: Vec3 = [
    center[0] + axis[0] * half,
    center[1] + axis[1] * half,
    center[2] + axis[2] * half,
  ];
  const b: Vec3 = [
    center[0] - axis[0] * half,
    center[1] - axis[1] * half,
    center[2] - axis[2] * half,
  ];
  return addSample(pointChargeField(q, a, x, y, z), pointChargeField(-q, b, x, y, z));
}

export function platesField(
  params: Record<string, number>,
  center: Vec3,
  axis: Vec3,
  x: number,
  y: number,
  z: number,
): FieldSample {
  const cfg = ELECTRICITY_CONFIG.fields;
  const voltage = params.voltageV ?? cfg.defaultPlateVoltageV;
  const gap = Math.max(1e-5, params.gapM ?? cfg.defaultPlateGapM);
  const height = params.plateHeightM ?? cfg.defaultPlateHeightM;
  const eInside = voltage / gap;
  // work along the axis: local coordinate u along axis, v perpendicular in-plane
  const dx = x - center[0];
  const dy = y - center[1];
  const dz = z - center[2];
  const u = dx * axis[0] + dy * axis[1] + dz * axis[2];
  const perpX = dx - u * axis[0];
  const perpY = dy - u * axis[1];
  const perp = Math.hypot(perpX, perpY);
  const halfGap = gap / 2;
  const halfHeight = (height || cfg.defaultPlateHeightM * 4) / 2;
  let eMag: number;
  let vLocal: number;
  let capped = false;
  if (Math.abs(u) <= halfGap) {
    eMag = eInside;
    vLocal = (u / halfGap) * (voltage / 2);
  } else {
    // Documented fringe falloff outside the plate footprint (approximate).
    const over = Math.abs(u) - halfGap;
    const edgeFalloff = 1 / (1 + (over / gap) * (over / gap) * 4);
    const latFalloff = 1 / (1 + (perp / Math.max(gap * 4, height)) ** 2);
    eMag = eInside * edgeFalloff * latFalloff;
    vLocal = Math.sign(u) * (voltage / 2) * edgeFalloff * latFalloff;
    capped = true;
  }
  if (perp > halfHeight * 1.2) {
    // Outside the finite plate height; soften further.
    const lat = (halfHeight * 1.2) / Math.max(perp, halfHeight * 1.2);
    eMag *= lat * lat;
    vLocal *= lat;
    capped = true;
  }
  // E points from + plate to - plate; our local axis points from - to + so E = -axis
  return {
    ex: -eMag * axis[0],
    ey: -eMag * axis[1],
    ez: -eMag * axis[2],
    bx: 0,
    by: 0,
    bz: 0,
    potentialV: vLocal,
    capped,
  };
}

export function barMagnetField(
  momentAm2: number,
  center: Vec3,
  axis: Vec3,
  x: number,
  y: number,
  z: number,
  softeningRadius = ELECTRICITY_CONFIG.fields.softeningRadiusM,
): FieldSample {
  let dx = x - center[0];
  let dy = y - center[1];
  let dz = z - center[2];
  let r = Math.hypot(dx, dy, dz);
  let capped = false;
  if (r < softeningRadius) {
    capped = true;
    if (r < 1e-12) {
      dx = softeningRadius;
      dy = 0;
      dz = 0;
      r = softeningRadius;
    } else {
      const s = softeningRadius / r;
      dx *= s;
      dy *= s;
      dz *= s;
      r = softeningRadius;
    }
  }
  const rhat: Vec3 = [dx / r, dy / r, dz / r];
  const m: Vec3 = [axis[0] * momentAm2, axis[1] * momentAm2, axis[2] * momentAm2];
  const mDotR = m[0] * rhat[0] + m[1] * rhat[1] + m[2] * rhat[2];
  const pref = MU0 / (4 * Math.PI * r * r * r);
  return {
    ex: 0,
    ey: 0,
    ez: 0,
    bx: pref * (3 * rhat[0] * mDotR - m[0]),
    by: pref * (3 * rhat[1] * mDotR - m[1]),
    bz: pref * (3 * rhat[2] * mDotR - m[2]),
    potentialV: 0,
    capped,
  };
}

export function solenoidField(
  params: Record<string, number>,
  center: Vec3,
  axis: Vec3,
  x: number,
  y: number,
  z: number,
): FieldSample {
  const turnsPerM = params.turnsPerM ?? ELECTRICITY_CONFIG.fields.defaultSolenoidTurnsPerM;
  const current = params.currentA ?? ELECTRICITY_CONFIG.fields.defaultSolenoidCurrentA;
  const length = params.lengthM ?? ELECTRICITY_CONFIG.fields.defaultSolenoidLengthM;
  const radius = params.radiusM ?? ELECTRICITY_CONFIG.fields.defaultSolenoidRadiusM;
  const bInside = MU0 * turnsPerM * current;
  const dx = x - center[0];
  const dy = y - center[1];
  const dz = z - center[2];
  const u = dx * axis[0] + dy * axis[1] + dz * axis[2];
  const perpX = dx - u * axis[0];
  const perpY = dy - u * axis[1];
  const perpZ = dz - u * axis[2];
  const rPerp = Math.hypot(perpX, perpY, perpZ);
  let bMag: number;
  const capped = false;
  if (Math.abs(u) <= length / 2 && rPerp <= radius) {
    bMag = bInside;
  } else {
    // Documented dipole-falloff blend off-axis / outside ends (approximate).
    const moment = turnsPerM * current * Math.PI * radius * radius * length;
    const r = Math.max(ELECTRICITY_CONFIG.fields.softeningRadiusM, Math.hypot(u, rPerp, 0));
    const rhat: Vec3 = [u / r, rPerp / r, 0];
    const rx = axis[0] * rhat[0] + axis[1] * rhat[1] + axis[2] * rhat[2];
    const pref = MU0 / (4 * Math.PI * r * r * r);
    const bx = pref * (3 * rhat[0] * moment * rx - axis[0] * moment);
    const by = pref * (3 * rhat[1] * moment * rx - axis[1] * moment);
    const bz = pref * (3 * rhat[2] * moment * rx - axis[2] * moment);
    return { ex: 0, ey: 0, ez: 0, bx, by, bz, potentialV: 0, capped: true };
  }
  return {
    ex: 0,
    ey: 0,
    ez: 0,
    bx: axis[0] * bMag,
    by: axis[1] * bMag,
    bz: axis[2] * bMag,
    potentialV: 0,
    capped,
  };
}

export function wireCurrentField(
  currentA: number,
  source: Vec3,
  x: number,
  y: number,
  z: number,
): FieldSample {
  const dx = x - source[0];
  const dy = y - source[1];
  const r = Math.max(1e-5, Math.hypot(dx, dy, z - source[2] || 1e-9));
  const r2 = r * r;
  const mag = (MU0 * currentA) / (2 * Math.PI * r2);
  // Wire along +z; B = mu0 I /(2 pi r) * (-dy/r, dx/r, 0)
  return {
    ex: 0,
    ey: 0,
    ez: 0,
    bx: -dy * mag,
    by: dx * mag,
    bz: 0,
    potentialV: 0,
    capped: r <= ELECTRICITY_CONFIG.fields.softeningRadiusM,
  };
}

export function fieldSampleAt(
  sources: readonly FieldSourceIR[],
  x: number,
  y: number,
  z = 0,
): FieldSample {
  let acc = ZERO;
  for (const source of sources) {
    let part: FieldSample;
    const axis = quatAxis(source.orientation);
    switch (source.kind) {
      case 'pointCharge':
        part = pointChargeField(
          source.params.q ?? ELECTRICITY_CONFIG.fields.defaultChargeC,
          source.position,
          x,
          y,
          z,
        );
        break;
      case 'dipole':
        part = dipoleField(
          source.params.q ?? ELECTRICITY_CONFIG.fields.defaultChargeC,
          source.position,
          source.params.separationM ?? ELECTRICITY_CONFIG.fields.defaultPairSeparationM,
          axis,
          x,
          y,
          z,
        );
        break;
      case 'plates':
        part = platesField(source.params, source.position, axis, x, y, z);
        break;
      case 'barMagnet':
        part = barMagnetField(
          source.params.momentAm2 ?? ELECTRICITY_CONFIG.fields.defaultMagnetMomentAm2,
          source.position,
          axis,
          x,
          y,
          z,
        );
        break;
      case 'solenoid':
        part = solenoidField(source.params, source.position, axis, x, y, z);
        break;
      case 'wireCurrent':
        part = wireCurrentField(
          source.params.currentA ?? ELECTRICITY_CONFIG.fields.defaultWireCurrentA,
          source.position,
          x,
          y,
          z,
        );
        break;
      default:
        part = ZERO;
    }
    acc = addSample(acc, part);
  }
  return acc;
}

export function coulombForce(q1: number, q2: number, rMeters: number): number {
  return (COULOMB_K * q1 * q2) / (rMeters * rMeters);
}

export function plateCapacitance(areaM2: number, gapM: number, dielectric = 1): number {
  return (dielectric * EPSILON0 * areaM2) / gapM;
}

export interface FieldLine {
  readonly points: readonly Vec3[];
  readonly sourceId: string;
  readonly seed: Vec3;
  readonly terminated: 'negative' | 'out-of-bounds' | 'max-steps' | 'stalled';
  readonly steps: number;
  readonly minMagnitude: number;
  readonly maxMagnitude: number;
}

export function traceFieldLine(
  sources: readonly FieldSourceIR[],
  seed: Vec3,
  direction: 1 | -1,
  options?: {
    readonly stepM?: number;
    readonly maxSteps?: number;
    readonly domainHalfM?: number;
  },
): FieldLine {
  const cfg = ELECTRICITY_CONFIG.fields;
  const stepBase = options?.stepM ?? cfg.lineStepM;
  const maxSteps = options?.maxSteps ?? cfg.lineMaxSteps;
  const half = options?.domainHalfM ?? cfg.lineDomainHalfM;
  const points: Vec3[] = [];
  const negatives = sources.flatMap((s) => {
    if (s.kind === 'pointCharge') {
      const q = s.params.q ?? cfg.defaultChargeC;
      return q < 0 ? [{ id: s.id, q, at: s.position }] : [];
    }
    if (s.kind === 'dipole') {
      const q = s.params.q ?? cfg.defaultChargeC;
      const axis = quatAxis(s.orientation);
      const sep = s.params.separationM ?? cfg.defaultPairSeparationM;
      const halfSep = sep / 2;
      return [
        {
          id: s.id,
          q: -q,
          at: [
            s.position[0] - axis[0] * halfSep,
            s.position[1] - axis[1] * halfSep,
            s.position[2] - axis[2] * halfSep,
          ] as Vec3,
        },
      ];
    }
    return [];
  });
  let x = seed[0];
  let y = seed[1];
  let z = seed[2];
  let terminated: FieldLine['terminated'] = 'max-steps';
  let steps = 0;
  let minMagnitude = Infinity;
  let maxMagnitude = 0;
  points.push([x, y, z]);
  for (let i = 0; i < maxSteps; i += 1) {
    const s = fieldSampleAt(sources, x, y, z);
    const mag = Math.hypot(s.ex, s.ey, s.ez);
    if (!Number.isFinite(mag)) break;
    if (mag > 0) {
      minMagnitude = Math.min(minMagnitude, mag);
      maxMagnitude = Math.max(maxMagnitude, mag);
    }
    const step = Math.max(cfg.lineMinStepM, Math.min(cfg.lineMaxStepM, stepBase));
    const h = step * direction;
    // RK4 on normalized field
    const k1 = fieldSampleAt(sources, x, y, z);
    const n1 = normalizeE(k1);
    const k2 = fieldSampleAt(
      sources,
      x + 0.5 * h * n1[0],
      y + 0.5 * h * n1[1],
      z + 0.5 * h * n1[2],
    );
    const n2 = normalizeE(k2);
    const k3 = fieldSampleAt(
      sources,
      x + 0.5 * h * n2[0],
      y + 0.5 * h * n2[1],
      z + 0.5 * h * n2[2],
    );
    const n3 = normalizeE(k3);
    const k4 = fieldSampleAt(sources, x + h * n3[0], y + h * n3[1], z + h * n3[2]);
    const n4 = normalizeE(k4);
    x += (h / 6) * (n1[0] + 2 * n2[0] + 2 * n3[0] + n4[0]);
    y += (h / 6) * (n1[1] + 2 * n2[1] + 2 * n3[1] + n4[1]);
    z += (h / 6) * (n1[2] + 2 * n2[2] + 2 * n3[2] + n4[2]);
    steps = i + 1;
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
      terminated = 'stalled';
      break;
    }
    points.push([x, y, z]);
    if (i > 8 && i % 2 === 0) {
      const last = points[points.length - 2]!;
      if (Math.hypot(x - last[0], y - last[1], z - last[2]) < cfg.lineMinStepM * 0.25) {
        terminated = 'stalled';
        break;
      }
    }
    let hitNegative = false;
    for (const n of negatives) {
      if (Math.hypot(x - n.at[0], y - n.at[1], z - n.at[2]) < cfg.lineMinRadius) {
        hitNegative = true;
        break;
      }
    }
    if (hitNegative) {
      terminated = 'negative';
      break;
    }
    if (Math.abs(x) > half || Math.abs(y) > half || Math.abs(z) > half) {
      terminated = 'out-of-bounds';
      break;
    }
  }
  return {
    points,
    sourceId: 'seed',
    seed,
    terminated,
    steps,
    minMagnitude: Number.isFinite(minMagnitude) ? minMagnitude : 0,
    maxMagnitude,
  };
}

function normalizeE(sample: FieldSample): Vec3 {
  const mag = Math.hypot(sample.ex, sample.ey, sample.ez);
  if (!Number.isFinite(mag) || mag < 1e-30) return [0, 0, 0];
  return [sample.ex / mag, sample.ey / mag, sample.ez / mag];
}

export function seedFieldLines(
  sources: readonly FieldSourceIR[],
  maxTotal: number,
): {
  readonly starts: {
    readonly point: Vec3;
    readonly direction: 1 | -1;
    readonly sourceId: string;
  }[];
} {
  const cfg = ELECTRICITY_CONFIG.fields;
  const starts: { point: Vec3; direction: 1 | -1; sourceId: string }[] = [];
  const charges: { id: string; q: number; at: Vec3 }[] = [];
  for (const source of sources) {
    if (source.kind === 'pointCharge') {
      charges.push({
        id: source.id,
        q: source.params.q ?? cfg.defaultChargeC,
        at: source.position,
      });
    } else if (source.kind === 'dipole') {
      const q = source.params.q ?? cfg.defaultChargeC;
      const axis = quatAxis(source.orientation);
      const sep = source.params.separationM ?? cfg.defaultPairSeparationM;
      charges.push({
        id: `${source.id}+`,
        q,
        at: [
          source.position[0] + axis[0] * (sep / 2),
          source.position[1] + axis[1] * (sep / 2),
          source.position[2] + axis[2] * (sep / 2),
        ],
      });
      charges.push({
        id: `${source.id}-`,
        q: -q,
        at: [
          source.position[0] - axis[0] * (sep / 2),
          source.position[1] - axis[1] * (sep / 2),
          source.position[2] - axis[2] * (sep / 2),
        ],
      });
    }
  }
  const positive = charges.filter((c) => c.q > 0);
  const negative = charges.filter((c) => c.q < 0);
  const seedCharge = (c: { id: string; q: number; at: Vec3 }, direction: 1 | -1, share: number) => {
    const count = Math.min(
      cfg.maxLinesPerCharge,
      Math.max(4, Math.round((Math.abs(c.q) / 1e-6) * cfg.linesPerMicroCoulomb * share)),
    );
    const radius = Math.max(cfg.softeningRadiusM * 1.5, 0.012);
    for (let i = 0; i < count; i += 1) {
      const angle = (i / count) * Math.PI * 2;
      starts.push({
        point: [c.at[0] + Math.cos(angle) * radius, c.at[1] + Math.sin(angle) * radius, 0],
        direction,
        sourceId: c.id,
      });
    }
  };
  const totalWeight = charges.reduce((sum, c) => sum + Math.abs(c.q), 0) || 1;
  let budget = maxTotal;
  for (const c of positive) {
    const share = Math.min(1, (Math.abs(c.q) / totalWeight) * 1.4);
    const before = starts.length;
    seedCharge(c, 1, share);
    const added = starts.length - before;
    if (added > budget) {
      starts.length = before + Math.max(0, budget);
      budget = 0;
      break;
    }
    budget -= added;
  }
  if (budget > 0 && negative.length > 0) {
    // Draw a few lines backwards from negative charges to show entry.
    const c = negative[0]!;
    const count = Math.min(budget, Math.min(cfg.maxLinesPerCharge, 24));
    const radius = Math.max(cfg.softeningRadiusM * 1.5, 0.012);
    for (let i = 0; i < count; i += 1) {
      const angle = (i / count) * Math.PI * 2;
      starts.push({
        point: [c.at[0] + Math.cos(angle) * radius, c.at[1] + Math.sin(angle) * radius, 0],
        direction: -1,
        sourceId: c.id,
      });
    }
  }
  return { starts };
}

export interface ContourSegment {
  readonly level: number;
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
}

export function equipotentialContours(
  sources: readonly FieldSourceIR[],
  halfExtentM: number,
  gridSize: number,
  levels?: readonly number[],
): {
  readonly values: Float64Array;
  readonly segments: readonly ContourSegment[];
  readonly gridSize: number;
} {
  const n = Math.max(8, Math.min(200, Math.round(gridSize)));
  const values = new Float64Array(n * n);
  const dx = (halfExtentM * 2) / (n - 1);
  for (let j = 0; j < n; j += 1) {
    for (let i = 0; i < n; i += 1) {
      const x = -halfExtentM + i * dx;
      const y = -halfExtentM + j * dx;
      values[j * n + i] = fieldSampleAt(sources, x, y, 0).potentialV;
    }
  }
  const segments: ContourSegment[] = [];
  const computedLevels = levels ?? contourLevels(values);
  for (const level of computedLevels) {
    for (let j = 0; j < n - 1; j += 1) {
      for (let i = 0; i < n - 1; i += 1) {
        const x0 = -halfExtentM + i * dx;
        const y0 = -halfExtentM + j * dx;
        const v00 = values[j * n + i]!;
        const v10 = values[j * n + i + 1]!;
        const v01 = values[(j + 1) * n + i]!;
        const v11 = values[(j + 1) * n + i + 1]!;
        const pts: { x: number; y: number }[] = [];
        const interp = (va: number, vb: number): number => {
          const denom = vb - va;
          return Math.abs(denom) < 1e-30 ? 0.5 : (level - va) / denom;
        };
        if ((v00 - level) * (v10 - level) < 0) {
          const t = interp(v00, v10);
          pts.push({ x: x0 + t * dx, y: y0 });
        }
        if ((v10 - level) * (v11 - level) < 0) {
          const t = interp(v10, v11);
          pts.push({ x: x0 + dx, y: y0 + t * dx });
        }
        if ((v11 - level) * (v01 - level) < 0) {
          const t = interp(v11, v01);
          pts.push({ x: x0 + (1 - t) * dx, y: y0 + dx });
        }
        if ((v01 - level) * (v00 - level) < 0) {
          const t = interp(v01, v00);
          pts.push({ x: x0, y: y0 + (1 - t) * dx });
        }
        if (pts.length >= 2) {
          segments.push({
            level,
            x1: pts[0]!.x,
            y1: pts[0]!.y,
            x2: pts[1]!.x,
            y2: pts[1]!.y,
          });
        }
      }
    }
  }
  return { values, segments, gridSize: n };
}

export function contourLevels(values: Float64Array): readonly number[] {
  const count = values.length;
  if (count === 0) return [];
  const finite: number[] = [];
  for (let i = 0; i < count; i += 1) {
    const v = values[i]!;
    if (Number.isFinite(v)) finite.push(v);
  }
  if (finite.length === 0) return [];
  finite.sort((a, b) => a - b);
  const lo = finite[Math.floor(finite.length * 0.03)] ?? 0;
  const hi = finite[Math.floor(finite.length * 0.97)] ?? 0;
  if (hi === lo) return [lo];
  const levels: number[] = [];
  const nLevels = ELECTRICITY_CONFIG.fields.equipotentialLevels;
  for (let i = 1; i < nLevels; i += 1) {
    levels.push(lo + ((hi - lo) * i) / nLevels);
  }
  return levels;
}
