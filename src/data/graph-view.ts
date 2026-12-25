import { DATA_CONFIG } from '../config/data';
import type { SeriesData } from './recorder';

export interface GraphView {
  readonly xMin: number;
  readonly xMax: number;
  readonly yMin: number;
  readonly yMax: number;
  readonly clippedX: number;
  readonly clippedY: number;
}

export interface PlotPoint {
  readonly x: number;
  readonly y: number;
  readonly index: number;
}

export interface CursorValue {
  readonly seriesId: string;
  readonly value: number | null;
  readonly t: number | null;
  readonly interpolated: boolean;
}

export interface GraphSummary {
  readonly n: number;
  readonly start: number;
  readonly end: number;
  readonly min: number;
  readonly max: number;
  readonly minT: number | null;
  readonly maxT: number | null;
  readonly rising: boolean;
}

export function logTicks(min: number, max: number, maxTicks = 8): number[] {
  if (!(max > min) || !(min > 0) || !Number.isFinite(min) || !Number.isFinite(max)) return [];
  const startExp = Math.floor(Math.log10(min));
  const endExp = Math.ceil(Math.log10(max));
  const span = Math.max(1, endExp - startExp);
  const step = Math.max(1, Math.ceil(span / Math.max(2, maxTicks)));
  const ticks: number[] = [];
  for (let e = startExp; e <= endExp; e += step) {
    const value = 10 ** e;
    if (value >= min * (1 - 1e-9) && value <= max * (1 + 1e-9)) {
      ticks.push(value);
    }
  }
  if (ticks.length === 0) ticks.push(min, max);
  return ticks;
}

export function scaleAxis(value: number, min: number, max: number, log: boolean): number | null {
  if (!Number.isFinite(value)) return null;
  if (log) {
    if (value <= 0 || min <= 0 || max <= 0 || !(max > min)) return null;
    return (Math.log10(value) - Math.log10(min)) / (Math.log10(max) - Math.log10(min));
  }
  if (!(max > min)) return 0.5;
  return (value - min) / (max - min);
}

export function invertAxis(fraction: number, min: number, max: number, log: boolean): number {
  if (log) {
    if (min <= 0 || max <= 0 || !(max > min)) return min;
    return 10 ** (Math.log10(min) + fraction * (Math.log10(max) - Math.log10(min)));
  }
  return min + fraction * (max - min);
}

export function clampView(view: GraphView): GraphView {
  const xMin = Math.min(view.xMin, view.xMax);
  const xMax = Math.max(view.xMin, view.xMax);
  const yMin = Math.min(view.yMin, view.yMax);
  const yMax = Math.max(view.yMin, view.yMax);
  return {
    ...view,
    xMin,
    xMax: xMax === xMin ? xMin + 1 : xMax,
    yMin,
    yMax: yMax === yMin ? yMin + 1 : yMax,
  };
}

export function autoView(
  seriesList: readonly SeriesData[],
  options: {
    readonly logX?: boolean;
    readonly logY?: boolean;
    readonly xy?: boolean;
    readonly xSeriesId?: string;
  } = {},
): GraphView {
  let xMin = Infinity;
  let xMax = -Infinity;
  let yMin = Infinity;
  let yMax = -Infinity;
  let clippedX = 0;
  let clippedY = 0;
  for (const s of seriesList) {
    const len = Math.min(s.t.length, s.v.length);
    for (let i = 0; i < len; i += 1) {
      const xRaw =
        options.xy && options.xSeriesId
          ? (seriesList.find((cand) => cand.id === options.xSeriesId)?.v[i] ?? Number.NaN)
          : s.t[i]!;
      const yRaw = s.v[i]!;
      if (!Number.isFinite(xRaw) || !Number.isFinite(yRaw)) continue;
      if (options.logX && xRaw <= 0) {
        clippedX += 1;
        continue;
      }
      if (options.logY && yRaw <= 0) {
        clippedY += 1;
        continue;
      }
      if (xRaw < xMin) xMin = xRaw;
      if (xRaw > xMax) xMax = xRaw;
      if (yRaw < yMin) yMin = yRaw;
      if (yRaw > yMax) yMax = yRaw;
    }
  }
  if (!Number.isFinite(xMin) || !Number.isFinite(xMax)) {
    xMin = 0;
    xMax = 1;
  }
  if (!Number.isFinite(yMin) || !Number.isFinite(yMax)) {
    yMin = 0;
    yMax = 1;
  }
  const padFraction = DATA_CONFIG.graph.axisPadFraction;
  const xPad = xMax === xMin ? Math.abs(xMin) * 0.1 || 1 : (xMax - xMin) * padFraction;
  const yPad = yMax === yMin ? Math.abs(yMin) * 0.1 || 1 : (yMax - yMin) * padFraction;
  let paddedXMin = xMin - xPad;
  let paddedXMax = xMax + xPad;
  let paddedYMin = yMin - yPad;
  let paddedYMax = yMax + yPad;
  if (options.logX) {
    paddedXMin = Math.max(xMin * 0.9, xMin / 1.1);
    paddedXMax = xMax * 1.1;
  }
  if (options.logY) {
    paddedYMin = Math.max(yMin * 0.9, yMin / 1.1);
    paddedYMax = yMax * 1.1;
  }
  return clampView({
    xMin: paddedXMin,
    xMax: paddedXMax,
    yMin: paddedYMin,
    yMax: paddedYMax,
    clippedX,
    clippedY,
  });
}

export function visibleSeriesRange(
  series: SeriesData,
  xMin: number,
  xMax: number,
): {
  readonly indices: number[];
  readonly minY: number;
  readonly maxY: number;
} {
  const indices: number[] = [];
  let minY = Infinity;
  let maxY = -Infinity;
  const n = Math.min(series.t.length, series.v.length);
  for (let i = 0; i < n; i += 1) {
    const t = series.t[i]!;
    const v = series.v[i]!;
    if (t < xMin || t > xMax || !Number.isFinite(v)) continue;
    indices.push(i);
    if (v < minY) minY = v;
    if (v > maxY) maxY = v;
  }
  return { indices, minY, maxY };
}

export function nearestSample(
  series: Pick<SeriesData, 't' | 'v'>,
  x: number,
): { readonly index: number; readonly t: number; readonly v: number } | null {
  const n = Math.min(series.t.length, series.v.length);
  if (n === 0) return null;
  let lo = 0;
  let hi = n - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (series.t[mid]! < x) lo = mid + 1;
    else hi = mid;
  }
  let best = lo;
  if (lo > 0 && Math.abs(series.t[lo - 1]! - x) <= Math.abs(series.t[lo]! - x)) best = lo - 1;
  const t = series.t[best]!;
  const v = series.v[best]!;
  return Number.isFinite(t) && Number.isFinite(v) ? { index: best, t, v } : null;
}

export function cursorValues(seriesList: readonly SeriesData[], x: number): readonly CursorValue[] {
  return seriesList.map((s) => {
    const found = nearestSample(s, x);
    if (!found) return { seriesId: s.id, value: null, t: null, interpolated: false };
    return {
      seriesId: s.id,
      value: found.v,
      t: found.t,
      interpolated: Math.abs(found.t - x) > (s.effectivePeriod || 1e-9) * 0.5,
    };
  });
}

export function graphSummary(series: Pick<SeriesData, 't' | 'v'>): GraphSummary {
  let n = 0;
  let start = Number.NaN;
  let end = Number.NaN;
  let min = Infinity;
  let max = -Infinity;
  let minT: number | null = null;
  let maxT: number | null = null;
  for (let i = 0; i < series.t.length; i += 1) {
    const t = series.t[i]!;
    const v = series.v[i]!;
    if (!Number.isFinite(t) || !Number.isFinite(v)) continue;
    if (n === 0) start = v;
    end = v;
    n += 1;
    if (v < min) {
      min = v;
      minT = t;
    }
    if (v > max) {
      max = v;
      maxT = t;
    }
  }
  return {
    n,
    start,
    end,
    min: n > 0 ? min : Number.NaN,
    max: n > 0 ? max : Number.NaN,
    minT,
    maxT,
    rising: n > 1 ? end >= start : true,
  };
}

export function selectionStatsRange(xStart: number, xEnd: number): readonly [number, number] {
  return xStart <= xEnd ? [xStart, xEnd] : [xEnd, xStart];
}
