import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { FLUIDS_CONFIG } from '../../src/config/fluids';
import { GRAVITY_CONFIG } from '../../src/config/gravity';
import {
  EXPERIMENTS,
  createDefaultParams,
  experimentById,
  formulaResult,
} from '../../src/labs/mechanics/experiments';
import { createExperimentTracker } from '../../src/labs/mechanics/tracker';
import { createSandboxDocument } from '../../src/labs/sandbox/editor';
import { applyCommand } from '../../src/sim/commands';
import { SimulationEngine } from '../../src/sim/engine';
import { SphSystem } from '../../src/sim/fluids/sph';
import { VenturiSystem } from '../../src/sim/fluids/venturi';
import { GravitySystem, type GravBodyInput } from '../../src/sim/gravity/core';
import { keplerPeriod } from '../../src/sim/gravity/kepler';
import { ensureRapier } from '../../src/sim/solvers/rapier/init';
import { PhysiaCore } from '../../src/sim/wasm/core';
import type { ExperimentParams } from '../../src/labs/mechanics/types';

const G = GRAVITY_CONFIG.G;
let core: PhysiaCore;

beforeAll(async () => {
  await ensureRapier();
  const file = resolve(process.cwd(), 'src/wasm/physia_core.wasm');
  const bytes = new Uint8Array(readFileSync(file));
  const result = await WebAssembly.instantiate(bytes);
  core = new PhysiaCore(result.instance);
});

function runExperiment(id: string, overrides: ExperimentParams, maxSeconds: number) {
  const experiment = experimentById(id);
  if (!experiment) throw new Error(`Missing experiment ${id}`);
  const params: ExperimentParams = { ...createDefaultParams(experiment), ...overrides };
  const doc = experiment.buildScene(params);
  const engine = new SimulationEngine(doc);
  const tracker = createExperimentTracker(id, params, doc);
  const dt = 1 / 120;
  const maxSteps = Math.round(maxSeconds / dt);
  let measurements = tracker.update({
    time: 0,
    dt,
    transforms: new Map(
      doc.entities.map((entity) => [
        entity.id,
        { position: entity.position, quaternion: entity.orientation ?? [0, 0, 0, 1] } as const,
      ]),
    ),
    velocities: new Map(doc.entities.map((entity) => [entity.id, entity.velocity] as const)),
    diagnostics: engine.mechanicsDiagnostics(),
    doc,
    events: { contacts: [] },
  });
  for (let i = 1; i <= maxSteps; i += 1) {
    const result = engine.stepOnce();
    const buffers = engine.getStateBuffers();
    const ids = engine.entityIdsInSlotOrder();
    const transforms = new Map<
      string,
      {
        readonly position: readonly [number, number, number];
        readonly quaternion: readonly [number, number, number, number];
      }
    >();
    const velocities = new Map<string, readonly [number, number, number]>();
    ids.forEach((entityId, index) => {
      const base = index * 13;
      transforms.set(entityId, {
        position: [
          buffers.curr[base] ?? 0,
          buffers.curr[base + 1] ?? 0,
          buffers.curr[base + 2] ?? 0,
        ],
        quaternion: [
          buffers.curr[base + 3] ?? 0,
          buffers.curr[base + 4] ?? 0,
          buffers.curr[base + 5] ?? 0,
          buffers.curr[base + 6] ?? 1,
        ],
      });
      velocities.set(entityId, [
        buffers.curr[base + 7] ?? 0,
        buffers.curr[base + 8] ?? 0,
        buffers.curr[base + 9] ?? 0,
      ]);
    });
    measurements = tracker.update({
      time: buffers.simTime,
      dt,
      transforms,
      velocities,
      diagnostics: engine.mechanicsDiagnostics(),
      doc,
      events: { contacts: result.events.contacts },
    });
    if (measurements.hasData) break;
  }
  expect(measurements.hasData, `${id} measured`).toBe(true);
  return { values: { ...measurements.values }, params, doc, engine };
}

function maxAbsDiff(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let max = 0;
  for (let i = 0; i < a.length; i += 1) {
    const d = Math.abs((a[i] ?? 0) - (b[i] ?? 0));
    if (d > max) max = d;
  }
  return max;
}

describe('stage 24 validation vectors (Appendix C) with measured errors', () => {
  it('mechanics vectors: projectile, pendulum, elastic collision, incline acceleration, Atwood', () => {
    const rows: Record<string, number> = {};
    // Projectile range at 45 deg
    {
      const run = runExperiment('projectile-range', { angleDeg: 45 }, 3.5);
      const exp = experimentById('projectile-range')!;
      const res = formulaResult(exp.checks[0]!, run.params, run.values);
      rows.projectileErrorPct = res.errorPct;
      expect(res.errorPct).toBeLessThan(0.5);
    }
    // Pendulum period L=1
    {
      const run = runExperiment('pendulum-period', { length: 1 }, 6);
      const exp = experimentById('pendulum-period')!;
      const res = formulaResult(exp.checks[0]!, run.params, run.values);
      rows.pendulumErrorPct = res.errorPct;
      expect(res.errorPct).toBeLessThan(1);
    }
    // Elastic collision momentum & energy conservation
    {
      const run = runExperiment('elastic-collision', {}, 4);
      const pErr = (Math.abs((run.values.momentumAfter ?? 0) - 3) / 3) * 100;
      const keErr = (Math.abs((run.values.keAfter ?? 0) - 4.5) / 4.5) * 100;
      rows.elasticMomentumErrorPct = pErr;
      rows.elasticEnergyErrorPct = keErr;
      expect(pErr).toBeLessThan(0.1);
      expect(keErr).toBeLessThan(0.1);
    }
    // Inclined plane acceleration a = g(sinθ − μcosθ)
    {
      const run = runExperiment('incline-slip', { material: 'wood', angleDeg: 35 }, 4);
      const a = run.values.accel ?? Number.NaN;
      const analytic =
        9.81 * (Math.sin((35 * Math.PI) / 180) - 0.4 * Math.cos((35 * Math.PI) / 180));
      const accelErr = (Math.abs(a - analytic) / Math.abs(analytic)) * 100;
      rows.inclineAccelErrorPct = accelErr;
      expect(accelErr).toBeLessThan(2);
    }
    // Atwood machine a = (m2−m1)g/(m1+m2)
    {
      const run = runExperiment('atwood-machine', {}, 4);
      const exp = experimentById('atwood-machine')!;
      const res = formulaResult(exp.checks[0]!, run.params, run.values);
      rows.atwoodErrorPct = res.errorPct;
      expect(res.errorPct).toBeLessThan(1);
    }
    console.log('STAGE24_MECHANICS_VECTORS', JSON.stringify(rows));
  });

  it('gravity vectors: circular orbit speed, Kepler III ratio, 100-orbit energy drift documented', () => {
    const muEarth = G * 5.9722e24;
    const r0 = 6_771_000;
    const vCirc = Math.sqrt(muEarth / r0);
    const tExpected = 2 * Math.PI * Math.sqrt(r0 ** 3 / muEarth);
    const body = (
      id: string,
      m: number,
      p: [number, number, number],
      v: [number, number, number],
      fixed = false,
    ): GravBodyInput => ({
      id,
      massKg: m,
      position: p,
      velocity: v,
      displayRadiusM: 0.1,
      physicalRadiusM: 0,
      fixed,
    });
    let measuredPeriod = 0;
    {
      const sys = new GravitySystem(
        [
          body('earth', muEarth / G, [0, 0, 0], [0, 0, 0], true),
          body('sat', 1000, [r0, 0, 0], [0, vCirc, 0]),
        ],
        { dtSeconds: tExpected / 500, adaptive: false, deterministic: true, collisions: 'pass' },
      );
      let prevY = 0;
      const crossings: number[] = [];
      for (let i = 0; i < 2500; i += 1) {
        sys.step();
        const y = sys.py[1] ?? 0;
        if (prevY < 0 && y >= 0) crossings.push((i + 1) * (tExpected / 500));
        prevY = y;
      }
      measuredPeriod = (crossings[1] ?? 0) - (crossings[0] ?? 0);
    }
    const gravPeriodErr = (Math.abs(measuredPeriod - tExpected) / tExpected) * 100;
    // Kepler III ratios
    const t1 = keplerPeriod(1, 1);
    const t4 = keplerPeriod(1, 4);
    const t9 = keplerPeriod(1, 9);
    const ratioErr = Math.max(Math.abs(t4 / t1 - 8) / 8, Math.abs(t9 / t1 - 27) / 27) * 100;
    // 100-orbit energy drift (leapfrog e=0.6)
    const e = 0.6;
    const rp = 1 - e;
    const vp = Math.sqrt((1 + e) / (1 - e));
    const T = keplerPeriod(1, 1);
    const dt = T / 1000;
    const sys = new GravitySystem(
      [
        body('central', 1, [0, 0, 0], [0, 0, 0], true),
        body('planet', 1e-12, [rp, 0, 0], [0, vp, 0]),
      ],
      { G: 1, dtSeconds: dt, adaptive: false, deterministic: true, collisions: 'pass' },
    );
    const e0 = sys.diagnostics().totalEnergyJ;
    let maxDrift = 0;
    for (let i = 0; i < Math.round((100 * T) / dt); i += 1) {
      sys.step();
      const drift = Math.abs((sys.diagnostics().totalEnergyJ - e0) / Math.abs(e0));
      if (drift > maxDrift) maxDrift = drift;
    }
    console.log(
      'STAGE24_GRAVITY_VECTORS',
      JSON.stringify({
        circularSpeed: vCirc,
        periodErrorPct: gravPeriodErr,
        keplerRatioErrorPct: ratioErr,
        energyDrift100Orbits: maxDrift,
      }),
    );
    expect(gravPeriodErr).toBeLessThan(0.5);
    expect(ratioErr).toBeLessThan(0.5);
    expect(maxDrift).toBeLessThan(0.001);
  });

  it('fluids vectors: buoyancy displaced volume, hydrostatic pressure, Bernoulli tube (measured errors)', () => {
    const rows: Record<string, number> = {};
    // Hydrostatic pressure vs depth (coarse SPH model, honest error reported)
    {
      const dx = 0.05;
      const W = 0.2;
      const H = 1.12;
      const fill = 1.0;
      const sys = new SphSystem({
        tankWidth: W,
        tankHeight: H,
        fillHeight: fill,
        spacingM: dx,
        c0: 25,
        alpha: 0.5,
        xsph: 0.05,
        maxParticles: 1000,
        maxSubsteps: 100,
        seed: 1,
      });
      let diag = sys.diagnostics();
      let ticks = 0;
      while (diag.simulatedTime < 1.0 && ticks < 2000) {
        diag = sys.step(1 / 120, { maxSubsteps: 100 });
        ticks += 1;
      }
      let maxErr = 0;
      for (const depth of [0.25, 0.5, 1.0]) {
        const probe = sys.probe(W / 2, fill - depth, depth);
        const expected = 1000 * 9.81 * depth;
        const err = (Math.abs(probe.pressurePa - expected) / expected) * 100;
        if (err > maxErr) maxErr = err;
      }
      rows.hydrostaticPressureErrorPct = maxErr;
      expect(maxErr).toBeLessThan(3);
    }
    // Buoyancy displaced volume (Archimedes overflow tank)
    {
      const dx = 0.03;
      const W = 0.45;
      const H = 0.55;
      const fill = 0.3;
      const bw = 0.24;
      const bh = 0.24;
      const sys = new SphSystem({
        tankWidth: W,
        tankHeight: H,
        fillHeight: fill,
        spacingM: dx,
        c0: 18,
        alpha: 0.2,
        xsph: 0.03,
        maxParticles: 1500,
        maxSubsteps: 200,
        seed: 2,
        overflowY: 0.301,
      });
      sys.addBody({
        id: 'wood',
        x: W / 2,
        y: 0.43,
        width: bw,
        height: bh,
        density: 600,
        color: '#888888',
      });
      let diag = sys.diagnostics();
      let ticks = 0;
      while (diag.simulatedTime < 1.2 && ticks < 1000) {
        diag = sys.step(1 / 120, { maxSubsteps: 200 });
        ticks += 1;
      }
      const body = diag.bodies[0]!;
      const particleVolume = sys.particleMass / sys.restDensity;
      const overflowVolume = diag.overflowed * particleVolume;
      const submergedVolume = bw * bh * body.submergedFraction;
      const err = (Math.abs(overflowVolume - submergedVolume) / submergedVolume) * 100;
      rows.buoyancyVolumeErrorPct = err;
      expect(err).toBeLessThan(5);
    }
    // Bernoulli Venturi tube
    {
      const sys = new VenturiSystem({
        inletAreaM2: 2.0e-3,
        throatAreaM2: 1.0e-3,
        densityKgM3: 1000,
        inletVelocityMps: 1,
        lengthM: 1.2,
        fluctuationAmplitude: 0.03,
        fluctuationHz: 0.7,
      });
      let diag = sys.diagnostics();
      for (let i = 0; i < 240; i += 1) diag = sys.step(1 / 120);
      const err = (Math.abs(diag.pressureDropPa - 1500) / 1500) * 100;
      rows.bernoulliErrorPct = err;
      expect(err).toBeLessThan(2);
    }
    console.log('STAGE24_FLUIDS_VECTORS', JSON.stringify(rows));
  }, 60_000);
});

describe('stage 24 failure honesty, model controls and property parity', () => {
  it('fluidModel command validates ranges and live SphSystem model controls take effect', () => {
    const doc = createSandboxDocument({ name: 'fluid model test', seed: 4 });
    const fluidDoc = {
      ...doc,
      lab: 'fluids' as const,
      fluid: {
        mode: 'sph' as const,
        tank: {
          widthM: 0.4,
          heightM: 0.5,
          initialFillM: 0.25,
          spacingM: 0.05,
          alpha: 0.35,
          surfaceTension: 0.02,
        },
        viscosityModel: 'artificial' as const,
        viscosity: 0.001,
        maxParticles: 500,
      },
      entities: [],
    };
    const ok = applyCommand(fluidDoc, {
      type: 'fluidModel',
      patch: { alpha: 0.6, viscosityModel: 'morris', viscosity: 0.05, surfaceTension: 0.04 },
    });
    expect(ok.ok).toBe(true);
    expect(ok.doc?.fluid?.viscosityModel).toBe('morris');
    expect(ok.doc?.fluid?.viscosity).toBe(0.05);
    expect(ok.doc?.fluid?.tank?.alpha).toBe(0.6);
    const bad = applyCommand(fluidDoc, {
      type: 'fluidModel',
      patch: { alpha: FLUIDS_CONFIG.sph.modelRanges.alphaMax + 1 },
    });
    expect(bad.ok).toBe(false);

    const sph = new SphSystem({
      tankWidth: 0.4,
      tankHeight: 0.5,
      fillHeight: 0.25,
      spacingM: 0.05,
      maxParticles: 500,
      seed: 4,
    });
    sph.setModelParams({
      viscosityModel: 'morris',
      viscosity: 0.08,
      surfaceTension: 0.05,
      alpha: 0.7,
    });
    expect(sph.viscosityModel).toBe('morris');
    expect(sph.viscosity).toBeCloseTo(0.08, 12);
    expect(sph.surfaceTension).toBeCloseTo(0.05, 12);
    expect(sph.alpha).toBeCloseTo(0.7, 12);
    sph.setModelParams({ viscosity: 99 });
    expect(sph.viscosity).toBe(FLUIDS_CONFIG.sph.modelRanges.viscosityMax);
  });

  it('blow-up detection: non-finite gravity state is reported, never crashes', () => {
    const bodies: GravBodyInput[] = [
      { id: 'a', massKg: 1, position: [0, 0, 0], velocity: [0, 0, 0], displayRadiusM: 0.1 },
      { id: 'b', massKg: 1, position: [1, 0, 0], velocity: [0, 1, 0], displayRadiusM: 0.1 },
    ];
    const sys = new GravitySystem(bodies, {
      G: 1,
      adaptive: false,
      deterministic: true,
      collisions: 'pass',
    });
    sys.px[1] = Number.NaN;
    const diag = sys.step(1 / 120);
    expect(diag.nonFinite).toBe(true);
    expect(Number.isFinite(diag.stepMs)).toBe(true);
  });

  it('property parity: randomized direct N-body scenes match TS vs WASM within 1e-12 (5 seeds)', () => {
    let seed = 20261227;
    const rnd = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let trial = 0; trial < 5; trial += 1) {
      const n = 4 + trial;
      const bodies: GravBodyInput[] = [];
      for (let i = 0; i < n; i += 1) {
        bodies.push({
          id: `b${i}`,
          massKg: 0.2 + rnd() * 2,
          position: [(rnd() - 0.5) * 4, (rnd() - 0.5) * 4, (rnd() - 0.5) * 4],
          velocity: [(rnd() - 0.5) * 1.5, (rnd() - 0.5) * 1.5, (rnd() - 0.5) * 1.5],
          fixed: i === 0,
          displayRadiusM: 0.1,
          physicalRadiusM: 0,
        });
      }
      const integrator = trial % 2 === 0 ? ('leapfrog' as const) : ('yoshida4' as const);
      const opts = {
        G: 0.8,
        softeningM: 0.12,
        method: 'direct' as const,
        integrator,
        collisions: 'pass' as const,
        adaptive: false,
        deterministic: true,
        dtSeconds: 0.01,
      };
      const ts = new GravitySystem(bodies, opts);
      const wasmSys = new GravitySystem(bodies, { ...opts, wasmCore: core });
      try {
        for (let s = 0; s < 120; s += 1) {
          ts.step(0.01);
          wasmSys.step(0.01);
        }
        expect(maxAbsDiff(wasmSys.px, ts.px)).toBeLessThan(1e-12);
        expect(maxAbsDiff(wasmSys.py, ts.py)).toBeLessThan(1e-12);
        expect(maxAbsDiff(wasmSys.vx, ts.vx)).toBeLessThan(1e-12);
        expect(wasmSys.hash()).toBe(ts.hash());
      } finally {
        wasmSys.dispose();
      }
    }
  });

  it('all 16 mechanics experiments build valid scenes and every default check has finite analytic target', () => {
    expect(EXPERIMENTS).toHaveLength(16);
    for (const exp of EXPERIMENTS) {
      const params = createDefaultParams(exp);
      const doc = exp.buildScene(params);
      expect(doc.entities.length, exp.id).toBeGreaterThan(0);
      for (const check of exp.checks) {
        expect(Number.isFinite(check.analytic(params)), `${exp.id}.${check.id}`).toBe(true);
      }
      expect(exp.prediction !== undefined || exp.order <= 10).toBe(true);
      expect(exp.whatToNotice !== undefined || exp.order <= 10).toBe(true);
    }
  });
});
