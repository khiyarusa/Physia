import { DATA_CONFIG } from '../config/data';
import { extractQuantity, listSceneTargets, type ProbeContext } from '../data/quantities';
import { Recorder, type ProbeDef, type RecorderOptions } from '../data/recorder';
import { canonicalJson } from './canonical';
import {
  SimulationEngine,
  documentUsesAnalytic,
  documentUsesFluids,
  documentUsesGravity,
  documentUsesRapier,
  documentUsesWaves,
} from './engine';
import { hashText } from './hash';
import { createDefaultSceneDocument } from './ir';
import { ensureRapier } from './solvers/rapier/init';
import { loadPhysiaCore } from './wasm/loader';
import type {
  DataChunkPayload,
  DataProbePayload,
  WorkerDataPayload,
  WorkerDataReply,
  WorkerReply,
  WorkerRequest,
  WorkerStateReply,
} from './protocol';
import type { PhysiaCore } from './wasm/core';

export type WorkerReplySink = (reply: WorkerReply, transfer?: Transferable[]) => void;

function emptyEvents(): WorkerStateReply['events'] {
  return {
    contacts: [],
    jointBreaks: [],
    sleeps: [],
    wakes: [],
    missionSignals: {},
    nonFinite: [],
  };
}

function sceneDt(engine: SimulationEngine): number {
  const doc = engine.document();
  if (doc.gravity && doc.gravity.dtSeconds > 0) return doc.gravity.dtSeconds;
  return 1 / doc.environment.dtHz;
}

function sceneFingerprint(engine: SimulationEngine): string {
  return hashText(canonicalJson(engine.document(), { compact: true })).slice(0, 16);
}

function buildProbeContext(
  engine: SimulationEngine,
  prev: Float64Array,
  curr: Float64Array,
  simTime: number,
  stepIndex: number,
  dt: number,
): ProbeContext {
  return {
    doc: engine.document(),
    time: simTime,
    dt,
    stepIndex,
    state: curr,
    prevState: prev,
    mechanics: engine.mechanicsDiagnostics(),
    gravity: engine.gravityDiagnostics(),
    fluid: engine.fluidDiagnostics(),
    wave: engine.waveDiagnostics(),
    electricity: engine.electricityDiagnostics(),
    thermo: engine.thermoDiagnostics(),
    rq: engine.rqDiagnostics(),
  };
}

function uniqueBuffers(chunks: WorkerDataPayload['chunks']): Transferable[] {
  const seen = new Set<ArrayBuffer>();
  const out: Transferable[] = [];
  for (const chunk of chunks) {
    for (const s of chunk.series) {
      const arrays = [s.t, s.v, ...(s.u ? [s.u] : [])];
      for (const arr of arrays) {
        if (arr.byteLength === 0) continue;
        if (seen.has(arr.buffer)) continue;
        seen.add(arr.buffer);
        out.push(arr.buffer);
      }
    }
  }
  return out;
}

/**
 * Worker protocol handler shared by the real Web Worker and the main-thread
 * fallback so both paths execute the exact same simulation code.
 */
export interface WorkerHandlerOptions {
  /** Await the lazy Rust/WASM core for analytic scenes (real Web Worker path). */
  readonly awaitWasm?: boolean;
}

export function createWorkerHandler(reply: WorkerReplySink, options?: WorkerHandlerOptions) {
  let engine = new SimulationEngine(createDefaultSceneDocument());
  let pendingWasmCore: PhysiaCore | null = null;
  let queued: Promise<void> | null = null;
  let lastEntityCount = -1;
  let targetsDirty = true;
  let targetsCache: WorkerDataPayload['targets'] = [];
  const recorder = new Recorder();
  let probes: DataProbePayload[] = [];
  let recorderOptions: RecorderOptions = {};
  let instrumentTarget: string | null = null;
  const INSTRUMENT_QUANTITIES = [
    'body.x',
    'body.y',
    'body.z',
    'body.vx',
    'body.vy',
    'body.vz',
    'body.speed',
    'body.accel',
    'body.force_mag',
    'body.ke',
    'body.pe',
    'body.total_energy',
    'body.px',
    'body.py',
    'body.pz',
    'body.omega',
  ];
  let sampleConfig: WorkerDataPayload['options'] = {
    samplePeriodSec: DATA_CONFIG.sampling.defaultPeriodSec,
    capSamples: DATA_CONFIG.sampling.maxSamplePeriods,
    ringOverwrite: false,
    thresholds: {},
  };

  const bindEngine = () => {
    engine.setStepObserver((stepIndex, simTime, dt, prev, curr) => {
      if (!recorder.wantsSample(simTime)) return;
      const ctx = buildProbeContext(engine, prev, curr, simTime, stepIndex, dt);
      recorder.sample(ctx);
    });
  };
  bindEngine();

  const withEntities = (engine: SimulationEngine) => {
    const count = engine.document().entities.length;
    if (count !== lastEntityCount) {
      lastEntityCount = count;
      return true;
    }
    return false;
  };

  const currentTargets = (): WorkerDataPayload['targets'] => {
    if (targetsDirty) {
      targetsCache = listSceneTargets(engine.document()).map((t) => ({
        id: t.id,
        label: t.label,
        kind: t.kind,
      }));
      targetsDirty = false;
    }
    return targetsCache;
  };

  const buildDataPayload = (
    buffers: {
      readonly hash: string;
      readonly simTime: number;
      readonly stepIndex: number;
      readonly prev: Float64Array;
      readonly curr: Float64Array;
    },
    reset = false,
    fresh = false,
  ): { payload: WorkerDataPayload; transfer: Transferable[] } => {
    const doc = engine.document();
    const dt = sceneDt(engine);
    const chunks: DataChunkPayload[] = [];
    if (fresh) recorder.rewindShip();
    for (;;) {
      const chunk = recorder.drainChunk(DATA_CONFIG.sampling.chunkMaxSamples);
      if (!chunk) break;
      chunks.push(chunk);
      if (chunk.series.length === 0) break;
    }
    const live: Record<string, number | null> = {};
    const instrument: Record<string, number | null> = {};
    if (probes.length > 0 || instrumentTarget !== null) {
      const ctx = buildProbeContext(
        engine,
        buffers.prev,
        buffers.curr,
        buffers.simTime,
        buffers.stepIndex,
        dt,
      );
      for (const probe of probes) {
        live[probe.id] = extractQuantity(ctx, probe.quantity, probe.targetId);
      }
      if (instrumentTarget !== null) {
        for (const q of INSTRUMENT_QUANTITIES) {
          instrument[q] = extractQuantity(ctx, q, instrumentTarget);
        }
      }
    }
    const payload: WorkerDataPayload = {
      scene: {
        name: doc.name,
        lab: doc.lab,
        hash: sceneFingerprint(engine),
        seed: doc.environment.seed,
        dt,
        dtHz: doc.environment.dtHz,
      },
      targets: currentTargets(),
      live,
      session: recorder.session(),
      probes: [...probes],
      options: sampleConfig,
      chunks,
      ...(reset ? { reset: true } : {}),
      simTime: buffers.simTime,
      instrument,
    };
    return { payload, transfer: uniqueBuffers(chunks) };
  };

  const stateReply = (
    engine: SimulationEngine,
    includeEntities: boolean,
    refreshData = true,
  ): {
    reply: WorkerStateReply;
    transfer: Transferable[];
  } => {
    const buffers = engine.getStateBuffers();
    const data = refreshData
      ? buildDataPayload(buffers)
      : { payload: null, transfer: [] as Transferable[] };
    const reply: WorkerStateReply = {
      type: 'state',
      stepIndex: buffers.stepIndex,
      simTime: buffers.simTime,
      alpha: buffers.alpha,
      prev: buffers.prev,
      curr: buffers.curr,
      droppedMs: buffers.droppedMs,
      hash: buffers.hash,
      events: emptyEvents(),
      solverBackend: engine.solverBackend(),
      diagnostics: engine.mechanicsDiagnostics(),
      gravity: engine.gravityDiagnostics(),
      fluid: engine.fluidDiagnostics(),
      wave: engine.waveDiagnostics(),
      electricity: engine.electricityDiagnostics(),
      thermo: engine.thermoDiagnostics(),
      rq: engine.rqDiagnostics(),
      ...(includeEntities ? { entities: engine.document().entities } : {}),
      ...(data.payload ? { data: data.payload } : {}),
    };
    return {
      reply,
      transfer: [buffers.prev.buffer, buffers.curr.buffer, ...data.transfer],
    };
  };

  const dataReply = (reset = false, fresh = false): void => {
    const buffers = engine.getStateBuffers();
    const data = buildDataPayload(buffers, reset, fresh);
    const out: WorkerDataReply = { type: 'data', payload: data.payload };
    reply(out, data.transfer);
  };

  const process = (request: WorkerRequest) => {
    switch (request.type) {
      case 'load': {
        if (recorder.isRecording()) {
          recorder.stop(engine.time(), 'scene-reload');
        }
        engine.dispose();
        engine = new SimulationEngine(request.doc, { wasmCore: pendingWasmCore });
        bindEngine();
        targetsDirty = true;
        if (request.fastForwardStep && request.fastForwardStep > 0) {
          engine.fastForwardToStep(request.fastForwardStep);
        }
        const built = stateReply(engine, withEntities(engine), probes.length > 0);
        reply(built.reply, built.transfer);
        break;
      }
      case 'advance': {
        const result = engine.advance(request.realDtMs, request.timeScale);
        const built = stateReply(engine, withEntities(engine), probes.length > 0);
        reply({ ...built.reply, events: result.events }, built.transfer);
        break;
      }
      case 'stepOnce': {
        const result = engine.stepOnce();
        const built = stateReply(engine, withEntities(engine), probes.length > 0);
        reply({ ...built.reply, events: result.events }, built.transfer);
        break;
      }
      case 'setTimeScale':
        engine.setTimeScale(request.timeScale);
        break;
      case 'setPaused':
        engine.setPaused(request.paused);
        break;
      case 'restore': {
        const result = engine.scrubToStep(request.stepIndex);
        const built = stateReply(engine, withEntities(engine), probes.length > 0);
        reply(built.reply, built.transfer);
        if (!result.ok) {
          reply({
            type: 'error',
            code: 'restore-failed',
            messageKey: 'sim.error.restoreFailed',
          });
        }
        break;
      }
      case 'snapshot': {
        const snap = engine.takeSnapshot();
        reply({ type: 'snapshot', bytes: snap.bytes, stepIndex: snap.stepIndex }, [
          snap.bytes.buffer,
        ]);
        break;
      }
      case 'probeConfig':
        engine.configureProbes(request.probes);
        targetsDirty = true;
        break;
      case 'command': {
        const outcome = engine.applyCommand(request.command);
        if (!outcome.ok) {
          reply({
            type: 'error',
            code: 'command-failed',
            messageKey: outcome.messageKey ?? 'sim.error.commandFailed',
          });
          break;
        }
        targetsDirty = true;
        const built = stateReply(engine, withEntities(engine), probes.length > 0);
        reply(built.reply, built.transfer);
        break;
      }
      case 'pick': {
        const hit = engine.raycast(request.origin, request.direction, request.maxDistance);
        reply({ type: 'pick', hit });
        break;
      }
      case 'dataConfigure': {
        probes = request.probes.map((p) => ({ ...p }));
        recorderOptions = {
          ...(request.samplePeriodSec !== undefined
            ? { samplePeriodSec: request.samplePeriodSec }
            : {}),
          ...(request.capSamples !== undefined ? { capSamples: request.capSamples } : {}),
          ...(request.ringOverwrite !== undefined ? { ringOverwrite: request.ringOverwrite } : {}),
          ...(request.thresholds !== undefined ? { thresholds: request.thresholds } : {}),
        };
        sampleConfig = {
          samplePeriodSec: request.samplePeriodSec ?? DATA_CONFIG.sampling.defaultPeriodSec,
          capSamples: request.capSamples ?? DATA_CONFIG.sampling.maxSamplePeriods,
          ringOverwrite: request.ringOverwrite === true,
          thresholds: { ...(request.thresholds ?? {}) },
        };
        recorder.configure(probes as ProbeDef[], recorderOptions);
        targetsDirty = true;
        dataReply();
        break;
      }
      case 'dataStart': {
        recorder.configure(probes as ProbeDef[], recorderOptions);
        recorder.start({
          simTime: engine.time(),
          dt: sceneDt(engine),
          sceneHash: sceneFingerprint(engine),
          seed: engine.document().environment.seed,
        });
        if (probes.length > 0) {
          const buffers = engine.getStateBuffers();
          const ctx = buildProbeContext(
            engine,
            buffers.prev,
            buffers.curr,
            buffers.simTime,
            buffers.stepIndex,
            sceneDt(engine),
          );
          recorder.sample(ctx);
        }
        dataReply();
        break;
      }
      case 'dataPause':
        recorder.pause(engine.time());
        dataReply();
        break;
      case 'dataResume':
        recorder.resume(engine.time());
        dataReply();
        break;
      case 'dataStop':
        recorder.stop(engine.time(), request.reason ?? 'user');
        dataReply();
        break;
      case 'dataMark':
        recorder.mark(engine.time(), request.kind, request.label);
        dataReply();
        break;
      case 'dataRequest':
        targetsDirty = true;
        dataReply(true, true);
        break;
      case 'dataInstrument':
        instrumentTarget = request.targetId;
        dataReply();
        break;
      case 'getDocument':
        reply({ type: 'document', doc: engine.document() });
        break;
      case 'ping':
        reply({ type: 'pong' });
        break;
    }
  };

  return {
    handleMessage(request: WorkerRequest) {
      if (queued) {
        const next: Promise<void> = queued
          .then(() => {
            process(request);
          })
          .finally(() => {
            if (queued === next) {
              queued = null;
            }
          });
        queued = next;
        return next;
      }
      if (request.type === 'load' && documentUsesRapier(request.doc)) {
        const next: Promise<void> = ensureRapier()
          .then(() => {
            process(request);
          })
          .catch(() => {
            reply({
              type: 'error',
              code: 'wasm-load-failed',
              messageKey: 'mech.error.wasmLoadFailed',
            });
          })
          .finally(() => {
            if (queued === next) {
              queued = null;
            }
          });
        queued = next;
        return next;
      }
      if (
        options?.awaitWasm === true &&
        request.type === 'load' &&
        (documentUsesAnalytic(request.doc) ||
          documentUsesGravity(request.doc) ||
          documentUsesFluids(request.doc) ||
          documentUsesWaves(request.doc))
      ) {
        // Analytic, gravity and fluids scenes prefer the Rust/WASM core; TS fallback when unavailable.
        const next: Promise<void> = loadPhysiaCore()
          .then((core) => {
            pendingWasmCore = core;
            process(request);
            pendingWasmCore = null;
          })
          .catch(() => {
            pendingWasmCore = null;
            process(request);
          })
          .finally(() => {
            if (queued === next) {
              queued = null;
            }
          });
        queued = next;
        return next;
      }
      process(request);
      return undefined;
    },
  };
}
