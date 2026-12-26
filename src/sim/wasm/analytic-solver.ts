import { SIM_CONFIG, type IntegratorId } from '../../config/sim';
import { EMPTY_EVENTS, STATE_STRIDE, type Solver, type StepEvents } from '../solvers';
import type { SceneDocument } from '../ir';
import type { PhysiaCore } from './core';

interface WasmSlot {
  readonly kind: 0 | 1 | 2;
  readonly mass: number;
  readonly dragK: number;
  readonly springK: number;
  readonly damping: number;
  readonly restX: number;
}

function clampFinite(value: number, fallback: number): number {
  return Number.isFinite(value) ? value : fallback;
}

function slotFor(entity: SceneDocument['entities'][number]): WasmSlot {
  const params = entity.params;
  const kind = entity.kind === 'projectile' ? 1 : entity.kind === 'spring-mass' ? 2 : 0;
  return {
    kind,
    mass: clampFinite(params.mass ?? 1, 1),
    dragK: Math.max(0, clampFinite(params.dragK ?? 0, 0)),
    springK: Math.max(0, clampFinite(params.springK ?? 10, 10)),
    damping: Math.max(0, clampFinite(params.damping ?? 0, 0)),
    restX: clampFinite(params.restX ?? 0, 0),
  };
}

function sortEntities(doc: SceneDocument): SceneDocument['entities'] {
  return [...doc.entities].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/**
 * WASM-backed analytic solver implementing the same `Solver` contract and
 * snapshot/hash formats as the v1 TypeScript `AnalyticSolver`. Falls back to
 * the TS core when the wasm module is unavailable (handled by callers).
 */
export class WasmAnalyticSolver implements Solver {
  readonly id = 'analytic-wasm';
  private readonly core: PhysiaCore;
  private handle: number;
  private doc: SceneDocument | null = null;
  private entityIds: string[] = [];
  private stateCount = 0;
  private statePtr = 0;
  private stateBytes = 0;
  private snapshotPtr = 0;
  private snapshotCap = 0;
  private gravity: [number, number, number] = [0, -9.81, 0];
  private integrator: IntegratorId = SIM_CONFIG.defaults.integrator;

  constructor(core: PhysiaCore) {
    this.core = core;
    this.handle = core.analyticNew();
  }

  private buildBuffers(doc: SceneDocument, entities: SceneDocument['entities']) {
    const n = entities.length;
    const kinds = new Uint8Array(n);
    const params = new Float64Array(n * 5);
    const positions = new Float64Array(n * 3);
    const velocities = new Float64Array(n * 3);
    const slots: WasmSlot[] = [];
    for (let i = 0; i < n; i += 1) {
      const entity = entities[i];
      if (!entity) {
        continue;
      }
      const slot = slotFor(entity);
      slots.push(slot);
      kinds[i] = slot.kind;
      params.set([slot.mass, slot.dragK, slot.springK, slot.damping, slot.restX], i * 5);
      positions.set(entity.position, i * 3);
      velocities.set(entity.velocity, i * 3);
    }
    this.entityIds = entities.map((entity) => entity.id);
    this.gravity = [
      doc.environment.gravity[0],
      doc.environment.gravity[1],
      doc.environment.gravity[2],
    ];
    this.integrator = doc.environment.integrator;
    return { kinds, params, positions, velocities };
  }

  private ensureStateBuffer(): void {
    const bytes = this.stateCount * STATE_STRIDE * 8;
    if (bytes !== this.stateBytes) {
      if (this.statePtr) {
        this.core.free(this.statePtr, this.stateBytes);
      }
      this.statePtr = bytes > 0 ? this.core.alloc(bytes) : 0;
      this.stateBytes = bytes;
    }
  }

  init(doc: SceneDocument): void {
    this.doc = doc;
    const entities = sortEntities(doc);
    const { kinds, params, positions, velocities } = this.buildBuffers(doc, entities);
    this.stateCount = entities.length;
    this.ensureStateBuffer();
    this.core.analyticInit(
      this.handle,
      kinds,
      params,
      positions,
      velocities,
      this.gravity,
      this.integrator === 'rk4',
      doc.environment.seed,
    );
  }

  updateDocument(doc: SceneDocument): void {
    this.doc = doc;
    const entities = sortEntities(doc);
    const sameOrder =
      entities.length === this.entityIds.length &&
      entities.every((entity, i) => this.entityIds[i] === entity.id);
    if (sameOrder) {
      const { kinds, params } = this.buildBuffers(doc, entities);
      this.gravity = [
        doc.environment.gravity[0],
        doc.environment.gravity[1],
        doc.environment.gravity[2],
      ];
      this.integrator = doc.environment.integrator;
      this.core.analyticSetParams(
        this.handle,
        kinds,
        params,
        this.gravity,
        this.integrator === 'rk4',
      );
      return;
    }
    const oldById = new Map<string, Float64Array>();
    if (this.stateCount > 0 && this.statePtr) {
      this.core.analyticReadStateRaw(this.handle, this.statePtr);
      const current = this.core.f64View(this.statePtr, this.stateCount * STATE_STRIDE);
      for (let i = 0; i < this.entityIds.length; i += 1) {
        const id = this.entityIds[i];
        if (id) {
          oldById.set(id, current.slice(i * STATE_STRIDE, (i + 1) * STATE_STRIDE));
        }
      }
    }
    const oldStep = this.core.analyticStepIndex(this.handle);
    const oldRng = this.core.analyticRngState(this.handle);
    const { kinds, params, positions, velocities } = this.buildBuffers(doc, entities);
    this.stateCount = entities.length;
    this.ensureStateBuffer();
    this.core.analyticInit(
      this.handle,
      kinds,
      params,
      positions,
      velocities,
      this.gravity,
      this.integrator === 'rk4',
      oldRng,
    );
    this.core.analyticSetClock(this.handle, oldStep, oldRng);
    if (this.stateCount > 0 && this.statePtr) {
      // Start from the fresh initial state so new entities get their IR pose,
      // then copy preserved state for entities that existed before.
      this.core.analyticReadStateRaw(this.handle, this.statePtr);
      const mapped = this.core.f64View(this.statePtr, this.stateCount * STATE_STRIDE);
      for (let i = 0; i < entities.length; i += 1) {
        const previous = oldById.get(entities[i]?.id ?? '');
        if (!previous) {
          continue;
        }
        for (let k = 0; k < STATE_STRIDE; k += 1) {
          mapped[i * STATE_STRIDE + k] = previous[k] ?? 0;
        }
      }
      this.core.analyticWriteStateRaw(this.handle, this.statePtr, this.stateCount * STATE_STRIDE);
    }
  }

  step(dt: number): StepEvents {
    if (!this.doc || dt <= 0) {
      return EMPTY_EVENTS;
    }
    const count = this.core.analyticStep(this.handle, dt);
    if (count <= 0) {
      return EMPTY_EVENTS;
    }
    const nonFinite: string[] = [];
    for (let i = 0; i < count; i += 1) {
      const index = this.core.analyticNonfiniteAt(this.handle, i);
      const id = index >= 0 ? this.entityIds[index] : undefined;
      if (id) {
        nonFinite.push(id);
      }
    }
    return nonFinite.length > 0 ? { ...EMPTY_EVENTS, nonFinite } : EMPTY_EVENTS;
  }

  readState(out: Float64Array): void {
    if (this.stateCount === 0 || !this.statePtr) {
      return;
    }
    this.core.analyticReadStateRaw(this.handle, this.statePtr);
    out.set(this.core.f64View(this.statePtr, this.stateCount * STATE_STRIDE));
  }

  readPreviousState(out: Float64Array): void {
    if (this.stateCount === 0 || !this.statePtr) {
      return;
    }
    this.core.analyticReadPreviousRaw(this.handle, this.statePtr);
    out.set(this.core.f64View(this.statePtr, this.stateCount * STATE_STRIDE));
  }

  stepIndexNow(): number {
    return this.core.analyticStepIndex(this.handle);
  }

  rngState(): number {
    return this.core.analyticRngState(this.handle);
  }

  snapshot(): Uint8Array {
    const bytes = this.core.analyticSnapshotBytes(this.handle);
    if (bytes === 0) {
      return new Uint8Array(0);
    }
    if (bytes > this.snapshotCap) {
      if (this.snapshotPtr) {
        this.core.free(this.snapshotPtr, this.snapshotCap);
      }
      this.snapshotPtr = this.core.alloc(bytes);
      this.snapshotCap = bytes;
    }
    this.core.analyticSnapshotRaw(this.handle, this.snapshotPtr, bytes);
    return this.core.u8View(this.snapshotPtr, bytes).slice();
  }

  restore(bytes: Uint8Array): void {
    if (bytes.byteLength < 16) {
      return;
    }
    const ptr = this.core.alloc(bytes.byteLength);
    try {
      this.core.u8View(ptr, bytes.byteLength).set(bytes);
      this.core.analyticRestoreRaw(this.handle, ptr, bytes.byteLength);
    } finally {
      this.core.free(ptr, bytes.byteLength);
    }
  }

  hash(): string {
    return this.core.analyticHash(this.handle);
  }

  dispose(): void {
    this.doc = null;
    this.entityIds = [];
    if (this.statePtr) {
      this.core.free(this.statePtr, this.stateBytes);
      this.statePtr = 0;
      this.stateBytes = 0;
    }
    if (this.snapshotPtr) {
      this.core.free(this.snapshotPtr, this.snapshotCap);
      this.snapshotPtr = 0;
      this.snapshotCap = 0;
    }
    if (this.handle) {
      this.core.analyticFree(this.handle);
      this.handle = 0;
    }
  }
}
