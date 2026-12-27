import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  RQ_CONFIG,
  RQ_METALS,
  RQ_QUANTUM_TOPICS,
  RQ_REL_TOPICS,
  type RQMetal,
  type RQTier,
} from '../config/relativity-quantum';
import { SIM_CONFIG } from '../config/sim';
import { Button, Dialog, useDialogLabels } from '../design/components';
import { isDarkSystemPreference, resolveTheme } from '../design/themes';
import { useI18n, type TranslationKey } from '../i18n';
import { mapRq } from '../missions/lab-mappers';
import { startMissionForLab } from '../missions/loader';
import { SimulationClient } from '../sim/client';
import { applyCommand, type SimCommand } from '../sim/commands';
import { SimulationEngine } from '../sim/engine';
import { betaFromGamma } from '../sim/relativity/sr';
import { useLabPanelState } from '../state/lab-panels';
import {
  missionSessionActiveFor,
  publishMissionSnapshot,
  registerMissionAdapter,
  missionInputLocked,
} from '../state/mission-live';
import { useSettingsStore } from '../state/settings';
import { useToastStore } from '../state/toasts';
import { LabPanelCollapse, LabPanelTab } from './LabPanelTab';
import { MissionOverlay } from './MissionOverlay';
import { buildRqCsv, cloneDoc, RQ_EXPERIMENTS, rqExperimentIdOf, summarizeRq } from './rq/helpers';
import { drawRqScene } from './rq/render';
import { readScreenshotParams } from './screenshot-mode';
import type { Capabilities } from '../platform/capabilities';
import type { SceneDocument } from '../sim/ir';
import type { RqDiagnostics } from '../sim/quantum/solver';

const PRESET_URLS = import.meta.glob('../content/rq/*.physia.json', {
  query: '?url',
  import: 'default',
  eager: true,
}) as Record<string, string>;

const SCREENSHOT_FILES: Readonly<Record<string, string>> = {
  'rq-light-clock': '01-light-clock.physia.json',
  'rq-twin': '04-twin-journey.physia.json',
  'rq-slit': '07-double-slit-buildup.physia.json',
  'rq-orbital': '11-orbital-shapes.physia.json',
};

const SCREENSHOT_STEPS: Readonly<Record<string, number>> = {
  'rq-light-clock': 360,
  'rq-twin': 720,
  'rq-slit': 900,
  'rq-orbital': 6,
};

const TOPIC_PRESET: Readonly<Record<string, string>> = {
  'light-clock': 'light-clock',
  length: 'length-both-frames',
  velocity: 'velocity-addition',
  twin: 'twin-journey',
  doppler: 'doppler-spectrum',
  energy: 'energy-cost',
  slit: 'double-slit-buildup',
  box: 'box-levels',
  tunneling: 'tunneling-stm',
  orbital: 'orbital-shapes',
  balmer: 'balmer-lines',
  photoelectric: 'photoelectric',
  uncertainty: 'uncertainty-squeeze',
};

const SPEED_OPTIONS = [0.25, 0.5, 1, 2] as const;

const ORBITAL_STATES = RQ_CONFIG.quantum.hydrogen.states;

function presetUrl(file: string): string | null {
  const entry = Object.entries(PRESET_URLS).find(([path]) => path.endsWith(file));
  return entry ? entry[1] : null;
}

function presetFileFor(code: string): string | null {
  return RQ_EXPERIMENTS.find((e) => e.id === code)?.file ?? null;
}

function tierFromSetting(setting: string, screenshotTier: RQTier | null): RQTier {
  if (screenshotTier) return screenshotTier;
  if (
    setting === 'potato' ||
    setting === 'low' ||
    setting === 'medium' ||
    setting === 'high' ||
    setting === 'ultra'
  ) {
    return setting;
  }
  return 'medium';
}

export function RelativityQuantumLab({ capabilities }: { readonly capabilities: Capabilities }) {
  const { t, language, number } = useI18n();
  const labels = useDialogLabels();
  const settings = useSettingsStore((state) => state.settings);
  const pushToast = useToastStore((state) => state.pushToast);
  const screenshot = useMemo(
    () => readScreenshotParams(typeof window === 'undefined' ? '' : window.location.search),
    [],
  );
  const debugEnabled =
    screenshot.active ||
    screenshot.debug ||
    import.meta.env.DEV ||
    (typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('debug') === '1');
  const presetQuery = useMemo(
    () =>
      typeof window === 'undefined'
        ? null
        : new URLSearchParams(window.location.search).get('preset'),
    [],
  );
  const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(() =>
    isDarkSystemPreference(),
  );
  const effectiveTheme = resolveTheme(settings.theme, systemPrefersDark);
  const reducedMotion = settings.reducedMotion || (capabilities.prefersReducedMotion ?? false);
  const themeRef = useRef(effectiveTheme);
  themeRef.current = effectiveTheme;
  const tRef = useRef(t);
  tRef.current = t;
  const languageRef = useRef(language);
  languageRef.current = language;
  const tier = tierFromSetting(settings.quality, screenshot.tier);

  const [docState, setDocState] = useState<SceneDocument | null>(null);
  const docRef = useRef<SceneDocument | null>(null);
  const baseDocRef = useRef<SceneDocument | null>(null);
  const [diag, setDiag] = useState<RqDiagnostics | null>(null);
  const diagRef = useRef<RqDiagnostics | null>(null);
  const [ready, setReady] = useState(false);
  const [leftOpen, setLeftOpen] = useLabPanelState('rq', 'left');
  const [inspectorOpen, setInspectorOpen] = useLabPanelState('rq', 'inspector');
  const [toolsOpen, setToolsOpen] = useLabPanelState('rq', 'tools');
  const [paused, setPaused] = useState(true);
  const pausedRef = useRef(true);
  const [speed, setSpeed] = useState(1);
  const speedRef = useRef(1);
  const [tick, setTick] = useState(0);
  const tickRef = useRef(0);
  const [advanced, setAdvanced] = useState(false);
  useEffect(() => {
    if (settings.mode === 'advanced') setAdvanced(true);
  }, [settings.mode]);
  const [presetsOpen, setPresetsOpen] = useState(false);
  const [presetLoading, setPresetLoading] = useState(true);
  const [presetError, setPresetError] = useState<string | null>(null);
  const [failedFile, setFailedFile] = useState<string | null>(null);
  const [workerError, setWorkerError] = useState<string | null>(null);
  const [showCurve, setShowCurve] = useState(true);
  const [phaseColor, setPhaseColor] = useState(false);
  const [viewYaw, setViewYaw] = useState(0.6);
  const [viewPitch, setViewPitch] = useState(0.35);
  const viewRef = useRef({ yaw: 0.6, pitch: 0.35 });
  viewRef.current = { yaw: viewYaw, pitch: viewPitch };
  const dragRef = useRef<{ x: number; y: number; yaw: number; pitch: number } | null>(null);
  const clientRef = useRef<SimulationClient | null>(null);
  const engineRef = useRef<SimulationEngine | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const lastUiRef = useRef(0);
  const ingestRef = useRef<(d: RqDiagnostics, force: boolean) => void>(() => undefined);
  const drawRef = useRef<() => void>(() => undefined);
  const sessionRef = useRef(0);
  const experimentId = docState ? rqExperimentIdOf(docState) : 'light-clock';
  const experimentIdRef = useRef(experimentId);
  experimentIdRef.current = experimentId;
  const mode: 'relativity' | 'quantum' =
    diag?.mode ?? (docState?.quantum ? 'quantum' : 'relativity');
  const topic =
    diag?.topic ?? docState?.quantum?.topic ?? docState?.relativity?.topic ?? 'light-clock';
  const topicRef = useRef(topic);
  topicRef.current = topic;

  const setPausedState = useCallback((next: boolean) => {
    pausedRef.current = next;
    setPaused(next);
    clientRef.current?.setPaused(next);
    engineRef.current?.setPaused(next);
  }, []);

  const applyCmd = useCallback((command: SimCommand) => {
    const cur = docRef.current;
    if (!cur) return { ok: false, doc: null } as const;
    const outcome = applyCommand(cur, command);
    if (!outcome.ok || !outcome.doc) return outcome;
    if (outcome.doc !== docRef.current) {
      docRef.current = outcome.doc;
      setDocState(outcome.doc);
    }
    if (clientRef.current) clientRef.current.command(command);
    else if (engineRef.current) {
      engineRef.current.applyCommand(command);
      const d = engineRef.current.rqDiagnostics();
      if (d) ingestRef.current(d, true);
    }
    return outcome;
  }, []);

  const drawNow = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const w = Math.max(1, canvas.clientWidth);
    const h = Math.max(1, canvas.clientHeight);
    const dpr = screenshot.active
      ? 1
      : Math.min(2, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);
    drawRqScene(
      canvas,
      {
        doc: docRef.current ?? ({ schemaVersion: 2 } as SceneDocument),
        diag: diagRef.current,
        theme: themeRef.current,
        colorBlindSafe: settings.colorBlindPalette,
        reducedMotion,
        screenshot: screenshot.active,
        tier,
        advanced,
        showCurve,
        phaseColor,
        viewYaw,
        viewPitch,
      },
      w,
      h,
      dpr,
    );
  }, [
    screenshot.active,
    settings.colorBlindPalette,
    reducedMotion,
    tier,
    advanced,
    showCurve,
    phaseColor,
    viewYaw,
    viewPitch,
  ]);
  drawRef.current = drawNow;

  const ingest = useCallback((d: RqDiagnostics, force: boolean) => {
    diagRef.current = d;
    if (missionSessionActiveFor('rq') && docRef.current) {
      const cur = docRef.current;
      publishMissionSnapshot('rq', mapRq(cur, d, { simTime: d.timeSec }), cur);
    }
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (force || pausedRef.current || now - lastUiRef.current >= 40) {
      lastUiRef.current = now;
      setDiag(d);
      setReady(true);
      tickRef.current += 1;
      setTick(tickRef.current);
    }
  }, []);
  ingestRef.current = ingest;

  const loadDocument = useCallback(
    (nextDoc: SceneDocument, options?: { readonly scene?: string | null }) => {
      sessionRef.current += 1;
      const session = sessionRef.current;
      const clean = cloneDoc(nextDoc);
      docRef.current = clean;
      baseDocRef.current = clean;
      setDocState(clean);
      clientRef.current?.dispose();
      clientRef.current = null;
      engineRef.current?.dispose();
      engineRef.current = null;
      diagRef.current = null;
      setDiag(null);
      setReady(false);
      setPresetError(null);
      setPresetLoading(false);
      setWorkerError(null);
      setFailedFile(null);
      setPhaseColor(false);
      setShowCurve(true);
      setViewYaw(0.6);
      setViewPitch(0.35);
      lastUiRef.current = 0;
      if (screenshot.active) {
        const engine = new SimulationEngine(clean);
        engineRef.current = engine;
        engine.setPaused(true);
        const sceneKey = options?.scene ?? screenshot.scene ?? '';
        const steps = SCREENSHOT_STEPS[sceneKey] ?? 4;
        for (let i = 0; i < steps; i += 1) engine.stepOnce();
        const dg = engine.rqDiagnostics();
        if (dg) {
          diagRef.current = dg;
          setDiag(dg);
        }
        const finish = () => {
          if (session !== sessionRef.current) return;
          window.setTimeout(() => {
            if (session !== sessionRef.current) return;
            drawRef.current();
            stageRef.current?.setAttribute('data-render-ready', 'true');
            setReady(true);
            tickRef.current += 1;
            setTick(tickRef.current);
          }, 120);
        };
        if (typeof document !== 'undefined' && document.fonts?.ready)
          void document.fonts.ready.then(finish);
        else finish();
        return;
      }
      const client = new SimulationClient(clean, {
        preferWorker: true,
        pingMs: SIM_CONFIG.worker.pingMs,
        onState: (reply) => {
          if (session !== sessionRef.current) return;
          if (reply.rq) ingestRef.current(reply.rq, reply.stepIndex === 0);
        },
        onError: (error) => {
          if (session !== sessionRef.current) return;
          const key = (error.messageKey ?? 'sim.error.commandFailed') as TranslationKey;
          setWorkerError(tRef.current(key));
        },
        onFallback: () => pushToast('mech.wasm.fallbackMain'),
        onWorkerRestart: () => pushToast('sim.worker.restarted'),
      });
      clientRef.current = client;
      client.setPaused(true);
      pausedRef.current = true;
      setPaused(true);
      speedRef.current = 1;
      setSpeed(1);
      client.setTimeScale(1);
    },
    [screenshot.active, screenshot.scene, pushToast],
  );

  useEffect(() => {
    return registerMissionAdapter('rq', {
      loadDoc: (doc) => loadDocument(doc, {}),
      applyCommand: (command) => {
        applyCmd(command);
      },
      docNow: () => docRef.current,
      pause: () => setPausedState(true),
    });
  }, [applyCmd, loadDocument, setPausedState]);

  const loadPresetFile = useCallback(
    async (file: string, options?: { readonly scene?: string | null }) => {
      const url = presetUrl(file);
      if (!url) {
        setPresetError('rq.presets.loadFailed');
        setFailedFile(file);
        setPresetLoading(false);
        return;
      }
      setPresetLoading(true);
      setFailedFile(file);
      setPresetError(null);
      try {
        const res = await fetch(url);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const parsed = (await res.json()) as SceneDocument;
        setPresetsOpen(false);
        loadDocument(parsed, options);
      } catch {
        setPresetLoading(false);
        setPresetError('rq.presets.loadFailed');
      }
    },
    [loadDocument],
  );
  const loadPresetRef = useRef(loadPresetFile);
  loadPresetRef.current = loadPresetFile;

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => setSystemPrefersDark(media.matches);
    setSystemPrefersDark(media.matches);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    const missionStart = !screenshot.active ? startMissionForLab('rq') : null;
    if (missionStart) {
      loadDocument(missionStart.doc, {});
    } else if (screenshot.active) {
      const scene = screenshot.scene ?? 'rq-light-clock';
      const file = SCREENSHOT_FILES[scene] ?? SCREENSHOT_FILES['rq-light-clock']!;
      void loadPresetRef.current(file, { scene });
    } else if (presetQuery) {
      const match = presetFileFor(presetQuery);
      if (match) void loadPresetRef.current(match, {});
      else void loadPresetRef.current('01-light-clock.physia.json', {});
    } else {
      void loadPresetRef.current('01-light-clock.physia.json', {});
    }
    return () => {
      clientRef.current?.dispose();
      engineRef.current?.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (screenshot.active) return;
    let last = performance.now();
    let raf = 0;
    const loop = (now: number) => {
      const dt = Math.min(50, Math.max(0, now - last));
      last = now;
      if (!pausedRef.current && clientRef.current) clientRef.current.advance(dt, speedRef.current);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [screenshot.active]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const bump = () => {
      tickRef.current += 1;
      setTick(tickRef.current);
    };
    const ro = new ResizeObserver(bump);
    ro.observe(canvas);
    window.addEventListener('resize', bump);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', bump);
    };
  }, []);

  useEffect(() => {
    drawNow();
  }, [drawNow, tick, diag, docState, effectiveTheme]);

  useEffect(() => {
    if (ready) stageRef.current?.setAttribute('data-render-ready', 'true');
  }, [ready]);

  useEffect(() => {
    if (typeof window === 'undefined' || !debugEnabled) return;
    const d = diagRef.current;
    const canvas = canvasRef.current;
    const rect = canvas?.getBoundingClientRect() ?? null;
    const cur = docRef.current;
    (window as unknown as { __physiaRq?: Record<string, unknown> }).__physiaRq = {
      ready,
      preset: cur ? rqExperimentIdOf(cur) : null,
      mode: d?.mode ?? (docRef.current?.quantum ? 'quantum' : 'relativity'),
      topic: d?.topic ?? topicRef.current,
      stepIndex: d?.stepIndex ?? 0,
      time: d?.timeSec ?? 0,
      paused: pausedRef.current,
      beta: d?.rel?.beta ?? null,
      gamma: d?.rel?.gamma ?? null,
      labPeriodSec: d?.rel?.labPeriodSec ?? null,
      restPeriodSec: d?.rel?.restPeriodSec ?? null,
      properTimeSec: d?.rel?.properTimeSec ?? null,
      labTimeSec: d?.rel?.labTimeSec ?? null,
      twinEarthYears: d?.rel?.twinEarthYears ?? null,
      twinTravelerYears: d?.rel?.twinTravelerYears ?? null,
      twinSmoothTravelerYears: d?.rel?.twinSmoothTravelerYears ?? null,
      twinSimultaneousY: d?.rel?.twinEarthSimultaneousY ?? null,
      phase: d?.rel?.phase ?? null,
      dopplerFactor: d?.rel?.dopplerFactor ?? null,
      shiftedLineNm: d?.rel?.shiftedLineNm ?? null,
      labLengthM: d?.rel?.labLengthM ?? null,
      transverseLengthM: d?.rel?.transverseLengthM ?? null,
      probeLabBeta: d?.rel?.probeLabBeta ?? null,
      kineticEnergyEv: d?.rel ? d.rel.kineticEnergyJ / 1.602176634e-19 : null,
      totalHits: d?.slit?.totalHits ?? null,
      dotCount: d?.slit?.dotCount ?? null,
      measuredVisibility: d?.slit?.measuredVisibility ?? null,
      fringeSpacingM: d?.slit?.fringeSpacingM ?? null,
      measuredFringeSpacingM: d?.slit?.measuredFringeSpacingM ?? null,
      detector: d?.slit?.detector ?? null,
      boxE1: d?.box?.energiesEv[0] ?? null,
      boxEn: d?.box ? (d.box.energiesEv[d.box.n - 1] ?? null) : null,
      boxNodes: d?.box?.nodesM.length ?? null,
      beatPeriodSec: d?.box?.beatPeriodSec ?? null,
      transmissionExact: d?.tunneling?.transmissionExact ?? null,
      kappaPerM: d?.tunneling?.kappaPerM ?? null,
      orbitalLabel: d?.orbital?.label ?? null,
      orbitalMeanRA0: d?.orbital?.meanRA0 ?? null,
      orbitalFractionInsideA0: d?.orbital?.fractionInsideA0 ?? null,
      orbitalGenerationMs: d?.orbital?.generationMs ?? null,
      orbitalCacheHit: d?.orbital?.cacheHit ?? null,
      balmerSelectedNm: d?.balmer?.selectedNm ?? null,
      photoEmitting: d?.photo?.emitting ?? null,
      photoKMaxEv: d?.photo?.kMaxEv ?? null,
      uncertaintyProductJ: d?.uncertainty?.productJ ?? null,
      uncertaintyMinJ: d?.uncertainty?.minProductJ ?? null,
      canvasRect: rect ? { x: rect.x, y: rect.y, width: rect.width, height: rect.height } : null,
    };
  }, [debugEnabled, ready, diag, paused, docState, tick]);

  const togglePlay = useCallback(() => {
    if (missionInputLocked()) return;
    const cur = docRef.current;
    if (
      topicRef.current === 'twin' &&
      cur?.relativity &&
      cur.relativity.phase !== undefined &&
      pausedRef.current
    ) {
      applyCmd({ type: 'rqSetting', key: 'relPhaseAuto', value: true });
    }
    setPausedState(!pausedRef.current);
  }, [applyCmd, setPausedState]);

  const stepOnce = useCallback(() => {
    if (missionInputLocked()) return;
    setPausedState(true);
    if (clientRef.current) clientRef.current.stepOnce();
    else if (engineRef.current) {
      engineRef.current.stepOnce();
      const d = engineRef.current.rqDiagnostics();
      if (d) ingestRef.current(d, true);
    }
  }, [setPausedState]);

  const rewind = useCallback(() => {
    const target = Math.max(0, (diagRef.current?.stepIndex ?? 0) - 10);
    if (clientRef.current) clientRef.current.restore(target);
    else if (engineRef.current) {
      engineRef.current.scrubToStep(target);
      const d = engineRef.current.rqDiagnostics();
      if (d) ingestRef.current(d, true);
    }
  }, []);

  const changeSpeed = useCallback((next: number) => {
    speedRef.current = next;
    setSpeed(next);
    clientRef.current?.setTimeScale(next);
    engineRef.current?.setTimeScale(next);
  }, []);

  const resetScene = useCallback(() => {
    const base = baseDocRef.current;
    if (base) loadDocument(cloneDoc(base), {});
    pushToast('rq.toast.reset');
  }, [loadDocument, pushToast]);

  const loadTopic = useCallback(
    (nextTopic: string) => {
      const presetId = TOPIC_PRESET[nextTopic];
      const file = presetId ? presetFileFor(presetId) : null;
      if (file) void loadPresetFile(file);
    },
    [loadPresetFile],
  );

  const exportCsv = useCallback(() => {
    const cur = docRef.current;
    if (!cur) return;
    const rows = summarizeRq(diagRef.current);
    const csv = buildRqCsv(rows, {
      sceneId: cur.id,
      sceneName: cur.name,
      mode: mode,
      topic: topic,
      seed: cur.environment.seed,
    });
    try {
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${cur.id}-${languageRef.current}.csv`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 500);
      pushToast('rq.toast.csv');
    } catch {
      // ignore
    }
  }, [mode, pushToast, topic]);

  const stageKeyDown = useCallback(
    (event: ReactKeyboardEvent<HTMLDivElement>) => {
      const target = event.target as HTMLElement | null;
      if (target && target.closest('input,select,textarea,button,a,[contenteditable="true"]'))
        return;
      if (event.code === 'Space' || event.key === ' ') {
        event.preventDefault();
        togglePlay();
      } else if (event.key === '.') {
        event.preventDefault();
        stepOnce();
      }
    },
    [stepOnce, togglePlay],
  );

  const onCanvasPointerDown = useCallback((event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (topicRef.current !== 'orbital') return;
    dragRef.current = {
      x: event.clientX,
      y: event.clientY,
      yaw: viewRef.current.yaw,
      pitch: viewRef.current.pitch,
    };
    canvasRef.current?.setPointerCapture(event.pointerId);
  }, []);
  const onCanvasPointerMove = useCallback((event: ReactPointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    setViewYaw(drag.yaw + dx * 0.01);
    setViewPitch(Math.max(-1.3, Math.min(1.3, drag.pitch + dy * 0.008)));
  }, []);
  const onCanvasPointerUp = useCallback((event: ReactPointerEvent<HTMLCanvasElement>) => {
    dragRef.current = null;
    canvasRef.current?.releasePointerCapture?.(event.pointerId);
  }, []);

  const loc = (value: { readonly en: string; readonly fa: string } | undefined): string =>
    value ? (language === 'fa' ? value.fa : value.en) : '';
  const fmt = (value: number | null | undefined, digits = 2): string =>
    value === null || value === undefined || !Number.isFinite(value)
      ? '—'
      : number(value, { maximumFractionDigits: digits });
  const pct = (value: number | null | undefined, digits = 1): string =>
    value === null || value === undefined || !Number.isFinite(value)
      ? '—'
      : `${number(value * 100, { maximumFractionDigits: digits })}%`;

  const relSpec = docState?.relativity;
  const quantumSpec = docState?.quantum;
  const content = docState?.rqContent;
  const presetMeta = docState?.meta?.preset;
  const dRel = diag?.rel ?? null;
  const dSlit = diag?.slit ?? null;
  const dBox = diag?.box ?? null;
  const dTunnel = diag?.tunneling ?? null;
  const dOrb = diag?.orbital ?? null;
  const dBalmer = diag?.balmer ?? null;
  const dPhoto = diag?.photo ?? null;
  const dUnc = diag?.uncertainty ?? null;

  const applyKey = (key: string, value: number | boolean | string): void => {
    applyCmd({ type: 'rqSetting', key, value });
  };

  const modeLabel = t(`rq.mode.${mode}` as TranslationKey);
  const topicLabel = t(`rq.topic.${topic}` as TranslationKey);
  const betaPercentText = dRel ? `${number(dRel.beta * 100, { maximumFractionDigits: 3 })}%` : '—';

  const relYears = dRel ? dRel.twinEarthYears : 0;
  const travYears = dRel ? dRel.twinTravelerYears : 0;

  return (
    <div
      ref={stageRef}
      className="lab-stage grav-stage fluid-stage wave-stage thermo-stage rq-stage"
      data-testid="rq-stage"
      data-preset={experimentId}
      data-mode={mode}
      data-topic={topic}
      tabIndex={0}
      role="application"
      aria-label={t('rq.lab')}
      onKeyDown={stageKeyDown}
    >
      <canvas
        ref={canvasRef}
        className="lab-canvas fluid-canvas wave-canvas thermo-canvas rq-canvas"
        data-testid="rq-canvas"
        aria-hidden="true"
        onPointerDown={onCanvasPointerDown}
        onPointerMove={onCanvasPointerMove}
        onPointerUp={onCanvasPointerUp}
        onPointerCancel={onCanvasPointerUp}
      />

      <div className="lab-badge glass sim-badge grav-badge wave-badge" data-testid="rq-badge">
        <span>{t('rq.lab')}</span>
        <span className="sim-badge__sep" aria-hidden="true" />
        <span data-testid="rq-preset-name">{t(`rq.preset.${experimentId}` as TranslationKey)}</span>
        <span className="sim-badge__sep" aria-hidden="true" />
        <span className="sim-badge__honest">{t('rq.badge.honest')}</span>
      </div>

      <div className="grav-chips wave-chips rq-chips" data-testid="rq-chips" aria-live="polite">
        <span className="grav-chip" data-testid="rq-mode-chip">
          {t('rq.chip.mode', { mode: `${modeLabel} · ${topicLabel}` })}
        </span>
        {dRel ? (
          <span className="grav-chip num" data-testid="rq-beta-chip">
            {t('rq.chip.beta', {
              beta: fmt(dRel.beta, 4),
              gamma: fmt(dRel.gamma, 3),
            })}
          </span>
        ) : null}
        {dSlit ? (
          <span className="grav-chip num" data-testid="rq-hits-chip">
            {t('rq.chip.hits', {
              hits: number(dSlit.totalHits),
              vis: fmt(dSlit.measuredVisibility, 2),
            })}
          </span>
        ) : null}
        {dBox ? (
          <span className="grav-chip num" data-testid="rq-box-chip">
            {t('rq.chip.box', {
              l: fmt(dBox.lengthNm, 2),
              e: fmt(dBox.energiesEv[0] ?? 0, 3),
            })}
          </span>
        ) : null}
        {dTunnel ? (
          <span className="grav-chip num" data-testid="rq-tunnel-chip">
            {t('rq.chip.tunnel', { t: dTunnel.transmissionExact.toExponential(2) })}
          </span>
        ) : null}
        {dOrb ? (
          <span className="grav-chip num" data-testid="rq-orbital-chip">
            {t('rq.chip.orbital', {
              label: dOrb.label,
              mean: fmt(dOrb.meanRA0, 2),
            })}
          </span>
        ) : null}
        {dBalmer ? (
          <span className="grav-chip num" data-testid="rq-balmer-chip">
            {t('rq.chip.balmer', {
              nm: fmt(dBalmer.selectedNm, 1),
              ev: fmt(dBalmer.selectedEnergyEv, 3),
            })}
          </span>
        ) : null}
        {dPhoto ? (
          <span className="grav-chip num" data-testid="rq-photo-chip">
            {t('rq.chip.photo', {
              k: dPhoto.emitting ? fmt(dPhoto.kMaxEv, 2) : '—',
              metal: dPhoto.metal,
            })}
          </span>
        ) : null}
        {dUnc ? (
          <span className="grav-chip num" data-testid="rq-uncertainty-chip">
            {t('rq.chip.uncertainty', {
              ratio: fmt(dUnc.productJ / dUnc.minProductJ, 3),
            })}
          </span>
        ) : null}
        {diag?.nonFinite ? (
          <span className="grav-chip grav-chip--warn" data-testid="rq-nonfinite-chip">
            {t('rq.warn.nonFinite')}
          </span>
        ) : null}
      </div>

      {presetLoading ? (
        <div className="lab-overlay glass" role="status" data-testid="rq-loading">
          {t('rq.presets.loading')}
        </div>
      ) : null}
      {!ready && !presetLoading && !screenshot.active ? (
        <div className="lab-overlay glass" role="status" data-testid="rq-preparing">
          {t('rq.presets.loading')}
        </div>
      ) : null}
      {workerError ? (
        <div className="lab-error glass" role="alert" data-testid="rq-error">
          <h2 className="lab-error__title">{t('rq.error.load')}</h2>
          <p className="lab-error__body">{t('rq.error.worker', { reason: workerError })}</p>
          <Button variant="primary" onClick={resetScene}>
            {t('rq.tool.reset')}
          </Button>
        </div>
      ) : null}
      {presetError ? (
        <div className="lab-error glass" role="alert" data-testid="rq-preset-error">
          <h2 className="lab-error__title">{t('rq.presets.loadFailed')}</h2>
          <div className="sim-actions">
            <Button
              variant="primary"
              onClick={() => {
                if (failedFile) void loadPresetFile(failedFile);
              }}
            >
              {t('rq.presets.retry')}
            </Button>
            <Button variant="secondary" onClick={() => setPresetError(null)}>
              {t('common.close')}
            </Button>
          </div>
        </div>
      ) : null}

      {leftOpen ? (
        <aside className="grav-left wave-left rq-left glass lab-panel-open" data-testid="rq-left">
          <LabPanelCollapse
            label={t('common.close')}
            testId="lab-collapse-rq-left"
            onClose={() => setLeftOpen(false)}
          />
          <section className="grav-card fluid-card" data-testid="rq-experiment-card">
            <header className="grav-card__head">
              <h2 className="sim-panel__title">
                {t(`rq.preset.${experimentId}` as TranslationKey)}
              </h2>
              <button
                type="button"
                className="sim-chip-btn"
                data-testid="rq-presets-open"
                onClick={() => {
                  setFailedFile(null);
                  setPresetsOpen(true);
                }}
              >
                {t('rq.presets.open')}
              </button>
            </header>
            <p className="grav-card__body" data-testid="rq-goal">
              {loc(content?.goal)}
            </p>
            {presetMeta ? (
              <details className="grav-details">
                <summary>{t('rq.presets.notes')}</summary>
                <p>{language === 'fa' ? presetMeta.notesFa : presetMeta.notesEn}</p>
              </details>
            ) : null}
            {presetMeta?.source ? (
              <details className="grav-details">
                <summary>{t('rq.presets.source')}</summary>
                <p>{presetMeta.source}</p>
              </details>
            ) : null}
          </section>

          <section className="grav-card fluid-card" data-testid="rq-topic-card">
            <header className="grav-card__head">
              <h2 className="sim-panel__title">{t('rq.section.controls')}</h2>
              <span className="grav-muted num">{topicLabel}</span>
            </header>
            <h3 className="grav-card__subtitle">{t('rq.mode.relativity')}</h3>
            <div className="grav-card__actions">
              {RQ_REL_TOPICS.map((tp) => (
                <button
                  key={tp}
                  type="button"
                  className={`grav-chip-btn${topic === tp ? ' grav-chip-btn--active' : ''}`}
                  aria-pressed={topic === tp}
                  data-testid={`rq-topic-${tp}`}
                  onClick={() => loadTopic(tp)}
                >
                  {t(`rq.topic.${tp}` as TranslationKey)}
                </button>
              ))}
            </div>
            <h3 className="grav-card__subtitle">{t('rq.mode.quantum')}</h3>
            <div className="grav-card__actions">
              {RQ_QUANTUM_TOPICS.map((tp) => (
                <button
                  key={tp}
                  type="button"
                  className={`grav-chip-btn${topic === tp ? ' grav-chip-btn--active' : ''}`}
                  aria-pressed={topic === tp}
                  data-testid={`rq-topic-${tp}`}
                  onClick={() => loadTopic(tp)}
                >
                  {t(`rq.topic.${tp}` as TranslationKey)}
                </button>
              ))}
            </div>
          </section>

          <section className="grav-card fluid-card" data-testid="rq-controls-card">
            {mode === 'relativity' ? (
              <>
                {topic === 'energy' ? (
                  <RqSlider
                    id="rq-gamma"
                    testId="rq-gamma"
                    label={t('rq.control.gamma')}
                    value={dRel?.gamma ?? 1}
                    min={1}
                    max={50}
                    step={0.01}
                    digits={2}
                    onChange={(v) => applyKey('relBeta', betaFromGamma(v))}
                    numericLabel={t('rq.control.numeric', { label: t('rq.control.gamma') })}
                  />
                ) : (
                  <RqSlider
                    id="rq-beta"
                    testId="rq-beta"
                    label={t('rq.control.beta')}
                    value={relSpec?.beta ?? 0.8}
                    min={0}
                    max={0.999}
                    step={0.001}
                    digits={4}
                    onChange={(v) => applyKey('relBeta', v)}
                    numericLabel={t('rq.control.numeric', { label: t('rq.control.beta') })}
                  />
                )}
                <p className="field-description num" data-testid="rq-beta-plain">
                  {t('rq.control.betaPlain', { pct: betaPercentText })}
                </p>
                {topic === 'velocity' ? (
                  <RqSlider
                    id="rq-probe-beta"
                    testId="rq-probe-beta"
                    label={t('rq.control.probeBeta')}
                    value={relSpec?.probeBeta ?? 0.5}
                    min={-0.999}
                    max={0.999}
                    step={0.001}
                    digits={3}
                    onChange={(v) => applyKey('relProbeBeta', v)}
                    numericLabel={t('rq.control.numeric', { label: t('rq.control.probeBeta') })}
                  />
                ) : null}
                {topic === 'doppler' ? (
                  <div
                    className="grav-card__actions"
                    role="group"
                    aria-label={t('rq.control.approach')}
                  >
                    <button
                      type="button"
                      className={`grav-chip-btn${relSpec?.approach !== false ? ' grav-chip-btn--active' : ''}`}
                      aria-pressed={relSpec?.approach !== false}
                      data-testid="rq-approach"
                      onClick={() => applyKey('relApproach', true)}
                    >
                      {t('rq.approach')}
                    </button>
                    <button
                      type="button"
                      className={`grav-chip-btn${relSpec?.approach === false ? ' grav-chip-btn--active' : ''}`}
                      aria-pressed={relSpec?.approach === false}
                      data-testid="rq-recede"
                      onClick={() => applyKey('relApproach', false)}
                    >
                      {t('rq.recede')}
                    </button>
                  </div>
                ) : null}
                {topic === 'twin' ? (
                  <>
                    <RqSlider
                      id="rq-distance"
                      testId="rq-distance"
                      label={t('rq.control.distance')}
                      value={relSpec?.distanceLy ?? 4}
                      min={1}
                      max={10}
                      step={0.5}
                      digits={1}
                      suffix=" ly"
                      onChange={(v) => applyKey('relDistanceLy', v)}
                      numericLabel={t('rq.control.numeric', { label: t('rq.control.distance') })}
                    />
                    <RqSlider
                      id="rq-phase"
                      testId="rq-phase"
                      label={t('rq.control.phase')}
                      value={dRel?.phase ?? 0}
                      min={0}
                      max={1}
                      step={0.01}
                      digits={2}
                      onChange={(v) => applyKey('relPhase', v)}
                      numericLabel={t('rq.control.numeric', { label: t('rq.control.phase') })}
                    />
                    <div className="grav-card__actions">
                      <button
                        type="button"
                        className={`grav-chip-btn${relSpec?.smoothTurnaround === true ? ' grav-chip-btn--active' : ''}`}
                        aria-pressed={relSpec?.smoothTurnaround === true}
                        data-testid="rq-smooth-turn"
                        onClick={() =>
                          applyKey('relSmoothTurn', !(relSpec?.smoothTurnaround === true))
                        }
                      >
                        {t('rq.control.smoothTurn')}
                      </button>
                    </div>
                  </>
                ) : null}
                {advanced ? (
                  <p className="field-description" data-testid="rq-beta-max-note">
                    {t('rq.warn.betaMax')}
                  </p>
                ) : null}
                <p className="field-description">{t('rq.note.specialRel')}</p>
              </>
            ) : null}

            {mode === 'quantum' && topic === 'slit' ? (
              <>
                <RqSlider
                  id="rq-slit-lambda"
                  testId="rq-slit-lambda"
                  label={t('rq.control.lambda')}
                  value={quantumSpec?.slit?.lambdaNm ?? 500}
                  min={300}
                  max={800}
                  step={1}
                  digits={0}
                  suffix=" nm"
                  onChange={(v) => applyKey('slitLambdaNm', v)}
                  numericLabel={t('rq.control.numeric', { label: t('rq.control.lambda') })}
                />
                <RqSlider
                  id="rq-slit-d"
                  testId="rq-slit-d"
                  label={t('rq.control.d')}
                  value={quantumSpec?.slit?.dMm ?? 0.25}
                  min={0.02}
                  max={2}
                  step={0.01}
                  digits={2}
                  suffix=" mm"
                  onChange={(v) => applyKey('slitDmm', v)}
                  numericLabel={t('rq.control.numeric', { label: t('rq.control.d') })}
                />
                <RqSlider
                  id="rq-slit-L"
                  testId="rq-slit-L"
                  label={t('rq.control.L')}
                  value={quantumSpec?.slit?.Lm ?? 1}
                  min={0.2}
                  max={4}
                  step={0.05}
                  digits={2}
                  suffix=" m"
                  onChange={(v) => applyKey('slitLm', v)}
                  numericLabel={t('rq.control.numeric', { label: t('rq.control.L') })}
                />
                <RqSlider
                  id="rq-slit-width"
                  testId="rq-slit-width"
                  label={t('rq.control.slitWidth')}
                  value={quantumSpec?.slit?.slitWidthUm ?? 60}
                  min={2}
                  max={300}
                  step={1}
                  digits={0}
                  suffix=" µm"
                  onChange={(v) => applyKey('slitWidthUm', v)}
                  numericLabel={t('rq.control.numeric', { label: t('rq.control.slitWidth') })}
                />
                <RqSlider
                  id="rq-slit-speed"
                  testId="rq-slit-speed"
                  label={t('rq.control.speed')}
                  value={quantumSpec?.slit?.speedHz ?? 120}
                  min={10}
                  max={600}
                  step={10}
                  digits={0}
                  suffix=" Hz"
                  onChange={(v) => applyKey('slitSpeedHz', v)}
                  numericLabel={t('rq.control.numeric', { label: t('rq.control.speed') })}
                />
                <div className="grav-card__actions">
                  <button
                    type="button"
                    className={`grav-chip-btn${quantumSpec?.slit?.detector === true ? ' grav-chip-btn--active' : ''}`}
                    aria-pressed={quantumSpec?.slit?.detector === true}
                    data-testid="rq-detector-toggle"
                    onClick={() =>
                      applyKey('slitDetector', !(quantumSpec?.slit?.detector === true))
                    }
                  >
                    {quantumSpec?.slit?.detector === true
                      ? t('rq.detectorOn')
                      : t('rq.detectorOff')}
                  </button>
                  <button
                    type="button"
                    className="grav-chip-btn"
                    data-testid="rq-slit-reset"
                    onClick={() => applyKey('slitReset', 1)}
                  >
                    {t('rq.control.resetDots')}
                  </button>
                </div>
                {advanced ? (
                  <RqSlider
                    id="rq-slit-visibility"
                    testId="rq-slit-visibility"
                    label={t('rq.control.visibility')}
                    value={quantumSpec?.slit?.visibility ?? 0}
                    min={0}
                    max={1}
                    step={0.01}
                    digits={2}
                    onChange={(v) => applyKey('slitVisibility', v)}
                    numericLabel={t('rq.control.numeric', { label: t('rq.control.visibility') })}
                  />
                ) : null}
                {advanced ? (
                  <div className="grav-card__actions">
                    <button
                      type="button"
                      className="grav-chip-btn"
                      data-testid="rq-extreme-slits"
                      onClick={() => {
                        applyKey('slitLambdaNm', 800);
                        applyKey('slitDmm', 0.0002);
                      }}
                    >
                      {t('rq.control.extremeSlits')}
                    </button>
                  </div>
                ) : null}
                <div className="wave-toggle-row">
                  <label className="wave-check">
                    <input
                      type="checkbox"
                      checked={showCurve}
                      data-testid="rq-show-curve"
                      onChange={(e) => setShowCurve(e.target.checked)}
                    />
                    <span>{t('rq.toggle.curve')}</span>
                  </label>
                </div>
                {dSlit && !dSlit.validFringeRegime ? (
                  <p className="grav-card__err" role="status" data-testid="rq-no-fringe">
                    {t('rq.noFringe')}
                  </p>
                ) : null}
                {quantumSpec?.slit?.detector === true ? (
                  <p className="field-description" data-testid="rq-detector-note">
                    {t('rq.detectorNote')}
                  </p>
                ) : null}
              </>
            ) : null}

            {mode === 'quantum' && topic === 'box' ? (
              <>
                <RqSlider
                  id="rq-box-length"
                  testId="rq-box-length"
                  label={t('rq.control.boxLength')}
                  value={quantumSpec?.box?.lengthNm ?? 1}
                  min={0.3}
                  max={5}
                  step={0.01}
                  digits={2}
                  suffix=" nm"
                  onChange={(v) => applyKey('boxLengthNm', v)}
                  numericLabel={t('rq.control.numeric', { label: t('rq.control.boxLength') })}
                />
                <RqSlider
                  id="rq-box-n"
                  testId="rq-box-n"
                  label={t('rq.control.boxN')}
                  value={quantumSpec?.box?.n ?? 1}
                  min={1}
                  max={8}
                  step={1}
                  digits={0}
                  onChange={(v) => applyKey('boxN', v)}
                  numericLabel={t('rq.control.numeric', { label: t('rq.control.boxN') })}
                />
                <div className="grav-card__actions">
                  <button
                    type="button"
                    className={`grav-chip-btn${quantumSpec?.box?.superpose === true ? ' grav-chip-btn--active' : ''}`}
                    aria-pressed={quantumSpec?.box?.superpose === true}
                    data-testid="rq-box-superpose"
                    onClick={() =>
                      applyKey('boxSuperpose', !(quantumSpec?.box?.superpose === true))
                    }
                  >
                    {t('rq.control.superpose')}
                  </button>
                </div>
                {advanced ? (
                  <RqSlider
                    id="rq-box-phase"
                    testId="rq-box-phase"
                    label={t('rq.control.boxPhase')}
                    value={quantumSpec?.box?.phase ?? 0}
                    min={0}
                    max={6.28}
                    step={0.05}
                    digits={2}
                    suffix=" rad"
                    onChange={(v) => applyKey('boxPhase', v)}
                    numericLabel={t('rq.control.numeric', { label: t('rq.control.boxPhase') })}
                  />
                ) : null}
              </>
            ) : null}

            {mode === 'quantum' && topic === 'tunneling' ? (
              <>
                <RqSlider
                  id="rq-tunnel-energy"
                  testId="rq-tunnel-energy"
                  label={t('rq.control.energy')}
                  value={quantumSpec?.tunneling?.energyEv ?? 1}
                  min={0.1}
                  max={4}
                  step={0.05}
                  digits={2}
                  suffix=" eV"
                  onChange={(v) => applyKey('tunnelEnergyEv', v)}
                  numericLabel={t('rq.control.numeric', { label: t('rq.control.energy') })}
                />
                <RqSlider
                  id="rq-tunnel-barrier"
                  testId="rq-tunnel-barrier"
                  label={t('rq.control.barrier')}
                  value={quantumSpec?.tunneling?.barrierEv ?? 2}
                  min={0.5}
                  max={6}
                  step={0.05}
                  digits={2}
                  suffix=" eV"
                  onChange={(v) => applyKey('tunnelBarrierEv', v)}
                  numericLabel={t('rq.control.numeric', { label: t('rq.control.barrier') })}
                />
                <RqSlider
                  id="rq-tunnel-width"
                  testId="rq-tunnel-width"
                  label={t('rq.control.width')}
                  value={quantumSpec?.tunneling?.widthNm ?? 0.5}
                  min={0.05}
                  max={2}
                  step={0.01}
                  digits={2}
                  suffix=" nm"
                  onChange={(v) => applyKey('tunnelWidthNm', v)}
                  numericLabel={t('rq.control.numeric', { label: t('rq.control.width') })}
                />
              </>
            ) : null}

            {mode === 'quantum' && topic === 'orbital' ? (
              <>
                <div
                  className="grav-card__actions"
                  role="group"
                  aria-label={t('rq.control.orbitalState')}
                >
                  {ORBITAL_STATES.map((st) => {
                    const active = dOrb?.n === st.n && dOrb?.l === st.l && dOrb?.m === st.m;
                    return (
                      <button
                        key={st.label}
                        type="button"
                        className={`grav-chip-btn${active ? ' grav-chip-btn--active' : ''}`}
                        aria-pressed={active}
                        data-testid={`rq-orbital-state-${st.label}`}
                        onClick={() => applyKey('orbitalState', `${st.n}:${st.l}:${st.m}`)}
                      >
                        <bdi dir="ltr">{st.label}</bdi>
                      </button>
                    );
                  })}
                </div>
                <div className="wave-toggle-row">
                  <label className="wave-check">
                    <input
                      type="checkbox"
                      checked={phaseColor}
                      data-testid="rq-phase-color"
                      onChange={(e) => setPhaseColor(e.target.checked)}
                    />
                    <span>{t('rq.toggle.phaseColor')}</span>
                  </label>
                </div>
                {phaseColor ? (
                  <p className="field-description" data-testid="rq-phase-legend">
                    {t('rq.phaseLegend')}
                  </p>
                ) : null}
                <p className="field-description">{t('rq.control.viewHint')}</p>
              </>
            ) : null}

            {mode === 'quantum' && topic === 'balmer' ? (
              <>
                <RqSlider
                  id="rq-balmer-upper"
                  testId="rq-balmer-upper"
                  label={t('rq.control.balmerUpper')}
                  value={quantumSpec?.balmer?.nUpper ?? 3}
                  min={3}
                  max={8}
                  step={1}
                  digits={0}
                  onChange={(v) => applyKey('balmerUpper', v)}
                  numericLabel={t('rq.control.numeric', { label: t('rq.control.balmerUpper') })}
                />
                <RqSlider
                  id="rq-balmer-lower"
                  testId="rq-balmer-lower"
                  label={t('rq.control.balmerLower')}
                  value={quantumSpec?.balmer?.nLower ?? 2}
                  min={1}
                  max={2}
                  step={1}
                  digits={0}
                  onChange={(v) => applyKey('balmerLower', v)}
                  numericLabel={t('rq.control.numeric', { label: t('rq.control.balmerLower') })}
                />
              </>
            ) : null}

            {mode === 'quantum' && topic === 'photoelectric' ? (
              <>
                <div
                  className="grav-card__actions"
                  role="group"
                  aria-label={t('rq.control.photoMetal')}
                >
                  {RQ_METALS.map((m: RQMetal) => (
                    <button
                      key={m}
                      type="button"
                      className={`grav-chip-btn${(quantumSpec?.photoelectric?.metal ?? 'Zn') === m ? ' grav-chip-btn--active' : ''}`}
                      aria-pressed={(quantumSpec?.photoelectric?.metal ?? 'Zn') === m}
                      data-testid={`rq-photo-metal-${m}`}
                      onClick={() => applyKey('photoMetal', m)}
                    >
                      {m}
                    </button>
                  ))}
                </div>
                <RqSlider
                  id="rq-photo-lambda"
                  testId="rq-photo-lambda"
                  label={t('rq.control.photoLambda')}
                  value={quantumSpec?.photoelectric?.lambdaNm ?? 250}
                  min={150}
                  max={700}
                  step={1}
                  digits={0}
                  suffix=" nm"
                  onChange={(v) => applyKey('photoLambdaNm', v)}
                  numericLabel={t('rq.control.numeric', { label: t('rq.control.photoLambda') })}
                />
                <RqSlider
                  id="rq-photo-intensity"
                  testId="rq-photo-intensity"
                  label={t('rq.control.photoIntensity')}
                  value={quantumSpec?.photoelectric?.intensity ?? 0.5}
                  min={0}
                  max={1}
                  step={0.01}
                  digits={2}
                  onChange={(v) => applyKey('photoIntensity', v)}
                  numericLabel={t('rq.control.numeric', { label: t('rq.control.photoIntensity') })}
                />
              </>
            ) : null}

            {mode === 'quantum' && topic === 'uncertainty' ? (
              <RqSlider
                id="rq-sigma-x"
                testId="rq-sigma-x"
                label={t('rq.control.sigmaX')}
                value={quantumSpec?.uncertainty?.sigmaXPm ?? 100}
                min={20}
                max={1000}
                step={1}
                digits={0}
                suffix=" pm"
                onChange={(v) => applyKey('uncSigmaXPm', v)}
                numericLabel={t('rq.control.numeric', { label: t('rq.control.sigmaX') })}
              />
            ) : null}

            {content ? (
              <details className="grav-details" data-testid="rq-content-details">
                <summary>{t('rq.section.content')}</summary>
                <h4 className="grav-card__subtitle">{t('rq.section.setup')}</h4>
                <p className="field-description">{loc(content.setup)}</p>
                <h4 className="grav-card__subtitle">{t('rq.section.expected')}</h4>
                <p className="field-description">{loc(content.expected)}</p>
                <h4 className="grav-card__subtitle">{t('rq.section.law')}</h4>
                <p className="field-description">{loc(content.law)}</p>
                <h4 className="grav-card__subtitle">{t('rq.section.limits')}</h4>
                <p className="field-description">{loc(content.limits)}</p>
                <h4 className="grav-card__subtitle">{t('rq.section.hints')}</h4>
                <ol className="field-description">
                  {content.hints.map((h, i) => (
                    <li key={i}>{loc(h)}</li>
                  ))}
                </ol>
                <h4 className="grav-card__subtitle">{t('rq.section.solution')}</h4>
                <p className="field-description">{loc(content.solution)}</p>
                <p className="field-description small">
                  {t('rq.section.validationRef')}: {content.validationRef}
                </p>
              </details>
            ) : null}
            <p className="field-description">{t('rq.note.quantumScope')}</p>
          </section>
        </aside>
      ) : (
        <LabPanelTab
          label={t('lab.scenes')}
          side="start"
          testId="lab-tab-rq-left"
          onOpen={() => setLeftOpen(true)}
        />
      )}

      {inspectorOpen ? (
        <aside
          className="sim-inspector grav-inspector glass thermo-inspector rq-inspector lab-panel-open"
          data-testid="rq-inspector"
        >
          <LabPanelCollapse
            label={t('common.close')}
            testId="lab-collapse-rq-inspector"
            onClose={() => setInspectorOpen(false)}
          />
          <header className="grav-card__head">
            <h2 className="sim-panel__title">{t('rq.section.readouts')}</h2>
            <span className="grav-muted num">{topicLabel}</span>
          </header>

          {dRel ? (
            <section className="grav-card fluid-card" data-testid="rq-rel-readouts">
              <table className="fluid-table num" data-testid="rq-rel-table">
                <tbody>
                  <tr>
                    <th scope="row">{t('rq.readout.beta')}</th>
                    <td data-testid="rq-read-beta">{fmt(dRel.beta, 4)}</td>
                  </tr>
                  <tr>
                    <th scope="row">{t('rq.readout.gamma')}</th>
                    <td data-testid="rq-read-gamma">{fmt(dRel.gamma, 4)}</td>
                  </tr>
                  {topic === 'light-clock' ? (
                    <>
                      <tr>
                        <th scope="row">{t('rq.readout.clockRate')}</th>
                        <td data-testid="rq-read-clock-rate">{fmt(dRel.clockRate, 4)}</td>
                      </tr>
                      <tr>
                        <th scope="row">{t('rq.readout.restPeriod')}</th>
                        <td data-testid="rq-read-rest-period">{`${dRel.restPeriodSec.toExponential(3)} s`}</td>
                      </tr>
                      <tr>
                        <th scope="row">{t('rq.readout.labPeriod')}</th>
                        <td data-testid="rq-read-lab-period">{`${dRel.labPeriodSec.toExponential(3)} s`}</td>
                      </tr>
                      <tr>
                        <th scope="row">{t('rq.readout.properTime')}</th>
                        <td data-testid="rq-read-proper-time">{`${fmt(dRel.properTimeSec, 2)} s`}</td>
                      </tr>
                      <tr>
                        <th scope="row">{t('rq.readout.labTime')}</th>
                        <td data-testid="rq-read-lab-time">{`${fmt(dRel.labTimeSec, 2)} s`}</td>
                      </tr>
                    </>
                  ) : null}
                  {topic === 'length' ? (
                    <>
                      <tr>
                        <th scope="row">{t('rq.readout.restLength')}</th>
                        <td data-testid="rq-read-rest-length">{`${fmt(dRel.properLengthM, 1)} m`}</td>
                      </tr>
                      <tr>
                        <th scope="row">{t('rq.readout.labLength')}</th>
                        <td data-testid="rq-read-lab-length">{`${fmt(dRel.labLengthM, 2)} m`}</td>
                      </tr>
                      <tr>
                        <th scope="row">{t('rq.readout.transverse')}</th>
                        <td data-testid="rq-read-transverse">
                          {`${fmt(dRel.transverseLengthM, 1)} m (${pct(
                            dRel.transverseLengthM / Math.max(1e-9, dRel.properLengthM),
                            0,
                          )})`}
                        </td>
                      </tr>
                    </>
                  ) : null}
                  {topic === 'velocity' ? (
                    <tr>
                      <th scope="row">{t('rq.readout.probeLab')}</th>
                      <td data-testid="rq-read-probe-lab">{fmt(dRel.probeLabBeta, 5)}</td>
                    </tr>
                  ) : null}
                  {topic === 'doppler' ? (
                    <>
                      <tr>
                        <th scope="row">{t('rq.readout.dopplerFactor')}</th>
                        <td data-testid="rq-read-doppler-factor">{fmt(dRel.dopplerFactor, 4)}</td>
                      </tr>
                      <tr>
                        <th scope="row">{t('rq.readout.restLine')}</th>
                        <td>{`${fmt(dRel.restLineNm, 1)} nm`}</td>
                      </tr>
                      <tr>
                        <th scope="row">{t('rq.readout.shiftedLine')}</th>
                        <td data-testid="rq-read-shifted-line">{`${fmt(dRel.shiftedLineNm, 1)} nm`}</td>
                      </tr>
                    </>
                  ) : null}
                  {topic === 'twin' ? (
                    <>
                      <tr>
                        <th scope="row">{t('rq.readout.labYears')}</th>
                        <td data-testid="rq-read-earth-years">{`${fmt(dRel.twinEarthYears, 2)} y`}</td>
                      </tr>
                      <tr>
                        <th scope="row">{t('rq.readout.travelerYears')}</th>
                        <td data-testid="rq-read-traveler-years">{`${fmt(dRel.twinTravelerYears, 2)} y`}</td>
                      </tr>
                      <tr>
                        <th scope="row">{t('rq.readout.position')}</th>
                        <td data-testid="rq-read-position">{`${fmt(dRel.twinTravelerPositionLy, 2)} ly`}</td>
                      </tr>
                      <tr>
                        <th scope="row">{t('rq.readout.simultaneous')}</th>
                        <td data-testid="rq-read-simultaneous">{`${fmt(dRel.twinEarthSimultaneousY, 2)} y`}</td>
                      </tr>
                      <tr>
                        <th scope="row">{t('rq.readout.jump')}</th>
                        <td data-testid="rq-read-jump">{`${fmt(dRel.twinSimJumpYears, 2)} y`}</td>
                      </tr>
                      <tr>
                        <th scope="row">{t('rq.readout.smoothTravel')}</th>
                        <td data-testid="rq-read-smooth-traveler">{`${fmt(dRel.twinSmoothTravelerYears, 2)} y`}</td>
                      </tr>
                      <tr>
                        <th scope="row">{t('rq.readout.interval')}</th>
                        <td data-testid="rq-read-interval">
                          {`${dRel.intervalLab.toExponential(3)} m²`}
                        </td>
                      </tr>
                    </>
                  ) : null}
                  {topic === 'energy' ? (
                    <>
                      <tr>
                        <th scope="row">{t('rq.readout.kinetic')}</th>
                        <td data-testid="rq-read-kinetic">
                          {`${fmt(dRel.kineticEnergyJ / 1.602176634e-19 / 1e6, 3)} MeV`}
                        </td>
                      </tr>
                      <tr>
                        <th scope="row">{t('rq.readout.totalEnergy')}</th>
                        <td>{`${fmt(dRel.totalEnergyJ / 1.602176634e-19 / 1e6, 3)} MeV`}</td>
                      </tr>
                      <tr>
                        <th scope="row">{t('rq.readout.momentum')}</th>
                        <td>{`${dRel.momentumKgMps.toExponential(3)} kg·m/s`}</td>
                      </tr>
                      <tr>
                        <th scope="row">{t('rq.readout.restEnergy')}</th>
                        <td>{`${fmt(dRel.restEnergyJ / 1.602176634e-19 / 1e3, 1)} keV`}</td>
                      </tr>
                      <tr>
                        <th scope="row">{t('rq.readout.massEnergy')}</th>
                        <td>{`${dRel.massEnergyJ.toExponential(3)} J`}</td>
                      </tr>
                      <tr>
                        <th scope="row">{t('rq.readout.tnt')}</th>
                        <td>{`${fmt(dRel.tntKg / 1e6, 1)} kt TNT`}</td>
                      </tr>
                    </>
                  ) : null}
                </tbody>
              </table>
              {topic === 'twin' ? (
                <div data-testid="rq-minkowski-panel">
                  <svg
                    className="rq-minkowski"
                    viewBox="0 0 340 220"
                    role="img"
                    aria-label={t('rq.minkowski.title')}
                    data-testid="rq-minkowski"
                  >
                    <rect x="1" y="1" width="338" height="218" rx="12" className="rq-svg-bg" />
                    {/* light cone */}
                    <line x1="40" y1="200" x2="240" y2="0" className="rq-svg-cone" />
                    <line x1="40" y1="200" x2="240" y2="200" className="rq-svg-axis" />
                    <line x1="40" y1="200" x2="40" y2="14" className="rq-svg-axis" />
                    {/* earth and star worldlines */}
                    <line x1="40" y1="200" x2="40" y2="14" className="rq-svg-earth" />
                    <line x1="220" y1="200" x2="220" y2="14" className="rq-svg-star" />
                    {/* traveler */}
                    <polyline
                      points="40,200 220,109 40,14"
                      className="rq-svg-traveler"
                      fill="none"
                    />
                    {(() => {
                      const maxX = Math.max(1e-9, dRel.twinStarLy);
                      const maxT = Math.max(1e-9, dRel.twinLabTotalYears);
                      const px = (x: number) => 40 + (x / maxX) * 180;
                      const py = (tY: number) => 200 - (tY / maxT) * 186;
                      const ex = px(dRel.twinTravelerPositionLy);
                      const et = py(dRel.twinEarthYears);
                      return (
                        <>
                          <line
                            x1={px(0)}
                            y1={py(dRel.twinEarthSimultaneousY)}
                            x2={ex}
                            y2={et}
                            className="rq-svg-sim"
                          />
                          <circle cx={ex} cy={et} r="4.5" className="rq-svg-event" />
                          <circle
                            cx={px(0)}
                            cy={py(dRel.twinEarthSimultaneousY)}
                            r="3"
                            className="rq-svg-sim"
                          />
                        </>
                      );
                    })()}
                    <text x="46" y="16" className="rq-svg-label" style={{ direction: 'ltr' }}>
                      {t('rq.minkowski.ct')}
                    </text>
                    <text x="272" y="212" className="rq-svg-label" style={{ direction: 'ltr' }}>
                      {t('rq.minkowski.x')}
                    </text>
                    <text x="36" y="212" className="rq-svg-label">
                      {t('rq.minkowski.earth')}
                    </text>
                    <text x="198" y="212" className="rq-svg-label">
                      {t('rq.minkowski.star')}
                    </text>
                    <text x="258" y="60" className="rq-svg-label">
                      {t('rq.minkowski.traveler')}
                    </text>
                  </svg>
                  <p className="field-description small">{t('rq.minkowski.noJump')}</p>
                  <p className="field-description small" data-testid="rq-journey-summary">
                    {t('rq.a11y.summary', {
                      earth: fmt(relYears, 2),
                      traveler: fmt(travYears, 2),
                    })}
                  </p>
                  <p className="field-description small">{t('rq.minkowski.intervalSame')}</p>
                  <table className="fluid-table num">
                    <caption className="sr-only">{t('rq.minkowski.table')}</caption>
                    <tbody>
                      <tr>
                        <th scope="row">{t('rq.minkowski.earth')}</th>
                        <td>{`${fmt(dRel.twinEarthYears, 2)} y · x 0 ly`}</td>
                      </tr>
                      <tr>
                        <th scope="row">{t('rq.minkowski.traveler')}</th>
                        <td>{`${fmt(dRel.twinTravelerYears, 2)} y · x ${fmt(dRel.twinTravelerPositionLy, 2)} ly`}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              ) : null}
            </section>
          ) : null}

          {dSlit ? (
            <section className="grav-card fluid-card" data-testid="rq-slit-readouts">
              <table className="fluid-table num" data-testid="rq-slit-table">
                <tbody>
                  <tr>
                    <th scope="row">{t('rq.readout.fringeSpacing')}</th>
                    <td data-testid="rq-read-fringe">{`${fmt(dSlit.fringeSpacingM * 1000, 3)} mm`}</td>
                  </tr>
                  <tr>
                    <th scope="row">{t('rq.readout.measuredFringe')}</th>
                    <td data-testid="rq-read-measured-fringe">
                      {`${fmt(dSlit.measuredFringeSpacingM * 1000, 3)} mm`}
                    </td>
                  </tr>
                  <tr>
                    <th scope="row">{t('rq.readout.totalHits')}</th>
                    <td data-testid="rq-read-hits">{number(dSlit.totalHits)}</td>
                  </tr>
                  <tr>
                    <th scope="row">{t('rq.readout.dotCount')}</th>
                    <td>{number(dSlit.dotCount)}</td>
                  </tr>
                  <tr>
                    <th scope="row">{t('rq.readout.visibilitySet')}</th>
                    <td>{fmt(dSlit.visibility, 2)}</td>
                  </tr>
                  <tr>
                    <th scope="row">{t('rq.readout.detectorState')}</th>
                    <td data-testid="rq-read-visibility">{fmt(dSlit.measuredVisibility, 3)}</td>
                  </tr>
                  <tr>
                    <th scope="row">{t('rq.readout.debroglie')}</th>
                    <td>{`${fmt(dSlit.deBroglieNm ?? 0, 3)} nm`}</td>
                  </tr>
                </tbody>
              </table>
              <details className="grav-details">
                <summary>{t('rq.readout.histTable')}</summary>
                {dSlit.totalHits > 0 ? (
                  <table className="fluid-table num" data-testid="rq-slit-histogram-table">
                    <thead>
                      <tr>
                        <th scope="col">{t('rq.readout.wavelengthNm')}</th>
                        <th scope="col">{t('rq.readout.bins')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {Array.from(dSlit.histogramCounts).map((c, i) =>
                        c > 0 ? (
                          <tr key={i}>
                            <td>{fmt((dSlit.histogramCenters[i] ?? 0) * 1000, 2)}</td>
                            <td>{number(c)}</td>
                          </tr>
                        ) : null,
                      )}
                    </tbody>
                  </table>
                ) : (
                  <p className="field-description">{t('rq.readout.emptyTable')}</p>
                )}
              </details>
            </section>
          ) : null}

          {dBox ? (
            <section className="grav-card fluid-card" data-testid="rq-box-readouts">
              <table className="fluid-table num">
                <tbody>
                  <tr>
                    <th scope="row">{t('rq.readout.energyN')}</th>
                    <td data-testid="rq-read-box-energy">{`${fmt(dBox.energiesEv[dBox.n - 1] ?? 0, 3)} eV`}</td>
                  </tr>
                  <tr>
                    <th scope="row">{t('rq.readout.nodes')}</th>
                    <td data-testid="rq-read-box-nodes">
                      {number(dBox.nodesM.length)}
                      {dBox.nodesM.length > 0
                        ? ` (${dBox.nodesM
                            .map((m) => fmt((m / (dBox.lengthNm * 1e-9)) * 100, 1))
                            .join('%, ')}%)`
                        : ''}
                    </td>
                  </tr>
                  <tr>
                    <th scope="row">{t('rq.readout.photon21')}</th>
                    <td data-testid="rq-read-box-photon">{`${fmt(dBox.photon21Ev, 3)} eV · ${fmt(dBox.photon21Nm, 0)} nm`}</td>
                  </tr>
                  <tr>
                    <th scope="row">{t('rq.readout.beat')}</th>
                    <td data-testid="rq-read-box-beat">{`${fmt(dBox.beatPeriodSec * 1e15, 3)} fs`}</td>
                  </tr>
                  <tr>
                    <th scope="row">{t('rq.readout.slowFactor')}</th>
                    <td>{`×${dBox.timeSlowFactor.toExponential(0)}`}</td>
                  </tr>
                </tbody>
              </table>
            </section>
          ) : null}

          {dTunnel ? (
            <section className="grav-card fluid-card" data-testid="rq-tunnel-readouts">
              <table className="fluid-table num">
                <tbody>
                  <tr>
                    <th scope="row">{t('rq.readout.kappa')}</th>
                    <td data-testid="rq-read-kappa">{`${(dTunnel.kappaPerM / 1e9).toExponential(3)}×10⁹ m⁻¹`}</td>
                  </tr>
                  <tr>
                    <th scope="row">{t('rq.readout.tApprox')}</th>
                    <td data-testid="rq-read-t-approx">
                      {dTunnel.transmissionApprox.toExponential(3)}
                    </td>
                  </tr>
                  <tr>
                    <th scope="row">{t('rq.readout.tExact')}</th>
                    <td data-testid="rq-read-t-exact">
                      {dTunnel.transmissionExact.toExponential(3)}
                    </td>
                  </tr>
                  <tr>
                    <th scope="row">{t('rq.readout.stmStep')}</th>
                    <td>{`×${Math.exp(-2 * dTunnel.kappaPerM * 0.1e-9).toFixed(3)}`}</td>
                  </tr>
                </tbody>
              </table>
            </section>
          ) : null}

          {dOrb ? (
            <section className="grav-card fluid-card" data-testid="rq-orbital-readouts">
              <table className="fluid-table num">
                <tbody>
                  <tr>
                    <th scope="row">{t('rq.readout.orbitalLabel')}</th>
                    <td data-testid="rq-read-orbital-label">
                      <bdi dir="ltr">{dOrb.label}</bdi>
                    </td>
                  </tr>
                  <tr>
                    <th scope="row">{t('rq.readout.energyN')}</th>
                    <td>{`${fmt(dOrb.energyEv, 3)} eV`}</td>
                  </tr>
                  <tr>
                    <th scope="row">{t('rq.readout.meanR')}</th>
                    <td data-testid="rq-read-orbital-mean">{`${fmt(dOrb.meanRA0, 3)} a₀`}</td>
                  </tr>
                  <tr>
                    <th scope="row">{t('rq.readout.peakR')}</th>
                    <td data-testid="rq-read-orbital-peak">{`${fmt(dOrb.peakRA0, 3)} a₀`}</td>
                  </tr>
                  <tr>
                    <th scope="row">{t('rq.readout.insideA0')}</th>
                    <td data-testid="rq-read-orbital-inside">{pct(dOrb.fractionInsideA0, 2)}</td>
                  </tr>
                  <tr>
                    <th scope="row">{t('rq.readout.points')}</th>
                    <td>{number(dOrb.cloud?.count ?? 0)}</td>
                  </tr>
                  <tr>
                    <th scope="row">{t('rq.readout.generationMs')}</th>
                    <td data-testid="rq-read-orbital-gen">{`${fmt(dOrb.generationMs, 1)} ms`}</td>
                  </tr>
                  <tr>
                    <th scope="row">{t('rq.readout.cacheHit')}</th>
                    <td>
                      {dOrb.cacheHit ? t('rq.readout.cacheHitYes') : t('rq.readout.cacheHitNo')}
                    </td>
                  </tr>
                </tbody>
              </table>
              <p className="field-description" data-testid="rq-orbital-desc">
                {t(`rq.orbital.desc.${dOrb.label}` as TranslationKey)}
              </p>
            </section>
          ) : null}

          {dBalmer ? (
            <section className="grav-card fluid-card" data-testid="rq-balmer-readouts">
              <table className="fluid-table num" data-testid="rq-balmer-table">
                <thead>
                  <tr>
                    <th scope="col">{t('rq.readout.line')}</th>
                    <th scope="col">{t('rq.readout.wavelengthNm')}</th>
                    <th scope="col">{t('rq.readout.energyEv')}</th>
                  </tr>
                </thead>
                <tbody>
                  {dBalmer.lines.map((line) => (
                    <tr key={line.nUpper}>
                      <th scope="row">{`${line.nUpper}→${line.nLower}`}</th>
                      <td>{fmt(line.wavelengthNm, 2)}</td>
                      <td>{fmt(line.energyEv, 3)}</td>
                    </tr>
                  ))}
                  <tr data-testid="rq-read-balmer-selected">
                    <th scope="row">{t('rq.readout.selected')}</th>
                    <td>{`${fmt(dBalmer.selectedNm, 2)} nm`}</td>
                    <td>{`${fmt(dBalmer.selectedEnergyEv, 3)} eV`}</td>
                  </tr>
                </tbody>
              </table>
            </section>
          ) : null}

          {dPhoto ? (
            <section className="grav-card fluid-card" data-testid="rq-photo-readouts">
              <table className="fluid-table num">
                <tbody>
                  <tr>
                    <th scope="row">{t('rq.readout.workFunction')}</th>
                    <td>{`${fmt(dPhoto.workFunctionEv, 2)} eV (${dPhoto.metal})`}</td>
                  </tr>
                  <tr>
                    <th scope="row">{t('rq.readout.photonEnergy')}</th>
                    <td data-testid="rq-read-photon-energy">{`${fmt(dPhoto.photonEnergyEv, 3)} eV`}</td>
                  </tr>
                  <tr>
                    <th scope="row">{t('rq.readout.kMax')}</th>
                    <td data-testid="rq-read-kmax">
                      {dPhoto.emitting ? `${fmt(dPhoto.kMaxEv, 3)} eV` : '—'}
                    </td>
                  </tr>
                  <tr>
                    <th scope="row">{t('rq.readout.stopping')}</th>
                    <td data-testid="rq-read-stopping">
                      {dPhoto.emitting ? `${fmt(dPhoto.stoppingV, 3)} V` : '—'}
                    </td>
                  </tr>
                  <tr>
                    <th scope="row">{t('rq.readout.threshold')}</th>
                    <td data-testid="rq-read-threshold">{`${fmt(dPhoto.thresholdWavelengthNm, 1)} nm`}</td>
                  </tr>
                  <tr>
                    <th scope="row">{t('rq.readout.emitting')}</th>
                    <td data-testid="rq-read-emitting">
                      {dPhoto.emitting ? t('rq.readout.emittingYes') : t('rq.readout.emittingNo')}
                    </td>
                  </tr>
                  <tr>
                    <th scope="row">{t('rq.readout.countRate')}</th>
                    <td>{`${fmt(dPhoto.countRate, 1)} /s`}</td>
                  </tr>
                </tbody>
              </table>
            </section>
          ) : null}

          {dUnc ? (
            <section className="grav-card fluid-card" data-testid="rq-uncertainty-readouts">
              <table className="fluid-table num">
                <tbody>
                  <tr>
                    <th scope="row">{t('rq.readout.sigmaX')}</th>
                    <td data-testid="rq-read-dx">{`${fmt(dUnc.deltaXM * 1e12, 2)} pm`}</td>
                  </tr>
                  <tr>
                    <th scope="row">{t('rq.readout.sigmaP')}</th>
                    <td data-testid="rq-read-dp">{`${dUnc.deltaPM.toExponential(3)} kg·m/s`}</td>
                  </tr>
                  <tr>
                    <th scope="row">{t('rq.readout.product')}</th>
                    <td data-testid="rq-read-product">{`${dUnc.productJ.toExponential(3)} J·s`}</td>
                  </tr>
                  <tr>
                    <th scope="row">{t('rq.readout.minProduct')}</th>
                    <td>{`${dUnc.minProductJ.toExponential(3)} J·s`}</td>
                  </tr>
                  <tr>
                    <th scope="row">{t('rq.readout.measuredSigma')}</th>
                    <td data-testid="rq-read-sigma-measured">{`${dUnc.sigmaMeasuredPM.toExponential(3)} kg·m/s`}</td>
                  </tr>
                  <tr>
                    <th scope="row">{t('rq.readout.bins')}</th>
                    <td>{number(dUnc.momentumCounts.length)}</td>
                  </tr>
                </tbody>
              </table>
            </section>
          ) : null}

          <section className="grav-card fluid-card" data-testid="rq-model-card">
            <header className="grav-card__head">
              <h3 className="grav-card__subtitle">
                <span aria-hidden="true">◈</span> {t('rq.section.modelCard')}
              </h3>
            </header>
            {content ? (
              <>
                <p className="field-description" data-testid="rq-model-shows">
                  <strong>{t('rq.section.shows')}:</strong> {loc(content.modelCard.shows)}
                </p>
                <p className="field-description" data-testid="rq-model-note">
                  <strong>{t('rq.section.doesNotShow')}:</strong>{' '}
                  {loc(content.modelCard.doesNotShow)}
                </p>
                <p className="field-description num" data-testid="rq-model-formula">
                  <strong>{t('rq.section.formula')}:</strong>{' '}
                  <bdi dir="ltr">{content.modelCard.formula}</bdi>
                </p>
                <p className="field-description">
                  <strong>{t('rq.section.scale')}:</strong> {loc(content.modelCard.scale)}
                </p>
                <p className="field-description">
                  <strong>{t('rq.section.tryThis')}:</strong> {loc(content.modelCard.tryThis)}
                </p>
                {content.validationRef ? (
                  <p className="field-description" data-testid="rq-model-validation-ref">
                    <strong>{t('modelCard.reference')}:</strong>{' '}
                    <bdi dir="ltr">{content.validationRef}</bdi>
                  </p>
                ) : null}
              </>
            ) : null}
          </section>

          <section className="grav-card fluid-card" data-testid="rq-glossary-card">
            <details className="grav-details" open={advanced}>
              <summary>{t('rq.glossary.title')}</summary>
              <dl className="field-description">
                <dt>{t('rq.glossary.frame')}</dt>
                <dd>{t('rq.glossary.frameDef')}</dd>
                <dt>{t('rq.glossary.properTime')}</dt>
                <dd>{t('rq.glossary.properTimeDef')}</dd>
                <dt>{t('rq.glossary.probability')}</dt>
                <dd>{t('rq.glossary.probabilityDef')}</dd>
                <dt>{t('rq.glossary.wavefunction')}</dt>
                <dd>{t('rq.glossary.wavefunctionDef')}</dd>
                <dt>{t('rq.glossary.photon')}</dt>
                <dd>{t('rq.glossary.photonDef')}</dd>
              </dl>
            </details>
          </section>
        </aside>
      ) : (
        <LabPanelTab
          label={t('grav.inspector.title')}
          side="end"
          testId="lab-tab-rq-inspector"
          onOpen={() => setInspectorOpen(true)}
        />
      )}

      <section
        className={`time-cluster grav-time-cluster fluid-time-cluster glass${paused ? ' time-cluster--paused' : ''}`}
        aria-label={t('rq.time.play')}
        data-testid="rq-time-cluster"
      >
        <div className="time-cluster__row">
          <button
            type="button"
            className="icon-btn icon-btn--primary"
            aria-label={paused ? t('rq.time.play') : t('rq.time.pause')}
            data-testid="rq-play-pause"
            onClick={togglePlay}
          >
            {paused ? '▶' : '❚❚'}
          </button>
          <label className="grav-speed-select">
            <span className="field-label">{t('rq.time.speed')}</span>
            <select
              className="select"
              value={speed}
              data-testid="rq-speed"
              onChange={(event) => changeSpeed(Number(event.target.value))}
            >
              {SPEED_OPTIONS.map((v) => (
                <option key={v} value={v}>
                  {`${v}×`}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="icon-btn"
            aria-label={t('rq.tool.reset')}
            data-testid="rq-reset"
            onClick={resetScene}
          >
            ⟲
          </button>
          <output className="time-cluster__clock num" data-testid="rq-clock">
            {t('rq.time.clock', { time: `${fmt(diag?.timeSec ?? 0, 2)} s` })}
          </output>
        </div>
      </section>

      {toolsOpen ? (
        <div
          className="grav-dock wave-dock glass thermo-dock rq-dock lab-panel-open"
          data-testid="rq-dock"
          role="toolbar"
          aria-label={t('rq.lab')}
        >
          <LabPanelCollapse
            label={t('common.close')}
            testId="lab-collapse-rq-tools"
            onClose={() => setToolsOpen(false)}
          />
          <div className="mech-dock__row">
            <button
              type="button"
              className="icon-btn"
              aria-label={t('rq.time.rewind')}
              data-testid="rq-rewind"
              onClick={rewind}
            >
              ⟲
            </button>
            <button
              type="button"
              className="icon-btn"
              aria-label={t('rq.time.step')}
              data-testid="rq-step"
              onClick={stepOnce}
            >
              ▸
            </button>
            <button
              type="button"
              className="mech-tool-btn"
              data-testid="rq-presets-dock"
              onClick={() => {
                setFailedFile(null);
                setPresetsOpen(true);
              }}
            >
              {t('rq.tool.presets')}
            </button>
            <button
              type="button"
              className={`mech-tool-btn${advanced ? ' mech-tool-btn--active' : ''}`}
              aria-pressed={advanced}
              data-testid="rq-advanced-toggle"
              onClick={() => setAdvanced((v) => !v)}
            >
              {t('rq.tool.advanced')}
            </button>
            <button
              type="button"
              className="mech-tool-btn"
              data-testid="rq-csv"
              onClick={exportCsv}
            >
              {t('rq.tool.csv')}
            </button>
          </div>
          <p className="field-description wave-dock__hint" data-testid="rq-dock-hint">
            {loc(content?.goal)}
          </p>
        </div>
      ) : (
        <LabPanelTab
          label={t('lab.tools')}
          side="startBottom"
          testId="lab-tab-rq-tools"
          onOpen={() => setToolsOpen(true)}
        />
      )}

      <Dialog
        open={presetsOpen}
        title={t('rq.presets.title')}
        onClose={() => setPresetsOpen(false)}
        size="lg"
        closeLabel={labels.closeLabel}
        closeTooltip={labels.closeTooltip}
      >
        <p className="field-description num">
          {t('rq.presets.count', { count: number(RQ_EXPERIMENTS.length) })}
        </p>
        <div className="grav-preset-grid" data-testid="rq-preset-dialog">
          {RQ_EXPERIMENTS.map((entry) => (
            <button
              key={entry.file}
              type="button"
              className="grav-preset-card glass"
              data-preset-id={entry.id}
              data-testid={`rq-preset-${entry.id}`}
              onClick={() => {
                setFailedFile(entry.file);
                void loadPresetFile(entry.file);
              }}
            >
              <strong>{t(`rq.preset.${entry.id}` as TranslationKey)}</strong>
              <small className="num">{entry.file}</small>
            </button>
          ))}
        </div>
      </Dialog>

      <MissionOverlay lab="rq" />

      <span className="sr-only" data-testid="rq-ready">
        {ready ? 'true' : 'false'}
      </span>
      <span className="sr-only" data-testid="rq-mode">
        {mode}
      </span>
      <span className="sr-only" data-testid="rq-topic">
        {topic}
      </span>
      <span className="sr-only" data-testid="rq-step-index">
        {number(diag?.stepIndex ?? 0)}
      </span>
      <span className="sr-only" data-testid="rq-time">
        {(diag?.timeSec ?? 0).toFixed(6)}
      </span>
      <span className="sr-only" data-testid="rq-preset">
        {experimentId}
      </span>
    </div>
  );
}

function RqSlider(props: {
  readonly id: string;
  readonly testId?: string;
  readonly label: string;
  readonly value: number;
  readonly min: number;
  readonly max: number;
  readonly step: number;
  readonly digits?: number;
  readonly suffix?: string;
  readonly numericLabel?: string;
  readonly onChange: (value: number) => void;
}) {
  const digits = props.digits ?? 2;
  const rounded = Number(props.value.toFixed(digits));
  const clamp = (v: number) => Math.max(props.min, Math.min(props.max, v));
  return (
    <div className="elec-slider">
      <label className="field-label" htmlFor={props.id}>
        {props.label}:{' '}
        <span className="num">
          {rounded}
          {props.suffix ?? ''}
        </span>
      </label>
      <div className="elec-slider-row">
        <input
          id={props.id}
          type="range"
          className="fluid-slider"
          min={props.min}
          max={props.max}
          step={props.step}
          value={rounded}
          data-testid={props.testId}
          onChange={(event) => props.onChange(Number(event.target.value))}
        />
        <input
          type="number"
          className="input elec-num"
          aria-label={props.numericLabel ?? props.label}
          min={props.min}
          max={props.max}
          step={props.step}
          value={rounded}
          data-testid={props.testId ? `${props.testId}-number` : undefined}
          onChange={(event) => {
            const v = Number(event.target.value);
            if (Number.isFinite(v)) props.onChange(clamp(v));
          }}
        />
      </div>
    </div>
  );
}
