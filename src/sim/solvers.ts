import { SIM_CONFIG, type IntegratorId } from '../config/sim';
import { hashState } from './hash';
import { createSimRng, type SimRng } from './rng';
import type { SimCommand } from './commands';
import type { ElectricityDiagnostics } from './electricity/solver';
import type { FluidDiagnostics } from './fluids/solver';
import type { GravityDiagnostics } from './gravity/core';
import type { EntityIR, SceneDocument } from './ir';
import type { RqDiagnostics } from './quantum/solver';
import type { ThermoDiagnostics } from './thermo/solver';
import type { WaveDiagnostics } from './waves/solver';

export const STATE_STRIDE = SIM_CONFIG.worker.stateStride;

export interface StepEvents {
  readonly contacts: readonly {
    readonly a: string;
    readonly b: string;
    readonly impulse: number;
    readonly point: readonly [number, number, number];
    readonly normal: readonly [number, number, number];
  }[];
  readonly jointBreaks: readonly { readonly constraintId: string; readonly force: number }[];
  readonly sleeps: readonly string[];
  readonly wakes: readonly string[];
  readonly missionSignals: Readonly<Record<string, number>>;
  readonly nonFinite: readonly string[];
  readonly logicPulses?: readonly string[];
  readonly notifications?: readonly { readonly type: string; readonly nodeId: string }[];
}

export const EMPTY_EVENTS: StepEvents = {
  contacts: [],
  jointBreaks: [],
  sleeps: [],
  wakes: [],
  missionSignals: {},
  nonFinite: [],
};

export interface StepInputs {
  readonly rng?: SimRng;
}

export interface Solver {
  readonly id: string;
  init(doc: SceneDocument): void;
  step(dt: number, inputs?: StepInputs): StepEvents;
  readState(out: Float64Array): void;
  readPreviousState(out: Float64Array): void;
  stepIndexNow(): number;
  rngState(): number;
  snapshot(): Uint8Array;
  restore(bytes: Uint8Array): void;
  hash(): string;
  dispose(): void;
  /** Optional incremental update after a command (default: rebuild from IR). */
  updateDocument?(doc: SceneDocument, command?: SimCommand): void;
  /** Optional transient command application (impulse/grab/frozen/explode). */
  applyTransientCommand?(
    command: SimCommand,
    doc: SceneDocument,
  ): { readonly ok: boolean; readonly messageKey: string | null };
  /** Optional mechanics diagnostics for the inspector/overlays. */
  readDiagnostics?(): MechanicsDiagnostics;
  /** Optional gravity diagnostics (energy, angular momentum, barycentre, bodies). */
  readGravityDiagnostics?(): GravityDiagnostics;
  /** Optional fluid diagnostics (particles, heightfield, reduced models). */
  readFluidDiagnostics?(): FluidDiagnostics;
  /** Optional wave/optics diagnostics. */
  readWaveDiagnostics?(): WaveDiagnostics;
  /** Optional electricity diagnostics (circuit snapshot, fields, Lorentz, machine). */
  readElectricityDiagnostics?(): ElectricityDiagnostics | null;
  /** Optional thermodynamics diagnostics (gas box, cycles, conduction, radiation, phase). */
  readThermoDiagnostics?(): ThermoDiagnostics | null;
  /** Optional relativity/quantum diagnostics. */
  readRqDiagnostics?(): RqDiagnostics | null;
  setWaveToolEnabled?(id: string, enabled: boolean): boolean;
  setFluidToolEnabled?(id: string, enabled: boolean): boolean;
  setFluidToolRate?(id: string, ratePerSec: number): boolean;
  /** Optional field-emitter/logic hooks (Rapier sandbox objects). */
  triggerEmitter?(entityId: string): boolean;
  setMotorForEntity?(entityId: string, speed: number): boolean;
  /** Optional raycast pick for pointer interaction (instanced body → entity id). */
  raycast?(
    origin: readonly [number, number, number],
    direction: readonly [number, number, number],
    maxDistance: number,
  ): {
    readonly entityId: string;
    readonly point: readonly [number, number, number];
    readonly distance: number;
  } | null;
}

export interface SolverDiagnostics {
  readonly entityId: string;
  readonly mass: number;
  readonly inertia: readonly [number, number, number];
  readonly sleeping: boolean;
  readonly ccd: boolean;
  readonly bodyType: 'dynamic' | 'kinematic' | 'fixed';
  readonly friction?: number;
  readonly restitution?: number;
  readonly density?: number;
  readonly keTrans?: number;
  readonly keRot?: number;
}

export interface MechanicsDiagnostics {
  readonly bodies: readonly SolverDiagnostics[];
  readonly ccdAutoEnabled: readonly string[];
  readonly tunnelingSuspects: readonly string[];
  readonly brokenJoints: readonly string[];
  readonly lostEnergyJ: number;
  readonly inputEnergyJ: number;
  readonly stepMsLast: number;
}

export interface IntegratorDescription {
  readonly id: IntegratorId;
  readonly order: number;
  readonly energyBehavior: string;
  readonly note: string;
}

export const INTEGRATORS: Readonly<Record<IntegratorId, IntegratorDescription>> = Object.freeze({
  'semi-implicit-euler': {
    id: 'semi-implicit-euler',
    order: 1,
    energyBehavior: 'bounded oscillation, no secular drift',
    note: 'Default spring integrator; stable when dt < 2/omega.',
  },
  rk4: {
    id: 'rk4',
    order: 4,
    energyBehavior: 'tiny local error, slight drift',
    note: 'Classic 4-stage; used for projectile with drag and optional springs.',
  },
});

export interface ProjectileFormula {
  readonly rangeM: number;
  readonly apexM: number;
  readonly flightTimeS: number;
}

export function projectileFormula(v0: number, angleRad: number, g: number): ProjectileFormula {
  const gAbs = Math.abs(g);
  const vx = v0 * Math.cos(angleRad);
  const vy = v0 * Math.sin(angleRad);
  const flightTimeS = gAbs > 0 ? (2 * vy) / gAbs : 0;
  return {
    rangeM: vx * flightTimeS,
    apexM: gAbs > 0 ? (vy * vy) / (2 * gAbs) : 0,
    flightTimeS,
  };
}

export function projectileAnalytic(
  position: readonly [number, number, number],
  velocity: readonly [number, number, number],
  gravity: readonly [number, number, number],
  time: number,
): [number, number, number] {
  return [
    position[0] + velocity[0] * time + 0.5 * gravity[0] * time * time,
    position[1] + velocity[1] * time + 0.5 * gravity[1] * time * time,
    position[2] + velocity[2] * time + 0.5 * gravity[2] * time * time,
  ];
}

export function springPeriod(mass: number, springK: number): number {
  return 2 * Math.PI * Math.sqrt(mass / springK);
}

export function springEnergy(
  x: number,
  restX: number,
  v: number,
  mass: number,
  springK: number,
): number {
  const dx = x - restX;
  return 0.5 * mass * v * v + 0.5 * springK * dx * dx;
}

interface Slot {
  readonly entity: EntityIR;
  readonly kind: 'projectile' | 'spring-mass' | 'inert';
  readonly mass: number;
  readonly dragK: number;
  readonly springK: number;
  readonly damping: number;
  readonly restX: number;
}

function clampFinite(value: number, fallback: number): number {
  return Number.isFinite(value) ? value : fallback;
}

function nlerpQuat(
  out: Float64Array,
  offset: number,
  a: Float64Array,
  b: Float64Array,
  alpha: number,
): void {
  const ax = a[offset + 3] ?? 0;
  const ay = a[offset + 4] ?? 0;
  const az = a[offset + 5] ?? 0;
  const aw = a[offset + 6] ?? 1;
  let bx = b[offset + 3] ?? 0;
  let by = b[offset + 4] ?? 0;
  let bz = b[offset + 5] ?? 0;
  let bw = b[offset + 6] ?? 1;
  const dot = ax * bx + ay * by + az * bz + aw * bw;
  if (dot < 0) {
    bx = -bx;
    by = -by;
    bz = -bz;
    bw = -bw;
  }
  const x = ax + (bx - ax) * alpha;
  const y = ay + (by - ay) * alpha;
  const z = az + (bz - az) * alpha;
  const w = aw + (bw - aw) * alpha;
  const length = Math.hypot(x, y, z, w) || 1;
  out[offset + 3] = x / length;
  out[offset + 4] = y / length;
  out[offset + 5] = z / length;
  out[offset + 6] = w / length;
}

/** Analytic fixture solver: projectile (RK4, optional quadratic drag) + spring-mass. */
export class AnalyticSolver implements Solver {
  readonly id = 'analytic';
  private doc: SceneDocument | null = null;
  private slots: Slot[] = [];
  private current = new Float64Array(0);
  private previous = new Float64Array(0);
  private stepIndex = 0;
  private rng: SimRng = createSimRng(1);
  private frozen = new Set<number>();
  private integrator: IntegratorId = SIM_CONFIG.defaults.integrator;
  private gravity: [number, number, number] = [0, -9.81, 0];

  init(doc: SceneDocument): void {
    this.doc = doc;
    this.integrator = doc.environment.integrator;
    this.gravity = [...doc.environment.gravity] as [number, number, number];
    this.rng = createSimRng(doc.environment.seed);
    const entities = [...doc.entities].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    this.slots = entities.map((entity) => {
      const kind =
        entity.kind === 'projectile' || entity.kind === 'spring-mass' ? entity.kind : 'inert';
      return {
        entity,
        kind,
        mass: clampFinite(entity.params.mass ?? 1, 1),
        dragK: Math.max(0, clampFinite(entity.params.dragK ?? 0, 0)),
        springK: Math.max(0, clampFinite(entity.params.springK ?? 10, 10)),
        damping: Math.max(0, clampFinite(entity.params.damping ?? 0, 0)),
        restX: clampFinite(entity.params.restX ?? 0, 0),
      };
    });
    this.current = new Float64Array(this.slots.length * STATE_STRIDE);
    this.previous = new Float64Array(this.current.length);
    this.stepIndex = 0;
    this.frozen.clear();
    for (let i = 0; i < this.slots.length; i += 1) {
      const entity = this.slots[i]?.entity;
      const base = i * STATE_STRIDE;
      if (!entity) {
        continue;
      }
      this.current[base] = entity.position[0];
      this.current[base + 1] = entity.position[1];
      this.current[base + 2] = entity.position[2];
      this.current[base + 3] = 0;
      this.current[base + 4] = 0;
      this.current[base + 5] = 0;
      this.current[base + 6] = 1;
      this.current[base + 7] = entity.velocity[0];
      this.current[base + 8] = entity.velocity[1];
      this.current[base + 9] = entity.velocity[2];
    }
    this.previous.set(this.current);
  }

  private stepProjectile(slot: Slot, index: number, dt: number): void {
    const base = index * STATE_STRIDE;
    const n = this.current;
    const x = n[base] ?? 0;
    const y = n[base + 1] ?? 0;
    const z = n[base + 2] ?? 0;
    const vx = n[base + 7] ?? 0;
    const vy = n[base + 8] ?? 0;
    const vz = n[base + 9] ?? 0;
    const drag = slot.mass > 0 ? slot.dragK / slot.mass : 0;
    const gx = this.gravity[0];
    const gy = this.gravity[1];
    const gz = this.gravity[2];
    const s1 = Math.hypot(vx, vy, vz);
    const a1x = gx - drag * s1 * vx;
    const a1y = gy - drag * s1 * vy;
    const a1z = gz - drag * s1 * vz;
    const half = dt * 0.5;
    const v2x = vx + a1x * half;
    const v2y = vy + a1y * half;
    const v2z = vz + a1z * half;
    const s2 = Math.hypot(v2x, v2y, v2z);
    const a2x = gx - drag * s2 * v2x;
    const a2y = gy - drag * s2 * v2y;
    const a2z = gz - drag * s2 * v2z;
    const v3x = vx + a2x * half;
    const v3y = vy + a2y * half;
    const v3z = vz + a2z * half;
    const s3 = Math.hypot(v3x, v3y, v3z);
    const a3x = gx - drag * s3 * v3x;
    const a3y = gy - drag * s3 * v3y;
    const a3z = gz - drag * s3 * v3z;
    const v4x = vx + a3x * dt;
    const v4y = vy + a3y * dt;
    const v4z = vz + a3z * dt;
    const s4 = Math.hypot(v4x, v4y, v4z);
    const a4x = gx - drag * s4 * v4x;
    const a4y = gy - drag * s4 * v4y;
    const a4z = gz - drag * s4 * v4z;
    const sixth = dt / 6;
    n[base] = x + sixth * (vx + 2 * v2x + 2 * v3x + v4x);
    n[base + 1] = y + sixth * (vy + 2 * v2y + 2 * v3y + v4y);
    n[base + 2] = z + sixth * (vz + 2 * v2z + 2 * v3z + v4z);
    n[base + 7] = vx + sixth * (a1x + 2 * a2x + 2 * a3x + a4x);
    n[base + 8] = vy + sixth * (a1y + 2 * a2y + 2 * a3y + a4y);
    n[base + 9] = vz + sixth * (a1z + 2 * a2z + 2 * a3z + a4z);
  }

  private stepSpring(slot: Slot, index: number, dt: number): void {
    const base = index * STATE_STRIDE;
    const x = this.current[base] ?? 0;
    const v = this.current[base + 7] ?? 0;
    const m = slot.mass > 0 ? slot.mass : 1;
    const accel = (px: number, pv: number) =>
      -(slot.springK / m) * (px - slot.restX) - (slot.damping / m) * pv;
    if (this.integrator === 'rk4') {
      const a1 = accel(x, v);
      const v2 = v + a1 * dt * 0.5;
      const x2 = x + v * dt * 0.5;
      const a2 = accel(x2, v2);
      const v3 = v + a2 * dt * 0.5;
      const x3 = x + v2 * dt * 0.5;
      const a3 = accel(x3, v3);
      const v4 = v + a3 * dt;
      const x4 = x + v3 * dt;
      const a4 = accel(x4, v4);
      this.current[base] = x + (dt / 6) * (v + 2 * v2 + 2 * v3 + v4);
      this.current[base + 7] = v + (dt / 6) * (a1 + 2 * a2 + 2 * a3 + a4);
    } else {
      // Semi-implicit (symplectic) Euler.
      const nextV = v + accel(x, v) * dt;
      const nextX = x + nextV * dt;
      this.current[base] = nextX;
      this.current[base + 7] = nextV;
    }
  }

  updateDocument(doc: SceneDocument): void {
    this.doc = doc;
    this.integrator = doc.environment.integrator;
    this.gravity = [...doc.environment.gravity] as [number, number, number];
    const entities = [...doc.entities].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    const sameOrder =
      entities.length === this.slots.length &&
      entities.every((entity, i) => this.slots[i]?.entity.id === entity.id);
    if (sameOrder) {
      for (let i = 0; i < this.slots.length; i += 1) {
        const slot = this.slots[i];
        const entity = entities[i];
        if (!slot || !entity) continue;
        const kind =
          entity.kind === 'projectile' || entity.kind === 'spring-mass' ? entity.kind : 'inert';
        this.slots[i] = {
          ...slot,
          entity,
          kind,
          mass: clampFinite(entity.params.mass ?? 1, 1),
          dragK: Math.max(0, clampFinite(entity.params.dragK ?? 0, 0)),
          springK: Math.max(0, clampFinite(entity.params.springK ?? 10, 10)),
          damping: Math.max(0, clampFinite(entity.params.damping ?? 0, 0)),
          restX: clampFinite(entity.params.restX ?? 0, 0),
        };
      }
      return;
    }
    const oldById = new Map<string, { slot: Slot; state: Float64Array }>();
    for (let i = 0; i < this.slots.length; i += 1) {
      const slot = this.slots[i];
      if (!slot) continue;
      oldById.set(slot.entity.id, {
        slot,
        state: this.current.slice(i * STATE_STRIDE, (i + 1) * STATE_STRIDE),
      });
    }
    const nextCurrent = new Float64Array(entities.length * STATE_STRIDE);
    this.slots = entities.map((entity, i) => {
      const kind =
        entity.kind === 'projectile' || entity.kind === 'spring-mass' ? entity.kind : 'inert';
      const slot: Slot = {
        entity,
        kind,
        mass: clampFinite(entity.params.mass ?? 1, 1),
        dragK: Math.max(0, clampFinite(entity.params.dragK ?? 0, 0)),
        springK: Math.max(0, clampFinite(entity.params.springK ?? 10, 10)),
        damping: Math.max(0, clampFinite(entity.params.damping ?? 0, 0)),
        restX: clampFinite(entity.params.restX ?? 0, 0),
      };
      const base = i * STATE_STRIDE;
      const previous = oldById.get(entity.id);
      if (previous) {
        nextCurrent.set(previous.state, base);
        return { ...previous.slot, ...slot };
      }
      nextCurrent[base] = entity.position[0];
      nextCurrent[base + 1] = entity.position[1];
      nextCurrent[base + 2] = entity.position[2];
      nextCurrent[base + 6] = 1;
      nextCurrent[base + 7] = entity.velocity[0];
      nextCurrent[base + 8] = entity.velocity[1];
      nextCurrent[base + 9] = entity.velocity[2];
      return slot;
    });
    this.current = nextCurrent;
    this.previous = nextCurrent.slice();
    this.frozen.clear();
  }

  step(dt: number): StepEvents {
    if (!this.doc || dt <= 0) {
      return EMPTY_EVENTS;
    }
    this.previous.set(this.current);
    const nonFinite: string[] = [];
    for (let i = 0; i < this.slots.length; i += 1) {
      const slot = this.slots[i];
      if (!slot || slot.kind === 'inert' || this.frozen.has(i)) {
        continue;
      }
      if (slot.kind === 'projectile') {
        this.stepProjectile(slot, i, dt);
      } else {
        this.stepSpring(slot, i, dt);
      }
      const base = i * STATE_STRIDE;
      for (let k = 0; k < STATE_STRIDE; k += 1) {
        if (!Number.isFinite(this.current[base + k] ?? 0)) {
          this.frozen.add(i);
          nonFinite.push(slot.entity.id);
          this.current[base] = slot.entity.position[0];
          this.current[base + 1] = slot.entity.position[1];
          this.current[base + 2] = slot.entity.position[2];
          this.current[base + 7] = 0;
          this.current[base + 8] = 0;
          this.current[base + 9] = 0;
          break;
        }
      }
    }
    this.stepIndex += 1;
    return nonFinite.length > 0 ? { ...EMPTY_EVENTS, nonFinite } : EMPTY_EVENTS;
  }

  readState(out: Float64Array): void {
    out.set(this.current);
  }

  readPreviousState(out: Float64Array): void {
    out.set(this.previous);
  }

  stepIndexNow(): number {
    return this.stepIndex;
  }

  rngState(): number {
    return this.rng.state();
  }

  snapshot(): Uint8Array {
    const headerBytes = 16; // stepIndex f64, rngState u32 + padding
    const buffer = new ArrayBuffer(headerBytes + this.current.byteLength);
    const view = new DataView(buffer);
    view.setFloat64(0, this.stepIndex, true);
    view.setUint32(8, this.rng.state(), true);
    new Float64Array(buffer, headerBytes).set(this.current);
    return new Uint8Array(buffer);
  }

  restore(bytes: Uint8Array): void {
    const headerBytes = 16;
    if (bytes.byteLength < headerBytes) {
      return;
    }
    const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    const view = new DataView(buffer);
    this.stepIndex = view.getFloat64(0, true);
    this.rng.setState(view.getUint32(8, true));
    const saved = new Float64Array(buffer, headerBytes);
    if (saved.length === this.current.length) {
      this.previous.set(saved);
      this.current.set(saved);
    }
  }

  hash(): string {
    return hashState(this.current, this.stepIndex);
  }

  dispose(): void {
    this.doc = null;
    this.slots = [];
    this.current = new Float64Array(0);
    this.previous = new Float64Array(0);
  }
}

export { nlerpQuat };
