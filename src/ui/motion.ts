import { useEffect, useRef, useState } from 'react';
import { UI_CONFIG, type UiSpringPreset } from '../config/ui';

export interface SpringConfig {
  readonly stiffness: number;
  readonly damping: number;
  readonly mass: number;
}

export interface SpringState {
  readonly position: number;
  readonly velocity: number;
}

export function springConfig(preset: UiSpringPreset | SpringConfig): SpringConfig {
  if (typeof preset === 'string') {
    return UI_CONFIG.springs[preset];
  }
  return preset;
}

/**
 * Semi-implicit Euler spring step with substeps on long frames. Deterministic,
 * pure, velocity preserved on target reversal (middle target passed per step).
 */
export function stepSpring(
  state: SpringState,
  target: number,
  config: SpringConfig,
  dtMs: number,
): SpringState {
  if (!(dtMs > 0) || !Number.isFinite(dtMs)) return state;
  const targetSec = dtMs / 1000;
  const maxSub = UI_CONFIG.motion.maxSubstepMs / 1000;
  const substeps = Math.max(1, Math.ceil(targetSec / maxSub));
  const h = targetSec / substeps;
  let x = state.position;
  let v = state.velocity;
  const k = config.stiffness;
  const c = config.damping;
  const m = Math.max(0.0001, config.mass);
  for (let i = 0; i < substeps; i += 1) {
    const a = (-k * (x - target) - c * v) / m;
    v += a * h;
    x += v * h;
  }
  return { position: x, velocity: v };
}

export function springSettled(state: SpringState, target: number): boolean {
  return (
    Math.abs(state.position - target) < UI_CONFIG.motion.settleEpsilon &&
    Math.abs(state.velocity) < UI_CONFIG.motion.settleVelocityEpsilon
  );
}

/** Approximate settle time in ms for a spring preset (used by tests/evidence). */
export function simulateSpringSettleMs(config: SpringConfig, target = 1): number {
  let state: SpringState = { position: 0, velocity: 0 };
  let t = 0;
  const step = 1000 / 60;
  for (let i = 0; i < 600; i += 1) {
    state = stepSpring(state, target, config, step);
    t += step;
    if (springSettled(state, target)) return Math.round(t);
  }
  return Math.round(t);
}

/** React hook animating a scalar with the spring integrator; interruptible on target change. */
export function useSpring(
  target: number,
  options: {
    readonly preset?: UiSpringPreset;
    readonly reducedMotion?: boolean;
    readonly immediate?: boolean;
  } = {},
): number {
  const config = springConfig(options.preset ?? 'gentle');
  const reduced = options.reducedMotion === true || options.immediate === true;
  const [value, setValue] = useState(target);
  const stateRef = useRef<SpringState>({ position: target, velocity: 0 });
  const rafRef = useRef<number | null>(null);
  const lastRef = useRef<number | null>(null);

  useEffect(() => {
    if (reduced) {
      stateRef.current = { position: target, velocity: 0 };
      setValue(target);
      return;
    }
    let cancelled = false;
    lastRef.current = null;
    const loop = (now: number) => {
      if (cancelled) return;
      const last = lastRef.current ?? now;
      const dt = Math.min(64, Math.max(0, now - last));
      lastRef.current = now;
      const next = stepSpring(stateRef.current, target, config, dt);
      stateRef.current = next;
      setValue(next.position);
      if (!springSettled(next, target)) {
        rafRef.current = requestAnimationFrame(loop);
      } else {
        rafRef.current = null;
        setValue(target);
      }
    };
    if (typeof requestAnimationFrame === 'function') {
      rafRef.current = requestAnimationFrame(loop);
    } else {
      stateRef.current = { position: target, velocity: 0 };
      setValue(target);
    }
    return () => {
      cancelled = true;
      if (rafRef.current !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [target, config, reduced]);

  return reduced ? target : value;
}
