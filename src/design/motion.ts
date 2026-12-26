import { tokens } from './tokens';

export const MOTION_TOKENS = tokens.motion;

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Reduced-motion mapping from deep/13 §19: springs become 120 ms fades,
 * dolly becomes a cut, pulses become static outlines.
 */
export function effectiveDuration(durationMs: number, reducedMotion: boolean): number {
  if (!reducedMotion) {
    return durationMs;
  }
  return Math.min(durationMs, MOTION_TOKENS.duration.micro);
}
