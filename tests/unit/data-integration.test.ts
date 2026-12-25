import { describe, expect, it } from 'vitest';
import { DATA_CONFIG } from '../../src/config/data';
import {
  buildImportedSeries,
  exportCsv,
  fitExponential,
  fitSeries,
  fitSine,
  parseCsv,
} from '../../src/data/analysis';
import { buildFreeFallFixture } from '../../src/data/demo';
import { getQuantity } from '../../src/data/quantities';
import { hashState } from '../../src/sim/hash';
import {
  createDefaultSceneDocument,
  createProjectileEntity,
  type SceneDocument,
} from '../../src/sim/ir';
import { createWorkerHandler } from '../../src/sim/worker-handler';
import { useDataStore } from '../../src/state/data';
import type { SeriesData } from '../../src/data/recorder';
import type {
  DataProbePayload,
  WorkerDataPayload,
  WorkerReply,
  WorkerRequest,
} from '../../src/sim/protocol';

function freeFallDoc(): SceneDocument {
  const doc = createDefaultSceneDocument({ name: 'Free fall', seed: 42, lab: 'mechanics' });
  doc.environment.gravity = [0, -9.81, 0];
  doc.entities = [
    createProjectileEntity('ball', {
      name: 'Ball',
      position: [0, 5, 0],
      velocity: [0, 0, 0],
      mass: 1,
    }),
  ];
  return doc;
}

const PROBES: readonly DataProbePayload[] = [
  {
    id: 'p-y',
    targetId: 'ball',
    quantity: 'body.y',
    colorToken: DATA_CONFIG.graph.palette[0]!,
  },
  {
    id: 'p-speed',
    targetId: 'ball',
    quantity: 'body.speed',
    colorToken: DATA_CONFIG.graph.palette[1]!,
  },
];

class Harness {
  private readonly handler: ReturnType<typeof createWorkerHandler>;
  readonly chunks: {
    probeId: string;
    t: number[];
    v: number[];
  }[] = [];
  lastData: WorkerDataPayload | null = null;
  lastStateSimTime = 0;
  lastError: string | null = null;

  constructor() {
    const buffers = new Map<string, { probeId: string; t: number[]; v: number[] }>();
    const handlePayload = (payload: WorkerDataPayload) => {
      this.lastData = payload;
      if (payload.reset) {
        buffers.clear();
        this.chunks.length = 0;
      }
      for (const chunk of payload.chunks) {
        for (const row of chunk.series) {
          let buf = buffers.get(row.probeId);
          if (!buf) {
            buf = { probeId: row.probeId, t: [], v: [] };
            buffers.set(row.probeId, buf);
            this.chunks.push(buf);
          }
          for (let i = 0; i < row.t.length; i += 1) {
            buf.t.push(row.t[i]!);
            buf.v.push(row.v[i]!);
          }
        }
      }
    };
    this.handler = createWorkerHandler((reply: WorkerReply) => {
      if (reply.type === 'state') {
        this.lastStateSimTime = reply.simTime;
        if (reply.data) handlePayload(reply.data);
      } else if (reply.type === 'data') {
        handlePayload(reply.payload);
      } else if (reply.type === 'error') {
        this.lastError = reply.code;
      }
    });
  }

  send(request: WorkerRequest): void {
    this.handler.handleMessage(request);
  }

  series(probeId: string): { t: number[]; v: number[] } {
    return this.chunks.find((c) => c.probeId === probeId) ?? { t: [], v: [] };
  }
}

function recordFreeFall(options: {
  readonly speed?: number;
  readonly frames?: number;
  readonly samplePeriodSec?: number;
  readonly removeAtFrame?: number;
}): {
  harness: Harness;
  seriesList: SeriesData[];
  session: NonNullable<Harness['lastData']>['session'];
} {
  const harness = new Harness();
  const speed = options.speed ?? 1;
  const frames = options.frames ?? 60;
  harness.send({ type: 'load', doc: freeFallDoc() });
  harness.send({
    type: 'dataConfigure',
    probes: PROBES,
    samplePeriodSec: options.samplePeriodSec ?? 1 / 60,
  });
  harness.send({ type: 'dataStart' });
  const frameMs = 1000 / 60;
  for (let i = 0; i < frames; i += 1) {
    if (options.removeAtFrame !== undefined && i === options.removeAtFrame) {
      harness.send({ type: 'command', command: { type: 'removeEntity', id: 'ball' } });
    }
    harness.send({ type: 'advance', realDtMs: frameMs, timeScale: speed });
  }
  harness.send({ type: 'dataStop', reason: 'test' });
  const data = harness.lastData!;
  const seriesList: SeriesData[] = PROBES.map((probe) => {
    const def = getQuantity(probe.quantity)!;
    const dataForProbe = harness.series(probe.id);
    return {
      id: probe.id,
      probeId: probe.id,
      label: def.labelKey,
      quantity: probe.quantity,
      targetId: probe.targetId,
      unit: def.unit,
      dimension: def.dimension,
      t: Float64Array.from(dataForProbe.t),
      v: Float64Array.from(dataForProbe.v),
      uncertainty: null,
      gaps: [],
      samplePeriod: data.options.samplePeriodSec,
      effectivePeriod: data.session.effectivePeriod,
      source: 'recorded',
      colorToken: probe.colorToken,
    };
  });
  return { harness, seriesList, session: data.session };
}

function seriesHash(series: SeriesData): string {
  const vals: number[] = [series.t.length];
  for (let i = 0; i < series.t.length; i += 1) {
    vals.push(series.t[i]!, Number.isNaN(series.v[i]!) ? -999 : series.v[i]!);
  }
  return hashState(vals, 0);
}

describe('stage 12 data integration', () => {
  it('records free fall deterministically twice and at 1× vs 4× speed with identical series', () => {
    const a = recordFreeFall({});
    const b = recordFreeFall({});
    const speed4 = recordFreeFall({ speed: 4, frames: 15 });
    expect(a.harness.lastError).toBeNull();
    expect(a.seriesList[0]!.t.length).toBe(61);
    expect(a.seriesList[0]!.t[0]).toBeCloseTo(0, 12);
    expect(a.seriesList[0]!.t[a.seriesList[0]!.t.length - 1]).toBeCloseTo(1, 9);
    expect(seriesHash(a.seriesList[0]!)).toBe(seriesHash(b.seriesList[0]!));
    expect(Array.from(a.seriesList[0]!.t)).toEqual(Array.from(speed4.seriesList[0]!.t));
    expect(Array.from(a.seriesList[0]!.v)).toEqual(Array.from(speed4.seriesList[0]!.v));
    expect(Array.from(a.seriesList[1]!.v)).toEqual(Array.from(speed4.seriesList[1]!.v));
    expect(a.session.status).toBe('stopped');
    expect(a.session.droppedSamples).toBe(0);
    expect(a.session.effectivePeriod).toBeCloseTo(1 / 60, 12);
  });

  it('clamps sub-step sampling to solver dt and reports the effective rate honestly', () => {
    const run = recordFreeFall({ samplePeriodSec: 1 / 240, frames: 30 });
    expect(run.session.samplePeriod).toBeCloseTo(1 / 240, 12);
    expect(run.session.effectivePeriod).toBeCloseTo(1 / 120, 12);
    expect(run.session.effectivePeriod).toBeGreaterThan(run.session.samplePeriod);
    expect(run.seriesList[0]!.t.length).toBe(61);
  });

  it('records gaps + marker when a body is deleted mid-recording and still exports valid CSV', () => {
    const run = recordFreeFall({ removeAtFrame: 20, frames: 30 });
    const y = run.seriesList[0]!;
    const gaps = y.v.filter((v) => Number.isNaN(v)).length;
    expect(gaps).toBeGreaterThan(2);
    expect(run.session.markers.some((m) => m.kind === 'target-gone')).toBe(true);
    const csv = exportCsv([y], run.session, {
      sceneName: 'Free fall',
      sceneHash: 'abcdef0123456789',
      seed: 42,
      dt: 1 / 120,
      samplePeriodSec: 1 / 60,
      exportedIso: '2026-12-25T00:00:00.000Z',
      appVersion: '0.1.0',
    });
    const parsed = parseCsv(csv);
    expect(parsed.ok).toBe(true);
    const rows = csv.trim().split('\n');
    const emptyRows = rows.filter((line) => line.startsWith('0.') && line.endsWith(','));
    expect(emptyRows.length).toBeGreaterThan(1);
  });

  it('fits free-fall height, recovers g within 0.5%, and CSV export → re-import preserves values', () => {
    const run = recordFreeFall({});
    const height = run.seriesList[0]!;
    const fit = fitSeries('quadratic', height);
    expect(fit.ok).toBe(true);
    expect(fit.r2).toBeGreaterThan(0.9999);
    const g = -2 * fit.params[2]!;
    expect(Math.abs(g - 9.81) / 9.81).toBeLessThan(0.005);
    const csv = exportCsv(run.seriesList, run.session, {
      sceneName: 'Free fall',
      sceneHash: 'abcdef0123456789',
      seed: 42,
      dt: 1 / 120,
      samplePeriodSec: 1 / 60,
      exportedIso: '2026-12-25T00:00:00.000Z',
      appVersion: '0.1.0',
      partial: false,
    });
    expect(csv).toContain('# Physia export v1');
    expect(csv).toContain('# scene: Free fall  hash: abcdef0123456789  seed: 42');
    expect(csv).toContain('# columns: t_s, ball_body_y_m, ball_body_speed_m_per_s');
    const parsed = parseCsv(csv);
    expect(parsed.ok).toBe(true);
    const imported = buildImportedSeries(parsed, [
      { columnIndex: 1, quantityId: 'body.y', unit: 'm', label: 'imported height' },
      { columnIndex: 2, quantityId: 'body.speed', unit: 'm/s' },
    ]);
    expect(imported.errors).toEqual([]);
    expect(imported.series).toHaveLength(2);
    for (let i = 0; i < height.t.length; i += 1) {
      expect(imported.series[0]!.t[i]).toBeCloseTo(height.t[i]!, 7);
      expect(imported.series[0]!.v[i]).toBeCloseTo(height.v[i]!, 6);
      expect(imported.series[1]!.v[i]).toBeCloseTo(run.seriesList[1]!.v[i]!, 6);
    }
    const refit = fitSeries('quadratic', imported.series[0]!);
    expect(-2 * refit.params[2]!).toBeCloseTo(g, 3);
  });

  it('recovers exponential decay and sine frequency from analytic series', () => {
    const t = Array.from({ length: 200 }, (_, i) => i / 100);
    const rc = fitExponential(
      t,
      t.map((x) => 5 * Math.exp(-x / 0.4)),
    );
    expect(rc.ok).toBe(true);
    expect(rc.params[1]!).toBeCloseTo(-2.5, 4);
    const sine = fitSine(
      t,
      t.map((x) => 1.2 + 2 * Math.sin(2 * Math.PI * 0.8 * x + 0.3)),
    );
    expect(sine.ok).toBe(true);
    expect(Math.abs(sine.params[1]!)).toBeCloseTo(2, 2);
    expect(sine.params[2]! / (2 * Math.PI)).toBeCloseTo(0.8, 2);
  });

  it('demo fixture uses the real engine/registry and drives the store through payloads, probes, fits, clear', () => {
    const store = useDataStore.getState();
    store.resetAll();
    const payload = buildFreeFallFixture();
    store.applyPayload(payload);
    const after = useDataStore.getState();
    expect(after.probes).toHaveLength(2);
    expect(after.series).toHaveLength(2);
    expect(after.series[0]!.t.length).toBe(61);
    expect(after.scene?.name).toBe('Free-fall demo');
    after.setFit('probe-fixture-body-y', 'quadratic');
    expect(useDataStore.getState().fits['probe-fixture-body-y']?.ok).toBe(true);
    useDataStore.getState().clearRecorded();
    expect(useDataStore.getState().series[0]!.v.length).toBe(0);
  });
});
