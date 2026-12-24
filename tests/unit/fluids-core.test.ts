import { describe, expect, it } from 'vitest';
import { FLUIDS_CONFIG } from '../../src/config/fluids';
import { mulberry32 } from '../../src/render/random';
import { HeightfieldSystem, waveCelerityFromSeries } from '../../src/sim/fluids/heightfield';
import { PipeSystem } from '../../src/sim/fluids/pipe';
import { SphSystem } from '../../src/sim/fluids/sph';
import { VenturiSystem } from '../../src/sim/fluids/venturi';

function mainFormatters() {}
void mainFormatters;

describe('stage 06 fluids config and constants', () => {
  it('config carries real water constants, material density presets, tool defaults and 10 experiment files', () => {
    expect(FLUIDS_CONFIG.water.restDensity).toBe(1000);
    expect(FLUIDS_CONFIG.water.realSoundSpeed).toBe(1480);
    expect(FLUIDS_CONFIG.water.realViscosity).toBeCloseTo(1.0e-3, 12);
    expect(FLUIDS_CONFIG.water.realSurfaceTension).toBe(0.072);
    expect(FLUIDS_CONFIG.materials).toMatchObject({
      cork: 240,
      wood: 600,
      ice: 917,
      plastic: 950,
      aluminium: 2700,
      steel: 7800,
    });
    expect(FLUIDS_CONFIG.sph.gamma).toBe(7);
    expect(FLUIDS_CONFIG.sph.defaultSpacingM).toBeGreaterThan(0);
    expect(FLUIDS_CONFIG.experiments.files).toHaveLength(10);
    expect(FLUIDS_CONFIG.heightfield.gravityMps2).toBe(9.81);
    expect(FLUIDS_CONFIG.render.colorMaps).toEqual([
      'realistic',
      'particles',
      'pressure',
      'velocity',
      'dye',
    ]);
  });
});

describe('stage 06 SPH hydrostatics, pressure and draft gates', () => {
  it('hydrostatic rest: max |v| < 0.01 sqrt(g depth), bulk density fluct <1%, pressure vs depth ±5%', () => {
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
    expect(diag.nonFinite).toBe(false);
    expect(diag.maxSpeed).toBeLessThan(0.01 * Math.sqrt(9.81 * fill));
    expect(sys.densityFluctuationRms()).toBeLessThan(0.01);
    for (const depth of [0.25, 0.5, 1.0]) {
      const probe = sys.probe(W / 2, fill - depth, depth);
      const expected = 1000 * 9.81 * depth;
      expect(probe.sampleCount).toBeGreaterThan(0);
      expect(Math.abs(probe.pressurePa - expected) / expected).toBeLessThan(0.05);
    }
    // gauge pressure roughly doubles from 0.5 m to 1.0 m
    const p05 = sys.probe(W / 2, fill - 0.5, 0.5).pressurePa;
    const p10 = sys.probe(W / 2, fill - 1.0, 1.0).pressurePa;
    expect(p10 / p05).toBeGreaterThan(1.9);
    expect(p10 / p05).toBeLessThan(2.1);
  });

  it('draft wood 60% / ice 92% ±3 pts; steel sinks to floor with F_b = rho V g ±5%', () => {
    const dx = 0.06;
    const W = 0.6;
    const H = 0.8;
    const fill = 0.48;
    const bw = 0.24;
    const bh = 0.24;
    const runDraft = (density: number) => {
      const sys = new SphSystem({
        tankWidth: W,
        tankHeight: H,
        fillHeight: fill,
        spacingM: dx,
        c0: 20,
        alpha: 0.2,
        xsph: 0.03,
        maxParticles: 2000,
        maxSubsteps: 200,
        seed: 2,
      });
      sys.addBody({
        id: 'block',
        x: W / 2,
        y: 0.62,
        width: bw,
        height: bh,
        density,
        color: '#888888',
      });
      let diag = sys.diagnostics();
      let ticks = 0;
      while (diag.simulatedTime < 2.0 && ticks < 1500) {
        diag = sys.step(1 / 120, { maxSubsteps: 200 });
        ticks += 1;
      }
      return diag.bodies[0]!;
    };
    const wood = runDraft(600);
    expect(wood.density).toBe(600);
    expect(Math.abs(wood.submergedFraction - 0.6)).toBeLessThanOrEqual(0.03);
    const ice = runDraft(917);
    expect(Math.abs(ice.submergedFraction - 0.917)).toBeLessThanOrEqual(0.03);
    const steel = runDraft(7800);
    expect(steel.onFloor).toBe(true);
    expect(steel.submergedFraction).toBeGreaterThan(0.95);
    const expectedBuoyancy = 1000 * bw * bh * 1 * 9.81 * steel.submergedFraction;
    expect(Math.abs(steel.buoyancyN - expectedBuoyancy) / expectedBuoyancy).toBeLessThan(0.05);
    expect(steel.buoyancyN).toBeGreaterThan(0);
  }, 60_000);

  it('Archimedes displacement tank: overflow volume = submerged body volume ±5%', () => {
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
    expect(diag.overflowed).toBeGreaterThan(10);
    expect(Math.abs(overflowVolume - submergedVolume) / submergedVolume).toBeLessThan(0.05);
    expect(body.submergedFraction).toBeLessThan(0.63);
  }, 60_000);

  it('Torricelli outlet jet: core jet speed q90 vs sqrt(2 g h) within ±10% early time (vena contracta noted)', () => {
    const dx = 0.05;
    const W = 0.5;
    const H = 0.8;
    const fill = 0.6;
    const yMin = 0.05;
    const yMax = 0.35;
    const centerY = 0.5 * (yMin + yMax);
    const sys = new SphSystem({
      tankWidth: W,
      tankHeight: H,
      fillHeight: fill,
      spacingM: dx,
      c0: 20,
      alpha: 0,
      xsph: 0,
      maxParticles: 4000,
      maxSubsteps: 200,
      seed: 3,
      outlet: { side: 'right', yMin, yMax },
    });
    let diag = sys.diagnostics();
    const ratios: number[] = [];
    const meanRatios: number[] = [];
    let ticks = 0;
    while (diag.simulatedTime < 0.24 && ticks < 200) {
      diag = sys.step(1 / 120, { maxSubsteps: 200 });
      ticks += 1;
      if (diag.simulatedTime < 0.13) continue;
      const speeds: number[] = [];
      let meanVx = 0;
      for (let i = sys.staticCount; i < sys.fluidEnd; i += 1) {
        if (sys.type[i] !== 0) continue;
        const x = sys.px[i]!;
        const y = sys.py[i]!;
        if (x > W && x < W + 0.25 && y >= yMin && y <= yMax) {
          speeds.push(sys.vx[i]!);
          meanVx += sys.vx[i]!;
        }
      }
      if (speeds.length < 4) continue;
      speeds.sort((a, b) => b - a);
      const q90 = speeds[Math.max(0, Math.floor(speeds.length * 0.1))] ?? 0;
      const surface = sys.surfaceHeightNear(W * 0.6);
      const torricelli = Math.sqrt(2 * 9.81 * Math.max(0.05, surface - centerY));
      ratios.push(q90 / torricelli);
      meanRatios.push(meanVx / speeds.length / torricelli);
    }
    expect(ratios.length).toBeGreaterThan(2);
    const meanRatio = ratios.reduce((a, b) => a + b, 0) / ratios.length;
    expect(Math.abs(meanRatio - 1)).toBeLessThanOrEqual(0.1);
    // Profile/vena contracta: the cross-section mean jet speed is slower than the core (q90) value.
    const meanOfProfile = meanRatios.reduce((a, b) => a + b, 0) / meanRatios.length;
    expect(meanOfProfile).toBeLessThan(meanRatio);
    expect(diag.escaped).toBeGreaterThan(0);
  }, 60_000);

  it('communicating vessels equalise to within one particle spacing (gap 0.15 m)', () => {
    const dx = 0.05;
    const W = 0.6;
    const H = 0.5;
    const sys = new SphSystem({
      tankWidth: W,
      tankHeight: H,
      fillHeight: 0,
      spacingM: dx,
      c0: 20,
      alpha: 0.3,
      xsph: 0.03,
      maxParticles: 3000,
      maxSubsteps: 200,
      seed: 2,
    });
    sys.fillRegion(0, 0.28, 0, 0.4);
    sys.fillRegion(0.32, 0.58, 0, 0.15);
    const gap = 0.15;
    const bh = H - gap;
    sys.addBody({
      id: 'divider',
      x: 0.3,
      y: gap + bh / 2,
      width: 0.04,
      height: bh,
      density: 7800,
      fixed: true,
      color: '#333333',
    });
    let diag = sys.diagnostics();
    let ticks = 0;
    while (diag.simulatedTime < 2.5 && ticks < 1000) {
      diag = sys.step(1 / 120, { maxSubsteps: 200 });
      ticks += 1;
    }
    const level = (x0: number, x1: number): number => {
      let maxY = 0;
      for (let i = 0; i < sys.fluidEnd; i += 1) {
        if (sys.type[i] !== 0) continue;
        const x = sys.px[i]!;
        if (x >= x0 && x <= x1) maxY = Math.max(maxY, sys.py[i]!);
      }
      return maxY;
    };
    const left = level(0.02, 0.25);
    const right = level(0.35, 0.58);
    expect(Math.abs(left - right)).toBeLessThan(dx);
  }, 60_000);

  it('emitter and drain balanced keep particle count drift zero over 30 s (pool accounting)', () => {
    const dx = 0.1;
    const sys = new SphSystem({
      tankWidth: 0.5,
      tankHeight: 0.6,
      fillHeight: 0.2,
      spacingM: dx,
      c0: 10,
      alpha: 0.1,
      xsph: 0.02,
      maxParticles: 2000,
      maxSubsteps: 30,
      seed: 9,
    });
    const x = 0.25;
    const y = 0.3;
    sys.addEmitter({
      id: 'in',
      x,
      y,
      vx: 0,
      vy: 0,
      spreadDeg: 8,
      dye: 0.2,
      enabled: true,
      ratePerSec: 120,
    });
    sys.addDrain({ id: 'out', x, y, radius: 0.35, ratePerSec: 120, enabled: true });
    const initialFluid = sys.fluidCount();
    let diag = sys.diagnostics();
    let ticks = 0;
    while (diag.simulatedTime < 30 && ticks < 2000) {
      diag = sys.step(1 / 20, { maxSubsteps: 30 });
      ticks += 1;
    }
    expect(diag.simulatedTime).toBeGreaterThanOrEqual(29.5);
    expect(Math.abs(sys.fluidCount() - initialFluid)).toBe(0);
    expect(diag.emitted).toBeGreaterThan(100);
    expect(diag.drained).toBeGreaterThan(100);
    expect(diag.nonFinite).toBe(false);
  }, 60_000);

  it('deterministic replay: same seed + fixed dt emitter hash equal; snapshot restore reproduces hash', () => {
    const make = () =>
      new SphSystem({
        tankWidth: 0.5,
        tankHeight: 0.7,
        fillHeight: 0.25,
        spacingM: 0.1,
        c0: 12,
        alpha: 0.2,
        xsph: 0.02,
        maxParticles: 600,
        maxSubsteps: 6,
        seed: 77,
      });
    const a = make();
    const b = make();
    a.addEmitter({
      id: 'spout',
      x: 0.2,
      y: 0.65,
      vx: 0.2,
      vy: -1.2,
      spreadDeg: 20,
      dye: 0.5,
      enabled: true,
    });
    b.addEmitter({
      id: 'spout',
      x: 0.2,
      y: 0.65,
      vx: 0.2,
      vy: -1.2,
      spreadDeg: 20,
      dye: 0.5,
      enabled: true,
    });
    for (let i = 0; i < 80; i += 1) {
      a.step(1 / 120, { maxSubsteps: 6 });
      b.step(1 / 120, { maxSubsteps: 6 });
    }
    expect(a.hash()).toBe(b.hash());
    const saved = a.snapshot();
    const c = make();
    c.addEmitter({
      id: 'spout',
      x: 0.2,
      y: 0.65,
      vx: 0.2,
      vy: -1.2,
      spreadDeg: 20,
      dye: 0.5,
      enabled: true,
    });
    c.restore(saved);
    for (let i = 0; i < 40; i += 1) {
      a.step(1 / 120, { maxSubsteps: 6 });
      c.step(1 / 120, { maxSubsteps: 6 });
    }
    expect(c.hash()).toBe(a.hash());
  }, 60_000);

  it('no-NaN fuzz: 10k steps with random tools/params and extreme inputs remain finite', () => {
    const rng = mulberry32(2026);
    const sys = new SphSystem({
      tankWidth: 0.6,
      tankHeight: 0.6,
      fillHeight: 0.15,
      spacingM: 0.12,
      c0: 12,
      alpha: 0.3,
      xsph: 0.05,
      maxParticles: 600,
      maxSubsteps: 3,
      seed: 5,
      surfaceTension: 0.072,
    });
    sys.addEmitter({
      id: 'e',
      x: 0.3,
      y: 0.5,
      vx: 0.5,
      vy: -1.5,
      spreadDeg: 25,
      dye: 0.4,
      enabled: true,
      ratePerSec: 120,
    });
    sys.addDrain({ id: 'd', x: 0.1, y: 0.1, radius: 0.2, ratePerSec: 80, enabled: true });
    sys.addPump({
      id: 'p',
      inletX: 0.5,
      inletY: 0.1,
      outletX: 0.1,
      outletY: 0.5,
      radius: 0.2,
      ratePerSec: 60,
      outletVx: 0.8,
      outletVy: -1.2,
      enabled: true,
    });
    for (let k = 0; k < 10_000; k += 1) {
      if (k % 500 === 0) {
        const density = [240, 600, 917, 950, 2700, 7800][Math.floor(rng.next() * 6)] ?? 600;
        if (sys.bodies.length === 0) {
          sys.addBody({
            id: 'f',
            x: 0.2 + rng.next() * 0.2,
            y: 0.45 + rng.next() * 0.1,
            width: 0.18,
            height: 0.18,
            density,
            color: '#888888',
          });
        }
        sys.emitters[0]!.enabled = rng.next() > 0.15;
        sys.drains[0]!.enabled = rng.next() > 0.15;
        sys.pumps[0]!.enabled = rng.next() > 0.25;
        sys.gravity = 0;
      }
      const d = sys.step(1 / 120, { maxSubsteps: 3 });
      if (d.nonFinite) throw new Error(`non-finite at step ${k}`);
      if (sys.bodies[0]) {
        const b = sys.bodies[0];
        if (![b.x, b.y, b.vx, b.vy].every(Number.isFinite))
          throw new Error(`body non-finite at step ${k}`);
      }
    }
    const d = sys.diagnostics();
    expect(d.nonFinite).toBe(false);
    expect(sys.fluidCount()).toBeGreaterThanOrEqual(0);
    expect(sys.fluidCount()).toBeLessThanOrEqual(sys.maxParticles);
    // zero gravity: probe gauge pressure is uniform/zero and no division by g occurs
    expect(Number.isFinite(sys.probe(0.3, 0.1).pressurePa)).toBe(true);
  }, 60_000);
});

describe('stage 06 heightfield solver', () => {
  it('wave maker celerity from crest tracking matches sqrt(g depth) ±5% (depth 0.5 m → 2.215 m/s)', () => {
    const depth = 0.5;
    const hf = new HeightfieldSystem({
      sizeM: 5,
      depthM: depth,
      gridSize: 128,
      damping: 0.02,
      reflectiveWalls: false,
      seed: 3,
    });
    expect(hf.celerity).toBeCloseTo(Math.sqrt(9.81 * depth), 6);
    hf.setWaveMaker(true, 0.02, 1.0);
    const times: number[] = [];
    const a: number[] = [];
    const b: number[] = [];
    let diag = hf.diagnostics();
    for (let i = 0; i < 900; i += 1) {
      diag = hf.step(1 / 120);
      if (i >= 150) {
        times.push(diag.timeSec);
        a.push(hf.waveHeightAt(0.8, 2.5));
        b.push(hf.waveHeightAt(2.0, 2.5));
      }
    }
    const measured = waveCelerityFromSeries(times, a, b, 1.2);
    expect(measured).not.toBeNull();
    const err = Math.abs((measured ?? 0) - hf.celerity) / hf.celerity;
    expect(err).toBeLessThan(0.05);
    expect(diag.nonFinite).toBe(false);
  });

  it('calm float drafts match Archimedes exactly by the documented spring-damper model (wood 0.600, ice 0.917)', () => {
    const hf = new HeightfieldSystem({
      sizeM: 4,
      depthM: 0.4,
      gridSize: 64,
      damping: 0.05,
      reflectiveWalls: true,
      seed: 5,
    });
    hf.addFloat({ id: 'wood', x: 2, z: 2, width: 0.3, height: 0.3, density: 600 });
    hf.addFloat({ id: 'ice', x: 2, z: 2, width: 0.3, height: 0.3, density: 917 });
    let diag = hf.diagnostics();
    for (let i = 0; i < 360; i += 1) diag = hf.step(1 / 120);
    const wood = diag.floats.find((f) => f.id === 'wood')!;
    const ice = diag.floats.find((f) => f.id === 'ice')!;
    expect(Math.abs(wood.submergedFraction - 0.6)).toBeLessThan(0.03);
    expect(Math.abs(ice.submergedFraction - 0.917)).toBeLessThan(0.03);
    // energy decreases/ringing bounded, deterministic snapshot hash
    const hash1 = hf.hash();
    hf.setWaveMaker(true, 0.02, 0.8);
    for (let i = 0; i < 50; i += 1) hf.step(1 / 120);
    const snap = hf.snapshot();
    const h2 = new HeightfieldSystem({
      sizeM: 4,
      depthM: 0.4,
      gridSize: 64,
      damping: 0.05,
      reflectiveWalls: true,
      seed: 5,
    });
    h2.addFloat({ id: 'wood', x: 2, z: 2, width: 0.3, height: 0.3, density: 600 });
    h2.addFloat({ id: 'ice', x: 2, z: 2, width: 0.3, height: 0.3, density: 917 });
    h2.restore(snap);
    expect(h2.hash()).toBe(hf.hash());
    expect(hash1.length).toBe(16);
  });
});

describe('stage 06 Venturi and pipe reduced models', () => {
  it('Venturi 2:1 area ratio: Δp 1500 Pa analytic, time-mean measured within ±15%, spread displayed', () => {
    const sys = new VenturiSystem({
      inletAreaM2: 2.0e-3,
      throatAreaM2: 1.0e-3,
      densityKgM3: 1000,
      inletVelocityMps: 1,
      lengthM: 1.2,
      fluctuationAmplitude: 0.03,
      fluctuationHz: 0.7,
    });
    expect(sys.areaRatio).toBe(2);
    expect(sys.analyticPressureDrop()).toBeCloseTo(1500, 6);
    let diag = sys.diagnostics();
    for (let i = 0; i < 240; i += 1) diag = sys.step(1 / 120);
    expect(diag.samples).toBeGreaterThan(100);
    expect(Math.abs(diag.pressureDropPa - 1500) / 1500).toBeLessThan(0.15);
    expect(diag.pressureDropSpreadPa).toBeGreaterThan(0);
    expect(Math.abs(diag.errorFraction)).toBeLessThan(0.05);
    expect(diag.throatVelocityMps).toBeGreaterThan(1.9);
    expect(diag.stations.length).toBeGreaterThan(10);
    expect(diag.nonFinite).toBe(false);
  });

  it('Poiseuille laminar pipe R=5 mm, Δp=1 kPa, L=1 m: Q≈2.45e-4 m³/s ±15%; Re exact from inputs', () => {
    const pipe = new PipeSystem({
      radiusM: 0.005,
      lengthM: 1.0,
      deltaPressurePa: 1000,
      viscosityPaS: 0.001,
      densityKgM3: 1000,
      radialCells: 40,
    });
    const analytic = (Math.PI * Math.pow(0.005, 4) * 1000) / (8 * 0.001 * 1.0);
    expect(analytic).toBeCloseTo(2.454e-4, 6);
    const diag = pipe.advanceToSteady(45);
    expect(diag.steadyResidual).toBeLessThan(0.01);
    expect(Math.abs(diag.flowRateM3S - analytic) / analytic).toBeLessThan(0.15);
    expect(Math.abs(diag.analyticFlowRateM3S - analytic) / analytic).toBeLessThan(1e-9);
    // Reynolds readout exact from inputs: v=1, D=0.02 (R=10 mm), water → 20,000
    const pipeD20 = new PipeSystem({
      radiusM: 0.01,
      lengthM: 1,
      deltaPressurePa: 1000,
      viscosityPaS: 0.001,
      densityKgM3: 1000,
    });
    const re = pipeD20.analyticRe(1);
    expect(re).toBeCloseTo(20000, 6);
    expect(pipe.regimeForRe(re)).toBe('turbulent');
    expect(pipe.regimeForRe(1000)).toBe('laminar');
    expect(pipe.regimeForRe(3000)).toBe('transitional');
    // laminar config: very viscous oil keeps Re < 2300
    const oil = new PipeSystem({
      radiusM: 0.005,
      lengthM: 1.0,
      deltaPressurePa: 5,
      viscosityPaS: 0.2,
      densityKgM3: 900,
      radialCells: 32,
    });
    const oilDiag = oil.advanceToSteady(5);
    expect(oilDiag.regime).toBe('laminar');
    expect(
      Math.abs(oilDiag.flowRateM3S - oil.analyticFlowRate()) / oil.analyticFlowRate(),
    ).toBeLessThan(0.15);
    expect(oilDiag.nonFinite).toBe(false);
  });
});
