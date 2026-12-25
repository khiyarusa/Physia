import type { SimCommand } from './commands';
import type { ElectricityDiagnostics } from './electricity/solver';
import type { FluidDiagnostics } from './fluids/solver';
import type { GravityDiagnostics } from './gravity/core';
import type { EntityIR, ProbeIR, SceneDocument } from './ir';
import type { RqDiagnostics } from './quantum/solver';
import type { MechanicsDiagnostics, StepEvents } from './solvers';
import type { ThermoDiagnostics } from './thermo/solver';
import type { WaveDiagnostics } from './waves/solver';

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
  | {
      readonly type: 'pick';
      readonly origin: readonly [number, number, number];
      readonly direction: readonly [number, number, number];
      readonly maxDistance: number;
    }
  | { readonly type: 'ping' };

export interface WorkerPickHit {
  readonly entityId: string;
  readonly point: readonly [number, number, number];
  readonly distance: number;
}

export interface WorkerPickReply {
  readonly type: 'pick';
  readonly hit: WorkerPickHit | null;
}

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
  readonly diagnostics?: MechanicsDiagnostics | null;
  readonly gravity?: GravityDiagnostics | null;
  readonly fluid?: FluidDiagnostics | null;
  readonly wave?: WaveDiagnostics | null;
  readonly electricity?: ElectricityDiagnostics | null;
  readonly thermo?: ThermoDiagnostics | null;
  readonly rq?: RqDiagnostics | null;
  readonly entities?: readonly EntityIR[];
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
  | WorkerErrorReply
  | WorkerPickReply;
