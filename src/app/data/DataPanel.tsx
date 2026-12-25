import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { APP_VERSION } from '../../config/app';
import { DATA_CONFIG, type FitModelId } from '../../config/data';
import {
  exportCsv as buildCsv,
  fitEquationText,
  fitVerdict,
  formatTickValue,
  type FitResult,
} from '../../data/analysis';
import { buildFreeFallFixture } from '../../data/demo';
import { autoView } from '../../data/graph-view';
import { getQuantity } from '../../data/quantities';
import { Button } from '../../design/components';
import { tokens } from '../../design/tokens';
import { useI18n, type TranslationKey } from '../../i18n';
import { hashState } from '../../sim/hash';
import { exportSceneJson } from '../../sim/persistence';
import { acquireAttractBlock } from '../../state/activity';
import {
  bindDataClient,
  getClient,
  seriesFromId,
  statsForSeries,
  useDataStore,
  type DataSource,
} from '../../state/data';
import { modeForLab, useSettingsStore } from '../../state/settings';
import { useToastStore } from '../../state/toasts';
import { readScreenshotParams } from '../screenshot-mode';
import { installDataBridge } from './bench-bridge';
import { downloadBlob, downloadText } from './download';
import { renderPlot, type PlotColors } from './graph-render';
import { GraphCanvas } from './GraphCanvas';
import { ImportDialog } from './ImportDialog';
import { Instruments } from './Instruments';
import { translateDataLabel } from './labels';
import { ProbeDialog } from './ProbeDialog';
import { ReportDialog } from './ReportDialog';
import { useActiveLab } from './useActiveLab';
import type { SeriesData } from '../../data/recorder';
import type { DataRecordingRefIR, ProbeIR, SceneDocument } from '../../sim/ir';

type PanelTab = 'graph' | 'analysis' | 'instruments' | 'export';
type PngScale = 1 | 2 | 3;
type PngBg = 'white' | 'dark' | 'transparent';

function useUrlInit() {
  return useMemo(() => {
    if (typeof window === 'undefined') {
      return {
        screenshot: readScreenshotParams(''),
        hasDataParam: false,
        dataParam: null as string | null,
        dockParam: null as string | null,
        demoParam: null as string | null,
        dualParam: false,
      };
    }
    const params = new URLSearchParams(window.location.search);
    return {
      screenshot: readScreenshotParams(window.location.search),
      hasDataParam: params.has('data'),
      dataParam: params.get('data'),
      dockParam: params.get('dock'),
      demoParam: params.get('data-demo'),
      dualParam: params.get('dual') === '1',
    };
  }, []);
}

function applyPayloadToStore(
  payload: Parameters<ReturnType<typeof useDataStore.getState>['applyPayload']>[0],
) {
  useDataStore.getState().applyPayload(payload);
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function safeFilename(name: string): string {
  const cleaned = name
    .trim()
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned.length > 0 ? cleaned : 'scene';
}

function pngColors(mode: PngBg): PlotColors {
  const light = tokens.color.themes.light;
  const dark = tokens.color.themes.dark;
  if (mode === 'white') {
    return {
      bg: light.surface,
      surface: light.surface,
      text: light.text,
      muted: light.textMuted,
      grid: light.border,
      axis: light.text,
    };
  }
  if (mode === 'dark') {
    return {
      bg: dark.bg,
      surface: dark.surface,
      text: dark.text,
      muted: dark.textMuted,
      grid: dark.border,
      axis: dark.text,
    };
  }
  const style = typeof document !== 'undefined' ? getComputedStyle(document.documentElement) : null;
  const read = (name: string, fallback: string) => style?.getPropertyValue(name).trim() || fallback;
  return {
    bg: 'rgba(0,0,0,0)',
    surface: 'rgba(0,0,0,0)',
    text: read('--color-text', light.text),
    muted: read('--color-text-muted', light.textMuted),
    grid: read('--color-border', light.border),
    axis: read('--color-text', light.text),
  };
}

function FitCard({
  fit,
  series,
  model,
}: {
  readonly fit: FitResult;
  readonly series: SeriesData;
  readonly model: FitModelId;
}) {
  const { t, number } = useI18n();
  if (!fit.ok) {
    return (
      <div className="data-error" role="alert" data-testid="fit-error">
        {fit.warnings.map((warning) => (
          <p key={warning}>{t(warning as TranslationKey)}</p>
        ))}
      </div>
    );
  }
  const verdict = fitVerdict(fit.r2);
  const verdictKey: TranslationKey =
    verdict === 'veryGood'
      ? 'data.analysis.verdictVeryGood'
      : verdict === 'roughly'
        ? 'data.analysis.verdictRoughly'
        : 'data.analysis.verdictPoorly';
  const paramNames: Record<FitModelId, readonly string[]> = {
    linear: ['b', 'm'],
    quadratic: ['c', 'b', 'a'],
    exponential: ['A', 'k'],
    power: ['A', 'k'],
    sine: ['offset', 'amplitude', 'ω', 'φ'],
  };
  return (
    <div className="data-fit" data-testid="fit-result">
      <div className="data-fit__equation">
        <strong>{t('data.analysis.equation')}:</strong>{' '}
        <code dir="ltr">{fitEquationText(fit)}</code>{' '}
        <span className="data-hint">({series.unit}, s)</span>
      </div>
      <p className="data-fit__verdict" data-testid="fit-verdict">
        {t(verdictKey)}
      </p>
      <div className="data-fit__metrics num">
        <span>
          {t('data.analysis.r2')} = {number(fit.r2, { maximumFractionDigits: 5 })}
        </span>
        <span>
          {t('data.analysis.rmse')} = {number(fit.rmse, { maximumFractionDigits: 4 })}
        </span>
        <span>
          {t('data.analysis.n')} = {number(fit.n, { maximumFractionDigits: 0 })}
        </span>
        <span>
          {t('data.analysis.range')} = {number(fit.range[0], { maximumFractionDigits: 2 })} …{' '}
          {number(fit.range[1], { maximumFractionDigits: 2 })} s
        </span>
      </div>
      <table className="data-table data-table--compact num">
        <thead>
          <tr>
            <th>{t('data.analysis.params')}</th>
            <th>±</th>
          </tr>
        </thead>
        <tbody>
          {fit.params.map((param, index) => {
            const se = fit.paramStdErr[index];
            return (
              <tr key={index}>
                <td>
                  {paramNames[fit.model]?.[index] ?? `p${index}`} ={' '}
                  {number(param, { maximumFractionDigits: 5 })}
                </td>
                <td>
                  {se !== undefined && Number.isFinite(se)
                    ? number(se, { maximumFractionDigits: 4 })
                    : t('data.analysis.uncertaintyUnavailable')}
                </td>
              </tr>
            );
          })}
          {fit.model === 'sine' && fit.params[2] !== undefined ? (
            <tr>
              <td>f = {number(fit.params[2]! / (2 * Math.PI), { maximumFractionDigits: 4 })} Hz</td>
              <td>—</td>
            </tr>
          ) : null}
        </tbody>
      </table>
      <p className="data-hint">{t('data.analysis.uncertaintyNote')}</p>
      <p className="data-hint">{t('data.analysis.extrapolation')}</p>
      <p className="data-hint">
        {t('data.analysis.model')}: {model}
      </p>
    </div>
  );
}

export function DataPanel() {
  const { t, number } = useI18n();
  const { screenshot, hasDataParam, dataParam, dockParam, demoParam, dualParam } = useUrlInit();
  const { client, renderer } = useActiveLab();
  const probes = useDataStore((state) => state.probes);
  const targets = useDataStore((state) => state.targets);
  const live = useDataStore((state) => state.live);
  const session = useDataStore((state) => state.session);
  const series = useDataStore((state) => state.series);
  const scene = useDataStore((state) => state.scene);
  const fits = useDataStore((state) => state.fits);
  const graphLayout = useDataStore((state) => state.graphLayout);
  const samplePeriodSec = useDataStore((state) => state.samplePeriodSec);
  const thresholds = useDataStore((state) => state.thresholds);
  const simTime = useDataStore((state) => state.simTime);
  const activeProbeId = useDataStore((state) => state.activeProbeId);
  const activeProbe = probes.find((p) => p.id === activeProbeId) ?? probes[0] ?? null;
  const pushToast = useToastStore((state) => state.pushToast);
  const colorBlind = useSettingsStore((state) => state.settings.colorBlindPalette);
  const mode = useSettingsStore((state) => modeForLab(state.settings, scene?.lab ?? 'mechanics'));

  const [open, setOpen] = useState<boolean>(() => hasDataParam);
  const [tab, setTab] = useState<PanelTab>(() => {
    if (dataParam === 'fit') return 'analysis';
    if (dataParam === 'report' || dataParam === 'export') return 'export';
    if (dataParam === 'instruments') return 'instruments';
    return 'graph';
  });
  const [viewMode, setViewMode] = useState<'time' | 'xy' | 'table'>('time');
  const [hiddenIds, setHiddenIds] = useState<ReadonlySet<string>>(() => new Set());
  const [showErrors, setShowErrors] = useState(false);
  const [showResiduals, setShowResiduals] = useState(true);
  const [logX, setLogX] = useState(false);
  const [logY, setLogY] = useState(false);
  const [dualAxis, setDualAxis] = useState<boolean>(() => dualParam);
  const [selectionRange, setSelectionRange] = useState<readonly [number, number] | null>(null);
  const [selectedSeriesId, setSelectedSeriesId] = useState<string>('');
  const [fitModel, setFitModel] = useState<FitModelId>('quadratic');
  const fitModels = useMemo<readonly FitModelId[]>(
    () =>
      mode === 'advanced'
        ? ['linear', 'quadratic', 'exponential', 'power', 'sine']
        : ['linear', 'quadratic'],
    [mode],
  );
  const effectiveFitModel: FitModelId = fitModels.includes(fitModel) ? fitModel : 'quadratic';
  const [derivedMethod, setDerivedMethod] = useState<
    'derivative' | 'integral' | 'movingAverage' | 'savgol'
  >('derivative');
  const [smoothMethod, setSmoothMethod] = useState<'movingAverage' | 'savgol'>('movingAverage');
  const [smoothWindow, setSmoothWindow] = useState('7');
  const [thresholdText, setThresholdText] = useState('');
  const [probeOpen, setProbeOpen] = useState(false);
  const [probeInitialQuantity, setProbeInitialQuantity] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [recordChoice, setRecordChoice] = useState(false);
  const [clearConfirm, setClearConfirm] = useState(false);
  const [embed, setEmbed] = useState(false);
  const [embedConfirm, setEmbedConfirm] = useState(false);
  const [pngScale, setPngScale] = useState<PngScale>(2);
  const [pngBg, setPngBg] = useState<PngBg>('white');
  const [pngMode, setPngMode] = useState<'graph' | 'scene'>('graph');
  const [exportChecks, setExportChecks] = useState<Record<string, boolean>>({});
  const [resetSignal, setResetSignal] = useState(0);
  const restoredLabRef = useRef<string | null>(null);
  const hiddenForScreenshot = screenshot.active && !hasDataParam;

  const stableOnSelection = useCallback((range: readonly [number, number] | null) => {
    setSelectionRange(range);
  }, []);

  useEffect(() => {
    if (hiddenForScreenshot) return;
    if (!client) return;
    const listener = (payload: Parameters<typeof applyPayloadToStore>[0]) =>
      applyPayloadToStore(payload);
    bindDataClient(client);
    client.setDataListener(listener);
    client.requestData();
    return () => {
      client.setDataListener(null);
      if (getClient() === client) bindDataClient(null);
    };
  }, [client, hiddenForScreenshot]);

  useEffect(() => {
    if (hiddenForScreenshot) return;
    if (!client || !scene?.lab) return;
    if (restoredLabRef.current === scene.lab) return;
    restoredLabRef.current = scene.lab;
    useDataStore.getState().restoreForLab(scene.lab);
  }, [client, scene?.lab, hiddenForScreenshot]);

  useEffect(() => {
    if (hiddenForScreenshot) return;
    if (dockParam === 'floating' || dockParam === 'bottom' || dockParam === 'side') {
      useDataStore.getState().setGraphLayout({ dock: dockParam });
    }
    if (demoParam === 'freefall') {
      const payload = buildFreeFallFixture();
      useDataStore.getState().resetAll();
      useDataStore.getState().applyPayload(payload);
      useDataStore.getState().setFit('probe-fixture-body-y', 'quadratic');
    } else if (demoParam === 'empty') {
      useDataStore.getState().resetAll();
    }
    if (dataParam === 'report') setReportOpen(true);
    if (dataParam === 'probes') setProbeOpen(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const dataStatus = session?.status ?? 'idle';
  useEffect(() => {
    if (dataStatus !== 'recording' && dataStatus !== 'paused') return;
    return acquireAttractBlock('recording');
  }, [dataStatus]);

  useEffect(() => {
    if (hiddenForScreenshot) return;
    const onOpenData = () => setOpen(true);
    const onAddProbe = (event: Event) => {
      const detail = (event as CustomEvent<{ quantityId?: string }>).detail;
      setProbeInitialQuantity(detail?.quantityId ?? null);
      setOpen(true);
      setTab('graph');
      setProbeOpen(true);
    };
    window.addEventListener('physia:data-open', onOpenData);
    window.addEventListener('physia:add-probe', onAddProbe);
    return () => {
      window.removeEventListener('physia:data-open', onOpenData);
      window.removeEventListener('physia:add-probe', onAddProbe);
    };
  }, [hiddenForScreenshot]);

  useEffect(() => {
    if (hiddenForScreenshot) return;
    if (typeof window === 'undefined') return;
    const debug = new URLSearchParams(window.location.search).get('debug') === '1';
    if (!debug && !(screenshot.active && hasDataParam)) return;
    return installDataBridge();
  }, [hiddenForScreenshot, screenshot.active, hasDataParam]);

  useEffect(() => {
    setThresholdText(
      activeProbe && thresholds[activeProbe.id] !== undefined
        ? String(thresholds[activeProbe.id])
        : '',
    );
  }, [activeProbe, thresholds]);

  const source: DataSource | null = client ?? getClient();
  const status = session?.status ?? 'idle';
  const isRecording = status === 'recording';
  const isPaused = status === 'paused';
  const isActive = isRecording || isPaused;
  const sampleCount = useMemo(() => {
    let max = 0;
    for (const probe of probes) {
      const s = series.find((cand) => cand.id === probe.id);
      if (s && s.t.length > max) max = s.t.length;
    }
    return max;
  }, [probes, series]);
  const elapsed = session ? Math.max(0, simTime - session.startedAtSimTime) : 0;
  const effectivePeriod = session?.effectivePeriod ?? samplePeriodSec;
  const requestedHz = samplePeriodSec > 0 ? 1 / samplePeriodSec : 0;
  const effectiveHz = effectivePeriod > 0 ? 1 / effectivePeriod : 0;
  const clamped = effectivePeriod > samplePeriodSec + 1e-9;
  const dropped = session?.droppedSamples ?? 0;

  const visibleSeries = useMemo(
    () => series.filter((s) => !hiddenIds.has(s.id)),
    [series, hiddenIds],
  );
  const allSeriesWithData = useMemo(() => series.filter((s) => s.t.length > 0), [series]);
  const hasAnyData = allSeriesWithData.length > 0;
  const effectiveSeriesId =
    series.find((s) => s.id === selectedSeriesId)?.id ??
    series.find((s) => s.id === activeProbe?.id)?.id ??
    series.find((s) => s.t.length > 0)?.id ??
    series[0]?.id ??
    '';
  const selectedSeries = seriesFromId(series, effectiveSeriesId);

  const xyMode = viewMode === 'xy';
  const xSeriesId =
    graphLayout.xSeriesId && visibleSeries.some((s) => s.id === graphLayout.xSeriesId)
      ? graphLayout.xSeriesId
      : (visibleSeries[0]?.id ?? null);
  const ySeriesId =
    graphLayout.ySeriesId &&
    graphLayout.ySeriesId !== xSeriesId &&
    visibleSeries.some((s) => s.id === graphLayout.ySeriesId)
      ? graphLayout.ySeriesId
      : (visibleSeries.find((s) => s.id !== xSeriesId)?.id ?? null);
  const graphSeries = xyMode
    ? ySeriesId
      ? visibleSeries.filter((s) => s.id === ySeriesId)
      : visibleSeries.filter((s) => s.id !== xSeriesId)
    : visibleSeries;
  const markers = session?.markers ?? [];

  const clipped = useMemo(() => {
    if (!visibleSeries.length) return { clippedX: 0, clippedY: 0 };
    const view = autoView(visibleSeries, {
      logX: logX && !xyMode,
      logY,
      xy: xyMode,
      ...(xSeriesId ? { xSeriesId } : {}),
    });
    return { clippedX: view.clippedX, clippedY: view.clippedY };
  }, [visibleSeries, logX, logY, xyMode, xSeriesId]);

  const hiddenUnits = useMemo(() => {
    const groups = new Map<string, string>();
    for (const s of visibleSeries) {
      const key = `${s.unit}|${s.dimension.join(',')}`;
      if (!groups.has(key)) groups.set(key, s.unit);
    }
    const list = [...groups.values()];
    const shown = dualAxis ? 2 : 1;
    return list.length > shown ? list.slice(shown) : [];
  }, [visibleSeries, dualAxis]);

  const activeStats = useMemo(() => {
    if (!selectedSeries) return null;
    return statsForSeries(selectedSeries, selectionRange ?? undefined);
  }, [selectedSeries, selectionRange]);

  const selectedFit = selectedSeries ? (fits[selectedSeries.id] ?? null) : null;

  const embedBytes = useMemo(() => {
    let total = 0;
    for (const s of allSeriesWithData) {
      total += s.t.length * 2 * 19 + 200;
    }
    return total;
  }, [allSeriesWithData]);

  if (hiddenForScreenshot && !hasDataParam) {
    return null;
  }

  const startRecording = (mode: 'replace' | 'archive') => {
    useDataStore.getState().startRecording(mode);
    setRecordChoice(false);
  };

  const onStartClick = () => {
    if (sampleCount > 0) setRecordChoice(true);
    else startRecording('replace');
  };

  const addOneTapExample = () => {
    const target =
      targets.find((cand) => cand.kind === 'body' || cand.kind === 'orbit-body') ??
      targets.find((cand) => cand.kind !== 'system') ??
      targets[0];
    if (!target) return;
    const quantity =
      target.kind === 'body' || target.kind === 'orbit-body'
        ? 'body.y'
        : target.kind === 'fluid'
          ? 'fluid.speed'
          : target.kind === 'wave'
            ? 'wave.amplitude'
            : target.kind === 'circuit'
              ? 'circuit.current'
              : 'thermo.temperature';
    useDataStore.getState().addProbe({ targetId: target.id, quantity });
    setOpen(true);
    pushToast('data.probe.exampleAdded');
  };

  const commitThreshold = () => {
    if (!activeProbe) return;
    const value = thresholdText.trim().length > 0 ? Number(thresholdText) : null;
    if (value !== null && !Number.isFinite(value)) return;
    useDataStore.getState().setThreshold(activeProbe.id, value);
  };

  const toggleSeries = (id: string) => {
    setHiddenIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const exportSeriesList = allSeriesWithData.filter((s) => exportChecks[s.id] !== false);

  const doExportCsv = () => {
    if (exportSeriesList.length === 0) {
      pushToast('data.io.exportEmpty');
      return;
    }
    const csv = buildCsv(exportSeriesList, session, {
      sceneName: scene?.name ?? 'Physia scene',
      sceneHash: scene?.hash ?? 'unknown',
      seed: scene?.seed ?? 0,
      dt: scene?.dt ?? 1 / 120,
      samplePeriodSec: effectivePeriod,
      exportedIso: new Date().toISOString(),
      appVersion: APP_VERSION,
      ...(isRecording ? { partial: true } : {}),
    });
    downloadText(
      csv,
      `physia-${safeFilename(scene?.name ?? 'scene')}-${new Date().toISOString().slice(0, 10)}.csv`,
      'text/csv',
    );
    if (isRecording) pushToast('data.io.csvPartial');
    pushToast('data.io.exportDone');
  };

  const doExportPng = async () => {
    const plotSeries = graphSeries.filter((s) => s.t.length > 0);
    if (plotSeries.length === 0) {
      pushToast('data.io.exportEmpty');
      return;
    }
    const cssW = DATA_CONFIG.graph.defaultWidthPx;
    const cssH = DATA_CONFIG.graph.defaultHeightPx;
    const colors = pngColors(pngBg);
    const graphCanvas = document.createElement('canvas');
    graphCanvas.width = cssW * pngScale;
    graphCanvas.height = cssH * pngScale;
    const gctx = graphCanvas.getContext('2d');
    if (!gctx) return;
    gctx.setTransform(pngScale, 0, 0, pngScale, 0, 0);
    renderPlot(gctx, {
      width: cssW,
      height: cssH,
      series: plotSeries,
      fits,
      fitSeriesId: selectedSeries?.id ?? null,
      showResiduals,
      xyMode,
      xSeriesId: xyMode ? xSeriesId : null,
      dualAxis,
      logX,
      logY,
      colorBlind,
      showErrors,
      cursorX: null,
      pinX: null,
      selection: null,
      markers,
      colors,
      xRange: null,
      selectedAxisRange: null,
      formatTick: formatTickValue,
      revealFraction: 1,
    });
    let finalCanvas = graphCanvas;
    if (pngMode === 'scene' && renderer) {
      try {
        const sceneBlob = await renderer.screenshot({});
        const bitmap = await createImageBitmap(sceneBlob);
        const sceneW = Math.max(bitmap.width, cssW * pngScale);
        const sceneH = Math.max(bitmap.height, cssH * pngScale);
        finalCanvas = document.createElement('canvas');
        finalCanvas.width = sceneW;
        finalCanvas.height = sceneH;
        const ctx = finalCanvas.getContext('2d');
        if (!ctx) return;
        if (pngBg !== 'transparent') {
          ctx.fillStyle = colors.bg;
          ctx.fillRect(0, 0, sceneW, sceneH);
        }
        ctx.drawImage(bitmap, 0, 0);
        const gW = Math.min(sceneW * 0.46, cssW * pngScale);
        const gH = gW * (cssH / cssW);
        const margin = Math.round(sceneW * 0.02);
        ctx.drawImage(graphCanvas, sceneW - gW - margin, sceneH - gH - margin, gW, gH);
      } catch {
        finalCanvas = graphCanvas;
      }
    }
    finalCanvas.toBlob((blob) => {
      if (blob) {
        downloadBlob(
          blob,
          `physia-${safeFilename(scene?.name ?? 'scene')}-${new Date().toISOString().slice(0, 10)}.png`,
        );
        pushToast('data.io.exportDone');
      }
    }, 'image/png');
  };

  const doSaveScene = async (embedRecording: boolean) => {
    if (!source) {
      pushToast('data.io.noScene');
      return;
    }
    const doc = await source.getDocument();
    if (!doc) {
      pushToast('data.io.noScene');
      return;
    }
    const dataProbes: ProbeIR[] = probes.map((probe) => ({
      id: probe.id,
      entityId: probe.targetId,
      quantities: [probe.quantity],
      targetId: probe.targetId,
      quantity: probe.quantity,
      colorToken: probe.colorToken,
      ...(probe.label ? { label: probe.label } : {}),
      ...(probe.uncertainty !== undefined ? { uncertainty: probe.uncertainty } : {}),
    }));
    const dataSeries = allSeriesWithData;
    const checksum = dataSeries
      .map((s) => hashState(s.v, s.t.length))
      .join('')
      .slice(0, 16);
    const refs: DataRecordingRefIR[] = session
      ? [
          {
            id: `rec-${session.id}`,
            sessionId: session.id,
            sceneHash: session.sceneHash,
            samplePeriodSec: session.effectivePeriod,
            seriesCount: dataSeries.length,
            checksum,
            ...(embedRecording
              ? {
                  embedded: {
                    series: dataSeries.map((s) => ({
                      probeId: s.probeId,
                      label: s.label,
                      quantity: s.quantity,
                      targetId: s.targetId,
                      unit: s.unit,
                      dimension: s.dimension,
                      t: Array.from(s.t),
                      v: Array.from(s.v),
                    })),
                  },
                }
              : {}),
          },
        ]
      : [];
    const nextDoc: SceneDocument = {
      ...doc,
      probes: [
        ...doc.probes.filter((existing) => !dataProbes.some((p) => p.id === existing.id)),
        ...dataProbes,
      ],
      dataGraph: graphLayout,
      dataRecordings: refs,
    };
    downloadText(
      exportSceneJson(nextDoc),
      `physia-${safeFilename(doc.name)}-data.physia.json`,
      'application/json',
    );
    setEmbedConfirm(false);
    pushToast('data.io.exportedWithProbes');
  };

  const panelClass = `data-panel glass data-panel--${graphLayout.dock}${
    graphLayout.collapsed ? ' data-panel--collapsed' : ''
  }`;
  const seriesLabel = (label: string) => translateDataLabel(label, t);
  const statusKey: TranslationKey =
    status === 'recording'
      ? 'data.status.recording'
      : status === 'paused'
        ? 'data.status.paused'
        : status === 'stopped'
          ? 'data.status.stopped'
          : probes.length > 0
            ? 'data.status.idle'
            : 'data.status.idle';

  return (
    <>
      {!open ? (
        <button
          type="button"
          className="data-launcher glass"
          onClick={() => setOpen(true)}
          title={t('data.tooltip')}
          data-testid="data-launcher"
        >
          <span className="data-launcher__dot" aria-hidden="true" />
          {t('data.open')}
          {isActive ? <span className="data-badge">{t(statusKey)}</span> : null}
        </button>
      ) : null}

      {open ? (
        <section className={panelClass} data-testid="data-panel" aria-label={t('data.title')}>
          <header className="data-panel__header">
            <div className="data-panel__title">
              <strong>{t('data.title')}</strong>
              <span className={`data-status data-status--${status}`} data-testid="data-status">
                {t(statusKey)}
              </span>
            </div>
            <div className="data-panel__header-actions">
              <button
                type="button"
                className="data-icon-btn"
                aria-label={t('data.dockFloating')}
                title={t('data.dockFloating')}
                onClick={() => useDataStore.getState().setGraphLayout({ dock: 'floating' })}
              >
                ◱
              </button>
              <button
                type="button"
                className="data-icon-btn"
                aria-label={t('data.dockBottom')}
                title={t('data.dockBottom')}
                onClick={() => useDataStore.getState().setGraphLayout({ dock: 'bottom' })}
                data-testid="data-dock-bottom"
              >
                ▭
              </button>
              <button
                type="button"
                className="data-icon-btn"
                aria-label={t('data.dockSide')}
                title={t('data.dockSide')}
                onClick={() => useDataStore.getState().setGraphLayout({ dock: 'side' })}
                data-testid="data-dock-side"
              >
                ▯
              </button>
              <button
                type="button"
                className="data-icon-btn"
                aria-label={graphLayout.collapsed ? t('data.expand') : t('data.collapse')}
                title={graphLayout.collapsed ? t('data.expand') : t('data.collapse')}
                onClick={() =>
                  useDataStore.getState().setGraphLayout({ collapsed: !graphLayout.collapsed })
                }
                data-testid="data-collapse"
              >
                {graphLayout.collapsed ? '▾' : '▴'}
              </button>
              <button
                type="button"
                className="data-icon-btn"
                aria-label={t('data.close')}
                title={t('data.close')}
                onClick={() => setOpen(false)}
                data-testid="data-close"
              >
                ✕
              </button>
            </div>
          </header>

          <div className="data-panel__controls">
            {isRecording ? (
              <button
                type="button"
                className="btn btn--secondary btn--small data-rec-btn data-rec-btn--on"
                onClick={() => useDataStore.getState().pauseRecording()}
                data-testid="data-pause"
              >
                {t('data.pause')}
              </button>
            ) : isPaused ? (
              <button
                type="button"
                className="btn btn--primary btn--small"
                onClick={() => useDataStore.getState().resumeRecording()}
                data-testid="data-resume"
              >
                {t('data.resume')}
              </button>
            ) : (
              <button
                type="button"
                className="btn btn--primary btn--small data-rec-btn"
                onClick={onStartClick}
                disabled={probes.length === 0}
                data-testid="data-record"
              >
                <span className="data-rec-dot" aria-hidden="true" />
                {t('data.record')}
              </button>
            )}
            {isActive ? (
              <>
                <button
                  type="button"
                  className="btn btn--secondary btn--small"
                  onClick={() => useDataStore.getState().stopRecording()}
                  data-testid="data-stop"
                >
                  {t('data.stop')}
                </button>
                <button
                  type="button"
                  className="btn btn--secondary btn--small"
                  onClick={() => useDataStore.getState().markFlag(t('data.flag'))}
                  data-testid="data-flag"
                >
                  {t('data.flag')}
                </button>
              </>
            ) : null}
            {probes.length > 0 ? (
              <button
                type="button"
                className="btn btn--secondary btn--small"
                onClick={() => setProbeOpen(true)}
                data-testid="data-add-probe"
              >
                {t('data.probe.add')}
              </button>
            ) : null}
            <span className="data-controls__meta num" data-testid="data-samples">
              {t('data.simTime', { time: number(elapsed, { maximumFractionDigits: 2 }) })} ·{' '}
              {t('data.samples', { count: number(sampleCount, { maximumFractionDigits: 0 }) })}
            </span>
          </div>

          {recordChoice ? (
            <div
              className="data-choice"
              role="alertdialog"
              aria-label={t('data.recordChoice.title')}
            >
              <p>
                <strong>{t('data.recordChoice.title')}</strong> {t('data.recordChoice.body')}
              </p>
              <div className="data-toolbar">
                <Button
                  variant="primary"
                  onClick={() => startRecording('archive')}
                  data-testid="data-record-archive"
                >
                  {t('data.archive')}
                </Button>
                <Button
                  variant="secondary"
                  onClick={() => startRecording('replace')}
                  data-testid="data-record-replace"
                >
                  {t('data.replace')}
                </Button>
                <Button variant="ghost" onClick={() => setRecordChoice(false)}>
                  {t('data.io.cancel')}
                </Button>
              </div>
            </div>
          ) : null}

          {!graphLayout.collapsed ? (
            <div className="data-panel__body">
              <div className="data-tabs" role="tablist">
                {(
                  [
                    ['graph', 'data.graph.time'],
                    ['analysis', 'data.analysis.title'],
                    ['instruments', 'data.instruments.title'],
                    ['export', 'data.io.title'],
                  ] as readonly [PanelTab, TranslationKey][]
                ).map(([id, key]) => (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={tab === id}
                    className={`data-tab${tab === id ? ' data-tab--active' : ''}`}
                    onClick={() => setTab(id)}
                    data-testid={`data-tab-${id}`}
                  >
                    {t(key)}
                  </button>
                ))}
              </div>

              {tab === 'graph' ? (
                <div className="data-tabpane" data-testid="data-pane-graph">
                  <div className="data-sampling-row">
                    <label className="data-field data-field--inline">
                      <span>{t('data.sampling.period')}</span>
                      <select
                        value={String(
                          DATA_CONFIG.sampling.periodsSec.findIndex(
                            (p) => Math.abs(p - samplePeriodSec) < 1e-9,
                          ),
                        )}
                        disabled={isActive || probes.length === 0}
                        onChange={(event) => {
                          const idx = Number(event.target.value);
                          const next = DATA_CONFIG.sampling.periodsSec[idx];
                          if (next !== undefined) {
                            useDataStore.getState().setSamplePeriod(next);
                          }
                        }}
                        data-testid="data-sample-period"
                      >
                        {DATA_CONFIG.sampling.periodsSec.map((period, index) => (
                          <option key={period} value={String(index)}>
                            {number(1 / period, { maximumFractionDigits: 0 })} Hz ·{' '}
                            {number(period, { maximumFractionDigits: 4 })} s
                          </option>
                        ))}
                      </select>
                    </label>
                    {activeProbe ? (
                      <label className="data-field data-field--inline">
                        <span>{t('data.sampling.threshold')}</span>
                        <input
                          type="number"
                          step="any"
                          value={thresholdText}
                          placeholder={t('data.sampling.autoThreshold')}
                          onChange={(event) => setThresholdText(event.target.value)}
                          onBlur={commitThreshold}
                          onKeyDown={(event) => {
                            if (event.key === 'Enter') commitThreshold();
                          }}
                          style={{ width: '5.5rem' }}
                          data-testid="data-threshold"
                        />
                      </label>
                    ) : null}
                  </div>
                  <p className="data-hint" data-testid="data-rate-note">
                    {clamped
                      ? t('data.clampedNote', {
                          requested: number(requestedHz, { maximumFractionDigits: 0 }),
                          effective: number(effectiveHz, { maximumFractionDigits: 0 }),
                        })
                      : session && Math.abs(effectivePeriod - (scene?.dt ?? 0)) < 1e-9
                        ? t('data.sampleEveryStep', {
                            hz: number(effectiveHz, { maximumFractionDigits: 0 }),
                          })
                        : t('data.effectiveRate', {
                            hz: number(effectiveHz, { maximumFractionDigits: 1 }),
                          })}
                    {dropped > 0 ? ` ${t('data.dropped', { count: dropped })}` : ''}
                  </p>
                  {session?.capReached ? (
                    <p className="data-error" role="alert" data-testid="data-cap-reached">
                      {t('data.sampling.capReached')}
                    </p>
                  ) : null}

                  {probes.length === 0 && series.length === 0 ? (
                    <div className="data-empty" data-testid="data-empty">
                      <p>{t('data.probe.none')}</p>
                      <div className="data-toolbar">
                        <Button
                          variant="primary"
                          onClick={() => setProbeOpen(true)}
                          data-testid="data-add-probe-empty"
                        >
                          {t('data.probe.add')}
                        </Button>
                        <Button
                          variant="secondary"
                          onClick={addOneTapExample}
                          data-testid="data-one-tap-example"
                        >
                          {t('data.probe.example')}
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="data-legend" data-testid="data-legend">
                        {series.map((s) => {
                          const probe = probes.find((p) => p.id === s.id);
                          const isProbe = Boolean(probe);
                          const def = probe ? getQuantity(probe.quantity) : null;
                          const liveValue = probe ? live[probe.id] : undefined;
                          const label = seriesLabel(s.label);
                          const hidden = hiddenIds.has(s.id);
                          return (
                            <div
                              key={s.id}
                              className={`data-chip${hidden ? ' data-chip--hidden' : ''}${
                                selectedSeries?.id === s.id ? ' data-chip--active' : ''
                              }`}
                              data-testid={`data-chip-${s.id}`}
                            >
                              <button
                                type="button"
                                className="data-chip__main"
                                onClick={() => {
                                  useDataStore.getState().setActiveProbe(probe?.id ?? null);
                                  setSelectedSeriesId(s.id);
                                }}
                                title={def ? t(def.formulaKey as TranslationKey) : label}
                              >
                                <span
                                  className="data-chip__swatch"
                                  style={{ backgroundColor: s.colorToken }}
                                  aria-hidden="true"
                                />
                                <span className="data-chip__label">{label}</span>
                              </button>
                              <span className="data-chip__value num">
                                {probe ? (
                                  liveValue === null || liveValue === undefined ? (
                                    <span title={t('data.probe.targetGone')}>—</span>
                                  ) : (
                                    `${number(liveValue, { maximumFractionDigits: 3 })} ${s.unit}`
                                  )
                                ) : (
                                  `${number(s.v.length, { maximumFractionDigits: 0 })} pts`
                                )}
                              </span>
                              {probe ? (
                                <span className="data-chip__uncertainty">
                                  {probe.uncertainty !== undefined ? `±${probe.uncertainty}` : ''}
                                </span>
                              ) : null}
                              <button
                                type="button"
                                className="data-icon-btn data-icon-btn--tiny"
                                aria-label={hidden ? t('data.probe.show') : t('data.probe.hide')}
                                aria-pressed={hidden}
                                title={hidden ? t('data.probe.show') : t('data.probe.hide')}
                                onClick={() => toggleSeries(s.id)}
                                data-testid={`data-eye-${s.id}`}
                              >
                                {hidden ? '◌' : '◉'}
                              </button>
                              <button
                                type="button"
                                className="data-icon-btn data-icon-btn--tiny"
                                aria-label={t('data.analysis.fit')}
                                title={t('data.analysis.fit')}
                                onClick={() => {
                                  setSelectedSeriesId(s.id);
                                  setTab('analysis');
                                }}
                                data-testid={`data-chip-fit-${s.id}`}
                              >
                                ∿
                              </button>
                              {isProbe && probe ? (
                                <button
                                  type="button"
                                  className="data-icon-btn data-icon-btn--tiny"
                                  aria-label={t('data.probe.remove')}
                                  title={t('data.probe.remove')}
                                  onClick={() => useDataStore.getState().removeProbe(probe.id)}
                                  data-testid={`data-remove-${s.id}`}
                                >
                                  ✕
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  className="data-icon-btn data-icon-btn--tiny"
                                  aria-label={t('data.io.deleteSeries')}
                                  title={t('data.io.deleteSeries')}
                                  onClick={() => useDataStore.getState().removeExtraSeries(s.id)}
                                  data-testid={`data-remove-${s.id}`}
                                >
                                  ✕
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>

                      <div className="data-view-row">
                        <div
                          className="data-segmented"
                          role="group"
                          aria-label={t('data.graph.time')}
                        >
                          {(
                            [
                              ['time', 'data.graph.time'],
                              ['xy', 'data.graph.xy'],
                              ['table', 'data.graph.table'],
                            ] as readonly ['time' | 'xy' | 'table', TranslationKey][]
                          ).map(([mode, key]) => (
                            <button
                              key={mode}
                              type="button"
                              className={`data-seg${viewMode === mode ? ' data-seg--active' : ''}`}
                              aria-pressed={viewMode === mode}
                              onClick={() => setViewMode(mode)}
                              data-testid={`data-view-${mode}`}
                            >
                              {t(key)}
                            </button>
                          ))}
                        </div>
                        {viewMode !== 'table' ? (
                          <button
                            type="button"
                            className="btn btn--secondary btn--small"
                            onClick={() => setResetSignal((v) => v + 1)}
                            data-testid="data-reset-view"
                          >
                            {t('data.graph.reset')}
                          </button>
                        ) : null}
                        {viewMode !== 'table' ? (
                          <div className="data-view-toggles">
                            <label className="data-check">
                              <input
                                type="checkbox"
                                checked={logX}
                                onChange={(event) => setLogX(event.target.checked)}
                                data-testid="data-log-x"
                              />
                              {t('data.graph.logX')}
                            </label>
                            <label className="data-check">
                              <input
                                type="checkbox"
                                checked={logY}
                                onChange={(event) => setLogY(event.target.checked)}
                                data-testid="data-log-y"
                              />
                              {t('data.graph.logY')}
                            </label>
                            <label className="data-check">
                              <input
                                type="checkbox"
                                checked={dualAxis}
                                onChange={(event) => setDualAxis(event.target.checked)}
                                data-testid="data-dual-axis"
                              />
                              {t('data.graph.dualAxis')}
                            </label>
                            <label className="data-check">
                              <input
                                type="checkbox"
                                checked={showErrors}
                                onChange={(event) => setShowErrors(event.target.checked)}
                                data-testid="data-show-errors"
                              />
                              {t('data.graph.errorBars')}
                            </label>
                          </div>
                        ) : null}
                      </div>

                      {viewMode === 'xy' ? (
                        <div className="data-sampling-row">
                          <label className="data-field data-field--inline">
                            <span>{t('data.graph.xAxisSeries')}</span>
                            <select
                              value={xSeriesId ?? ''}
                              onChange={(event) =>
                                useDataStore
                                  .getState()
                                  .setGraphLayout({ xMode: 'xy', xSeriesId: event.target.value })
                              }
                              data-testid="data-xy-x"
                            >
                              {visibleSeries.map((s) => (
                                <option key={s.id} value={s.id}>
                                  {seriesLabel(s.label)}
                                </option>
                              ))}
                            </select>
                          </label>
                          <label className="data-field data-field--inline">
                            <span>{t('data.graph.yAxisSeries')}</span>
                            <select
                              value={ySeriesId ?? ''}
                              onChange={(event) =>
                                useDataStore
                                  .getState()
                                  .setGraphLayout({ xMode: 'xy', ySeriesId: event.target.value })
                              }
                              data-testid="data-xy-y"
                            >
                              {visibleSeries.map((s) => (
                                <option key={s.id} value={s.id}>
                                  {seriesLabel(s.label)}
                                </option>
                              ))}
                            </select>
                          </label>
                        </div>
                      ) : null}

                      {viewMode === 'table' ? (
                        <DataTableView seriesList={visibleSeries} />
                      ) : !hasAnyData ? (
                        <div className="data-empty" data-testid="data-graph-empty">
                          <p>{t('data.graph.empty')}</p>
                          {probes.length === 0 ? (
                            <Button variant="secondary" onClick={() => setProbeOpen(true)}>
                              {t('data.probe.add')}
                            </Button>
                          ) : null}
                        </div>
                      ) : (
                        <>
                          <GraphCanvas
                            key={`${viewMode}-${xyMode ? 'xy' : 'time'}-${resetSignal}`}
                            seriesList={graphSeries}
                            fits={fits}
                            fitSeriesId={selectedSeries?.id ?? null}
                            showResiduals={showResiduals}
                            xyMode={xyMode}
                            xSeriesId={xyMode ? xSeriesId : null}
                            dualAxis={dualAxis}
                            logX={logX}
                            logY={logY}
                            markers={markers}
                            showErrors={showErrors}
                            height={DATA_CONFIG.graph.panelGraphHeightPx}
                            onSelection={stableOnSelection}
                            testId="data-graph"
                            title={`${t('data.graph.zoomHint')} ${t('data.graph.rtlNote')}`}
                          />
                          {clipped.clippedX > 0 || clipped.clippedY > 0 ? (
                            <p className="data-warning" data-testid="data-log-clipped">
                              {t('data.graph.logClipped', {
                                count: clipped.clippedX + clipped.clippedY,
                              })}
                            </p>
                          ) : null}
                          {hiddenUnits.length > 0 ? (
                            <p className="data-warning" data-testid="data-hidden-units">
                              {t('data.graph.hiddenUnits', { units: hiddenUnits.join(', ') })}
                            </p>
                          ) : null}
                        </>
                      )}

                      {selectionRange && activeStats ? (
                        <div className="data-stats" data-testid="data-selection-stats">
                          <h4>
                            {t('data.graph.statsTitle')}{' '}
                            <span className="num">
                              ({number(selectionRange[0], { maximumFractionDigits: 2 })} …{' '}
                              {number(selectionRange[1], { maximumFractionDigits: 2 })} s)
                            </span>
                          </h4>
                          <StatsGrid stats={activeStats} unit={selectedSeries?.unit ?? ''} />
                        </div>
                      ) : null}
                    </>
                  )}
                </div>
              ) : null}

              {tab === 'analysis' ? (
                <div className="data-tabpane" data-testid="data-pane-analysis">
                  {series.length === 0 ? (
                    <p className="data-hint">{t('data.analysis.needSeries')}</p>
                  ) : (
                    <>
                      <div className="data-toolbar">
                        <label className="data-field data-field--inline">
                          <span>{t('data.analysis.series')}</span>
                          <select
                            value={effectiveSeriesId}
                            onChange={(event) => setSelectedSeriesId(event.target.value)}
                            data-testid="analysis-series"
                          >
                            {series.map((s) => (
                              <option key={s.id} value={s.id}>
                                {seriesLabel(s.label)}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="data-field data-field--inline">
                          <span>{t('data.analysis.model')}</span>
                          <select
                            value={effectiveFitModel}
                            onChange={(event) => setFitModel(event.target.value as FitModelId)}
                            data-testid="analysis-model"
                          >
                            {(
                              [
                                ['linear', 'data.fit.linear'],
                                ['quadratic', 'data.fit.quadratic'],
                                ['exponential', 'data.fit.exponential'],
                                ['power', 'data.fit.power'],
                                ['sine', 'data.fit.sine'],
                              ] as readonly [FitModelId, TranslationKey][]
                            )
                              .filter(([id]) => fitModels.includes(id))
                              .map(([id, key]) => (
                                <option key={id} value={id}>
                                  {t(key)}
                                </option>
                              ))}
                          </select>
                        </label>
                        <button
                          type="button"
                          className="btn btn--primary btn--small"
                          disabled={!selectedSeries || !selectedSeries.t.length}
                          onClick={() => {
                            if (!selectedSeries) return;
                            setSelectedSeriesId(selectedSeries.id);
                            useDataStore.getState().setFit(selectedSeries.id, effectiveFitModel);
                          }}
                          data-testid="analysis-fit"
                        >
                          {t('data.analysis.fit')}
                        </button>
                        <label className="data-check">
                          <input
                            type="checkbox"
                            checked={showResiduals}
                            onChange={(event) => setShowResiduals(event.target.checked)}
                            data-testid="analysis-residuals"
                          />
                          {t('data.analysis.residuals')}
                        </label>
                      </div>
                      <p className="data-hint">{t('data.analysis.fitSelection')}</p>
                      {selectedSeries && selectedFit ? (
                        <>
                          <FitCard
                            fit={selectedFit}
                            series={selectedSeries}
                            model={selectedFit.model}
                          />
                          <button
                            type="button"
                            className="data-link-btn"
                            onClick={() => useDataStore.getState().clearFit(selectedSeries.id)}
                            data-testid="analysis-clear-fit"
                          >
                            {t('data.analysis.clearFit')}
                          </button>
                        </>
                      ) : (
                        <p className="data-hint">{t('data.analysis.noFit')}</p>
                      )}
                      <div className="data-toolbar">
                        <label className="data-field data-field--inline">
                          <span>{t('data.analysis.derivative')}</span>
                          <select
                            value={
                              derivedMethod === 'savgol' || derivedMethod === 'movingAverage'
                                ? 'smooth'
                                : derivedMethod
                            }
                            onChange={(event) => {
                              const value = event.target.value;
                              if (value === 'smooth') setDerivedMethod(smoothMethod);
                              else setDerivedMethod(value as 'derivative' | 'integral');
                            }}
                            data-testid="analysis-derived-method"
                          >
                            <option value="derivative">{t('data.analysis.derivative')}</option>
                            <option value="integral">{t('data.analysis.integral')}</option>
                            <option value="smooth">{t('data.analysis.smooth')}</option>
                          </select>
                        </label>
                        {derivedMethod === 'savgol' || derivedMethod === 'movingAverage' ? (
                          <>
                            <label className="data-field data-field--inline">
                              <span>{t('data.analysis.smoothMethod')}</span>
                              <select
                                value={smoothMethod}
                                onChange={(event) => {
                                  const value = event.target.value as 'movingAverage' | 'savgol';
                                  setSmoothMethod(value);
                                  setDerivedMethod(value);
                                }}
                              >
                                <option value="movingAverage">
                                  {t('data.analysis.movingAvg')}
                                </option>
                                <option value="savgol">{t('data.analysis.savgol')}</option>
                              </select>
                            </label>
                            <label className="data-field data-field--inline">
                              <span>{t('data.analysis.window')}</span>
                              <input
                                type="number"
                                min="1"
                                max="31"
                                value={smoothWindow}
                                onChange={(event) => setSmoothWindow(event.target.value)}
                                style={{ width: '4rem' }}
                              />
                            </label>
                          </>
                        ) : null}
                        <button
                          type="button"
                          className="btn btn--secondary btn--small"
                          disabled={!selectedSeries || !selectedSeries.t.length}
                          onClick={() => {
                            if (!selectedSeries) return;
                            const win = Number(smoothWindow);
                            useDataStore
                              .getState()
                              .addDerivedSeries(
                                selectedSeries.id,
                                derivedMethod,
                                derivedMethod === 'savgol' || derivedMethod === 'movingAverage'
                                  ? { window: Number.isFinite(win) ? win : 7 }
                                  : {},
                              );
                            pushToast('data.analysis.derivedAdded');
                          }}
                          data-testid="analysis-add-derived"
                        >
                          {t('data.analysis.derivative')} / {t('data.analysis.integral')}/{'{'}
                          {t('data.analysis.smooth')}
                          {'}'}
                        </button>
                      </div>
                      {selectedSeries && activeStats ? (
                        <div className="data-stats" data-testid="data-series-stats">
                          <h4>{t('data.graph.statsFull')}</h4>
                          <StatsGrid stats={activeStats} unit={selectedSeries.unit} />
                        </div>
                      ) : null}
                    </>
                  )}
                </div>
              ) : null}

              {tab === 'instruments' ? (
                <div className="data-tabpane" data-testid="data-pane-instruments">
                  <Instruments renderer={renderer} source={source} />
                </div>
              ) : null}

              {tab === 'export' ? (
                <div className="data-tabpane" data-testid="data-pane-export">
                  <h4>{t('data.io.csv')}</h4>
                  <div className="data-export-series">
                    {allSeriesWithData.length === 0 ? (
                      <p className="data-hint">{t('data.io.exportEmpty')}</p>
                    ) : (
                      allSeriesWithData.map((s) => (
                        <label key={s.id} className="data-check">
                          <input
                            type="checkbox"
                            checked={exportChecks[s.id] !== false}
                            onChange={(event) =>
                              setExportChecks((prev) => ({ ...prev, [s.id]: event.target.checked }))
                            }
                          />
                          <span
                            className="data-chip__swatch"
                            style={{ backgroundColor: s.colorToken }}
                            aria-hidden="true"
                          />
                          {seriesLabel(s.label)} ({s.t.length})
                        </label>
                      ))
                    )}
                  </div>
                  <div className="data-toolbar">
                    <Button variant="primary" onClick={doExportCsv} data-testid="export-csv">
                      {t('data.io.csv')}
                    </Button>
                    {mode === 'advanced' ? (
                      <Button
                        variant="secondary"
                        onClick={() => setImportOpen(true)}
                        data-testid="open-import"
                      >
                        {t('data.io.importCsv')}
                      </Button>
                    ) : (
                      <Button
                        variant="ghost"
                        onClick={() =>
                          void useSettingsStore.getState().updateSettings({ mode: 'advanced' })
                        }
                        data-testid="switch-mode-advanced"
                      >
                        {t('mode.switch', { mode: t('mode.advanced') })}
                      </Button>
                    )}
                    <Button
                      variant="secondary"
                      onClick={() => setReportOpen(true)}
                      data-testid="open-report"
                    >
                      {t('data.io.reportTitle')}
                    </Button>
                  </div>
                  <p className="data-hint">{t('data.io.csvPartial')}</p>

                  <h4>{t('data.io.png')}</h4>
                  <div className="data-toolbar">
                    <label className="data-field data-field--inline">
                      <span>{t('data.io.pngScale')}</span>
                      <select
                        value={String(pngScale)}
                        onChange={(event) => setPngScale(Number(event.target.value) as PngScale)}
                        data-testid="png-scale"
                      >
                        <option value="1">1×</option>
                        <option value="2">2×</option>
                        <option value="3">3×</option>
                      </select>
                    </label>
                    <label className="data-field data-field--inline">
                      <span>{t('data.io.png')}</span>
                      <select
                        value={pngBg}
                        onChange={(event) => setPngBg(event.target.value as PngBg)}
                        data-testid="png-bg"
                      >
                        <option value="white">{t('data.io.bgWhite')}</option>
                        <option value="dark">{t('data.io.bgDark')}</option>
                        <option value="transparent">{t('data.io.bgTransparent')}</option>
                      </select>
                    </label>
                    <label className="data-field data-field--inline">
                      <span>{t('data.io.png')}</span>
                      <select
                        value={pngMode}
                        onChange={(event) => setPngMode(event.target.value as 'graph' | 'scene')}
                        data-testid="png-mode"
                      >
                        <option value="graph">{t('data.io.pngGraph')}</option>
                        <option value="scene">{t('data.io.pngSceneGraph')}</option>
                      </select>
                    </label>
                    <Button
                      variant="secondary"
                      onClick={() => void doExportPng()}
                      data-testid="export-png"
                    >
                      {t('data.io.exportPng')}
                    </Button>
                  </div>

                  <h4>{t('data.io.saveScene')}</h4>
                  <label className="data-check">
                    <input
                      type="checkbox"
                      checked={embed}
                      onChange={(event) => {
                        setEmbed(event.target.checked);
                        setEmbedConfirm(false);
                      }}
                      data-testid="save-embed"
                    />
                    {t('data.io.saveSceneEmbed')}
                  </label>
                  <p className="data-hint num">
                    {t('data.io.embedSize', { size: formatBytes(embedBytes) })}
                  </p>
                  {embedConfirm ? (
                    <div className="data-choice" role="alertdialog">
                      <p>{t('data.io.embedConfirm', { size: formatBytes(embedBytes) })}</p>
                      <div className="data-toolbar">
                        <Button
                          variant="primary"
                          onClick={() => void doSaveScene(true)}
                          data-testid="save-embed-confirm"
                        >
                          {t('data.io.save')}
                        </Button>
                        <Button variant="ghost" onClick={() => setEmbedConfirm(false)}>
                          {t('data.io.cancel')}
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="data-toolbar">
                      <Button
                        variant="secondary"
                        onClick={() => {
                          if (embed) setEmbedConfirm(true);
                          else void doSaveScene(false);
                        }}
                        data-testid="save-scene"
                      >
                        {t('data.io.saveScene')}
                      </Button>
                    </div>
                  )}

                  <h4>{t('data.io.clear')}</h4>
                  {clearConfirm ? (
                    <div className="data-choice" role="alertdialog">
                      <p>{t('data.io.confirmClear', { count: sampleCount })}</p>
                      <div className="data-toolbar">
                        <Button
                          variant="danger"
                          onClick={() => {
                            useDataStore.getState().clearRecorded();
                            setClearConfirm(false);
                          }}
                          data-testid="clear-confirm"
                        >
                          {t('data.io.clear')}
                        </Button>
                        <Button variant="ghost" onClick={() => setClearConfirm(false)}>
                          {t('data.io.cancel')}
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="data-toolbar">
                      <Button
                        variant="danger"
                        onClick={() => setClearConfirm(true)}
                        disabled={sampleCount === 0 && series.every((s) => s.source === 'recorded')}
                        data-testid="clear-data"
                      >
                        {t('data.io.clear')}
                      </Button>
                    </div>
                  )}
                </div>
              ) : null}
            </div>
          ) : null}
        </section>
      ) : null}

      <ProbeDialog
        open={probeOpen}
        initialQuantityId={probeInitialQuantity}
        onClose={() => {
          setProbeOpen(false);
          setProbeInitialQuantity(null);
        }}
      />
      <ImportDialog open={importOpen} onClose={() => setImportOpen(false)} />
      <ReportDialog open={reportOpen} onClose={() => setReportOpen(false)} />
    </>
  );
}

function StatsGrid({
  stats,
  unit,
}: {
  readonly stats: {
    readonly n: number;
    readonly mean: number;
    readonly median: number;
    readonly min: number;
    readonly max: number;
    readonly stddev: number;
    readonly rms: number;
  };
  readonly unit: string;
}) {
  const { t, number } = useI18n();
  if (stats.n === 0) {
    return <p className="data-hint">{t('data.graph.noDataTable')}</p>;
  }
  const rows: readonly [TranslationKey, number][] = [
    ['data.stats.n', stats.n],
    ['data.stats.mean', stats.mean],
    ['data.stats.median', stats.median],
    ['data.stats.min', stats.min],
    ['data.stats.max', stats.max],
    ['data.stats.stddev', stats.stddev],
    ['data.stats.rms', stats.rms],
  ];
  return (
    <dl className="data-stats__grid num">
      {rows.map(([label, value]) => (
        <div key={label}>
          <dt>{t(label)}</dt>
          <dd>
            {number(value, { maximumFractionDigits: 4 })} {unit}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function DataTableView({ seriesList }: { readonly seriesList: readonly SeriesData[] }) {
  const { t, number } = useI18n();
  const first = seriesList[0];
  if (!first || first.t.length === 0) {
    return <p className="data-hint">{t('data.table.noRows')}</p>;
  }
  const total = first.t.length;
  const preview = DATA_CONFIG.report.maxRowsPreview;
  const indices: number[] = [];
  for (let i = 0; i < Math.min(preview, total); i += 1) indices.push(i);
  if (total > preview) {
    for (let i = Math.max(preview, total - preview); i < total; i += 1) indices.push(i);
  }
  return (
    <div className="data-table-wrap" data-testid="data-table-view">
      <table className="data-table num">
        <thead>
          <tr>
            <th>{t('data.table.time')}</th>
            {seriesList.map((s) => (
              <th key={s.id}>
                {translateDataLabel(s.label, t)} ({s.unit})
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {indices.map((row) => (
            <tr key={row}>
              <td>{number(first.t[row] ?? Number.NaN, { maximumFractionDigits: 4 })}</td>
              {seriesList.map((s) => {
                const value = s.v[row];
                return (
                  <td key={s.id}>
                    {value !== undefined && Number.isFinite(value)
                      ? number(value, { maximumFractionDigits: 4 })
                      : ''}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="data-hint">
        {translateDataLabel(first.label, t)} · n = {total}
      </p>
    </div>
  );
}
