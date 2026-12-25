import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent as ReactWheelEvent,
} from 'react';
import { DATA_CONFIG } from '../../config/data';
import { prefixForUnit, type FitResult } from '../../data/analysis';
import { cursorValues, graphSummary, invertAxis, type GraphSummary } from '../../data/graph-view';
import { tokens } from '../../design/tokens';
import { useI18n, type TranslationKey } from '../../i18n';
import { useSettingsStore } from '../../state/settings';
import {
  renderPlot,
  type PlotColors,
  type PlotLayout,
  type PlotRenderResult,
} from './graph-render';
import type { SeriesData } from '../../data/recorder';

interface GraphCanvasProps {
  readonly seriesList: readonly SeriesData[];
  readonly fits: Readonly<Record<string, FitResult>>;
  readonly fitSeriesId: string | null;
  readonly showResiduals: boolean;
  readonly xyMode: boolean;
  readonly xSeriesId: string | null;
  readonly dualAxis: boolean;
  readonly logX: boolean;
  readonly logY: boolean;
  readonly markers: readonly {
    readonly t: number;
    readonly kind: string;
    readonly label: string;
  }[];
  readonly showErrors: boolean;
  readonly height: number;
  readonly onSelection: (range: readonly [number, number] | null) => void;
  readonly testId?: string;
  readonly title?: string;
}

interface ViewState {
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
}

function resolveColors(element: HTMLElement): PlotColors {
  const style = getComputedStyle(element);
  const read = (name: string, fallback: string): string => {
    const value = style.getPropertyValue(name).trim();
    return value.length > 0 ? value : fallback;
  };
  const light = tokens.color.themes.light;
  return {
    bg: read('--color-bg', light.bg),
    surface: read('--color-surface', light.surface),
    text: read('--color-text', light.text),
    muted: read('--color-text-muted', light.textMuted),
    grid: read('--color-border', light.border),
    axis: read('--color-text', light.text),
  };
}

function seriesLabel(label: string, t: (key: TranslationKey) => string): string {
  return label.startsWith('data.q.') ? t(label as TranslationKey) : label;
}

export function GraphCanvas(props: GraphCanvasProps) {
  const {
    seriesList,
    fits,
    fitSeriesId,
    showResiduals,
    xyMode,
    xSeriesId,
    dualAxis,
    logX,
    logY,
    markers,
    showErrors,
    height,
    onSelection,
  } = props;
  const { t, number, language } = useI18n();
  const reducedMotion = useSettingsStore(
    (state) =>
      state.settings.reducedMotion ||
      (typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches),
  );
  const colorBlind = useSettingsStore((state) => state.settings.colorBlindPalette);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const infoRef = useRef<PlotRenderResult | null>(null);
  const viewRef = useRef<ViewState | null>(null);
  const rafRef = useRef<number | null>(null);
  const revealRef = useRef<number>(reducedMotion ? 1 : 0);
  const revealStartRef = useRef<number | null>(null);
  const [size, setSize] = useState<{ width: number; height: number }>({
    width: DATA_CONFIG.graph.defaultWidthPx,
    height,
  });
  const [cursorX, setCursorX] = useState<number | null>(null);
  const [pinX, setPinX] = useState<number | null>(null);
  const [selection, setSelection] = useState<readonly [number, number] | null>(null);
  const [redrawTick, setRedrawTick] = useState(0);
  const dragRef = useRef<{
    mode: 'pan' | 'select';
    startPx: number;
    startPy: number;
    startView: ViewState;
    moved: boolean;
  } | null>(null);

  const formatTick = useCallback(
    (value: number, unit: string): string => {
      if (unit === 's' && Math.abs(value) >= 60) {
        return `${number(value / 60, { maximumFractionDigits: 2 })} min`;
      }
      const prefix = prefixForUnit(unit, value);
      const scaled = value * prefix.factor;
      const abs = Math.abs(scaled);
      const digits = abs >= 100 ? 1 : abs >= 10 ? 2 : abs >= 1 ? 2 : abs >= 0.01 ? 3 : 4;
      const num = number(scaled, { maximumFractionDigits: digits });
      if (unit === '1' || unit === '') return num;
      return `${num} ${prefix.prefix}${unit}`;
    },
    [number],
  );

  const summary: GraphSummary | null = useMemo(() => {
    const first = seriesList[0];
    if (!first) return null;
    return graphSummary(first);
  }, [seriesList]);

  const ariaLabel = useMemo(() => {
    if (!summary || summary.n === 0 || !seriesList[0]) {
      return t('data.graph.empty');
    }
    const first = seriesList[0];
    const name = seriesLabel(first.label, (key) => t(key));
    if (summary.rising) {
      return t('data.graph.summaryRises', {
        name,
        start: number(summary.start, { maximumFractionDigits: 3 }),
        end: number(summary.end, { maximumFractionDigits: 3 }),
        unit: first.unit,
        max: number(summary.max, { maximumFractionDigits: 3 }),
        maxT: number(summary.maxT ?? 0, { maximumFractionDigits: 2 }),
      });
    }
    return t('data.graph.summaryFalls', {
      name,
      start: number(summary.start, { maximumFractionDigits: 3 }),
      end: number(summary.end, { maximumFractionDigits: 3 }),
      unit: first.unit,
      min: number(summary.min, { maximumFractionDigits: 3 }),
      minT: number(summary.minT ?? 0, { maximumFractionDigits: 2 }),
    });
  }, [summary, seriesList, number, t]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const update = () => {
      const width = Math.max(DATA_CONFIG.graph.minWidthPx, Math.round(container.clientWidth));
      setSize((prev) =>
        prev.width === width && prev.height === height ? prev : { width, height },
      );
    };
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(update);
    observer.observe(container);
    return () => observer.disconnect();
  }, [height]);

  useEffect(() => {
    viewRef.current = null;
    setSelection(null);
    setPinX(null);
    onSelection(null);
  }, [xyMode, xSeriesId, onSelection]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(3, Math.max(1, window.devicePixelRatio || 1));
    canvas.width = Math.max(1, Math.round(size.width * dpr));
    canvas.height = Math.max(1, Math.round(size.height * dpr));
    canvas.style.width = `${size.width}px`;
    canvas.style.height = `${size.height}px`;
    const draw = (now: number) => {
      rafRef.current = null;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const colors = resolveColors(containerRef.current ?? canvas);
      let reveal = 1;
      if (!reducedMotion && seriesList.length > 0 && revealRef.current < 1) {
        if (revealStartRef.current === null) revealStartRef.current = now;
        const elapsed = now - revealStartRef.current;
        reveal = Math.min(1, elapsed / DATA_CONFIG.graph.drawInMs);
        revealRef.current = reveal;
        if (reveal < 1) {
          rafRef.current = requestAnimationFrame(draw);
        }
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const view = viewRef.current;
      const info = renderPlot(ctx, {
        width: size.width,
        height: size.height,
        series: seriesList,
        fits,
        fitSeriesId,
        showResiduals,
        xyMode,
        xSeriesId,
        dualAxis,
        logX,
        logY,
        colorBlind,
        showErrors,
        cursorX,
        pinX,
        selection,
        markers,
        colors,
        xRange: view ? [view.xMin, view.xMax] : null,
        selectedAxisRange: view ? [view.yMin, view.yMax] : null,
        formatTick,
        revealFraction: reveal,
      });
      infoRef.current = info;
    };
    const schedule = () => {
      if (rafRef.current !== null) return;
      rafRef.current = requestAnimationFrame((now) => draw(now));
    };
    schedule();
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [
    seriesList,
    fits,
    fitSeriesId,
    showResiduals,
    xyMode,
    xSeriesId,
    dualAxis,
    logX,
    logY,
    colorBlind,
    showErrors,
    cursorX,
    pinX,
    selection,
    markers,
    size,
    reducedMotion,
    formatTick,
    redrawTick,
    language,
  ]);

  const bounds = (): { view: ViewState; layout: PlotLayout } | null => {
    const info = infoRef.current;
    if (!info) return null;
    return {
      view: {
        xMin: info.xMin,
        xMax: info.xMax,
        yMin: info.yMin,
        yMax: info.yMax,
      },
      layout: info.layout,
    };
  };

  const pixelToDataX = (clientX: number): number | null => {
    const canvas = canvasRef.current;
    const b = bounds();
    if (!canvas || !b) return null;
    const rect = canvas.getBoundingClientRect();
    const px = clientX - rect.left;
    const frac = Math.min(1, Math.max(0, (px - b.layout.padL) / b.layout.plotW));
    return invertAxis(frac, b.view.xMin, b.view.xMax, logX);
  };

  const pixelToDataY = (clientY: number): number | null => {
    const canvas = canvasRef.current;
    const b = bounds();
    if (!canvas || !b) return null;
    const rect = canvas.getBoundingClientRect();
    const py = clientY - rect.top;
    const frac = Math.min(1, Math.max(0, 1 - (py - b.layout.padT) / b.layout.plotH));
    return invertAxis(frac, b.view.yMin, b.view.yMax, logY);
  };

  const onWheel = (event: ReactWheelEvent<HTMLCanvasElement>) => {
    event.preventDefault();
    const b = bounds();
    if (!b) return;
    const factor = event.deltaY < 0 ? 1.15 : 1 / 1.15;
    const zoomY = event.shiftKey || event.ctrlKey;
    const zoomXAxis = !event.shiftKey || event.ctrlKey;
    let next = { ...b.view };
    if (zoomXAxis) {
      const anchor = pixelToDataX(event.clientX) ?? (b.view.xMin + b.view.xMax) / 2;
      const newMin = logX
        ? 10 **
          (Math.log10(Math.max(anchor, 1e-12)) -
            (Math.log10(Math.max(anchor, 1e-12)) - Math.log10(Math.max(b.view.xMin, 1e-12))) /
              factor)
        : anchor - (anchor - b.view.xMin) / factor;
      const newMax = logX
        ? 10 **
          (Math.log10(Math.max(anchor, 1e-12)) +
            (Math.log10(Math.max(b.view.xMax, 1e-12)) - Math.log10(Math.max(anchor, 1e-12))) /
              factor)
        : anchor + (b.view.xMax - anchor) / factor;
      next = { ...next, xMin: newMin, xMax: newMax };
    }
    if (zoomY) {
      const anchor = pixelToDataY(event.clientY) ?? (b.view.yMin + b.view.yMax) / 2;
      if (logY) {
        const la = Math.log10(Math.max(anchor, 1e-12));
        next.yMin = 10 ** (la - (la - Math.log10(Math.max(b.view.yMin, 1e-12))) / factor);
        next.yMax = 10 ** (la + (Math.log10(Math.max(b.view.yMax, 1e-12)) - la) / factor);
      } else {
        next.yMin = anchor - (anchor - b.view.yMin) / factor;
        next.yMax = anchor + (b.view.yMax - anchor) / factor;
      }
      if (logY && next.yMin <= 0) next.yMin = b.view.yMin;
    }
    viewRef.current = next;
    setRedrawTick((v) => v + 1);
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const b = bounds();
    if (!b) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      mode: event.shiftKey ? 'select' : 'pan',
      startPx: event.clientX,
      startPy: event.clientY,
      startView: { ...b.view },
      moved: false,
    };
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const x = pixelToDataX(event.clientX);
    if (x !== null && !dragRef.current) setCursorX(x);
    const drag = dragRef.current;
    const b = bounds();
    const canvas = canvasRef.current;
    if (!drag || !b || !canvas) return;
    const rect = canvas.getBoundingClientRect();
    const dx = event.clientX - drag.startPx;
    const dy = event.clientY - drag.startPy;
    if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true;
    if (drag.mode === 'pan' || !event.shiftKey) {
      if (drag.mode === 'select' && !event.shiftKey) {
        drag.mode = 'pan';
        drag.startView = { ...(bounds()?.view ?? drag.startView) };
      }
    }
    if (drag.mode === 'pan' && drag.moved) {
      const xSpan = drag.startView.xMax - drag.startView.xMin;
      const ySpan = drag.startView.yMax - drag.startView.yMin;
      const dxData = (-dx / b.layout.plotW) * xSpan;
      const dyData = (dy / b.layout.plotH) * ySpan;
      if (logX && drag.startView.xMin <= 0) {
        viewRef.current = drag.startView;
      } else if (logX) {
        const f =
          10 ** ((-dx / b.layout.plotW) * Math.log10(drag.startView.xMax / drag.startView.xMin));
        viewRef.current = {
          ...drag.startView,
          xMin: drag.startView.xMin / f,
          xMax: drag.startView.xMax / f,
        };
      } else {
        viewRef.current = {
          ...drag.startView,
          xMin: drag.startView.xMin + dxData,
          xMax: drag.startView.xMax + dxData,
        };
      }
      if (logY && drag.startView.yMin > 0) {
        const f =
          10 ** ((dy / b.layout.plotH) * Math.log10(drag.startView.yMax / drag.startView.yMin));
        viewRef.current = {
          ...viewRef.current,
          yMin: drag.startView.yMin / f,
          yMax: drag.startView.yMax / f,
        };
      } else {
        viewRef.current = {
          ...viewRef.current,
          yMin: drag.startView.yMin + dyData,
          yMax: drag.startView.yMax + dyData,
        };
      }
      setRedrawTick((v) => v + 1);
    } else if (drag.mode === 'select') {
      const startData = (() => {
        const frac = Math.min(
          1,
          Math.max(0, (drag.startPx - rect.left - b.layout.padL) / b.layout.plotW),
        );
        return invertAxis(frac, drag.startView.xMin, drag.startView.xMax, logX);
      })();
      const current = pixelToDataX(event.clientX);
      if (current !== null) {
        const range: readonly [number, number] =
          startData <= current ? [startData, current] : [current, startData];
        setSelection(range);
        onSelection(range);
      }
    }
  };

  const onPointerUp = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    dragRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    if (drag && !drag.moved) {
      const x = pixelToDataX(event.clientX);
      if (x !== null) setPinX((prev) => (prev !== null && Math.abs(prev - x) < 1e-9 ? null : x));
    }
  };

  const onPointerLeave = () => {
    if (!dragRef.current) setCursorX(null);
  };

  const onDoubleClick = () => {
    viewRef.current = null;
    setSelection(null);
    onSelection(null);
    setRedrawTick((v) => v + 1);
  };

  const onKeyDown = (event: ReactKeyboardEvent<HTMLCanvasElement>) => {
    const b = bounds();
    if (!b) return;
    const span = b.view.xMax - b.view.xMin;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      const base = cursorX ?? b.view.xMin + span / 2;
      const delta = (event.key === 'ArrowLeft' ? -1 : 1) * span * 0.02;
      const next = Math.min(b.view.xMax, Math.max(b.view.xMin, base + delta));
      setCursorX(next);
      setRedrawTick((v) => v + 1);
    } else if (event.key === 'Home') {
      event.preventDefault();
      setCursorX(b.view.xMin);
    } else if (event.key === 'End') {
      event.preventDefault();
      setCursorX(b.view.xMax);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (cursorX !== null) setPinX(cursorX);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      setPinX(null);
      setSelection(null);
      onSelection(null);
    }
  };

  const readoutX = pinX ?? cursorX;
  const readout = readoutX !== null ? cursorValues(seriesList, readoutX) : [];

  return (
    <div
      ref={containerRef}
      className="data-graph"
      style={{ height }}
      data-testid={props.testId ?? 'data-graph'}
      title={props.title}
    >
      <canvas
        ref={canvasRef}
        className="data-graph__canvas"
        tabIndex={0}
        role="img"
        aria-label={ariaLabel}
        onWheel={onWheel}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerLeave={onPointerLeave}
        onDoubleClick={onDoubleClick}
        onKeyDown={onKeyDown}
        data-testid="data-graph-canvas"
      />
      {readoutX !== null && readout.length > 0 ? (
        <div
          className={`data-readout${pinX !== null ? ' data-readout--pinned' : ''}`}
          role="status"
          aria-live="polite"
          data-testid="data-readout"
        >
          <span className="data-readout__time num">
            {pinX !== null
              ? t('data.graph.pin', {
                  t: number(pinX, { maximumFractionDigits: 3 }),
                })
              : `${t('data.graph.cursor')}: ${number(readoutX, { maximumFractionDigits: 3 })} s`}
          </span>
          {readout.map((row) => {
            const series = seriesList.find((s) => s.id === row.seriesId);
            if (!series) return null;
            return (
              <span key={row.seriesId} className="data-readout__row num">
                <span
                  className="data-chip__swatch"
                  style={{ backgroundColor: series.colorToken }}
                  aria-hidden="true"
                />
                {seriesLabel(series.label, (key) => t(key))}:{' '}
                {row.value === null
                  ? '—'
                  : `${number(row.value, { maximumFractionDigits: 4 })} ${series.unit}`}
                {row.interpolated ? ' ≈' : ''}
              </span>
            );
          })}
          {pinX !== null ? (
            <button
              type="button"
              className="data-link-btn"
              onClick={() => setPinX(null)}
              data-testid="data-unpin"
            >
              {t('data.graph.unpin')}
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

export { seriesLabel };
