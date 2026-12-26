import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { SIM_CONFIG } from '../../src/config/sim';
import { hashState, hashText } from '../../src/sim/hash';
import {
  createDefaultSceneDocument,
  createProjectileEntity,
  createSpringMassEntity,
} from '../../src/sim/ir';
import { createSimRng } from '../../src/sim/rng';
import { AnalyticSolver, STATE_STRIDE } from '../../src/sim/solvers';
import { WasmAnalyticSolver } from '../../src/sim/wasm/analytic-solver';
import { PhysiaCore } from '../../src/sim/wasm/core';
import { setLoadedPhysiaCore } from '../../src/sim/wasm/loader';
import { createWorkerHandler } from '../../src/sim/worker-handler';
import type { SceneDocument } from '../../src/sim/ir';
import type { WorkerReply, WorkerStateReply } from '../../src/sim/protocol';

let core: PhysiaCore;
let wasmBytes: Uint8Array;

beforeAll(async () => {
  const file = resolve(process.cwd(), 'src/wasm/physia_core.wasm');
  wasmBytes = new Uint8Array(readFileSync(file));
  const result = await WebAssembly.instantiate(wasmBytes);
  core = new PhysiaCore(result.instance);
});

function docWith(
  entities: SceneDocument['entities'],
  environment?: Partial<SceneDocument['environment']>,
): SceneDocument {
  const base = createDefaultSceneDocument();
  return {
    ...base,
    entities,
    environment: { ...base.environment, ...environment },
  };
}

function maxAbsDiff(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let max = 0;
  for (let i = 0; i < a.length; i += 1) {
    const diff = Math.abs((a[i] ?? 0) - (b[i] ?? 0));
    if (diff > max) max = diff;
  }
  return max;
}

describe('Rust/WASM core: deterministic primitives parity', () => {
  it('mulberry32 RNG matches the TS core bit-for-bit', () => {
    for (const seed of [0, 1, 42, 0xffffffff, 123456789, 0x9e3779b9]) {
      const ts = createSimRng(seed);
      let state = seed;
      for (let i = 0; i < 250; i += 1) {
        const tsValue = ts.next();
        const wasm = core.rngNext(state);
        state = wasm.state;
        expect(wasm.value).toBe(tsValue);
        expect(state).toBe(ts.state());
      }
    }
  });

  it('FNV-1a 64-bit export hashText matches the TS core for fa/en/emoji/empty strings', () => {
    const samples = [
      '',
      'Physia',
      'سلام فیزیک',
      'مختصات — تابع',
      'a\\u0000b',
      '👩‍🔬 physics 2π',
      '{"z":1,"a":[0.1,0.2,0.3]}',
    ];
    for (const text of samples) {
      expect(core.hashText(text)).toBe(hashText(text));
    }
  });

  it('FNV-1a 64-bit quantized state hash matches TS for seeded random and adversarial values', () => {
    const rng = createSimRng(20261226);
    const lengths = [0, 1, 13, 39, 65];
    for (const len of lengths) {
      for (let trial = 0; trial < 12; trial += 1) {
        const values = new Float64Array(len);
        for (let i = 0; i < len; i += 1) {
          const scale = 10 ** Math.floor(rng.next() * 12 - 6);
          values[i] = (rng.next() * 2 - 1) * scale;
        }
        const step = Math.floor(rng.next() * 5000);
        expect(core.hashState(values, step)).toBe(hashState(values, step));
      }
    }
    const adversarial = new Float64Array([
      0,
      -0,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
      -0.5e-9,
      0.5e-9,
      -1.5,
      1e-9,
      -1e-9,
      1e12,
      -1e12,
      1e300,
      -1e300,
      Number.MAX_VALUE,
      Number.MIN_VALUE,
    ]);
    for (const step of [0, -1, 1234.5678, 1e9]) {
      expect(core.hashState(adversarial, step)).toBe(hashState(adversarial, step));
    }
  });

  it('fixed-step accumulator clamps and retains remainder', () => {
    const result = core.accumulateFixed(0, 0.25, 1 / 120, 8);
    expect(result.steps).toBe(8);
    expect(result.acc).toBeCloseTo(0.25 - 8 / 120, 12);
    const none = core.accumulateFixed(0, 0, 1 / 120, 8);
    expect(none).toEqual({ acc: 0, steps: 0 });
    const warned = core.accumulateFixed(0, Number.NaN, 1 / 120, 8);
    expect(warned).toEqual({ acc: 0, steps: 0 });
  });
});

describe('Rust/WASM core: analytic solver parity with TS AnalyticSolver', () => {
  const scenarios: {
    readonly name: string;
    readonly doc: SceneDocument;
    readonly steps: number;
  }[] = [
    {
      name: 'projectile RK4 with drag and gravity',
      doc: docWith([
        createProjectileEntity('P1', {
          position: [0, 2, -1],
          velocity: [18, 22, 3],
          mass: 2.5,
          dragK: 0.35,
        }),
      ]),
      steps: 2400,
    },
    {
      name: 'spring semi-implicit Euler damped',
      doc: docWith([
        createSpringMassEntity('S1', {
          position: [2, 1, 0.5],
          velocity: [-1.5, 0, 0],
          mass: 1.2,
          springK: 85,
          damping: 0.4,
          restX: 0.25,
        }),
      ]),
      steps: 2400,
    },
    {
      name: 'spring RK4 + inert + projectile mixed sorted ids',
      doc: docWith(
        [
          createSpringMassEntity('S2', {
            mass: 0.7,
            springK: 42,
            damping: 0.1,
            restX: -0.5,
            velocity: [1, 0, 0],
          }),
          createProjectileEntity('P0', { velocity: [-7, 9, 2], mass: 0.8, dragK: 0.2 }),
          {
            ...createProjectileEntity('Z9'),
            kind: 'projectile',
            params: { mass: 1, dragK: 0 },
          },
        ],
        { integrator: 'rk4', gravity: [0.15, -9.81, -0.25], seed: 77 },
      ),
      steps: 2400,
    },
  ];

  it.each(scenarios)('$name: hash equality and ≤1e-12 state parity', ({ doc, steps }) => {
    const ts = new AnalyticSolver();
    ts.init(doc);
    const wasm = new WasmAnalyticSolver(core);
    wasm.init(doc);
    const n = doc.entities.length * STATE_STRIDE;
    const tsState = new Float64Array(n);
    const wasmState = new Float64Array(n);
    const tsPrev = new Float64Array(n);
    const wasmPrev = new Float64Array(n);
    const dt = 1 / doc.environment.dtHz;
    let maxDiff = 0;
    for (let i = 0; i < steps; i += 1) {
      const tsEvents = ts.step(dt);
      const wasmEvents = wasm.step(dt);
      expect(wasmEvents.nonFinite).toEqual(tsEvents.nonFinite);
      if ((i + 1) % 60 === 0 || i === steps - 1) {
        expect(wasm.hash()).toBe(ts.hash());
        expect(wasm.stepIndexNow()).toBe(ts.stepIndexNow());
        expect(wasm.rngState()).toBe(ts.rngState());
        ts.readState(tsState);
        wasm.readState(wasmState);
        maxDiff = Math.max(maxDiff, maxAbsDiff(tsState, wasmState));
        ts.readPreviousState(tsPrev);
        wasm.readPreviousState(wasmPrev);
        maxDiff = Math.max(maxDiff, maxAbsDiff(tsPrev, wasmPrev));
      }
    }
    expect(maxDiff).toBeLessThanOrEqual(1e-12);
    expect(wasm.hash()).toBe(ts.hash());
  });

  it('snapshot bytes match TS format and restore continues identically', () => {
    const doc = docWith([
      createProjectileEntity('P1', { velocity: [12, 19, -2], dragK: 0.25 }),
      createSpringMassEntity('S1', { springK: 60, damping: 0.2 }),
    ]);
    const ts = new AnalyticSolver();
    ts.init(doc);
    const wasm = new WasmAnalyticSolver(core);
    wasm.init(doc);
    const dt = 1 / 120;
    for (let i = 0; i < 600; i += 1) {
      ts.step(dt);
      wasm.step(dt);
    }
    const tsSnap = ts.snapshot();
    const wasmSnap = wasm.snapshot();
    expect(wasmSnap.byteLength).toBe(tsSnap.byteLength);
    expect(Array.from(wasmSnap)).toEqual(Array.from(tsSnap));

    const restoredTs = new AnalyticSolver();
    restoredTs.init(doc);
    restoredTs.restore(tsSnap);
    const restoredWasm = new WasmAnalyticSolver(core);
    restoredWasm.init(doc);
    restoredWasm.restore(wasmSnap);
    expect(restoredWasm.hash()).toBe(restoredTs.hash());
    for (let i = 0; i < 300; i += 1) {
      restoredTs.step(dt);
      restoredWasm.step(dt);
    }
    expect(restoredWasm.hash()).toBe(restoredTs.hash());
    restoredTs.dispose();
    restoredWasm.dispose();
  });

  it('updateDocument same-order params preserve state; reorder remaps like TS', () => {
    const doc = docWith([
      createProjectileEntity('P1', { velocity: [8, 12, 0] }),
      createSpringMassEntity('S1', { springK: 30 }),
    ]);
    const ts = new AnalyticSolver();
    ts.init(doc);
    const wasm = new WasmAnalyticSolver(core);
    wasm.init(doc);
    const dt = 1 / 120;
    for (let i = 0; i < 240; i += 1) {
      ts.step(dt);
      wasm.step(dt);
    }
    const sameDoc: SceneDocument = {
      ...doc,
      entities: doc.entities.map((entity) =>
        entity.id === 'P1' ? { ...entity, params: { ...entity.params, dragK: 0.4 } } : entity,
      ),
    };
    ts.updateDocument(sameDoc);
    wasm.updateDocument(sameDoc);
    for (let i = 0; i < 240; i += 1) {
      ts.step(dt);
      wasm.step(dt);
    }
    expect(wasm.hash()).toBe(ts.hash());

    const reordered: SceneDocument = {
      ...sameDoc,
      entities: [
        createSpringMassEntity('S1', { springK: 55, position: [3, 2, 0] }),
        ...sameDoc.entities.filter((entity) => entity.id === 'P1'),
        createProjectileEntity('P2', { velocity: [-4, 6, 1] }),
      ],
    };
    ts.updateDocument(reordered);
    wasm.updateDocument(reordered);
    for (let i = 0; i < 240; i += 1) {
      ts.step(dt);
      wasm.step(dt);
    }
    expect(wasm.hash()).toBe(ts.hash());
    ts.dispose();
    wasm.dispose();
  });

  it('adversarial NaN/infinity inputs freeze identically and never leak NaN', () => {
    const doc = docWith([
      createProjectileEntity('BOOM', {
        position: [0, 0, 0],
        velocity: [1e200, 1e200, 1e200],
        mass: 0.01,
        dragK: 1e160,
      }),
    ]);
    const ts = new AnalyticSolver();
    ts.init(doc);
    const wasm = new WasmAnalyticSolver(core);
    wasm.init(doc);
    const dt = 1 / 120;
    let tsFrozen: string[] = [];
    let wasmFrozen: string[] = [];
    for (let i = 0; i < 30; i += 1) {
      tsFrozen = tsFrozen.concat(ts.step(dt).nonFinite);
      wasmFrozen = wasmFrozen.concat(wasm.step(dt).nonFinite);
    }
    expect(wasmFrozen).toEqual(tsFrozen);
    expect(wasmFrozen).toContain('BOOM');
    const state = new Float64Array(STATE_STRIDE);
    wasm.readState(state);
    expect([...state].every((value) => Number.isFinite(value))).toBe(true);
    expect(wasm.hash()).toBe(ts.hash());
    ts.dispose();
    wasm.dispose();
  });

  it('10,000 steps ×3 independent contexts produce the same hash (deterministic)', () => {
    const doc = docWith(
      [
        createProjectileEntity('P1', { velocity: [14, 21, -3], mass: 1.3, dragK: 0.22 }),
        createSpringMassEntity('S1', { springK: 48, damping: 0.15, restX: 0.1 }),
      ],
      { seed: 99 },
    );
    const dt = 1 / 120;
    const hashes: string[] = [];
    for (let context = 0; context < 3; context += 1) {
      const solver = new WasmAnalyticSolver(core);
      solver.init(doc);
      for (let i = 0; i < 10_000; i += 1) {
        solver.step(dt);
      }
      hashes.push(solver.hash());
      solver.dispose();
    }
    expect(new Set(hashes).size).toBe(1);
    const ts = new AnalyticSolver();
    ts.init(doc);
    for (let i = 0; i < 10_000; i += 1) {
      ts.step(dt);
    }
    expect(hashes[0]).toBe(ts.hash());
  });

  it('worker handler with awaitWasm selects analytic-wasm and matches TS hash', async () => {
    setLoadedPhysiaCore(core);
    const doc = docWith([createProjectileEntity('P1', { velocity: [9, 13, 0] })]);
    let lastReply: WorkerReply | null = null;
    const handler = createWorkerHandler(
      (reply) => {
        if (reply.type === 'state') lastReply = reply;
      },
      { awaitWasm: true },
    );
    await handler.handleMessage({ type: 'load', doc });
    const loaded = lastReply as WorkerStateReply | null;
    expect(loaded?.solverBackend).toBe('analytic-wasm');
    for (let i = 0; i < 60; i += 1) {
      handler.handleMessage({ type: 'stepOnce' });
    }
    const ts = new AnalyticSolver();
    ts.init(doc);
    for (let i = 0; i < 60; i += 1) {
      ts.step(1 / doc.environment.dtHz);
    }
    const final = lastReply as WorkerStateReply | null;
    expect(final?.hash).toBe(ts.hash());
    setLoadedPhysiaCore(null);
  });

  it('benchmark: 500 bodies × 300 steps TS vs WASM (recorded evidence)', () => {
    const entities: SceneDocument['entities'] = [];
    for (let i = 0; i < 250; i += 1) {
      entities.push(
        createProjectileEntity(`P${String(i).padStart(4, '0')}`, {
          velocity: [5 + i * 0.01, 12, -2],
          dragK: 0.05,
        }),
      );
      entities.push(
        createSpringMassEntity(`S${String(i).padStart(4, '0')}`, {
          springK: 30 + (i % 40),
          damping: 0.1,
          velocity: [0.5, 0, 0],
        }),
      );
    }
    const doc = docWith(entities);
    const dt = 1 / SIM_CONFIG.defaults.dtHz;
    const steps = 300;

    const median = (values: number[]): number => {
      const sorted = [...values].sort((a, b) => a - b);
      return sorted[Math.floor(sorted.length / 2)] ?? 0;
    };
    const tsRuns: number[] = [];
    const wasmRuns: number[] = [];
    let wasmHash = '';
    let tsHash = '';
    for (let trial = 0; trial < 3; trial += 1) {
      const ts = new AnalyticSolver();
      ts.init(doc);
      const tsStart = performance.now();
      for (let i = 0; i < steps; i += 1) ts.step(dt);
      tsRuns.push((performance.now() - tsStart) / steps);
      tsHash = ts.hash();
      ts.dispose();

      const wasm = new WasmAnalyticSolver(core);
      wasm.init(doc);
      const wasmStart = performance.now();
      for (let i = 0; i < steps; i += 1) wasm.step(dt);
      wasmRuns.push((performance.now() - wasmStart) / steps);
      wasmHash = wasm.hash();
      wasm.dispose();
    }
    expect(wasmHash).toBe(tsHash);
    const tsPerStep = median(tsRuns);
    const wasmPerStep = median(wasmRuns);
    console.log(
      `WASM_BENCH ${JSON.stringify({
        bodies: 500,
        steps,
        tsMsPerStep: Number(tsPerStep.toFixed(5)),
        wasmMsPerStep: Number(wasmPerStep.toFixed(5)),
        speedup: Number((tsPerStep / Math.max(wasmPerStep, 1e-9)).toFixed(2)),
        wasmRawKb: Number((wasmBytes.byteLength / 1024).toFixed(2)),
      })}`,
    );
    expect(wasmPerStep).toBeLessThan(5);
  });
});
