import { create } from 'zustand';
import { DATA_CONFIG, type FitModelId } from '../config/data';
import {
  computeStats,
  derivativeCentral,
  fitSeries,
  integralTrapezoid,
  multiplyDimensions,
  savgolSmooth,
  smoothMovingAverage,
  type FitResult,
  type Stats,
} from '../data/analysis';
import { getQuantity, type Dimension } from '../data/quantities';
import type { ProbeDef, RecordingSession, SeriesData } from '../data/recorder';
import type { DataGraphLayoutIR } from '../sim/ir';
import type { SceneDocument } from '../sim/ir';
import type {
  DataChunkPayload,
  DataProbePayload,
  DataScenePayload,
  DataTargetPayload,
  WorkerDataPayload,
} from '../sim/protocol';

export const DATA_PERSIST_KEY = 'physia.data.v1';

export interface PersistedDataV1 {
  readonly schema: 1;
  readonly byLab: Readonly<
    Record<
      string,
      {
        readonly probes: readonly ProbeDef[];
        readonly graphLayout: DataGraphLayoutIR;
      }
    >
  >;
}

export interface ProbeInput {
  readonly targetId: string;
  readonly quantity: string;
  readonly label?: string;
  readonly colorToken?: string;
  readonly uncertainty?: number;
}

interface RecordedBuffer {
  readonly probeId: string;
  label: string;
  quantity: string;
  targetId: string;
  unit: string;
  dimension: Dimension;
  colorToken: string;
  uncertainty: number | undefined;
  t: Float64Array;
  v: Float64Array;
  u: Float64Array | null;
  len: number;
  gaps: [number, number][];
  inGap: boolean;
}

const buffers = new Map<string, RecordedBuffer>();
let archiveCounter = 0;
let derivedCounter = 0;

export const DEFAULT_GRAPH_LAYOUT: DataGraphLayoutIR = {
  dock: 'floating',
  collapsed: false,
  xMode: 'time',
};

function loadPersistedAll(): PersistedDataV1 {
  try {
    if (typeof localStorage === 'undefined') return { schema: 1, byLab: {} };
    const raw = localStorage.getItem(DATA_PERSIST_KEY);
    if (!raw) return { schema: 1, byLab: {} };
    const parsed = JSON.parse(raw) as Partial<PersistedDataV1>;
    if (parsed.schema !== 1 || typeof parsed.byLab !== 'object' || parsed.byLab === null) {
      return { schema: 1, byLab: {} };
    }
    return parsed as PersistedDataV1;
  } catch {
    return { schema: 1, byLab: {} };
  }
}

export function persistedDataForLab(lab: string): {
  readonly probes: readonly ProbeDef[];
  readonly graphLayout: DataGraphLayoutIR;
} | null {
  const all = loadPersistedAll();
  const entry = all.byLab[lab];
  if (!entry) return null;
  return {
    probes: Array.isArray(entry.probes) ? entry.probes : [],
    graphLayout: {
      ...DEFAULT_GRAPH_LAYOUT,
      ...(entry.graphLayout ?? {}),
    },
  };
}

function savePersistedData(
  lab: string,
  probes: readonly ProbeDef[],
  graphLayout: DataGraphLayoutIR,
): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const all = loadPersistedAll();
    const next: PersistedDataV1 = {
      schema: 1,
      byLab: { ...all.byLab, [lab]: { probes: [...probes], graphLayout } },
    };
    localStorage.setItem(DATA_PERSIST_KEY, JSON.stringify(next));
  } catch {
    // Storage may be full or unavailable; the in-memory session still works.
  }
}

function isQuantityLabelKey(label: string): boolean {
  return label.startsWith('data.q.');
}

function nextColorToken(index: number): string {
  const palette = DATA_CONFIG.graph.palette;
  return palette[index % palette.length]!;
}

function snapshotBuffer(buf: RecordedBuffer, session: RecordingSession | null): SeriesData {
  return {
    id: buf.probeId,
    probeId: buf.probeId,
    label: buf.label,
    quantity: buf.quantity,
    targetId: buf.targetId,
    unit: buf.unit,
    dimension: buf.dimension,
    t: buf.t.subarray(0, buf.len),
    v: buf.v.subarray(0, buf.len),
    uncertainty: buf.u ? buf.u.subarray(0, buf.len) : null,
    gaps: [...buf.gaps],
    samplePeriod: session?.samplePeriod ?? DATA_CONFIG.sampling.defaultPeriodSec,
    effectivePeriod: session?.effectivePeriod ?? DATA_CONFIG.sampling.defaultPeriodSec,
    source: 'recorded',
    colorToken: buf.colorToken,
  };
}

function ensureBuffer(probe: ProbeDef): RecordedBuffer | null {
  const existing = buffers.get(probe.id);
  if (existing) return existing;
  const def = getQuantity(probe.quantity);
  if (!def) return null;
  const capacity = Math.min(64, DATA_CONFIG.sampling.maxSamplePeriods);
  const buf: RecordedBuffer = {
    probeId: probe.id,
    label: probe.label?.trim() || def.labelKey,
    quantity: probe.quantity,
    targetId: probe.targetId,
    unit: def.unit,
    dimension: def.dimension,
    colorToken: probe.colorToken,
    uncertainty: probe.uncertainty,
    t: new Float64Array(capacity),
    v: new Float64Array(capacity),
    u: probe.uncertainty !== undefined ? new Float64Array(capacity) : null,
    len: 0,
    gaps: [],
    inGap: false,
  };
  buffers.set(probe.id, buf);
  return buf;
}

function growBuffer(buf: RecordedBuffer, needed: number): void {
  if (needed <= buf.t.length) return;
  let next = Math.max(64, buf.t.length);
  while (next < needed) next *= 2;
  next = Math.min(next, DATA_CONFIG.sampling.maxSamplePeriods);
  const t = new Float64Array(next);
  const v = new Float64Array(next);
  t.set(buf.t.subarray(0, buf.len));
  v.set(buf.v.subarray(0, buf.len));
  (buf as { t: Float64Array }).t = t;
  (buf as { v: Float64Array }).v = v;
  if (buf.u) {
    const u = new Float64Array(next);
    u.set(buf.u.subarray(0, buf.len));
    (buf as { u: Float64Array | null }).u = u;
  }
}

function appendRow(
  buf: RecordedBuffer,
  t: Float64Array,
  v: Float64Array,
  u: Float64Array | null,
): void {
  const n = t.length;
  if (n === 0) return;
  growBuffer(buf, buf.len + n);
  const start = buf.len;
  buf.t.set(t, start);
  buf.v.set(v, start);
  if (buf.u && u) buf.u.set(u, start);
  else if (buf.u && !u) buf.u.fill(0, start, start + n);
  for (let i = 0; i < n; i += 1) {
    const idx = start + i;
    const value = v[i]!;
    if (!Number.isFinite(value)) {
      if (!buf.inGap) {
        buf.gaps.push([idx, idx]);
        buf.inGap = true;
      } else {
        buf.gaps[buf.gaps.length - 1]![1] = idx;
      }
    } else {
      buf.inGap = false;
    }
  }
  buf.len = start + n;
}

function snapshotAllBuffers(
  probes: readonly ProbeDef[],
  session: RecordingSession | null,
  extras: readonly SeriesData[],
): SeriesData[] {
  const out: SeriesData[] = [];
  for (const probe of probes) {
    const buf = buffers.get(probe.id);
    if (buf) out.push(snapshotBuffer(buf, session));
    else {
      const def = getQuantity(probe.quantity);
      if (!def) continue;
      out.push({
        id: probe.id,
        probeId: probe.id,
        label: probe.label?.trim() || def.labelKey,
        quantity: probe.quantity,
        targetId: probe.targetId,
        unit: def.unit,
        dimension: def.dimension,
        t: new Float64Array(0),
        v: new Float64Array(0),
        uncertainty: null,
        gaps: [],
        samplePeriod: session?.samplePeriod ?? DATA_CONFIG.sampling.defaultPeriodSec,
        effectivePeriod: session?.effectivePeriod ?? DATA_CONFIG.sampling.defaultPeriodSec,
        source: 'recorded',
        colorToken: probe.colorToken,
      });
    }
  }
  out.push(...extras);
  return out;
}

function snapshotToExtra(buf: RecordedBuffer, session: RecordingSession | null): SeriesData {
  archiveCounter += 1;
  const snap = snapshotBuffer(buf, session);
  const copyT = new Float64Array(snap.t);
  const copyV = new Float64Array(snap.v);
  const copyU = snap.uncertainty ? new Float64Array(snap.uncertainty) : null;
  return {
    ...snap,
    id: `${snap.probeId}-archived-${archiveCounter}`,
    probeId: `${snap.probeId}-archived-${archiveCounter}`,
    label: `${snap.label} [archived]`,
    t: copyT,
    v: copyV,
    uncertainty: copyU,
  };
}

function applyChunks(chunks: readonly DataChunkPayload[], probes: readonly ProbeDef[]): void {
  for (const chunk of chunks) {
    for (const row of chunk.series) {
      const probe = probes.find((p) => p.id === row.probeId);
      if (!probe) continue;
      const buf = ensureBuffer(probe);
      if (!buf) continue;
      appendRow(buf, row.t, row.v, row.u);
    }
  }
}

export function seriesFromId(seriesList: readonly SeriesData[], id: string): SeriesData | null {
  return seriesList.find((s) => s.id === id) ?? null;
}

export function statsForSeries(series: SeriesData, range?: readonly [number, number]): Stats {
  let t = series.t;
  let v = series.v;
  if (range) {
    const ts: number[] = [];
    const vs: number[] = [];
    for (let i = 0; i < series.t.length; i += 1) {
      const ti = series.t[i]!;
      if (ti < range[0] || ti > range[1]) continue;
      if (!Number.isFinite(ti) || !Number.isFinite(series.v[i]!)) continue;
      ts.push(ti);
      vs.push(series.v[i]!);
    }
    t = Float64Array.from(ts);
    v = Float64Array.from(vs);
  }
  void t;
  return computeStats(Array.from(v));
}

export interface DataSource {
  setDataListener(listener: ((payload: WorkerDataPayload) => void) | null): void;
  configureData(
    probes: readonly DataProbePayload[],
    options?: {
      readonly samplePeriodSec?: number;
      readonly capSamples?: number;
      readonly ringOverwrite?: boolean;
      readonly thresholds?: Readonly<Record<string, number>>;
    },
  ): void;
  startData(): void;
  pauseData(): void;
  resumeData(): void;
  stopData(reason?: string): void;
  markData(kind: string, label: string): void;
  requestData(): void;
  requestInstrument?(targetId: string | null): void;
  getDocument(): Promise<SceneDocument | null>;
  pick?(
    origin: readonly [number, number, number],
    direction: readonly [number, number, number],
    maxDistance?: number,
  ): Promise<{
    readonly entityId: string;
    readonly point: readonly [number, number, number];
  } | null>;
}

export interface DataStoreState {
  readonly probes: ProbeDef[];
  readonly simTime: number;
  readonly instrument: Readonly<Record<string, number | null>>;
  readonly instrumentTarget: string | null;
  readonly targets: readonly DataTargetPayload[];
  readonly live: Readonly<Record<string, number | null>>;
  readonly session: RecordingSession | null;
  readonly series: readonly SeriesData[];
  readonly extras: readonly SeriesData[];
  readonly scene: DataScenePayload | null;
  readonly samplePeriodSec: number;
  readonly capSamples: number;
  readonly ringOverwrite: boolean;
  readonly thresholds: Readonly<Record<string, number>>;
  readonly fits: Readonly<Record<string, FitResult>>;
  readonly graphLayout: DataGraphLayoutIR;
  readonly version: number;
  readonly activeProbeId: string | null;
  readonly lab: string;

  applyPayload(payload: WorkerDataPayload): void;
  setInstrumentTarget(targetId: string | null): void;
  resetAll(): void;
  restoreForLab(lab: string): void;
  setLab(lab: string): void;
  addProbe(input: ProbeInput): ProbeDef | null;
  updateProbe(id: string, patch: Partial<Omit<ProbeDef, 'id' | 'targetId' | 'quantity'>>): void;
  removeProbe(id: string): void;
  setSamplePeriod(sec: number): void;
  setCapSamples(cap: number): void;
  setThreshold(probeId: string, value: number | null): void;
  startRecording(mode: 'replace' | 'archive'): void;
  pauseRecording(): void;
  resumeRecording(): void;
  stopRecording(): void;
  markFlag(label: string): void;
  archiveRecorded(): void;
  clearRecorded(): void;
  addExtraSeries(series: SeriesData): void;
  addDerivedSeries(
    seriesId: string,
    method: 'derivative' | 'integral' | 'movingAverage' | 'savgol',
    params?: Readonly<Record<string, number>>,
  ): void;
  removeExtraSeries(id: string): void;
  setFit(seriesId: string, model: FitModelId): void;
  clearFit(seriesId: string): void;
  setActiveProbe(id: string | null): void;
  setGraphLayout(patch: Partial<DataGraphLayoutIR>): void;
  setProbeLabel(id: string, label: string): void;
  setProbeColor(id: string, colorToken: string): void;
  setProbeUncertainty(id: string, uncertainty: number | undefined): void;
}

function configureWith(probes: readonly ProbeDef[], state: DataStoreState): void {
  const client = getClient();
  if (client) {
    client.configureData(probes as readonly DataProbePayload[], {
      samplePeriodSec: state.samplePeriodSec,
      capSamples: state.capSamples,
      ringOverwrite: state.ringOverwrite,
      thresholds: state.thresholds,
    });
  }
}

let clientRef: DataSource | null = null;

export function bindDataClient(client: DataSource | null): void {
  clientRef = client;
}

export function getClient(): DataSource | null {
  return clientRef;
}

export const useDataStore = create<DataStoreState>((set, get) => ({
  probes: [],
  simTime: 0,
  instrument: {},
  instrumentTarget: null,
  targets: [],
  live: {},
  session: null,
  series: [],
  extras: [],
  scene: null,
  samplePeriodSec: DATA_CONFIG.sampling.defaultPeriodSec,
  capSamples: DATA_CONFIG.sampling.maxSamplePeriods,
  ringOverwrite: false,
  thresholds: {},
  fits: {},
  graphLayout: DEFAULT_GRAPH_LAYOUT,
  version: 0,
  activeProbeId: null,
  lab: 'mechanics',

  applyPayload(payload) {
    set((state) => {
      const probes: ProbeDef[] = payload.probes.map((p) => ({
        id: p.id,
        targetId: p.targetId,
        quantity: p.quantity,
        colorToken: p.colorToken,
        ...(p.label !== undefined ? { label: p.label } : {}),
        ...(p.uncertainty !== undefined ? { uncertainty: p.uncertainty } : {}),
      }));
      const prevSession = state.session;
      const session = payload.session as RecordingSession;
      const newSession = prevSession === null || prevSession.id !== session.id;
      const freshStart =
        newSession &&
        (session.status === 'recording' || session.status === 'paused') &&
        (prevSession === null ||
          prevSession.status === 'idle' ||
          prevSession.status === 'stopped') &&
        !session.markers.some((m) => m.kind === 'worker-restart');
      if (payload.reset || freshStart) {
        buffers.clear();
        for (const probe of probes) {
          ensureBuffer(probe);
        }
      }
      for (const probe of probes) {
        ensureBuffer(probe);
      }
      applyChunks(payload.chunks, probes);
      // remove buffers for probes no longer configured unless archived by caller
      const series = snapshotAllBuffers(probes, session, state.extras);
      const scene = payload.scene;
      return {
        probes,
        targets: payload.targets,
        live: payload.live,
        session,
        scene,
        simTime: payload.simTime,
        instrument: payload.instrument ?? {},
        samplePeriodSec: payload.options.samplePeriodSec,
        capSamples: payload.options.capSamples,
        ringOverwrite: payload.options.ringOverwrite,
        thresholds: payload.options.thresholds,
        series,
        lab: scene.lab,
        version: state.version + 1,
      };
    });
  },

  setInstrumentTarget(targetId) {
    set({ instrumentTarget: targetId });
    clientRef?.requestInstrument?.(targetId);
  },

  resetAll() {
    buffers.clear();
    archiveCounter = 0;
    derivedCounter = 0;
    set({
      probes: [],
      targets: [],
      live: {},
      instrument: {},
      instrumentTarget: null,
      simTime: 0,
      session: null,
      series: [],
      extras: [],
      scene: null,
      fits: {},
      thresholds: {},
      activeProbeId: null,
      version: get().version + 1,
      samplePeriodSec: DATA_CONFIG.sampling.defaultPeriodSec,
      capSamples: DATA_CONFIG.sampling.maxSamplePeriods,
    });
  },

  setLab(lab) {
    set({ lab });
  },

  restoreForLab(lab) {
    const saved = persistedDataForLab(lab);
    if (!saved) return;
    const state = get();
    const probes: ProbeDef[] = [...saved.probes];
    set({
      graphLayout: saved.graphLayout,
      probes: probes.length > 0 ? probes : state.probes,
      version: state.version + 1,
    });
    if (probes.length > 0) {
      for (const probe of probes) ensureBuffer(probe);
      const next = get();
      configureWith(probes, next);
      set({ series: snapshotAllBuffers(probes, next.session, next.extras) });
    }
  },

  addProbe(input) {
    const state = get();
    const def = getQuantity(input.quantity);
    if (!def) return null;
    if (state.probes.length >= DATA_CONFIG.quantities.maxProbes) return null;
    const baseLabel = input.label?.trim() || def.labelKey;
    let label = baseLabel;
    const sameTargetQuantity = state.probes.filter(
      (p) => p.targetId === input.targetId && p.quantity === input.quantity,
    );
    if (sameTargetQuantity.length > 0) {
      let suffix = 2;
      const existingLabels = new Set(state.probes.map((p) => p.label ?? ''));
      const existingKeys = new Set(sameTargetQuantity.map((p) => p.label?.trim() || def.labelKey));
      while (existingKeys.has(label) || existingLabels.has(label)) {
        label = `${baseLabel} (${suffix})`;
        suffix += 1;
      }
    }
    const id = `probe-${input.quantity.replace(/[^a-z0-9]+/gi, '-')}-${state.probes.length + 1}-${Math.round(get().version)}`;
    const probe: ProbeDef = {
      id,
      targetId: input.targetId,
      quantity: input.quantity,
      colorToken: input.colorToken ?? nextColorToken(state.probes.length),
      ...(input.label?.trim() || sameTargetQuantity.length > 0 ? { label } : {}),
      ...(input.uncertainty !== undefined ? { uncertainty: input.uncertainty } : {}),
    };
    const probes = [...state.probes, probe];
    ensureBuffer(probe);
    set({
      probes,
      activeProbeId: id,
      series: snapshotAllBuffers(probes, state.session, state.extras),
      version: state.version + 1,
    });
    const next = get();
    configureWith(probes, next);
    if (next.scene) savePersistedData(next.scene.lab, probes, next.graphLayout);
    return probe;
  },

  updateProbe(id, patch) {
    const state = get();
    const probes = state.probes.map((p) => (p.id === id ? { ...p, ...patch } : p));
    const buf = buffers.get(id);
    if (buf && patch.label !== undefined) {
      const def = getQuantity(buf.quantity);
      buf.label = patch.label.trim() || def?.labelKey || buf.label;
    }
    set({
      probes,
      series: snapshotAllBuffers(probes, state.session, state.extras),
      version: state.version + 1,
    });
    const next = get();
    configureWith(probes, next);
    if (next.scene) savePersistedData(next.scene.lab, probes, next.graphLayout);
  },

  setProbeLabel(id, label) {
    get().updateProbe(id, { ...(label.trim() ? { label } : {}) });
    if (!label.trim()) {
      const state = get();
      const probes = state.probes.map((p) => {
        if (p.id !== id) return p;
        const { label: _omit, ...rest } = p;
        return rest;
      });
      set({
        probes,
        series: snapshotAllBuffers(probes, state.session, state.extras),
        version: state.version + 1,
      });
      configureWith(probes, get());
    }
  },

  setProbeColor(id, colorToken) {
    get().updateProbe(id, { colorToken });
  },

  setProbeUncertainty(id, uncertainty) {
    get().updateProbe(id, uncertainty !== undefined ? { uncertainty } : {});
  },

  removeProbe(id) {
    const state = get();
    const probe = state.probes.find((p) => p.id === id);
    if (!probe) return;
    const buf = buffers.get(id);
    let extras = [...state.extras];
    if (buf && buf.len > 0) {
      extras = [...extras, snapshotToExtra(buf, state.session)];
    }
    buffers.delete(id);
    const probes = state.probes.filter((p) => p.id !== id);
    if (
      state.session &&
      (state.session.status === 'recording' || state.session.status === 'paused')
    ) {
      clientRef?.markData('probe-removed', `${probe.quantity} @ ${probe.targetId} removed`);
    }
    set({
      probes,
      extras,
      activeProbeId: state.activeProbeId === id ? null : state.activeProbeId,
      series: snapshotAllBuffers(probes, state.session, extras),
      version: state.version + 1,
    });
    const next = get();
    configureWith(probes, next);
    if (next.scene) savePersistedData(next.scene.lab, probes, next.graphLayout);
  },

  setSamplePeriod(sec) {
    const state = get();
    set({ samplePeriodSec: sec, version: state.version + 1 });
    configureWith(state.probes, get());
  },

  setCapSamples(cap) {
    const state = get();
    set({ capSamples: cap, version: state.version + 1 });
    configureWith(state.probes, get());
  },

  setThreshold(probeId, value) {
    const state = get();
    const thresholds = { ...state.thresholds };
    if (value === null || !Number.isFinite(value)) delete thresholds[probeId];
    else thresholds[probeId] = value;
    set({ thresholds, version: state.version + 1 });
    configureWith(state.probes, get());
  },

  startRecording(mode) {
    const state = get();
    if (state.probes.length === 0) return;
    if (mode === 'archive') {
      get().archiveRecorded();
    } else {
      buffers.clear();
      for (const probe of get().probes) ensureBuffer(probe);
    }
    const next = get();
    set({
      series: snapshotAllBuffers(next.probes, next.session, next.extras),
      version: next.version + 1,
    });
    const client = clientRef;
    if (client) {
      client.configureData(next.probes as readonly DataProbePayload[], {
        samplePeriodSec: next.samplePeriodSec,
        capSamples: next.capSamples,
        ringOverwrite: next.ringOverwrite,
        thresholds: next.thresholds,
      });
      client.startData();
    }
  },

  pauseRecording() {
    clientRef?.pauseData();
  },

  resumeRecording() {
    clientRef?.resumeData();
  },

  stopRecording() {
    clientRef?.stopData('user');
  },

  markFlag(label) {
    clientRef?.markData('flag', label);
  },

  archiveRecorded() {
    const state = get();
    const extras = [...state.extras];
    for (const probe of state.probes) {
      const buf = buffers.get(probe.id);
      if (buf && buf.len > 0) {
        extras.push(snapshotToExtra(buf, state.session));
      }
    }
    buffers.clear();
    for (const probe of state.probes) ensureBuffer(probe);
    set({
      extras,
      series: snapshotAllBuffers(state.probes, state.session, extras),
      version: state.version + 1,
    });
  },

  clearRecorded() {
    const state = get();
    if (
      state.session &&
      (state.session.status === 'recording' || state.session.status === 'paused')
    ) {
      clientRef?.stopData('cleared');
    }
    buffers.clear();
    const probes = state.probes;
    for (const probe of probes) ensureBuffer(probe);
    set({
      session: state.session
        ? { ...state.session, status: 'idle', markers: [], stoppedReason: null, capReached: false }
        : null,
      fits: {},
      series: snapshotAllBuffers(probes, state.session, state.extras),
      version: state.version + 1,
    });
    configureWith(probes, get());
  },

  addExtraSeries(series) {
    const state = get();
    const extras = [...state.extras, series];
    set({
      extras,
      series: snapshotAllBuffers(state.probes, state.session, extras),
      version: state.version + 1,
    });
  },

  addDerivedSeries(seriesId, method, params) {
    const state = get();
    const base = seriesFromId(state.series, seriesId);
    if (!base) return;
    const t = Array.from(base.t);
    const v = Array.from(base.v);
    let values: Float64Array;
    let unit = base.unit;
    let dimension = base.dimension;
    let labelSuffix: string = method;
    let derivedParams: Record<string, number | string> = { ...(params ?? {}) };
    if (method === 'derivative') {
      const d = derivativeCentral(t, v);
      values = Float64Array.from(d.v);
      unit = `${base.unit}/s`;
      dimension = multiplyDimensions(base.dimension, [0, -1, 0, 0, 0]);
      labelSuffix = 'derivative (central difference)';
    } else if (method === 'integral') {
      const integ = integralTrapezoid(t, v);
      values = Float64Array.from(integ.v);
      unit = `${base.unit}*s`;
      dimension = multiplyDimensions(base.dimension, [0, 1, 0, 0, 0]);
      labelSuffix = 'integral (trapezoid)';
      derivedParams = { ...derivedParams, c0: 0 };
    } else if (method === 'savgol') {
      const window = Math.max(5, Math.round(params?.window ?? 7));
      const poly = Math.max(2, Math.round(params?.polyOrder ?? 2));
      values = Float64Array.from(savgolSmooth(v, window, poly));
      labelSuffix = `smoothed (Savitzky–Golay w=${window}, p=${poly})`;
      derivedParams = { window, polyOrder: poly };
    } else {
      const window = Math.max(1, Math.round(params?.window ?? 5));
      values = Float64Array.from(smoothMovingAverage(v, window));
      labelSuffix = `smoothed (moving average w=${window})`;
      derivedParams = { window };
    }
    derivedCounter += 1;
    const id = `derived-${method}-${derivedCounter}`;
    const series: SeriesData = {
      id,
      probeId: id,
      label: `${base.label} · ${labelSuffix}`,
      quantity: base.quantity,
      targetId: base.targetId,
      unit,
      dimension,
      t: Float64Array.from(base.t),
      v: values,
      uncertainty: null,
      gaps: [...base.gaps],
      samplePeriod: base.samplePeriod,
      effectivePeriod: base.effectivePeriod,
      source: 'derived',
      colorToken:
        DATA_CONFIG.graph.palette[(state.extras.length + 1) % DATA_CONFIG.graph.palette.length]!,
      derivedFrom: { seriesId: base.id, method, params: derivedParams },
    };
    get().addExtraSeries(series);
  },

  removeExtraSeries(id) {
    const state = get();
    const extras = state.extras.filter((s) => s.id !== id);
    const fits = { ...state.fits };
    delete fits[id];
    set({
      extras,
      fits,
      series: snapshotAllBuffers(state.probes, state.session, extras),
      version: state.version + 1,
    });
  },

  setFit(seriesId, model) {
    const state = get();
    const series = seriesFromId(state.series, seriesId);
    if (!series) return;
    const xs: number[] = [];
    const ys: number[] = [];
    for (let i = 0; i < series.t.length; i += 1) {
      const x = series.t[i]!;
      const y = series.v[i]!;
      if (Number.isFinite(x) && Number.isFinite(y)) {
        xs.push(x);
        ys.push(y);
      }
    }
    const fit = fitSeries(model, {
      t: Float64Array.from(xs),
      v: Float64Array.from(ys),
    });
    set({
      fits: { ...state.fits, [seriesId]: fit },
      version: state.version + 1,
    });
  },

  clearFit(seriesId) {
    const state = get();
    const fits = { ...state.fits };
    delete fits[seriesId];
    set({ fits, version: state.version + 1 });
  },

  setActiveProbe(id) {
    set({ activeProbeId: id });
  },

  setGraphLayout(patch) {
    const state = get();
    const graphLayout = { ...state.graphLayout, ...patch };
    set({ graphLayout, version: state.version + 1 });
    if (state.scene) savePersistedData(state.scene.lab, state.probes, graphLayout);
  },
}));

export { isQuantityLabelKey };
