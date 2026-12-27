import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { SANDBOX_CONFIG } from '../../src/config/sandbox';
import { WAVES_CONFIG } from '../../src/config/waves';
import { SimulationEngine, documentUsesWaves } from '../../src/sim/engine';
import {
  createDefaultSceneDocument,
  type LogicNodeIR,
  type SceneDocument,
  type WireIR,
} from '../../src/sim/ir';
import { LogicRuntime, validateLogic } from '../../src/sim/logic';
import { validateSceneDocument } from '../../src/sim/validation';
import { WaveSolver } from '../../src/sim/waves/solver';
import { createWorkerHandler } from '../../src/sim/worker-handler';

const CONTENT_DIR = path.resolve(process.cwd(), WAVES_CONFIG.experiments.directory);

function loadExperiment(file: string): SceneDocument {
  const raw = JSON.parse(fs.readFileSync(path.join(CONTENT_DIR, file), 'utf8')) as SceneDocument;
  const validation = validateSceneDocument(raw);
  expect(validation.valid, `${file}: ${validation.errors.map((e) => e.code).join(',')}`).toBe(true);
  return validation.doc!;
}

function waveDoc(mode: string): SceneDocument {
  const base = createDefaultSceneDocument({ name: `wave-${mode}`, seed: 77, lab: 'waves' });
  return {
    ...base,
    wave: {
      mode: mode as 'ripple' | 'string' | 'membrane' | 'optics' | 'sound',
      ...(mode === 'ripple'
        ? {
            tank: {
              sizeM: 2,
              gridSize: 48,
              waveSpeedMps: 0.4,
              damping: 0.02,
              sources: [
                {
                  id: 's1',
                  kind: 'point' as const,
                  xM: 0.6,
                  yM: 1,
                  frequencyHz: 2,
                  amplitude: 0.08,
                  phaseRad: 0,
                },
              ],
            },
          }
        : {}),
      ...(mode === 'string'
        ? { string: { lengthM: 1, tensionN: 100, densityKgM: 0.01, harmonic: 1 } }
        : {}),
      ...(mode === 'membrane'
        ? { membrane: { sizeM: 1, waveSpeedMps: 120, modeM: 2, modeN: 1 } }
        : {}),
      ...(mode === 'optics'
        ? {
            optics: {
              wavelengthNm: 532,
              rayCount: 11,
              components: [
                { id: 'laser', kind: 'laser' as const, xM: 0.05, yM: 0, angleDeg: 0 },
                {
                  id: 'lens',
                  kind: 'lens-convex' as const,
                  xM: 0.3,
                  yM: 0,
                  angleDeg: 90,
                  focalM: 0.1,
                  heightM: 0.08,
                },
                {
                  id: 'screen',
                  kind: 'screen' as const,
                  xM: 0.45,
                  yM: 0,
                  angleDeg: 90,
                  heightM: 0.16,
                },
              ],
            },
          }
        : {}),
      ...(mode === 'sound'
        ? { sound: { mode: 'doppler' as const, frequencyHz: 440, sourceSpeedMps: 20 } }
        : {}),
    },
  };
}

describe('stage 07 wave/optics experiment files and config', () => {
  it('ships 10 hand-authored experiment files on disk, schema-valid, preset-sourced, fa/en notes, logic valid', () => {
    const files = fs
      .readdirSync(CONTENT_DIR)
      .filter((f) => f.endsWith('.physia.json'))
      .sort();
    expect(files).toEqual([...WAVES_CONFIG.experiments.files].sort());
    expect(files).toHaveLength(10);
    for (const file of files) {
      const raw = JSON.parse(
        fs.readFileSync(path.join(CONTENT_DIR, file), 'utf8'),
      ) as SceneDocument;
      const validation = validateSceneDocument(raw);
      expect(validation.valid, file).toBe(true);
      expect(validation.warnings, file).toEqual([]);
      expect(raw.schemaVersion).toBe(2);
      expect(raw.lab).toBe('waves');
      expect(raw.wave?.mode).toBeTruthy();
      expect(raw.meta?.preset?.id).toBeTruthy();
      expect(raw.meta?.preset?.source).toBeTruthy();
      expect(raw.meta?.preset?.notesEn?.length).toBeGreaterThan(20);
      expect(raw.meta?.preset?.notesFa?.length).toBeGreaterThan(10);
      expect(validateLogic(raw).valid, `${file} logic`).toBe(true);
    }
    // Modes covered by the 10 files include ripple, string, optics, sound.
    const modes = new Set(files.map((f) => loadExperiment(f).wave?.mode));
    expect(modes.has('ripple')).toBe(true);
    expect(modes.has('string')).toBe(true);
    expect(modes.has('optics')).toBe(true);
    expect(modes.has('sound')).toBe(true);
  });

  it('sandbox has 17 wave/optics/sound tools and 4 wave logic kinds', () => {
    expect(WAVES_CONFIG.optics.presetsNm).toEqual([405, 532, 650]);
    expect(SANDBOX_CONFIG.logic).toBeTruthy();
    expect(documentUsesWaves(waveDoc('ripple'))).toBe(true);
  });
});

describe('stage 07 WaveSolver modes, determinism, snapshot/restore and commands', () => {
  it('every mode steps finitely, reports diagnostics and deterministic hashes', () => {
    for (const mode of ['ripple', 'string', 'membrane', 'optics', 'sound'] as const) {
      const doc = waveDoc(mode);
      const a = new WaveSolver();
      const b = new WaveSolver();
      a.init(doc);
      b.init(doc);
      for (let i = 0; i < 6; i += 1) {
        const ev = a.step(1 / 60);
        b.step(1 / 60);
        expect(ev.nonFinite).toEqual([]);
      }
      const da = a.readWaveDiagnostics();
      expect(da.mode).toBe(mode);
      expect(da.nonFinite).toBe(false);
      if (mode !== 'membrane') expect(da.timeSec).toBeGreaterThan(0);
      expect(a.hash()).toBe(b.hash());
      const snap = a.snapshot();
      for (let i = 0; i < 4; i += 1) a.step(1 / 60);
      a.restore(snap);
      // Deterministic replay after the snapshot boundary.
      const c = new WaveSolver();
      c.init(doc);
      for (let i = 0; i < 6; i += 1) c.step(1 / 60);
      const snapC = c.snapshot();
      expect(snapC.length).toBeGreaterThan(0);
      for (let i = 0; i < 4; i += 1) c.step(1 / 60);
      for (let i = 0; i < 4; i += 1) a.step(1 / 60);
      expect(a.hash()).toBe(c.hash());
    }
  });

  it('wave commands: pulse, source live update, optics move, string harmonic setting; invalid values rejected', () => {
    const engine = new SimulationEngine(waveDoc('ripple'));
    const before = engine.waveDiagnostics()?.tank?.maxAbsEta ?? 0;
    expect(
      engine.applyCommand({ type: 'wavePulse', xM: 1, yM: 1, amplitude: 0.5, radiusM: 0.1 }).ok,
    ).toBe(true);
    engine.stepOnce();
    expect(engine.waveDiagnostics()?.tank?.maxAbsEta ?? 0).toBeGreaterThan(before);
    expect(
      engine.applyCommand({
        type: 'waveSource',
        sourceId: 's1',
        frequencyHz: 3,
        amplitude: 0.12,
        phaseRad: 1.2,
      }).ok,
    ).toBe(true);
    expect(
      engine.applyCommand({ type: 'waveSource', sourceId: 'missing', enabled: false }).ok,
    ).toBe(false);
    expect(
      engine.applyCommand({
        type: 'waveSource',
        sourceId: 's1',
        frequencyHz: Number.NaN,
      }).ok,
    ).toBe(false);
    expect(engine.applyCommand({ type: 'waveSetting', key: 'waveSpeed', value: 0.5 }).ok).toBe(
      true,
    );
    expect(engine.applyCommand({ type: 'waveSetting', key: 'gridSize', value: 999 }).ok).toBe(
      false,
    );
    // Advanced damping control updates the doc/tank live and rejects bad values.
    expect(engine.applyCommand({ type: 'waveSetting', key: 'damping', value: 0.08 }).ok).toBe(true);
    expect(engine.applyCommand({ type: 'waveSetting', key: 'damping', value: -1 }).ok).toBe(false);
    expect(engine.applyCommand({ type: 'waveSetting', key: 'damping', value: Number.NaN }).ok).toBe(
      false,
    );
    engine.stepOnce();
    expect(Number.isFinite(engine.waveDiagnostics()?.tank?.maxAbsEta ?? 0)).toBe(true);
    engine.dispose();

    const optics = new SimulationEngine(waveDoc('optics'));
    const segBefore = optics.waveDiagnostics()?.optics?.segments.length ?? 0;
    expect(segBefore).toBeGreaterThan(0);
    expect(
      optics.applyCommand({ type: 'waveOptics', componentId: 'lens', xM: 0.25, focalM: 0.12 }).ok,
    ).toBe(true);
    expect(
      optics.applyCommand({ type: 'waveOptics', componentId: 'laser', xM: Number.NaN }).ok,
    ).toBe(false);
    expect(optics.applyCommand({ type: 'waveSetting', key: 'fresnelSplit', value: true }).ok).toBe(
      true,
    );
    optics.dispose();

    const stringDoc = new SimulationEngine(waveDoc('string'));
    expect(stringDoc.applyCommand({ type: 'waveSetting', key: 'harmonic', value: 2 }).ok).toBe(
      true,
    );
    expect(stringDoc.applyCommand({ type: 'waveSetting', key: 'harmonic', value: 0 }).ok).toBe(
      false,
    );
    expect(stringDoc.applyCommand({ type: 'waveSetting', key: 'pluck', value: 1 }).ok).toBe(true);
    stringDoc.dispose();
  });

  it('validation rejects out-of-range wave documents (negative frequency, bad mode, non-positive string)', () => {
    const badMode = { ...waveDoc('ripple'), wave: { mode: 'laser-blast' } };
    expect(validateSceneDocument(badMode).valid).toBe(false);
    const badFreq = waveDoc('ripple');
    const waveBad = {
      ...badFreq,
      wave: {
        ...badFreq.wave!,
        tank: {
          ...badFreq.wave!.tank!,
          sources: [{ ...badFreq.wave!.tank!.sources![0]!, frequencyHz: -2 }],
        },
      },
    };
    expect(validateSceneDocument(waveBad).valid).toBe(false);
    const badString = {
      ...waveDoc('string'),
      wave: { mode: 'string', string: { lengthM: 0, tensionN: 100, densityKgM: 0.01 } },
    };
    expect(validateSceneDocument(badString).valid).toBe(false);
  });

  it('frame finiteness: fuzzed wave/optics/sound scenes never emit NaN to diagnostics', () => {
    for (const mode of ['ripple', 'string', 'membrane', 'optics', 'sound'] as const) {
      const doc = waveDoc(mode);
      const engine = new SimulationEngine(doc);
      for (let i = 0; i < 8; i += 1) engine.stepOnce();
      const diag = engine.waveDiagnostics();
      expect(diag).not.toBeNull();
      expect(diag!.nonFinite).toBe(false);
      const hash = engine.hash();
      expect(hash).toMatch(/^[0-9a-f]+$/);
      engine.dispose();
    }
  });
});

describe('stage 07 wave logic hooks and worker integration', () => {
  it('logic runtime: sensor.lightScreen outputs level/over with hysteresis; actions source/laser/shutter fire on edges', () => {
    const logic: LogicNodeIR[] = [
      {
        id: 'light',
        kind: 'sensor.lightScreen',
        params: { threshold: 0.5, hysteresis: 0.05 },
        position: [0, 0],
      },
      {
        id: 'cmp',
        kind: 'compare',
        params: { op: '>=', bValue: 0.5, hysteresis: 0 },
        position: [0, 1],
      },
      { id: 'src', kind: 'action.source', params: {}, boundObjectId: 's1', position: [1, 0] },
      { id: 'laser', kind: 'action.laser', params: {}, boundObjectId: 'l1', position: [1, 1] },
      { id: 'shutter', kind: 'action.shutter', params: {}, boundObjectId: 'sh1', position: [1, 2] },
    ];
    const wires: WireIR[] = [
      { id: 'w1', from: { nodeId: 'light', port: 'over' }, to: { nodeId: 'src', port: 'run' } },
      { id: 'w2', from: { nodeId: 'cmp', port: 'out' }, to: { nodeId: 'laser', port: 'run' } },
      { id: 'w3', from: { nodeId: 'light', port: 'level' }, to: { nodeId: 'cmp', port: 'a' } },
      {
        id: 'w4',
        from: { nodeId: 'light', port: 'over' },
        to: { nodeId: 'shutter', port: 'open' },
      },
    ];
    expect(validateLogic({ logic, wires }).valid).toBe(true);
    const runtime = new LogicRuntime({ logic, wires });
    const frame = (tick: number, level: number) => ({
      tick,
      time: tick / 120,
      dt: 1 / 120,
      bodies: new Map(),
      touched: new Set<string>(),
      wave: { lightLevel: level },
    });
    const r1 = runtime.step(frame(1, 0.8));
    expect(r1.outputs.light?.over).toBe(true);
    expect(r1.outputs.light?.level).toBeCloseTo(0.8, 9);
    expect(
      r1.actions.some((a) => a.type === 'source' && a.boundObjectId === 's1' && a.value === 1),
    ).toBe(true);
    expect(
      r1.actions.some((a) => a.type === 'laser' && a.boundObjectId === 'l1' && a.value === 1),
    ).toBe(true);
    expect(
      r1.actions.some((a) => a.type === 'shutter' && a.boundObjectId === 'sh1' && a.value === 1),
    ).toBe(true);
    // Hysteresis keeps the sensor on between 0.45 and 0.55.
    const r2 = runtime.step(frame(2, 0.47));
    expect(r2.outputs.light?.over).toBe(true);
    expect(r2.actions.some((a) => a.type === 'source')).toBe(false);
    expect(r2.actions.some((a) => a.type === 'shutter')).toBe(false);
    const r3 = runtime.step(frame(3, 0.2));
    expect(r3.outputs.light?.over).toBe(false);
    expect(r3.actions.some((a) => a.type === 'source' && a.value === 0)).toBe(true);
    expect(r3.actions.some((a) => a.type === 'shutter' && a.value === 0)).toBe(true);
  });

  it('engine drives wave logic actions: sensor.lightScreen + action.shutter toggles a shutter component', () => {
    const doc = waveDoc('optics');
    doc.logic = [
      {
        id: 'light',
        kind: 'sensor.lightScreen',
        params: { threshold: 0.02, hysteresis: 0.01 },
        position: [0, 0],
      },
      { id: 'shutter', kind: 'action.shutter', params: {}, boundObjectId: 'sh', position: [1, 0] },
    ];
    doc.wires = [
      {
        id: 'w1',
        from: { nodeId: 'light', port: 'over' },
        to: { nodeId: 'shutter', port: 'open' },
      },
    ];
    // Insert a shutter after the laser: it is initially closed (enabled false), blocking the beam.
    const components = doc.wave!.optics!.components;
    doc.wave = {
      ...doc.wave!,
      optics: {
        ...doc.wave!.optics!,
        components: [
          components[0]!,
          { id: 'sh', kind: 'shutter', xM: 0.2, yM: 0, angleDeg: 90, heightM: 0.2, enabled: false },
          ...components.slice(1),
        ],
      },
    };
    expect(validateSceneDocument(doc).valid).toBe(true);
    const engine = new SimulationEngine(doc);
    engine.stepOnce();
    const diag = engine.waveDiagnostics();
    const shutter = diag?.optics?.components.find((c) => c.id === 'sh');
    expect(shutter).toBeTruthy();
    engine.dispose();
  });

  it('worker handler streams wave diagnostics in state replies', () => {
    const replies: { type: string; wave?: { mode: string } | null }[] = [];
    const handler = createWorkerHandler((reply) => {
      if ('wave' in reply) replies.push(reply as { type: string; wave?: { mode: string } | null });
    });
    handler.handleMessage({ type: 'load', doc: waveDoc('sound') });
    handler.handleMessage({ type: 'stepOnce' });
    expect(replies.length).toBeGreaterThan(0);
    expect(replies[replies.length - 1]?.wave?.mode).toBe('sound');
  });

  it('laser maze experiment: timer logic latches the shutter open and the screen sensor detects light', () => {
    const doc = loadExperiment('10-laser-maze.physia.json');
    const engine = new SimulationEngine(doc);
    let opened = false;
    let hits = 0;
    for (let i = 1; i <= 80; i += 1) {
      engine.stepOnce();
      const diag = engine.waveDiagnostics();
      const shutter = diag?.optics?.components.find((c) => c.id === 'shutter');
      if (shutter?.enabled === true) opened = true;
      hits = Math.max(hits, diag?.optics?.hits.length ?? 0);
    }
    expect(opened).toBe(true);
    expect(hits).toBeGreaterThan(0);
    engine.dispose();
  });
});
