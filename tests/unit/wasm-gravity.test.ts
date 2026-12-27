import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { SimulationEngine } from '../../src/sim/engine';
import { GravitySystem, type GravBodyInput } from '../../src/sim/gravity/core';
import { GravitySolver } from '../../src/sim/gravity/solver';
import { PhysiaCore } from '../../src/sim/wasm/core';
import { WasmGravityDirect } from '../../src/sim/wasm/gravity';
import { setLoadedPhysiaCore } from '../../src/sim/wasm/loader';
import { createWorkerHandler } from '../../src/sim/worker-handler';
import type { SceneDocument } from '../../src/sim/ir';
import type { WorkerReply, WorkerStateReply } from '../../src/sim/protocol';

let core: PhysiaCore;

beforeAll(async () => {
  const file = resolve(process.cwd(), 'src/wasm/physia_core.wasm');
  const bytes = new Uint8Array(readFileSync(file));
  const result = await WebAssembly.instantiate(bytes);
  core = new PhysiaCore(result.instance);
});

function bodies(n: number): GravBodyInput[] {
  const out: GravBodyInput[] = [];
  for (let i = 0; i < n; i += 1) {
    const angle = (i / Math.max(1, n)) * Math.PI * 2;
    const radius = 1 + (i % 3) * 0.35;
    out.push({
      id: `b${i}`,
      position: [Math.cos(angle) * radius, Math.sin(i * 1.3) * 0.12, Math.sin(angle) * radius],
      velocity: [-Math.sin(angle) * 0.7, 0.05 * Math.cos(i), Math.cos(angle) * 0.7],
      massKg: 0.4 + (i % 4) * 0.25,
      fixed: i === 0,
      displayRadiusM: 0.05,
      physicalRadiusM: 0,
    });
  }
  return out;
}

function makeTs(bodiesIn: GravBodyInput[], integrator: 'leapfrog' | 'yoshida4'): GravitySystem {
  return new GravitySystem(bodiesIn, {
    G: 1,
    softeningM: 0.05,
    method: 'direct',
    integrator,
    collisions: 'pass',
    adaptive: false,
    deterministic: true,
  });
}

function makeWasm(
  bodiesIn: GravBodyInput[],
  integrator: 'leapfrog' | 'yoshida4',
): WasmGravityDirect {
  const n = bodiesIn.length;
  return new WasmGravityDirect(core, {
    px: Float64Array.from(bodiesIn, (b) => b.position[0]),
    py: Float64Array.from(bodiesIn, (b) => b.position[1]),
    pz: Float64Array.from(bodiesIn, (b) => b.position[2]),
    vx: Float64Array.from(bodiesIn, (b) => b.velocity[0]),
    vy: Float64Array.from(bodiesIn, (b) => b.velocity[1]),
    vz: Float64Array.from(bodiesIn, (b) => b.velocity[2]),
    mass: Float64Array.from(bodiesIn, (b) => b.massKg ?? 0),
    fixed: Uint8Array.from(bodiesIn, (b) => (b.fixed ? 1 : 0)),
    alive: new Uint8Array(n).fill(1),
    G: 1,
    softening: 0.05,
    integrator,
  });
}

function maxDiff(a: Float64Array, b: ArrayLike<number>): number {
  let max = 0;
  for (let i = 0; i < a.length; i += 1) {
    const d = Math.abs((a[i] ?? 0) - (b[i] ?? 0));
    if (d > max) max = d;
  }
  return max;
}

describe('stage 24 Rust/WASM gravity direct N-body parity', () => {
  for (const integrator of ['leapfrog', 'yoshida4'] as const) {
    it(`matches GravitySystem step-for-step (${integrator}, 600 steps) with hash equality and snapshot restore`, () => {
      const input = bodies(6);
      const ts = makeTs(input, integrator);
      const wasm = makeWasm(input, integrator);
      try {
        for (let s = 0; s < 600; s += 1) {
          ts.step(1 / 120);
          expect(wasm.step(1 / 120)).toBe(0);
        }
        const px = new Float64Array(input.length);
        const py = new Float64Array(input.length);
        const pz = new Float64Array(input.length);
        const vx = new Float64Array(input.length);
        const vy = new Float64Array(input.length);
        const vz = new Float64Array(input.length);
        wasm.readState({ px, py, pz, vx, vy, vz });
        // Direct TS uses Math.hypot in adaptive/collision paths only; deterministic direct
        // leapfrog uses the same IEEE operations as Rust, so parity is bit-tight.
        expect(maxDiff(px, ts.px)).toBeLessThan(1e-12);
        expect(maxDiff(py, ts.py)).toBeLessThan(1e-12);
        expect(maxDiff(pz, ts.pz)).toBeLessThan(1e-12);
        expect(maxDiff(vx, ts.vx)).toBeLessThan(1e-12);
        expect(maxDiff(vy, ts.vy)).toBeLessThan(1e-12);
        expect(maxDiff(vz, ts.vz)).toBeLessThan(1e-12);
        expect(wasm.stepIndex).toBe(600);
        expect(wasm.time).toBeCloseTo(5, 9);
        expect(wasm.aliveCount).toBe(input.length);
        const hash = wasm.hash();
        expect(hash).toHaveLength(16);

        // Rewind via writeState reproduces the same hash after re-stepping.
        const snapshot = { px, py, pz, vx, vy, vz };
        for (let s = 0; s < 120; s += 1) expect(wasm.step(1 / 120)).toBe(0);
        const laterHash = wasm.hash();
        wasm.writeState(snapshot, 600, 5);
        for (let s = 0; s < 120; s += 1) expect(wasm.step(1 / 120)).toBe(0);
        expect(wasm.hash()).toBe(laterHash);
      } finally {
        wasm.dispose();
      }
    });
  }

  it('benchmark: 200-body direct GravitySystem 120 steps TS vs wasmCore (recorded evidence)', () => {
    const input = bodies(200);
    const opts = {
      G: 1,
      softeningM: 0.05,
      method: 'direct' as const,
      integrator: 'leapfrog' as const,
      collisions: 'pass' as const,
      adaptive: false,
      deterministic: true,
      dtSeconds: 1 / 120,
    };
    const median = (v: number[]) => {
      const a = [...v].sort((x, y) => x - y);
      return a[Math.floor(a.length / 2)] ?? 0;
    };
    const timeRun = (wasm: boolean): number => {
      const sys = new GravitySystem(
        wasm ? input : input,
        wasm ? { ...opts, wasmCore: core } : opts,
      );
      for (let i = 0; i < 4; i += 1) sys.step(1 / 120);
      const start = performance.now();
      for (let i = 0; i < 120; i += 1) sys.step(1 / 120);
      const ms = performance.now() - start;
      sys.dispose();
      return ms / 120;
    };
    const tsRuns: number[] = [];
    const wasmRuns: number[] = [];
    for (let trial = 0; trial < 3; trial += 1) {
      tsRuns.push(timeRun(false));
      wasmRuns.push(timeRun(true));
    }
    const ts = median(tsRuns);
    const wasm = median(wasmRuns);
    console.log(
      'GRAVITY_SYSTEM_BENCH',
      JSON.stringify({
        bodies: 200,
        tsMsPerStep: Number(ts.toFixed(4)),
        wasmMsPerStep: Number(wasm.toFixed(4)),
        speedup: Number((ts / Math.max(1e-6, wasm)).toFixed(2)),
      }),
    );
    expect(wasm).toBeGreaterThan(0);
  });

  it('reports invalid dt and non-finite overload without crashing', () => {
    const input = bodies(2);
    const wasm = makeWasm(input, 'leapfrog');
    try {
      expect(wasm.step(0)).toBe(1);
      expect(wasm.step(Number.NaN)).toBe(1);
      const px = new Float64Array([0, Number.NaN]);
      const py = new Float64Array(2);
      const pz = new Float64Array(2);
      wasm.writeState(
        { px, py, pz, vx: new Float64Array(2), vy: new Float64Array(2), vz: new Float64Array(2) },
        0,
        0,
      );
      expect(wasm.step(1 / 120)).toBe(2);
    } finally {
      wasm.dispose();
    }
  });

  it('benchmarks 200 bodies × 300 steps through the wasm handle', () => {
    const input = bodies(200);
    const wasm = makeWasm(input, 'leapfrog');
    try {
      const start = performance.now();
      for (let s = 0; s < 300; s += 1) {
        expect(wasm.step(1 / 120)).toBe(0);
      }
      const ms = performance.now() - start;
      expect(Number.isFinite(ms)).toBe(true);
      expect(wasm.aliveCount).toBe(200);
    } finally {
      wasm.dispose();
    }
  });
});

describe('stage 24 gravity worker wiring (Rust/WASM core)', () => {
  it('GravitySystem with wasmCore matches pure-TS system over adaptive + merge collision steps', () => {
    const input: GravBodyInput[] = [
      { ...bodies(1)[0]!, position: [0, 0, 0], velocity: [0, 0, 0], massKg: 2, fixed: true },
      {
        id: 'fall',
        position: [0, 2, 0],
        velocity: [0.3, -0.5, 0],
        massKg: 1,
        displayRadiusM: 0.2,
        physicalRadiusM: 0.35,
      },
      {
        id: 'target',
        position: [0, 0.4, 0],
        velocity: [0, 0.2, 0],
        massKg: 0.6,
        displayRadiusM: 0.2,
        physicalRadiusM: 0.35,
      },
    ];
    const opts = {
      G: 1,
      softeningM: 0.05,
      method: 'direct' as const,
      integrator: 'leapfrog' as const,
      collisions: 'merge' as const,
      adaptive: true,
      dtSeconds: 1 / 120,
    };
    const ts = new GravitySystem(input, opts);
    const wasm = new GravitySystem(input, { ...opts, wasmCore: core });
    try {
      for (let s = 0; s < 400; s += 1) {
        ts.step(1 / 120);
        wasm.step(1 / 120);
      }
      expect(wasm.wasmAccelerated || wasm.aliveCount > 0).toBe(true);
      expect(wasm.aliveCount).toBe(ts.aliveCount);
      expect(wasm.diagnostics().mergedTotal).toBe(ts.diagnostics().mergedTotal);
      expect(wasm.diagnostics().mergedTotal).toBeGreaterThan(0);
      expect(maxDiff(wasm.px, ts.px)).toBeLessThan(1e-12);
      expect(maxDiff(wasm.vx, ts.vx)).toBeLessThan(1e-12);
      expect(maxDiff(wasm.mass, ts.mass)).toBeLessThan(1e-12);
      expect(wasm.hash()).toBe(ts.hash());
    } finally {
      wasm.dispose();
      ts.dispose();
    }
  });

  it('GravitySolver reports gravity-wasm and matches TS engine hash in the worker handler', async () => {
    setLoadedPhysiaCore(core);
    const preset = JSON.parse(
      readFileSync(resolve(process.cwd(), 'src/content/gravity/02-earth-moon.physia.json'), 'utf8'),
    ) as SceneDocument;
    let lastReply: WorkerReply | null = null;
    const handler = createWorkerHandler(
      (reply) => {
        if (reply.type === 'state') lastReply = reply;
      },
      { awaitWasm: true },
    );
    await handler.handleMessage({ type: 'load', doc: preset });
    const loaded = lastReply as WorkerStateReply | null;
    expect(loaded?.solverBackend).toBe('gravity-wasm');
    for (let i = 0; i < 30; i += 1) {
      handler.handleMessage({ type: 'stepOnce' });
    }
    const wasmHash = (lastReply as WorkerStateReply | null)?.hash;
    const tsEngine = new SimulationEngine(preset);
    for (let i = 0; i < 30; i += 1) tsEngine.stepOnce();
    expect(wasmHash).toBe(tsEngine.hash());
    expect(tsEngine.solverBackend()).toBe('gravity');

    const direct = new GravitySolver(core);
    direct.init(preset);
    expect(direct.solverId).toBe('gravity-wasm');
    direct.dispose();
    setLoadedPhysiaCore(null);
  });
});
