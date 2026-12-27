import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { SimulationEngine } from '../../src/sim/engine';
import { FluidSolver } from '../../src/sim/fluids/solver';
import { SphSystem, type SphOptions } from '../../src/sim/fluids/sph';
import { PhysiaCore } from '../../src/sim/wasm/core';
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

function maxDiff(a: Float32Array, b: Float32Array, n: number): number {
  let max = 0;
  for (let i = 0; i < n; i += 1) {
    const d = Math.abs((a[i] ?? 0) - (b[i] ?? 0));
    if (d > max) max = d;
  }
  return max;
}

function compareSystems(ts: SphSystem, wasm: SphSystem, steps: number): void {
  for (let s = 0; s < steps; s += 1) {
    ts.step(1 / 120, { maxSubsteps: 4 });
    wasm.step(1 / 120, { maxSubsteps: 4 });
  }
  const n = ts.count;
  expect(wasm.count).toBe(n);
  expect(maxDiff(wasm.px, ts.px, n)).toBeLessThan(1e-5);
  expect(maxDiff(wasm.py, ts.py, n)).toBeLessThan(1e-5);
  expect(maxDiff(wasm.vx, ts.vx, n)).toBeLessThan(1e-5);
  expect(maxDiff(wasm.vy, ts.vy, n)).toBeLessThan(1e-5);
  expect(maxDiff(wasm.rho, ts.rho, n)).toBeLessThan(1e-2);
  expect(maxDiff(wasm.pressure, ts.pressure, n)).toBeLessThan(5);
  expect(wasm.hash()).toBe(ts.hash());
}

describe('stage 24 Rust/WASM WCSPH fluids hot-loop parity', () => {
  it('matches SphSystem step-for-step on a dam-break style tank', () => {
    const opts: SphOptions = {
      tankWidth: 0.4,
      tankHeight: 0.5,
      fillHeight: 0.25,
      spacingM: 0.05,
      c0: 20,
      alpha: 0.35,
      xsph: 0.05,
      surfaceTension: 0.02,
      maxParticles: 900,
      maxSubsteps: 4,
      seed: 3,
    };
    const ts = new SphSystem(opts);
    const wasm = new SphSystem({ ...opts, wasmCore: core });
    try {
      expect(wasm.wasmAccelerated).toBe(true);
      compareSystems(ts, wasm, 12);
    } finally {
      wasm.dispose();
    }
  });

  it('matches SphSystem with coupled float/sink bodies (buoyancy + body forces)', () => {
    const opts: SphOptions = {
      tankWidth: 0.5,
      tankHeight: 0.7,
      fillHeight: 0.4,
      spacingM: 0.06,
      c0: 20,
      alpha: 0.2,
      xsph: 0.03,
      maxParticles: 1200,
      maxSubsteps: 6,
      seed: 5,
    };
    const setup = (sys: SphSystem) => {
      sys.addBody({ id: 'wood', x: 0.25, y: 0.5, width: 0.18, height: 0.18, density: 600 });
      sys.addBody({ id: 'steel', x: 0.15, y: 0.55, width: 0.12, height: 0.12, density: 7800 });
    };
    const ts = new SphSystem(opts);
    setup(ts);
    const wasm = new SphSystem({ ...opts, wasmCore: core });
    setup(wasm);
    try {
      compareSystems(ts, wasm, 10);
      const tsBodies = ts.diagnostics().bodies;
      const wasmBodies = wasm.diagnostics().bodies;
      for (let b = 0; b < tsBodies.length; b += 1) {
        expect(Math.abs((wasmBodies[b]?.y ?? 0) - (tsBodies[b]?.y ?? 0))).toBeLessThan(1e-5);
        expect(
          Math.abs((wasmBodies[b]?.buoyancyN ?? 0) - (tsBodies[b]?.buoyancyN ?? 0)),
        ).toBeLessThan(5);
      }
    } finally {
      wasm.dispose();
    }
  });

  it('benchmark: 600-particle SPH 12 steps TS vs WASM (recorded evidence)', () => {
    const opts: SphOptions = {
      tankWidth: 0.6,
      tankHeight: 0.8,
      fillHeight: 0.4,
      spacingM: 0.03,
      c0: 20,
      alpha: 0.3,
      xsph: 0.05,
      maxParticles: 1800,
      maxSubsteps: 2,
      seed: 7,
    };
    const median = (v: number[]) => {
      const a = [...v].sort((x, y) => x - y);
      return a[Math.floor(a.length / 2)] ?? 0;
    };
    const timeRun = (withWasm: boolean): number => {
      const sys = new SphSystem(withWasm ? { ...opts, wasmCore: core } : opts);
      for (let i = 0; i < 3; i += 1) sys.step(1 / 120, { maxSubsteps: 2 });
      const start = performance.now();
      for (let i = 0; i < 12; i += 1) sys.step(1 / 120, { maxSubsteps: 2 });
      const ms = performance.now() - start;
      sys.dispose();
      return ms / 12;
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
      'SPH_WASM_BENCH',
      JSON.stringify({
        particles: 600,
        tsMsPerStep: Number(ts.toFixed(3)),
        wasmMsPerStep: Number(wasm.toFixed(3)),
        speedup: Number((ts / Math.max(1e-6, wasm)).toFixed(2)),
      }),
    );
    expect(wasm).toBeGreaterThan(0);
  });

  it('worker handler awaitWasm selects fluid-wasm and matches TS engine hash', async () => {
    setLoadedPhysiaCore(core);
    const preset = JSON.parse(
      readFileSync(resolve(process.cwd(), 'src/content/fluids/03-archimedes.physia.json'), 'utf8'),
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
    expect(loaded?.solverBackend).toBe('fluid-wasm');
    for (let i = 0; i < 4; i += 1) handler.handleMessage({ type: 'stepOnce' });
    const wasmHash = (lastReply as WorkerStateReply | null)?.hash;
    const tsEngine = new SimulationEngine(preset);
    for (let i = 0; i < 4; i += 1) tsEngine.stepOnce();
    expect(wasmHash).toBe(tsEngine.hash());
    expect(tsEngine.solverBackend()).toBe('fluid');

    const direct = new FluidSolver(core);
    direct.init(preset);
    expect(direct.solverId).toBe('fluid-wasm');
    direct.dispose();
    setLoadedPhysiaCore(null);
  });
});
