import { RENDER_CONFIG } from '../config/render';

export type Vec3 = readonly [number, number, number];
export type CameraPreset = 'iso' | 'front' | 'top';

export interface CameraState {
  readonly azimuthRad: number;
  readonly polarRad: number;
  readonly distanceM: number;
  readonly target: Vec3;
}

export interface CameraRigOptions {
  readonly reducedMotion: boolean;
  readonly fovDeg?: number;
}

interface Tween {
  readonly from: CameraState;
  readonly to: CameraState;
  readonly startMs: number;
  readonly durationMs: number;
}

const CAM = RENDER_CONFIG.camera;
const MS_PER_SECOND = RENDER_CONFIG.time.msPerSecond;
const EASE_POWER = RENDER_CONFIG.math.easePower;
const HALF_TURN_DEG = RENDER_CONFIG.math.halfTurnDeg;
const EASE_HALF = RENDER_CONFIG.math.easeHalf;
const TWO = 2;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function cloneState(state: CameraState): CameraState {
  return {
    azimuthRad: state.azimuthRad,
    polarRad: state.polarRad,
    distanceM: state.distanceM,
    target: [state.target[0], state.target[1], state.target[2]],
  };
}

export function easeInOutCubic(t: number): number {
  const x = clamp(t, 0, 1);
  return x < EASE_HALF ? (TWO * x) ** EASE_POWER / TWO : 1 - (-TWO * x + TWO) ** EASE_POWER / TWO;
}

function lerpState(from: CameraState, to: CameraState, alpha: number): CameraState {
  return {
    azimuthRad: from.azimuthRad + (to.azimuthRad - from.azimuthRad) * alpha,
    polarRad: from.polarRad + (to.polarRad - from.polarRad) * alpha,
    distanceM: from.distanceM + (to.distanceM - from.distanceM) * alpha,
    target: [
      from.target[0] + (to.target[0] - from.target[0]) * alpha,
      from.target[1] + (to.target[1] - from.target[1]) * alpha,
      from.target[2] + (to.target[2] - from.target[2]) * alpha,
    ],
  };
}

function clampState(state: CameraState): CameraState {
  return {
    azimuthRad: state.azimuthRad,
    polarRad: clamp(state.polarRad, CAM.minPolar, CAM.maxPolar),
    distanceM: clamp(state.distanceM, CAM.minDistance, CAM.maxDistance),
    target: [
      clamp(state.target[0], -CAM.targetClampM, CAM.targetClampM),
      clamp(state.target[1], -CAM.targetClampM, CAM.targetClampM),
      clamp(state.target[2], -CAM.targetClampM, CAM.targetClampM),
    ],
  };
}

/**
 * Pure orbit camera state machine: damping is frame-rate independent
 * (alpha = 1 - exp(-dt/tau)), input clamps, focus tween, presets and attract
 * auto-orbit. Renderer reads state() and writes the Three.js camera.
 */
export class CameraRig {
  private desired: CameraState;
  private current: CameraState;
  private tween: Tween | null = null;
  private reducedMotion: boolean;
  private readonly fovDeg: number;
  private idleMs = 0;
  private interacting = false;

  constructor(options: CameraRigOptions) {
    this.reducedMotion = options.reducedMotion;
    this.fovDeg = options.fovDeg ?? CAM.fovDeg;
    const initial = clampState({
      azimuthRad: CAM.default.azimuthRad,
      polarRad: CAM.default.polarRad,
      distanceM: CAM.default.distanceM,
      target: CAM.default.target,
    });
    this.desired = initial;
    this.current = cloneState(initial);
  }

  setReducedMotion(reducedMotion: boolean): void {
    this.reducedMotion = reducedMotion;
  }

  /** Teleport to a descriptor-provided starting view (clears tween and idle). */
  setView(state: CameraState): void {
    const clamped = clampState(state);
    this.tween = null;
    this.desired = clamped;
    this.current = cloneState(clamped);
    this.idleMs = 0;
  }

  markInteraction(): void {
    this.interacting = true;
    this.idleMs = 0;
    this.tween = null;
  }

  endInteraction(): void {
    this.interacting = false;
  }

  orbit(deltaAzimuthRad: number, deltaPolarRad: number): void {
    this.markInteraction();
    this.desired = clampState({
      ...this.desired,
      azimuthRad: this.desired.azimuthRad + deltaAzimuthRad,
      polarRad: this.desired.polarRad + deltaPolarRad,
    });
  }

  pan(deltaScreenX: number, deltaScreenY: number): void {
    this.markInteraction();
    const scale = CAM.panSpeed * this.desired.distanceM;
    const right = Math.cos(this.desired.azimuthRad);
    const side = Math.sin(this.desired.azimuthRad);
    const forward = Math.cos(this.desired.azimuthRad);
    const target: Vec3 = [
      this.desired.target[0] - deltaScreenX * scale * right,
      this.desired.target[1] + deltaScreenY * scale,
      this.desired.target[2] + deltaScreenX * scale * side * forward,
    ];
    this.desired = clampState({ ...this.desired, target });
  }

  zoomByWheel(notches: number): void {
    this.markInteraction();
    const factor = CAM.zoomFactor ** notches;
    this.desired = clampState({
      ...this.desired,
      distanceM: this.desired.distanceM * factor,
    });
  }

  zoomByFactor(factor: number): void {
    this.markInteraction();
    this.desired = clampState({
      ...this.desired,
      distanceM: this.desired.distanceM * factor,
    });
  }

  setPreset(preset: CameraPreset): void {
    const values = CAM.presets[preset];
    this.tween = null;
    this.desired = clampState({
      azimuthRad: values.azimuthRad,
      polarRad: values.polarRad,
      distanceM: values.distanceM,
      target: this.current.target,
    });
  }

  focusOn(target: Vec3, boundingRadiusM: number, nowMs: number): void {
    const fovRad = (this.fovDeg * Math.PI) / HALF_TURN_DEG;
    const framing = boundingRadiusM / Math.sin(fovRad / 2);
    const margin = RENDER_CONFIG.camera.focusMargin;
    const to = clampState({
      ...this.current,
      target,
      distanceM: Math.max(CAM.minDistance, framing * margin),
    });
    const durationMs = this.reducedMotion ? CAM.reducedMotionTweenMs : CAM.focusTweenMs;
    this.tween = {
      from: cloneState(this.current),
      to,
      startMs: nowMs,
      durationMs,
    };
    this.desired = to;
  }

  /** Advance interpolation and damping. `allowAttract` is false in screenshot mode. */
  advance(dtMs: number, nowMs: number, allowAttract: boolean): CameraState {
    if (dtMs <= 0 && this.tween === null && !allowAttract) {
      return this.current;
    }
    const dt = Math.max(0, Math.min(dtMs, CAM.dtClampSec * MS_PER_SECOND));
    const dtSec = dt / MS_PER_SECOND;

    if (this.tween) {
      const progress = clamp((nowMs - this.tween.startMs) / this.tween.durationMs, 0, 1);
      const eased = this.reducedMotion ? progress : easeInOutCubic(progress);
      this.current = lerpState(this.tween.from, this.tween.to, eased);
      this.desired = this.tween.to;
      if (progress >= 1) {
        this.tween = null;
      }
      return this.current;
    }

    if (allowAttract && !this.reducedMotion && !this.interacting) {
      this.idleMs += dt;
      if (this.idleMs >= CAM.attractIdleMs) {
        this.desired = clampState({
          ...this.desired,
          azimuthRad: this.desired.azimuthRad + CAM.attractOmegaRadPerSec * dtSec,
        });
      }
    } else if (!this.interacting) {
      this.idleMs = 0;
    }

    const tau = this.reducedMotion ? CAM.dampingTauMs / 2 : CAM.dampingTauMs;
    const alpha = 1 - Math.exp(-dt / tau);
    this.current = lerpState(this.current, this.desired, alpha);
    return this.current;
  }

  state(): CameraState {
    return this.current;
  }

  desiredState(): CameraState {
    return this.desired;
  }

  isInteracting(): boolean {
    return this.interacting;
  }

  isTweening(): boolean {
    return this.tween !== null;
  }

  idleTimeMs(): number {
    return this.idleMs;
  }
}
