import { describe, expect, it } from 'vitest';
import { THERMO_CONFIG } from '../../src/config/thermo';
import { processAnalytic, solveCycle, defaultCycleParams } from '../../src/sim/thermo/cycles';
import { GasBox } from '../../src/sim/thermo/gas';
import {
  ConductionRod,
  boilingPointAtPressureAtm,
  calorimetryEquilibriumC,
  freeExpansionEntropyJPerK,
  materialDiffusivity,
  mixingEntropyJPerK,
  newtonCoolingStep,
  phaseEnergyForTempC,
  phaseStateFromEnergy,
  radiationPowerW,
  steadyConductionRateW,
  wienPeakM,
} from '../../src/sim/thermo/heat';
import {
  buildSpeedHistogram,
  histogramAgreement,
  maxwellBoltzmannPdf,
  speedStats,
  temperatureFromMeanSqSpeed,
} from '../../src/sim/thermo/stats';

const R = THERMO_CONFIG.constants.R;

describe('stage 09 thermodynamics core', () => {
  it('ideal gas P = nRT/V worked example ≈ 1.0e5 Pa and molar heat capacities', () => {
    const P = (1 * R * 300) / 0.02494;
    expect(Math.abs(P - 1e5) / 1e5).toBeLessThan(0.001);
    const gamma = 1.4;
    const cv = R / (gamma - 1);
    const cp = cv + R;
    expect(cv).toBeCloseTo(2.5 * R, 6);
    expect(cp - cv).toBeCloseTo(R, 9);
  });

  it('Maxwell–Boltzmann speed moments: O2 300 K 483/445/395 m/s and H2 1927 m/s', () => {
    const o2 = speedStats(0.031999, 300);
    expect(Math.abs(o2.vRms - 483) / 483).toBeLessThan(0.005);
    expect(Math.abs(o2.vMean - 445) / 445).toBeLessThan(0.01);
    expect(Math.abs(o2.vMp - 395) / 395).toBeLessThan(0.005);
    const h2 = speedStats(0.002016, 300);
    expect(Math.abs(h2.vRms - 1927) / 1927).toBeLessThan(0.005);
    expect(temperatureFromMeanSqSpeed(0.031999, o2.vRms ** 2)).toBeCloseTo(300, 6);
    expect(maxwellBoltzmannPdf(0, 0.032, 300)).toBe(0);
    expect(maxwellBoltzmannPdf(o2.vMp + 1e-9, 0.031999, 300)).toBeGreaterThan(0);
  });

  it('seeded sample N=20000 at 300 K has measured T within 1% and histogram agrees with MB pdf', () => {
    const box = new GasBox({
      species: 'O2',
      temperatureK: 300,
      moles: 1,
      particleCount: 20000,
      seed: 42,
    });
    const speeds = box.speeds();
    const T = box.measuredTemperatureK();
    expect(Math.abs(T - 300) / 300).toBeLessThan(0.01);
    const hist = buildSpeedHistogram(speeds, 0.031999, T);
    expect(hist.samples).toBeGreaterThan(19000);
    const norm = hist.pdf.reduce((s, v) => s + v, 0) * hist.binWidth;
    expect(Math.abs(norm - 1)).toBeLessThan(0.03);
    expect(histogramAgreement(hist)).toBeGreaterThan(0.9);
  });

  it('measured wall-impulse pressure at N=4000 agrees with nRT/V within 2%', () => {
    const box = new GasBox({
      species: 'N2',
      temperatureK: 300,
      moles: 1,
      volumeM3: 0.02494,
      particleCount: 4000,
      seed: 901,
    });
    for (let i = 0; i < 420; i += 1) box.step(1 / 120);
    const d = box.diagnostics();
    expect(Math.abs(d.pressureMeasuredPa - d.pressureIdealPa) / d.pressureIdealPa).toBeLessThan(
      0.02,
    );
    expect(Math.abs(d.temperatureK - 300) / 300).toBeLessThan(0.02);
  });

  it('isothermal halving: W_by = nRT ln(1/2) = -1729 J, ΔU=0, Q=W', () => {
    const r = processAnalytic('isothermal', 1, 300, 1e5, 0.5, 1.4);
    const expected = 1 * R * 300 * Math.log(0.5);
    expect(r.wBy).toBeCloseTo(expected, 6);
    expect(Math.abs(r.wBy - -1729)).toBeLessThan(2);
    expect(r.dU).toBeCloseTo(0, 6);
    expect(r.q).toBeCloseTo(r.wBy, 6);
    expect(r.t2).toBeCloseTo(300, 6);
    expect(r.p2).toBeCloseTo(2e5, 3);
  });

  it('adiabatic halving diatomic γ=1.4: T2=396 K, P2/P1=2.64, W_on≈1995 J', () => {
    const r = processAnalytic('adiabatic', 1, 300, 1e5, 0.5, 1.4);
    expect(Math.abs(r.t2 - 300 * Math.pow(2, 0.4))).toBeLessThan(1e-6);
    expect(Math.abs(r.t2 - 396)).toBeLessThan(0.5);
    expect(Math.abs(r.p2 / 1e5 - Math.pow(2, 1.4))).toBeLessThan(1e-6);
    expect(Math.abs(r.p2 / 1e5 - 2.64)).toBeLessThan(0.01);
    expect(r.q).toBe(0);
    expect(Math.abs(-r.wBy - 1995)).toBeLessThan(5);
    expect(-r.wBy).toBeCloseTo(r.dU, 6);
  });

  it('isochoric 300→600 K Q=6236 J, isobaric Q=8720 J, W=RΔT difference', () => {
    const iso = processAnalytic('isochoric', 1, 300, 1e5, 600, 1.4);
    const bar = processAnalytic('isobaric', 1, 300, 1e5, 2, 1.4);
    expect(Math.abs(iso.q - 6236)).toBeLessThan(2);
    expect(iso.wBy).toBe(0);
    expect(Math.abs(bar.q - 8720)).toBeLessThan(12);
    expect(Math.abs(bar.wBy - 2494)).toBeLessThan(2);
    expect(Math.abs(bar.q - iso.q - R * 300)).toBeLessThan(1e-6);
    expect(bar.dU).toBeCloseTo(iso.dU, 6);
  });

  it('free expansion ΔS = nR ln2 = 5.76 J/K and mixing ΔS = 2nR ln2 = 11.53 J/K', () => {
    expect(Math.abs(freeExpansionEntropyJPerK(1, 2) - 5.763)).toBeLessThan(0.01);
    expect(Math.abs(mixingEntropyJPerK(1, 1, true) - 11.526)).toBeLessThan(0.02);
    expect(mixingEntropyJPerK(1, 1, false)).toBe(0);
  });

  it('conduction: copper 8.02 W vs wood 0.0030 W, diffusivity ratio ~660, FTCS stable', () => {
    const cu = steadyConductionRateW('copper', 1e-4, 373.15, 273.15, 0.5);
    const wood = steadyConductionRateW('wood', 1e-4, 373.15, 273.15, 0.5);
    expect(Math.abs(cu - 8.02)).toBeLessThan(0.01);
    expect(Math.abs(wood - 0.003)).toBeLessThan(0.0001);
    const alphaCu = materialDiffusivity('copper');
    const alphaWood = materialDiffusivity('wood');
    expect(Math.abs(alphaCu - 1.16e-4) / 1.16e-4).toBeLessThan(0.02);
    expect(alphaCu / alphaWood).toBeGreaterThan(600);
    expect(alphaCu / alphaWood).toBeLessThan(700);
    const rod = new ConductionRod({ material: 'copper', nodes: 400, hotK: 373.15, coldK: 273.15 });
    rod.step(1 / 120);
    const d = rod.diagnostics();
    expect(d.substepsLast).toBeGreaterThan(1);
    expect(d.steadyLinearErrorK).toBeLessThan(0.1);
    expect(d.nonFinite).toBe(false);
    const rodWood = new ConductionRod({ material: 'wood', nodes: 41, hotK: 373.15, coldK: 273.15 });
    rodWood.resetUniform(273.15);
    for (let i = 0; i < 600; i += 1) rodWood.step(1 / 120);
    const dw = rodWood.diagnostics();
    expect(dw.profile[0]).toBeCloseTo(373.15, 3);
    expect(dw.profile[dw.nodes - 1]).toBeCloseTo(273.15, 3);
    expect(dw.profile[20]!).toBeGreaterThan(273);
    expect(dw.profile[20]!).toBeLessThan(374);
    expect(dw.steadyLinearErrorK).toBeGreaterThanOrEqual(0);
  });

  it('radiation: 0.95, 0.10 m², 400 K vs 300 K ≈94 W; Wien 7.2 µm; Newton cooling exact', () => {
    const p = radiationPowerW(0.95, 0.1, 400, 300);
    expect(Math.abs(p - 94)).toBeLessThan(1);
    const wien = wienPeakM(400) * 1e6;
    expect(Math.abs(wien - 7.2)).toBeLessThan(0.1);
    const cooled = newtonCoolingStep(400, 300, 0.02, 10);
    expect(cooled).toBeCloseTo(300 + 100 * Math.exp(-0.2), 9);
  });

  it('phase change: 0.5 kg ice −20→steam segment energies, plateaus, calorimetry, boiling estimate', () => {
    const segs = [
      phaseStateFromEnergy(0.5, 20900),
      phaseStateFromEnergy(0.5, 20900 + 167000 / 2),
      phaseStateFromEnergy(0.5, 20900 + 167000 + 209300 + 1128500 / 2),
    ];
    expect(segs[0]!.tempC).toBeCloseTo(0, 6);
    expect(segs[1]!.plateau).toBe(true);
    expect(segs[1]!.tempC).toBeCloseTo(0, 6);
    expect(segs[1]!.meltFraction).toBeCloseTo(0.5, 2);
    expect(segs[2]!.tempC).toBeCloseTo(100, 6);
    expect(segs[2]!.plateau).toBe(true);
    const total = phaseStateFromEnergy(0.5, 1e9);
    expect(total.totalEnergyJ).toBeCloseTo(1545800, 0);
    expect(phaseEnergyForTempC(0.5, 100)).toBeCloseTo(20900 + 167000 + 209300, 2);
    expect(calorimetryEquilibriumC(0.2, 450, 100, 0.5, 4186, 20)).toBeCloseTo(23.3, 1);
    expect(boilingPointAtPressureAtm(1)).toBeCloseTo(100, 0);
    expect(boilingPointAtPressureAtm(0.5)).toBeCloseTo(81, 0);
    expect(Math.abs(boilingPointAtPressureAtm(2) - 120)).toBeLessThan(1.5);
  });

  it('Carnot 600/300 K η=50%, W=500 J for Qh=1000 J, COP and numeric PV area', () => {
    const c = solveCycle({
      ...defaultCycleParams('carnot'),
      thK: 600,
      tcK: 300,
      compressionRatio: 4,
    });
    expect(c.efficiency).toBeCloseTo(0.5, 6);
    expect(c.carnotEfficiency).toBeCloseTo(0.5, 6);
    expect(Math.abs(c.workByNetJ - c.heatInJ * 0.5)).toBeLessThan(1e-6 * c.heatInJ);
    expect(c.numericOk).toBe(true);
    expect(c.secondLawOk).toBe(true);
    expect(c.dSGasJ).toBeCloseTo(0, 6);
    const fridge = solveCycle({ ...defaultCycleParams('refrigerator'), thK: 305, tcK: 277 });
    expect(Math.abs(fridge.copRefrigerator - 277 / 28)).toBeLessThan(0.1);
    expect(fridge.copHeatPump - fridge.copRefrigerator).toBeCloseTo(1, 6);
    expect(fridge.secondLawOk).toBe(true);
    expect(fridge.carnotBoundOk).toBe(true);
  });

  it('Otto r=8→56.5%, r=10→60.2%; Diesel & Stirling with regenerator bound', () => {
    const o8 = solveCycle({ ...defaultCycleParams('otto'), compressionRatio: 8, gamma: 1.4 });
    const o10 = solveCycle({ ...defaultCycleParams('otto'), compressionRatio: 10, gamma: 1.4 });
    expect(Math.abs(o8.efficiency - (1 - Math.pow(8, -0.4)))).toBeLessThan(1e-3);
    expect(Math.abs(o8.efficiency - 0.565)).toBeLessThan(0.005);
    expect(Math.abs(o10.efficiency - 0.602)).toBeLessThan(0.005);
    expect(o8.numericOk).toBe(true);
    expect(o8.workByNetJ).toBeGreaterThan(0);
    expect(o8.dUGasJ).toBeCloseTo(0, 4);
    const diesel = solveCycle({
      ...defaultCycleParams('diesel'),
      compressionRatio: 16,
      cutoffRatio: 2,
      gamma: 1.4,
    });
    expect(diesel.numericOk).toBe(true);
    expect(diesel.efficiency).toBeGreaterThan(0.5);
    expect(diesel.efficiency).toBeLessThan(0.7);
    const stir = solveCycle({
      ...defaultCycleParams('stirling'),
      regenerator: 1,
      thK: 600,
      tcK: 300,
    });
    expect(Math.abs(stir.efficiency - 0.5)).toBeLessThan(0.01);
    const imperfect = solveCycle({
      ...defaultCycleParams('stirling'),
      regenerator: 0.5,
      thK: 600,
      tcK: 300,
    });
    expect(imperfect.efficiency).toBeLessThan(stir.efficiency);
    expect(imperfect.secondLawOk).toBe(true);
  });

  it('gas box determinism, snapshot/restore, free expansion, thermostat and energy audit', () => {
    const spec = {
      species: 'N2' as const,
      temperatureK: 300,
      moles: 1,
      volumeM3: 0.02494,
      particleCount: 300,
      seed: 77,
    };
    const a = new GasBox(spec);
    const b = new GasBox(spec);
    for (let i = 0; i < 60; i += 1) {
      a.step(1 / 120);
      b.step(1 / 120);
    }
    expect(a.hash(60)).toBe(b.hash(60));
    const snap = a.snapshotBytes();
    const h1 = a.hash(60);
    for (let i = 0; i < 30; i += 1) a.step(1 / 120);
    expect(a.hash(90)).not.toBe(h1);
    a.restoreBytes(snap);
    expect(a.hash(60)).toBe(h1);
    // free expansion preserves T and drops ideal pressure by ~half
    const beforeT = a.measuredTemperatureK();
    a.expandTo(true);
    const d = a.diagnostics();
    expect(Math.abs(a.measuredTemperatureK() - beforeT) / beforeT).toBeLessThan(0.01);
    expect(d.volumeM3).toBeCloseTo(2 * 0.02494, 4);
    // adiabatic locked energy drift tiny; collisions conserve KE
    const c = new GasBox({ ...spec, particleCount: 120, collisions: true });
    const e0 = c.totalKineticEnergy();
    for (let i = 0; i < 500; i += 1) c.step(1 / 120);
    expect(Math.abs(c.totalKineticEnergy() - e0) / e0).toBeLessThan(1e-6);
  });
});
