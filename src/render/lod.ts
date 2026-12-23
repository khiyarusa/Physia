import { RENDER_CONFIG } from '../config/render';

const HALF_TURN_DEG = RENDER_CONFIG.math.halfTurnDeg;

export type LodLevel = 0 | 1 | 2;

/** Projected screen-space radius in pixels (deep/01 §8, stage 01 §8). */
export function projectedRadiusPx(
  worldRadius: number,
  viewportHeightPx: number,
  distanceM: number,
  fovDeg: number,
): number {
  const fovRad = (fovDeg * Math.PI) / HALF_TURN_DEG;
  const denom = 2 * Math.max(distanceM, RENDER_CONFIG.camera.near) * Math.tan(fovRad / 2);
  return (worldRadius * Math.max(viewportHeightPx, 1)) / denom;
}

/**
 * Pick LOD 0/1/2 by projected size with a 15% hysteresis band so bodies near a
 * boundary do not pop back and forth.
 */
export function chooseLod(projectedPx: number, previous: LodLevel | null): LodLevel {
  const { fullPx, midPx, hysteresis } = RENDER_CONFIG.lod;
  if (previous === 0) {
    return projectedPx < fullPx * (1 - hysteresis)
      ? projectedPx < midPx * (1 - hysteresis)
        ? 2
        : 1
      : 0;
  }
  if (previous === 2) {
    if (projectedPx > fullPx * (1 + hysteresis)) {
      return 0;
    }
    return projectedPx > midPx * (1 + hysteresis) ? 1 : 2;
  }
  if (previous === 1) {
    if (projectedPx > fullPx * (1 + hysteresis)) {
      return 0;
    }
    return projectedPx < midPx * (1 - hysteresis) ? 2 : 1;
  }
  if (projectedPx > fullPx) {
    return 0;
  }
  return projectedPx > midPx ? 1 : 2;
}

/** Distance at which a radius hits a pixel threshold, useful for framing tests. */
export function distanceForProjectedPx(
  worldRadius: number,
  targetPx: number,
  viewportHeightPx: number,
  fovDeg: number,
): number {
  const fovRad = (fovDeg * Math.PI) / HALF_TURN_DEG;
  return (worldRadius * viewportHeightPx) / (2 * targetPx * Math.tan(fovRad / 2));
}
