import { nlerpQuat, STATE_STRIDE } from './solvers';

export interface SimTransform {
  readonly position: readonly [number, number, number];
  readonly quaternion: readonly [number, number, number, number];
}

function slerpQuat(
  ax: number,
  ay: number,
  az: number,
  aw: number,
  bx0: number,
  by0: number,
  bz0: number,
  bw0: number,
  alpha: number,
  out: [number, number, number, number],
): void {
  let bx = bx0;
  let by = by0;
  let bz = bz0;
  let bw = bw0;
  let dot = ax * bx + ay * by + az * bz + aw * bw;
  if (dot < 0) {
    bx = -bx;
    by = -by;
    bz = -bz;
    bw = -bw;
    dot = -dot;
  }
  if (dot > 0.9995) {
    const scratch = new Float64Array(7);
    scratch[3] = ax;
    scratch[4] = ay;
    scratch[5] = az;
    scratch[6] = aw;
    const other = new Float64Array(7);
    other[3] = bx;
    other[4] = by;
    other[5] = bz;
    other[6] = bw;
    const result = new Float64Array(7);
    nlerpQuat(result, 0, scratch, other, alpha);
    out[0] = result[3] ?? 0;
    out[1] = result[4] ?? 0;
    out[2] = result[5] ?? 0;
    out[3] = result[6] ?? 1;
    return;
  }
  const theta0 = Math.acos(Math.min(1, Math.max(-1, dot)));
  const theta = theta0 * alpha;
  const sinTheta = Math.sin(theta);
  const sinTheta0 = Math.sin(theta0);
  const s0 = Math.cos(theta) - (dot * sinTheta) / sinTheta0;
  const s1 = sinTheta / sinTheta0;
  out[0] = ax * s0 + bx * s1;
  out[1] = ay * s0 + by * s1;
  out[2] = az * s0 + bz * s1;
  out[3] = aw * s0 + bw * s1;
}

export function interpolatedQuaternion(
  from: readonly [number, number, number, number],
  to: readonly [number, number, number, number],
  alpha: number,
): [number, number, number, number] {
  const out: [number, number, number, number] = [0, 0, 0, 1];
  slerpQuat(from[0], from[1], from[2], from[3], to[0], to[1], to[2], to[3], alpha, out);
  return out;
}

export function interpolateTransforms(
  previous: Float64Array,
  current: Float64Array,
  alpha: number,
  entityIdsInSlotOrder: readonly string[],
  snapNextFrame = false,
): Map<string, SimTransform> {
  const clamped = snapNextFrame ? 1 : Math.min(1, Math.max(0, alpha));
  const map = new Map<string, SimTransform>();
  for (let i = 0; i < entityIdsInSlotOrder.length; i += 1) {
    const id = entityIdsInSlotOrder[i];
    if (id === undefined) {
      continue;
    }
    const base = i * STATE_STRIDE;
    const p0x = previous[base] ?? 0;
    const p0y = previous[base + 1] ?? 0;
    const p0z = previous[base + 2] ?? 0;
    const c0x = current[base] ?? 0;
    const c0y = current[base + 1] ?? 0;
    const c0z = current[base + 2] ?? 0;
    const pQuat: [number, number, number, number] = [
      previous[base + 3] ?? 0,
      previous[base + 4] ?? 0,
      previous[base + 5] ?? 0,
      previous[base + 6] ?? 1,
    ];
    const cQuat: [number, number, number, number] = [
      current[base + 3] ?? 0,
      current[base + 4] ?? 0,
      current[base + 5] ?? 0,
      current[base + 6] ?? 1,
    ];
    map.set(id, {
      position: [
        p0x + (c0x - p0x) * clamped,
        p0y + (c0y - p0y) * clamped,
        p0z + (c0z - p0z) * clamped,
      ],
      quaternion: interpolatedQuaternion(pQuat, cQuat, clamped),
    });
  }
  return map;
}
