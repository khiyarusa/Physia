import { DATA_CONFIG } from '../config/data';
import { hashState } from '../sim/hash';
import {
  extractQuantity,
  getQuantity,
  type Dimension,
  type ProbeContext,
  type TargetKind,
} from './quantities';

export interface ProbeDef {
  readonly id: string;
  readonly targetId: string;
  readonly quantity: string;
  readonly label?: string;
  readonly colorToken: string;
  readonly uncertainty?: number;
}

export interface SeriesMarker {
  readonly t: number;
  readonly kind: string;
  readonly label: string;
}

export interface SeriesData {
  readonly id: string;
  readonly probeId: string;
  readonly label: string;
  readonly quantity: string;
  readonly targetId: string;
  readonly unit: string;
  readonly dimension: Dimension;
  readonly t: Float64Array;
  readonly v: Float64Array;
  readonly uncertainty: Float64Array | null;
  readonly gaps: readonly (readonly [number, number])[];
  readonly samplePeriod: number;
  readonly effectivePeriod: number;
  readonly source: 'recorded' | 'imported' | 'derived';
  readonly colorToken: string;
  readonly derivedFrom?: {
    readonly seriesId: string;
    readonly method: string;
    readonly params: Readonly<Record<string, number | string>>;
  };
}

export interface RecordingSession {
  readonly id: string;
  readonly startedAtSimTime: number;
  readonly sceneHash: string;
  readonly seed: number;
  readonly dt: number;
  readonly samplePeriod: number;
  readonly effectivePeriod: number;
  readonly seriesIds: readonly string[];
  readonly markers: readonly SeriesMarker[];
  readonly droppedSamples: number;
  readonly status: 'idle' | 'recording' | 'paused' | 'stopped';
  readonly stoppedReason: string | null;
  readonly capReached: boolean;
  readonly ringOverwrite: boolean;
}

interface SeriesBuffer {
  readonly probe: ProbeDef;
  readonly label: string;
  readonly quantity: string;
  readonly unit: string;
  readonly dimension: Dimension;
  readonly t: Float64Array;
  readonly v: Float64Array;
  readonly u: Float64Array | null;
  readonly gapRanges: [number, number][];
  head: number;
  count: number;
  gapOpen: boolean;
  gapStart: number;
}

export interface RecorderOptions {
  readonly samplePeriodSec?: number;
  readonly capSamples?: number;
  readonly ringOverwrite?: boolean;
  readonly maxSeries?: number;
  /** Optional threshold per probe id; crossings are recorded as interpolated markers. */
  readonly thresholds?: Readonly<Record<string, number>>;
}

export interface RecorderChunk {
  readonly series: readonly {
    readonly probeId: string;
    readonly t: Float64Array;
    readonly v: Float64Array;
    readonly u: Float64Array | null;
  }[];
  readonly markers: readonly SeriesMarker[];
  readonly sampleCount: number;
  readonly shippedTotal: number;
}

/**
 * Fixed-rate recorder over simulation time. Samples are written into preallocated
 * Float64Array columns (no per-sample objects); gaps are stored as index ranges.
 */
export class Recorder {
  private buffers = new Map<string, SeriesBuffer>();
  private probes: ProbeDef[] = [];
  private samplePeriod = DATA_CONFIG.sampling.defaultPeriodSec;
  private effectivePeriod = DATA_CONFIG.sampling.defaultPeriodSec;
  private capSamples: number = DATA_CONFIG.sampling.maxSamplePeriods;
  private ringOverwrite = false;
  private status: RecordingSession['status'] = 'idle';
  private sessionId = '';
  private startedAtSimTime = 0;
  private sceneHash = '';
  private seed = 0;
  private dt = 1 / 120;
  private markers: SeriesMarker[] = [];
  private nextSampleTime = 0;
  private lastSampleTime = -Infinity;
  private droppedSamples = 0;
  private capReached = false;
  private stoppedReason: string | null = null;
  private samplesTaken = 0;
  private shippedSamples = 0;
  private shippedMarkers = 0;
  private thresholds: Record<string, number> = {};
  private prevValues = new Map<string, number>();
  private prevTimes = new Map<string, number>();

  configure(probes: readonly ProbeDef[], options?: RecorderOptions): void {
    const active = this.status === 'recording' || this.status === 'paused';
    this.probes = probes.slice(0, DATA_CONFIG.quantities.maxProbes);
    this.samplePeriod = Math.max(
      DATA_CONFIG.sampling.minPeriodSec,
      Math.min(
        DATA_CONFIG.sampling.maxPeriodSec,
        options?.samplePeriodSec ?? DATA_CONFIG.sampling.defaultPeriodSec,
      ),
    );
    this.capSamples = Math.max(
      1,
      Math.min(
        DATA_CONFIG.sampling.maxSamplePeriods,
        Math.floor(options?.capSamples ?? DATA_CONFIG.sampling.maxSamplePeriods),
      ),
    );
    this.ringOverwrite = options?.ringOverwrite === true;
    this.thresholds = { ...(options?.thresholds ?? {}) };
    if (!active) {
      this.effectivePeriod = this.samplePeriod;
      this.buffers.clear();
      for (const probe of this.probes) {
        this.addBuffer(probe);
      }
      return;
    }
    // During an active session keep existing series buffers intact; add new probes, drop removed ones.
    const wanted = new Set(this.probes.map((p) => p.id));
    for (const id of [...this.buffers.keys()]) {
      if (!wanted.has(id)) {
        this.buffers.delete(id);
      }
    }
    for (const probe of this.probes) {
      if (!this.buffers.has(probe.id)) {
        this.addBuffer(probe);
      }
    }
  }

  private addBuffer(probe: ProbeDef): void {
    const def = getQuantity(probe.quantity);
    if (!def) return;
    this.buffers.set(probe.id, {
      probe,
      label: probe.label?.trim() || def.labelKey,
      quantity: probe.quantity,
      unit: def.unit,
      dimension: def.dimension,
      t: new Float64Array(this.capSamples),
      v: new Float64Array(this.capSamples),
      u: probe.uncertainty !== undefined ? new Float64Array(this.capSamples) : null,
      gapRanges: [],
      head: 0,
      count: 0,
      gapOpen: false,
      gapStart: 0,
    });
  }

  start(
    meta: {
      readonly simTime: number;
      readonly dt: number;
      readonly sceneHash: string;
      readonly seed: number;
    },
    nowIso = '2026-01-01T00:00:00.000Z',
  ): RecordingSession {
    this.status = 'recording';
    this.sessionId = `rec-${this.sceneHash.slice(0, 8)}-${Math.round(meta.simTime * 1000)}-${nowIso}`;
    this.startedAtSimTime = meta.simTime;
    this.sceneHash = meta.sceneHash;
    this.seed = meta.seed;
    this.dt = meta.dt > 0 ? meta.dt : 1 / 120;
    this.effectivePeriod = this.roundPeriod(this.samplePeriod, this.dt);
    this.markers = [];
    this.nextSampleTime = meta.simTime;
    this.lastSampleTime = -Infinity;
    this.droppedSamples = 0;
    this.capReached = false;
    this.stoppedReason = null;
    this.samplesTaken = 0;
    this.shippedSamples = 0;
    this.shippedMarkers = 0;
    this.prevValues.clear();
    this.prevTimes.clear();
    for (const buf of this.buffers.values()) {
      buf.head = 0;
      buf.count = 0;
      buf.gapRanges.length = 0;
      buf.gapOpen = false;
      buf.gapStart = 0;
    }
    return this.session();
  }

  pause(simTime: number): void {
    if (this.status !== 'recording') return;
    this.status = 'paused';
    this.pushMarker(simTime, 'pause', 'Recording paused');
  }

  resume(simTime: number): void {
    if (this.status !== 'paused') return;
    this.status = 'recording';
    this.nextSampleTime = Math.max(this.nextSampleTime, simTime);
    this.pushMarker(simTime, 'resume', 'Recording resumed');
  }

  stop(simTime: number, reason = 'user'): void {
    if (this.status === 'idle' || this.status === 'stopped') return;
    this.status = 'stopped';
    this.stoppedReason = reason;
    this.pushMarker(simTime, 'stop', `Recording stopped (${reason})`);
  }

  mark(simTime: number, kind: string, label: string): void {
    if (this.status === 'idle') return;
    this.pushMarker(simTime, kind, label);
  }

  private pushMarker(t: number, kind: string, label: string): void {
    if (this.markers.length >= DATA_CONFIG.sampling.maxMarkers) return;
    this.markers.push({ t, kind, label });
  }

  private roundPeriod(requested: number, dt: number): number {
    const step = dt > 0 ? dt : 1 / 120;
    if (requested <= step + 1e-12) return step;
    const steps = Math.ceil(requested / step - 1e-9);
    return steps * step;
  }

  /** True when the next completed fixed step at simTime should be sampled. */
  wantsSample(simTime: number): boolean {
    if (this.status !== 'recording') return false;
    if (!Number.isFinite(simTime)) return false;
    if (simTime + 1e-9 < this.nextSampleTime) return false;
    return Math.abs(simTime - this.lastSampleTime) >= 1e-12;
  }

  /**
   * Sample after a completed fixed simulation step. Sampling happens on simulation
   * time; if samplePeriod < solver dt the effective period clamps to whole dt steps.
   */
  sample(ctx: ProbeContext): boolean {
    if (!this.wantsSample(ctx.time)) return false;
    const simTime = ctx.time;
    if (this.samplesTaken >= this.capSamples) {
      this.capReached = true;
      this.status = 'stopped';
      this.stoppedReason = 'sample-cap';
      this.pushMarker(simTime, 'cap', 'Sample cap reached — recording stopped');
      return false;
    }
    const activeDt = ctx.dt > 0 ? ctx.dt : this.dt;
    this.effectivePeriod = this.roundPeriod(this.samplePeriod, activeDt);
    for (const buf of this.buffers.values()) {
      const value = extractQuantity(ctx, buf.quantity, buf.probe.targetId);
      const idx = buf.head;
      buf.t[idx] = simTime;
      if (value === null) {
        buf.v[idx] = Number.NaN;
        if (buf.u) buf.u[idx] = Number.NaN;
        if (!buf.gapOpen) {
          buf.gapOpen = true;
          buf.gapStart = idx;
          this.pushMarker(
            simTime,
            'target-gone',
            `${buf.quantity} @ ${buf.probe.targetId} unavailable (gap)`,
          );
        }
        this.prevValues.delete(buf.probe.id);
      } else {
        const threshold = this.thresholds[buf.probe.id];
        if (threshold !== undefined) {
          const prev = this.prevValues.get(buf.probe.id);
          const prevT = this.prevTimes.get(buf.probe.id);
          if (
            prev !== undefined &&
            prevT !== undefined &&
            (prev - threshold) * (value - threshold) < 0
          ) {
            const frac = (threshold - prev) / (value - prev);
            const tc = prevT + frac * (simTime - prevT);
            this.pushMarker(tc, 'threshold', `${buf.label} crossed ${threshold} (interpolated)`);
          }
        }
        this.prevValues.set(buf.probe.id, value);
        this.prevTimes.set(buf.probe.id, simTime);
        buf.v[idx] = value;
        if (buf.u) buf.u[idx] = buf.probe.uncertainty ?? 0;
        if (buf.gapOpen) {
          buf.gapOpen = false;
          buf.gapRanges.push([buf.gapStart, Math.max(0, idx - 1)]);
          this.pushMarker(simTime, 'gap-end', `${buf.quantity} @ ${buf.probe.targetId} back`);
        }
      }
      buf.head = (buf.head + 1) % buf.t.length;
      buf.count = Math.min(buf.count + 1, buf.t.length);
    }
    if (this.ringOverwrite) {
      // head advances; data wraps; gap ranges remain index-based in ring slots
    }
    // step nextSampleTime forward to the next sampling instant >= simTime + effectivePeriod
    let next = this.nextSampleTime;
    while (next <= simTime + 1e-9) next += this.effectivePeriod;
    this.nextSampleTime = next;
    this.lastSampleTime = simTime;
    this.samplesTaken += 1;
    return true;
  }

  /** Restart chunk shipping from the beginning (used when a panel attaches mid-session). */
  rewindShip(): void {
    this.shippedSamples = 0;
    this.shippedMarkers = 0;
  }

  /**
   * Returns newly sampled values since the last drain as transferable ArrayBuffers.
   * Display/chunk transport never mutates the raw ring buffer.
   */
  drainChunk(maxSamples: number = DATA_CONFIG.sampling.chunkSamples): RecorderChunk | null {
    const remaining = Math.min(
      this.samplesTaken - this.shippedSamples,
      Math.max(1, Math.floor(maxSamples)),
    );
    const newMarkers = this.markers.slice(this.shippedMarkers);
    if (remaining <= 0 && newMarkers.length === 0) return null;
    const take = Math.max(0, remaining);
    const rows: {
      probeId: string;
      t: Float64Array;
      v: Float64Array;
      u: Float64Array | null;
    }[] = [];
    for (const buf of this.buffers.values()) {
      const t = new Float64Array(take);
      const v = new Float64Array(take);
      const u = buf.u ? new Float64Array(take) : null;
      const start = (buf.head - buf.count + buf.t.length) % buf.t.length;
      for (let i = 0; i < take; i += 1) {
        const logical = this.shippedSamples + i;
        if (logical >= buf.count) break;
        const idx = (start + logical) % buf.t.length;
        t[i] = buf.t[idx]!;
        v[i] = buf.v[idx]!;
        if (u && buf.u) u[i] = buf.u[idx]!;
      }
      rows.push({ probeId: buf.probe.id, t, v, u });
    }
    this.shippedSamples += take;
    this.shippedMarkers = this.markers.length;
    return {
      series: rows,
      markers: newMarkers,
      sampleCount: this.samplesTaken,
      shippedTotal: this.shippedSamples,
    };
  }

  /** Simulates main-thread drop accounting when chunks arrive late. */
  recordDropped(count: number): void {
    this.droppedSamples += Math.max(0, Math.floor(count));
  }

  session(): RecordingSession {
    return {
      id: this.sessionId,
      startedAtSimTime: this.startedAtSimTime,
      sceneHash: this.sceneHash,
      seed: this.seed,
      dt: this.dt,
      samplePeriod: this.samplePeriod,
      effectivePeriod: this.effectivePeriod,
      seriesIds: [...this.buffers.keys()],
      markers: [...this.markers],
      droppedSamples: this.droppedSamples,
      status: this.status,
      stoppedReason: this.stoppedReason,
      capReached: this.capReached,
      ringOverwrite: this.ringOverwrite,
    };
  }

  isRecording(): boolean {
    return this.status === 'recording' || this.status === 'paused';
  }

  sampleCount(): number {
    return this.samplesTaken;
  }

  memoryBytes(): number {
    let bytes = 0;
    for (const buf of this.buffers.values()) {
      bytes += buf.t.byteLength + buf.v.byteLength + (buf.u?.byteLength ?? 0);
    }
    return bytes;
  }

  seriesList(): readonly SeriesData[] {
    return [...this.buffers.values()].map((buf) => this.snapshotBuffer(buf));
  }

  series(probeId: string): SeriesData | null {
    const buf = this.buffers.get(probeId);
    return buf ? this.snapshotBuffer(buf) : null;
  }

  private snapshotBuffer(buf: SeriesBuffer): SeriesData {
    const t = new Float64Array(buf.count);
    const v = new Float64Array(buf.count);
    const u = buf.u ? new Float64Array(buf.count) : null;
    const start = (buf.head - buf.count + buf.t.length) % buf.t.length;
    const gaps: [number, number][] = [];
    let runStart = -1;
    for (let i = 0; i < buf.count; i += 1) {
      const idx = (start + i) % buf.t.length;
      t[i] = buf.t[idx]!;
      v[i] = buf.v[idx]!;
      if (u && buf.u) u[i] = buf.u[idx]!;
      if (Number.isNaN(v[i]!)) {
        if (runStart < 0) runStart = i;
      } else if (runStart >= 0) {
        gaps.push([runStart, i - 1]);
        runStart = -1;
      }
    }
    if (runStart >= 0) gaps.push([runStart, buf.count - 1]);
    return {
      id: buf.probe.id,
      probeId: buf.probe.id,
      label: buf.label,
      quantity: buf.quantity,
      targetId: buf.probe.targetId,
      unit: buf.unit,
      dimension: buf.dimension,
      t,
      v,
      uncertainty: u,
      gaps,
      samplePeriod: this.samplePeriod,
      effectivePeriod: this.effectivePeriod,
      source: 'recorded',
      colorToken: buf.probe.colorToken,
    };
  }

  hash(): string {
    const vals: number[] = [this.samplesTaken, this.markers.length, this.droppedSamples];
    for (const buf of this.buffers.values()) {
      vals.push(buf.count);
      const start = (buf.head - buf.count + buf.t.length) % buf.t.length;
      for (let i = 0; i < buf.count; i += 1) {
        const idx = (start + i) % buf.t.length;
        vals.push(buf.t[idx]!, Number.isNaN(buf.v[idx]!) ? Number.NaN : buf.v[idx]!);
      }
    }
    return hashState(vals, this.samplesTaken);
  }
}

export const QUANTITY_TARGET_KINDS: readonly TargetKind[] = [
  'body',
  'orbit-body',
  'circuit',
  'system',
  'field',
  'fluid',
  'wave',
];
