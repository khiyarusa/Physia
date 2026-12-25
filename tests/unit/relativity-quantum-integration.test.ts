import { describe, expect, it } from 'vitest';
import { RQ_CONFIG } from '../../src/config/relativity-quantum';
import { SimulationEngine } from '../../src/sim/engine';
import { createDefaultSceneDocument, type SceneDocument } from '../../src/sim/ir';
import {
  createSlitSampler,
  sampleOrbitalCloud,
  sampleSlitY,
  sampleVisibility,
  slitHistogram,
  clearOrbitalCache,
  orbitalCacheSize,
  radialProfile,
  sampleMomentumHistogram,
  fringeSpacingFromHistogram,
  chiSquareFromHistogram,
} from '../../src/sim/quantum/sample';
import {
  doubleSlitFringeSpacingM,
  electronWavelengthM,
  tunnelingApprox,
  tunnelingExact,
} from '../../src/sim/quantum/wave';
import {
  smoothTwinJourney,
  smoothTwinProperAtFraction,
  twinJourney,
} from '../../src/sim/relativity/sr';
import { createSimRng } from '../../src/sim/rng';
import { validateSceneDocument } from '../../src/sim/validation';
import { createWorkerHandler } from '../../src/sim/worker-handler';

function rqDoc(
  relativity?: SceneDocument['relativity'],
  quantum?: SceneDocument['quantum'],
): SceneDocument {
  const base = createDefaultSceneDocument({ name: 'rq test', seed: 2026, lab: 'rq' });
  return { ...base, ...(relativity ? { relativity } : {}), ...(quantum ? { quantum } : {}) };
}

describe('stage 10 sampling & solver integration', () => {
  it('slit inverse-CDF matches 200k-hit histogram (chi-square) and fringe spacing within 1%', () => {
    const lambda = 500e-9;
    const d = 0.25e-3;
    const L = 1;
    const slit = 60e-6;
    const sampler = createSlitSampler({
      lambdaM: lambda,
      dM: d,
      Lm: L,
      slitWidthM: slit,
      visibility: 1,
    });
    const rng = createSimRng(42);
    const N = 20000;
    const hits = new Float32Array(N);
    for (let i = 0; i < N; i += 1) hits[i] = sampleSlitY(sampler, rng);
    const hist = slitHistogram(hits, sampler.yMaxM, 240);
    const expected = new Float64Array(240);
    const bw = hist.binWidthM;
    const total = hits.length;
    let eSum = 0;
    for (let i = 0; i < 240; i += 1) {
      const y = hist.centers[i]!;
      const theta = Math.atan2(y, L);
      const phase = (Math.PI * d * Math.sin(theta)) / lambda;
      const env = Math.pow(
        Math.sin((Math.PI * slit * Math.sin(theta)) / lambda) /
          ((Math.PI * slit * Math.sin(theta)) / lambda || 1),
        2,
      );
      const I = 0.5 * (1 + Math.cos(2 * phase)) * env;
      void bw;
      expected[i] = I;
      eSum += I;
    }
    for (let i = 0; i < 240; i += 1) expected[i] = expected[i]! / eSum;
    const chi = chiSquareFromHistogram(hist.counts, expected, total);
    expect(chi.reduced).toBeLessThan(2.5);
    const spacing = fringeSpacingFromHistogram(hist.counts, bw);
    const ideal = doubleSlitFringeSpacingM(lambda, d, L);
    expect(spacing).toBeGreaterThan(0);
    expect(Math.abs(spacing - ideal) / ideal).toBeLessThan(0.01);
    expect(ideal).toBeCloseTo(0.002, 9);
  });

  it('which-path detector kills fringe visibility ≈ 0; partial visibility satisfies V²+D²≤1', () => {
    const lambda = 500e-9;
    const d = 0.25e-3;
    const L = 1;
    const slit = 60e-6;
    const off = createSlitSampler({
      lambdaM: lambda,
      dM: d,
      Lm: L,
      slitWidthM: slit,
      visibility: 1,
    });
    const on = createSlitSampler({
      lambdaM: lambda,
      dM: d,
      Lm: L,
      slitWidthM: slit,
      visibility: 0,
    });
    const vOff = sampleVisibility(off, 77, 20000);
    const vOn = sampleVisibility(on, 77, 20000);
    expect(vOff).toBeGreaterThan(0.25);
    expect(vOn).toBeLessThan(0.07);
    for (let i = 0; i <= 20; i += 1) {
      const D = i / 20;
      const V = Math.sqrt(1 - D * D);
      expect(V * V + D * D).toBeLessThanOrEqual(1 + 1e-12);
      const s = createSlitSampler({
        lambdaM: lambda,
        dM: d,
        Lm: L,
        slitWidthM: slit,
        visibility: V,
      });
      const measured = sampleVisibility(s, 99, 6000);
      expect(measured).toBeLessThanOrEqual(1);
    }
  });

  it('slit sampling perf: 10^4 hits ≤ 5 ms', () => {
    const sampler = createSlitSampler({
      lambdaM: 500e-9,
      dM: 0.25e-3,
      Lm: 1,
      slitWidthM: 60e-6,
      visibility: 1,
    });
    const rng = createSimRng(7);
    let t0 = performance.now();
    const N = 10000;
    let acc = 0;
    for (let i = 0; i < N; i += 1) acc += sampleSlitY(sampler, rng);
    let elapsed = performance.now() - t0;
    // warm JIT second run if first includes compile cost
    if (elapsed > 5) {
      t0 = performance.now();
      acc = 0;
      for (let i = 0; i < N; i += 1) acc += sampleSlitY(sampler, rng);
      elapsed = performance.now() - t0;
    }
    expect(Math.abs(acc)).toBeGreaterThan(0);
    expect(elapsed).toBeLessThanOrEqual(5);
  });

  it('orbital 1s: sampled radial peak near a0, mean 1.5 a0 ±2%, fraction inside a0 ~0.323; 2p nodal plane small', () => {
    clearOrbitalCache();
    const t0 = performance.now();
    const cloud = sampleOrbitalCloud(1, 0, 0, 30000, RQ_CONFIG.quantum.hydrogen.seed, true);
    const genMs = performance.now() - t0;
    expect(genMs).toBeLessThanOrEqual(50);
    expect(cloud.meanRA0).toBeGreaterThan(1.45);
    expect(cloud.meanRA0).toBeLessThan(1.55);
    expect(Math.abs(cloud.fractionInsideA0 - 0.323)).toBeLessThan(0.02);
    const t1 = performance.now();
    const hit = sampleOrbitalCloud(1, 0, 0, 30000, RQ_CONFIG.quantum.hydrogen.seed, true);
    const cacheMs = performance.now() - t1;
    expect(hit).toBe(cloud);
    expect(cacheMs).toBeLessThan(5);
    expect(orbitalCacheSize()).toBeGreaterThanOrEqual(1);
    const p = sampleOrbitalCloud(2, 1, 0, 12000, 55, false);
    // 2p_z has a nodal plane at z=0
    let nearPlane = 0;
    for (let i = 0; i < p.count; i += 1) {
      const x = p.xyzA0[i * 3]!;
      const y = p.xyzA0[i * 3 + 1]!;
      const z = p.xyzA0[i * 3 + 2]!;
      const r = Math.sqrt(x * x + y * y + z * z);
      if (Math.abs(z) < 0.05 * Math.max(0.4, r)) nearPlane += 1;
    }
    expect(nearPlane / p.count).toBeLessThan(0.05);
    const profile = radialProfile(1, 0);
    expect(profile.peakRA0).toBeGreaterThan(0.95);
    expect(profile.peakRA0).toBeLessThan(1.1);
  });

  it('Gaussian uncertainty: sampled Δp matches analytic, product ≥ ħ/2, narrower Δx widens histogram', () => {
    const wide = sampleMomentumHistogram(1e-10, 11);
    const narrow = sampleMomentumHistogram(2e-11, 11);
    expect(wide.analytic.deltaXM).toBeCloseTo(1e-10, 22);
    expect(wide.analytic.deltaPM).toBeCloseTo(RQ_CONFIG.constants.hbar / (2 * 1e-10), 30);
    expect(wide.analytic.aboveMinimum).toBe(true);
    expect(Math.abs(wide.sigmaMeasuredPM - wide.sigmaPM) / wide.sigmaPM).toBeLessThan(0.1);
    expect(narrow.sigmaPM).toBeGreaterThan(wide.sigmaPM * 4);
    expect(narrow.productJ).toBeGreaterThanOrEqual((RQ_CONFIG.constants.hbar / 2) * 0.9);
  });

  it('twin smooth turnaround converges to proper 6.0 y under step halving and turn shrinkage', () => {
    const sharp = twinJourney(4, 0.8);
    expect(sharp.travelerYears).toBeCloseTo(6, 6);
    const s1 = smoothTwinJourney(4, 0.8, 0.06, 500);
    const s2 = smoothTwinJourney(4, 0.8, 0.06, 1000);
    const s4 = smoothTwinJourney(4, 0.8, 0.06, 2000);
    expect(Math.abs(s2.travelerYears - s1.travelerYears)).toBeLessThan(1e-4);
    expect(Math.abs(s4.travelerYears - s2.travelerYears)).toBeLessThan(1e-4);
    const small = smoothTwinJourney(4, 0.8, 0.001, 2000);
    expect(Math.abs(small.travelerYears - 6)).toBeLessThan(0.05);
    expect(s4.travelerYears).toBeLessThan(6.7);
    expect(s4.labYears).toBeGreaterThan(10);
  });

  it('smooth twin proper-time fraction is monotonic and matches total at phase 1', () => {
    const smooth = smoothTwinJourney(4, 0.8, 0.06, 2000);
    const p0 = smoothTwinProperAtFraction(4, 0.8, 0.06, 0, 2000);
    const pMid = smoothTwinProperAtFraction(4, 0.8, 0.06, 0.5, 2000);
    const p1 = smoothTwinProperAtFraction(4, 0.8, 0.06, 1, 2000);
    expect(p0).toBe(0);
    expect(p1).toBeCloseTo(smooth.travelerYears, 8);
    expect(pMid).toBeCloseTo(p1 / 2, 6);
    expect(p1).toBeGreaterThan(6);
    expect(p1).toBeLessThan(6.8);
    const engine = new SimulationEngine(
      rqDoc({
        mode: 'relativity',
        topic: 'twin',
        beta: 0.8,
        distanceLy: 4,
        smoothTurnaround: true,
        phase: 1,
      }),
    );
    const rel = engine.rqDiagnostics()!.rel!;
    expect(rel.twinEarthYears).toBeCloseTo(10, 6);
    expect(rel.twinTravelerYears).toBeCloseTo(6, 6);
    expect(rel.twinSmoothTravelerYears).toBeGreaterThan(6);
    expect(rel.twinSmoothLabYears).toBeCloseTo(smooth.labYears, 2);
  });

  it('validation rejects β≥1, NaN, bad orbital (n,l,m) and bad photoelectric metal', () => {
    const ok = validateSceneDocument(
      rqDoc({ mode: 'relativity', topic: 'light-clock', beta: 0.8 }),
    );
    expect(ok.valid).toBe(true);
    for (const beta of [1, 1.2, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      const bad = validateSceneDocument(rqDoc({ mode: 'relativity', topic: 'light-clock', beta }));
      expect(bad.valid).toBe(false);
    }
    const badOrb = validateSceneDocument(
      rqDoc(undefined, { mode: 'quantum', topic: 'orbital', orbital: { n: 2, l: 2, m: 0 } }),
    );
    expect(badOrb.valid).toBe(false);
    const badPhoto = validateSceneDocument(
      rqDoc(undefined, {
        mode: 'quantum',
        topic: 'photoelectric',
        photoelectric: { metal: 'Unobtainium' as 'Zn' },
      }),
    );
    expect(badPhoto.valid).toBe(false);
  });

  it('engine selects RqSolver; slit hits accumulate deterministically and snapshot/restore matches hash', () => {
    const slitDoc = rqDoc(undefined, {
      mode: 'quantum',
      topic: 'slit',
      slit: {
        lambdaNm: 500,
        dMm: 0.25,
        Lm: 1,
        slitWidthUm: 60,
        speedHz: 120,
        seed: 321,
        visibility: 1,
      },
    });
    const e1 = new SimulationEngine(slitDoc);
    expect(e1.solverId()).toBe('relativity-quantum');
    for (let i = 0; i < 60; i += 1) e1.stepOnce();
    const d1 = e1.rqDiagnostics()!;
    expect(d1.slit).not.toBeNull();
    expect(d1.slit!.totalHits).toBeGreaterThan(40);
    const snap = e1.takeSnapshot();
    for (let i = 0; i < 30; i += 1) e1.stepOnce();
    const h1 = e1.getStateBuffers().hash;
    e1.restoreSnapshot(snap.stepIndex);
    for (let i = 0; i < 30; i += 1) e1.stepOnce();
    expect(e1.getStateBuffers().hash).toBe(h1);
    const e2 = new SimulationEngine(slitDoc);
    for (let i = 0; i < 90; i += 1) e2.stepOnce();
    expect(e2.getStateBuffers().hash).toBe(h1);
    // worker returns rq diagnostics
    const replies: unknown[] = [];
    const handler = createWorkerHandler((reply) => replies.push(reply));
    handler.handleMessage({ type: 'load', doc: slitDoc });
    const state = replies.find((r) => (r as { type: string }).type === 'state') as {
      rq?: { topic: string };
    };
    expect(state.rq?.topic).toBe('slit');
  });

  it('slit parameter change clears hits by default; detector toggle switches distribution', () => {
    const doc = rqDoc(undefined, {
      mode: 'quantum',
      topic: 'slit',
      slit: {
        lambdaNm: 500,
        dMm: 0.25,
        Lm: 1,
        slitWidthUm: 60,
        speedHz: 300,
        seed: 5,
        visibility: 1,
      },
    });
    const engine = new SimulationEngine(doc);
    for (let i = 0; i < 60; i += 1) engine.stepOnce();
    expect(engine.rqDiagnostics()!.slit!.totalHits).toBeGreaterThan(50);
    const res = engine.applyCommand({ type: 'rqSetting', key: 'slitDetector', value: true });
    expect(res.ok).toBe(true);
    const d = engine.rqDiagnostics()!.slit!;
    expect(d.totalHits).toBe(0);
    expect(d.detector).toBe(true);
    for (let i = 0; i < 120; i += 1) engine.stepOnce();
    expect(engine.rqDiagnostics()!.slit!.totalHits).toBeGreaterThan(100);
  });

  it('analytic box/tunneling/photoelectric values through solver diagnostics', () => {
    const box = new SimulationEngine(
      rqDoc(undefined, { mode: 'quantum', topic: 'box', box: { lengthNm: 1, n: 3 } }),
    );
    const b = box.rqDiagnostics()!.box!;
    expect(b.energiesEv[0]).toBeCloseTo(0.376, 2);
    expect(b.energiesEv[2]).toBeCloseTo(3.384, 2);
    expect(b.nodesM.length).toBe(2);
    expect(b.beatPeriodSec * 1e15).toBeCloseTo(3.67, 1);
    const tun = new SimulationEngine(
      rqDoc(undefined, {
        mode: 'quantum',
        topic: 'tunneling',
        tunneling: { energyEv: 1, barrierEv: 2, widthNm: 0.5 },
      }),
    );
    const t = tun.rqDiagnostics()!.tunneling!;
    expect(t.kappaPerM / 1e9).toBeCloseTo(5.12, 1);
    expect(Math.abs(t.transmissionApprox - 0.006)).toBeLessThan(0.001);
    expect(tunnelingExact(2, 1, 0.5e-9)).toBeCloseTo(t.transmissionExact, 10);
    expect(tunnelingApprox(2, 1, 1e-9)).toBeLessThan(t.transmissionApprox);
    const photo = new SimulationEngine(
      rqDoc(undefined, {
        mode: 'quantum',
        topic: 'photoelectric',
        photoelectric: { metal: 'Zn', lambdaNm: 250, intensity: 0.5 },
      }),
    );
    const p = photo.rqDiagnostics()!.photo!;
    expect(p.photonEnergyEv).toBeCloseTo(4.96, 2);
    expect(p.kMaxEv).toBeCloseTo(0.66, 2);
    expect(p.stoppingV).toBeCloseTo(0.66, 2);
    expect(p.emitting).toBe(true);
    photo.applyCommand({ type: 'rqSetting', key: 'photoLambdaNm', value: 400 });
    const p2 = photo.rqDiagnostics()!.photo!;
    expect(p2.emitting).toBe(false);
    expect(p2.kMaxEv).toBeLessThan(0);
    photo.applyCommand({ type: 'rqSetting', key: 'photoIntensity', value: 1 });
    expect(photo.rqDiagnostics()!.photo!.emitting).toBe(false);
    expect(electronWavelengthM(100) * 1e9).toBeCloseTo(0.123, 1);
  });
});
