import { describe, expect, it } from 'vitest';
import { SIM_CONFIG } from '../../src/config/sim';
import { canonicalJson } from '../../src/sim/canonical';
import { CommandStack, applyCommand, type SimCommand } from '../../src/sim/commands';
import { SimulationEngine } from '../../src/sim/engine';
import { hashState } from '../../src/sim/hash';
import { interpolatedQuaternion } from '../../src/sim/interpolation';
import {
  createDefaultSceneDocument,
  createProjectileEntity,
  createSpringMassEntity,
  type SceneDocument,
} from '../../src/sim/ir';
import { migrateAndReport, migrateSceneDocument } from '../../src/sim/migrations';
import {
  AutosaveStore,
  exportSceneJson,
  importSceneJson,
  type AutosaveAdapter,
} from '../../src/sim/persistence';
import { ProbeManager, decimateMinMax, exportCsv } from '../../src/sim/probes';
import { createSimRng } from '../../src/sim/rng';
import { SnapshotRing } from '../../src/sim/snapshots';
import {
  AnalyticSolver,
  projectileAnalytic,
  projectileFormula,
  springEnergy,
  springPeriod,
  STATE_STRIDE,
} from '../../src/sim/solvers';
import { validateSceneDocument } from '../../src/sim/validation';
import { createWorkerHandler } from '../../src/sim/worker-handler';
import type { Transform } from '../../src/render/types';
import type { WorkerReply } from '../../src/sim/protocol';

const RAD = Math.PI / 180;

function docWith(
  entities: SceneDocument['entities'],
  overrides?: Partial<SceneDocument['environment']>,
): SceneDocument {
  const doc = createDefaultSceneDocument({ name: 'Test scene', seed: 7 });
  return {
    ...doc,
    environment: {
      ...doc.environment,
      ...overrides,
      gravity: [...(overrides?.gravity ?? doc.environment.gravity)] as [number, number, number],
    },
    entities,
  };
}

function makeSolver(doc: SceneDocument): AnalyticSolver {
  const solver = new AnalyticSolver();
  solver.init(doc);
  return solver;
}

function readVec(state: Float64Array, offset: number): [number, number, number] {
  return [state[offset] ?? 0, state[offset + 1] ?? 0, state[offset + 2] ?? 0];
}

function periodFromCrossings(times: number[]): number {
  if (times.length < 2) {
    return 0;
  }
  const first = times[0] ?? 0;
  const last = times[times.length - 1] ?? 0;
  return (last - first) / (times.length - 1);
}

describe('Scene IR: canonical serialization, migrations, validation', () => {
  it('save -> load -> save is byte-identical and canonical keys are sorted', () => {
    const doc = docWith([createProjectileEntity('P1'), createSpringMassEntity('S1')]);
    const first = exportSceneJson(doc);
    const parsed = JSON.parse(first) as SceneDocument;
    const second = exportSceneJson(parsed);
    expect(second).toBe(first);
    const keys = Object.keys(JSON.parse(first) as Record<string, unknown>);
    expect(keys).toEqual([...keys].sort());
    expect(first).toContain('\n  "environment"');
  });

  it('rounds numbers to 12 significant digits without losing finite sanity', () => {
    const json = canonicalJson({ value: 1.234567890123456, tiny: 1e-12, whole: 400 });
    expect(json).toContain('1.23456789012');
    expect(JSON.parse(json).tiny).toBe(1e-12);
    expect(json).not.toContain('NaN');
  });

  it('migrates v0 fixture to v1 and is idempotent', () => {
    const legacy = {
      schemaVersion: 0,
      name: 'Legacy demo',
      seed: 42,
      gravity: [0, -1.62, 0],
      entities: [createProjectileEntity('P1')],
    };
    const migrated = migrateSceneDocument(legacy) as SceneDocument;
    expect(migrated.schemaVersion).toBe(2);
    expect(migrated.environment.gravity).toEqual([0, -1.62, 0]);
    expect(migrated.environment.dtHz).toBe(120);
    expect(migrated.entities).toHaveLength(1);
    expect(migrateSceneDocument(migrated)).toEqual(migrated);
    expect(migrateAndReport(legacy).migrated).toBe(true);
    expect(validateSceneDocument(migrated).valid).toBe(true);
  });

  it('reports duplicate ids, non-finite values, and out-of-range params as structured errors', () => {
    const doc = docWith([
      createProjectileEntity('DUP'),
      createProjectileEntity('DUP'),
      {
        ...createProjectileEntity('BAD'),
        position: [Number.NaN, 0, 0],
        params: { mass: 0.0001, dragK: 0 },
      },
    ]);
    const result = validateSceneDocument(doc);
    expect(result.valid).toBe(false);
    const codes = result.errors.map((error) => error.code);
    expect(codes).toContain('duplicate-id');
    expect(codes).toContain('invalid-vector');
    expect(codes).toContain('out-of-range');
    expect(result.errors.every((e) => e.messageKey.startsWith('sim.error.'))).toBe(true);
  });

  it('loads unknown entity kinds as inert placeholders with warnings, preserving unknown fields', () => {
    const doc = docWith([
      {
        id: 'X1',
        kind: 'future-kind',
        name: 'Mystery',
        position: [0, 1, 0],
        velocity: [0, 0, 0],
        params: { weird: 1 },
        appearance: { shape: 'sphere', size: [1, 1, 1], color: '#fff', materialId: 'glossy' },
        futureField: { kept: true },
      } as unknown as SceneDocument['entities'][number],
    ]);
    const result = validateSceneDocument(doc);
    expect(result.valid).toBe(true);
    expect(result.warnings.some((w) => w.code === 'unknown-kind')).toBe(true);
    expect(result.inertEntityIds).toEqual(['X1']);
    expect((result.doc?.entities[0] as unknown as Record<string, unknown>).futureField).toEqual({
      kept: true,
    });
  });
});

describe('Analytic solvers: projectile and spring fixtures', () => {
  it('projectile no-drag matches analytic position within 1e-6 m over 10 s at 120 Hz RK4', () => {
    const doc = docWith([
      createProjectileEntity('P', { position: [0, 0, 0], velocity: [12, 18, -3] }),
    ]);
    const solver = makeSolver(doc);
    const state = new Float64Array(STATE_STRIDE);
    const dt = 1 / 120;
    for (let i = 0; i < 1200; i += 1) {
      solver.step(dt);
    }
    solver.readState(state);
    const expected = projectileAnalytic([0, 0, 0], [12, 18, -3], [0, -9.81, 0], 10);
    const actual = readVec(state, 0);
    for (let axis = 0; axis < 3; axis += 1) {
      expect(Math.abs((actual[axis] ?? 0) - (expected[axis] ?? 0))).toBeLessThan(1e-6);
    }
  });

  it('projectile range/apex/time match formula within 0.01% for 5 (v, theta) cases', () => {
    const cases: readonly (readonly [number, number])[] = [
      [20, 45],
      [20, 30],
      [20, 60],
      [15, 25],
      [35, 70],
    ];
    for (const [v0, thetaDeg] of cases) {
      const theta = thetaDeg * RAD;
      const doc = docWith(
        [
          createProjectileEntity('P', {
            position: [0, 0, 0],
            velocity: [v0 * Math.cos(theta), v0 * Math.sin(theta), 0],
          }),
        ],
        { dtHz: 240 },
      );
      const solver = makeSolver(doc);
      const dt = 1 / 240;
      const state = new Float64Array(STATE_STRIDE);
      let previousTime = 0;
      let previousY = 0;
      let previousX = 0;
      let maxY = 0;
      let range = 0;
      let flight = 0;
      for (let i = 0; i < 5000; i += 1) {
        solver.step(dt);
        solver.readState(state);
        const [x, y] = readVec(state, 0);
        maxY = Math.max(maxY, y);
        if (i > 0 && previousY > 0 && y <= 0) {
          const fraction = previousY / (previousY - y);
          const time = previousTime + fraction * dt;
          range = previousX + (x - previousX) * fraction;
          flight = time;
          break;
        }
        previousX = x;
        previousY = y;
        previousTime += dt;
      }
      const formula = projectileFormula(v0, theta, 9.81);
      expect(Math.abs(range - formula.rangeM) / formula.rangeM).toBeLessThan(0.0001);
      expect(Math.abs(maxY - formula.apexM) / formula.apexM).toBeLessThan(0.0001);
      expect(Math.abs(flight - formula.flightTimeS) / formula.flightTimeS).toBeLessThan(0.0001);
    }
  });

  it('spring period matches 2π√(m/k) within 0.1% for 3 (m, k) cases', () => {
    const cases: readonly (readonly [number, number])[] = [
      [0.5, 50],
      [1, 20],
      [2, 80],
    ];
    for (const [mass, springK] of cases) {
      const doc = docWith(
        [
          createSpringMassEntity('S', {
            position: [1, 1, 0],
            velocity: [0, 0, 0],
            mass,
            springK,
            damping: 0,
            restX: 0,
          }),
        ],
        { dtHz: 240 },
      );
      const solver = makeSolver(doc);
      const dt = 1 / 240;
      const state = new Float64Array(STATE_STRIDE);
      const crossings: number[] = [];
      let prevX = 1;
      let prevV = 0;
      let time = 0;
      for (let i = 0; i < 240 * 20 && crossings.length < 6; i += 1) {
        solver.step(dt);
        time += dt;
        solver.readState(state);
        const x = state[0] ?? 0;
        const v = state[7] ?? 0;
        if (prevX < 0 && x >= 0 && prevV > 0) {
          const fraction = Math.abs(prevX) / (Math.abs(prevX) + Math.abs(x));
          crossings.push(time - dt + fraction * dt);
        }
        prevX = x;
        prevV = v;
      }
      const measured = periodFromCrossings(crossings);
      const expected = springPeriod(mass, springK);
      expect(Math.abs(measured - expected) / expected).toBeLessThan(0.001);
    }
  });

  it('symplectic spring energy drift stays ≤0.5% over 60 s with no secular growth', () => {
    const doc = docWith(
      [
        createSpringMassEntity('S', {
          position: [1, 0, 0],
          velocity: [0, 0, 0],
          mass: 1,
          springK: 0.5,
          damping: 0,
          restX: 0,
        }),
      ],
      { dtHz: 120 },
    );
    const solver = makeSolver(doc);
    const dt = 1 / 120;
    const state = new Float64Array(STATE_STRIDE);
    const initialE = springEnergy(1, 0, 0, 1, 0.5);
    let maxDrift = 0;
    const samples: number[] = [];
    for (let i = 0; i < 7200; i += 1) {
      solver.step(dt);
      if (i % 120 === 0) {
        solver.readState(state);
        const e = springEnergy(state[0] ?? 0, 0, state[7] ?? 0, 1, 0.5);
        const drift = Math.abs((e - initialE) / initialE);
        maxDrift = Math.max(maxDrift, drift);
        samples.push(drift);
      }
    }
    expect(maxDrift).toBeLessThanOrEqual(0.005);
    const early = samples.slice(0, 10).reduce((a, b) => a + b, 0) / 10;
    const late = samples.slice(-10).reduce((a, b) => a + b, 0) / 10;
    expect(late).toBeLessThanOrEqual(early * 1.5 + 1e-6);
  });

  it('projectile with quadratic drag decelerates relative to vacuum and stays finite', () => {
    const vacuum = docWith([createProjectileEntity('P', { velocity: [21.2, 21.2, 0], dragK: 0 })]);
    const drag = docWith([createProjectileEntity('P', { velocity: [21.2, 21.2, 0], dragK: 0.02 })]);
    const s1 = makeSolver(vacuum);
    const s2 = makeSolver(drag);
    for (let i = 0; i < 240; i += 1) {
      s1.step(1 / 120);
      s2.step(1 / 120);
    }
    const a = new Float64Array(STATE_STRIDE);
    const b = new Float64Array(STATE_STRIDE);
    s1.readState(a);
    s2.readState(b);
    expect(b[0] ?? 0).toBeLessThan(a[0] ?? 0);
    for (let i = 0; i < STATE_STRIDE; i += 1) {
      expect(Number.isFinite(b[i] ?? 0)).toBe(true);
    }
  });

  it('freezes a non-finite entity instead of propagating NaN', () => {
    const doc = docWith([
      createProjectileEntity('P', { velocity: [1, 1, 0] }),
      createSpringMassEntity('S', { mass: 1, springK: 100, damping: 0 }),
    ]);
    const solver = makeSolver(doc);
    const state = new Float64Array(2 * STATE_STRIDE);
    // Corrupt the state via a snapshot restore with NaN bytes then step.
    const bytes = solver.snapshot();
    const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    new Float64Array(buffer, 16)[0] = Number.NaN;
    solver.restore(new Uint8Array(buffer));
    const events = solver.step(1 / 120);
    expect(events.nonFinite.length).toBeGreaterThanOrEqual(1);
    solver.readState(state);
    for (let i = 0; i < state.length; i += 1) {
      expect(Number.isFinite(state[i] ?? 0)).toBe(true);
    }
  });
});

describe('Simulation engine: fixed timestep, interpolation, snapshots, determinism', () => {
  it('accumulator steps independent of frame rate and timeScale keeps dt invariant', () => {
    const doc = docWith([createProjectileEntity('P')]);
    const e1 = new SimulationEngine(doc);
    const e2 = new SimulationEngine(doc);
    for (let i = 0; i < 30; i += 1) {
      e1.advance(1000 / 30);
    }
    for (let i = 0; i < 120; i += 1) {
      e2.advance(1000 / 120);
    }
    expect(e1.stepIndex()).toBe(120);
    expect(e2.stepIndex()).toBe(120);
    expect(e1.hash()).toBe(e2.hash());
  });

  it('clamps frame dt to 250 ms, caps max steps, and reports dropped time', () => {
    const doc = docWith([createProjectileEntity('P')]);
    const engine = new SimulationEngine(doc);
    const result = engine.advance(5000);
    expect(result.steps).toBe(SIM_CONFIG.frame.maxStepsBaseAt120Hz);
    expect(result.droppedMs).toBeGreaterThan(0);
    expect(result.alpha).toBeLessThanOrEqual(1);
  });

  it('slow motion 0.1× and fast 4× preserve fixed dt steps and deterministic hash', () => {
    const doc = docWith([createProjectileEntity('P')]);
    const slow = new SimulationEngine(doc);
    const fast = new SimulationEngine(doc);
    for (let i = 0; i < 120; i += 1) {
      slow.advance(1000 / 60, 0.1);
    }
    for (let i = 0; i < 3; i += 1) {
      fast.advance(1000 / 60, 4);
    }
    expect(slow.stepIndex()).toBe(24);
    expect(fast.stepIndex()).toBe(24);
    expect(slow.hash()).toBe(fast.hash());
    expect(slow.time()).toBeCloseTo(24 / 120, 10);
    expect(fast.time()).toBeCloseTo(24 / 120, 10);
  });

  it('pause freezes accumulator; stepOnce advances exactly one dt; snapshots/probes stay consistent', () => {
    const doc = docWith([createProjectileEntity('P')]);
    const engine = new SimulationEngine(doc);
    engine.advance(1000 / 120);
    const before = engine.stepIndex();
    engine.setPaused(true);
    const paused = engine.advance(1000);
    expect(paused.steps).toBe(0);
    expect(engine.stepIndex()).toBe(before);
    const step = engine.stepOnce();
    expect(step.steps).toBe(1);
    expect(engine.stepIndex()).toBe(before + 1);
    expect(engine.hash()).toBe(step.hash);
  });

  it('interpolates position/quaternion and snaps without streaks', () => {
    const prev = new Float64Array(13);
    const curr = new Float64Array(13);
    prev[0] = 0;
    curr[0] = 10;
    prev[6] = 1;
    curr[6] = 1;
    const half = interpolatedQuaternion(
      [0, 0, 0, 1],
      [0, 0.7071067811865475, 0, 0.7071067811865476],
      0.5,
    );
    expect(Math.hypot(half[0], half[1], half[2], half[3])).toBeCloseTo(1, 6);
    const engine = new SimulationEngine(docWith([createProjectileEntity('P')]));
    engine.advance(1000 / 60);
    const snapped = engine.interpolatedTransforms(0) as Map<string, Transform>;
    expect(snapped.get('P')?.position[0]).toBeCloseTo(engine.getStateBuffers().curr[0] ?? 0, 9);
  });

  it('10,000 steps ×3 contexts (direct solver, engine, worker handler) produce identical hashes', () => {
    const doc = docWith([
      createProjectileEntity('P', { velocity: [18, 22, -1], dragK: 0.004 }),
      createSpringMassEntity('S', { position: [1, 0, 0], mass: 0.5, springK: 50 }),
    ]);
    const direct = makeSolver(doc);
    for (let i = 0; i < 10_000; i += 1) {
      direct.step(1 / 120);
    }
    const directHash = direct.hash();

    const engine = new SimulationEngine(doc);
    for (let i = 0; i < 10_000; i += 1) {
      engine.stepOnce();
    }
    expect(engine.hash()).toBe(directHash);

    const holder: { reply: WorkerReply | null } = { reply: null };
    const handler = createWorkerHandler((reply) => {
      if (reply.type === 'state') {
        holder.reply = reply;
      }
    });
    handler.handleMessage({ type: 'load', doc });
    for (let call = 0; call < 1250; call += 1) {
      handler.handleMessage({ type: 'advance', realDtMs: 250 });
    }
    const lastReply = holder.reply;
    expect(lastReply?.type).toBe('state');
    if (lastReply && lastReply.type === 'state') {
      expect(lastReply.stepIndex).toBe(10_000);
      expect(lastReply.hash).toBe(directHash);
    }
  });

  it('rewind/replay reproduces the original hash; branch undo restores tip', () => {
    const doc = docWith([createProjectileEntity('P', { velocity: [15, 20, 0] })]);
    const engine = new SimulationEngine(doc);
    for (let i = 0; i < 1200; i += 1) {
      engine.stepOnce();
    }
    const tipHash = engine.hash();
    const snapshot = engine.snapshotRing().atOrBefore(600);
    expect(snapshot?.stepIndex).toBe(600);
    engine.scrubToStep(600);
    const at600 = engine.hash();
    for (let i = 0; i < 600; i += 1) {
      engine.stepOnce();
    }
    expect(engine.hash()).toBe(tipHash);

    engine.scrubToStep(480);
    engine.stepOnce();
    expect(engine.branchHistory().length).toBeGreaterThanOrEqual(1);
    expect(engine.undoBranch()).toBe(true);
    expect(engine.hash()).toBe(tipHash);
    void at600;
  });

  it('save/load round-trip continues to the same hash', () => {
    const doc = docWith([createProjectileEntity('P', { velocity: [15, 20, 0] })]);
    const engine = new SimulationEngine(doc);
    for (let i = 0; i < 600; i += 1) {
      engine.stepOnce();
    }
    const saved = exportSceneJson(doc);
    const reloaded = importSceneJson(saved);
    expect(reloaded.ok).toBe(true);
    if (reloaded.doc) {
      const engineA = new SimulationEngine(reloaded.doc);
      for (let i = 0; i < 600; i += 1) {
        engineA.stepOnce();
      }
      expect(engineA.hash()).toBe(engine.hash());
      for (let i = 0; i < 600; i += 1) {
        engineA.stepOnce();
        engine.stepOnce();
      }
      expect(engineA.hash()).toBe(engine.hash());
    }
  });

  it('snapshot ring caps capacity by byte budget and evicts oldest', () => {
    const small = new SnapshotRing(104);
    expect(small.stats().capacity).toBe(1200);
    const large = new SnapshotRing(500 * 104 + 16);
    expect(large.stats().capacity).toBeLessThanOrEqual(300);
    for (let i = 0; i < large.stats().capacity + 5; i += 1) {
      large.capture({
        stepIndex: i,
        simTime: i / 10,
        bytes: new Uint8Array(500 * 104 + 16),
        rngState: 1,
        hash: 'x',
      });
    }
    expect(large.length).toBe(large.stats().capacity);
    expect(large.atOrBefore(0)?.stepIndex).toBeGreaterThan(0);
    expect(large.stats().bytes).toBeLessThanOrEqual(SIM_CONFIG.snapshots.budgetBytes);
  });
});

describe('Commands, undo/redo, and property test', () => {
  it('applies, inverts, coalesces, and rejects invalid commands transactionally', () => {
    const initial = docWith([createProjectileEntity('P')]);
    const stack = new CommandStack(initial);
    const setMass = (value: number, nowMs: number): void => {
      stack.execute(
        { type: 'setParam', entityId: 'P', key: 'mass', value },
        { coalesceKey: 'P.mass', nowMs },
      );
    };
    setMass(2, 0);
    setMass(3, 100);
    expect(stack.document().entities[0]?.params.mass).toBe(3);
    expect(stack.undoDepth()).toBe(1);
    stack.undo();
    expect(stack.document().entities[0]?.params.mass).toBe(1);
    stack.redo();
    expect(stack.document().entities[0]?.params.mass).toBe(3);

    const bad = stack.execute({ type: 'setParam', entityId: 'P', key: 'mass', value: 0 });
    expect(bad.ok).toBe(false);
    expect(stack.document().entities[0]?.params.mass).toBe(3);
    const badParam = stack.execute({
      type: 'setParam',
      entityId: 'P',
      key: 'mass',
      value: Number.POSITIVE_INFINITY,
    });
    expect(badParam.ok).toBe(false);
  });

  it('1,000 random commands keep IR valid and undo-all returns byte-identical initial doc', () => {
    const initial = docWith([createProjectileEntity('P'), createSpringMassEntity('S')]);
    const initialJson = canonicalJson(initial);
    const stack = new CommandStack(initial);
    const rng = createSimRng(12345);
    let nextId = 1;
    let executed = 0;
    while (executed < 1000) {
      const roll = rng.next();
      let cmd: SimCommand;
      if (roll < 0.25) {
        const id = `E${nextId}`;
        nextId += 1;
        cmd = {
          type: 'addEntity',
          entity: createProjectileEntity(id, { velocity: [rng.next() * 20, rng.next() * 20, 0] }),
        };
      } else if (roll < 0.45) {
        const entities = stack.document().entities;
        const victim = entities[Math.floor(rng.next() * entities.length)];
        cmd = { type: 'removeEntity', id: victim?.id ?? 'missing' };
      } else if (roll < 0.7) {
        const entities = stack.document().entities;
        const target = entities[Math.floor(rng.next() * entities.length)];
        const keys = ['mass', 'dragK', 'springK', 'damping'];
        const key = keys[Math.floor(rng.next() * keys.length)] ?? 'mass';
        const value =
          key === 'mass'
            ? 0.1 + rng.next() * 10
            : key === 'springK'
              ? 1 + rng.next() * 200
              : rng.next() * 2;
        cmd = { type: 'setParam', entityId: target?.id ?? 'missing', key, value };
      } else if (roll < 0.85) {
        const entities = stack.document().entities;
        const target = entities[Math.floor(rng.next() * entities.length)];
        cmd = {
          type: 'moveEntity',
          id: target?.id ?? 'missing',
          position: [rng.next() * 5, rng.next() * 5, 0],
        };
      } else {
        cmd = { type: 'setEnvironment', patch: { airDensity: 0.5 + rng.next() * 2 } };
      }
      const outcome = applyCommand(stack.document(), cmd);
      if (outcome.ok) {
        stack.execute(cmd);
        executed += 1;
      }
      expect(validateSceneDocument(stack.document()).valid).toBe(true);
      expect(stack.undoDepth()).toBeLessThanOrEqual(SIM_CONFIG.commands.maxStack);
      if (stack.undoDepth() >= SIM_CONFIG.commands.maxStack) {
        while (stack.canUndo()) {
          stack.undo();
        }
        expect(canonicalJson(stack.document())).toBe(initialJson);
      }
    }
    while (stack.canUndo()) {
      stack.undo();
    }
    expect(canonicalJson(stack.document())).toBe(initialJson);
  });
});

describe('Persistence: import guards, backup rotation, recovery', () => {
  class MemoryAdapter implements AutosaveAdapter {
    readonly data = new Map<string, string>();
    read(key: string): string | null {
      return this.data.get(key) ?? null;
    }
    write(key: string, value: string): void {
      this.data.set(key, value);
    }
    remove(key: string): void {
      this.data.delete(key);
    }
  }

  it('refuses oversized (>10MB) and >5,000-entity imports with human errors', () => {
    const huge = `{${' '.repeat(SIM_CONFIG.importGuards.maxBytes + 1)}}`;
    const tooLarge = importSceneJson(huge);
    expect(tooLarge.ok).toBe(false);
    expect(tooLarge.errors[0]?.code).toBe('too-large');

    const base = createDefaultSceneDocument();
    const entities = Array.from({ length: SIM_CONFIG.importGuards.maxEntities + 1 }, (_, i) => ({
      id: `E${i}`,
      kind: 'projectile',
      name: 'P',
      position: [0, 0, 0],
      velocity: [0, 0, 0],
      params: { mass: 1, dragK: 0 },
      appearance: { shape: 'sphere', size: [1, 1, 1], color: '#fff', materialId: 'glossy' },
    }));
    const many = importSceneJson(JSON.stringify({ ...base, entities }));
    expect(many.ok).toBe(false);
    expect(many.errors[0]?.code).toBe('too-many-entities');
  });

  it('recovers corrupt autosave primary from newest good backup and warns on newer-version files', () => {
    const adapter = new MemoryAdapter();
    const store = new AutosaveStore(adapter);
    const doc1 = docWith([createProjectileEntity('A')], { seed: 1 });
    const doc2 = { ...docWith([createProjectileEntity('B')], { seed: 2 }), name: 'Second' };
    store.save(doc1);
    store.save(doc2);
    adapter.write('autosave.1', '{"schemaVersion":1,truncated');
    const recovered = store.load();
    expect(recovered?.recoveredFrom).toBe('autosave.2');
    expect(recovered?.doc.name).toBe(doc1.name);

    const newer = importSceneJson(JSON.stringify({ ...doc2, schemaVersion: 3 }));
    expect(newer.ok).toBe(true);
    expect(newer.newerVersion).toBe(true);
    expect(newer.warnings.some((w) => w.code === 'newer-version')).toBe(true);

    const corrupt = importSceneJson('{not json');
    expect(corrupt.ok).toBe(false);
    expect(corrupt.errors[0]?.code).toBe('corrupt-json');
  });
});

describe('Probes, decimation, CSV, and performance budgets', () => {
  it('probe values match analytic projectile samples within 1e-9 and CSV has unit header', () => {
    const doc: SceneDocument = {
      ...docWith([createProjectileEntity('P', { position: [0, 0, 0], velocity: [10, 15, 0] })], {
        dtHz: 120,
      }),
      probes: [{ id: 'pr1', entityId: 'P', quantities: ['x', 'y', 'speed', 'ke', 'pe', 'energy'] }],
    };
    const engine = new SimulationEngine(doc);
    for (let i = 0; i < 120; i += 1) {
      engine.stepOnce();
    }
    const streamX = engine.probeManager().stream('P', 'x');
    const streamY = engine.probeManager().stream('P', 'y');
    expect(streamX?.count).toBe(120);
    const capacity = engine.probeManager().getCapacity();
    for (let i = 0; i < 120; i += 10) {
      const idx = (streamX?.head ?? 0 - 120 + i + capacity * 2) % capacity;
      const t = streamX?.times[idx] ?? 0;
      const expected = projectileAnalytic([0, 0, 0], [10, 15, 0], [0, -9.81, 0], t);
      expect(Math.abs((streamX?.values[idx] ?? 0) - expected[0])).toBeLessThan(1e-9);
      expect(Math.abs((streamY?.values[idx] ?? 0) - expected[1])).toBeLessThan(1e-9);
    }
    const csv = exportCsv(engine.probeManager(), doc.name, 1 / 120, 'rk4', 7);
    expect(csv.csv).toContain('t_s,entity_id,quantity,value');
    expect(csv.csv).toContain('# units: SI');
    expect(csv.csv).toContain('P,x,');
    expect(csv.csv.split('\n').length).toBeGreaterThan(100);
  });

  it('min/max decimation preserves narrow peaks', () => {
    const values = new Float64Array(100);
    values[80] = 100;
    values.fill(1, 0, 80);
    const decimated = decimateMinMax(values, 100, 0, 100, 10);
    expect(decimated.length).toBe(10);
    expect(Math.max(...decimated.map((b) => b.max))).toBe(100);
    const custom = new Float64Array(8);
    custom.set([0, 10, 0, 0, 0, 1, 0, -5]);
    const dd = decimateMinMax(custom, 8, 0, 8, 4);
    expect(dd[0]?.max).toBe(10);
    expect(dd[3]?.min).toBe(-5);
  });

  it('500 analytic entities step within 1.5 ms CPU and snapshot capture within 0.5 ms', () => {
    const entities = Array.from({ length: SIM_CONFIG.performance.benchEntities }, (_, i) =>
      createProjectileEntity(`P${i}`, { velocity: [5 + (i % 7), 10 + (i % 5), 0], dragK: 0.002 }),
    );
    const doc = docWith(entities, { dtHz: 120 });
    const solver = makeSolver(doc);
    for (let i = 0; i < 5; i += 1) {
      solver.step(1 / 120);
    }
    const start = performance.now();
    for (let i = 0; i < 100; i += 1) {
      solver.step(1 / 120);
    }
    const stepMs = (performance.now() - start) / 100;
    expect(stepMs).toBeLessThanOrEqual(SIM_CONFIG.performance.analytic500StepMsMax);

    const snapStart = performance.now();
    for (let i = 0; i < 20; i += 1) {
      solver.snapshot();
    }
    const snapshotMs = (performance.now() - snapStart) / 20;
    expect(snapshotMs).toBeLessThanOrEqual(SIM_CONFIG.performance.snapshotCaptureMsMax);
    expect(solver.snapshot().byteLength).toBe(entities.length * 13 * 8 + 16);
  });

  it('probe memory stays within the 8 MB budget', () => {
    const doc: SceneDocument = {
      ...docWith([createProjectileEntity('P'), createSpringMassEntity('S')]),
      probes: [
        { id: '1', entityId: 'P', quantities: ['x', 'y', 'speed', 'energy'] },
        { id: '2', entityId: 'S', quantities: ['x', 'speed', 'energy'] },
      ],
    };
    const manager = new ProbeManager(doc.entities);
    manager.configure(doc.probes);
    expect(manager.memoryBytes()).toBeLessThanOrEqual(SIM_CONFIG.probes.budgetBytes);
    expect(manager.getCapacity()).toBeLessThanOrEqual(SIM_CONFIG.probes.capacity);
  });

  it('state hash is deterministic and sensitive to stepIndex/quantized state', () => {
    const state = new Float64Array([1, 2, 3]);
    expect(hashState(state, 5)).toBe(hashState(state, 5));
    expect(hashState(state, 5)).not.toBe(hashState(state, 6));
    expect(hashState(state, 5)).toMatch(/^[0-9a-f]{16}$/);
  });
});
