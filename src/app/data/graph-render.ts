import { DATA_CONFIG } from '../../config/data';
import { niceTicks, type FitResult } from '../../data/analysis';
import { logTicks, scaleAxis } from '../../data/graph-view';
import type { SeriesData } from '../../data/recorder';

export interface PlotColors {
  readonly bg: string;
  readonly text: string;
  readonly muted: string;
  readonly grid: string;
  readonly axis: string;
  readonly surface: string;
}

export interface PlotOptions {
  readonly width: number;
  readonly height: number;
  readonly series: readonly SeriesData[];
  readonly fits: Readonly<Record<string, FitResult>>;
  readonly fitSeriesId: string | null;
  readonly showResiduals: boolean;
  readonly xyMode: boolean;
  readonly xSeriesId: string | null;
  readonly dualAxis: boolean;
  readonly logX: boolean;
  readonly logY: boolean;
  readonly colorBlind: boolean;
  readonly showErrors: boolean;
  readonly cursorX: number | null;
  readonly pinX: number | null;
  readonly selection: readonly [number, number] | null;
  readonly markers: readonly {
    readonly t: number;
    readonly kind: string;
    readonly label: string;
  }[];
  readonly colors: PlotColors;
  readonly xRange: readonly [number, number] | null;
  readonly selectedAxisRange: readonly [number, number] | null;
  readonly formatTick: (value: number, unit: string) => string;
  readonly revealFraction?: number;
}

export interface PlotLayout {
  readonly padL: number;
  readonly padR: number;
  readonly padT: number;
  readonly padB: number;
  readonly plotW: number;
  readonly plotH: number;
  readonly residualH: number;
}

export function plotLayout(
  width: number,
  height: number,
  residuals: boolean,
  padRight = 16,
): PlotLayout {
  const padL = 58;
  const padR = padRight;
  const padT = 14;
  const residualH = residuals ? 36 : 0;
  const padB = residuals ? 58 : 32;
  const plotW = Math.max(10, width - padL - padR);
  const plotH = Math.max(10, height - padT - padB);
  return { padL, padR, padT, padB, plotW, plotH, residualH };
}

function getPalette(colorBlind: boolean): readonly string[] {
  return colorBlind ? DATA_CONFIG.graph.colorBlindPalette : DATA_CONFIG.graph.palette;
}

export function seriesColor(series: SeriesData, index: number, colorBlind: boolean): string {
  const palette = getPalette(colorBlind);
  void series;
  return palette[index % palette.length]!;
}

function seriesDash(index: number): readonly number[] {
  return DATA_CONFIG.graph.dashPatterns[index % DATA_CONFIG.graph.dashPatterns.length]!;
}

interface SeriesDomain {
  readonly xMin: number;
  readonly xMax: number;
  readonly yMin: number;
  readonly yMax: number;
  readonly clippedX: number;
  readonly clippedY: number;
}

const seriesDomainCache = new WeakMap<
  Float64Array,
  WeakMap<Float64Array, Map<string, SeriesDomain>>
>();

function cachedSeriesDomain(series: SeriesData, logX: boolean, logY: boolean): SeriesDomain {
  let byV = seriesDomainCache.get(series.t);
  if (!byV) {
    byV = new WeakMap();
    seriesDomainCache.set(series.t, byV);
  }
  let map = byV.get(series.v);
  if (!map) {
    map = new Map();
    byV.set(series.v, map);
  }
  const key = `${logX ? 1 : 0}:${logY ? 1 : 0}`;
  const hit = map.get(key);
  if (hit) return hit;
  let xMin = Infinity;
  let xMax = -Infinity;
  let yMin = Infinity;
  let yMax = -Infinity;
  let clippedX = 0;
  let clippedY = 0;
  const n = Math.min(series.t.length, series.v.length);
  for (let i = 0; i < n; i += 1) {
    const x = series.t[i]!;
    const y = series.v[i]!;
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    if (logX && x <= 0) clippedX += 1;
    else {
      if (x < xMin) xMin = x;
      if (x > xMax) xMax = x;
    }
    if (logY && y <= 0) clippedY += 1;
    else {
      if (y < yMin) yMin = y;
      if (y > yMax) yMax = y;
    }
  }
  const result: SeriesDomain = { xMin, xMax, yMin, yMax, clippedX, clippedY };
  map.set(key, result);
  return result;
}

interface RasterBucket {
  readonly x: number;
  readonly minY: number;
  readonly maxY: number;
  readonly mid: number;
  readonly breakBefore: boolean;
}

const bucketCache = new WeakMap<Float64Array, WeakMap<Float64Array, Map<string, RasterBucket[]>>>();

interface RasterScratch {
  readonly canvas: HTMLCanvasElement;
  readonly ctx: CanvasRenderingContext2D;
  readonly image: ImageData;
  readonly buf: Uint32Array;
  readonly width: number;
  readonly height: number;
}

let rasterScratch: RasterScratch | null = null;

interface RasterStampEntry {
  readonly series: SeriesData;
  readonly t: Float64Array;
  readonly v: Float64Array;
  readonly tLen: number;
  readonly vLen: number;
  readonly min: number;
  readonly max: number;
  readonly log: boolean;
  readonly color: string;
  readonly dash: readonly number[];
}

interface RasterStamp {
  readonly width: number;
  readonly height: number;
  readonly scale: number;
  readonly xMin: number;
  readonly xMax: number;
  readonly logX: boolean;
  readonly logY: boolean;
  readonly padL: number;
  readonly padT: number;
  readonly plotW: number;
  readonly plotH: number;
  readonly entries: readonly RasterStampEntry[];
}

let lastRasterStamp: RasterStamp | null = null;

function sameRasterStamp(a: RasterStamp | null, b: RasterStamp): boolean {
  if (!a) return false;
  if (
    a.width !== b.width ||
    a.height !== b.height ||
    a.scale !== b.scale ||
    a.xMin !== b.xMin ||
    a.xMax !== b.xMax ||
    a.logX !== b.logX ||
    a.logY !== b.logY ||
    a.padL !== b.padL ||
    a.padT !== b.padT ||
    a.plotW !== b.plotW ||
    a.plotH !== b.plotH ||
    a.entries.length !== b.entries.length
  ) {
    return false;
  }
  for (let i = 0; i < a.entries.length; i += 1) {
    const x = a.entries[i]!;
    const y = b.entries[i]!;
    if (
      x.series !== y.series ||
      x.t !== y.t ||
      x.v !== y.v ||
      x.tLen !== y.tLen ||
      x.vLen !== y.vLen ||
      x.min !== y.min ||
      x.max !== y.max ||
      x.log !== y.log ||
      x.color !== y.color ||
      x.dash !== y.dash
    ) {
      return false;
    }
  }
  return true;
}

function getRasterScratch(width: number, height: number): RasterScratch | null {
  if (typeof document === 'undefined' || width <= 0 || height <= 0) return null;
  if (rasterScratch && rasterScratch.width === width && rasterScratch.height === height) {
    return rasterScratch;
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const image = ctx.createImageData(width, height);
  rasterScratch = {
    canvas,
    ctx,
    image,
    buf: new Uint32Array(image.data.buffer),
    width,
    height,
  };
  return rasterScratch;
}

function colorToUint32(color: string): number | null {
  const hex = color.trim();
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (m) {
    const value = parseInt(m[1]!, 16);
    const r = (value >> 16) & 0xff;
    const g = (value >> 8) & 0xff;
    const b = value & 0xff;
    return (0xff << 24) | (b << 16) | (g << 8) | r;
  }
  const short = /^#([0-9a-f]{3})$/i.exec(hex);
  if (short) {
    const v = short[1]!;
    const r = parseInt(v[0]! + v[0]!, 16);
    const g = parseInt(v[1]! + v[1]!, 16);
    const b = parseInt(v[2]! + v[2]!, 16);
    return (0xff << 24) | (b << 16) | (g << 8) | r;
  }
  return null;
}

function rasterStrokeSeries(
  scratch: RasterScratch,
  scale: number,
  series: SeriesData,
  xMin: number,
  xMax: number,
  logX: boolean,
  logY: boolean,
  yMin: number,
  yMax: number,
  yLog: boolean,
  padL: number,
  padT: number,
  plotW: number,
  plotH: number,
  color: string,
  dash: readonly number[],
): void {
  const packed = colorToUint32(color);
  if (packed === null) return;
  const { buf, width, height } = scratch;
  const padLDev = Math.round(padL * scale);
  const padTDev = Math.round(padT * scale);
  const plotWDev = Math.max(1, Math.round(plotW * scale));
  const plotHDev = Math.max(1, Math.round(plotH * scale));
  const left = padLDev;
  const right = Math.min(width - 1, padLDev + plotWDev - 1);
  const top = padTDev;
  const bottom = Math.min(height - 1, padTDev + plotHDev - 1);
  if (right < left || bottom < top) return;
  const lineWidth = scale <= 1 ? 2 : Math.max(2, Math.round(1.5 * scale));
  let dashMask: Uint8Array | null = null;
  if (dash.length > 0) {
    dashMask = new Uint8Array(width);
    let pos = 0;
    let idx = 0;
    let on = true;
    const pattern = dash.map((d) => Math.max(1, Math.round(d * scale)));
    for (let x = left; x <= right; x += 1) {
      dashMask[x] = on ? 1 : 0;
      pos += 1;
      if (pos >= (pattern[idx] ?? 1)) {
        pos = 0;
        idx = (idx + 1) % pattern.length;
        on = idx % 2 === 0;
      }
    }
  }
  const setPixel = (x: number, y: number) => {
    if (x < left || x > right || y < top || y > bottom) return;
    if (dashMask && dashMask[x] === 0) return;
    buf[y * width + x] = packed;
  };
  const drawVLine = (x: number, y0: number, y1: number) => {
    if (dashMask && dashMask[x] === 0) return;
    const a = Math.max(top, Math.min(y0, y1));
    const b = Math.min(bottom, Math.max(y0, y1));
    for (let k = 0; k < lineWidth; k += 1) {
      const xx = x + k;
      if (xx > right) break;
      if (dashMask && dashMask[xx] === 0) continue;
      let row = a * width + xx;
      for (let y = a; y <= b; y += 1) {
        buf[row] = packed;
        row += width;
      }
    }
  };
  const drawLine = (x0: number, y0: number, x1: number, y1: number) => {
    let x = x0;
    let y = y0;
    const dx = Math.abs(x1 - x0);
    const dy = Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1;
    const sy = y0 < y1 ? 1 : -1;
    let err = dx - dy;
    let guard = dx + dy + 2;
    for (;;) {
      setPixel(x, y);
      if (x === x1 && y === y1) break;
      const e2 = 2 * err;
      if (e2 > -dy) {
        err -= dy;
        x += sx;
      }
      if (e2 < dx) {
        err += dx;
        y += sy;
      }
      guard -= 1;
      if (guard <= 0) break;
    }
  };

  const key = `${xMin}|${xMax}|${logX ? 1 : 0}|${yMin}|${yMax}|${yLog ? 1 : 0}|${plotWDev}|${plotHDev}|${padLDev}|${padTDev}`;
  let byV = bucketCache.get(series.t);
  if (!byV) {
    byV = new WeakMap();
    bucketCache.set(series.t, byV);
  }
  let map = byV.get(series.v);
  if (!map) {
    map = new Map();
    byV.set(series.v, map);
  }
  let buckets = map.get(key);
  if (!buckets) {
    const list: RasterBucket[] = [];
    const n = Math.min(series.t.length, series.v.length);
    const linearXSpan = xMax - xMin;
    const invLinearX = linearXSpan > 0 ? 1 / linearXSpan : 0;
    const logXMin = Math.log10(Math.max(xMin, 1e-300));
    const logXSpan = Math.max(1e-12, Math.log10(Math.max(xMax, 1e-300)) - logXMin);
    const invLogX = 1 / logXSpan;
    const linearYSpan = yMax - yMin;
    const invLinearY = linearYSpan > 0 ? 1 / linearYSpan : 0;
    const logYMin = Math.log10(Math.max(yMin, 1e-300));
    const logYSpan = Math.max(1e-12, Math.log10(Math.max(yMax, 1e-300)) - logYMin);
    const invLogY = 1 / logYSpan;
    const maxStep = Math.max(series.effectivePeriod, series.samplePeriod) * 2.5 + 1e-9;
    let lastT = Number.NaN;
    let curX = -1;
    let curMin = 0;
    let curMax = 0;
    let pendingBreak = true;
    const flush = () => {
      if (curX < 0) return;
      list.push({
        x: curX,
        minY: curMin,
        maxY: curMax,
        mid: (curMin + curMax) / 2,
        breakBefore: pendingBreak,
      });
      pendingBreak = false;
      curX = -1;
    };
    for (let i = 0; i < n; i += 1) {
      const t = series.t[i]!;
      const v = series.v[i]!;
      const valid =
        Number.isFinite(t) && Number.isFinite(v) && (!logX || t > 0) && (!logY || v > 0);
      if (!valid) {
        flush();
        pendingBreak = true;
        lastT = Number.NaN;
        continue;
      }
      const xf = logX ? (Math.log10(t) - logXMin) * invLogX : (t - xMin) * invLinearX;
      if (xf < 0 || xf > 1) {
        flush();
        pendingBreak = true;
        lastT = t;
        continue;
      }
      const yf = logY ? (Math.log10(v) - logYMin) * invLogY : (v - yMin) * invLinearY;
      const xDev = left + Math.round(xf * plotWDev);
      const yDev = top + Math.round((1 - yf) * plotHDev);
      const gapJump = Number.isFinite(lastT) && t - lastT > maxStep;
      if (gapJump) {
        flush();
        pendingBreak = true;
      }
      if (xDev !== curX) {
        flush();
        curX = xDev;
        curMin = yDev;
        curMax = yDev;
      } else {
        if (yDev < curMin) curMin = yDev;
        if (yDev > curMax) curMax = yDev;
      }
      lastT = t;
    }
    flush();
    buckets = list;
    map.set(key, buckets);
  }

  const spikeThreshold = Math.max(
    6,
    Math.round(plotHDev * DATA_CONFIG.graph.spikeEnvelopeFraction),
  );
  let prevX: number | null = null;
  let prevY = 0;
  for (const bucket of buckets) {
    if (bucket.breakBefore) prevX = null;
    if (bucket.maxY - bucket.minY >= spikeThreshold) {
      drawVLine(bucket.x, bucket.minY, bucket.maxY);
    } else {
      drawVLine(bucket.x, bucket.mid, bucket.mid);
    }
    if (prevX !== null) drawLine(prevX, prevY, bucket.x, bucket.mid);
    prevX = bucket.x;
    prevY = bucket.mid;
  }
}

function unitKey(s: SeriesData): string {
  return `${s.unit}|${s.dimension.join(',')}`;
}

interface AxisGroup {
  readonly key: string;
  readonly unit: string;
  readonly series: SeriesData[];
  min: number;
  max: number;
  clipped: number;
  log: boolean;
}

function buildSegments(
  series: SeriesData,
  xyMode: boolean,
  xSeries: SeriesData | null,
  logX: boolean,
  logY: boolean,
): { xs: number[]; ys: number[] }[] {
  const segments: { xs: number[]; ys: number[] }[] = [];
  let cur: { xs: number[]; ys: number[] } | null = null;
  const n = Math.min(series.t.length, series.v.length);
  const maxStep = Math.max(series.effectivePeriod, series.samplePeriod) * 2.5 + 1e-9;
  let lastT = Number.NaN;
  for (let i = 0; i < n; i += 1) {
    const t = series.t[i]!;
    const y = series.v[i]!;
    const x = xyMode ? (xSeries ? (xSeries.v[i] ?? Number.NaN) : t) : t;
    const valid = Number.isFinite(x) && Number.isFinite(y) && (!logX || x > 0) && (!logY || y > 0);
    const gapJump = !xyMode && Number.isFinite(lastT) && t - lastT > maxStep;
    if (!valid || gapJump) {
      if (!valid) {
        cur = null;
      } else if (gapJump || !cur) {
        cur = { xs: [], ys: [] };
        segments.push(cur);
      }
      lastT = Number.isFinite(t) ? t : lastT;
      if (!valid) continue;
    }
    if (!cur) {
      cur = { xs: [], ys: [] };
      segments.push(cur);
    }
    cur.xs.push(x);
    cur.ys.push(y);
    lastT = t;
  }
  return segments.filter((seg) => seg.xs.length > 0);
}

function decimateXySegment(
  xs: readonly number[],
  ys: readonly number[],
  widthPx: number,
  xDomain: readonly [number, number],
): { xs: number[]; ys: number[] } {
  if (xs.length <= Math.max(2, widthPx * 2)) {
    return { xs: [...xs], ys: [...ys] };
  }
  const cols = Math.max(1, Math.floor(widthPx));
  const span = Math.max(1e-12, xDomain[1] - xDomain[0]);
  const outX: number[] = [];
  const outY: number[] = [];
  let bucket = -1;
  let minY = Number.NaN;
  let maxY = Number.NaN;
  let minI = -1;
  let maxI = -1;
  const flush = () => {
    if (bucket < 0) return;
    const indices = minI === maxI ? [minI] : minI < maxI ? [minI, maxI] : [maxI, minI];
    for (const idx of indices) {
      outX.push(xs[idx]!);
      outY.push(ys[idx]!);
    }
  };
  for (let i = 0; i < xs.length; i += 1) {
    const x = xs[i]!;
    const b = Math.floor(((x - xDomain[0]) / span) * Math.max(1, cols - 1));
    if (b !== bucket) {
      flush();
      bucket = b;
      minY = ys[i]!;
      maxY = ys[i]!;
      minI = i;
      maxI = i;
    } else {
      if (ys[i]! < minY) {
        minY = ys[i]!;
        minI = i;
      }
      if (ys[i]! > maxY) {
        maxY = ys[i]!;
        maxI = i;
      }
    }
  }
  flush();
  return { xs: outX, ys: outY };
}

export interface PlotRenderResult {
  readonly layout: PlotLayout;
  readonly xMin: number;
  readonly xMax: number;
  readonly yMin: number;
  readonly yMax: number;
  readonly clippedX: number;
  readonly clippedY: number;
  readonly primaryUnit: string;
  readonly secondaryUnit: string | null;
  readonly hiddenUnits: readonly string[];
  readonly plottedSeriesIds: readonly string[];
}

export function renderPlot(ctx: CanvasRenderingContext2D, options: PlotOptions): PlotRenderResult {
  const { width, height, colors } = options;
  const layout = plotLayout(width, height, options.showResiduals, options.dualAxis ? 46 : 16);
  const { padL, padT, plotW, plotH, residualH } = layout;
  const palette = getPalette(options.colorBlind);
  ctx.save();
  ctx.fillStyle = colors.bg;
  ctx.fillRect(0, 0, width, height);
  const xyMode = options.xyMode;
  const xSeries =
    xyMode && options.xSeriesId
      ? (options.series.find((s) => s.id === options.xSeriesId) ?? null)
      : null;
  const groupsMap = new Map<string, AxisGroup>();
  options.series.forEach((s) => {
    const key = unitKey(s);
    let g = groupsMap.get(key);
    if (!g) {
      g = { key, unit: s.unit, series: [], min: 0, max: 1, clipped: 0, log: options.logY };
      groupsMap.set(key, g);
    }
    g.series.push(s);
  });
  const groups = [...groupsMap.values()];
  const selectedGroup =
    (options.fitSeriesId
      ? groups.find((g) => g.series.some((s) => s.id === options.fitSeriesId))
      : null) ??
    groups[0] ??
    null;
  const secondaryGroup =
    options.dualAxis && groups.length > 1
      ? (groups.find((g) => g !== selectedGroup) ?? null)
      : null;
  const hiddenUnits = groups
    .filter((g) => g !== selectedGroup && g !== secondaryGroup)
    .map((g) => g.unit);
  const plottedSeriesIds = new Set<string>();
  if (selectedGroup) for (const s of selectedGroup.series) plottedSeriesIds.add(s.id);
  if (secondaryGroup) for (const s of secondaryGroup.series) plottedSeriesIds.add(s.id);

  let clippedX = 0;
  let clippedY = 0;
  let xMin = Infinity;
  let xMax = -Infinity;
  const xSource = xyMode && xSeries ? xSeries.v : null;
  const scanGroup = (group: AxisGroup, isPrimary: boolean) => {
    let mn = Infinity;
    let mx = -Infinity;
    let clipped = 0;
    for (const s of group.series) {
      if (!xyMode) {
        const dom = cachedSeriesDomain(s, options.logX, options.logY);
        if (Number.isFinite(dom.xMin) && dom.xMin < xMin) xMin = dom.xMin;
        if (Number.isFinite(dom.xMax) && dom.xMax > xMax) xMax = dom.xMax;
        if (Number.isFinite(dom.yMin) && dom.yMin < mn) mn = dom.yMin;
        if (Number.isFinite(dom.yMax) && dom.yMax > mx) mx = dom.yMax;
        clippedX += dom.clippedX;
        clipped += dom.clippedY;
        continue;
      }
      const n = Math.min(s.t.length, s.v.length);
      for (let i = 0; i < n; i += 1) {
        const yv = s.v[i]!;
        const xv = xSource ? (xSource[i] ?? Number.NaN) : s.t[i]!;
        if (!Number.isFinite(yv) || !Number.isFinite(xv)) continue;
        if (options.logX && xv <= 0) {
          clippedX += 1;
        } else if (!xSource || s === group.series[0]) {
          if (xv < xMin) xMin = xv;
          if (xv > xMax) xMax = xv;
        }
        if (options.logY && yv <= 0) {
          clipped += 1;
          continue;
        }
        if (yv < mn) mn = yv;
        if (yv > mx) mx = yv;
      }
    }
    if (!Number.isFinite(mn) || !Number.isFinite(mx)) {
      mn = options.logY ? 0.1 : 0;
      mx = options.logY ? 10 : 1;
    }
    if (mx === mn) {
      if (options.logY) {
        mn = Math.max(mn * 0.8, mn / 1.2);
        mx = mx * 1.2;
      } else {
        const pad = Math.abs(mn) * 0.1 || 1;
        mn -= pad;
        mx += pad;
      }
    } else if (options.logY) {
      mn = Math.max(mn * 0.92, mn / 1.08);
      mx = mx * 1.08;
    } else {
      const pad = (mx - mn) * DATA_CONFIG.graph.axisPadFraction;
      mn -= pad;
      mx += pad;
    }
    group.min = isPrimary && options.selectedAxisRange ? options.selectedAxisRange[0] : mn;
    group.max = isPrimary && options.selectedAxisRange ? options.selectedAxisRange[1] : mx;
    clippedY += clipped;
  };
  if (selectedGroup) scanGroup(selectedGroup, true);
  if (secondaryGroup) scanGroup(secondaryGroup, false);
  let autoXMin: number;
  let autoXMax: number;
  if (!Number.isFinite(xMin) || !Number.isFinite(xMax)) {
    autoXMin = 0;
    autoXMax = 1;
  } else if (xMin === xMax) {
    if (options.logX) {
      autoXMin = xMin * 0.9;
      autoXMax = xMax * 1.1;
    } else {
      autoXMin = xMin - 1;
      autoXMax = xMax + 1;
    }
  } else if (options.logX) {
    autoXMin = xMin * 0.95;
    autoXMax = xMax * 1.05;
  } else {
    const pad = (xMax - xMin) * DATA_CONFIG.graph.axisPadFraction;
    autoXMin = xMin - pad;
    autoXMax = xMax + pad;
  }
  const xDom = options.xRange
    ? { min: options.xRange[0], max: options.xRange[1] }
    : { min: autoXMin, max: autoXMax };

  const xOf = (x: number): number | null => {
    const frac = scaleAxis(x, xDom.min, xDom.max, options.logX);
    if (frac === null) return null;
    return padL + frac * plotW;
  };
  const yOf = (y: number, group: AxisGroup): number | null => {
    const frac = scaleAxis(y, group.min, group.max, group.log);
    if (frac === null) return null;
    return padT + plotH - frac * plotH;
  };

  // Plot background and grid
  ctx.fillStyle = colors.surface;
  ctx.fillRect(padL, padT, plotW, plotH);
  ctx.strokeStyle = colors.grid;
  ctx.lineWidth = 1;
  const xTicks = options.logX
    ? logTicks(xDom.min, xDom.max, DATA_CONFIG.graph.maxTicks)
    : niceTicks(xDom.min, xDom.max, DATA_CONFIG.graph.maxTicks);
  for (const tick of xTicks) {
    const x = xOf(tick);
    if (x === null) continue;
    ctx.beginPath();
    ctx.moveTo(x, padT);
    ctx.lineTo(x, padT + plotH);
    ctx.stroke();
  }
  const drawAxisTicks = (group: AxisGroup, side: 'left' | 'right') => {
    const ticks = group.log
      ? logTicks(group.min, group.max, DATA_CONFIG.graph.maxTicks)
      : niceTicks(group.min, group.max, DATA_CONFIG.graph.maxTicks);
    ctx.font = `${DATA_CONFIG.graph.tickFontPx}px system-ui, sans-serif`;
    ctx.fillStyle = colors.muted;
    ctx.textAlign = side === 'left' ? 'right' : 'left';
    ctx.textBaseline = 'middle';
    for (const tick of ticks) {
      const y = yOf(tick, group);
      if (y === null) continue;
      ctx.strokeStyle = colors.grid;
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(padL + plotW, y);
      ctx.stroke();
      const label = options.formatTick(tick, group.unit);
      if (side === 'left') {
        ctx.fillText(label, padL - 6, y);
      } else {
        ctx.fillText(label, padL + plotW + 6, y);
      }
    }
  };
  if (selectedGroup) drawAxisTicks(selectedGroup, 'left');
  if (secondaryGroup) drawAxisTicks(secondaryGroup, 'right');
  // X tick labels
  ctx.fillStyle = colors.muted;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.font = `${DATA_CONFIG.graph.tickFontPx}px system-ui, sans-serif`;
  for (const tick of xTicks) {
    const x = xOf(tick);
    if (x === null) continue;
    ctx.fillText(
      options.formatTick(tick, xyMode ? (xSeries?.unit ?? '') : 's'),
      x,
      padT + plotH + 6,
    );
  }
  // Axes lines
  ctx.strokeStyle = colors.axis;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(padL, padT + plotH);
  ctx.lineTo(padL + plotW, padT + plotH);
  ctx.moveTo(padL, padT);
  ctx.lineTo(padL, padT + plotH);
  if (secondaryGroup) {
    ctx.moveTo(padL + plotW, padT);
    ctx.lineTo(padL + plotW, padT + plotH);
  }
  ctx.stroke();

  // Selection shading
  if (options.selection) {
    const sx1 = xOf(options.selection[0]);
    const sx2 = xOf(options.selection[1]);
    if (sx1 !== null && sx2 !== null) {
      ctx.fillStyle = colors.grid;
      ctx.globalAlpha = 0.6;
      ctx.fillRect(Math.min(sx1, sx2), padT, Math.abs(sx2 - sx1), plotH);
      ctx.globalAlpha = 1;
    }
  }
  // Markers
  for (const marker of options.markers) {
    if (xyMode) break;
    const mx = xOf(marker.t);
    if (mx === null) continue;
    ctx.strokeStyle = colors.muted;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(mx, padT);
    ctx.lineTo(mx, padT + plotH);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = colors.muted;
    ctx.beginPath();
    ctx.arc(mx, padT + 4, 3, 0, Math.PI * 2);
    ctx.fill();
  }

  const seriesIndex = new Map<string, number>();
  options.series.forEach((s, i) => seriesIndex.set(s.id, i));
  if (!xyMode) {
    const scale = ctx.canvas.width > 0 ? ctx.canvas.width / width : 1;
    const scratch = getRasterScratch(ctx.canvas.width, ctx.canvas.height);
    if (scratch) {
      const stampEntries: RasterStampEntry[] = [];
      for (const group of [selectedGroup, secondaryGroup]) {
        if (!group) continue;
        for (const s of group.series) {
          const idx = seriesIndex.get(s.id) ?? 0;
          const color = palette[idx % palette.length]!;
          const dash = seriesDash(idx);
          stampEntries.push({
            series: s,
            t: s.t,
            v: s.v,
            tLen: s.t.length,
            vLen: s.v.length,
            min: group.min,
            max: group.max,
            log: group.log,
            color,
            dash,
          });
        }
      }
      const stamp: RasterStamp = {
        width: scratch.width,
        height: scratch.height,
        scale,
        xMin: xDom.min,
        xMax: xDom.max,
        logX: options.logX,
        logY: options.logY,
        padL,
        padT,
        plotW,
        plotH,
        entries: stampEntries,
      };
      if (!sameRasterStamp(lastRasterStamp, stamp)) {
        scratch.buf.fill(0);
        for (const entry of stampEntries) {
          rasterStrokeSeries(
            scratch,
            scale,
            entry.series,
            xDom.min,
            xDom.max,
            options.logX,
            options.logY,
            entry.min,
            entry.max,
            entry.log,
            padL,
            padT,
            plotW,
            plotH,
            entry.color,
            entry.dash,
          );
        }
        scratch.ctx.putImageData(scratch.image, 0, 0);
        lastRasterStamp = stamp;
      }
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(scratch.canvas, 0, 0);
      ctx.restore();
    }
  }
  const drawGroup = (group: AxisGroup | null) => {
    if (!group) return;
    for (const s of group.series) {
      const idx = seriesIndex.get(s.id) ?? 0;
      const color = palette[idx % palette.length]!;
      const dash = seriesDash(idx);
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = DATA_CONFIG.graph.lineWidthPx;
      ctx.setLineDash([...dash]);
      if (!xyMode) {
        if (s.source === 'imported') {
          const n = Math.min(s.t.length, s.v.length);
          const stride = Math.max(1, Math.floor(n / 600));
          ctx.setLineDash([]);
          for (let i = 0; i < n; i += stride) {
            const t = s.t[i]!;
            const v = s.v[i]!;
            if (!Number.isFinite(t) || !Number.isFinite(v)) continue;
            if (options.logX && t <= 0) continue;
            if (options.logY && v <= 0) continue;
            const x = xOf(t);
            const y = yOf(v, group);
            if (x === null || y === null) continue;
            ctx.beginPath();
            ctx.arc(x, y, DATA_CONFIG.graph.importedMarkerRadiusPx, 0, Math.PI * 2);
            ctx.fillStyle = colors.surface;
            ctx.fill();
            ctx.strokeStyle = color;
            ctx.lineWidth = 1.4;
            ctx.stroke();
          }
          ctx.fillStyle = color;
          ctx.lineWidth = DATA_CONFIG.graph.lineWidthPx;
        }
      } else {
        const segments = buildSegments(s, xyMode, xSeries, options.logX, options.logY);
        for (const seg of segments) {
          const dec = decimateXySegment(seg.xs, seg.ys, plotW, [xDom.min, xDom.max]);
          ctx.beginPath();
          let started = false;
          for (let i = 0; i < dec.xs.length; i += 1) {
            const x = xOf(dec.xs[i]!);
            const y = yOf(dec.ys[i]!, group);
            if (x === null || y === null) continue;
            if (!started) {
              ctx.moveTo(x, y);
              started = true;
            } else {
              ctx.lineTo(x, y);
            }
          }
          if (started) ctx.stroke();
          if (s.source === 'imported') {
            ctx.setLineDash([]);
            for (let i = 0; i < dec.xs.length; i += 1) {
              const x = xOf(dec.xs[i]!);
              const y = yOf(dec.ys[i]!, group);
              if (x === null || y === null) continue;
              ctx.beginPath();
              ctx.arc(x, y, DATA_CONFIG.graph.importedMarkerRadiusPx, 0, Math.PI * 2);
              ctx.fillStyle = colors.surface;
              ctx.fill();
              ctx.strokeStyle = color;
              ctx.lineWidth = 1.4;
              ctx.stroke();
            }
            ctx.fillStyle = color;
            ctx.lineWidth = DATA_CONFIG.graph.lineWidthPx;
            ctx.setLineDash([...dash]);
          }
        }
      }
      ctx.setLineDash([]);
      // Error bars (school mode)
      if (options.showErrors && s.uncertainty) {
        ctx.strokeStyle = color;
        ctx.lineWidth = 1;
        const n = Math.min(s.t.length, s.v.length, s.uncertainty.length);
        const step = Math.max(1, Math.floor(n / 400));
        for (let i = 0; i < n; i += step) {
          const u = s.uncertainty[i]!;
          const xv = xyMode ? (xSeries ? (xSeries.v[i] ?? Number.NaN) : s.t[i]!) : s.t[i]!;
          const yv = s.v[i]!;
          if (!Number.isFinite(u) || !Number.isFinite(xv) || !Number.isFinite(yv) || u <= 0)
            continue;
          const x = xOf(xv);
          const y1 = yOf(yv - u, group);
          const y2 = yOf(yv + u, group);
          if (x === null || y1 === null || y2 === null) continue;
          const cap = 3;
          ctx.beginPath();
          ctx.moveTo(x, y1);
          ctx.lineTo(x, y2);
          ctx.moveTo(x - cap, y1);
          ctx.lineTo(x + cap, y1);
          ctx.moveTo(x - cap, y2);
          ctx.lineTo(x + cap, y2);
          ctx.stroke();
        }
      }
      // Fit overlay
      if (!xyMode && options.fitSeriesId === s.id) {
        const fit = options.fits[s.id];
        if (fit && fit.ok && fit.predict) {
          const drawCurve = (from: number, to: number, dashed: boolean) => {
            if (!(to > from)) return;
            ctx.strokeStyle = color;
            ctx.lineWidth = DATA_CONFIG.graph.fitLineWidthPx;
            ctx.setLineDash(dashed ? [5, 4] : []);
            ctx.beginPath();
            let started = false;
            const steps = 120;
            for (let i = 0; i <= steps; i += 1) {
              const xRaw = from + ((to - from) * i) / steps;
              const yRaw = fit.predict!(xRaw);
              if (!Number.isFinite(yRaw)) continue;
              if (options.logY && yRaw <= 0) continue;
              const x = xOf(xRaw);
              const y = yOf(yRaw, group);
              if (x === null || y === null) continue;
              if (!started) {
                ctx.moveTo(x, y);
                started = true;
              } else {
                ctx.lineTo(x, y);
              }
            }
            if (started) ctx.stroke();
            ctx.setLineDash([]);
          };
          const fitFrom = Math.max(xDom.min, fit.range[0]);
          const fitTo = Math.min(xDom.max, fit.range[1]);
          drawCurve(fitFrom, fitTo, false);
          if (fit.range[0] > xDom.min) drawCurve(xDom.min, Math.min(fit.range[0], xDom.max), true);
          if (fit.range[1] < xDom.max) drawCurve(Math.max(fit.range[1], xDom.min), xDom.max, true);
        }
      }
    }
  };
  const reveal = options.revealFraction ?? 1;
  if (reveal < 1) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(padL, padT, plotW * Math.max(0, reveal), plotH);
    ctx.clip();
  }
  drawGroup(selectedGroup);
  drawGroup(secondaryGroup);
  if (reveal < 1) ctx.restore();

  // Residuals strip
  if (options.showResiduals && options.fitSeriesId && !xyMode) {
    const s = options.series.find((cand) => cand.id === options.fitSeriesId);
    const fit = options.fits[options.fitSeriesId];
    if (s && fit && fit.ok && fit.predict) {
      const stripTop = padT + plotH + 22;
      const stripH = Math.max(10, residualH - 4);
      ctx.fillStyle = colors.surface;
      ctx.fillRect(padL, stripTop, plotW, stripH);
      ctx.strokeStyle = colors.grid;
      ctx.strokeRect(padL, stripTop, plotW, stripH);
      const mid = stripTop + stripH / 2;
      ctx.beginPath();
      ctx.moveTo(padL, mid);
      ctx.lineTo(padL + plotW, mid);
      ctx.stroke();
      let maxAbs = 1e-12;
      const residuals: number[] = [];
      for (let i = 0; i < Math.min(s.t.length, s.v.length); i += 1) {
        const t = s.t[i]!;
        const v = s.v[i]!;
        if (!Number.isFinite(t) || !Number.isFinite(v)) {
          residuals.push(Number.NaN);
          continue;
        }
        const pred = fit.predict(t);
        const r = Number.isFinite(pred) ? v - pred : Number.NaN;
        residuals.push(r);
        if (Number.isFinite(r) && Math.abs(r) > maxAbs) maxAbs = Math.abs(r);
      }
      ctx.strokeStyle = palette[(seriesIndex.get(s.id) ?? 0) % palette.length]!;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      let started = false;
      for (let i = 0; i < s.t.length; i += 1) {
        const r = residuals[i]!;
        const x = xOf(s.t[i]!);
        if (!Number.isFinite(r) || x === null) {
          started = false;
          continue;
        }
        const y = mid - (r / maxAbs) * ((stripH - 8) / 2);
        if (!started) {
          ctx.moveTo(x, y);
          started = true;
        } else {
          ctx.lineTo(x, y);
        }
      }
      ctx.stroke();
    }
  }

  // Cursor and pinned readout lines
  const drawLine = (xValue: number, color: string, dashed: boolean) => {
    if (xyMode) return;
    const x = xOf(xValue);
    if (x === null) return;
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.setLineDash(dashed ? [4, 3] : []);
    ctx.beginPath();
    ctx.moveTo(x, padT);
    ctx.lineTo(x, padT + plotH);
    ctx.stroke();
    ctx.setLineDash([]);
    for (const group of [selectedGroup, secondaryGroup]) {
      if (!group) continue;
      for (const s of group.series) {
        const idx = seriesIndex.get(s.id) ?? 0;
        let bestI = -1;
        let bestDt = Infinity;
        for (let i = 0; i < Math.min(s.t.length, s.v.length); i += 1) {
          const dt = Math.abs(s.t[i]! - xValue);
          if (dt < bestDt) {
            bestDt = dt;
            bestI = i;
          }
        }
        if (bestI < 0) continue;
        const tVal = s.t[bestI]!;
        const vVal = s.v[bestI]!;
        const yv = xyMode ? vVal : vVal;
        const y = yOf(yv, group);
        const xp = xOf(xyMode ? (xSeries ? (xSeries.v[bestI] ?? Number.NaN) : tVal) : tVal);
        if (y === null || xp === null) continue;
        ctx.fillStyle = palette[idx % palette.length]!;
        ctx.beginPath();
        ctx.arc(xp, y, 3.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  };
  if (options.pinX !== null) drawLine(options.pinX, colors.axis, true);
  if (options.cursorX !== null && !xyMode) drawLine(options.cursorX, colors.muted, true);

  ctx.restore();
  return {
    layout,
    xMin: xDom.min,
    xMax: xDom.max,
    yMin: selectedGroup?.min ?? 0,
    yMax: selectedGroup?.max ?? 1,
    clippedX,
    clippedY,
    primaryUnit: selectedGroup?.unit ?? '',
    secondaryUnit: secondaryGroup?.unit ?? null,
    hiddenUnits,
    plottedSeriesIds: [...plottedSeriesIds],
  };
}
