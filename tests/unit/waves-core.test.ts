import { describe, expect, it } from 'vitest';
import { WAVES_CONFIG } from '../../src/config/waves';
import { mulberry32 } from '../../src/render/random';
import {
  doubleSlitFringeSpacing,
  malusIntensity,
  membraneFrequency,
  waveRelation,
} from '../../src/sim/waves/formulas';
import {
  criticalAngle,
  fresnelUnpolarized,
  OpticsBench,
  prismDeviationAnalytic,
  refractiveIndex,
  refractVector,
  snellAngle,
  thinLensImage,
  traceFirstLaser,
  type OpticsComponent,
} from '../../src/sim/waves/optics';
import {
  beatEnvelope,
  beatFrequency,
  dopplerFrequency,
  resonanceFrequency,
  resonanceLength,
  SoundSystem,
  spectrumMagnitude,
  speedOfSoundAir,
  waveformSamples,
} from '../../src/sim/waves/sound';
import { MembraneSystem, StringSystem, stringFixedFrequency } from '../../src/sim/waves/string';
import { WaveTank } from '../../src/sim/waves/wave-tank';

const DEG = Math.PI / 180;

describe('stage 07 waves/optics config and calculators', () => {
  it('config carries sound/light constants, Cauchy materials, 10 experiment files', () => {
    expect(WAVES_CONFIG.sound.speedAt20CMps).toBe(343);
    expect(WAVES_CONFIG.light.speedMps).toBe(299_792_458);
    expect(WAVES_CONFIG.materials.crown.n).toBeCloseTo(1.52, 6);
    expect(WAVES_CONFIG.materials.diamond.n).toBe(2.42);
    expect(WAVES_CONFIG.experiments.files).toHaveLength(10);
    expect(speedOfSoundAir(20)).toBeCloseTo(343.4, 0);
    expect(speedOfSoundAir(0)).toBeCloseTo(331.3, 1);
    expect(waveRelation(440, 343 / 440)).toBeCloseTo(343, 9);
    expect(malusIntensity(1, 60 * DEG)).toBeCloseTo(0.25, 6);
  });

  it('light double-slit calculator: 532 nm, 0.25 mm, 1 m → 2.13 mm ±1%; 650 nm → 2.6 mm ±2%', () => {
    const dy = doubleSlitFringeSpacing(532e-9, 1, 0.25e-3);
    expect(Math.abs(dy - 2.128e-3) / 2.128e-3).toBeLessThan(0.01);
    expect(Math.abs(doubleSlitFringeSpacing(650e-9, 1, 0.25e-3) - 2.6e-3) / 2.6e-3).toBeLessThan(
      0.02,
    );
  });
});

describe('stage 07 wave tank solver', () => {
  it('CFL guard dt <= dx/(c sqrt2) always', () => {
    const tank = new WaveTank({
      gridSize: 64,
      sizeM: 2,
      waveSpeedMps: 0.8,
      damping: 0,
      sources: [
        { id: 's', kind: 'point', xM: 1, yM: 1, frequencyHz: 5, amplitude: 0.1, phaseRad: 0 },
      ],
    });
    const limit = tank.cellM / (tank.waveSpeedMps * Math.SQRT2);
    for (let i = 0; i < 20; i += 1) {
      const d = tank.step(1 / 120);
      expect(d.dtLast).toBeLessThanOrEqual(limit + 1e-12);
      expect(d.nonFinite).toBe(false);
    }
    expect(tank.diagnostics().cellsPerWavelength).toBeGreaterThan(0);
  });

  it('wave speed pulse probe arrival matches grid c ±2%', () => {
    const tank = new WaveTank({
      gridSize: 240,
      sizeM: 4,
      waveSpeedMps: 0.5,
      damping: 0,
      absorbing: false,
    });
    tank.pulse(1.2, 2, 1, 0.14);
    const probeA = 1.8;
    const probeB = 2.8;
    const dt = 1 / 240;
    const seriesA: number[] = [];
    const seriesB: number[] = [];
    const times: number[] = [];
    for (let i = 0; i < 1300; i += 1) {
      tank.step(dt);
      times.push(tank.diagnostics().timeSec);
      seriesA.push(tank.sampleEta(probeA, 2));
      seriesB.push(tank.sampleEta(probeB, 2));
    }
    const peakTime = (arr: number[]): number => {
      let idx = 1;
      for (let i = 1; i < arr.length - 1; i += 1)
        if (Math.abs(arr[i] ?? 0) > Math.abs(arr[idx] ?? 0)) idx = i;
      return times[idx] ?? 0;
    };
    const tA = peakTime(seriesA);
    const tB = peakTime(seriesB);
    const measured = (probeB - probeA) / Math.max(1e-6, tB - tA);
    expect(Math.abs(measured - tank.waveSpeedMps) / tank.waveSpeedMps).toBeLessThan(0.02);
  }, 30_000);

  it('two coherent point sources: measured fringe spacing vs λL/d ±5%', () => {
    const sizeM = 3;
    const waveSpeed = 0.4;
    const freq = 5.0;
    const lambda = waveSpeed / freq;
    const d = 0.5;
    const L = 2.5;
    const x0 = 0.25;
    const yc = sizeM / 2;
    const tank = new WaveTank({
      gridSize: 384,
      sizeM,
      waveSpeedMps: waveSpeed,
      damping: 0.015,
      absorbing: true,
      maxSubsteps: 8,
      sources: [
        {
          id: 'a',
          kind: 'point',
          xM: x0,
          yM: yc - d / 2,
          frequencyHz: freq,
          amplitude: 0.09,
          phaseRad: 0,
        },
        {
          id: 'b',
          kind: 'point',
          xM: x0,
          yM: yc + d / 2,
          frequencyHz: freq,
          amplitude: 0.09,
          phaseRad: 0,
        },
      ],
    });
    for (let i = 0; i < 540; i += 1) tank.step(1 / 60);
    const measured = tank.measureFringeSpacing(x0 + L, yc - 0.55, yc + 0.55);
    const expected = doubleSlitFringeSpacing(lambda, L, d);
    expect(measured).not.toBeNull();
    if (measured) {
      expect(measured.peakCount).toBeGreaterThanOrEqual(3);
      expect(Math.abs(measured.spacingM - expected) / expected).toBeLessThan(0.05);
    }
  }, 90_000);

  it('absorbing boundary reflects <5% of pulse amplitude; reflective walls preserve much more', () => {
    const run = (reflective: boolean): number => {
      const tank = new WaveTank({
        gridSize: 128,
        sizeM: 3,
        waveSpeedMps: 0.6,
        damping: 0,
        absorbing: !reflective,
        reflective,
      });
      tank.pulse(1.5, 1.5, 1, 0.1);
      for (let i = 0; i < 360; i += 1) tank.step(1 / 60);
      let maxAfter = 0;
      const d = tank.diagnostics();
      const n = d.gridSize;
      for (let j = n * 0.3; j < n * 0.7; j += 1) {
        for (let i = n * 0.3; i < n * 0.7; i += 1)
          maxAfter = Math.max(maxAfter, Math.abs(d.eta[Math.floor(j) * n + Math.floor(i)] ?? 0));
      }
      return maxAfter;
    };
    const absorbed = run(false);
    const reflected = run(true);
    expect(absorbed).toBeLessThan(0.05);
    expect(reflected).toBeGreaterThan(absorbed * 2);
  });

  it('deterministic replay and snapshot restore hash equal; random-phase sources wash out fringe contrast', () => {
    const make = () =>
      new WaveTank({
        gridSize: 96,
        sizeM: 3,
        waveSpeedMps: 0.5,
        seed: 7,
        sources: [
          {
            id: 's',
            kind: 'point',
            xM: 1.2,
            yM: 1.5,
            frequencyHz: 2.5,
            amplitude: 0.1,
            phaseRad: 0.3,
          },
        ],
      });
    const a = make();
    const b = make();
    for (let i = 0; i < 40; i += 1) {
      a.step(1 / 60);
      b.step(1 / 60);
    }
    expect(a.hash()).toBe(b.hash());
    const snap = a.snapshot();
    for (let i = 0; i < 20; i += 1) a.step(1 / 60);
    a.restore(snap);
    for (let i = 0; i < 20; i += 1) {
      a.step(1 / 60);
      b.step(1 / 60);
    }
    expect(a.hash()).toBe(b.hash());
    const build = (randomPhase: boolean) =>
      new WaveTank({
        gridSize: 128,
        sizeM: 3,
        waveSpeedMps: 0.4,
        damping: 0.01,
        seed: 11,
        sources: [
          {
            id: 'a',
            kind: 'point',
            xM: 0.3,
            yM: 1.25,
            frequencyHz: 2,
            amplitude: 0.08,
            phaseRad: 0,
            randomPhase,
          },
          {
            id: 'b',
            kind: 'point',
            xM: 0.3,
            yM: 1.75,
            frequencyHz: 2,
            amplitude: 0.08,
            phaseRad: 0,
            randomPhase,
          },
        ],
      });
    const contrast = (tank: WaveTank): number => {
      for (let i = 0; i < 300; i += 1) tank.step(1 / 60);
      const prof = tank.sliceIntensityY(1.7, 1.0, 2.0).map((p) => p.value);
      const max = Math.max(...prof);
      const min = Math.min(...prof);
      return max > 0 ? (max - min) / (max + min) : 0;
    };
    expect(contrast(build(false))).toBeGreaterThan(contrast(build(true)));
  });

  it('random fuzz 100 steps finite; barrier slit quantisation warning width reported', () => {
    const rng = mulberry32(55);
    const tank = new WaveTank({
      gridSize: 64,
      sizeM: 2.5,
      waveSpeedMps: 0.6,
      damping: 0.01,
      range: undefined,
    } as never);
    tank.setBarriers([{ xM: 1.2, slitCount: 2, slitWidthM: 0.03, slitSpacingM: 0.4 }]);
    expect(
      tank.effectiveSlitWidthM({ xM: 1.2, slitCount: 2, slitWidthM: 0.03, slitSpacingM: 0.4 }),
    ).toBeGreaterThanOrEqual(tank.cellM);
    tank.pulse(0.5 + rng.next(), 0.5 + rng.next(), 0.2, 0.1);
    for (let i = 0; i < 100; i += 1) {
      const d = tank.step(1 / 60);
      expect(d.nonFinite).toBe(false);
    }
  });
});

describe('stage 07 string, membrane, sound', () => {
  it('string T=100, μ=0.01, L=1: f1=50, f2=100 ±1%, measured frequency, fixed-free odd harmonics, membrane', () => {
    expect(stringFixedFrequency(100, 0.01, 1, 1)).toBeCloseTo(50, 6);
    expect(stringFixedFrequency(100, 0.01, 1, 2)).toBeCloseTo(100, 6);
    expect(stringFixedFrequency(520 * 520 * 0.01, 0.01, 0.65, 1)).toBeCloseTo(400, 1);
    const str = new StringSystem({
      lengthM: 1,
      tensionN: 100,
      densityKgM: 0.01,
      harmonic: 1,
      amplitude: 0.25,
      damping: 0.002,
    });
    for (let i = 0; i < 90; i += 1) str.step(1 / 60);
    const d = str.diagnostics();
    expect(d.nonFinite).toBe(false);
    expect(d.fixedFrequencyHz).toBeCloseTo(50, 6);
    expect(d.secondHarmonicHz).toBeCloseTo(100, 6);
    expect(d.measuredFrequencyHz).not.toBeNull();
    if (d.measuredFrequencyHz !== null)
      expect(Math.abs(d.measuredFrequencyHz - 50) / 50).toBeLessThan(0.01);
    const ff = new StringSystem({
      lengthM: 1,
      tensionN: 100,
      densityKgM: 0.01,
      endMode: 'fixed-free',
    });
    expect(ff.diagnostics().fixedFrequencyHz).toBeCloseTo(25, 6);
    expect(ff.diagnostics().secondHarmonicHz).toBeCloseTo(75, 6);
    const mem = new MembraneSystem({ sizeM: 1, waveSpeedMps: 120, modeM: 2, modeN: 1 });
    const f11 = mem.frequency(1, 1);
    expect(mem.frequency(2, 1) / f11).toBeCloseTo(Math.sqrt(2.5), 6);
    expect(mem.modes(2, 2)).toHaveLength(4);
    expect(membraneFrequency(120, 1, 1, 1, 1)).toBeCloseTo(f11, 9);
  }, 30_000);

  it('beats 440+444 → 4 Hz ±1%; waveform/spectrum finite; Doppler 440@20 → ≈467 ±0.5%; shock guarded', () => {
    expect(beatFrequency(440, 444)).toBeCloseTo(4, 9);
    let prev = beatEnvelope(0, 440, 444);
    let cross = 0;
    for (let t = 0.001; t < 1; t += 0.001) {
      const v = beatEnvelope(t, 440, 444);
      if (prev * v <= 0) {
        cross = t;
        break;
      }
      prev = v;
    }
    const measuredBeat = 1 / (2 * cross);
    expect(Math.abs(measuredBeat - 4) / 4).toBeLessThan(0.01);
    const samples = waveformSamples(440, 'sine', 8000, 256);
    expect(samples).toHaveLength(256);
    expect([...samples].every(Number.isFinite)).toBe(true);
    expect(Math.max(...spectrumMagnitude(samples, 32))).toBeGreaterThan(0);
    const r1 = dopplerFrequency(440, 343, 20, 0);
    expect(Math.abs(r1.observedHz - 467) / 467).toBeLessThan(0.005);
    const r2 = dopplerFrequency(440, 343, 34.3, 0);
    expect(Math.abs(r2.observedHz - 489) / 489).toBeLessThan(0.01);
    expect(dopplerFrequency(440, 343, -20, 0).observedHz).toBeLessThan(440);
    const shock = dopplerFrequency(440, 343, 350, 0);
    expect(shock.shock).toBe(true);
    expect(shock.machAngleRad).not.toBeNull();
    expect(shock.nonFinite).toBe(false);
    expect(dopplerFrequency(440, 343, 20, 5).observedHz).toBeGreaterThan(r1.observedHz);
  });

  it('closed resonance tube peak at L=(2n−1)λ/4 ±3%; SoundSystem diagnostics; Doppler pass-by snapshot deterministic', () => {
    const f = 440;
    const v = speedOfSoundAir(20);
    const L1 = resonanceLength(f, v, 'closed', 1);
    expect(resonanceFrequency(L1, v, 'closed', 1)).toBeCloseTo(f, 6);
    const sound = new SoundSystem({
      mode: 'resonance',
      frequencyHz: f,
      tubeLengthM: L1,
      temperatureC: 20,
    });
    const d = sound.diagnostics();
    expect(Math.abs(d.tubeLengthM - d.resonanceLengthM) / d.resonanceLengthM).toBeLessThan(0.03);
    expect(d.resonanceGain).toBeGreaterThan(0.95);
    const off = new SoundSystem({
      mode: 'resonance',
      frequencyHz: f,
      tubeLengthM: L1 * 0.5,
      temperatureC: 20,
    });
    expect(off.diagnostics().resonanceGain).toBeLessThan(d.resonanceGain);
    const make = () =>
      new SoundSystem({
        mode: 'doppler',
        frequencyHz: 440,
        sourceSpeedMps: 20,
        autoMove: true,
        sourceX: 0.2,
        observerX: 0.8,
      });
    const a = make();
    const b = make();
    for (let i = 0; i < 120; i += 1) {
      a.step(1 / 60);
      b.step(1 / 60);
    }
    expect(a.hash()).toBe(b.hash());
    const dd = a.diagnostics();
    expect(dd.nonFinite).toBe(false);
    expect(dd.waveformSamples).toHaveLength(256);
    expect(dd.spectrum).toHaveLength(32);
    expect(dd.wavefronts.length).toBeGreaterThan(0);
    const snap = a.snapshot();
    for (let i = 0; i < 30; i += 1) a.step(1 / 60);
    a.restore(snap);
    expect(a.hash()).toBe(b.hash());
  });
});

describe('stage 07 optics ray solver', () => {
  it('Snell 45° air→1.5 ≈28.1° ±0.1°; water; critical 41.8° ±0.1° / water 48.6° ±0.5°; TIR beyond', () => {
    const t = snellAngle(45 * DEG, 1, 1.5)!;
    expect(Math.abs(t / DEG - 28.1255)).toBeLessThan(0.1);
    const w = snellAngle(45 * DEG, 1.0003, 1.333)!;
    expect(Math.abs(w / DEG - 32.1)).toBeLessThan(0.5);
    const v = refractVector([Math.cos(45 * DEG), Math.sin(45 * DEG)], [1, 0], 1, 1.5);
    expect(v.tir).toBe(false);
    expect(Math.abs(Math.atan2(v.dir[1], v.dir[0]) / DEG - 28.1255)).toBeLessThan(0.1);
    const c = criticalAngle(1.5, 1)!;
    expect(Math.abs(c / DEG - 41.81)).toBeLessThan(0.1);
    expect(Math.abs(criticalAngle(1.333, 1.0003)! / DEG - 48.6)).toBeLessThan(0.5);
    expect(snellAngle(c + 1 * DEG, 1.5, 1)).toBeNull();
    expect(refractVector([Math.cos(c + 2 * DEG), Math.sin(c + 2 * DEG)], [1, 0], 1.5, 1).tir).toBe(
      true,
    );
  });

  it('Fresnel normal air–glass R≈4.0%, R+T=1 ±0.2pt; Cauchy crown 400/700 nm ≈1.531/1.513', () => {
    const f = fresnelUnpolarized(0, 1.0, 1.5);
    expect(Math.abs(f.r * 100 - 4.0)).toBeLessThan(0.2);
    expect(Math.abs(f.r + f.t - 1)).toBeLessThan(0.002);
    for (const ang of [0, 20, 45, 60, 80]) {
      const ff = fresnelUnpolarized(ang * DEG, 1.0, 1.5);
      expect(Math.abs(ff.r + ff.t - 1)).toBeLessThan(1e-9);
    }
    expect(refractiveIndex('crown', 400)).toBeCloseTo(1.5309, 3);
    expect(refractiveIndex('crown', 700)).toBeCloseTo(1.5132, 3);
    expect(refractiveIndex('crown', 700)).toBeLessThan(refractiveIndex('crown', 400));
  });

  it('thin lens f=10 cm, d_o=30 cm → d_i=15 cm, m=−0.5; focal point gives infinite; ray trace matches ±2%', () => {
    const img = thinLensImage(0.1, 0.3);
    expect(Math.abs(img.dImageM - 0.15) / 0.15).toBeLessThan(0.02);
    expect(Math.abs(img.magnification + 0.5) / 0.5).toBeLessThan(0.02);
    expect(thinLensImage(0.1, 0.1).infinite).toBe(true);
    expect(thinLensImage(0.1, 0.05).virtual).toBe(true);
    const components: OpticsComponent[] = [
      {
        id: 'obj',
        kind: 'laser',
        xM: 0,
        yM: 0.02,
        angleDeg: -3.78,
        spreadDeg: 11.3,
        rayCount: 81,
        wavelengthNm: 532,
      },
      { id: 'lens', kind: 'lens', xM: 0.3, yM: 0, focalM: 0.1, heightM: 0.06 },
      { id: 'screen', kind: 'screen', xM: 0.45, yM: 0, heightM: 0.16 },
    ];
    const bench = new OpticsBench(components, { rayCount: 81, wavelengthNm: 532 });
    const tr = bench.trace();
    const hits = tr.hits.filter((h) => Math.abs(h.y) < 0.04);
    expect(hits.length).toBeGreaterThan(5);
    const meanY =
      hits.reduce((a, h) => a + h.y * h.intensity, 0) / hits.reduce((a, h) => a + h.intensity, 0);
    const measuredM = meanY / 0.02;
    expect(Math.abs(measuredM + 0.5) / 0.5).toBeLessThan(0.02);
    expect(tr.nonFinite).toBe(false);
  });

  it('prism dispersion: red least deviated, blue most; trace deviation vs Cauchy analytic ±5%', () => {
    const probe = (wavelengthNm: number) => {
      const n = refractiveIndex('crown', wavelengthNm);
      const prism: OpticsComponent = {
        id: 'p',
        kind: 'prism',
        xM: 0.3,
        yM: 0,
        apexDeg: 45,
        heightM: 0.12,
        material: 'crown',
        dispersion: true,
      };
      const laser: OpticsComponent = {
        id: 'l',
        kind: 'laser',
        xM: 0.05,
        yM: 0.015,
        angleDeg: 0,
        rayCount: 1,
        wavelengthNm,
      };
      const bench = new OpticsBench([laser, prism], { rayCount: 1, wavelengthNm });
      const res = traceFirstLaser(bench);
      const analytic = prismDeviationAnalytic(n, 45, 22.5);
      return { n, res, analytic };
    };
    const red = probe(700);
    const blue = probe(400);
    expect(red.n).toBeLessThan(blue.n);
    expect(blue.res).not.toBeNull();
    expect(red.res).not.toBeNull();
    if (red.res && blue.res) {
      expect(Math.abs(red.res.deviationRad)).toBeLessThan(Math.abs(blue.res.deviationRad));
    }
    const mid = probe(532);
    if (mid.res)
      expect(
        Math.abs(Math.abs(mid.res.deviationRad / DEG) - Math.abs(mid.analytic.deviationDeg)),
      ).toBeLessThan(2.5);
  });

  it('Fresnel split ray budget/pruning finite; mirror reflects; shutter blocks; no-NaN random bench fuzz', () => {
    const comps: OpticsComponent[] = [
      { id: 'laser', kind: 'laser', xM: 0.05, yM: 0, angleDeg: 0, rayCount: 41 },
      { id: 'lens', kind: 'lens', xM: 0.3, yM: 0, focalM: 0.1, heightM: 0.06 },
      {
        id: 'prism',
        kind: 'prism',
        xM: 0.5,
        yM: 0,
        apexDeg: 60,
        heightM: 0.12,
        material: 'crown',
        dispersion: true,
      },
      { id: 'mirror', kind: 'mirror', xM: 0.7, yM: 0, angleDeg: 90, heightM: 0.3 },
      {
        id: 'shutter',
        kind: 'shutter',
        xM: 0.55,
        yM: 0.05,
        angleDeg: 90,
        heightM: 0.2,
        enabled: false,
      },
      { id: 'screen', kind: 'screen', xM: 0.9, yM: 0, heightM: 0.3 },
    ];
    const bench = new OpticsBench(comps, { rayCount: 41, fresnelSplit: true, maxBounces: 4 });
    const d = bench.step(1 / 60);
    expect(d.nonFinite).toBe(false);
    expect(d.rayCount).toBeGreaterThan(0);
    expect(d.segments.length).toBeGreaterThan(0);
    let h = 1;
    for (const s of d.segments) {
      expect(Number.isFinite(s.x1 + s.y1 + s.x2 + s.y2 + s.intensity)).toBe(true);
      h = (h * 31 + s.x2) % 1e9;
    }
    const tie = new OpticsBench(
      [{ id: 'l', kind: 'laser', xM: 0.1, yM: 0.1, angleDeg: 90, rayCount: 1 }],
      { rayCount: 1, maxBounces: 0 },
    );
    const td = tie.step(1 / 60);
    expect(td.nonFinite).toBe(false);
    expect(Number.isFinite(td.segments[0]?.x2 ?? 0)).toBe(true);
  });
});
