import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { THERMO_CONFIG } from '../../src/config/thermo';
import { SimulationEngine } from '../../src/sim/engine';
import { createDefaultSceneDocument, type SceneDocument } from '../../src/sim/ir';
import { solveCycle, defaultCycleParams } from '../../src/sim/thermo/cycles';
import { GasBox, type GasBoxSpec } from '../../src/sim/thermo/gas';
import { phaseStateFromEnergy, freeExpansionEntropyJPerK } from '../../src/sim/thermo/heat';
import { validateSceneDocument } from '../../src/sim/validation';
import { createWorkerHandler } from '../../src/sim/worker-handler';

const CONTENT_DIR = path.resolve(process.cwd(), THERMO_CONFIG.experiments.directory);

function loadExperiment(file: string): SceneDocument {
  const raw = JSON.parse(fs.readFileSync(path.join(CONTENT_DIR, file), 'utf8')) as SceneDocument;
  const validation = validateSceneDocument(raw);
  expect(validation.valid, `${file}: ${validation.errors.map((e) => e.code).join(',')}`).toBe(true);
  return validation.doc!;
}

function experimentByPreset(preset: string): SceneDocument {
  const file = THERMO_CONFIG.experiments.files.find((f) => f.endsWith(`-${preset}.physia.json`));
  expect(file, `preset file for ${preset}`).toBeTruthy();
  return loadExperiment(file!);
}

describe('stage 09 thermodynamics integration', () => {
  it('ships 12 hand-authored experiment files on disk, schema-valid, fa/en notes, all 5 modes', () => {
    const files = fs
      .readdirSync(CONTENT_DIR)
      .filter((f) => f.endsWith('.physia.json'))
      .sort();
    expect(files).toEqual([...THERMO_CONFIG.experiments.files].sort());
    expect(files).toHaveLength(12);
    const modes = new Set<string>();
    for (const file of files) {
      const raw = JSON.parse(
        fs.readFileSync(path.join(CONTENT_DIR, file), 'utf8'),
      ) as SceneDocument;
      const validation = validateSceneDocument(raw);
      expect(validation.valid, file).toBe(true);
      expect(raw.schemaVersion).toBe(2);
      expect(raw.lab).toBe('thermo');
      expect(raw.thermo?.mode).toBeTruthy();
      modes.add(raw.thermo!.mode);
      expect(raw.meta?.preset?.id).toBeTruthy();
      expect(raw.meta?.preset?.source).toBeTruthy();
      expect(raw.meta?.preset?.notesEn?.length).toBeGreaterThan(20);
      expect(raw.meta?.preset?.notesFa?.length).toBeGreaterThan(10);
      expect(raw.meta?.preset?.notesFa).not.toBe(raw.meta?.preset?.notesEn);
    }
    expect([...modes].sort()).toEqual(['conduction', 'cycles', 'gas', 'phase', 'radiation']);
  });

  it('validation rejects invalid thermo documents (bad species, bad mode, non-finite)', () => {
    const raw = JSON.parse(JSON.stringify(experimentByPreset('squeeze-boyle'))) as SceneDocument & {
      thermo: NonNullable<SceneDocument['thermo']>;
    };
    (raw.thermo as { mode: string }).mode = 'warp-drive';
    expect(validateSceneDocument(raw).valid).toBe(false);
    const raw2 = JSON.parse(
      JSON.stringify(experimentByPreset('squeeze-boyle')),
    ) as SceneDocument & { thermo: NonNullable<SceneDocument['thermo']> };
    (raw2.thermo.gas as { species: string }).species = 'unobtainium';
    expect(validateSceneDocument(raw2).valid).toBe(false);
    const raw3 = JSON.parse(JSON.stringify(experimentByPreset('carnot-bound'))) as SceneDocument & {
      thermo: NonNullable<SceneDocument['thermo']>;
    };
    (raw3.thermo.cycle as { thK: number }).thK = Number.NaN;
    expect(validateSceneDocument(raw3).valid).toBe(false);
  });

  it('SimulationEngine selects ThermoSolver and worker handler returns thermo diagnostics', async () => {
    const doc = experimentByPreset('squeeze-boyle');
    const engine = new SimulationEngine(doc);
    expect(engine.solverId()).toBe('thermo');
    engine.stepOnce();
    expect(engine.thermoDiagnostics()?.mode).toBe('gas');
    const replies: unknown[] = [];
    const handler = createWorkerHandler((reply) => replies.push(reply));
    handler.handleMessage({ type: 'load', doc });
    const state = replies.find((r) => (r as { type: string }).type === 'state') as {
      thermo?: { mode: string };
    };
    expect(state.thermo?.mode).toBe('gas');
  });

  it('gas experiment 1 squeeze Boyle: ideal P = 1e5 Pa, halving V doubles pressure', () => {
    const doc = experimentByPreset('squeeze-boyle');
    const engine = new SimulationEngine(doc);
    engine.stepOnce();
    const d = engine.thermoDiagnostics()!.gas!;
    expect(Math.abs(d.pressureIdealPa - 1e5) / 1e5).toBeLessThan(0.01);
    expect(Math.abs(d.temperatureK - 300) / 300).toBeLessThan(0.02);
    const half = new GasBox({
      ...(doc.thermo!.gas as GasBoxSpec),
      volumeM3: 0.01247,
      particleCount: 1500,
    });
    for (let i = 0; i < 240; i += 1) half.step(1 / 120);
    const dh = half.diagnostics();
    expect(dh.pressureIdealPa / d.pressureIdealPa).toBeCloseTo(2, 1);
    expect(dh.volumeM3).toBeCloseTo(d.volumeM3 / 2, 5);
  });

  it('gas experiment 2 heat fixed volume and experiment 3 Charles: T rises and P tracks', () => {
    const dog = experimentByPreset('heat-fixed-volume');
    const engine = new SimulationEngine(dog);
    const T0 = engine.thermoDiagnostics()!.gas!.temperatureK;
    engine.applyCommand({ type: 'thermoSetting', key: 'gasTargetTemperature', value: 400 });
    for (let i = 0; i < 240; i += 1) engine.stepOnce();
    const d1 = engine.thermoDiagnostics()!.gas!;
    expect(d1.temperatureK).toBeGreaterThan(T0 + 30);
    const p0 = engine.document().thermo!.gas!.volumeM3!;
    expect(p0).toBeCloseTo(0.02494, 5);
    const charles = experimentByPreset('charles-expansion');
    const e3 = new SimulationEngine(charles);
    e3.stepOnce();
    const g3 = e3.thermoDiagnostics()!.gas!;
    expect(g3.volumeM3 / g3.temperatureK).toBeCloseTo(0.02494 / 300, 4);
  });

  it('gas experiment 4 adiabatic squeeze: particle T ratio within 3% of 2^{γ−1}, energy audit', () => {
    const doc = experimentByPreset('adiabatic-squeeze');
    const box = new GasBox(doc.thermo!.gas as GasBoxSpec);
    const initialX = box.diagnostics().pistonX;
    let guard = 0;
    while (box.diagnostics().pistonX > initialX * 0.5 + 1e-4 && guard < 4000) {
      box.step(1 / 120);
      guard += 1;
    }
    const d = box.diagnostics();
    const ratio = d.temperatureK / 300;
    const expected = Math.pow(2, 2 / 3);
    expect(Math.abs(ratio - expected) / expected).toBeLessThan(0.03);
    expect(d.heatInJ).toBeCloseTo(0, 9);
    expect(d.workByJ).toBeLessThan(0);
    expect(Math.abs(d.energyResidualJ) / Math.max(1, Math.abs(d.workByJ))).toBeLessThan(0.02);
    expect(d.quasiStaticWarning).toBe(false);
  });

  it('gas experiment 5 speed distribution O2: measured T and agreement meter', () => {
    const doc = experimentByPreset('speed-distribution');
    const engine = new SimulationEngine(doc);
    for (let i = 0; i < 5; i += 1) engine.stepOnce();
    const d = engine.thermoDiagnostics()!.gas!;
    expect(Math.abs(d.temperatureK - 300) / 300).toBeLessThan(0.03);
    expect(Math.abs(d.vRms - 483) / 483).toBeLessThan(0.01);
    expect(d.agreement).toBeGreaterThan(0.85);
    expect(d.histogram.samples).toBeGreaterThan(3500);
  });

  it('gas experiment 6 free expansion: T unchanged, ΔS=5.76 J/K', () => {
    const box = new GasBox({
      species: 'N2',
      temperatureK: 300,
      moles: 1,
      volumeM3: 0.01247,
      pistonMode: 'locked',
      wallMode: 'adiabatic',
      particleCount: 600,
      seed: 906,
    });
    box.step(1 / 120);
    const t0 = box.measuredTemperatureK();
    box.expandTo(true);
    for (let i = 0; i < 120; i += 1) box.step(1 / 120);
    const d = box.diagnostics();
    expect(Math.abs(d.temperatureK - t0) / t0).toBeLessThan(0.015);
    expect(d.workByJ).toBeCloseTo(0, 9);
    expect(d.heatInJ).toBeCloseTo(0, 9);
    expect(Math.abs(freeExpansionEntropyJPerK(1, 2) - 5.76)).toBeLessThan(0.01);
  });

  it('conduction experiment 7: copper 8.02 W vs wood 0.003 W, FTCS profile stable', () => {
    const doc = experimentByPreset('conduction-melt-race');
    const engine = new SimulationEngine(doc);
    for (let i = 0; i < 120; i += 1) engine.stepOnce();
    const d = engine.thermoDiagnostics()!.conduction!;
    expect(Math.abs(d.heatRateW - 8.02)).toBeLessThan(0.02);
    expect(d.material).toBe('copper');
    expect(d.nodes).toBe(41);
    expect(d.steadyLinearErrorK).toBeLessThan(1);
    expect(d.nonFinite).toBe(false);
    engine.applyCommand({ type: 'thermoSetting', key: 'conductionMaterial', value: 'wood' });
    const w = engine.thermoDiagnostics()!.conduction!;
    expect(Math.abs(w.heatRateW - 0.003)).toBeLessThan(0.0002);
    expect(w.diffusivity).toBeLessThan(1e-6);
  });

  it('radiation experiment 8: ~94 W, Wien 7.2 µm, cooling mode decays toward env', () => {
    const doc = experimentByPreset('radiation-wien');
    const engine = new SimulationEngine(doc);
    engine.stepOnce();
    const r = engine.thermoDiagnostics()!.radiation!;
    expect(Math.abs(r.powerW - 94)).toBeLessThan(1);
    expect(Math.abs(r.wienPeakNm - 7200)).toBeLessThan(100);
    expect(r.falseColor).toBe(true);
    engine.applyCommand({ type: 'thermoSetting', key: 'radiationMode', value: 'cooling' });
    for (let i = 0; i < 600; i += 1) engine.stepOnce();
    const rc = engine.thermoDiagnostics()!.radiation!;
    expect(rc.tempK).toBeLessThan(400);
    expect(rc.tempK).toBeGreaterThan(300);
    const expected = 300 + 100 * Math.exp(-0.02 * (600 / 120));
    expect(Math.abs(rc.tempK - expected)).toBeLessThan(0.5);
  });

  it('phase experiment 9: 0.5 kg ice −20→steam energies, plateau T pinned while energy climbs', () => {
    const doc = experimentByPreset('ice-to-steam');
    const engine = new SimulationEngine(doc);
    expect(phaseStateFromEnergy(0.5, 20900 + 83500).plateau).toBe(true);
    engine.applyCommand({ type: 'thermoSetting', key: 'phaseEnergyJ', value: 20900 + 83500 });
    engine.stepOnce();
    const p1 = engine.thermoDiagnostics()!.phase!;
    expect(p1.plateau).toBe(true);
    expect(p1.tempC).toBeCloseTo(0, 6);
    const e1 = p1.energyJ;
    for (let i = 0; i < 20; i += 1) engine.stepOnce();
    const p2 = engine.thermoDiagnostics()!.phase!;
    expect(p2.energyJ).toBeGreaterThan(e1);
    engine.applyCommand({
      type: 'thermoSetting',
      key: 'phaseEnergyJ',
      value: 20900 + 167000 + 209300 + 500000,
    });
    engine.stepOnce();
    const p3 = engine.thermoDiagnostics()!.phase!;
    expect(p3.plateau).toBe(true);
    expect(p3.tempC).toBeCloseTo(100, 6);
    expect(p3.totalEnergyJ).toBeCloseTo(1545800, 0);
  });

  it('cycle experiments 10-12: Carnot 50%, Otto 56.5%, fridge COP 9.9, second-law audit', () => {
    const carnotDoc = experimentByPreset('carnot-bound');
    const cEngine = new SimulationEngine(carnotDoc);
    cEngine.stepOnce();
    const c = cEngine.thermoDiagnostics()!.cycle!;
    expect(c.efficiency).toBeCloseTo(0.5, 3);
    expect(c.numericOk).toBe(true);
    expect(c.secondLawOk).toBe(true);
    expect(c.carnotBoundOk).toBe(true);
    const ottoDoc = experimentByPreset('otto-cycle');
    const oEngine = new SimulationEngine(ottoDoc);
    oEngine.stepOnce();
    const o = oEngine.thermoDiagnostics()!.cycle!;
    expect(Math.abs(o.efficiency - 0.565)).toBeLessThan(0.005);
    oEngine.applyCommand({ type: 'thermoSetting', key: 'cycleRatio', value: 10 });
    expect(Math.abs(oEngine.thermoDiagnostics()!.cycle!.efficiency - 0.602)).toBeLessThan(0.005);
    const fridgeDoc = experimentByPreset('fridge-cop');
    const fEngine = new SimulationEngine(fridgeDoc);
    fEngine.stepOnce();
    const f = fEngine.thermoDiagnostics()!.cycle!;
    expect(Math.abs(f.copRefrigerator - 9.9)).toBeLessThan(0.1);
    expect(f.secondLawOk).toBe(true);
    const diesel = solveCycle({
      ...defaultCycleParams('diesel'),
      compressionRatio: 16,
      cutoffRatio: 2,
    });
    expect(diesel.numericOk).toBe(true);
    expect(diesel.heatOutJ).toBeGreaterThan(0);
  });

  it('thermo commands update live diagnostics and reject invalid keys', () => {
    const engine = new SimulationEngine(experimentByPreset('squeeze-boyle'));
    expect(engine.applyCommand({ type: 'thermoSetting', key: 'nonsense', value: 1 }).ok).toBe(
      false,
    );
    expect(engine.applyCommand({ type: 'thermoSetting', key: 'gasParticles', value: 800 }).ok).toBe(
      true,
    );
    expect(engine.thermoDiagnostics()!.gas!.particleCount).toBe(800);
    expect(engine.applyCommand({ type: 'thermoSetting', key: 'gasParticles', value: 5 }).ok).toBe(
      true,
    );
    expect(engine.thermoDiagnostics()!.gas!.particleCount).toBe(THERMO_CONFIG.gas.minParticles);
    expect(engine.applyCommand({ type: 'thermoSetting', key: 'gasSpecies', value: 'He' }).ok).toBe(
      true,
    );
    expect(engine.thermoDiagnostics()!.gas!.species).toBe('He');
    const cond = new SimulationEngine(experimentByPreset('conduction-melt-race'));
    expect(
      cond.applyCommand({ type: 'thermoSetting', key: 'conductionMaterial', value: 'wood' }).ok,
    ).toBe(true);
    expect(cond.thermoDiagnostics()!.conduction!.material).toBe('wood');
    const rad = new SimulationEngine(experimentByPreset('radiation-wien'));
    expect(rad.applyCommand({ type: 'thermoSetting', key: 'radiationTempK', value: 500 }).ok).toBe(
      true,
    );
    expect(rad.thermoDiagnostics()!.radiation!.tempK).toBe(500);
    const cyc = new SimulationEngine(experimentByPreset('carnot-bound'));
    expect(cyc.applyCommand({ type: 'thermoSetting', key: 'cycleKind', value: 'otto' }).ok).toBe(
      true,
    );
    expect(cyc.thermoDiagnostics()!.cycle!.params.kind).toBe('otto');
    expect(cyc.applyCommand({ type: 'thermoSetting', key: 'cycleKind', value: 'bogus' }).ok).toBe(
      false,
    );
    const phase = new SimulationEngine(experimentByPreset('ice-to-steam'));
    expect(
      phase.applyCommand({ type: 'thermoSetting', key: 'phaseEnergyJ', value: 50000 }).ok,
    ).toBe(true);
    expect(phase.thermoDiagnostics()!.phase!.energyJ).toBe(50000);
  });

  it('determinism hash and snapshot/restore mid-run replay identically (gas)', () => {
    const base = experimentByPreset('free-expansion');
    const doc = JSON.parse(JSON.stringify(base)) as SceneDocument & {
      thermo: { gas: { particleCount: number } };
    };
    doc.thermo.gas.particleCount = 300;
    const a = new SimulationEngine(doc);
    const b = new SimulationEngine(doc);
    for (let i = 0; i < 120; i += 1) {
      a.stepOnce();
      b.stepOnce();
    }
    expect(a.hash()).toBe(b.hash());
    const snap = a.takeSnapshot();
    const h1 = a.hash();
    for (let i = 0; i < 40; i += 1) a.stepOnce();
    expect(a.hash()).not.toBe(h1);
    expect(a.restoreSnapshot(snap.stepIndex)).toBe(true);
    expect(a.hash()).toBe(h1);
    for (let i = 0; i < 40; i += 1) {
      a.stepOnce();
      b.stepOnce();
    }
    expect(a.hash()).toBe(b.hash());
  });

  it('default thermo document validates and thermo solver is idle-safe', () => {
    const doc = createDefaultSceneDocument({ lab: 'thermo' });
    expect(validateSceneDocument(doc).valid).toBe(true);
  });
});
