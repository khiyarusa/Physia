import { DATA_CONFIG } from '../config/data';
import { canonicalJson } from '../sim/canonical';
import { SimulationEngine } from '../sim/engine';
import { hashText } from '../sim/hash';
import { createDefaultSceneDocument, createProjectileEntity } from '../sim/ir';
import { extractQuantity, type ProbeContext } from './quantities';
import { Recorder, type ProbeDef, type RecorderChunk } from './recorder';
import type { WorkerDataPayload } from '../sim/protocol';

/**
 * Deterministic free-fall fixture built from the real analytic solver, real probe
 * registry, and real recorder — used by screenshot fixtures and E2E tests only.
 */
export function buildFreeFallFixture(): WorkerDataPayload {
  const seed = 42;
  const doc = createDefaultSceneDocument({ name: 'Free-fall demo', seed, lab: 'mechanics' });
  doc.environment.gravity = [0, -9.81, 0];
  doc.entities = [
    createProjectileEntity('ball', {
      name: 'Ball',
      position: [0, 5, 0],
      velocity: [0, 0, 0],
      mass: 1,
    }),
  ];
  const probes: ProbeDef[] = [
    {
      id: 'probe-fixture-body-y',
      targetId: 'ball',
      quantity: 'body.y',
      colorToken: DATA_CONFIG.graph.palette[0]!,
    },
    {
      id: 'probe-fixture-body-speed',
      targetId: 'ball',
      quantity: 'body.speed',
      colorToken: DATA_CONFIG.graph.palette[1]!,
    },
  ];
  const recorder = new Recorder();
  recorder.configure(probes, { samplePeriodSec: 1 / 60 });
  recorder.start({ simTime: 0, dt: 1 / 120, sceneHash: 'fixture', seed });
  const engine = new SimulationEngine(doc);
  let live: Record<string, number | null> = {
    'probe-fixture-body-y': 5,
    'probe-fixture-body-speed': 0,
  };
  const makeCtx = (): ProbeContext => {
    const buffers = engine.getStateBuffers();
    return {
      doc,
      time: buffers.simTime,
      dt: 1 / 120,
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
  const initialCtx = makeCtx();
  recorder.sample(initialCtx);
  for (let i = 0; i < 120; i += 1) {
    engine.stepOnce();
    const buffers = engine.getStateBuffers();
    if (recorder.wantsSample(buffers.simTime)) {
      const ctx = makeCtx();
      recorder.sample(ctx);
      if (i === 119) {
        live = {};
        for (const probe of probes) {
          live[probe.id] = extractQuantity(ctx, probe.quantity, probe.targetId);
        }
      }
    }
  }
  recorder.stop(1, 'fixture');
  const chunks: RecorderChunk[] = [];
  for (;;) {
    const chunk = recorder.drainChunk(DATA_CONFIG.sampling.chunkMaxSamples);
    if (!chunk) break;
    chunks.push(chunk);
  }
  const session = recorder.session();
  const hash = hashText(canonicalJson(doc, { compact: true })).slice(0, 16);
  return {
    scene: {
      name: doc.name,
      lab: doc.lab,
      hash,
      seed,
      dt: 1 / 120,
      dtHz: 120,
    },
    targets: [{ id: 'ball', label: 'Ball', kind: 'body' }],
    live,
    session: {
      ...session,
      markers: session.markers.map((marker) => ({ ...marker })),
    },
    probes: probes.map((probe) => ({ ...probe })),
    options: {
      samplePeriodSec: 1 / 60,
      capSamples: DATA_CONFIG.sampling.maxSamplePeriods,
      ringOverwrite: false,
      thresholds: {},
    },
    chunks: chunks.map((chunk) => ({
      series: chunk.series.map((row) => ({
        probeId: row.probeId,
        t: row.t,
        v: row.v,
        u: row.u,
      })),
      markers: chunk.markers.map((marker) => ({ ...marker })),
      sampleCount: chunk.sampleCount,
      shippedTotal: chunk.shippedTotal,
    })),
    reset: true,
    simTime: 1,
    instrument: {},
  };
}
