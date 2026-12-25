import { DATA_CONFIG } from '../../config/data';
import { decimateMinMax, niceTicks, type FitResult } from '../../data/analysis';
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
  const padB = 32;
  const plotW = Math.max(10, width - padL - padR);
  const plotH = Math.max(10, height - padT - padB - (residuals ? 54 : 0));
  return { padL, padR, padT, padB, plotW, plotH, residualH: residuals ? 50 : 0 };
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

function domainForGroup(
  group: AxisGroup,
  seriesList: readonly SeriesData[],
  xyMode: boolean,
  xSeriesId: string | null,
  log: boolean,
  logX: boolean,
): { min: number; max: number; clipped: number; clippedX: number } {
  const xSeries = xyMode && xSeriesId ? (seriesList.find((s) => s.id === xSeriesId) ?? null) : null;
  let min = Infinity;
  let max = -Infinity;
  let clipped = 0;
  let clippedX = 0;
  for (const s of group.series) {
    const nextra = group.series.length > 1 ? 1 : 0;
    void nextra;
    const n = Math.min(s.t.length, s.v.length);
    for (let i = 0; i < n; i += 1) {
      const xv = xyMode ? (xSeries ? (xSeries.v[i] ?? Number.NaN) : s.t[i]!) : s.t[i]!;
      const yv = s.v[i]!;
      if (!Number.isFinite(yv) || !Number.isFinite(xv)) continue;
      if (log && yv <= 0) {
        clipped += 1;
        continue;
      }
      if (logX && xv <= 0) {
        clippedX += 1;
        continue;
      }
      if (yv < min) min = yv;
      if (yv > max) max = yv;
    }
  }
  if (!Number.isFinite(min) || !Number.isFinite(max)) {
    min = log ? 0.1 : 0;
    max = log ? 10 : 1;
  }
  if (max === min) {
    if (log) {
      min = Math.max(min * 0.8, min / 1.2);
      max = max * 1.2;
    } else {
      const pad = Math.abs(min) * 0.1 || 1;
      min -= pad;
      max += pad;
    }
  } else if (log) {
    min = Math.max(min * 0.92, min / 1.08);
    max = max * 1.08;
  } else {
    const pad = (max - min) * DATA_CONFIG.graph.axisPadFraction;
    min -= pad;
    max += pad;
  }
  return { min, max, clipped, clippedX };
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

function autoXDomain(
  seriesList: readonly SeriesData[],
  xyMode: boolean,
  xSeries: SeriesData | null,
  logX: boolean,
  clippedX: number,
): { min: number; max: number; clippedX: number } {
  let min = Infinity;
  let max = -Infinity;
  let clipped = clippedX;
  const xs = xyMode && xSeries ? xSeries.v : null;
  for (const s of seriesList) {
    const source = xs ?? s.t;
    const n = Math.min(source.length, s.v.length);
    for (let i = 0; i < n; i += 1) {
      const x = source[i]!;
      if (!Number.isFinite(x) || !Number.isFinite(s.v[i]!)) continue;
      if (logX && x <= 0) {
        clipped += 1;
        continue;
      }
      if (x < min) min = x;
      if (x > max) max = x;
    }
  }
  if (!Number.isFinite(min) || !Number.isFinite(max)) {
    return { min: 0, max: 1, clippedX: clipped };
  }
  if (min === max) {
    if (logX) return { min: min * 0.9, max: max * 1.1, clippedX: clipped };
    return { min: min - 1, max: max + 1, clippedX: clipped };
  }
  if (logX) return { min: min * 0.95, max: max * 1.05, clippedX: clipped };
  const pad = (max - min) * DATA_CONFIG.graph.axisPadFraction;
  return { min: min - pad, max: max + pad, clippedX: clipped };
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
  if (selectedGroup) {
    const dom = domainForGroup(
      selectedGroup,
      options.series,
      xyMode,
      options.xSeriesId,
      options.logY,
      options.logX,
    );
    selectedGroup.min = options.selectedAxisRange ? options.selectedAxisRange[0] : dom.min;
    selectedGroup.max = options.selectedAxisRange ? options.selectedAxisRange[1] : dom.max;
    clippedY += dom.clipped;
    clippedX += dom.clippedX;
  }
  if (secondaryGroup) {
    const dom = domainForGroup(
      secondaryGroup,
      options.series,
      xyMode,
      options.xSeriesId,
      options.logY,
      options.logX,
    );
    secondaryGroup.min = dom.min;
    secondaryGroup.max = dom.max;
    clippedY += dom.clipped;
  }
  const autoX = autoXDomain(options.series, xyMode, xSeries, options.logX, clippedX);
  clippedX = autoX.clippedX;
  const xDom = options.xRange
    ? { min: options.xRange[0], max: options.xRange[1] }
    : { min: autoX.min, max: autoX.max };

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
  const drawGroup = (group: AxisGroup | null) => {
    if (!group) return;
    for (const s of group.series) {
      const idx = seriesIndex.get(s.id) ?? 0;
      const color = palette[idx % palette.length]!;
      const dash = seriesDash(idx);
      const segments = buildSegments(s, xyMode, xSeries, options.logX, options.logY);
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = DATA_CONFIG.graph.lineWidthPx;
      ctx.setLineDash([...dash]);
      for (const seg of segments) {
        let px: number[];
        let py: number[];
        if (xyMode) {
          const dec = decimateXySegment(seg.xs, seg.ys, plotW, [xDom.min, xDom.max]);
          px = dec.xs;
          py = dec.ys;
        } else {
          const tArr = Float64Array.from(seg.xs);
          const vArr = Float64Array.from(seg.ys);
          const dec = decimateMinMax(tArr, vArr, plotW, [xDom.min, xDom.max]);
          px = dec.t;
          py = dec.v;
        }
        ctx.beginPath();
        let started = false;
        for (let i = 0; i < px.length; i += 1) {
          const x = xOf(px[i]!);
          const y = yOf(py[i]!, group);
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
          for (let i = 0; i < px.length; i += 1) {
            const x = xOf(px[i]!);
            const y = yOf(py[i]!, group);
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
      const stripTop = padT + plotH + 10;
      ctx.fillStyle = colors.surface;
      ctx.fillRect(padL, stripTop, plotW, residualH - 8);
      ctx.strokeStyle = colors.grid;
      ctx.strokeRect(padL, stripTop, plotW, residualH - 8);
      const mid = stripTop + (residualH - 8) / 2;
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
        const y = mid - (r / maxAbs) * ((residualH - 14) / 2);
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
