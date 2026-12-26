import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { GravitySystem, type GravBodyInput } from '../../src/sim/gravity/core';
import { PhysiaCore } from '../../src/sim/wasm/core';
import { WasmGravityDirect } from '../../src/sim/wasm/gravity';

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
