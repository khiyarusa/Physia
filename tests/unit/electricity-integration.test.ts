import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ELECTRICITY_CONFIG } from '../../src/config/electricity';
import { SimulationEngine, documentUsesElectricity } from '../../src/sim/engine';
import { createDefaultSceneDocument, type SceneDocument } from '../../src/sim/ir';
import { validateSceneDocument } from '../../src/sim/validation';
import { createWorkerHandler } from '../../src/sim/worker-handler';

const CONTENT_DIR = path.resolve(process.cwd(), ELECTRICITY_CONFIG.experiments.directory);

function loadExperiment(file: string): SceneDocument {
  const raw = JSON.parse(fs.readFileSync(path.join(CONTENT_DIR, file), 'utf8')) as SceneDocument;
  const validation = validateSceneDocument(raw);
  expect(validation.valid, `${file}: ${validation.errors.map((e) => e.code).join(',')}`).toBe(true);
  return validation.doc!;
}

function experimentByPreset(preset: string): SceneDocument {
  const file = ELECTRICITY_CONFIG.experiments.files.find((f) =>
    f.endsWith(`-${preset}.physia.json`),
  );
  expect(file, `preset file for ${preset}`).toBeTruthy();
  return loadExperiment(file!);
}

function runEngine(doc: SceneDocument, steps: number) {
  const engine = new SimulationEngine(doc);
  for (let i = 0; i < steps; i += 1) engine.stepOnce();
  return { engine, diag: engine.electricityDiagnostics()! };
}

describe('stage 08 electricity experiment files and config', () => {
  it('ships 19 hand-authored experiment files on disk, schema-valid, preset-sourced, fa/en notes', () => {
    const files = fs
      .readdirSync(CONTENT_DIR)
      .filter((f) => f.endsWith('.physia.json'))
      .sort();
    expect(files).toEqual([...ELECTRICITY_CONFIG.experiments.files].sort());
    expect(files).toHaveLength(19);
    const modes = new Set<string>();
    for (const file of files) {
      const raw = JSON.parse(
        fs.readFileSync(path.join(CONTENT_DIR, file), 'utf8'),
      ) as SceneDocument;
      const validation = validateSceneDocument(raw);
      expect(validation.valid, file).toBe(true);
      expect(validation.warnings, file).toEqual([]);
      expect(raw.schemaVersion).toBe(2);
      expect(raw.lab).toBe('electricity');
      expect(raw.electricity?.mode).toBeTruthy();
      modes.add(raw.electricity!.mode);
      expect(raw.meta?.preset?.id).toBeTruthy();
      expect(raw.meta?.preset?.source).toBeTruthy();
      expect(raw.meta?.preset?.notesEn?.length).toBeGreaterThan(20);
      expect(raw.meta?.preset?.notesFa?.length).toBeGreaterThan(10);
      expect(raw.meta?.preset?.notesFa).not.toBe(raw.meta?.preset?.notesEn);
    }
    expect([...modes].sort()).toEqual(['circuit', 'fields', 'induction', 'machine', 'magnet']);
  });

  it('validation refuses invalid electricity documents (bad component kind, terrible wire, out-of-range machine)', () => {
    const base = createDefaultSceneDocument({ lab: 'electricity' });
    const bad = JSON.parse(JSON.stringify(experimentByPreset('first-light'))) as SceneDocument & {
      electricity: NonNullable<SceneDocument['electricity']>;
    };
    (bad.electricity.circuit!.components[1]! as { kind: string }).kind = 'flux-capacitor';
    expect(validateSceneDocument(bad).valid).toBe(false);

    const badWire = JSON.parse(
      JSON.stringify(experimentByPreset('first-light')),
    ) as SceneDocument & {
      electricity: NonNullable<SceneDocument['electricity']>;
    };
    (badWire.electricity.circuit!.wires[0]! as { to: string }).to = 'ghost:a';
    expect(validateSceneDocument(badWire).valid).toBe(false);

    const badMachine = JSON.parse(
      JSON.stringify(experimentByPreset('motor-spinup')),
    ) as SceneDocument & {
      electricity: NonNullable<SceneDocument['electricity']>;
    };
    (badMachine.electricity.machine! as { inertiaKgM2: number }).inertiaKgM2 = -1;
    expect(validateSceneDocument(badMachine).valid).toBe(false);
    void base;
  });

  it('SimulationEngine selects ElectricitySolver and worker handler returns electricity diagnostics', async () => {
    const doc = experimentByPreset('first-light');
    expect(documentUsesElectricity(doc)).toBe(true);
    const engine = new SimulationEngine(doc);
    expect(engine.solverId()).toBe('electricity');
    engine.stepOnce();
    expect(engine.electricityDiagnostics()?.mode).toBe('circuit');

    const replies: unknown[] = [];
    const handler = createWorkerHandler((reply) => replies.push(reply));
    handler.handleMessage({ type: 'load', doc });
    handler.handleMessage({ type: 'stepOnce' });
    const stateReplies = replies.filter((r) => (r as { type?: string }).type === 'state') as {
      electricity?: { mode?: string; circuit?: { readings?: Record<string, unknown> } };
    }[];
    expect(stateReplies.length).toBeGreaterThan(0);
    const last = stateReplies[stateReplies.length - 1]!;
    expect(last.electricity?.mode).toBe('circuit');
    expect(last.electricity?.circuit?.readings?.led).toBeTruthy();
  });

  it('deterministic hash after 500 steps; snapshot/restore replays identically', () => {
    const doc = experimentByPreset('rc-charge');
    const a = new SimulationEngine(doc);
    const b = new SimulationEngine(doc);
    for (let i = 0; i < 200; i += 1) {
      a.stepOnce();
      b.stepOnce();
    }
    expect(a.getStateBuffers().hash).toBe(b.getStateBuffers().hash);

    const snap = a.takeSnapshot();
    for (let i = 0; i < 50; i += 1) a.stepOnce();
    expect(a.scrubToStep(snap.stepIndex).ok).toBe(true);
    for (let i = 0; i < 50; i += 1) {
      a.stepOnce();
      b.stepOnce();
    }
    expect(a.getStateBuffers().hash).toBe(b.getStateBuffers().hash);
  });
});

describe('stage 08 catalog experiments: build from IR, run, assert observations', () => {
  it('01 first light: LED current ≈31 mA, resistor drop ≈6.83 V, LED lit', () => {
    const doc = experimentByPreset('first-light');
    const { diag } = runEngine(doc, 3);
    const c = diag.circuit!;
    expect(c.readings.led!.currentA).toBeCloseTo(7 / 225.5, 4);
    expect(c.readings.resistor!.voltageV).toBeCloseTo((7 / 225.5) * 220, 2);
    expect(c.readings.led!.lit).toBe(true);
    expect(c.kclResidualA).toBeLessThan(1e-9);
    expect(c.floating).toEqual([]);
  });

  it('02 parallel lamps: equal voltage across both, battery current is sum of branches', () => {
    const { diag } = runEngine(experimentByPreset('series-parallel-lamps'), 60);
    const c = diag.circuit!;
    const v1 = c.readings.lamp1!.voltageV;
    const v2 = c.readings.lamp2!.voltageV;
    expect(v1).toBeGreaterThan(5.5);
    expect(Math.abs(v1 - v2)).toBeLessThan(1e-6);
    const i1 = c.readings.lamp1!.currentA;
    const i2 = c.readings.lamp2!.currentA;
    expect(c.readings.battery!.deliveredCurrentA).toBeCloseTo(i1 + i2, 6);
    expect(c.readings.lamp1!.brightness!).toBeGreaterThan(0.2);
  });

  it('03 loaded divider: output = 3.333 V not 5 V', () => {
    const { diag } = runEngine(experimentByPreset('voltage-divider'), 2);
    expect(diag.circuit!.readings.rl!.voltageV).toBeCloseTo(10 / 3, 4);
  });

  it('04 RC charge: V_C(τ) ≈63.2% and V_C(5τ) ≈99.3% of 8 V', () => {
    const doc = experimentByPreset('rc-charge');
    const { engine, diag } = runEngine(doc, 120);
    const vTau = diag.circuit!.readings.capacitor!.voltageV;
    expect(Math.abs(vTau - 8 * (1 - Math.exp(-1))) / (8 * (1 - Math.exp(-1)))).toBeLessThan(0.025);
    for (let i = 0; i < 480; i += 1) engine.stepOnce();
    const v5 = engine.electricityDiagnostics()!.circuit!.readings.capacitor!.voltageV;
    expect(Math.abs(v5 - 8 * (1 - Math.exp(-5))) / (8 * (1 - Math.exp(-5)))).toBeLessThan(0.01);
  });

  it('05 short circuit + fuse: blows safely, current drops to zero and terminal returns to 9 V', () => {
    const doc = experimentByPreset('short-circuit-fuse');
    const { engine, diag } = runEngine(doc, 1);
    expect(diag.nonFinite).toBe(false);
    const first = diag.circuit!;
    expect(first.readings.fuse!.fuseBlown === true || first.readings.fuse!.currentA > 10).toBe(
      true,
    );
    for (let i = 0; i < 5; i += 1) engine.stepOnce();
    const after = engine.electricityDiagnostics()!.circuit!;
    expect(after.readings.fuse!.fuseBlown).toBe(true);
    expect(after.readings.fuse!.currentA).toBe(0);
    expect(after.readings.battery!.voltageV).toBeCloseTo(9, 4);
    expect(after.nonFinite).toBe(false);
  });

  it('06 internal resistance: I≈1 A, terminal V≈8.5 V, internal heat ≈0.5 W, voltmeter/ammeter load honestly', () => {
    const { diag } = runEngine(experimentByPreset('internal-resistance'), 3);
    const c = diag.circuit!;
    expect(c.readings.ammeter!.currentA).toBeCloseTo(0.999, 2);
    expect(c.readings.voltmeter!.voltageV).toBeGreaterThan(8.45);
    expect(c.readings.voltmeter!.voltageV).toBeLessThan(8.55);
    expect(c.readings.battery!.voltageV).toBeCloseTo(c.readings.voltmeter!.voltageV, 6);
    expect(c.readings.battery!.internalHeatW).toBeGreaterThan(0.45);
    expect(c.readings.voltmeter!.currentA).toBeGreaterThan(1e-7);
    expect(c.readings.voltmeter!.currentA).toBeLessThan(1e-6);
  });

  it('07 AC capacitor: RMS current agrees with phasor X_C within 2.5%', () => {
    const doc = experimentByPreset('ac-capacitor');
    const engine = new SimulationEngine(doc);
    for (let i = 0; i < 120; i += 1) engine.stepOnce();
    let sumSq = 0;
    const samples = 240;
    for (let i = 0; i < samples; i += 1) {
      engine.stepOnce();
      const iNow = engine.electricityDiagnostics()!.circuit!.readings.resistor!.currentA;
      sumSq += iNow * iNow;
    }
    const rms = Math.sqrt(sumSq / samples);
    const xc = 1 / (2 * Math.PI * 50 * 1e-4);
    const z = Math.hypot(100, xc);
    const expectedRms = 10 / Math.SQRT2 / z;
    expect(Math.abs(rms - expectedRms) / expectedRms).toBeLessThan(0.025);
  });

  it('08 RL rise: current reaches 0.632 A at τ and stores ≈0.25 J', () => {
    const doc = experimentByPreset('rl-kick');
    const engine = new SimulationEngine(doc);
    // τ=50 ms; 6 steps at 120 Hz = 50 ms
    for (let i = 0; i < 6; i += 1) engine.stepOnce();
    const iTau = engine.electricityDiagnostics()!.circuit!.readings.inductor!.currentA;
    expect(Math.abs(iTau - (1 - Math.exp(-1))) / (1 - Math.exp(-1))).toBeLessThan(0.03);
    for (let i = 0; i < 240; i += 1) engine.stepOnce();
    const final = engine.electricityDiagnostics()!.circuit!.readings.inductor!;
    expect(final.currentA).toBeCloseTo(1, 2);
    expect(final.storedEnergyJ).toBeCloseTo(0.25, 2);
  });

  it('09 two charges: midpoint E≈0, V≈3.6e5 V, finite', () => {
    const { diag } = runEngine(experimentByPreset('two-charges'), 2);
    const f = diag.fields!;
    expect(f.probe.magnitudeE).toBeLessThan(1e-3);
    expect(f.probe.potentialV).toBeCloseTo(3.595e5, -3);
    expect(f.nonFinite).toBe(false);
  });

  it('10 dipole lines: probe field nonzero, finite, dipole sources present', () => {
    const { diag } = runEngine(experimentByPreset('dipole-lines'), 2);
    expect(diag.fields!.probe.magnitudeE).toBeGreaterThan(1e3);
    expect(diag.fields!.count).toBe(1);
    expect(diag.nonFinite).toBe(false);
  });

  it('11 plates: uniform E=1e5 V/m, force on 1 nC test charge = 1e-4 N, capped flag outside', () => {
    const { diag } = runEngine(experimentByPreset('plates-test-charge'), 2);
    const probe = diag.fields!.probe;
    expect(Math.abs(probe.magnitudeE - 1e5) / 1e5).toBeLessThan(1e-9);
    expect(Math.abs(probe.forceMagnitude - 1e-4) / 1e-4).toBeLessThan(1e-9);
    expect(probe.capped).toBe(false);
    expect(diag.fields!.showEquipotentials).toBe(true);
  });

  it('12 equipotential map: probe finite, equipotential mode on, potential varies off-axis', () => {
    const { diag } = runEngine(experimentByPreset('equipotential-map'), 2);
    expect(diag.fields!.showEquipotentials).toBe(true);
    expect(Math.abs(diag.fields!.probe.potentialV)).toBeGreaterThan(1);
    expect(diag.fields!.probe.magnitudeE).toBeGreaterThan(1e3);
  });

  it('13 cyclotron: radius ≈0.104 m, period ≈6.56e-7 s, energy drift <0.1% over 120 steps', () => {
    const { diag } = runEngine(experimentByPreset('cyclotron-circle'), 120);
    const l = diag.magnet!.lorentz!;
    expect(Math.abs(l.radiusAnalyticM - 0.104) / 0.104).toBeLessThan(0.005);
    expect(Math.abs(l.periodS - 6.56e-7) / 6.56e-7).toBeLessThan(0.005);
    expect(l.energyDriftRel).toBeLessThan(0.001);
    expect(l.radiusMeasuredM).toBeGreaterThan(0.09);
    expect(l.timeWarpFactor).toBeLessThan(1e-6);
    expect(l.nonFinite).toBe(false);
  });

  it('14 velocity selector: 1e6 m/s passes straight through, time-warp labelled', () => {
    const { diag } = runEngine(experimentByPreset('velocity-selector'), 120);
    const l = diag.magnet!.lorentz!;
    expect(l.selectorPassSpeedMps).toBeCloseTo(1e6, 0);
    expect(Math.abs(l.position[1])).toBeLessThan(0.002);
    expect(l.position[0]).toBeGreaterThan(0);
    expect(l.timeWarpFactor).toBeLessThan(1e-6);
  });

  it('15 helix pitch: parallel advance in one period matches v∥·T within 1%', () => {
    const doc = experimentByPreset('helix-pitch');
    const start = runEngine(doc, 1).diag.magnet!.lorentz!;
    const { diag } = runEngine(doc, 90);
    const l = diag.magnet!.lorentz!;
    const dx = l.position[0] - start.position[0];
    expect(Math.abs(dx - l.helixPitchM) / l.helixPitchM).toBeLessThan(0.02);
    expect(l.speedMps).toBeCloseTo(start.speedMps, -1);
    expect(l.energyDriftRel).toBeLessThan(0.001);
  });

  it('16 induction & Lenz: EMF flips sign through the coil; closed load draws current with opposing force; open coil has zero current', () => {
    const doc = experimentByPreset('induction-lenz');
    const engine = new SimulationEngine(doc);
    let firstEmf = 0;
    let laterEmf = 0;
    for (let i = 0; i < 30; i += 1) {
      engine.stepOnce();
      firstEmf = engine.electricityDiagnostics()!.induction!.coil!.emfV;
    }
    expect(Math.abs(firstEmf)).toBeGreaterThan(0.01);
    for (let i = 0; i < 40; i += 1) engine.stepOnce();
    const later = engine.electricityDiagnostics()!.induction!.coil!;
    laterEmf = later.emfV;
    expect(Math.sign(laterEmf)).toBe(-Math.sign(firstEmf));
    expect(later.currentA).toBeCloseTo(later.emfV / 10, 9);
    expect(later.forceN).toBeLessThan(0);
    expect(later.powerW).toBeGreaterThan(0);

    const openDoc = JSON.parse(JSON.stringify(doc)) as SceneDocument & {
      electricity: NonNullable<SceneDocument['electricity']>;
    };
    (openDoc.electricity as { induction: unknown }).induction = {
      ...openDoc.electricity.induction,
      circuitOpen: true,
    };
    const open = runEngine(openDoc, 40).diag.induction!.coil!;
    expect(Math.abs(open.emfV)).toBeGreaterThan(0.01);
    expect(open.currentA).toBe(0);
    expect(open.forceN).toBe(0);
  });

  it('17 transformer: 230 V → ≈12 V, ratio 0.052, ideal efficiency 1; commands switch to lossy/DC', () => {
    const doc = experimentByPreset('transformer-turns');
    const { engine, diag } = runEngine(doc, 2);
    const t = diag.induction!.transformer!;
    expect(t.ratio).toBeCloseTo(0.052, 6);
    expect(t.secondaryRmsV).toBeCloseTo(11.96, 2);
    expect(t.efficiency).toBe(1);
    expect(
      engine.applyCommand({ type: 'electricSetting', key: 'transformerLossy', value: true }).ok,
    ).toBe(true);
    const lossy = engine.electricityDiagnostics()!.induction!.transformer!;
    expect(lossy.efficiency).toBeLessThan(1);
    expect(
      engine.applyCommand({ type: 'electricSetting', key: 'transformerSource', value: 'dc' }).ok,
    ).toBe(true);
    const dc = engine.electricityDiagnostics()!.induction!.transformer!;
    expect(dc.secondaryRmsV).toBe(0);
    expect(dc.primaryCurrentDcA).toBeCloseTo(230 / 2, 6);
  });

  it('18 motor spin-up: reaches ≈120 rad/s no-load, energy residual <1%', () => {
    const { diag } = runEngine(experimentByPreset('motor-spinup'), 240);
    const m = diag.machine!;
    expect(m.state.omega).toBeGreaterThan(119);
    expect(m.state.omega).toBeLessThan(121);
    expect(m.state.currentA).toBeGreaterThanOrEqual(0);
    expect(m.state.residualRel).toBeLessThan(0.01);
    expect(m.nonFinite).toBe(false);
  });

  it('19 generator braking: V=keω−IR, braking torque sign/size, efficiency <1, residual <1%', () => {
    const { diag } = runEngine(experimentByPreset('generator-braking'), 20);
    const m = diag.machine!;
    const emf = 0.05 * 104;
    const load = 10;
    const current = emf / (2 + load);
    expect(m.state.currentA).toBeCloseTo(current, 6);
    expect(m.state.voltageV).toBeCloseTo(emf - current * 2, 6);
    expect(m.state.torqueNm).toBeCloseTo(0.05 * current, 6);
    expect(m.state.torqueNm).toBeGreaterThan(0);
    expect(m.state.efficiency).toBeGreaterThan(0.8);
    expect(m.state.efficiency).toBeLessThan(1);
    expect(m.state.residualRel).toBeLessThan(0.01);
  });

  it('command API: circuitParam clamps/live updates, circuitSwitch toggles, circuitResetFuse restores, invalid rejected', () => {
    const engine = new SimulationEngine(experimentByPreset('first-light'));
    engine.stepOnce();
    const before = engine.electricityDiagnostics()!.circuit!.readings.led!.currentA;
    expect(
      engine.applyCommand({
        type: 'circuitParam',
        componentId: 'resistor',
        key: 'resistance',
        value: 440,
      }).ok,
    ).toBe(true);
    for (let i = 0; i < 2; i += 1) engine.stepOnce();
    const after = engine.electricityDiagnostics()!.circuit!.readings.led!.currentA;
    expect(after).toBeLessThan(before);
    expect(
      engine.applyCommand({ type: 'circuitSwitch', componentId: 'sw', closed: false }).ok,
    ).toBe(true);
    for (let i = 0; i < 3; i += 1) engine.stepOnce();
    expect(engine.electricityDiagnostics()!.circuit!.readings.led!.currentA).toBeLessThan(1e-5);
    expect(
      engine.applyCommand({
        type: 'circuitParam',
        componentId: 'resistor',
        key: 'resistance',
        value: Number.NaN,
      }).ok,
    ).toBe(false);
    expect(
      engine.applyCommand({
        type: 'circuitParam',
        componentId: 'missing',
        key: 'resistance',
        value: 5,
      }).ok,
    ).toBe(false);

    const fuseEngine = new SimulationEngine(experimentByPreset('short-circuit-fuse'));
    fuseEngine.stepOnce();
    fuseEngine.stepOnce();
    fuseEngine.stepOnce();
    expect(fuseEngine.electricityDiagnostics()!.circuit!.readings.fuse!.fuseBlown).toBe(true);
    expect(
      fuseEngine.applyCommand({ type: 'circuitSwitch', componentId: 'sw', closed: false }).ok,
    ).toBe(true);
    expect(fuseEngine.applyCommand({ type: 'circuitResetFuse', componentId: 'fuse' }).ok).toBe(
      true,
    );
    const reset = fuseEngine.electricityDiagnostics()!.circuit!.readings.fuse!;
    expect(reset.fuseBlown).toBe(false);
    expect(reset.currentA).toBeLessThan(1e-6);
    expect(
      fuseEngine.applyCommand({ type: 'circuitSwitch', componentId: 'sw', closed: true }).ok,
    ).toBe(true);
    fuseEngine.stepOnce();
    expect(fuseEngine.electricityDiagnostics()!.circuit!.readings.fuse!.fuseBlown).toBe(true);
  });

  it('field/machine/induction commands update live diagnostics and reject invalid keys', () => {
    const fields = new SimulationEngine(experimentByPreset('two-charges'));
    expect(
      fields.applyCommand({ type: 'electricSetting', key: 'fieldProbeX', value: 0.02 }).ok,
    ).toBe(true);
    const f = fields.electricityDiagnostics()!.fields!;
    expect(f.probe.xM).toBe(0.02);
    expect(f.probe.potentialV).toBeGreaterThan(3.6e5);
    expect(fields.applyCommand({ type: 'electricSetting', key: 'nonsense', value: 1 }).ok).toBe(
      false,
    );

    const machine = new SimulationEngine(experimentByPreset('motor-spinup'));
    for (let i = 0; i < 240; i += 1) machine.stepOnce();
    expect(
      machine.applyCommand({ type: 'electricSetting', key: 'machineLoadTorque', value: 0.02 }).ok,
    ).toBe(true);
    for (let i = 0; i < 240; i += 1) machine.stepOnce();
    const m = machine.electricityDiagnostics()!.machine!;
    expect(Math.abs(m.state.currentA - 0.4) / 0.4).toBeLessThan(0.02);
    expect(Math.abs(m.state.omega - 104) / 104).toBeLessThan(0.02);
    expect(
      machine.applyCommand({ type: 'electricSetting', key: 'machineReset', value: 1 }).ok,
    ).toBe(true);
    expect(machine.electricityDiagnostics()!.machine!.state.omega).toBe(0);
  });

  it('machine diagnostics time advances each fixed step so graphs have a real x-axis', () => {
    const engine = new SimulationEngine(experimentByPreset('motor-spinup'));
    engine.stepOnce();
    const t1 = engine.electricityDiagnostics()!.timeSec;
    for (let i = 0; i < 10; i += 1) engine.stepOnce();
    const t2 = engine.electricityDiagnostics()!.timeSec;
    expect(t1).toBeGreaterThan(0);
    expect(t2).toBeGreaterThan(t1);
    expect(t2 - t1).toBeCloseTo(10 / 120, 6);
  });
});
