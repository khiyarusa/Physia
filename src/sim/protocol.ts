import type { SimCommand } from './commands';
import type { ProbeIR, SceneDocument } from './ir';
import type { StepEvents } from './solvers';

export type WorkerRequest =
  | { readonly type: 'load'; readonly doc: SceneDocument; readonly fastForwardStep?: number }
  | { readonly type: 'advance'; readonly realDtMs: number; readonly timeScale?: number }
  | { readonly type: 'stepOnce' }
  | { readonly type: 'setTimeScale'; readonly timeScale: number }
  | { readonly type: 'setPaused'; readonly paused: boolean }
  | { readonly type: 'restore'; readonly stepIndex: number }
  | { readonly type: 'snapshot' }
  | { readonly type: 'probeConfig'; readonly probes: readonly ProbeIR[] }
  | { readonly type: 'command'; readonly command: SimCommand }
  | { readonly type: 'ping' };

export interface WorkerStateReply {
  readonly type: 'state';
  readonly stepIndex: number;
  readonly simTime: number;
  readonly alpha: number;
  readonly prev: Float64Array;
  readonly curr: Float64Array;
  readonly droppedMs: number;
  readonly hash: string;
  readonly events: StepEvents;
}

export interface WorkerPongReply {
  readonly type: 'pong';
}

export interface WorkerSnapshotReply {
  readonly type: 'snapshot';
  readonly bytes: Uint8Array;
  readonly stepIndex: number;
}

export interface WorkerErrorReply {
  readonly type: 'error';
  readonly code: string;
  readonly messageKey: string;
}

export type WorkerReply =
  | WorkerStateReply
  | WorkerPongReply
  | WorkerSnapshotReply
  | WorkerErrorReply;
