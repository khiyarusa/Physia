import { describe, expect, it } from 'vitest';
import { RQ_CONFIG } from '../../src/config/relativity-quantum';
import {
  balmerWavelengthNm,
  boxEnergyEv,
  boxNodes,
  boxPsi,
  boxSuperpositionPeriodSec,
  buildSlitCdf,
  doubleSlitFringeSpacingM,
  doubleSlitIntensity,
  electronWavelengthM,
  hydrogenEnergyEv,
  maxPhotoelectronEv,
  partialVisibility,
  photonEnergyEv,
  radialProbability,
  radialWavefunction,
  sampleSlitHit,
  stoppingPotentialV,
  thresholdWavelengthNm,
  tunnelingApprox,
  tunnelingExact,
  gaussianPacketMoments,
} from '../../src/sim/quantum/wave';
import {
  aberrationCosTheta,
  betaFromGamma,
  dopplerFactor,
  energyFromMomentum,
  gammaFromBeta,
  invariantInterval,
  inverseLorentz,
  lengthContraction,
  lightClockPeriodSec,
  lorentzTransform,
  massEnergyJules,
  momentumEnergy,
  timeDilation,
  twinJourney,
  velocityAdd,
} from '../../src/sim/relativity/sr';
import { createSimRng } from '../../src/sim/rng';

const C = RQ_CONFIG.constants.c;

describe('stage 10 relativity core', () => {
  it('γ grid and beta clamp / limit', () => {
    for (let i = 0; i <= 10; i += 1) {
      const b = i === 10 ? 0.999 : i / 10;
      expect(Math.abs(gammaFromBeta(b) - 1 / Math.sqrt(1 - b * b))).toBeLessThan(1e-12);
    }
    expect(gammaFromBeta(0)).toBe(1);
    expect(Math.abs(gammaFromBeta(0.8) - 1.6666667)).toBeLessThan(1e-5);
    expect(gammaFromBeta(1.5)).toBe(gammaFromBeta(RQ_CONFIG.relativity.maxBeta));
    expect(betaFromGamma(1)).toBe(0);
  });
  it('worked examples: β=0.8 → γ=1.667, ship clock 6↔lab 10 y, 100 m→60 m transverse unchanged', () => {
    const td = timeDilation(6, 0.8);
    expect(Math.abs(td.gamma - 1.6666667)).toBeLessThan(1e-5);
    expect(Math.abs(td.labTimeSec - 10)).toBeLessThan(1e-5);
    const lc = lengthContraction(100, 0.8);
    expect(Math.abs(lc.labLengthM - 60)).toBeLessThan(1e-5);
    expect(lc.transverseLengthM).toBe(100);
    expect(lightClockPeriodSec(1.5, 0.8)).toBeCloseTo(((1.5 * 2) / C) * (1 / 0.6), 12);
  });
  it('velocity addition 0.5c + 0.5c = 0.8c and light stays c', () => {
    const u = velocityAdd(0.5 * C, 0.5 * C);
    expect(Math.abs(u / C - 0.8)).toBeLessThan(1e-12);
    for (const b of [0, 0.2, 0.5, 0.8, 0.99]) {
      expect(Math.abs(velocityAdd(C, b * C) / C - 1)).toBeLessThan(1e-9);
      expect(Math.abs(velocityAdd(-C, b * C) / C + 1)).toBeLessThan(1e-9);
    }
  });
  it('Doppler β=0.6 approach factor 2.0, recede 0.5', () => {
    expect(dopplerFactor(0.6, true)).toBeCloseTo(2, 9);
    expect(dopplerFactor(0.6, false)).toBeCloseTo(0.5, 9);
  });
  it('Lorentz roundtrip and interval invariance', () => {
    const p = lorentzTransform(5, 3, 0.6);
    const back = inverseLorentz(p.ctPrime, p.xPrime, 0.6);
    expect(back.ct).toBeCloseTo(5, 9);
    expect(Math.abs(back.x - 3)).toBeLessThan(1e-6);
    const i1 = invariantInterval(5 / C, 3);
    const i2 = invariantInterval(p.ctPrime / C, p.xPrime);
    expect(Math.abs(i1 - i2)).toBeLessThan(1e-6 * Math.abs(i1) + 1e-9);
  });
  it('momentum/energy electron β=0.99 → γ=7.09, KE=3.11 MeV; E=mc² 1 g ≈ 9e13 J', () => {
    const pe = momentumEnergy(9.1093837e-31, 0.99);
    expect(Math.abs(pe.gamma - 7.0888)).toBeLessThan(0.01);
    expect(Math.abs(pe.kineticEnergyJ / 1.602176634e-13 - 3.11)).toBeLessThan(0.02);
    expect(energyFromMomentum(9.1093837e-31, pe.momentumKgMps)).toBeCloseTo(pe.totalEnergyJ, 9);
    const me = massEnergyJules(0.001);
    expect(Math.abs(me.energyJ - 8.98755e13) / 8.98755e13).toBeLessThan(1e-4);
    expect(me.tntKg).toBeGreaterThan(20000);
    expect(aberrationCosTheta(0, 0.5)).toBeLessThan(0);
  });
  it('twin paradox 4 ly β=0.8: lab 10 y, traveler 6 y, simultaneity jump ~7.2 y', () => {
    const j = twinJourney(4, 0.8);
    expect(j.labYears).toBeCloseTo(10, 6);
    expect(j.travelerYears).toBeCloseTo(6, 6);
    expect(j.outboundLabYears).toBeCloseTo(5, 6);
    expect(j.outboundTravelerYears).toBeCloseTo(3, 6);
    expect(j.turnaroundEarthSimultaneousOutboundY).toBeCloseTo(1.8, 4);
    expect(j.turnaroundEarthSimultaneousInboundY).toBeCloseTo(8.2, 4);
    expect(j.simultaneousJumpYears).toBeCloseTo(6.4, 4);
    expect(j.travelerPositionLy(2.5)).toBeCloseTo(2, 6);
    expect(j.properTimeAt(5)).toBeCloseTo(3, 6);
  });
});

describe('stage 10 quantum core', () => {
  it('double slit λ=500 nm d=0.25 mm L=1 m → Δy=2.0 mm; electron 100 eV λ=0.123 nm', () => {
    expect(doubleSlitFringeSpacingM(500e-9, 0.25e-3, 1)).toBeCloseTo(0.002, 9);
    const lam = electronWavelengthM(100);
    expect(Math.abs(lam - 0.1227e-9) / 0.123e-9).toBeLessThan(0.01);
    expect(doubleSlitIntensity(0, 500e-9, 0.25e-3, 1, 60e-6, 1)).toBeGreaterThan(0.9);
    expect(doubleSlitIntensity(0.001, 500e-9, 0.25e-3, 1, 60e-6, 1)).toBeLessThan(0.05);
    expect(partialVisibility(0)).toBe(1);
    expect(partialVisibility(1)).toBe(0);
    let v = 0;
    let d = 0;
    for (let i = 0; i <= 20; i += 1) {
      const info = i / 20;
      v = partialVisibility(info);
      d = info;
      expect(v * v + d * d).toBeLessThanOrEqual(1 + 1e-12);
    }
  });
  it('seeded slit sampling hits peak near center and which-path removes fringes', () => {
    const lambda = 500e-9;
    const d = 0.25e-3;
    const L = 1;
    const bins = 1024;
    const yMax = 0.01;
    const cdf = buildSlitCdf(lambda, d, L, yMax, bins, 60e-6, 1);
    const rng = createSimRng(7);
    let nearCenter = 0;
    let nearDark = 0;
    for (let i = 0; i < 20000; i += 1) {
      const y = sampleSlitHit(cdf.cdf, cdf.ys, rng);
      if (Math.abs(y) < 5e-4) nearCenter += 1;
      if (Math.abs(y - 0.001) < 2e-4) nearDark += 1;
    }
    expect(nearCenter / 20000).toBeGreaterThan(0.02);
    expect(nearCenter).toBeGreaterThan(nearDark * 1.3);
    const dark = buildSlitCdf(lambda, d, L, yMax, bins, 60e-6, 0);
    const rng2 = createSimRng(7);
    let c2 = 0;
    let b2 = 0;
    for (let i = 0; i < 20000; i += 1) {
      const y = sampleSlitHit(dark.cdf, dark.ys, rng2);
      if (Math.abs(y) < 5e-4) c2 += 1;
      if (Math.abs(y - 0.001) < 2e-4) b2 += 1;
    }
    expect(Math.abs(c2 - b2) / 20000).toBeLessThan(0.12);
  });
  it('box box1 nm E1=0.376, E2=1.50, E3=3.38 eV; nodes n−1; period 3.7 fs', () => {
    expect(boxEnergyEv(1, 1e-9)).toBeCloseTo(0.376, 2);
    expect(Math.abs(boxEnergyEv(2, 1e-9) - 1.504)).toBeLessThan(0.02);
    expect(Math.abs(boxEnergyEv(3, 1e-9) - 3.384)).toBeLessThan(0.03);
    expect(boxNodes(3, 1e-9)[0]).toBeCloseTo(1e-9 / 3, 18);
    expect(boxNodes(3, 1e-9)[1]).toBeCloseTo((2 / 3) * 1e-9, 18);
    let norm = 0;
    const N = 2000;
    for (let i = 0; i < N; i += 1) {
      const x = ((i + 0.5) / N) * 1e-9;
      norm += boxPsi(2, x, 1e-9) ** 2 * (1e-9 / N);
    }
    expect(Math.abs(norm - 1)).toBeLessThan(1e-6);
    expect(boxSuperpositionPeriodSec(1, 2, 1e-9) * 1e15).toBeCloseTo(3.7, 1);
  });
  it('tunneling electron E1 V2 a0.5nm ≈0.60%, a1nm ≈3.6e-5, exact matches approx in deep barrier', () => {
    expect(Math.abs(tunnelingApprox(2, 1, 0.5e-9) - 0.006)).toBeLessThan(0.0008);
    expect(tunnelingApprox(2, 1, 1e-9)).toBeLessThan(tunnelingApprox(2, 1, 0.5e-9));
    expect(tunnelingExact(2, 1, 0.5e-9)).toBeGreaterThan(0);
    expect(Math.abs(tunnelingExact(2, 1, 0.5e-9) - 0.0235)).toBeLessThan(0.002);
    expect(tunnelingApprox(2, 2.5, 0.5e-9)).toBe(1);
  });
  it('hydrogen E_n & Balmer, 1s radial peak at a0, photoelectric Zn 250 nm Kmax=0.66 eV, 400 nm no emission', () => {
    expect(hydrogenEnergyEv(1)).toBeCloseTo(-13.6, 1);
    expect(Math.abs(balmerWavelengthNm(3, 2) - 656.3)).toBeLessThan(0.5);
    expect(Math.abs(balmerWavelengthNm(4, 2) - 486.1)).toBeLessThan(0.5);
    expect(photonEnergyEv(656.3)).toBeCloseTo(1.889, 2);
    const a0 = RQ_CONFIG.constants.a0;
    let maxR = 0;
    let peakR = 0;
    for (let i = 1; i <= 300; i += 1) {
      const r = (i / 100) * a0;
      const p = radialProbability(1, 0, r);
      if (p > maxR) {
        maxR = p;
        peakR = r;
      }
    }
    expect(Math.abs(peakR / a0 - 1)).toBeLessThan(0.1);
    expect(radialWavefunction(3, 2, 10 * a0)).toBeGreaterThan(0);
    expect(Math.abs(maxPhotoelectronEv(4.3, 250) - 0.66)).toBeLessThan(0.03);
    expect(maxPhotoelectronEv(4.3, 400)).toBeLessThan(0);
    expect(stoppingPotentialV(4.3, 250)).toBeCloseTo(0.66, 2);
    expect(thresholdWavelengthNm(4.3)).toBeCloseTo(288.3, 0);
  });
  it('uncertainty Gaussian packet ΔxΔp ≥ ħ/2 with equality at minimum', () => {
    for (const sx of [2e-11, 1e-10, 1e-9]) {
      const m = gaussianPacketMoments(sx);
      expect(m.aboveMinimum).toBe(true);
      expect(m.productJ).toBeGreaterThanOrEqual(m.minProductJ * (1 - 1e-12));
      expect(m.deltaPM).toBeCloseTo(RQ_CONFIG.constants.hbar / 2 / sx, 20);
    }
  });
});
