import { describe, expect, it } from 'vitest';
import { ELECTRICITY_CONFIG } from '../../src/config/electricity';
import { resistorColorBands } from '../../src/sim/electricity/components';
import {
  barMagnetField,
  coulombForce,
  dipoleField,
  equipotentialContours,
  fieldSampleAt,
  plateCapacitance,
  pointChargeField,
  seedFieldLines,
  solenoidField,
  traceFieldLine,
} from '../../src/sim/electricity/fields';
import {
  coilMagnetAt,
  DCMachine,
  defaultMachineParams,
  magnetDipoleEmf,
  magnetDipoleFlux,
  rampEmfV,
  transformerSolve,
} from '../../src/sim/electricity/induction';
import {
  advanceLorentz,
  borisDonor,
  cyclotronPeriod,
  cyclotronRadius,
  driftVelocityEcrossB,
  hashParticle,
  helixPitch,
  kineticEnergyJ,
  lorentzParams,
  simulateLorentz,
  velocitySelectorFields,
} from '../../src/sim/electricity/lorentz';
import { CircuitSimulator } from '../../src/sim/electricity/mna';
import {
  createDefaultSceneDocument,
  type CircuitComponentIR,
  type SceneDocument,
  type FieldSourceIR,
} from '../../src/sim/ir';

function circuitDoc(
  components: CircuitComponentIR[],
  wires: [string, string][],
  wiresResistance = false,
): SceneDocument {
  const base = createDefaultSceneDocument({
    name: 'circuit-test',
    seed: 1,
    lab: 'electricity',
    nowIso: '2026-01-01T00:00:00.000Z',
  });
  return {
    ...base,
    electricity: {
      mode: 'circuit',
      circuit: {
        components,
        wires: wires.map(([from, to], index) => ({
          id: `w${index}`,
          from,
          to,
          waypoints: [],
        })),
        wireResistance: wiresResistance,
      },
    },
  };
}

function comp(
  id: string,
  kind: string,
  params: Record<string, number>,
  position: [number, number, number] = [0, 0, 0],
): CircuitComponentIR {
  return { id, kind, params, position, rotationY: 0 };
}

const DT = 1 / 120;

describe('stage 08 electricity config and components', () => {
  it('ships 19 experiment files listed and core constants', () => {
    expect(ELECTRICITY_CONFIG.experiments.files).toHaveLength(19);
    expect(ELECTRICITY_CONFIG.constants.epsilon0).toBeCloseTo(8.8541878128e-12, 20);
    expect(ELECTRICITY_CONFIG.constants.mu0).toBeCloseTo(1.25663706212e-6, 18);
    expect(ELECTRICITY_CONFIG.constants.k).toBeCloseTo(8.9875517923e9, 1);
    expect(ELECTRICITY_CONFIG.solver.maxUnknowns).toBe(256);
  });

  it('resistor 4-band colour code maps 100 Ω and 220 Ω with numeric text', () => {
    const b100 = resistorColorBands(100);
    expect(b100.digits).toEqual([1, 0]);
    expect(b100.multiplier).toBe(1);
    expect(b100.text).toBe('1 0 × 10^1');
    const b220 = resistorColorBands(220);
    expect(b220.digits).toEqual([2, 2]);
    expect(b220.multiplier).toBe(1);
    expect(b220.colors).toHaveLength(4);
  });
});

describe('stage 08 MNA circuit solver worked examples', () => {
  it('§7.5.1 series 9 V 100 Ω + 200 Ω: 30 mA, 3 V/6 V, 0.09/0.18 W, KVL residual < 1e-9', () => {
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
    const snap = sim.step(DT);
    expect(snap.readings.r1!.currentA).toBeCloseTo(0.03, 9);
    expect(snap.readings.r2!.currentA).toBeCloseTo(0.03, 9);
    expect(snap.readings.r1!.voltageV).toBeCloseTo(3.0, 9);
    expect(snap.readings.r2!.voltageV).toBeCloseTo(6.0, 9);
    expect(snap.readings.r1!.powerW).toBeCloseTo(0.09, 9);
    expect(snap.readings.r2!.powerW).toBeCloseTo(0.18, 9);
    expect(snap.readings.b!.deliveredCurrentA).toBeCloseTo(0.03, 9);
    expect(snap.sourcePowerW).toBeCloseTo(0.27, 9);
    expect(snap.kclResidualA).toBeLessThan(1e-9);
    expect(Math.abs(snap.kvlResidualV)).toBeLessThan(1e-9);
    expect(snap.nonFinite).toBe(false);
  });

  it('§7.5.2 parallel 12 V across 6 Ω ∥ 3 Ω: R_eq 2 Ω, 6 A total, 2 A + 4 A branches', () => {
    const doc = circuitDoc(
      [
        comp('b', 'battery', { voltage: 12, internalResistance: 0 }),
        comp('r1', 'resistor', { resistance: 6 }),
        comp('r2', 'resistor', { resistance: 3 }),
      ],
      [
        ['b:pos', 'r1:a'],
        ['b:neg', 'r1:b'],
        ['b:pos', 'r2:a'],
        ['b:neg', 'r2:b'],
      ],
    );
    const sim = new CircuitSimulator(doc);
    const snap = sim.step(DT);
    expect(snap.readings.r1!.currentA).toBeCloseTo(2, 8);
    expect(snap.readings.r2!.currentA).toBeCloseTo(4, 8);
    expect(snap.readings.b!.deliveredCurrentA).toBeCloseTo(6, 8);
    expect(snap.kclResidualA).toBeLessThan(1e-9);
    expect(snap.readings.r1!.voltageV).toBeCloseTo(12, 9);
  });

  it('§7.5.3 loaded divider: 10 V, 1k/1k + 1k load → V_out = 3.333 V not 5 V', () => {
    const doc = circuitDoc(
      [
        comp('b', 'battery', { voltage: 10, internalResistance: 0 }),
        comp('r1', 'resistor', { resistance: 1000 }),
        comp('r2', 'resistor', { resistance: 1000 }),
        comp('rl', 'resistor', { resistance: 1000 }),
      ],
      [
        ['b:pos', 'r1:a'],
        ['r1:b', 'r2:a'],
        ['r1:b', 'rl:a'],
        ['r2:b', 'b:neg'],
        ['rl:b', 'b:neg'],
      ],
    );
    const snap = new CircuitSimulator(doc).step(DT);
    const vout = snap.readings.rl!.voltageV;
    expect(vout).toBeCloseTo(10 / 3, 6);
    expect(Math.abs(vout - (10 * 500) / 1500) / ((10 * 500) / 1500)).toBeLessThan(1e-6);
    expect(Math.abs(vout - 5)).toBeGreaterThan(1);
  });

  it('§7.5.4 RC charge: τ=1 s, V(τ)=5.06 V, V(5τ)=7.95 V, initial I=0.80 mA (within 0.5%)', () => {
    const doc = circuitDoc(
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
    const dt = 1 / 200;
    const sim = new CircuitSimulator(doc);
    let snap = sim.step(dt);
    expect(snap.readings.c!.currentA).toBeCloseTo(0.0008, 4);
    for (let i = 1; i < 200; i += 1) snap = sim.step(dt);
    const vTau = 8 * (1 - Math.exp(-1));
    expect(Math.abs(snap.readings.c!.voltageV - vTau) / vTau).toBeLessThan(0.005);
    expect(snap.readings.c!.voltageV).toBeCloseTo(5.06, 1);
    expect(snap.readings.c!.currentA).toBeCloseTo(0.0008 * Math.exp(-1), 4);
    for (let i = 200; i < 1000; i += 1) snap = sim.step(dt);
    const v5 = 8 * (1 - Math.exp(-5));
    expect(Math.abs(snap.readings.c!.voltageV - v5) / v5).toBeLessThan(0.005);
    expect(snap.readings.c!.voltageV).toBeCloseTo(7.95, 1);
    expect(snap.readings.c!.storedEnergyJ).toBeCloseTo(0.5 * 100e-6 * v5 * v5, 5);
    expect(snap.kclResidualA).toBeLessThan(1e-9);
  });

  it('RC convergence order improves when halving dt', () => {
    const build = () =>
      new CircuitSimulator(
        circuitDoc(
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
        ),
      );
    const vTau = 8 * (1 - Math.exp(-1));
    const run = (steps: number) => {
      const sim = build();
      let snap = sim.step(1);
      for (let i = 0; i < steps; i += 1) snap = sim.step(1 / steps);
      return Math.abs(snap.readings.c!.voltageV - vTau);
    };
    const e1 = run(100);
    const e2 = run(200);
    expect(e2).toBeLessThan(e1);
  });

  it('§7.5.5 RL rise: τ=50 ms, I(τ)=0.632 A, final 1 A, stored 0.25 J', () => {
    const doc = circuitDoc(
      [
        comp('b', 'battery', { voltage: 10, internalResistance: 0 }),
        comp('r', 'resistor', { resistance: 10 }),
        comp('l', 'inductor', { inductance: 0.5, initialCurrent: 0 }),
      ],
      [
        ['b:pos', 'r:a'],
        ['r:b', 'l:a'],
        ['l:b', 'b:neg'],
      ],
    );
    const dt = 0.05 / 200;
    const sim = new CircuitSimulator(doc);
    let snap = sim.step(dt);
    for (let i = 1; i < 200; i += 1) snap = sim.step(dt);
    const iTau = 1 - Math.exp(-1);
    expect(Math.abs(snap.readings.l!.currentA - iTau) / iTau).toBeLessThan(0.005);
    expect(snap.readings.l!.currentA).toBeCloseTo(0.632, 2);
    for (let i = 200; i < 1000; i += 1) snap = sim.step(dt);
    expect(
      Math.abs(snap.readings.l!.currentA - (1 - Math.exp(-5))) / (1 - Math.exp(-5)),
    ).toBeLessThan(0.005);
    for (let i = 1000; i < 4000; i += 1) snap = sim.step(dt);
    expect(Math.abs(snap.readings.l!.currentA - 1)).toBeLessThan(1e-3);
    expect(Math.abs(snap.readings.l!.storedEnergyJ - 0.25) / 0.25).toBeLessThan(0.005);
    expect(snap.kclResidualA).toBeLessThan(1e-9);
  });

  it('§7.5.6 short circuit 9 V R_int 0.5 Ω: ≈17.96 A, 1 A fuse blows, current 0, terminal 9 V', () => {
    const doc = circuitDoc(
      [
        comp('b', 'battery', { voltage: 9, internalResistance: 0.5 }),
        comp('f', 'fuse', { ratingCurrent: 1, i2t: 0.5 }),
      ],
      [
        ['b:pos', 'f:a'],
        ['f:b', 'b:neg'],
      ],
    );
    const sim = new CircuitSimulator(doc);
    const first = sim.step(DT);
    expect(sim.netlistNow.floating.length).toBe(0);
    expect(first.nonFinite).toBe(false);
    const after = sim.step(DT);
    expect(after.readings.f!.fuseBlown).toBe(true);
    expect(after.readings.f!.currentA).toBe(0);
    expect(after.readings.b!.deliveredCurrentA).toBeCloseTo(0, 9);
    expect(after.readings.b!.voltageV).toBeCloseTo(9, 6);
    expect(after.blownFuses).toContain('f');
    // direct wire short floor path recorded in netlist snapshot
    const directDoc = circuitDoc(
      [comp('b', 'battery', { voltage: 9, internalResistance: 0.5 })],
      [['b:pos', 'b:neg']],
    );
    const direct = new CircuitSimulator(directDoc);
    const ds = direct.step(DT);
    expect(ds.readings.b!.deliveredCurrentA).toBeGreaterThan(17.9);
    expect(ds.readings.b!.deliveredCurrentA).toBeLessThan(18.0);
  });

  it('§7.5.7 LED: 5 V, 220 Ω, Vf 2 V, series 5 Ω → 13.3 mA, resistor drop 2.93 V', () => {
    const doc = circuitDoc(
      [
        comp('b', 'battery', { voltage: 5, internalResistance: 0 }),
        comp('r', 'resistor', { resistance: 220 }),
        comp('led', 'led', { forwardVoltage: 2, seriesResistance: 5 }),
      ],
      [
        ['b:pos', 'r:a'],
        ['r:b', 'led:a'],
        ['led:b', 'b:neg'],
      ],
    );
    const snap = new CircuitSimulator(doc).step(DT);
    const expected = (5 - 2) / 225;
    expect(Math.abs(snap.readings.led!.currentA - expected) / expected).toBeLessThan(1e-6);
    expect(snap.readings.led!.currentA).toBeCloseTo(0.01333, 4);
    expect(snap.readings.r!.voltageV).toBeCloseTo(2.93, 2);
    expect(snap.readings.led!.lit).toBe(true);
    expect(snap.iterations).toBeLessThanOrEqual(ELECTRICITY_CONFIG.solver.maxLedIterations);
  });

  it('handles floating island, parallel unequal sources, open capacitor, shorted inductor, switch bounce without NaN', () => {
    // Floating island: resistor not connected to battery
    const floating = circuitDoc(
      [
        comp('b', 'battery', { voltage: 9, internalResistance: 0 }),
        comp('r', 'resistor', { resistance: 100 }),
        comp('r2', 'resistor', { resistance: 100 }),
      ],
      [
        ['b:pos', 'r:a'],
        ['r:b', 'b:neg'],
        ['r2:a', 'r2:b'],
      ],
    );
    const fs = new CircuitSimulator(floating).step(DT);
    expect(fs.nonFinite).toBe(false);
    expect(fs.floating.length).toBeGreaterThan(0);
    expect(fs.diagnostics).toContain('floating-islands');
    expect(Number.isFinite(fs.readings.r2!.voltageV)).toBe(true);
  });

  it('parallel unequal ideal sources stay finite with diagnostics', () => {
    const doc = circuitDoc(
      [
        comp('b1', 'battery', { voltage: 9, internalResistance: 0 }),
        comp('b2', 'battery', { voltage: 6, internalResistance: 0 }),
        comp('r', 'resistor', { resistance: 10 }),
      ],
      [
        ['b1:pos', 'b2:pos'],
        ['b1:pos', 'r:a'],
        ['b1:neg', 'b2:neg'],
        ['b1:neg', 'r:b'],
      ],
    );
    const snap = new CircuitSimulator(doc).step(DT);
    expect(snap.nonFinite).toBe(false);
    expect(snap.diagnostics.some((d) => d.startsWith('source-parallel-floor'))).toBe(true);
    expect(Number.isFinite(snap.readings.b2!.currentA)).toBe(true);
    expect(snap.kclResidualA).toBeLessThan(1e-8);
  });

  it('open capacitor, shorted inductor and switch bounce sequence stay finite', () => {
    const openCap = circuitDoc(
      [
        comp('b', 'battery', { voltage: 9, internalResistance: 0 }),
        comp('r', 'resistor', { resistance: 100 }),
        comp('c', 'capacitor', { capacitance: 1e-4, initialVoltage: 0 }),
      ],
      [
        ['b:pos', 'r:a'],
        ['c:a', 'c:b'],
      ],
    );
    const cs = new CircuitSimulator(openCap).step(DT);
    expect(cs.nonFinite).toBe(false);
    expect(Number.isFinite(cs.readings.c!.voltageV)).toBe(true);

    const shortInd = circuitDoc(
      [
        comp('b', 'battery', { voltage: 5, internalResistance: 0 }),
        comp('r', 'resistor', { resistance: 10 }),
        comp('l', 'inductor', { inductance: 0.01, initialCurrent: 0.2 }),
      ],
      [
        ['b:pos', 'r:a'],
        ['r:b', 'b:neg'],
        ['l:a', 'l:b'],
      ],
    );
    const ls = new CircuitSimulator(shortInd).step(DT);
    expect(ls.nonFinite).toBe(false);
    expect(Number.isFinite(ls.readings.l!.currentA)).toBe(true);

    for (let k = 0; k < 30; k += 1) {
      const sw = circuitDoc(
        [
          comp('b', 'battery', { voltage: 9, internalResistance: 0.5 }),
          comp('r', 'resistor', { resistance: 100 }),
          comp('c', 'capacitor', { capacitance: 1e-4, initialVoltage: 0 }),
          comp('s', 'switch', { closed: k % 2 }),
        ],
        [
          ['b:pos', 's:a'],
          ['s:b', 'r:a'],
          ['r:b', 'c:a'],
          ['c:b', 'b:neg'],
        ],
      );
      const sim = new CircuitSimulator(sw);
      for (let i = 0; i < 12; i += 1) {
        const snap = sim.step(DT);
        expect(snap.nonFinite).toBe(false);
        expect(Number.isFinite(snap.readings.c!.voltageV)).toBe(true);
      }
    }
  });

  it('50 seeded random DC resistor networks: KCL/KVL residuals < 1e-9, finite', () => {
    let seed = 123456789;
    const rand = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 0xffffffff;
    };
    for (let net = 0; net < 50; net += 1) {
      const nodes = 3 + Math.floor(rand() * 4);
      const components: CircuitComponentIR[] = [
        comp('b', 'battery', { voltage: 1 + rand() * 20, internalResistance: rand() * 2 }),
      ];
      const wires: [string, string][] = [];
      for (let n = 1; n < nodes; n += 1) {
        const r = comp(`r${n}`, 'resistor', { resistance: 1 + rand() * 1000 });
        components.push(r);
        wires.push([`r${n}:a`, `n${n - 1}`], [`r${n}:b`, `n${n}`]);
      }
      // Last node n(nodes-1) not connected except via branches; add extra resistor to n0? Connect chain through nodes 1..nodes-1
      // Need explicit node wires: use components as branches between abstract node terminals via wires to node anchor? simpler: stack chain
      // Build valid graph: battery across two rails, random resistors in parallel/series using node anchor components isn't available,
      // so build a ladder chain where each resistor connects previous resistor b to next a.
      const ladder: CircuitComponentIR[] = [
        comp('b', 'battery', { voltage: 1 + rand() * 20, internalResistance: rand() * 2 }),
      ];
      const lw: [string, string][] = [];
      let prev = 'b:pos';
      const count = 2 + Math.floor(rand() * 4);
      for (let i = 0; i < count; i += 1) {
        ladder.push(comp(`r${i}`, 'resistor', { resistance: 1 + rand() * 1000 }));
        lw.push([prev, `r${i}:a`]);
        prev = `r${i}:b`;
      }
      lw.push([prev, 'b:neg']);
      // Add a random shunt resistor across a random rail segment to make loops
      if (rand() > 0.3 && ladder.length > 2) {
        const idx = Math.floor(rand() * (ladder.length - 2));
        ladder.push(comp('rs', 'resistor', { resistance: 1 + rand() * 500 }));
        lw.push([`r${idx}:a`, 'rs:a']);
        lw.push(['rs:b', 'b:neg']);
      }
      const doc = circuitDoc(ladder, lw);
      const snap = new CircuitSimulator(doc).step(DT);
      expect(snap.nonFinite, `network ${net}`).toBe(false);
      expect(snap.kclResidualA, `network ${net}`).toBeLessThan(1e-9);
      expect(snap.kvlResidualV, `network ${net}`).toBeLessThan(1e-9);
    }
  });

  it('determinism and snapshot/restore mid-transient hash match', () => {
    const doc = circuitDoc(
      [
        comp('b', 'battery', { voltage: 8, internalResistance: 0 }),
        comp('r', 'resistor', { resistance: 1000 }),
        comp('c', 'capacitor', { capacitance: 1e-4, initialVoltage: 0 }),
      ],
      [
        ['b:pos', 'r:a'],
        ['r:b', 'c:a'],
        ['c:b', 'b:neg'],
      ],
    );
    const run = (sim: CircuitSimulator) => {
      for (let i = 0; i < 100; i += 1) sim.step(DT);
    };
    const a = new CircuitSimulator(doc);
    run(a);
    const b = new CircuitSimulator(doc);
    run(b);
    expect(a.stateHash()).toBe(b.stateHash());

    const mid = new CircuitSimulator(doc);
    for (let i = 0; i < 40; i += 1) mid.step(DT);
    const bytes = mid.snapshotBytes();
    for (let i = 0; i < 60; i += 1) mid.step(DT);
    const restored = new CircuitSimulator(doc);
    restored.restore(bytes);
    for (let i = 0; i < 60; i += 1) restored.step(DT);
    expect(restored.stateHash()).toBe(mid.stateHash());
    expect(restored.snapshotNow().readings.c!.voltageV).toBeCloseTo(
      mid.snapshotNow().readings.c!.voltageV,
      9,
    );
  });

  it('AC source substeps so dt <= period/100 and matches phasor X_C within 2%', () => {
    const doc = circuitDoc(
      [
        comp('b', 'acSource', { amplitude: 10, frequency: 50, phase: 0, internalResistance: 0 }),
        comp('r', 'resistor', { resistance: 100 }),
        comp('c', 'capacitor', { capacitance: 100e-6, initialVoltage: 0 }),
      ],
      [
        ['b:pos', 'r:a'],
        ['r:b', 'c:a'],
        ['c:b', 'b:neg'],
      ],
    );
    const sim = new CircuitSimulator(doc);
    let peak = 0;
    // Let transient settle (RC τ=10 ms) for 1 s, then sample a full cycle finely.
    for (let i = 0; i < 120; i += 1) sim.step(1 / 120);
    for (let i = 0; i < 120; i += 1) {
      const snap = sim.step(1 / 1200);
      peak = Math.max(peak, Math.abs(snap.readings.r!.currentA));
    }
    const xc = 1 / (2 * Math.PI * 50 * 100e-6);
    const z = Math.hypot(100, xc);
    const expectedPeak = 10 / z;
    expect(Math.abs(peak - expectedPeak) / expectedPeak).toBeLessThan(0.02);
  });
});

describe('stage 08 field lab analytic superposition', () => {
  const source = (overrides: Partial<FieldSourceIR>): FieldSourceIR => ({
    id: 'q1',
    kind: 'pointCharge',
    params: { q: 1e-6 },
    position: [0, 0, 0],
    orientation: [0, 0, 0, 1],
    ...overrides,
  });

  it('E/V of 1 µC at 0.10 m match kq/r² and kq/r to 1e-9 relative', () => {
    const sources = [source({})];
    const s = fieldSampleAt(sources, 0.1, 0, 0);
    const k = ELECTRICITY_CONFIG.constants.k;
    const e = (k * 1e-6) / 0.01;
    const v = (k * 1e-6) / 0.1;
    expect(Math.abs(s.ex - e) / e).toBeLessThan(1e-9);
    expect(Math.abs(s.potentialV - v) / v).toBeLessThan(1e-9);
    expect(e).toBeCloseTo(8.99e5, -3);
    expect(v).toBeCloseTo(8.99e4, -2);
  });

  it('two +1 µC at 0.10 m: F=0.899 N, midpoint E=0 and V=3.60e5 V', () => {
    const k = ELECTRICITY_CONFIG.constants.k;
    const f = coulombForce(1e-6, 1e-6, 0.1);
    expect(f).toBeCloseTo(0.8988, 3);
    expect(Math.abs(f - 0.899) / 0.899).toBeLessThan(0.001);
    const sources = [
      source({ id: 'q1', position: [-0.05, 0, 0] }),
      source({ id: 'q2', position: [0.05, 0, 0] }),
    ];
    const mid = fieldSampleAt(sources, 0, 0, 0);
    expect(Math.hypot(mid.ex, mid.ey, mid.ez)).toBeLessThan(1e-6);
    const vExpected = (2 * k * 1e-6) / 0.05;
    expect(Math.abs(mid.potentialV - vExpected) / vExpected).toBeLessThan(1e-9);
    expect(vExpected).toBeCloseTo(3.6e5, -4);
  });

  it('dipole far-field on-axis matches 2kp/r³ within 1% and near midpoint is zero field', () => {
    const k = ELECTRICITY_CONFIG.constants.k;
    const d = 0.1;
    const q = 1e-6;
    const s = dipoleField(q, [0, 0, 0], d, [1, 0, 0], 1.0, 0, 0);
    const p = q * d;
    const approx = (2 * k * p) / 1.0 ** 3;
    expect(Math.abs(s.ex - approx) / approx).toBeLessThan(0.01);
    const mid = dipoleField(q, [0, 0, 0], d, [1, 0, 0], 0, 0, 0);
    const midExpected = (8 * k * q) / (d * d);
    expect(Math.abs(mid.ex + midExpected) / midExpected).toBeLessThan(1e-9);
  });

  it('plates: C=88.5 pF, Q=8.85 nC, E=1.0e5 V/m, U=0.443 µJ at 100 V, inside uniform', () => {
    const c = plateCapacitance(0.01, 0.001, 1);
    expect(c).toBeCloseTo(88.54e-12, 14);
    const q = c * 100;
    expect(q).toBeCloseTo(8.854e-9, 11);
    expect(0.5 * c * 100 * 100).toBeCloseTo(4.427e-7, 9);
    const src = source({
      kind: 'plates',
      params: { voltageV: 100, gapM: 0.001, areaM2: 0.01, plateHeightM: 0.012 },
      orientation: [0, 0, 0, 1],
    });
    const inside = fieldSampleAt([src], 0, 0, 0);
    expect(Math.abs(Math.abs(inside.ex) - 1e5) / 1e5).toBeLessThan(1e-9);
    expect(inside.capped).toBe(false);
    const outside = fieldSampleAt([src], 0.02, 0, 0);
    expect(Math.abs(outside.ex)).toBeLessThan(1e5);
    expect(outside.capped).toBe(true);
  });

  it('softening caps field near a charge and discloses capped flag', () => {
    const near = pointChargeField(1e-6, [0, 0, 0], 0.001, 0, 0);
    expect(near.capped).toBe(true);
    const atSoft = pointChargeField(1e-6, [0, 0, 0], 0.005, 0, 0);
    expect(near.ex).toBeCloseTo(atSoft.ex, 9);
    expect(Number.isFinite(near.ex)).toBe(true);
  });

  it('magnetic sources: bar magnet dipole formula, solenoid on-axis μ0nI, infinite wire μ0I/(2πr)', () => {
    const m = 1.25;
    const s = barMagnetField(m, [0, 0, 0], [1, 0, 0], 0.1, 0, 0);
    const expected = ((ELECTRICITY_CONFIG.constants.mu0 / (4 * Math.PI)) * (2 * m)) / 0.1 ** 3;
    expect(Math.abs(s.bx - expected) / expected).toBeLessThan(1e-9);
    const sol = solenoidField(
      { turnsPerM: 1000, currentA: 1, lengthM: 0.2, radiusM: 0.03 },
      [0, 0, 0],
      [1, 0, 0],
      0,
      0,
      0,
    );
    expect(sol.bx).toBeCloseTo(ELECTRICITY_CONFIG.constants.mu0 * 1000, 12);
    const wire = fieldSampleAt(
      [source({ kind: 'wireCurrent', params: { currentA: 5 }, position: [0, 0, 0] })],
      0.1,
      0,
      0,
    );
    const expectedB = (ELECTRICITY_CONFIG.constants.mu0 * 5) / (2 * Math.PI * 0.1);
    expect(Math.hypot(wire.bx, wire.by) / expectedB).toBeCloseTo(1, 9);
  });

  it('field lines terminate, stay finite near charges, and respect tier caps', () => {
    const sources = [
      source({ id: 'p', params: { q: 1e-6 }, position: [-0.05, 0, 0] }),
      source({ id: 'n', params: { q: -1e-6 }, position: [0.05, 0, 0] }),
    ];
    const seeds = seedFieldLines(sources, 400);
    expect(seeds.starts.length).toBeGreaterThan(0);
    expect(seeds.starts.length).toBeLessThanOrEqual(400);
    let terminated = 0;
    for (const start of seeds.starts.slice(0, 40)) {
      const line = traceFieldLine(sources, start.point, start.direction, { maxSteps: 600 });
      expect(line.points.every((p) => p.every(Number.isFinite))).toBe(true);
      if (line.terminated === 'negative') terminated += 1;
    }
    expect(terminated).toBeGreaterThan(0);
  });

  it('equipotential contours are generated and finite', () => {
    const sources = [
      source({ id: 'p', params: { q: 1e-6 }, position: [-0.05, 0, 0] }),
      source({ id: 'n', params: { q: -1e-6 }, position: [0.05, 0, 0] }),
    ];
    const result = equipotentialContours(sources, 0.3, 32);
    expect(result.segments.length).toBeGreaterThan(10);
    expect(result.segments.every((s) => Number.isFinite(s.x1 + s.y1 + s.x2 + s.y2))).toBe(true);
    expect(result.values.every(Number.isFinite)).toBe(true);
  });
});

describe('stage 08 Lorentz / Boris pusher', () => {
  it('proton v=1e6 B=0.10 T: r=0.104 m, T=6.56e-7 s within 0.5%, energy drift < 0.1%', () => {
    const { chargeC, massKg } = lorentzParams('proton');
    const r = cyclotronRadius(chargeC, massKg, 1e6, 0.1);
    const T = cyclotronPeriod(chargeC, massKg, 0.1);
    expect(Math.abs(r - 0.104) / 0.104).toBeLessThan(0.005);
    expect(Math.abs(T - 6.56e-7) / 6.56e-7).toBeLessThan(0.005);
    const initial = {
      chargeC,
      massKg,
      position: [0, r, 0] as [number, number, number],
      velocity: [1e6, 0, 0] as [number, number, number],
    };
    const fields = {
      electric: [0, 0, 0] as [number, number, number],
      magnetic: [0, 0, 0.1] as [number, number, number],
    };
    const result = simulateLorentz(initial, fields, T / 200, 20000, { recordEvery: 10 });
    expect(result.energyDriftRel).toBeLessThan(0.001);
    expect(Math.abs(result.radiusMeasuredM - r) / r).toBeLessThan(0.005);
    const e = kineticEnergyJ(initial);
    expect(Math.abs(kineticEnergyJ(result.particle) - e) / e).toBeLessThan(0.001);
  });

  it('electron same B=1 mT: r=5.7 mm (bench scaling shown)', () => {
    const { chargeC, massKg } = lorentzParams('electron');
    const r = cyclotronRadius(chargeC, massKg, 1e6, 0.001);
    expect(r).toBeCloseTo(5.69e-3, 2);
    expect(r * 1000).toBeCloseTo(5.7, 1);
  });

  it('velocity selector: v=E/B=1e6 undeflected, ±20% visibly curves away', () => {
    const { chargeC, massKg } = lorentzParams('proton');
    const fields = velocitySelectorFields(1e4, 0.01);
    const dt = 1e-8;
    const straight = simulateLorentz(
      { chargeC, massKg, position: [0, 0, 0], velocity: [1e6, 0, 0] },
      fields,
      dt,
      400,
      { recordEvery: 100 },
    );
    expect(Math.abs(straight.particle.position[1])).toBeLessThan(1e-9);
    const fast = simulateLorentz(
      { chargeC, massKg, position: [0, 0, 0], velocity: [1.2e6, 0, 0] },
      fields,
      dt,
      400,
      { recordEvery: 100 },
    );
    const slow = simulateLorentz(
      { chargeC, massKg, position: [0, 0, 0], velocity: [0.8e6, 0, 0] },
      fields,
      dt,
      400,
      { recordEvery: 100 },
    );
    expect(Math.abs(fast.particle.position[1])).toBeGreaterThan(1e-4);
    expect(Math.abs(slow.particle.position[1])).toBeGreaterThan(1e-4);
    expect(Math.sign(fast.particle.position[1])).toBe(-Math.sign(slow.particle.position[1]));
  });

  it('E×B drift velocity agrees with E×B/B² within 1%', () => {
    const { chargeC, massKg } = lorentzParams('proton');
    const E: [number, number, number] = [0, 100, 0];
    const B: [number, number, number] = [0, 0, 0.1];
    const drift = driftVelocityEcrossB(E, B);
    expect(drift[0]).toBeCloseTo(1000, 6);
    const fields = { electric: E, magnetic: B };
    let particle = {
      chargeC,
      massKg,
      position: [0, 0, 0] as [number, number, number],
      velocity: [0, 0, 0] as [number, number, number],
    };
    const dt = 1e-6;
    const steps = 2000;
    for (let i = 0; i < steps; i += 1) {
      particle = advanceLorentz(particle, fields, dt).particle;
    }
    const avgVx = particle.position[0] / (steps * dt);
    expect(Math.abs(avgVx - drift[0]) / drift[0]).toBeLessThan(0.01);
  });

  it('helix pitch = v_parallel · T within 1%, parallel velocity constant', () => {
    const { chargeC, massKg } = lorentzParams('proton');
    const speed = 1e6;
    const angle = 30;
    const B = 0.1;
    const pitch = helixPitch(speed, angle, chargeC, massKg, B);
    const T = cyclotronPeriod(chargeC, massKg, B);
    expect(Math.abs(pitch - speed * Math.cos((angle * Math.PI) / 180) * T) / pitch).toBeLessThan(
      0.01,
    );
    const rPerp = cyclotronRadius(chargeC, massKg, speed * Math.sin((angle * Math.PI) / 180), B);
    const initial = {
      chargeC,
      massKg,
      position: [0, rPerp, 0] as [number, number, number],
      velocity: [
        speed * Math.cos((angle * Math.PI) / 180),
        0,
        -speed * Math.sin((angle * Math.PI) / 180),
      ] as [number, number, number],
    };
    const fields = {
      electric: [0, 0, 0] as [number, number, number],
      magnetic: [B, 0, 0] as [number, number, number],
    };
    const result = simulateLorentz(initial, fields, T / 400, 400, { recordEvery: 1 });
    expect(Math.abs(result.particle.position[0] - pitch) / pitch).toBeLessThan(0.01);
    expect(result.particle.velocity[0]).toBeCloseTo(initial.velocity[0], 1);
  });

  it('determinism: same initial state 10⁴ steps gives identical hash', () => {
    const { chargeC, massKg } = lorentzParams('proton');
    const initial = {
      chargeC,
      massKg,
      position: [0, 0.104, 0] as [number, number, number],
      velocity: [1e6, 0, 0] as [number, number, number],
    };
    const fields = {
      electric: [0, 0, 0] as [number, number, number],
      magnetic: [0, 0, 0.1] as [number, number, number],
    };
    const dt = 1e-9;
    const a = simulateLorentz(initial, fields, dt, 10000);
    const b = simulateLorentz(initial, fields, dt, 10000);
    expect(a.hash).toBe(b.hash);
    expect(hashParticle(a.particle, 10000)).toBe(hashParticle(b.particle, 10000));
  });

  it('Boris donor preserves speed exactly in pure B', () => {
    const initial = {
      chargeC: -1.602176634e-19,
      massKg: 9.1093837015e-31,
      position: [0, 0, 0] as [number, number, number],
      velocity: [1e6, 2e5, 0] as [number, number, number],
    };
    const next = borisDonor(initial, { electric: [0, 0, 0], magnetic: [0, 0, 0.01] }, 1e-10);
    expect(kineticEnergyJ({ massKg: initial.massKg, velocity: next.velocity })).toBeCloseTo(
      kineticEnergyJ(initial),
      18,
    );
  });
});

describe('stage 08 induction, transformer and DC machine', () => {
  it('worked example: N=200, A=0.010 m², ΔB=0.050 T in 0.10 s → |EMF| = 1.0 V', () => {
    const emf = rampEmfV(200, 0.01, 0.05, 0.1);
    expect(emf).toBeCloseTo(1.0, 12);
  });

  it('moving magnet: EMF equals analytic -N dΦ/dt, open coil has no current/force, closed opposes motion', () => {
    const x = 0.1;
    const v = 0.35;
    const turns = 200;
    const area = 0.01;
    const m = 1.25;
    const half = 0.04;
    const emfAnalytic = magnetDipoleEmf(x, v, turns, area, m, half);
    const h = 1e-6;
    const dPhi = magnetDipoleFlux(x + v * h, m, area, half) - magnetDipoleFlux(x, m, area, half);
    const emfNumeric = (-turns * dPhi) / h;
    expect(Math.abs(emfAnalytic - emfNumeric) / Math.abs(emfNumeric)).toBeLessThan(1e-4);
    const open = coilMagnetAt(0.2, {
      turns,
      areaM2: area,
      magnetMomentAm2: m,
      speedMps: v,
      loadOhm: 10,
      circuitOpen: true,
      magnetLengthM: 0.08,
    });
    expect(open.currentA).toBe(0);
    expect(open.forceN).toBe(0);
    const closed = coilMagnetAt(0.2, {
      turns,
      areaM2: area,
      magnetMomentAm2: m,
      speedMps: v,
      loadOhm: 10,
      circuitOpen: false,
      magnetLengthM: 0.08,
    });
    expect(closed.currentA).toBeCloseTo(closed.emfV / 10, 9);
    expect(closed.forceN).toBeLessThan(0);
    expect(closed.powerW).toBeGreaterThan(0);
  });

  it('transformer: 230 V → 12 V needs ratio 0.0522; ideal power balance; DC gives 0 secondary; lossy efficiency < 1', () => {
    const ideal = transformerSolve({
      primaryTurns: 1000,
      secondaryTurns: 52,
      primaryVoltageV: 230,
      loadOhm: 10,
      primaryResistanceOhm: 2,
      secondaryResistanceOhm: 0.2,
      coreLossW: 2,
      sourceType: 'ac',
      frequencyHz: 50,
      lossy: false,
    });
    expect(ideal.ratio).toBeCloseTo(0.052, 6);
    expect(ideal.secondaryRmsV).toBeCloseTo(230 * 0.052, 6);
    expect(ideal.secondaryRmsV).toBeCloseTo(12, 0);
    expect(ideal.efficiency).toBe(1);
    expect(ideal.primaryCurrentA).toBeCloseTo(ideal.secondaryCurrentA * 0.052, 9);
    const lossy = transformerSolve({
      primaryTurns: 1000,
      secondaryTurns: 52,
      primaryVoltageV: 230,
      loadOhm: 10,
      primaryResistanceOhm: 2,
      secondaryResistanceOhm: 0.2,
      coreLossW: 2,
      sourceType: 'ac',
      frequencyHz: 50,
      lossy: true,
    });
    expect(lossy.efficiency).toBeLessThan(1);
    expect(lossy.efficiency).toBeGreaterThan(0.8);
    const dc = transformerSolve({
      primaryTurns: 1000,
      secondaryTurns: 52,
      primaryVoltageV: 230,
      loadOhm: 10,
      primaryResistanceOhm: 2,
      secondaryResistanceOhm: 0.2,
      coreLossW: 2,
      sourceType: 'dc',
      frequencyHz: 0,
      lossy: true,
    });
    expect(dc.secondaryRmsV).toBe(0);
    expect(dc.secondaryCurrentA).toBe(0);
    expect(dc.primaryCurrentDcA).toBeCloseTo(230 / 2, 9);
  });

  it('DC motor: 6 V stall 3 A, no-load ω≈120 rad/s, loaded τ=0.02 → I=0.40 A, ω=104 rad/s, energy residual < 1%', () => {
    const params = defaultMachineParams();
    const m0 = new DCMachine(params);
    const stall = m0.previewMotor(6);
    expect(stall.currentA).toBeCloseTo(3, 9);
    expect(stall.omega).toBe(0);

    const noLoad = new DCMachine(params);
    let s = noLoad.stepMotor(6, DT);
    for (let i = 0; i < 480; i += 1) s = noLoad.stepMotor(6, DT);
    expect(s.omega).toBeGreaterThan(118);
    expect(s.omega).toBeLessThan(121);
    expect(s.currentA).toBeLessThan(0.05);
    expect(s.residualRel).toBeLessThan(0.01);

    const loaded = new DCMachine(defaultMachineParams({ loadTorque: 0.02 }));
    let ls = loaded.stepMotor(6, DT);
    for (let i = 0; i < 600; i += 1) ls = loaded.stepMotor(6, DT);
    expect(Math.abs(ls.currentA - 0.4) / 0.4).toBeLessThan(0.005);
    expect(Math.abs(ls.omega - 104) / 104).toBeLessThan(0.005);
    expect(ls.voltageV).toBe(6);
    expect(ls.emfV).toBeCloseTo(5.2, 2);
    expect(
      Math.abs(ls.mechanicalOutJ - 0.02 * ls.angle) / Math.max(1e-9, ls.mechanicalOutJ),
    ).toBeLessThan(0.01);
    expect(ls.residualRel).toBeLessThan(0.01);
  });

  it('generator: terminal V=keω−IR, braking torque sign/magnitude, power balance residual < 1%', () => {
    const gen = new DCMachine(defaultMachineParams());
    const state = gen.previewGenerator(104, 10);
    const emf = 0.05 * 104;
    const expectedI = emf / (2 + 10);
    expect(state.emfV).toBeCloseTo(emf, 9);
    expect(state.currentA).toBeCloseTo(expectedI, 9);
    expect(state.voltageV).toBeCloseTo(emf - expectedI * 2, 9);
    expect(state.torqueNm).toBeCloseTo(0.05 * expectedI, 9);
    expect(state.torqueNm).toBeGreaterThan(0);
    expect(state.efficiency).toBeGreaterThan(0);
    expect(state.efficiency).toBeLessThan(1);
    expect(state.residualRel).toBeLessThan(0.01);
    expect(state.mechanicalOutJ).toBeCloseTo(state.voltageV * expectedI, 9);
  });
});
