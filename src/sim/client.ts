import { SIM_CONFIG } from '../config/sim';
import { createWorkerHandler } from './worker-handler';
import type { SimCommand } from './commands';
import type { SceneDocument } from './ir';
import type {
  WorkerErrorReply,
  WorkerPickReply,
  WorkerReply,
  WorkerRequest,
  WorkerSnapshotReply,
  WorkerStateReply,
} from './protocol';

export interface SimulationClientOptions {
  readonly preferWorker?: boolean;
  readonly onState?: (reply: WorkerStateReply) => void;
  readonly onError?: (reply: WorkerErrorReply) => void;
  readonly onFallback?: () => void;
  readonly onWorkerRestart?: () => void;
  readonly pingMs?: number;
  readonly workerFactory?: () => Worker;
}

export class SimulationClient {
  private doc: SceneDocument;
  private worker: Worker | null = null;
  private handler: ReturnType<typeof createWorkerHandler>;
  private mode: 'worker' | 'main';
  private isPaused = false;
  private timeScale: number;
  private lastStep = 0;
  private inFlight = false;
  private pendingRealDtMs = 0;
  private pendingTimeScale: number | undefined;
  private missedPings = 0;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private disposed = false;
  private pendingSnapshot: ((reply: WorkerSnapshotReply) => void) | null = null;
  private pendingPick: ((reply: WorkerPickReply) => void) | null = null;
  private readonly options: SimulationClientOptions;

  constructor(doc: SceneDocument, options?: SimulationClientOptions) {
    this.doc = doc;
    this.options = options ?? {};
    this.timeScale = doc.environment.timeScaleDefault;
    this.handler = createWorkerHandler((reply, transfer) => {
      if (this.worker && transfer) {
        // Main-thread fallback path never transfers; this branch is for fake transports.
        void transfer;
      }
      this.handleReply(reply);
    });

    const canWorker =
      options?.preferWorker !== false &&
      typeof Worker !== 'undefined' &&
      !this.isTestWithoutWorker();
    if (canWorker) {
      try {
        this.worker = options?.workerFactory
          ? options.workerFactory()
          : new Worker(new URL('./sim.worker.ts', import.meta.url), { type: 'module' });
        this.worker.onmessage = (event: MessageEvent<WorkerReply>) => this.handleReply(event.data);
        this.worker.onerror = () => this.restartWorker('worker-error');
        this.mode = 'worker';
      } catch {
        this.worker = null;
        this.mode = 'main';
        this.options.onFallback?.();
      }
    } else {
      this.mode = 'main';
    }

    if (this.mode === 'worker' && this.worker) {
      this.inFlight = true;
      this.worker.postMessage({ type: 'load', doc: this.doc } satisfies WorkerRequest);
    } else {
      this.pathMain({ type: 'load', doc: this.doc });
    }
    if (this.options.pingMs && this.options.pingMs > 0 && this.mode === 'worker') {
      this.startWatchdog(this.options.pingMs);
    }
  }

  private isTestWithoutWorker(): boolean {
    return typeof window === 'undefined';
  }

  modeKind(): 'worker' | 'main' {
    return this.mode;
  }

  private pathMain(request: WorkerRequest): void {
    this.handler.handleMessage(request);
  }

  private send(request: WorkerRequest): void {
    if (this.mode === 'worker' && this.worker) {
      this.worker.postMessage(request);
    } else {
      this.pathMain(request);
    }
  }

  private handleReply(reply: WorkerReply): void {
    if (reply.type === 'pong') {
      this.missedPings = 0;
      return;
    }
    if (reply.type === 'snapshot') {
      this.pendingSnapshot?.(reply);
      this.pendingSnapshot = null;
      return;
    }
    if (reply.type === 'pick') {
      this.pendingPick?.(reply);
      this.pendingPick = null;
      return;
    }
    if (reply.type === 'error') {
      this.options.onError?.(reply);
      return;
    }
    this.inFlight = false;
    this.lastStep = reply.stepIndex;
    this.options.onState?.(reply);
    if (this.pendingRealDtMs > 0) {
      const dt = this.pendingRealDtMs;
      const scale = this.pendingTimeScale;
      this.pendingRealDtMs = 0;
      this.pendingTimeScale = undefined;
      this.advance(dt, scale);
    }
  }

  advance(realDtMs: number, timeScale?: number): void {
    if (this.disposed) {
      return;
    }
    if (this.isPaused) {
      return;
    }
    const scale = timeScale ?? this.timeScale;
    if (this.mode === 'worker') {
      if (this.inFlight) {
        this.pendingRealDtMs += realDtMs;
        this.pendingTimeScale = scale;
        return;
      }
      this.inFlight = true;
    }
    this.send({ type: 'advance', realDtMs, timeScale: scale });
  }

  stepOnce(): void {
    this.send({ type: 'stepOnce' });
  }

  setPaused(paused: boolean): void {
    this.isPaused = paused;
    this.send({ type: 'setPaused', paused });
  }

  isPausedNow(): boolean {
    return this.isPaused;
  }

  setTimeScale(timeScale: number): void {
    this.timeScale = timeScale;
    this.send({ type: 'setTimeScale', timeScale });
  }

  restore(stepIndex: number): void {
    this.send({ type: 'restore', stepIndex });
  }

  command(command: SimCommand): void {
    this.lastStep = 0;
    this.send({ type: 'command', command });
  }

  load(doc: SceneDocument): void {
    this.doc = doc;
    this.timeScale = doc.environment.timeScaleDefault;
    this.lastStep = 0;
    this.pendingRealDtMs = 0;
    this.pendingTimeScale = undefined;
    if (this.mode === 'worker') {
      this.inFlight = true;
    }
    this.send({ type: 'load', doc });
  }

  snapshot(): Promise<WorkerSnapshotReply> {
    return new Promise((resolve) => {
      this.pendingSnapshot = resolve;
      this.send({ type: 'snapshot' });
    });
  }

  pick(
    origin: readonly [number, number, number],
    direction: readonly [number, number, number],
    maxDistance = 200,
  ): Promise<WorkerPickReply['hit']> {
    return new Promise((resolve) => {
      const timeout = setTimeout(() => {
        if (this.pendingPick === handler) {
          this.pendingPick = null;
          resolve(null);
        }
      }, 500);
      const handler = (reply: WorkerPickReply) => {
        clearTimeout(timeout);
        resolve(reply.hit);
      };
      this.pendingPick = handler;
      this.send({ type: 'pick', origin, direction, maxDistance });
    });
  }

  private startWatchdog(pingMs: number): void {
    this.pingTimer = setInterval(() => {
      if (this.disposed || this.mode !== 'worker') {
        return;
      }
      this.missedPings += 1;
      if (this.missedPings >= SIM_CONFIG.worker.maxMisses) {
        this.restartWorker('ping-timeout');
        return;
      }
      this.send({ type: 'ping' });
    }, pingMs);
  }

  private restartWorker(reason: string): void {
    this.options.onError?.({
      type: 'error',
      code: reason,
      messageKey: 'sim.error.workerRestarted',
    });
    this.worker?.terminate();
    this.worker = null;
    this.inFlight = false;
    this.missedPings = 0;
    try {
      this.worker = new Worker(new URL('./sim.worker.ts', import.meta.url), { type: 'module' });
      this.worker.onmessage = (event: MessageEvent<WorkerReply>) => this.handleReply(event.data);
      this.worker.onerror = () => this.fallbackToMain();
      this.worker.postMessage({
        type: 'load',
        doc: this.doc,
        fastForwardStep: this.lastStep,
      } satisfies WorkerRequest);
      this.options.onWorkerRestart?.();
    } catch {
      this.fallbackToMain();
    }
  }

  private fallbackToMain(): void {
    this.worker?.terminate();
    this.worker = null;
    this.mode = 'main';
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    this.pathMain({ type: 'load', doc: this.doc, fastForwardStep: this.lastStep });
    this.options.onFallback?.();
  }

  dispose(): void {
    this.disposed = true;
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    this.worker?.terminate();
    this.worker = null;
  }
}
