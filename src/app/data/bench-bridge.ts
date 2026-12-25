import { DATA_CONFIG } from '../../config/data';
import { exportCsv } from '../../data/analysis';
import { tokens } from '../../design/tokens';
import { useDataStore } from '../../state/data';
import { renderPlot } from './graph-render';
import type { SeriesData } from '../../data/recorder';

interface DataBridge {
  seriesSnapshot(): {
    id: string;
    label: string;
    unit: string;
    source: string;
    t: number[];
    v: number[];
  }[];
  session(): ReturnType<typeof useDataStore.getState>['session'];
  probes(): ReturnType<typeof useDataStore.getState>['probes'];
  graphRedrawBench(runs?: number): { p50: number; p95: number; series: number; points: number };
  graphColdRedrawBench(runs?: number): { p50: number; p95: number; series: number; points: number };
  csvExportBench(rows?: number): { ms: number; rows: number };
}

declare global {
  interface Window {
    __physiaData?: DataBridge;
  }
}

function percentile(sorted: readonly number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx]!;
}

export function installDataBridge(): () => void {
  const api: DataBridge = {
    seriesSnapshot() {
      return useDataStore.getState().series.map((s) => ({
        id: s.id,
        label: s.label,
        unit: s.unit,
        source: s.source,
        t: Array.from(s.t),
        v: Array.from(s.v),
      }));
    },
    session() {
      return useDataStore.getState().session;
    },
    probes() {
      return useDataStore.getState().probes;
    },
    graphColdRedrawBench(runs = 8) {
      const width = DATA_CONFIG.graph.defaultWidthPx;
      const height = DATA_CONFIG.graph.defaultHeightPx;
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      const count = 8;
      const points = 10000;
      const baseT = new Float64Array(points);
      for (let i = 0; i < points; i += 1) baseT[i] = (i / (points - 1)) * 60;
      const times: number[] = [];
      if (ctx) {
        const theme = tokens.color.themes.light;
        const colors = {
          bg: theme.surface,
          surface: theme.surface,
          text: theme.text,
          muted: theme.textMuted,
          grid: theme.border,
          axis: theme.text,
        };
        for (let run = 0; run < runs; run += 1) {
          const series: SeriesData[] = Array.from({ length: count }, (_, idx) => {
            const t = new Float64Array(baseT);
            const v = new Float64Array(points);
            for (let i = 0; i < points; i += 1) {
              const x = t[i]!;
              v[i] = Math.sin(x * (0.5 + idx * 0.13)) * (1 + idx * 0.2);
            }
            return {
              id: `cold-${idx}-${run}`,
              probeId: `cold-${idx}-${run}`,
              label: `bench-${idx}`,
              quantity: 'body.y',
              targetId: 'bench',
              unit: 'm',
              dimension: [1, 0, 0, 0, 0],
              t,
              v,
              uncertainty: null,
              gaps: [],
              samplePeriod: 0.006,
              effectivePeriod: 0.006,
              source: 'recorded' as const,
              colorToken: DATA_CONFIG.graph.palette[idx % DATA_CONFIG.graph.palette.length]!,
            };
          });
          const start = performance.now();
          renderPlot(ctx, {
            width,
            height,
            series,
            fits: {},
            fitSeriesId: null,
            showResiduals: false,
            xyMode: false,
            xSeriesId: null,
            dualAxis: false,
            logX: false,
            logY: false,
            colorBlind: false,
            showErrors: false,
            cursorX: null,
            pinX: null,
            selection: null,
            markers: [],
            colors,
            xRange: null,
            selectedAxisRange: null,
            formatTick: (value) => String(value),
            revealFraction: 1,
          });
          ctx.getImageData(0, 0, 1, 1);
          times.push(performance.now() - start);
        }
      }
      times.sort((a, b) => a - b);
      return {
        p50: percentile(times, 50),
        p95: percentile(times, 95),
        series: count,
        points: points * count,
      };
    },
    graphRedrawBench(runs = 12) {
      const width = DATA_CONFIG.graph.defaultWidthPx;
      const height = DATA_CONFIG.graph.defaultHeightPx;
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      const count = 8;
      const points = 10000;
      const series: SeriesData[] = Array.from({ length: count }, (_, idx) => {
        const t = new Float64Array(points);
        const v = new Float64Array(points);
        for (let i = 0; i < points; i += 1) {
          const x = (i / (points - 1)) * 60;
          t[i] = x;
          v[i] = Math.sin(x * (0.5 + idx * 0.13)) * (1 + idx * 0.2);
        }
        return {
          id: `bench-${idx}`,
          probeId: `bench-${idx}`,
          label: `bench-${idx}`,
          quantity: 'body.y',
          targetId: 'bench',
          unit: 'm',
          dimension: [1, 0, 0, 0, 0],
          t,
          v,
          uncertainty: null,
          gaps: [],
          samplePeriod: 0.006,
          effectivePeriod: 0.006,
          source: 'recorded' as const,
          colorToken: DATA_CONFIG.graph.palette[idx % DATA_CONFIG.graph.palette.length]!,
        };
      });
      const times: number[] = [];
      if (ctx) {
        const theme = tokens.color.themes.light;
        const colors = {
          bg: theme.surface,
          surface: theme.surface,
          text: theme.text,
          muted: theme.textMuted,
          grid: theme.border,
          axis: theme.text,
        };
        for (let run = 0; run < runs + 2; run += 1) {
          const start = performance.now();
          renderPlot(ctx, {
            width,
            height,
            series,
            fits: {},
            fitSeriesId: null,
            showResiduals: false,
            xyMode: false,
            xSeriesId: null,
            dualAxis: false,
            logX: false,
            logY: false,
            colorBlind: false,
            showErrors: false,
            cursorX: null,
            pinX: null,
            selection: null,
            markers: [],
            colors,
            xRange: null,
            selectedAxisRange: null,
            formatTick: (value) => String(value),
            revealFraction: 1,
          });
          ctx.getImageData(0, 0, 1, 1);
          const elapsed = performance.now() - start;
          if (run >= 2) times.push(elapsed);
        }
      }
      times.sort((a, b) => a - b);
      return {
        p50: percentile(times, 50),
        p95: percentile(times, 95),
        series: count,
        points: points * count,
      };
    },
    csvExportBench(rows = DATA_CONFIG.benchmark.csvRows) {
      const t = new Float64Array(rows);
      const v1 = new Float64Array(rows);
      const v2 = new Float64Array(rows);
      for (let i = 0; i < rows; i += 1) {
        const x = (i / Math.max(1, rows - 1)) * 60;
        t[i] = x;
        v1[i] = Math.sin(x) * 5;
        v2[i] = Math.cos(x) * 2;
      }
      const base: Omit<SeriesData, 'id' | 'probeId' | 'label' | 'quantity' | 'targetId'> = {
        unit: 'm',
        dimension: [1, 0, 0, 0, 0],
        t,
        v: v1,
        uncertainty: null,
        gaps: [],
        samplePeriod: 0.006,
        effectivePeriod: 0.006,
        source: 'recorded',
        colorToken: DATA_CONFIG.graph.palette[0]!,
      };
      const series: SeriesData[] = [
        {
          ...base,
          id: 'bench-csv-1',
          probeId: 'bench-csv-1',
          label: 'y',
          quantity: 'body.y',
          targetId: 'ball',
        },
        {
          ...base,
          id: 'bench-csv-2',
          probeId: 'bench-csv-2',
          label: 'speed',
          quantity: 'body.speed',
          targetId: 'ball',
          v: v2,
        },
      ];
      const start = performance.now();
      const csv = exportCsv(series, null, {
        sceneName: 'bench',
        sceneHash: 'bench',
        seed: 42,
        dt: 1 / 120,
        samplePeriodSec: 1 / 240,
        exportedIso: '2026-12-25T00:00:00.000Z',
      });
      const ms = performance.now() - start;
      return { ms, rows: csv.length > 0 ? rows : 0 };
    },
  };
  window.__physiaData = api;
  return () => {
    if (window.__physiaData === api) {
      delete window.__physiaData;
    }
  };
}
