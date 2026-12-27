import { GRAVITY_CONFIG } from '../config/gravity';
import { MECHANICS_CONFIG } from '../config/mechanics';
import { SANDBOX_CONFIG } from '../config/sandbox';
import { SIM_CONFIG } from '../config/sim';
import { applyCommand, type SimCommand } from './commands';
import { ElectricitySolver } from './electricity/solver';
import { FluidSolver } from './fluids/solver';
import { GravitySolver } from './gravity/solver';
import { interpolateTransforms, type SimTransform } from './interpolation';
import { createRigidBodyEntity, type SceneDocument } from './ir';
import { LogicRuntime } from './logic';
import { ProbeManager, exportCsv, type CsvExportResult } from './probes';
import { RqSolver } from './quantum/solver';
import { SnapshotRing, type SnapshotEntry } from './snapshots';
import { AnalyticSolver, STATE_STRIDE, type Solver, type StepEvents } from './solvers';
import { RapierSolver } from './solvers/rapier/solver';
import { ThermoSolver } from './thermo/solver';
import { WasmAnalyticSolver } from './wasm/analytic-solver';
import { WaveSolver } from './waves/solver';
import type { ElectricityDiagnostics } from './electricity/solver';
import type { FluidDiagnostics } from './fluids/solver';
import type { GravityDiagnostics } from './gravity/core';
import type { RqDiagnostics } from './quantum/solver';
import type { ThermoDiagnostics } from './thermo/solver';
import type { PhysiaCore } from './wasm/core';
import type { WaveDiagnostics } from './waves/solver';

export function documentUsesGravity(doc: SceneDocument): boolean {
  return doc.lab === 'gravity' || doc.entities.some((entity) => entity.kind === 'grav-body');
}

export function documentUsesWaves(doc: SceneDocument): boolean {
  return (
    doc.lab === 'waves' ||
    doc.wave !== undefined ||
    doc.entities.some(
      (entity) =>
        (entity.toolId ?? '').startsWith('wave.') ||
        (entity.toolId ?? '').startsWith('optics.') ||
        (entity.toolId ?? '').startsWith('sound.') ||
        entity.kind === 'wave-tool',
    )
  );
}

export function documentUsesFluids(doc: SceneDocument): boolean {
  return (
    doc.lab === 'fluids' ||
    doc.fluid !== undefined ||
    doc.entities.some(
      (entity) =>
        (entity.toolId ?? '').startsWith('fluid.') ||
        entity.kind === 'fluid-body' ||
        entity.kind === 'fluid-tool',
    )
  );
}

export function documentUsesElectricity(doc: SceneDocument): boolean {
  return doc.lab === 'electricity' || doc.electricity !== undefined;
}

export function documentUsesThermo(doc: SceneDocument): boolean {
  return doc.lab === 'thermo' || doc.thermo !== undefined;
}

export function documentUsesRq(doc: SceneDocument): boolean {
  return doc.lab === 'rq' || doc.relativity !== undefined || doc.quantum !== undefined;
}

export function documentUsesRapier(doc: SceneDocument): boolean {
  return (
    !documentUsesRq(doc) &&
    !documentUsesGravity(doc) &&
    !documentUsesFluids(doc) &&
    !documentUsesWaves(doc) &&
    !documentUsesElectricity(doc) &&
    !documentUsesThermo(doc) &&
    doc.entities.some((entity) => entity.kind === 'rigid-body')
  );
}

/** True when the document is handled by the analytic (projectile/spring) solver. */
export function documentUsesAnalytic(doc: SceneDocument): boolean {
  return (
    !documentUsesRq(doc) &&
    !documentUsesThermo(doc) &&
    !documentUsesElectricity(doc) &&
    !documentUsesWaves(doc) &&
    !documentUsesFluids(doc) &&
    !documentUsesGravity(doc) &&
    !documentUsesRapier(doc)
  );
}

export interface SimulationEngineOptions {
  /** When provided, analytic scenes run on the Rust/WebAssembly core. */
  readonly wasmCore?: PhysiaCore | null;
}

function createSolverFor(doc: SceneDocument, wasmCore?: PhysiaCore | null): Solver {
  if (documentUsesRq(doc)) return new RqSolver();
  if (documentUsesThermo(doc)) return new ThermoSolver();
  if (documentUsesElectricity(doc)) return new ElectricitySolver();
  if (documentUsesWaves(doc)) return new WaveSolver();
  if (documentUsesFluids(doc)) return new FluidSolver();
  if (documentUsesGravity(doc)) return new GravitySolver(wasmCore);
  if (documentUsesRapier(doc)) return new RapierSolver();
  return wasmCore ? new WasmAnalyticSolver(wasmCore) : new AnalyticSolver();
}

export interface AdvanceResult {
  readonly steps: number;
  readonly droppedMs: number;
  readonly alpha: number;
  readonly simTime: number;
  readonly stepIndex: number;
  readonly hash: string;
  readonly events: StepEvents;
}

export interface EngineStateBuffers {
  readonly stepIndex: number;
  readonly simTime: number;
  readonly alpha: number;
  readonly prev: Float64Array;
  readonly curr: Float64Array;
  readonly droppedMs: number;
  readonly hash: string;
}

export interface BranchMarker {
  readonly atStep: number;
  readonly truncatedFromStep: number;
}

/** Read-only observer called after each completed fixed simulation step. */
export type StepObserver = (
  stepIndex: number,
  simTime: number,
  dt: number,
  prev: Float64Array,
  curr: Float64Array,
) => void;

interface PreBranchTip {
  readonly bytes: Uint8Array;
  readonly stepIndex: number;
  readonly simTime: number;
}

export class SimulationEngine {
  private doc: SceneDocument;
  private solver: Solver;
  private snapshots: SnapshotRing;
  private probes: ProbeManager;
  private sortedEntities: SceneDocument['entities'];
  private accumulator = 0;
  private _paused = false;
  private _timeScale: number;
  private _stepIndex = 0;
  private droppedMs = 0;
  private events: StepEvents;
  private snapNextFrame = true;
  private rewound = false;
  private preBranchTip: PreBranchTip | null = null;
  private branchMarkers: BranchMarker[] = [];
  private prevScratch = new Float64Array(0);
  private currScratch = new Float64Array(0);
  private lastHash = '';
  private logicRuntime: LogicRuntime | null = null;
  private spawnedCount = 0;
  private lastSpawnTick = -100;
  private stepObserver: StepObserver | null = null;
  private readonly wasmCore: PhysiaCore | null;

  constructor(doc: SceneDocument, options?: SimulationEngineOptions) {
    this.doc = doc;
    this._timeScale = doc.environment.timeScaleDefault;
    this.sortedEntities = [...doc.entities].sort((a, b) =>
      a.id < b.id ? -1 : a.id > b.id ? 1 : 0,
    );
    this.wasmCore = options?.wasmCore ?? null;
    this.solver = createSolverFor(doc, this.wasmCore);
    this.solver.init(doc);
    this.events = this.emptyEvents();
    this.snapshots = new SnapshotRing(this.solver.snapshot().byteLength);
    this.probes = new ProbeManager(this.sortedEntities);
    this.probes.configure(doc.probes);
    this.prevScratch = new Float64Array(this.sortedEntities.length * STATE_STRIDE);
    this.currScratch = new Float64Array(this.sortedEntities.length * STATE_STRIDE);
    this._stepIndex = 0;
    this.logicRuntime = (doc.logic ?? []).length > 0 ? new LogicRuntime(doc) : null;
    this.spawnedCount = 0;
    this.lastSpawnTick = -100;
    this.lastHash = this.solver.hash();
    this.captureSnapshot();
  }

  private emptyEvents(): StepEvents {
    return {
      contacts: [],
      jointBreaks: [],
      sleeps: [],
      wakes: [],
      missionSignals: {},
      nonFinite: [],
      logicPulses: [],
      notifications: [],
    };
  }

  private get dt(): number {
    if (this.doc.gravity && this.doc.gravity.dtSeconds > 0) return this.doc.gravity.dtSeconds;
    return 1 / this.doc.environment.dtHz;
  }

  private get snapshotIntervalSteps(): number {
    if (this.doc.gravity)
      return Math.max(1, Math.round(SIM_CONFIG.snapshots.intervalSimSec / this.dt));
    return Math.max(1, Math.round(SIM_CONFIG.snapshots.intervalSimSec * this.doc.environment.dtHz));
  }

  private simTime(): number {
    return this._stepIndex * this.dt;
  }

  private captureSnapshot(): void {
    const bytes = this.solver.snapshot();
    const entry: SnapshotEntry = {
      stepIndex: this._stepIndex,
      simTime: this.simTime(),
      bytes,
      rngState: this.solver.rngState(),
      hash: this.lastHash,
    };
    this.snapshots.capture(entry);
  }

  document(): SceneDocument {
    return this.doc;
  }

  /** Active solver backend id (`analytic-wasm` / `gravity-wasm` when running on the Rust core). */
  solverBackend(): string {
    if (this.solver.id === 'gravity') {
      const gravity = this.solver as Solver & { solverId?: string };
      return gravity.solverId ?? 'gravity';
    }
    return this.solver.id;
  }

  paused(): boolean {
    return this._paused;
  }

  setPaused(paused: boolean): void {
    this._paused = paused;
  }

  timeScale(): number {
    return this._timeScale;
  }

  setTimeScale(timeScale: number): void {
    if (this.doc.gravity) {
      this._timeScale = Math.min(
        GRAVITY_CONFIG.time.maxScale,
        Math.max(GRAVITY_CONFIG.time.minScale, timeScale),
      );
      return;
    }
    this._timeScale = Math.min(
      SIM_CONFIG.limits.maxTimeScale,
      Math.max(SIM_CONFIG.limits.minTimeScale, timeScale),
    );
  }

  stepIndex(): number {
    return this._stepIndex;
  }

  time(): number {
    return this.simTime();
  }

  alpha(): number {
    return Math.min(1, Math.max(0, this.accumulator / this.dt));
  }

  hash(): string {
    return this.lastHash;
  }

  snapshotStats() {
    return this.snapshots.stats();
  }

  snapshotRing(): SnapshotRing {
    return this.snapshots;
  }

  probeManager(): ProbeManager {
    return this.probes;
  }

  branchHistory(): readonly BranchMarker[] {
    return this.branchMarkers;
  }

  private commitBranchIfNeeded(): void {
    if (!this.rewound) {
      return;
    }
    const truncatedFrom = this.preBranchTip?.stepIndex ?? this._stepIndex;
    this.snapshots.truncateAfter(this._stepIndex);
    this.branchMarkers.push({ atStep: this._stepIndex, truncatedFromStep: truncatedFrom });
    this.rewound = false;
  }

  private sampleProbes(): void {
    this.solver.readState(this.currScratch);
    this.probes.sampleStep(this.currScratch, this.simTime(), this.dt, this.doc.environment.gravity);
  }

  private mergeEvents(partial: StepEvents): void {
    if (
      partial.contacts.length === 0 &&
      partial.jointBreaks.length === 0 &&
      partial.sleeps.length === 0 &&
      partial.wakes.length === 0 &&
      partial.nonFinite.length === 0 &&
      Object.keys(partial.missionSignals).length === 0 &&
      (partial.logicPulses?.length ?? 0) === 0 &&
      (partial.notifications?.length ?? 0) === 0
    ) {
      return;
    }
    this.events = {
      contacts: [...this.events.contacts, ...partial.contacts],
      jointBreaks: [...this.events.jointBreaks, ...partial.jointBreaks],
      sleeps: [...this.events.sleeps, ...partial.sleeps],
      wakes: [...this.events.wakes, ...partial.wakes],
      missionSignals: { ...this.events.missionSignals, ...partial.missionSignals },
      nonFinite: [...this.events.nonFinite, ...partial.nonFinite],
      logicPulses: [...(this.events.logicPulses ?? []), ...(partial.logicPulses ?? [])],
      notifications: [...(this.events.notifications ?? []), ...(partial.notifications ?? [])],
    };
  }

  private evaluateLogic(events: StepEvents, dt: number): void {
    if (!this.logicRuntime) return;
    const tick = this._stepIndex + 1;
    this.solver.readState(this.currScratch);
    const bodies = new Map<
      string,
      { position: [number, number, number]; velocity: [number, number, number]; speed: number }
    >();
    for (let i = 0; i < this.sortedEntities.length; i += 1) {
      const entity = this.sortedEntities[i];
      if (!entity || entity.kind !== 'rigid-body' || entity.options?.placeholder === true) continue;
      const base = i * STATE_STRIDE;
      const position: [number, number, number] = [
        this.currScratch[base] ?? 0,
        this.currScratch[base + 1] ?? 0,
        this.currScratch[base + 2] ?? 0,
      ];
      const velocity: [number, number, number] = [
        this.currScratch[base + 7] ?? 0,
        this.currScratch[base + 8] ?? 0,
        this.currScratch[base + 9] ?? 0,
      ];
      bodies.set(entity.id, {
        position,
        velocity,
        speed: Math.hypot(velocity[0], velocity[1], velocity[2]),
      });
    }
    const touched = new Set<string>();
    for (const contact of events.contacts) {
      if (contact.a !== contact.b) {
        touched.add(contact.a);
        touched.add(contact.b);
      }
    }
    const fluid = this.solver.readFluidDiagnostics?.();
    const waveDiag = this.solver.readWaveDiagnostics?.();
    const lightLevel = (() => {
      if (!waveDiag) return 0;
      if (waveDiag.optics) {
        const screen = waveDiag.optics.components.find((c) => c.kind === 'screen');
        if (!screen) return 0;
        const total = waveDiag.optics.screenHits
          .filter((hit) => hit.componentId === screen.id)
          .reduce((sum, hit) => sum + hit.intensity, 0);
        return Math.max(0, Math.min(1, total / 4));
      }
      if (waveDiag.tank) {
        return Math.max(0, Math.min(1, waveDiag.tank.maxEta * 4));
      }
      return 0;
    })();
    const result = this.logicRuntime.step({
      tick,
      time: tick * dt,
      dt,
      bodies,
      touched,
      ...(fluid
        ? {
            fluid: {
              levelM: fluid.levelM,
              fillFraction: fluid.fillFraction,
              particleCount: fluid.particleCount,
            },
          }
        : {}),
      wave: { lightLevel },
    });
    const pulses = [...result.pulses];
    const notifications: { type: string; nodeId: string }[] = [];
    for (const action of result.actions) {
      if (action.type === 'impulse' && action.boundObjectId) {
        this.solver.triggerEmitter?.(action.boundObjectId);
      } else if (action.type === 'motor' && action.boundObjectId) {
        this.solver.setMotorForEntity?.(action.boundObjectId, action.value ?? 0);
      } else if (
        (action.type === 'pump' || action.type === 'drain' || action.type === 'emitter') &&
        action.boundObjectId
      ) {
        if (action.type === 'emitter' && action.value !== undefined) {
          this.solver.setFluidToolRate?.(action.boundObjectId, action.value);
          this.solver.setFluidToolEnabled?.(action.boundObjectId, true);
        } else {
          this.solver.setFluidToolEnabled?.(action.boundObjectId, Boolean(action.value ?? true));
        }
      } else if (
        (action.type === 'source' || action.type === 'laser' || action.type === 'shutter') &&
        action.boundObjectId
      ) {
        this.solver.setWaveToolEnabled?.(action.boundObjectId, Boolean(action.value ?? true));
      } else if (action.type === 'spawn') {
        const canSpawn =
          this.spawnedCount < SANDBOX_CONFIG.limits.maxSpawnBodies &&
          this.sortedEntities.length < MECHANICS_CONFIG.solver.maxBodies &&
          tick - this.lastSpawnTick >= 6;
        if (canSpawn) {
          const x = Number(action.params.x ?? 0);
          const y = Number(action.params.y ?? 2);
          const z = Number(action.params.z ?? 0);
          const vx = Number(action.params.vx ?? 0);
          const vy = Number(action.params.vy ?? 0);
          const vz = Number(action.params.vz ?? 0);
          const entity = createRigidBodyEntity({
            id: `spawn-${tick}-${this.spawnedCount + 1}`,
            name: `Spawn ${this.spawnedCount + 1}`,
            shape: 'sphere',
            size: [0.4, 0.4, 0.4],
            position: [
              Number.isFinite(x) ? x : 0,
              Number.isFinite(y) ? y : 2,
              Number.isFinite(z) ? z : 0,
            ],
            velocity: [
              Number.isFinite(vx) ? vx : 0,
              Number.isFinite(vy) ? vy : 0,
              Number.isFinite(vz) ? vz : 0,
            ],
            material: 'rubber',
          });
          this.applyCommand({ type: 'addEntity', entity });
          this.spawnedCount += 1;
          this.lastSpawnTick = tick;
        }
      } else if (action.type === 'destroy' && action.boundObjectId) {
        this.applyCommand({ type: 'removeEntity', id: action.boundObjectId });
      } else {
        notifications.push({ type: action.type, nodeId: action.nodeId });
      }
    }
    if (pulses.length > 0 || notifications.length > 0) {
      this.mergeEvents({
        ...this.emptyEvents(),
        contacts: [],
        jointBreaks: [],
        sleeps: [],
        wakes: [],
        nonFinite: [],
        logicPulses: pulses,
        notifications,
      });
    }
  }

  setStepObserver(observer: StepObserver | null): void {
    this.stepObserver = observer;
  }

  private doStep(dt: number): void {
    this.commitBranchIfNeeded();
    const events = this.solver.step(dt);
    this.mergeEvents(events);
    this.evaluateLogic(events, dt);
    this._stepIndex += 1;
    this.lastHash = this.solver.hash();
    this.sampleProbes();
    if (this.stepObserver) {
      this.solver.readState(this.currScratch);
      this.solver.readPreviousState(this.prevScratch);
      this.stepObserver(this._stepIndex, this.simTime(), dt, this.prevScratch, this.currScratch);
    }
    if (this._stepIndex % this.snapshotIntervalSteps === 0) {
      this.captureSnapshot();
    }
  }

  advance(realDtMs: number, timeScale?: number): AdvanceResult {
    if (timeScale !== undefined) {
      this.setTimeScale(timeScale);
    }
    if (this._paused) {
      return {
        steps: 0,
        droppedMs: 0,
        alpha: this.alpha(),
        simTime: this.simTime(),
        stepIndex: this._stepIndex,
        hash: this.lastHash,
        events: this.emptyEvents(),
      };
    }
    const dt = this.dt;
    const clampedFrame = Math.min(
      SIM_CONFIG.frame.maxDtMs,
      Math.max(0, Number.isFinite(realDtMs) ? realDtMs : 0),
    );
    this.accumulator += (clampedFrame / 1000) * this._timeScale;
    const maxSteps = this.doc.gravity
      ? Math.max(4, SIM_CONFIG.frame.maxStepsBaseAt120Hz * 2)
      : Math.ceil(
          (SIM_CONFIG.frame.maxStepsBaseAt120Hz * this._timeScale * this.doc.environment.dtHz) /
            SIM_CONFIG.frame.baseHz,
        );
    let steps = 0;
    while (this.accumulator >= dt && steps < maxSteps) {
      this.doStep(dt);
      this.accumulator -= dt;
      steps += 1;
    }
    let droppedMs = 0;
    if (steps === maxSteps && this.accumulator > dt) {
      droppedMs = (this.accumulator - dt) * 1000;
      this.accumulator = dt;
    }
    this.droppedMs = droppedMs;
    const events = this.events;
    this.events = this.emptyEvents();
    return {
      steps,
      droppedMs,
      alpha: this.alpha(),
      simTime: this.simTime(),
      stepIndex: this._stepIndex,
      hash: this.lastHash,
      events,
    };
  }

  stepOnce(): AdvanceResult {
    this.doStep(this.dt);
    this.accumulator = 0;
    this.snapNextFrame = true;
    const events = this.events;
    this.events = this.emptyEvents();
    return {
      steps: 1,
      droppedMs: 0,
      alpha: 0,
      simTime: this.simTime(),
      stepIndex: this._stepIndex,
      hash: this.lastHash,
      events,
    };
  }

  scrubToStep(targetStep: number): {
    readonly ok: boolean;
    readonly stepIndex: number;
    readonly hash: string;
  } {
    const target = Math.max(0, Math.floor(targetStep));
    const snapshot = this.snapshots.atOrBefore(target);
    if (!snapshot) {
      return { ok: false, stepIndex: this._stepIndex, hash: this.lastHash };
    }
    if (target < this._stepIndex && this.preBranchTip === null) {
      this.preBranchTip = {
        bytes: this.solver.snapshot(),
        stepIndex: this._stepIndex,
        simTime: this.simTime(),
      };
    }
    this.solver.restore(snapshot.bytes);
    this._stepIndex = snapshot.stepIndex;
    let catchUp = 0;
    while (this._stepIndex < target && catchUp < SIM_CONFIG.snapshots.maxScrubSteps) {
      this.solver.step(this.dt);
      this._stepIndex = this.solver.stepIndexNow();
      catchUp += 1;
    }
    this.lastHash = this.solver.hash();
    this.accumulator = 0;
    this.snapNextFrame = true;
    this.rewound = this._stepIndex < (this.preBranchTip?.stepIndex ?? this._stepIndex);
    return { ok: this._stepIndex === target, stepIndex: this._stepIndex, hash: this.lastHash };
  }

  undoBranch(): boolean {
    if (!this.preBranchTip || this.branchMarkers.length === 0) {
      return false;
    }
    this.solver.restore(this.preBranchTip.bytes);
    this._stepIndex = this.preBranchTip.stepIndex;
    this.lastHash = this.solver.hash();
    this.preBranchTip = null;
    this.branchMarkers.pop();
    this.snapNextFrame = true;
    this.rewound = false;
    return true;
  }

  restoreSnapshot(stepIndex: number): boolean {
    const snapshot = this.snapshots.atOrBefore(stepIndex);
    if (!snapshot) {
      return false;
    }
    this.solver.restore(snapshot.bytes);
    this._stepIndex = snapshot.stepIndex;
    this.lastHash = snapshot.hash;
    this.accumulator = 0;
    this.snapNextFrame = true;
    return true;
  }

  fastForwardToStep(targetStep: number): void {
    const target = Math.max(this._stepIndex, Math.floor(targetStep));
    while (this._stepIndex < target) {
      this.doStep(this.dt);
    }
    this.accumulator = 0;
    this.snapNextFrame = true;
  }

  configureProbes(probes: readonly SceneDocument['probes'][number][]): void {
    this.doc = { ...this.doc, probes: [...probes] };
    this.probes.configure(probes);
  }

  takeSnapshot(): { readonly bytes: Uint8Array; readonly stepIndex: number } {
    const bytes = this.solver.snapshot();
    this.captureSnapshot();
    return { bytes, stepIndex: this._stepIndex };
  }

  reset(): void {
    this.solver.init(this.doc);
    this.logicRuntime = (this.doc.logic ?? []).length > 0 ? new LogicRuntime(this.doc) : null;
    this.spawnedCount = 0;
    this.lastSpawnTick = -100;
    this._stepIndex = 0;
    this.accumulator = 0;
    this.lastHash = this.solver.hash();
    this.snapshots.clear();
    this.captureSnapshot();
    this.preBranchTip = null;
    this.branchMarkers = [];
    this.rewound = false;
    this.snapNextFrame = true;
  }

  getStateBuffers(): EngineStateBuffers {
    this.solver.readState(this.currScratch);
    this.solver.readPreviousState(this.prevScratch);
    return {
      stepIndex: this._stepIndex,
      simTime: this.simTime(),
      alpha: this.alpha(),
      prev: this.prevScratch.slice(),
      curr: this.currScratch.slice(),
      droppedMs: this.droppedMs,
      hash: this.lastHash,
    };
  }

  entityIdsInSlotOrder(): readonly string[] {
    return this.sortedEntities.map((entity) => entity.id);
  }

  interpolatedTransforms(alpha = this.alpha()): Map<string, SimTransform> {
    this.solver.readState(this.currScratch);
    this.solver.readPreviousState(this.prevScratch);
    const snap = this.snapNextFrame;
    if (snap) {
      this.snapNextFrame = false;
    }
    return interpolateTransforms(
      this.prevScratch,
      this.currScratch,
      alpha,
      this.entityIdsInSlotOrder(),
      snap,
    );
  }

  setDocument(doc: SceneDocument): void {
    this.doc = doc;
    this.sortedEntities = [...doc.entities].sort((a, b) =>
      a.id < b.id ? -1 : a.id > b.id ? 1 : 0,
    );
    this.solver.dispose();
    this.solver = createSolverFor(doc, this.wasmCore);
    this.solver.init(doc);
    this.logicRuntime = (doc.logic ?? []).length > 0 ? new LogicRuntime(doc) : null;
    this.spawnedCount = 0;
    this.lastSpawnTick = -100;
    this.probes = new ProbeManager(this.sortedEntities);
    this.probes.configure(doc.probes);
    this.snapshots = new SnapshotRing(this.solver.snapshot().byteLength);
    this.prevScratch = new Float64Array(this.sortedEntities.length * STATE_STRIDE);
    this.currScratch = new Float64Array(this.sortedEntities.length * STATE_STRIDE);
    this._stepIndex = 0;
    this.accumulator = 0;
    this._timeScale = doc.environment.timeScaleDefault;
    this.lastHash = this.solver.hash();
    this.events = this.emptyEvents();
    this.preBranchTip = null;
    this.branchMarkers = [];
    this.rewound = false;
    this.snapNextFrame = true;
    this.captureSnapshot();
  }

  applyCommand(command: SimCommand): { readonly ok: boolean; readonly messageKey: string | null } {
    const outcome = applyCommand(this.doc, command);
    if (!outcome.ok || !outcome.doc) {
      return { ok: false, messageKey: outcome.error?.messageKey ?? 'sim.error.commandFailed' };
    }
    const previousDt = this.doc.environment.dtHz;
    const previousIntegrator = this.doc.environment.integrator;
    this.doc = outcome.doc;
    this.sortedEntities = [...outcome.doc.entities].sort((a, b) =>
      a.id < b.id ? -1 : a.id > b.id ? 1 : 0,
    );
    this.solver.updateDocument?.(outcome.doc, command);
    if (this.currScratch.length !== this.sortedEntities.length * STATE_STRIDE) {
      this.currScratch = new Float64Array(this.sortedEntities.length * STATE_STRIDE);
      this.prevScratch = new Float64Array(this.sortedEntities.length * STATE_STRIDE);
    }
    const transient = this.solver.applyTransientCommand?.(command, outcome.doc);
    if (transient && !transient.ok) {
      return {
        ok: false,
        messageKey: transient.messageKey ?? 'sim.error.commandFailed',
      };
    }
    this.probes.configure(outcome.doc.probes);
    if (
      this.doc.environment.dtHz !== previousDt ||
      this.doc.environment.integrator !== previousIntegrator
    ) {
      this.accumulator = 0;
      this.snapshots.clear();
      this.lastHash = this.solver.hash();
      this.captureSnapshot();
      this.preBranchTip = null;
      this.branchMarkers = [];
      this.rewound = false;
    }
    this.snapNextFrame = true;
    return { ok: true, messageKey: null };
  }

  mechanicsDiagnostics() {
    return this.solver.readDiagnostics?.() ?? null;
  }

  gravityDiagnostics(): GravityDiagnostics | null {
    return this.solver.readGravityDiagnostics?.() ?? null;
  }

  fluidDiagnostics(): FluidDiagnostics | null {
    return this.solver.readFluidDiagnostics?.() ?? null;
  }

  waveDiagnostics(): WaveDiagnostics | null {
    return this.solver.readWaveDiagnostics?.() ?? null;
  }

  electricityDiagnostics(): ElectricityDiagnostics | null {
    return this.solver.readElectricityDiagnostics?.() ?? null;
  }

  thermoDiagnostics(): ThermoDiagnostics | null {
    return this.solver.readThermoDiagnostics?.() ?? null;
  }

  rqDiagnostics(): RqDiagnostics | null {
    return this.solver.readRqDiagnostics?.() ?? null;
  }

  raycast(
    origin: readonly [number, number, number],
    direction: readonly [number, number, number],
    maxDistance = 200,
  ) {
    return this.solver.raycast?.(origin, direction, maxDistance) ?? null;
  }

  solverId(): string {
    return this.solver.id;
  }

  dispose(): void {
    this.solver.dispose();
  }

  exportCsv(): CsvExportResult {
    return exportCsv(
      this.probes,
      this.doc.name,
      this.dt,
      this.doc.environment.integrator,
      this.doc.environment.seed,
    );
  }
}
