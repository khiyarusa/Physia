import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { DATA_CONFIG } from '../../src/config/data';
import { exportCsv } from '../../src/data/analysis';
import { extractQuantity, type ProbeContext } from '../../src/data/quantities';
import { Recorder, type ProbeDef, type SeriesData } from '../../src/data/recorder';
import { SimulationEngine } from '../../src/sim/engine';
import {
  createDefaultSceneDocument,
  createProjectileEntity,
  type SceneDocument,
} from '../../src/sim/ir';

const REPORT_DIR = path.resolve('test-results/data-bench');

function benchDoc(probes: readonly ProbeDef[]): SceneDocument {
  const doc = createDefaultSceneDocument({
    name: 'bench-data-8series',
    seed: 42,
    lab: 'mechanics',
  });
  doc.environment.dtHz = DATA_CONFIG.benchmark.sampleHz;
  doc.environment.seed = 42;
  doc.entities = Array.from({ length: 8 }, (_, i) =>
    createProjectileEntity(`ball-${i}`, {
      name: `Ball ${i}`,
      position: [i * 0.5, 5 + i * 0.1, 0],
      velocity: [1 + i * 0.1, 0, 0],
      mass: 1,
    }),
  );
  doc.probes = [];
  void probes;
  return doc;
}

describe('stage 12 data benchmark (bench-data-8series)', () => {
  it('records 8 probes for 60 s at 240 Hz within recorder/probe and CSV budgets and writes a bench report', () => {
    const cfg = DATA_CONFIG.benchmark;
    const probes: ProbeDef[] = Array.from({ length: cfg.seriesCount }, (_, i) => ({
      id: `probe-${i}`,
      targetId: `ball-${i}`,
      quantity: i % 2 === 0 ? 'body.y' : 'body.speed',
      colorToken: DATA_CONFIG.graph.palette[i % DATA_CONFIG.graph.palette.length]!,
    }));
    const doc = benchDoc(probes);
    const recorder = new Recorder();
    recorder.configure(probes, { samplePeriodSec: 1 / cfg.sampleHz });
    recorder.start({ simTime: 0, dt: 1 / cfg.sampleHz, sceneHash: 'bench', seed: 42 });
    const engine = new SimulationEngine(doc);
    const totalSteps = cfg.durationSec * cfg.sampleHz;
    const perSample: number[] = [];
    let samples = 0;
    const sampleCtx = (): ProbeContext => {
      const buffers = engine.getStateBuffers();
      return {
        doc,
        time: buffers.simTime,
        dt: 1 / cfg.sampleHz,
        stepIndex: buffers.stepIndex,
        state: buffers.curr,
        prevState: buffers.prev,
        mechanics: null,
        gravity: null,
        fluid: null,
        wave: null,
        electricity: null,
        thermo: null,
        rq: null,
      };
    };
    // initial sample at t = 0 is included, mirroring the worker start behaviour
    {
      const ctx = sampleCtx();
      const t0 = performance.now();
      recorder.sample(ctx);
      perSample.push(performance.now() - t0);
      samples += 1;
    }
    for (let step = 0; step < totalSteps; step += 1) {
      engine.stepOnce();
      const buffers = engine.getStateBuffers();
      if (!recorder.wantsSample(buffers.simTime)) continue;
      const ctx: ProbeContext = {
        doc,
        time: buffers.simTime,
        dt: 1 / cfg.sampleHz,
        stepIndex: buffers.stepIndex,
        state: buffers.curr,
        prevState: buffers.prev,
        mechanics: null,
        gravity: null,
        fluid: null,
        wave: null,
        electricity: null,
        thermo: null,
        rq: null,
      };
      const t0 = performance.now();
      recorder.sample(ctx);
      perSample.push(performance.now() - t0);
      samples += 1;
    }
    perSample.sort((a, b) => a - b);
    const p50 = perSample[Math.floor(perSample.length * 0.5)] ?? 0;
    const p95 = perSample[Math.floor(perSample.length * 0.95)] ?? 0;
    const mean = perSample.reduce((a, b) => a + b, 0) / Math.max(1, perSample.length);
    const session = recorder.session();
    expect(samples).toBe(totalSteps + 1);
    expect(session.droppedSamples).toBe(0);
    expect(recorder.memoryBytes()).toBeLessThanOrEqual(DATA_CONFIG.tiers.medium.memoryBytes);
    expect(mean).toBeLessThanOrEqual(cfg.recorderBudgetMs);
    expect(session.effectivePeriod).toBeCloseTo(1 / cfg.sampleHz, 12);

    // CSV export benchmark (600k rows, two columns) against Medium budget 1.5 s.
    const rows = cfg.csvRows;
    const tArr = new Float64Array(rows);
    const vArr = new Float64Array(rows);
    for (let i = 0; i < rows; i += 1) {
      const x = (i / (rows - 1)) * 60;
      tArr[i] = x;
      vArr[i] = Math.sin(x) * 5;
    }
    const series: SeriesData[] = [
      {
        id: 'bench-1',
        probeId: 'bench-1',
        label: 'y',
        quantity: 'body.y',
        targetId: 'ball',
        unit: 'm',
        dimension: [1, 0, 0, 0, 0],
        t: tArr,
        v: vArr,
        uncertainty: null,
        gaps: [],
        samplePeriod: 1 / 240,
        effectivePeriod: 1 / 240,
        source: 'recorded',
        colorToken: DATA_CONFIG.graph.palette[0]!,
      },
    ];
    const csvStart = performance.now();
    const csv = exportCsv(series, session, {
      sceneName: 'bench-data-8series',
      sceneHash: 'bench',
      seed: 42,
      dt: 1 / 240,
      samplePeriodSec: 1 / 240,
      exportedIso: '2026-12-25T00:00:00.000Z',
      appVersion: '1.0.0',
    });
    const csvMs = performance.now() - csvStart;
    expect(csv.length).toBeGreaterThan(rows * 10);
    expect(csvMs).toBeLessThanOrEqual(cfg.csvBudgetMs);

    // Extra probe extractor consistency check (single source of truth).
    const ctx = sampleCtx();
    expect(extractQuantity(ctx, probes[0]!.quantity, probes[0]!.targetId)).not.toBeNull();

    fs.mkdirSync(REPORT_DIR, { recursive: true });
    const report = {
      scene: cfg.sceneId,
      series: cfg.seriesCount,
      durationSec: cfg.durationSec,
      sampleHz: cfg.sampleHz,
      samples,
      recorderMeanMs: Number(mean.toFixed(4)),
      recorderP50Ms: Number(p50.toFixed(4)),
      recorderP95Ms: Number(p95.toFixed(4)),
      recorderBudgetMs: cfg.recorderBudgetMs,
      memoryBytes: recorder.memoryBytes(),
      csvRows: rows,
      csvExportMs: Number(csvMs.toFixed(2)),
      csvBudgetMs: cfg.csvBudgetMs,
    };
    fs.writeFileSync(path.join(REPORT_DIR, 'recorder.json'), JSON.stringify(report, null, 2));
  });
});
