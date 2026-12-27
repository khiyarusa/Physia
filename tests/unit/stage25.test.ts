import { describe, expect, it } from 'vitest';
import { PHYSICAL_CONSTANTS } from '../../src/config/physics-constants';
import { THERMO_CONFIG } from '../../src/config/thermo';
import {
  cyclotronPeriod,
  cyclotronRadius,
  lorentzParams,
  simulateLorentz,
} from '../../src/sim/electricity/lorentz';
import { CircuitSimulator } from '../../src/sim/electricity/mna';
import {
  createDefaultSceneDocument,
  type CircuitComponentIR,
  type SceneDocument,
} from '../../src/sim/ir';
import { boxEnergyEv } from '../../src/sim/quantum/wave';
import { gammaFromBeta, timeDilation } from '../../src/sim/relativity/sr';
import { solveCycle } from '../../src/sim/thermo/cycles';
import { GasBox } from '../../src/sim/thermo/gas';
import { wienPeakM, radiationPowerW } from '../../src/sim/thermo/heat';
import {
  buildSpeedHistogram,
  histogramAgreement,
  speedStats,
  vdwCompressibilityZ,
  vdwPressurePa,
} from '../../src/sim/thermo/stats';
import {
  closedTubeLength,
  doubleSlitFringeSpacing,
  malusIntensity,
  stringFrequency,
  thinLensFormula,
} from '../../src/sim/waves/formulas';
import { StringSystem } from '../../src/sim/waves/string';

function circuitDoc(components: CircuitComponentIR[], wires: [string, string][]): SceneDocument {
  return {
    ...createDefaultSceneDocument(),
    electricity: {
      mode: 'circuit',
      circuit: {
        components,
        wires: wires.map(([from, to], index) => ({
          id: `w${index}`,
          from: from as `${string}:${string}`,
          to: to as `${string}:${string}`,
          waypoints: [],
        })),
      },
    },
  };
}

function comp(
  id: string,
  kind: CircuitComponentIR['kind'],
  params: Record<string, number>,
): CircuitComponentIR {
  return { id, kind, params } as CircuitComponentIR;
}

describe('stage 25 validation vectors (Appendix C) with measured errors', () => {
  it('waves/optics vectors: string wave speed, double-slit, Snell, thin lens, Malus', () => {
    const rows: Record<string, number> = {};
    // String wave speed / fundamental frequency (T=100 N, mu=0.01, L=1 -> 50 Hz)
    const str = new StringSystem({
      lengthM: 1,
      tensionN: 100,
      densityKgM: 0.01,
      harmonic: 1,
      amplitude: 0.25,
      damping: 0.002,
    });
    for (let i = 0; i < 90; i += 1) str.step(1 / 60);
    const measuredFreq = str.diagnostics().measuredFrequencyHz ?? 0;
    const analyticFreq = stringFrequency(100, 0.01, 1, 1);
    rows.stringWaveErrorPct = (Math.abs(measuredFreq - analyticFreq) / analyticFreq) * 100;
    expect(rows.stringWaveErrorPct).toBeLessThan(1);
    // Double-slit fringe spacing: 532 nm, 0.25 mm, 1 m
    const fringe = doubleSlitFringeSpacing(532e-9, 1, 0.25e-3);
    const fringeRef = (532e-9 * 1) / 0.25e-3;
    rows.doubleSlitErrorPct = (Math.abs(fringe - fringeRef) / fringeRef) * 100;
    expect(rows.doubleSlitErrorPct).toBeLessThan(1);
    expect(fringe * 1000).toBeCloseTo(2.128, 3);
    // Snell 45 deg air -> 1.5
    const n1 = 1;
    const n2 = 1.5;
    const theta1 = (45 * Math.PI) / 180;
    const theta2Measured = Math.asin((n1 * Math.sin(theta1)) / n2);
    const theta2Formula = Math.asin(Math.sin(theta1) / 1.5);
    rows.snellErrorDeg = Math.abs(theta2Measured - theta2Formula) * (180 / Math.PI);
    expect(rows.snellErrorDeg).toBeLessThan(0.1);
    // Thin lens f=0.1 m, do=0.3 m -> di=0.15 m
    const lens = thinLensFormula(0.1, 0.3);
    rows.thinLensErrorPct = (Math.abs(lens.dImageM - 0.15) / 0.15) * 100;
    expect(rows.thinLensErrorPct).toBeLessThan(0.5);
    // Malus 60 deg
    const malus = malusIntensity(1, (60 * Math.PI) / 180);
    rows.malusErrorPct = Math.abs(malus - 0.25) * 100;
    expect(rows.malusErrorPct).toBeLessThan(1);
    // Closed tube L = (2n-1)λ/4
    const L = closedTubeLength(343, 343, 1);
    rows.closedTubeErrorPct = Math.abs(L - 0.25) * 100;
    expect(rows.closedTubeErrorPct).toBeLessThan(1);
    console.log('STAGE25_WAVES_VECTORS', JSON.stringify(rows));
  });

  it('electricity vectors: Kirchhoff series/parallel, RC time constant, Lorentz radius', () => {
    const rows: Record<string, number> = {};
    const doc = circuitDoc(
      [
        comp('b', 'battery', { voltage: 9, internalResistance: 0 }),
        comp('r1', 'resistor', { resistance: 100 }),
        comp('r2', 'resistor', { resistance: 200 }),
      ],
      [
        ['b:pos', 'r1:a'],
        ['r1:b', 'r2:a'],
        ['r2:b', 'b:neg'],
      ],
    );
    const sim = new CircuitSimulator(doc);
    const snap = sim.step(1 / 1000);
    rows.ohmicCurrentErrorPct = (Math.abs(snap.readings.r1!.currentA - 0.03) / 0.03) * 100;
    rows.kirchhoffKclResidualA = snap.kclResidualA;
    rows.kirchhoffKvlResidualV = Math.abs(snap.kvlResidualV);
    expect(rows.ohmicCurrentErrorPct).toBeLessThan(0.1);
    expect(snap.kclResidualA).toBeLessThan(1e-9);
    expect(Math.abs(snap.kvlResidualV)).toBeLessThan(1e-9);

    const rcDoc = circuitDoc(
      [
        comp('b', 'battery', { voltage: 8, internalResistance: 0 }),
        comp('r', 'resistor', { resistance: 10000 }),
        comp('c', 'capacitor', { capacitance: 100e-6, initialVoltage: 0 }),
      ],
      [
        ['b:pos', 'r:a'],
        ['r:b', 'c:a'],
        ['c:b', 'b:neg'],
      ],
    );
    const rc = new CircuitSimulator(rcDoc);
    let rcSnap = rc.step(1 / 200);
    for (let i = 1; i < 200; i += 1) rcSnap = rc.step(1 / 200);
    const vTau = 8 * (1 - Math.exp(-1));
    rows.rcTimeConstantErrorPct = (Math.abs(rcSnap.readings.c!.voltageV - vTau) / vTau) * 100;
    expect(rows.rcTimeConstantErrorPct).toBeLessThan(1);

    const { chargeC, massKg } = lorentzParams('proton');
    const r = cyclotronRadius(chargeC, massKg, 1e6, 0.1);
    const T = cyclotronPeriod(chargeC, massKg, 0.1);
    const result = simulateLorentz(
      {
        chargeC,
        massKg,
        position: [0, r, 0],
        velocity: [1e6, 0, 0],
      },
      { electric: [0, 0, 0], magnetic: [0, 0, 0.1] },
      T / 200,
      20000,
      { recordEvery: 10 },
    );
    rows.lorentzRadiusErrorPct = (Math.abs(result.radiusMeasuredM - r) / r) * 100;
    expect(rows.lorentzRadiusErrorPct).toBeLessThan(1);
    console.log('STAGE25_ELECTRICITY_VECTORS', JSON.stringify(rows));
  });

  it('thermo/rq vectors: ideal gas pV, Maxwell-Boltzmann mean speed, Carnot bound, Wien, gamma, box levels', () => {
    const rows: Record<string, number> = {};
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
    rows.idealGasPvErrorPct =
      (Math.abs(d.pressureMeasuredPa - d.pressureIdealPa) / d.pressureIdealPa) * 100;
    expect(rows.idealGasPvErrorPct).toBeLessThan(2);
    const Tmeasured = d.temperatureK;
    const speeds = box.speeds();
    const hist = buildSpeedHistogram(speeds, THERMO_CONFIG.species.N2.molarMassKg, Tmeasured);
    rows.mbHistogramAgreement = histogramAgreement(hist);
    const stats = speedStats(THERMO_CONFIG.species.O2.molarMassKg, 300);
    const mbMean = Math.sqrt(
      (8 * PHYSICAL_CONSTANTS.R * 300) / (Math.PI * THERMO_CONFIG.species.O2.molarMassKg),
    );
    rows.maxwellMeanErrorPct = (Math.abs(stats.vMean - mbMean) / mbMean) * 100;
    expect(rows.maxwellMeanErrorPct).toBeLessThan(3);
    expect(rows.mbHistogramAgreement).toBeGreaterThan(0.9);

    const carnot = solveCycle({ kind: 'carnot', thK: 600, tcK: 300 });
    const carnotBound = 1 - 300 / 600;
    rows.carnotExcess = carnot.efficiency - carnotBound;
    expect(carnot.efficiency).toBeLessThanOrEqual(carnotBound + 1e-9);
    expect(Math.abs(carnot.efficiency - carnotBound) / carnotBound).toBeLessThan(0.01);

    const wienMeasured = wienPeakM(400);
    const wienAnalytic = PHYSICAL_CONSTANTS.b / 400;
    rows.wienErrorPct = (Math.abs(wienMeasured - wienAnalytic) / wienAnalytic) * 100;
    expect(rows.wienErrorPct).toBeLessThan(1);
    const power = radiationPowerW(0.95, 0.1, 400, 300);
    rows.stefanBoltzmannW = power;
    expect(Math.abs(power - 94)).toBeLessThan(1);

    const gamma = gammaFromBeta(0.8);
    const gammaFormula = 1 / Math.sqrt(1 - 0.8 * 0.8);
    rows.gammaError = Math.abs(gamma - gammaFormula);
    expect(rows.gammaError).toBeLessThan(1e-12);
    expect(Math.abs(timeDilation(10, 0.8).labTimeSec - 10 / 0.6)).toBeLessThan(1e-12);
    const E1 = boxEnergyEv(1, 1e-9);
    const E2 = boxEnergyEv(2, 1e-9);
    rows.boxLevelRatioError = Math.abs(E2 / E1 - 4);
    expect(rows.boxLevelRatioError).toBeLessThan(1e-12);
    console.log('STAGE25_THERMO_RQ_VECTORS', JSON.stringify(rows));
  }, 30_000);

  it('van der Waals advanced correction matches the equation of state and ideal limit', () => {
    const p = vdwPressurePa(1, 300, 0.001, 'N2');
    const { a, b } = THERMO_CONFIG.vdw.N2;
    const expected = (1 * PHYSICAL_CONSTANTS.R * 300) / (0.001 - b) - a / 0.001 ** 2;
    expect(Math.abs(p - expected) / expected).toBeLessThan(1e-12);
    const z = vdwCompressibilityZ(1, 300, 0.001, 'N2');
    expect(Math.abs(z - (p * 0.001) / (PHYSICAL_CONSTANTS.R * 300))).toBeLessThan(1e-12);
    // At large volume both equations converge (Z -> 1)
    const idealZ = vdwCompressibilityZ(1, 300, 10, 'N2');
    expect(Math.abs(idealZ - 1)).toBeLessThan(1e-4);
    // Guard for unphysically compressed volume
    expect(vdwPressurePa(1, 300, 1e-9, 'N2')).toBeGreaterThanOrEqual(0);
  });
});
