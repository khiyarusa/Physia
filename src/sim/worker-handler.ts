import { SimulationEngine, documentUsesRapier } from './engine';
import { createDefaultSceneDocument } from './ir';
import { ensureRapier } from './solvers/rapier/init';
import type { WorkerReply, WorkerRequest, WorkerStateReply } from './protocol';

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

function stateReply(
  engine: SimulationEngine,
  includeEntities: boolean,
): {
  reply: WorkerStateReply;
  transfer: Transferable[];
} {
  const buffers = engine.getStateBuffers();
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
    diagnostics: engine.mechanicsDiagnostics(),
    gravity: engine.gravityDiagnostics(),
    fluid: engine.fluidDiagnostics(),
    wave: engine.waveDiagnostics(),
    electricity: engine.electricityDiagnostics(),
    thermo: engine.thermoDiagnostics(),
    rq: engine.rqDiagnostics(),
    ...(includeEntities ? { entities: engine.document().entities } : {}),
  };
  return { reply, transfer: [buffers.prev.buffer, buffers.curr.buffer] };
}

/**
 * Worker protocol handler shared by the real Web Worker and the main-thread
 * fallback so both paths execute the exact same simulation code.
 */
export function createWorkerHandler(reply: WorkerReplySink) {
  let engine = new SimulationEngine(createDefaultSceneDocument());
  let queued: Promise<void> | null = null;
  let lastEntityCount = -1;
  const withEntities = (engine: SimulationEngine) => {
    const count = engine.document().entities.length;
    if (count !== lastEntityCount) {
      lastEntityCount = count;
      return true;
    }
    return false;
  };

  const process = (request: WorkerRequest) => {
    switch (request.type) {
      case 'load': {
        engine = new SimulationEngine(request.doc);
        if (request.fastForwardStep && request.fastForwardStep > 0) {
          engine.fastForwardToStep(request.fastForwardStep);
        }
        const built = stateReply(engine, withEntities(engine));
        reply(built.reply, built.transfer);
        break;
      }
      case 'advance': {
        const result = engine.advance(request.realDtMs, request.timeScale);
        const built = stateReply(engine, withEntities(engine));
        reply({ ...built.reply, events: result.events }, built.transfer);
        break;
      }
      case 'stepOnce': {
        const result = engine.stepOnce();
        const built = stateReply(engine, withEntities(engine));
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
        const built = stateReply(engine, withEntities(engine));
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
        const built = stateReply(engine, withEntities(engine));
        reply(built.reply, built.transfer);
        break;
      }
      case 'pick': {
        const hit = engine.raycast(request.origin, request.direction, request.maxDistance);
        reply({ type: 'pick', hit });
        break;
      }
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
      process(request);
      return undefined;
    },
  };
}
