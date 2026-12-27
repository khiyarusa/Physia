import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { SimulationEngine } from '../../src/sim/engine';
import { PhysiaCore } from '../../src/sim/wasm/core';
import { setLoadedPhysiaCore } from '../../src/sim/wasm/loader';
import { WaveSolver } from '../../src/sim/waves/solver';
import { WaveTank } from '../../src/sim/waves/wave-tank';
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

function maxDiff(a: Float32Array, b: Float32Array): number {
  let max = 0;
  for (let i = 0; i < a.length; i += 1) {
    const d = Math.abs((a[i] ?? 0) - (b[i] ?? 0));
    if (d > max) max = d;
  }
  return max;
}

const tankOptions = {
  gridSize: 96,
  sizeM: 4,
  waveSpeedMps: 0.4,
  damping: 0.015,
  absorbing: true,
  reflective: false,
  maxSubsteps: 4,
  seed: 5,
  sources: [
    {
      id: 'a',
      kind: 'point' as const,
      xM: 0.8,
      yM: 1.68,
      frequencyHz: 2.0,
      amplitude: 0.09,
      phaseRad: 0,
    },
    {
      id: 'b',
      kind: 'point' as const,
      xM: 0.8,
      yM: 2.32,
      frequencyHz: 1.0,
      amplitude: 0.06,
      phaseRad: 0.4,
    },
  ],
  barriers: [{ xM: 1.4, slitCount: 2, slitWidthM: 0.3, slitSpacingM: 0.8 }],
};

describe('stage 25 Rust/WASM wave-tank kernel parity', () => {
  it('matches TS WaveTank step-for-step including Mur edges, sources, barriers and lock-in average', () => {
    const ts = new WaveTank(tankOptions);
    const wasm = new WaveTank({ ...tankOptions, wasmCore: core });
    try {
      expect(wasm.wasmAccelerated).toBe(true);
      ts.pulse(1.0, 2.0, 0.2, 0.25);
      wasm.pulse(1.0, 2.0, 0.2, 0.25);
      for (let i = 0; i < 25; i += 1) {
        ts.step(1 / 120, { maxSubsteps: 4 });
        wasm.step(1 / 120, { maxSubsteps: 4 });
      }
      expect(maxDiff(wasm.currentEta, ts.currentEta)).toBeLessThan(1e-6);
      expect(maxDiff(wasm.prevEta, ts.prevEta)).toBeLessThan(1e-6);
      expect(maxDiff(wasm.avgIntensity, ts.avgIntensity)).toBeLessThan(1e-5);
      expect(wasm.hash()).toBe(ts.hash());
      expect(wasm.timeSec).toBeCloseTo(ts.timeSec, 12);
    } finally {
      wasm.dispose();
    }
  });

  it('publishes the lock-in demodulated average across real-time outer steps', () => {
    // Regression: the guided interference flow steps at frame dt (1/60 s) with
    // 5 Hz sources; avg_count must persist across outer step calls so the
    // lock-in average publishes after one full source period (12 substeps).
    const opts = {
      gridSize: 96,
      sizeM: 4,
      waveSpeedMps: 0.4,
      damping: 0.015,
      absorbing: true,
      reflective: false,
      maxSubsteps: 4,
      seed: 5,
      sources: [
        {
          id: 'a',
          kind: 'point' as const,
          xM: 0.8,
          yM: 1.68,
          frequencyHz: 5.0,
          amplitude: 0.09,
          phaseRad: 0,
        },
      ],
    };
    const ts = new WaveTank(opts);
    const wasm = new WaveTank({ ...opts, wasmCore: core });
    try {
      for (let i = 0; i < 40; i += 1) {
        ts.step(1 / 60, { maxSubsteps: 4 });
        wasm.step(1 / 60, { maxSubsteps: 4 });
      }
      const tsMax = Math.max(...ts.avgIntensity);
      expect(tsMax).toBeGreaterThan(0);
      expect(maxDiff(wasm.currentEta, ts.currentEta)).toBeLessThan(1e-6);
      expect(maxDiff(wasm.avgIntensity, ts.avgIntensity)).toBeLessThan(1e-5);
    } finally {
      wasm.dispose();
    }
  });

  it('reflective walls + barrier changes + snapshot restore parity', () => {
    const opts = { ...tankOptions, reflective: true, absorbing: false, barriers: [] };
    const ts = new WaveTank(opts);
    const wasm = new WaveTank({ ...opts, wasmCore: core });
    try {
      for (let i = 0; i < 6; i += 1) {
        ts.step(1 / 120, { maxSubsteps: 4 });
        wasm.step(1 / 120, { maxSubsteps: 4 });
      }
      const snap = wasm.snapshot();
      for (let i = 0; i < 6; i += 1) {
        ts.step(1 / 120, { maxSubsteps: 4 });
        wasm.step(1 / 120, { maxSubsteps: 4 });
      }
      const laterHash = ts.hash();
      const laterWasm = wasm.hash();
      expect(laterWasm).toBe(laterHash);
      wasm.restore(snap);
      ts.restore(snap);
      for (let i = 0; i < 6; i += 1) {
        ts.step(1 / 120, { maxSubsteps: 4 });
        wasm.step(1 / 120, { maxSubsteps: 4 });
      }
      expect(wasm.hash()).toBe(laterWasm);
      expect(maxDiff(wasm.currentEta, ts.currentEta)).toBeLessThan(1e-6);
      // barrier update resyncs mask in WASM path
      const barrier = [{ xM: 2.0, slitCount: 1, slitWidthM: 0.4, slitSpacingM: 0 }];
      ts.setBarriers(barrier);
      wasm.setBarriers(barrier);
      for (let i = 0; i < 4; i += 1) {
        ts.step(1 / 120, { maxSubsteps: 4 });
        wasm.step(1 / 120, { maxSubsteps: 4 });
      }
      expect(maxDiff(wasm.currentEta, ts.currentEta)).toBeLessThan(1e-6);
    } finally {
      wasm.dispose();
    }
  });

  it('worker handler awaitWasm selects wave-wasm and matches TS engine hash', async () => {
    setLoadedPhysiaCore(core);
    const preset = JSON.parse(
      readFileSync(resolve(process.cwd(), 'src/content/waves/01-two-pebbles.physia.json'), 'utf8'),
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
    expect(loaded?.solverBackend).toBe('wave-wasm');
    for (let i = 0; i < 2; i += 1) handler.handleMessage({ type: 'stepOnce' });
    const wasmHash = (lastReply as WorkerStateReply | null)?.hash;
    const tsEngine = new SimulationEngine(preset);
    for (let i = 0; i < 2; i += 1) tsEngine.stepOnce();
    expect(wasmHash).toBe(tsEngine.hash());
    expect(tsEngine.solverBackend()).toBe('waves');
    const direct = new WaveSolver(core);
    direct.init(preset);
    expect(direct.solverId).toBe('wave-wasm');
    direct.dispose();
    setLoadedPhysiaCore(null);
  });

  it('benchmark: 256² ripple tank 20 steps TS vs WASM (recorded evidence)', () => {
    const opts = {
      gridSize: 256,
      sizeM: 4,
      waveSpeedMps: 0.4,
      damping: 0.015,
      absorbing: true,
      reflective: false,
      maxSubsteps: 1,
      seed: 5,
      sources: [
        {
          id: 'a',
          kind: 'point' as const,
          xM: 0.8,
          yM: 1.68,
          frequencyHz: 2.0,
          amplitude: 0.09,
          phaseRad: 0,
        },
        {
          id: 'b',
          kind: 'point' as const,
          xM: 0.8,
          yM: 2.32,
          frequencyHz: 2.0,
          amplitude: 0.09,
          phaseRad: 0,
        },
      ],
    };
    const median = (v: number[]) => {
      const a = [...v].sort((x, y) => x - y);
      return a[Math.floor(a.length / 2)] ?? 0;
    };
    const timeRun = (withWasm: boolean): number => {
      const tank = new WaveTank(withWasm ? { ...opts, wasmCore: core } : opts);
      for (let i = 0; i < 2; i += 1) tank.step(1 / 120, { maxSubsteps: 1 });
      const start = performance.now();
      for (let i = 0; i < 20; i += 1) tank.step(1 / 120, { maxSubsteps: 1 });
      const ms = (performance.now() - start) / 20;
      tank.dispose();
      return ms;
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
      'WAVE_WASM_BENCH',
      JSON.stringify({
        grid: 256,
        tsMsPerStep: Number(ts.toFixed(3)),
        wasmMsPerStep: Number(wasm.toFixed(3)),
        speedup: Number((ts / Math.max(1e-6, wasm)).toFixed(2)),
      }),
    );
    expect(wasm).toBeGreaterThan(0);
  });
});
