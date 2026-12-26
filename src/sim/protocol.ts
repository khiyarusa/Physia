import type { SimCommand } from './commands';
import type { ElectricityDiagnostics } from './electricity/solver';
import type { FluidDiagnostics } from './fluids/solver';
import type { GravityDiagnostics } from './gravity/core';
import type { EntityIR, ProbeIR, SceneDocument } from './ir';
import type { RqDiagnostics } from './quantum/solver';
import type { MechanicsDiagnostics, StepEvents } from './solvers';
import type { ThermoDiagnostics } from './thermo/solver';
import type { WaveDiagnostics } from './waves/solver';

export interface DataProbePayload {
  readonly id: string;
  readonly targetId: string;
  readonly quantity: string;
  readonly label?: string;
  readonly colorToken: string;
  readonly uncertainty?: number;
}

export interface DataTargetPayload {
  readonly id: string;
  readonly label: string;
  readonly kind: string;
}

export interface DataChunkPayload {
  readonly series: readonly {
    readonly probeId: string;
    readonly t: Float64Array;
    readonly v: Float64Array;
    readonly u: Float64Array | null;
  }[];
  readonly markers: readonly {
    readonly t: number;
    readonly kind: string;
    readonly label: string;
  }[];
  readonly sampleCount: number;
  readonly shippedTotal: number;
}

export interface DataSessionPayload {
  readonly id: string;
  readonly startedAtSimTime: number;
  readonly sceneHash: string;
  readonly seed: number;
  readonly dt: number;
  readonly samplePeriod: number;
  readonly effectivePeriod: number;
  readonly seriesIds: readonly string[];
  readonly markers: readonly {
    readonly t: number;
    readonly kind: string;
    readonly label: string;
  }[];
  readonly droppedSamples: number;
  readonly status: 'idle' | 'recording' | 'paused' | 'stopped';
  readonly stoppedReason: string | null;
  readonly capReached: boolean;
  readonly ringOverwrite: boolean;
}

export interface DataScenePayload {
  readonly name: string;
  readonly lab: string;
  readonly hash: string;
  readonly seed: number;
  readonly dt: number;
  readonly dtHz: number;
}

export interface WorkerDataPayload {
  readonly scene: DataScenePayload;
  readonly targets: readonly DataTargetPayload[];
  readonly live: Readonly<Record<string, number | null>>;
  readonly session: DataSessionPayload;
  readonly probes: readonly DataProbePayload[];
  readonly options: {
    readonly samplePeriodSec: number;
    readonly capSamples: number;
    readonly ringOverwrite: boolean;
    readonly thresholds: Readonly<Record<string, number>>;
  };
  readonly chunks: readonly DataChunkPayload[];
  readonly reset?: boolean;
  readonly simTime: number;
  readonly instrument: Readonly<Record<string, number | null>>;
}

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
  | {
      readonly type: 'dataConfigure';
      readonly probes: readonly DataProbePayload[];
      readonly samplePeriodSec?: number;
      readonly capSamples?: number;
      readonly ringOverwrite?: boolean;
      readonly thresholds?: Readonly<Record<string, number>>;
    }
  | { readonly type: 'dataStart' }
  | { readonly type: 'dataPause' }
  | { readonly type: 'dataResume' }
  | { readonly type: 'dataStop'; readonly reason?: string }
  | { readonly type: 'dataMark'; readonly kind: string; readonly label: string }
  | { readonly type: 'dataRequest' }
  | { readonly type: 'dataInstrument'; readonly targetId: string | null }
  | { readonly type: 'getDocument' }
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
  readonly solverBackend?: string;
  readonly diagnostics?: MechanicsDiagnostics | null;
  readonly gravity?: GravityDiagnostics | null;
  readonly fluid?: FluidDiagnostics | null;
  readonly wave?: WaveDiagnostics | null;
  readonly electricity?: ElectricityDiagnostics | null;
  readonly thermo?: ThermoDiagnostics | null;
  readonly rq?: RqDiagnostics | null;
  readonly entities?: readonly EntityIR[];
  readonly data?: WorkerDataPayload;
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

export interface WorkerDataReply {
  readonly type: 'data';
  readonly payload: WorkerDataPayload;
}

export interface WorkerDocumentReply {
  readonly type: 'document';
  readonly doc: SceneDocument;
}

export type WorkerReply =
  | WorkerStateReply
  | WorkerPongReply
  | WorkerSnapshotReply
  | WorkerErrorReply
  | WorkerPickReply
  | WorkerDataReply
  | WorkerDocumentReply;
