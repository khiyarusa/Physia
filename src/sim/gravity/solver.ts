import { GRAVITY_CONFIG } from '../../config/gravity';
import { STATE_STRIDE } from '../solvers';
import {
  GravitySystem,
  type GravBodyInput,
  type GravityDiagnostics,
  type GravityOptions,
} from './core';
import type { SimCommand } from '../commands';
import type { EntityIR, SceneDocument, Vec3 } from '../ir';
import type { Solver, StepEvents } from '../solvers';
import type { PhysiaCore } from '../wasm/core';

export function gravityOptionsFromDoc(
  doc: SceneDocument,
  wasmCore?: PhysiaCore | null,
): GravityOptions {
  const env = doc.gravity;
  return {
    G: env?.G ?? GRAVITY_CONFIG.G,
    softeningM: env?.softeningM ?? GRAVITY_CONFIG.defaultSofteningM,
    method: env?.method ?? 'auto',
    theta: env?.theta ?? GRAVITY_CONFIG.thetaDefault,
    integrator: env?.integrator ?? GRAVITY_CONFIG.integratorDefault,
    collisions: env?.collisions ?? GRAVITY_CONFIG.collisions.defaultMode,
    adaptive: env?.adaptive ?? true,
    deterministic: false,
    dtSeconds: env?.dtSeconds ?? 1 / 120,
    ...(env?.uniformGravityMps2 !== undefined
      ? { uniformGravityMps2: env.uniformGravityMps2 }
      : {}),
    ...(wasmCore ? { wasmCore } : {}),
  };
}

export function gravityBodyFromEntity(entity: EntityIR): GravBodyInput {
  const fixed = entity.bodyType === 'fixed' || entity.options?.fixed === true;
  const massKg = entity.params.massKg ?? 0;
  const displayRadiusM = entity.params.displayRadiusM ?? entity.appearance.size[0] / 2;
  const physicalRadiusM = entity.params.physicalRadiusM ?? 0;
  const bodyKind =
    typeof entity.options?.bodyKind === 'string'
      ? entity.options.bodyKind
      : (entity.toolId ?? 'body');
  return {
    id: entity.id,
    massKg,
    position: [...entity.position] as Vec3,
    velocity: [...entity.velocity] as Vec3,
    displayRadiusM,
    physicalRadiusM,
    fixed,
    color: entity.appearance.color,
    trail: entity.options?.trail !== false,
    kind: bodyKind,
  };
}

export class GravitySolver implements Solver {
  readonly id = 'gravity';
  private doc: SceneDocument | null = null;
  private system: GravitySystem | null = null;
  private readonly wasmCore: PhysiaCore | null;

  constructor(wasmCore?: PhysiaCore | null) {
    this.wasmCore = wasmCore ?? null;
  }

  get solverId(): string {
    return this.system?.wasmAccelerated ? 'gravity-wasm' : 'gravity';
  }
  private sortedEntities: EntityIR[] = [];
  private previous: Float64Array = new Float64Array(0);
  private current: Float64Array = new Float64Array(0);

  init(doc: SceneDocument): void {
    this.doc = doc;
    this.sortedEntities = [...doc.entities].sort((a, b) =>
      a.id < b.id ? -1 : a.id > b.id ? 1 : 0,
    );
    const bodies = this.sortedEntities.map((entity) =>
      entity.kind === 'grav-body'
        ? gravityBodyFromEntity(entity)
        : {
            id: entity.id,
            massKg: 0,
            position: [...entity.position] as Vec3,
            velocity: [0, 0, 0] as Vec3,
            displayRadiusM: 0,
            physicalRadiusM: 0,
            fixed: true,
            color: entity.appearance.color,
            trail: false,
            kind: 'marker',
          },
    );
    this.system?.dispose();
    this.system = new GravitySystem(bodies, gravityOptionsFromDoc(doc, this.wasmCore));
    this.previous = new Float64Array(this.sortedEntities.length * STATE_STRIDE);
    this.current = new Float64Array(this.sortedEntities.length * STATE_STRIDE);
    this.writeState(this.previous);
    this.writeState(this.current);
  }

  private writeState(out: Float64Array): void {
    const sys = this.system;
    if (!sys) return;
    for (let i = 0; i < this.sortedEntities.length; i += 1) {
      const base = i * STATE_STRIDE;
      const alive = sys.alive[i] === 1;
      out[base] = sys.px[i] ?? 0;
      out[base + 1] = sys.py[i] ?? 0;
      out[base + 2] = sys.pz[i] ?? 0;
      out[base + 3] = 0;
      out[base + 4] = 0;
      out[base + 5] = 0;
      out[base + 6] = 1;
      out[base + 7] = alive ? (sys.vx[i] ?? 0) : 0;
      out[base + 8] = alive ? (sys.vy[i] ?? 0) : 0;
      out[base + 9] = alive ? (sys.vz[i] ?? 0) : 0;
      out[base + 10] = 0;
      out[base + 11] = 0;
      out[base + 12] = 0;
    }
  }

  step(dt: number, _inputs?: unknown): StepEvents {
    const sys = this.system;
    if (!sys) {
      return {
        contacts: [],
        jointBreaks: [],
        sleeps: [],
        wakes: [],
        missionSignals: {},
        nonFinite: [],
      };
    }
    this.previous.set(this.current);
    const diag = sys.step(dt);
    this.writeState(this.current);
    return {
      contacts: [],
      jointBreaks: [],
      sleeps: [],
      wakes: [],
      missionSignals: {},
      nonFinite: diag.nonFinite ? ['gravity'] : [],
    };
  }

  readState(out: Float64Array): void {
    out.set(this.current);
  }

  readPreviousState(out: Float64Array): void {
    out.set(this.previous);
  }

  stepIndexNow(): number {
    return this.system?.stepIndex ?? 0;
  }

  rngState(): number {
    return 1;
  }

  snapshot(): Uint8Array {
    return this.system?.snapshot() ?? new Uint8Array([0]);
  }

  restore(bytes: Uint8Array): void {
    if (!this.system) return;
    const savedCurrent = this.current.slice();
    const savedPrevious = this.previous.slice();
    this.system.restore(bytes);
    this.system.timeSec = this.system.stepIndex * (this.doc?.gravity?.dtSeconds ?? 1 / 120);
    this.previous.set(this.current);
    this.writeState(this.current);
    void savedCurrent;
    void savedPrevious;
  }

  hash(): string {
    return this.system?.hash() ?? '';
  }

  dispose(): void {
    this.system?.dispose();
    this.system = null;
  }

  readGravityDiagnostics(): GravityDiagnostics {
    return this.system?.diagnostics() ?? this.emptyDiagnostics();
  }

  private emptyDiagnostics(): GravityDiagnostics {
    return {
      stepIndex: 0,
      timeSec: 0,
      method: 'direct',
      n: 0,
      alive: 0,
      kineticJ: 0,
      potentialJ: 0,
      totalEnergyJ: 0,
      energyDriftFraction: 0,
      angularMomentum: [0, 0, 0],
      barycentre: [0, 0, 0],
      barycentreDriftM: 0,
      substepsLast: 1,
      accuracyLimited: false,
      mergedLast: 0,
      mergedTotal: 0,
      heatJ: 0,
      mergeEvents: [],
      bodies: [],
      nonFinite: false,
      stepMs: 0,
    };
  }

  get liveSystem(): GravitySystem | null {
    return this.system;
  }

  updateDocument(doc: SceneDocument, command?: SimCommand): void {
    if (command?.type === 'impulse' || command?.type === 'setEnvironment') return;
    this.doc = doc;
  }

  applyTransientCommand(
    command: SimCommand,
    doc: SceneDocument,
  ): { readonly ok: boolean; readonly messageKey: string | null } {
    void doc;
    if (command.type === 'impulse') {
      const sys = this.system;
      if (!sys) return { ok: false, messageKey: 'sim.error.commandFailed' };
      const index = sys.indexOf(command.entityId);
      if (index < 0) return { ok: false, messageKey: 'sim.error.missingEntity' };
      const mass = sys.mass[index] ?? 0;
      const dv: Vec3 =
        mass > 0
          ? [command.impulse[0] / mass, command.impulse[1] / mass, command.impulse[2] / mass]
          : [0, 0, 0];
      const ok = sys.applyDeltaV(index, dv);
      if (ok) this.writeState(this.current);
      return { ok, messageKey: ok ? null : 'sim.error.commandFailed' };
    }
    return { ok: true, messageKey: null };
  }

  /** Apply a direct Δv burn to a live body (Hohmann mission / sandbox logic). */
  applyBurn(entityId: string, deltaV: Vec3): boolean {
    const sys = this.system;
    if (!sys) return false;
    const index = sys.indexOf(entityId);
    if (index < 0) return false;
    const ok = sys.applyDeltaV(index, deltaV);
    if (ok) this.writeState(this.current);
    return ok;
  }
}

export { GravitySystem };
export type { GravityDiagnostics };
