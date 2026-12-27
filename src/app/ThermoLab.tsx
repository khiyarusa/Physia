import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import { SIM_CONFIG } from '../config/sim';
import {
  CYCLE_KINDS,
  GAS_SPECIES_IDS,
  MATERIAL_IDS,
  THERMO_CONFIG,
  THERMO_MODES,
  type ThermoMode,
} from '../config/thermo';
import { Button, Dialog, useDialogLabels } from '../design/components';
import { isDarkSystemPreference, resolveTheme } from '../design/themes';
import { useI18n, type TranslationKey } from '../i18n';
import { mapThermo } from '../missions/lab-mappers';
import { startMissionForLab } from '../missions/loader';
import { SimulationClient } from '../sim/client';
import { applyCommand, type SimCommand } from '../sim/commands';
import { SimulationEngine } from '../sim/engine';
import { vdwCompressibilityZ, vdwPressurePa } from '../sim/thermo/stats';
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
import { ModelCard } from './ModelCard';
import { readScreenshotParams } from './screenshot-mode';
import {
  buildGuidedScene,
  buildThermoCsv,
  cloneDoc,
  experimentIdOf,
  summarizeThermo,
  THERMO_EXPERIMENTS,
  type ThermoCsvRow,
} from './thermo/helpers';
import { drawThermoScene } from './thermo/render';
import type { Capabilities } from '../platform/capabilities';
import type { SceneDocument } from '../sim/ir';
import type { ThermoDiagnostics } from '../sim/thermo/solver';

const PRESET_URLS = import.meta.glob('../content/thermo/*.physia.json', {
  query: '?url',
  import: 'default',
  eager: true,
}) as Record<string, string>;

const SCREENSHOT_FILES: Readonly<Record<string, string>> = {
  'thermo-gas': '05-speed-distribution.physia.json',
  'thermo-cycle': '10-carnot-bound.physia.json',
  'thermo-conduction': '07-conduction-melt-race.physia.json',
  'thermo-phase': '09-ice-to-steam.physia.json',
};

const SCREENSHOT_STEPS: Readonly<Record<string, number>> = {
  'thermo-gas': 60,
  'thermo-cycle': 60,
  'thermo-conduction': 300,
  'thermo-phase': 480,
};

const MODE_FIRST_PRESET: Readonly<Record<ThermoMode, string>> = {
  gas: 'squeeze-boyle',
  cycles: 'carnot-bound',
  conduction: 'conduction-melt-race',
  radiation: 'radiation-wien',
  phase: 'ice-to-steam',
};

const SPEED_OPTIONS = [0.1, 0.25, 0.5, 1, 2] as const;

function presetUrl(file: string): string | null {
  const entry = Object.entries(PRESET_URLS).find(([path]) => path.endsWith(file));
  return entry ? entry[1] : null;
}

function presetFileFor(code: string): string | null {
  return (
    THERMO_CONFIG.experiments.files.find(
      (f) => f.replace(/^\d+-/, '').replace(/\.physia\.json$/, '') === code || f.includes(code),
    ) ?? null
  );
}

export function ThermoLab({ capabilities }: { readonly capabilities: Capabilities }) {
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
  const reducedMotionRef = useRef(reducedMotion);
  reducedMotionRef.current = reducedMotion;
  const languageRef = useRef(language);
  languageRef.current = language;

  const [docState, setDocState] = useState<SceneDocument>(() => buildGuidedScene());
  const docRef = useRef(docState);
  docRef.current = docState;
  const baseDocRef = useRef<SceneDocument>(docState);
  const [diag, setDiag] = useState<ThermoDiagnostics | null>(null);
  const diagRef = useRef<ThermoDiagnostics | null>(null);
  const [history, setHistory] = useState<readonly { t: number; p: number; temp: number }[]>([]);
  const historyRef = useRef<{ t: number; p: number; temp: number }[]>([]);
  const [ready, setReady] = useState(false);
  const [leftOpen, setLeftOpen] = useLabPanelState('thermo', 'left');
  const [inspectorOpen, setInspectorOpen] = useLabPanelState('thermo', 'inspector');
  const [toolsOpen, setToolsOpen] = useLabPanelState('thermo', 'tools');
  const [paused, setPaused] = useState(true);
  const pausedRef = useRef(true);
  const [speed, setSpeed] = useState(1);
  const speedRef = useRef(1);
  const [tick, setTick] = useState(0);
  const tickRef = useRef(0);
  const [advanced, setAdvanced] = useState(false);
  const [vdwEnabled, setVdwEnabled] = useState(false);
  const [presetsOpen, setPresetsOpen] = useState(false);
  const [presetLoading, setPresetLoading] = useState(false);
  const [presetError, setPresetError] = useState<string | null>(null);
  const [failedFile, setFailedFile] = useState<string | null>(null);
  const [workerError, setWorkerError] = useState<string | null>(null);
  const [guidedOn, setGuidedOn] = useState(true);
  const guidedOnRef = useRef(true);
  const [guidedStep, setGuidedStep] = useState(0);
  const guidedStepRef = useRef(0);
  const [guidedDone, setGuidedDone] = useState(false);
  const [guidedVerified, setGuidedVerified] = useState(false);
  const [guidedMessage, setGuidedMessage] = useState<string | null>(null);
  const guidedInitialRef = useRef<{ p: number; v: number } | null>(null);
  const clientRef = useRef<SimulationClient | null>(null);
  const engineRef = useRef<SimulationEngine | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const lastUiRef = useRef(0);
  const ingestRef = useRef<(d: ThermoDiagnostics, force: boolean) => void>(() => undefined);
  const drawRef = useRef<() => void>(() => undefined);
  const sessionRef = useRef(0);
  const experimentId = experimentIdOf(docState);
  const experimentIdRef = useRef(experimentId);
  experimentIdRef.current = experimentId;
  const mode: ThermoMode = diag?.mode ?? docState.thermo?.mode ?? 'gas';
  const modeRef = useRef(mode);
  modeRef.current = mode;

  const setPausedState = useCallback((next: boolean) => {
    pausedRef.current = next;
    setPaused(next);
    clientRef.current?.setPaused(next);
    engineRef.current?.setPaused(next);
  }, []);

  const applyCmd = useCallback((command: SimCommand) => {
    const outcome = applyCommand(docRef.current, command);
    if (!outcome.ok || !outcome.doc) return outcome;
    if (outcome.doc !== docRef.current) {
      docRef.current = outcome.doc;
      setDocState(outcome.doc);
    }
    if (clientRef.current) clientRef.current.command(command);
    else if (engineRef.current) {
      engineRef.current.applyCommand(command);
      const d = engineRef.current.thermoDiagnostics();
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
    drawThermoScene(
      canvas,
      {
        doc: docRef.current,
        diag: diagRef.current,
        theme: themeRef.current,
        colorBlindSafe: settings.colorBlindPalette,
        reducedMotion: reducedMotionRef.current,
        screenshot: screenshot.active,
      },
      w,
      h,
      dpr,
    );
  }, [screenshot.active, settings.colorBlindPalette]);
  drawRef.current = drawNow;

  const ingest = useCallback((d: ThermoDiagnostics, force: boolean) => {
    diagRef.current = d;
    if (missionSessionActiveFor('thermo')) {
      const cur = docRef.current;
      publishMissionSnapshot('thermo', mapThermo(cur, d, { simTime: d.timeSec }), cur);
    }
    if (guidedOnRef.current && guidedStepRef.current === 2 && d.gas) {
      const init = guidedInitialRef.current;
      const vRatio = init ? d.gas.volumeM3 / init.v : 0;
      if (vRatio <= 0.6 && d.timeSec > 0.0019) {
        guidedStepRef.current = 3;
        setGuidedStep(3);
        setGuidedMessage(null);
      }
    }
    if (d.mode === 'gas' && d.gas) {
      const ring = historyRef.current;
      if (ring.length === 0 || Math.abs(ring[ring.length - 1]!.t - d.gas.timeSec) > 1e-12) {
        ring.push({ t: d.gas.timeSec, p: d.gas.pressureMeasuredPa, temp: d.gas.temperatureK });
        if (ring.length > THERMO_CONFIG.probes.csvHistory) ring.shift();
      }
    }
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (force || pausedRef.current || now - lastUiRef.current >= 40) {
      lastUiRef.current = now;
      setDiag(d);
      if (d.mode === 'gas' && historyRef.current.length > 0) setHistory([...historyRef.current]);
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
      historyRef.current = [];
      setHistory([]);
      setReady(false);
      setPresetError(null);
      setPresetLoading(false);
      setWorkerError(null);
      setFailedFile(null);
      setGuidedMessage(null);
      setGuidedVerified(false);
      setGuidedDone(false);
      lastUiRef.current = 0;
      const id = experimentIdOf(clean);
      experimentIdRef.current = id;
      const isGuided = id === 'guided';
      setGuidedOn(isGuided);
      guidedOnRef.current = isGuided;
      guidedStepRef.current = 0;
      setGuidedStep(0);
      guidedInitialRef.current = null;
      if (screenshot.active) {
        const engine = new SimulationEngine(clean);
        engineRef.current = engine;
        engine.setPaused(true);
        const sceneKey = options?.scene ?? screenshot.scene ?? '';
        const steps = SCREENSHOT_STEPS[sceneKey] ?? 4;
        for (let i = 0; i < steps; i += 1) engine.stepOnce();
        const dg = engine.thermoDiagnostics();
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
          if (reply.thermo) ingestRef.current(reply.thermo, reply.stepIndex === 0);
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
    return registerMissionAdapter('thermo', {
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
        setPresetError('thermo.presets.loadFailed');
        setFailedFile(file);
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
        setPresetError('thermo.presets.loadFailed');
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
    const missionStart = !screenshot.active ? startMissionForLab('thermo') : null;
    if (missionStart) {
      loadDocument(missionStart.doc, {});
    } else if (screenshot.active) {
      const scene = screenshot.scene ?? 'thermo-gas';
      const file = SCREENSHOT_FILES[scene] ?? SCREENSHOT_FILES['thermo-gas']!;
      void loadPresetRef.current(file, { scene });
    } else if (presetQuery && presetQuery !== 'guided') {
      const match = presetFileFor(presetQuery);
      if (match) void loadPresetRef.current(match, {});
      else loadDocument(buildGuidedScene(), {});
    } else {
      loadDocument(buildGuidedScene(), {});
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
    (window as unknown as { __physiaThermo?: Record<string, unknown> }).__physiaThermo = {
      ready,
      preset: experimentIdOf(docRef.current),
      mode: d?.mode ?? docRef.current.thermo?.mode ?? 'gas',
      stepIndex: d?.stepIndex ?? 0,
      time: d?.timeSec ?? 0,
      paused: pausedRef.current,
      guidedStep: guidedStepRef.current,
      guidedOn: guidedOnRef.current,
      pressureMeasured: d?.gas?.pressureMeasuredPa ?? null,
      pressureIdeal: d?.gas?.pressureIdealPa ?? null,
      temperatureK: d?.gas?.temperatureK ?? null,
      volumeM3: d?.gas?.volumeM3 ?? null,
      cycleEfficiency: d?.cycle?.efficiency ?? null,
      cycleKind: d?.cycle?.params.kind ?? null,
      secondLawOk: d?.cycle?.secondLawOk ?? null,
      conductionRateW: d?.conduction?.heatRateW ?? null,
      radiationPowerW: d?.radiation?.powerW ?? null,
      phaseTempC: d?.phase?.tempC ?? null,
      phaseEnergyJ: d?.phase?.energyJ ?? null,
      canvasRect: rect ? { x: rect.x, y: rect.y, width: rect.width, height: rect.height } : null,
    };
  }, [debugEnabled, ready, diag, guidedStep, guidedOn, paused, docState, tick]);

  const togglePlay = useCallback(() => {
    if (missionInputLocked()) return;
    setPausedState(!pausedRef.current);
  }, [setPausedState]);

  const stepOnce = useCallback(() => {
    if (missionInputLocked()) return;
    setPausedState(true);
    if (clientRef.current) clientRef.current.stepOnce();
    else if (engineRef.current) {
      engineRef.current.stepOnce();
      const d = engineRef.current.thermoDiagnostics();
      if (d) ingestRef.current(d, true);
    }
  }, [setPausedState]);

  const rewind = useCallback(() => {
    const target = Math.max(0, (diagRef.current?.stepIndex ?? 0) - 10);
    if (clientRef.current) clientRef.current.restore(target);
    else if (engineRef.current) {
      engineRef.current.scrubToStep(target);
      const d = engineRef.current.thermoDiagnostics();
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
    loadDocument(cloneDoc(baseDocRef.current), {});
    pushToast('thermo.tool.reset');
  }, [loadDocument, pushToast]);

  const startGuided = useCallback(() => {
    loadDocument(buildGuidedScene(), {});
    setPresetsOpen(false);
    pushToast('thermo.guided.title');
  }, [loadDocument, pushToast]);

  const loadModeExample = useCallback(
    (nextMode: ThermoMode) => {
      const file = presetFileFor(MODE_FIRST_PRESET[nextMode]);
      if (file) void loadPresetFile(file);
    },
    [loadPresetFile],
  );

  const guidedAction = useCallback(() => {
    const step = guidedStepRef.current;
    if (step === 0) {
      const g = diagRef.current?.gas;
      guidedInitialRef.current = g ? { p: g.pressureIdealPa, v: g.volumeM3 } : null;
      guidedStepRef.current = 1;
      setGuidedStep(1);
      setGuidedMessage(null);
    } else if (step === 1) {
      const init = guidedInitialRef.current;
      const v = init ? init.v * 0.5 : 0.01247;
      applyCmd({ type: 'thermoSetting', key: 'gasVolume', value: v });
      guidedStepRef.current = 2;
      setGuidedStep(2);
      setGuidedMessage(null);
      setPausedState(false);
    } else if (step === 2) {
      setPausedState(false);
      setGuidedMessage(tRef.current('thermo.guided.waiting'));
    } else if (step === 3) {
      const g = diagRef.current?.gas;
      const init = guidedInitialRef.current;
      if (!g || !init) {
        setGuidedMessage(tRef.current('thermo.guided.waiting'));
        return;
      }
      const ratio = g.volumeM3 / init.v;
      const pRatio = g.pressureMeasuredPa / init.p;
      const idealRatio = g.pressureIdealPa / init.p;
      const err = Math.abs(pRatio - idealRatio) / idealRatio;
      const ok =
        Math.abs(ratio - 0.5) < 0.02 && Math.abs(g.temperatureK - 300) / 300 < 0.03 && err < 0.08;
      setGuidedMessage(
        tRef.current('thermo.guided.verifyText', {
          ratio: `${number(ratio, { maximumFractionDigits: 3 })}×`,
          pressure: `${number(pRatio, { maximumFractionDigits: 2 })}×`,
          error: `${number(err * 100, { maximumFractionDigits: 1 })}%`,
        }),
      );
      if (ok) {
        setGuidedVerified(true);
        setGuidedDone(true);
        guidedStepRef.current = 4;
        setGuidedStep(4);
      }
    }
  }, [applyCmd, number, setPausedState]);

  const exportCsv = useCallback(() => {
    const rows: ThermoCsvRow[] = [];
    if (modeRef.current === 'gas') {
      for (const h of historyRef.current) {
        rows.push({ t: h.t, metric: 'pressure_measured_pa', value: h.p, unit: 'Pa' });
        rows.push({ t: h.t, metric: 'temperature_k', value: h.temp, unit: 'K' });
      }
    } else {
      const s = summarizeThermo(diagRef.current);
      if (s)
        rows.push({
          t: diagRef.current?.timeSec ?? 0,
          metric: s.metric,
          value: s.value,
          unit: s.unit,
        });
    }
    const csv = buildThermoCsv(rows, {
      sceneId: docRef.current.id,
      sceneName: docRef.current.name,
      mode: modeRef.current,
    });
    try {
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${docRef.current.id}-${languageRef.current}.csv`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 500);
      pushToast('thermo.tool.csv');
    } catch {
      // ignore download errors
    }
  }, [pushToast]);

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

  const experimentLabel = (id: string): string => t(`thermo.preset.${id}` as TranslationKey);
  const experimentDesc = (id: string): string => t(`thermo.presetDesc.${id}` as TranslationKey);
  const modeLabel = t(`thermo.mode.${mode}` as TranslationKey);
  const presetMeta = docState.meta?.preset;
  const gas = diag?.gas ?? null;
  const vdwPressure =
    gas && vdwEnabled
      ? vdwPressurePa(gas.moles, gas.temperatureK, gas.volumeM3, gas.species)
      : null;
  const vdwZ =
    gas && vdwEnabled
      ? vdwCompressibilityZ(gas.moles, gas.temperatureK, gas.volumeM3, gas.species)
      : null;
  const cycle = diag?.cycle ?? null;
  const rod = diag?.conduction ?? null;
  const rad = diag?.radiation ?? null;
  const phase = diag?.phase ?? null;
  const fmt = (value: number | null | undefined, digits = 2): string =>
    value === null || value === undefined || !Number.isFinite(value)
      ? '—'
      : number(value, { maximumFractionDigits: digits });
  const pct = (value: number | null | undefined, digits = 1): string =>
    value === null || value === undefined || !Number.isFinite(value)
      ? '—'
      : `${number(value * 100, { maximumFractionDigits: digits })}%`;
  const gasHistory = history.length > 1 ? history : [];
  const guidedDefs = [
    {
      title: 'thermo.guided.step1.title',
      body: 'thermo.guided.step1.body',
      action: 'thermo.guided.step1.action',
    },
    {
      title: 'thermo.guided.step2.title',
      body: 'thermo.guided.step2.body',
      action: 'thermo.guided.step2.action',
    },
    {
      title: 'thermo.guided.step3.title',
      body: 'thermo.guided.step3.body',
      action: 'thermo.guided.step3.action',
    },
    {
      title: 'thermo.guided.step4.title',
      body: 'thermo.guided.step4.body',
      action: 'thermo.guided.step4.action',
    },
  ] as const;
  const guidedDef = guidedDefs[Math.min(3, Math.max(0, guidedStep))] ?? guidedDefs[0];
  const gasSpec = docState.thermo?.gas;
  const cycleSpec = docState.thermo?.cycle;
  const condSpec = docState.thermo?.conduction;
  const radSpec = docState.thermo?.radiation;
  const phaseSpec = docState.thermo?.phase;

  const applyKey = (key: string, value: number | boolean | string): void => {
    applyCmd({ type: 'thermoSetting', key, value });
  };

  return (
    <div
      ref={stageRef}
      className="lab-stage grav-stage fluid-stage wave-stage thermo-stage"
      data-testid="thermo-stage"
      data-preset={experimentId}
      data-mode={mode}
      data-guided-step={guidedStep}
      tabIndex={0}
      role="application"
      aria-label={t('thermo.lab')}
      onKeyDown={stageKeyDown}
    >
      <canvas
        ref={canvasRef}
        className="lab-canvas fluid-canvas wave-canvas thermo-canvas"
        data-testid="thermo-canvas"
        aria-hidden="true"
      />

      <div className="lab-badge glass sim-badge grav-badge wave-badge" data-testid="thermo-badge">
        <span>{t('thermo.lab')}</span>
        <span className="sim-badge__sep" aria-hidden="true" />
        <span data-testid="thermo-preset-name">{experimentLabel(experimentId)}</span>
        <span className="sim-badge__sep" aria-hidden="true" />
        <span className="sim-badge__honest">{t('thermo.badge.honest')}</span>
      </div>

      <div className="grav-chips wave-chips" data-testid="thermo-chips" aria-live="polite">
        <span className="grav-chip" data-testid="thermo-mode-chip">
          {t('thermo.chip.mode', { mode: modeLabel })}
        </span>
        {gas ? (
          <>
            <span className="grav-chip" data-testid="thermo-gas-chip">
              {`P ${(gas.pressureMeasuredPa / 1000).toFixed(1)} kPa · T ${gas.temperatureK.toFixed(0)} K`}
            </span>
            <span className="grav-chip" data-testid="thermo-timewarp-chip">
              {t('thermo.chip.timeWarp', { warp: `×${THERMO_CONFIG.gas.timeWarp}` })}
            </span>
          </>
        ) : null}
        {cycle ? (
          <span className="grav-chip" data-testid="thermo-cycle-chip">
            {`η ${pct(cycle.efficiency)} · ${cycle.secondLawOk ? t('thermo.chip.secondLawOk') : t('thermo.chip.secondLawViolated')}`}
          </span>
        ) : null}
        {rod ? (
          <span className="grav-chip" data-testid="thermo-rod-chip">
            {`${rod.material} · Q/t ${fmt(rod.heatRateW, 3)} W`}
          </span>
        ) : null}
        {rad ? (
          <span className="grav-chip" data-testid="thermo-rad-chip">
            {`P ${fmt(rad.powerW, 1)} W · λmax ${fmt(rad.wienPeakNm / 1000, 1)} µm`}
          </span>
        ) : null}
        {phase ? (
          <span className="grav-chip" data-testid="thermo-phase-chip">
            {`${fmt(phase.tempC, 1)} °C · ${fmt(phase.energyJ / 1000, 1)} kJ`}
          </span>
        ) : null}
        {diag?.nonFinite ? (
          <span className="grav-chip grav-chip--warn" data-testid="thermo-nonfinite-chip">
            {t('thermo.chip.nonFinite')}
          </span>
        ) : null}
      </div>

      {presetLoading ? (
        <div className="lab-overlay glass" role="status" data-testid="thermo-loading">
          {t('thermo.presets.loading')}
        </div>
      ) : null}
      {!ready && !presetLoading && !screenshot.active ? (
        <div className="lab-overlay glass" role="status" data-testid="thermo-preparing">
          {t('thermo.presets.loading')}
        </div>
      ) : null}
      {workerError ? (
        <div className="lab-error glass" role="alert" data-testid="thermo-error">
          <h2 className="lab-error__title">{t('thermo.error.load')}</h2>
          <p className="lab-error__body">{t('thermo.error.worker', { reason: workerError })}</p>
          <Button variant="primary" onClick={resetScene}>
            {t('thermo.tool.reset')}
          </Button>
        </div>
      ) : null}
      {presetError ? (
        <div className="lab-error glass" role="alert" data-testid="thermo-preset-error">
          <h2 className="lab-error__title">{t('thermo.presets.loadFailed')}</h2>
          <div className="sim-actions">
            <Button
              variant="primary"
              onClick={() => {
                if (failedFile) void loadPresetFile(failedFile);
              }}
            >
              {t('thermo.presets.retry')}
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                setPresetError(null);
                setFailedFile(null);
              }}
            >
              {t('common.close')}
            </Button>
          </div>
        </div>
      ) : null}

      {leftOpen ? (
        <aside className="grav-left wave-left glass lab-panel-open" data-testid="thermo-left">
          <LabPanelCollapse
            label={t('common.close')}
            testId="lab-collapse-thermo-left"
            onClose={() => setLeftOpen(false)}
          />
          {guidedOn ? (
            <section className="grav-card fluid-card" data-testid="thermo-guided-card">
              <header className="grav-card__head">
                <h2 className="sim-panel__title">{t('thermo.guided.title')}</h2>
                <span className="grav-muted num">
                  {t('thermo.guided.progress', {
                    step: number(Math.min(THERMO_CONFIG.guided.steps, guidedStep + 1)),
                    total: number(THERMO_CONFIG.guided.steps),
                  })}
                </span>
              </header>
              {guidedDone || guidedStep >= 4 ? (
                <p className="grav-card__ok" data-testid="thermo-guided-complete">
                  {t('thermo.guided.complete')}
                </p>
              ) : (
                <>
                  <div
                    className="grav-steps"
                    role="progressbar"
                    aria-valuenow={guidedStep + 1}
                    aria-valuemin={1}
                    aria-valuemax={THERMO_CONFIG.guided.steps}
                  >
                    {Array.from({ length: THERMO_CONFIG.guided.steps }, (_, i) => (
                      <span
                        key={i}
                        className={`grav-step-dot${i < guidedStep ? ' grav-step-dot--done' : ''}${i === guidedStep ? ' grav-step-dot--current' : ''}`}
                      >
                        {number(i + 1)}
                      </span>
                    ))}
                  </div>
                  <h3 className="grav-card__subtitle" data-testid="thermo-guided-title">
                    {t(guidedDef.title as TranslationKey)}
                  </h3>
                  <p className="grav-card__body" data-testid="thermo-guided-body">
                    {t(guidedDef.body as TranslationKey)}
                  </p>
                  {guidedMessage ? (
                    <p className="grav-card__err" role="alert" data-testid="thermo-guided-message">
                      {guidedMessage}
                    </p>
                  ) : null}
                  <div className="grav-card__actions">
                    <button
                      type="button"
                      className="grav-primary-btn"
                      data-testid="thermo-guided-action"
                      onClick={guidedAction}
                    >
                      {t(guidedDef.action as TranslationKey)}
                    </button>
                  </div>
                </>
              )}
              {guidedVerified ? (
                <p className="grav-card__ok" data-testid="thermo-guided-verified">
                  {t('thermo.guided.verified')}
                </p>
              ) : (
                <span className="sr-only" data-testid="thermo-guided-verified">
                  false
                </span>
              )}
              <div className="grav-card__actions">
                <Button variant="ghost" onClick={startGuided}>
                  {t('thermo.guided.restart')}
                </Button>
              </div>
            </section>
          ) : (
            <section className="grav-card fluid-card" data-testid="thermo-preset-card">
              <header className="grav-card__head">
                <h2 className="sim-panel__title">{experimentLabel(experimentId)}</h2>
                <button
                  type="button"
                  className="sim-chip-btn"
                  data-testid="thermo-presets-open"
                  onClick={() => {
                    setFailedFile(null);
                    setPresetsOpen(true);
                  }}
                >
                  {t('thermo.presets.open')}
                </button>
              </header>
              <p className="grav-card__body">{experimentDesc(experimentId)}</p>
              <ModelCard lab="thermo" experimentId={experimentId} presetMeta={presetMeta} />
              <div className="grav-card__actions">
                <Button variant="primary" onClick={startGuided}>
                  {t('thermo.tool.guided')}
                </Button>
              </div>
            </section>
          )}

          <section className="grav-card fluid-card" data-testid="thermo-experiment-card">
            <header className="grav-card__head">
              <h2 className="sim-panel__title">{experimentLabel(experimentId)}</h2>
              <span className="grav-muted num">{modeLabel}</span>
            </header>
            <p className="field-description">{experimentDesc(experimentId)}</p>
            <p className="field-description num">
              {t('thermo.time.clock', { time: `${fmt(diag?.timeSec ?? 0, 3)} s` })}
            </p>
          </section>

          <section className="grav-card fluid-card" data-testid="thermo-mode-card">
            <header className="grav-card__head">
              <h2 className="sim-panel__title">{t('thermo.mode.switch')}</h2>
            </header>
            <div className="grav-card__actions">
              {THERMO_MODES.map((m) => (
                <button
                  key={m}
                  type="button"
                  className={`grav-chip-btn${mode === m ? ' grav-chip-btn--active' : ''}`}
                  aria-pressed={mode === m}
                  data-testid={`thermo-mode-${m}`}
                  onClick={() => loadModeExample(m)}
                >
                  {t(`thermo.mode.${m}` as TranslationKey)}
                </button>
              ))}
            </div>
          </section>

          {mode === 'gas' ? (
            <section className="grav-card fluid-card" data-testid="thermo-panel-gas">
              <header className="grav-card__head">
                <h2 className="sim-panel__title">{t('thermo.gas.title')}</h2>
              </header>
              <div className="grav-card__actions">
                {GAS_SPECIES_IDS.map((sp) => (
                  <button
                    key={sp}
                    type="button"
                    className={`grav-chip-btn${gasSpec?.species === sp ? ' grav-chip-btn--active' : ''}`}
                    aria-pressed={gasSpec?.species === sp}
                    data-testid={`thermo-species-${sp}`}
                    onClick={() => applyKey('gasSpecies', sp)}
                  >
                    {sp}
                  </button>
                ))}
              </div>
              <ParamSlider
                id="thermo-gas-temp"
                testId="thermo-gas-temp"
                label={t('thermo.gas.tempTarget')}
                value={gasSpec?.targetTemperatureK ?? gasSpec?.temperatureK ?? 300}
                min={50}
                max={1000}
                step={5}
                digits={0}
                suffix=" K"
                onChange={(v) => applyKey('gasTargetTemperature', v)}
              />
              <ParamSlider
                id="thermo-gas-moles"
                testId="thermo-gas-moles"
                label={t('thermo.gas.moles')}
                value={gasSpec?.moles ?? 1}
                min={0.1}
                max={5}
                step={0.1}
                digits={1}
                suffix=" mol"
                onChange={(v) => applyKey('gasMoles', v)}
              />
              <ParamSlider
                id="thermo-gas-volume"
                testId="thermo-gas-volume"
                label={t('thermo.gas.volume')}
                value={(gasSpec?.volumeM3 ?? 0.02494) * 1000}
                min={3}
                max={50}
                step={0.5}
                digits={1}
                suffix=" L"
                onChange={(v) => applyKey('gasVolume', v / 1000)}
              />
              <div className="grav-card__actions">
                {(['adiabatic', 'isothermal', 'heated'] as const).map((w) => (
                  <button
                    key={w}
                    type="button"
                    className={`grav-chip-btn${(gasSpec?.wallMode ?? 'adiabatic') === w ? ' grav-chip-btn--active' : ''}`}
                    aria-pressed={(gasSpec?.wallMode ?? 'adiabatic') === w}
                    data-testid={`thermo-wall-${w}`}
                    onClick={() => applyKey('gasWallMode', w)}
                  >
                    {t(`thermo.gas.wall.${w}` as TranslationKey)}
                  </button>
                ))}
              </div>
              <div className="grav-card__actions">
                {(['locked', 'driven'] as const).map((p) => (
                  <button
                    key={p}
                    type="button"
                    className={`grav-chip-btn${(gasSpec?.pistonMode ?? 'locked') === p ? ' grav-chip-btn--active' : ''}`}
                    aria-pressed={(gasSpec?.pistonMode ?? 'locked') === p}
                    data-testid={`thermo-piston-${p}`}
                    onClick={() => applyKey('gasPistonMode', p)}
                  >
                    {t(`thermo.gas.piston.${p}` as TranslationKey)}
                  </button>
                ))}
                <button
                  type="button"
                  className="grav-chip-btn"
                  data-testid="thermo-free-expansion"
                  onClick={() => applyKey('gasFreeExpansion', true)}
                >
                  {t('thermo.gas.freeExpansion')}
                </button>
              </div>
              <ParamSlider
                id="thermo-gas-piston-speed"
                testId="thermo-gas-piston-speed"
                label={t('thermo.gas.pistonSpeed')}
                value={gasSpec?.pistonSpeedMps ?? THERMO_CONFIG.gas.defaultPistonSpeedMps}
                min={-THERMO_CONFIG.gas.maxPistonSpeedMps}
                max={THERMO_CONFIG.gas.maxPistonSpeedMps}
                step={0.5}
                digits={1}
                suffix=" m/s"
                onChange={(v) => applyKey('gasPistonSpeed', v)}
              />
              {advanced ? (
                <>
                  <ParamSlider
                    id="thermo-gas-particles"
                    testId="thermo-gas-particles"
                    label={t('thermo.gas.particles')}
                    value={gasSpec?.particleCount ?? THERMO_CONFIG.gas.defaultParticleCount}
                    min={100}
                    max={4000}
                    step={100}
                    digits={0}
                    onChange={(v) => applyKey('gasParticles', v)}
                  />
                  <div className="wave-toggle-row">
                    <label className="wave-check">
                      <input
                        type="checkbox"
                        checked={gasSpec?.collisions === true}
                        data-testid="thermo-gas-collisions"
                        onChange={(e) => applyKey('gasCollisions', e.target.checked)}
                      />
                      <span>{t('thermo.gas.collisions')}</span>
                    </label>
                  </div>
                  <div className="wave-toggle-row">
                    <label className="wave-check">
                      <input
                        type="checkbox"
                        checked={vdwEnabled}
                        data-testid="thermo-vdw-toggle"
                        onChange={(e) => setVdwEnabled(e.target.checked)}
                      />
                      <span>{t('thermo.gas.vdw')}</span>
                    </label>
                  </div>
                  {vdwEnabled ? (
                    <p className="field-description" data-testid="thermo-vdw-note">
                      {t('thermo.gas.vdwNote')}
                    </p>
                  ) : null}
                </>
              ) : null}
              <div className="grav-card__actions">
                <button
                  type="button"
                  className="grav-chip-btn"
                  data-testid="thermo-gas-reset"
                  onClick={() => applyKey('gasReset', 1)}
                >
                  {t('thermo.tool.reset')}
                </button>
              </div>
              <p className="field-description">{t('thermo.gas.dragHint')}</p>
            </section>
          ) : null}

          {mode === 'cycles' ? (
            <section className="grav-card fluid-card" data-testid="thermo-panel-cycles">
              <header className="grav-card__head">
                <h2 className="sim-panel__title">{t('thermo.cycle.title')}</h2>
              </header>
              <div className="grav-card__actions">
                {CYCLE_KINDS.map((k) => (
                  <button
                    key={k}
                    type="button"
                    className={`grav-chip-btn${(cycleSpec?.kind ?? 'carnot') === k ? ' grav-chip-btn--active' : ''}`}
                    aria-pressed={(cycleSpec?.kind ?? 'carnot') === k}
                    data-testid={`thermo-cycle-${k}`}
                    onClick={() => applyKey('cycleKind', k)}
                  >
                    {t(`thermo.cycle.kind.${k}` as TranslationKey)}
                  </button>
                ))}
              </div>
              {cycle?.params.kind === 'carnot' ||
              cycle?.params.kind === 'stirling' ||
              cycle?.params.kind === 'refrigerator' ? (
                <>
                  <ParamSlider
                    id="thermo-cycle-th"
                    testId="thermo-cycle-th"
                    label={t('thermo.cycle.th')}
                    value={cycle?.params.thK ?? 600}
                    min={100}
                    max={1500}
                    step={10}
                    digits={0}
                    suffix=" K"
                    onChange={(v) => applyKey('cycleThK', v)}
                  />
                  <ParamSlider
                    id="thermo-cycle-tc"
                    testId="thermo-cycle-tc"
                    label={t('thermo.cycle.tc')}
                    value={cycle?.params.tcK ?? 300}
                    min={50}
                    max={900}
                    step={10}
                    digits={0}
                    suffix=" K"
                    onChange={(v) => applyKey('cycleTcK', v)}
                  />
                  <ParamSlider
                    id="thermo-cycle-ratio"
                    testId="thermo-cycle-ratio"
                    label={t('thermo.cycle.volumeRatio')}
                    value={cycle?.params.compressionRatio ?? 4}
                    min={1.5}
                    max={10}
                    step={0.1}
                    digits={1}
                    onChange={(v) => applyKey('cycleRatio', v)}
                  />
                </>
              ) : null}
              {cycle?.params.kind === 'otto' || cycle?.params.kind === 'diesel' ? (
                <>
                  <ParamSlider
                    id="thermo-cycle-r"
                    testId="thermo-cycle-compression"
                    label={t('thermo.cycle.compressionRatio')}
                    value={cycle?.params.compressionRatio ?? 8}
                    min={2}
                    max={20}
                    step={0.5}
                    digits={1}
                    onChange={(v) => applyKey('cycleRatio', v)}
                  />
                  {cycle?.params.kind === 'diesel' ? (
                    <ParamSlider
                      id="thermo-cycle-cutoff"
                      testId="thermo-cycle-cutoff"
                      label={t('thermo.cycle.cutoffRatio')}
                      value={cycle?.params.cutoffRatio ?? 2}
                      min={1.1}
                      max={5}
                      step={0.1}
                      digits={1}
                      onChange={(v) => applyKey('cycleCutoff', v)}
                    />
                  ) : null}
                  <ParamSlider
                    id="thermo-cycle-heat"
                    testId="thermo-cycle-heat"
                    label={t('thermo.cycle.heatInput')}
                    value={cycle?.params.heatInputJ ?? 1000}
                    min={100}
                    max={5000}
                    step={50}
                    digits={0}
                    suffix=" J"
                    onChange={(v) => applyKey('cycleHeatInput', v)}
                  />
                </>
              ) : null}
              {cycle?.params.kind === 'stirling' ? (
                <ParamSlider
                  id="thermo-cycle-regen"
                  testId="thermo-cycle-regenerator"
                  label={t('thermo.cycle.regenerator')}
                  value={cycle?.params.regenerator ?? 0.9}
                  min={0}
                  max={1}
                  step={0.01}
                  digits={2}
                  onChange={(v) => applyKey('cycleRegenerator', v)}
                />
              ) : null}
              <ParamSlider
                id="thermo-cycle-gamma"
                testId="thermo-cycle-gamma"
                label={t('thermo.cycle.gamma')}
                value={cycle?.params.gamma ?? 1.4}
                min={1.1}
                max={1.67}
                step={0.01}
                digits={2}
                onChange={(v) => applyKey('cycleGamma', v)}
              />
              <p className="field-description">{t('thermo.cycle.honesty')}</p>
            </section>
          ) : null}

          {mode === 'conduction' ? (
            <section className="grav-card fluid-card" data-testid="thermo-panel-conduction">
              <header className="grav-card__head">
                <h2 className="sim-panel__title">{t('thermo.conduction.title')}</h2>
              </header>
              <div className="grav-card__actions">
                {MATERIAL_IDS.map((m) => (
                  <button
                    key={m}
                    type="button"
                    className={`grav-chip-btn${(condSpec?.material ?? 'copper') === m ? ' grav-chip-btn--active' : ''}`}
                    aria-pressed={(condSpec?.material ?? 'copper') === m}
                    data-testid={`thermo-material-${m}`}
                    onClick={() => applyKey('conductionMaterial', m)}
                  >
                    {t(`thermo.material.${m}` as TranslationKey)}
                  </button>
                ))}
              </div>
              <ParamSlider
                id="thermo-cond-hot"
                testId="thermo-cond-hot"
                label={t('thermo.conduction.hot')}
                value={(condSpec?.hotK ?? 373.15) - 273.15}
                min={0}
                max={900}
                step={1}
                digits={0}
                suffix=" °C"
                onChange={(v) => applyKey('conductionHotK', v + 273.15)}
              />
              <ParamSlider
                id="thermo-cond-cold"
                testId="thermo-cond-cold"
                label={t('thermo.conduction.cold')}
                value={(condSpec?.coldK ?? 273.15) - 273.15}
                min={-200}
                max={800}
                step={1}
                digits={0}
                suffix=" °C"
                onChange={(v) => applyKey('conductionColdK', v + 273.15)}
              />
              {advanced ? (
                <ParamSlider
                  id="thermo-cond-nodes"
                  testId="thermo-cond-nodes"
                  label={t('thermo.conduction.nodes')}
                  value={condSpec?.nodes ?? 41}
                  min={5}
                  max={400}
                  step={1}
                  digits={0}
                  onChange={(v) => applyKey('conductionNodes', v)}
                />
              ) : null}
              <div className="grav-card__actions">
                <button
                  type="button"
                  className="grav-chip-btn"
                  data-testid="thermo-conduction-reset"
                  onClick={() => applyKey('conductionReset', 1)}
                >
                  {t('thermo.tool.reset')}
                </button>
              </div>
            </section>
          ) : null}

          {mode === 'radiation' ? (
            <section className="grav-card fluid-card" data-testid="thermo-panel-radiation">
              <header className="grav-card__head">
                <h2 className="sim-panel__title">{t('thermo.radiation.title')}</h2>
              </header>
              <div className="grav-card__actions">
                {(['stefan', 'cooling'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    className={`grav-chip-btn${(radSpec?.mode ?? 'stefan') === m ? ' grav-chip-btn--active' : ''}`}
                    aria-pressed={(radSpec?.mode ?? 'stefan') === m}
                    data-testid={`thermo-radiation-${m}`}
                    onClick={() => applyKey('radiationMode', m)}
                  >
                    {t(`thermo.radiation.mode.${m}` as TranslationKey)}
                  </button>
                ))}
              </div>
              <ParamSlider
                id="thermo-rad-temp"
                testId="thermo-rad-temp"
                label={t('thermo.radiation.temp')}
                value={radSpec?.tempK ?? 400}
                min={100}
                max={1200}
                step={5}
                digits={0}
                suffix=" K"
                onChange={(v) => applyKey('radiationTempK', v)}
              />
              <ParamSlider
                id="thermo-rad-env"
                testId="thermo-rad-env"
                label={t('thermo.radiation.env')}
                value={radSpec?.envK ?? 300}
                min={50}
                max={800}
                step={5}
                digits={0}
                suffix=" K"
                onChange={(v) => applyKey('radiationEnvK', v)}
              />
              <ParamSlider
                id="thermo-rad-emissivity"
                testId="thermo-rad-emissivity"
                label={t('thermo.radiation.emissivity')}
                value={radSpec?.emissivity ?? 0.95}
                min={0}
                max={1}
                step={0.01}
                digits={2}
                onChange={(v) => applyKey('radiationEmissivity', v)}
              />
              <ParamSlider
                id="thermo-rad-area"
                testId="thermo-rad-area"
                label={t('thermo.radiation.area')}
                value={radSpec?.areaM2 ?? 0.1}
                min={0.01}
                max={2}
                step={0.01}
                digits={2}
                suffix=" m²"
                onChange={(v) => applyKey('radiationArea', v)}
              />
              {advanced ? (
                <ParamSlider
                  id="thermo-rad-cool"
                  testId="thermo-rad-cooling"
                  label={t('thermo.radiation.coolingK')}
                  value={radSpec?.coolingK ?? 0.02}
                  min={0.002}
                  max={0.2}
                  step={0.002}
                  digits={3}
                  suffix=" 1/s"
                  onChange={(v) => applyKey('radiationCoolingK', v)}
                />
              ) : null}
            </section>
          ) : null}

          {mode === 'phase' ? (
            <section className="grav-card fluid-card" data-testid="thermo-panel-phase">
              <header className="grav-card__head">
                <h2 className="sim-panel__title">{t('thermo.phase.title')}</h2>
              </header>
              <ParamSlider
                id="thermo-phase-energy"
                testId="thermo-phase-energy"
                label={t('thermo.phase.energy')}
                value={(phase?.energyJ ?? 0) / 1000}
                min={0}
                max={(phase?.totalEnergyJ ?? 1545800) / 1000}
                step={1}
                digits={1}
                suffix=" kJ"
                onChange={(v) => applyKey('phaseEnergyJ', v * 1000)}
              />
              <ParamSlider
                id="thermo-phase-power"
                testId="thermo-phase-power"
                label={t('thermo.phase.power')}
                value={phaseSpec?.heaterPowerW ?? THERMO_CONFIG.phase.defaultPowerW}
                min={20000}
                max={1000000}
                step={10000}
                digits={0}
                suffix=" W"
                onChange={(v) => applyKey('phasePowerW', v)}
              />
              <ParamSlider
                id="thermo-phase-mass"
                testId="thermo-phase-mass"
                label={t('thermo.phase.mass')}
                value={phaseSpec?.massKg ?? 0.5}
                min={0.05}
                max={2}
                step={0.05}
                digits={2}
                suffix=" kg"
                onChange={(v) => applyKey('phaseMassKg', v)}
              />
              <div className="grav-card__actions">
                <button
                  type="button"
                  className="grav-chip-btn"
                  data-testid="thermo-phase-reset"
                  onClick={() => applyKey('phaseReset', 1)}
                >
                  {t('thermo.tool.reset')}
                </button>
              </div>
              <p className="field-description">{t('thermo.phase.pressureNote')}</p>
            </section>
          ) : null}
        </aside>
      ) : (
        <LabPanelTab
          label={t('lab.scenes')}
          side="start"
          testId="lab-tab-thermo-left"
          onOpen={() => setLeftOpen(true)}
        />
      )}

      {inspectorOpen ? (
        <aside
          className="sim-inspector grav-inspector glass thermo-inspector lab-panel-open"
          data-testid="thermo-inspector"
        >
          <LabPanelCollapse
            label={t('common.close')}
            testId="lab-collapse-thermo-inspector"
            onClose={() => setInspectorOpen(false)}
          />
          <header className="grav-card__head">
            <h2 className="sim-panel__title">{t('thermo.inspector.title')}</h2>
            <span className="grav-muted num">{modeLabel}</span>
          </header>

          {mode === 'gas' && gas ? (
            <section className="grav-card fluid-card" data-testid="thermo-gas-readouts">
              <header className="grav-card__head">
                <h3 className="grav-card__subtitle">{t('thermo.gas.readouts')}</h3>
              </header>
              <table className="fluid-table num" data-testid="thermo-gas-table">
                <tbody>
                  <tr>
                    <th scope="row">{t('thermo.gas.tMeasured')}</th>
                    <td data-testid="thermo-gas-temperature">{`${fmt(gas.temperatureK, 1)} K`}</td>
                  </tr>
                  <tr>
                    <th scope="row">{t('thermo.gas.pMeasured')}</th>
                    <td data-testid="thermo-gas-pmeasured">{`${fmt(gas.pressureMeasuredPa, 0)} Pa`}</td>
                  </tr>
                  <tr>
                    <th scope="row">{t('thermo.gas.pIdeal')}</th>
                    <td data-testid="thermo-gas-pideal">{`${fmt(gas.pressureIdealPa, 0)} Pa`}</td>
                  </tr>
                  {vdwEnabled && vdwPressure !== null ? (
                    <>
                      <tr>
                        <th scope="row">{t('thermo.gas.vdwPressure')}</th>
                        <td data-testid="thermo-vdw-pressure">{`${fmt(vdwPressure, 0)} Pa`}</td>
                      </tr>
                      <tr>
                        <th scope="row">{t('thermo.gas.vdwZ')}</th>
                        <td data-testid="thermo-vdw-z">{fmt(vdwZ, 4)}</td>
                      </tr>
                    </>
                  ) : null}
                  <tr>
                    <th scope="row">{t('thermo.gas.pError')}</th>
                    <td data-testid="thermo-gas-perror">
                      {pct(
                        Math.abs(gas.pressureMeasuredPa - gas.pressureIdealPa) /
                          Math.max(1, gas.pressureIdealPa),
                        2,
                      )}
                    </td>
                  </tr>
                  <tr>
                    <th scope="row">{t('thermo.gas.volumeV')}</th>
                    <td data-testid="thermo-gas-volume-readout">{`${fmt(gas.volumeM3 * 1000, 2)} L`}</td>
                  </tr>
                  <tr>
                    <th scope="row">{t('thermo.gas.vOverT')}</th>
                    <td>{`${(gas.volumeM3 / Math.max(1e-9, gas.temperatureK)).toExponential(2)} m³/K`}</td>
                  </tr>
                  <tr>
                    <th scope="row">{t('thermo.gas.moles')}</th>
                    <td>{`${fmt(gas.moles, 2)} mol · ${gas.species}`}</td>
                  </tr>
                  <tr>
                    <th scope="row">{t('thermo.gas.moleculesPerDot')}</th>
                    <td>{gas.moleculesPerDot.toExponential(2)}</td>
                  </tr>
                  <tr>
                    <th scope="row">{t('thermo.gas.vRms')}</th>
                    <td data-testid="thermo-gas-vrms">{`${fmt(gas.vRms, 1)} m/s`}</td>
                  </tr>
                  <tr>
                    <th scope="row">{t('thermo.gas.vMean')}</th>
                    <td>{`${fmt(gas.vMean, 1)} m/s`}</td>
                  </tr>
                  <tr>
                    <th scope="row">{t('thermo.gas.vMp')}</th>
                    <td>{`${fmt(gas.vMp, 1)} m/s`}</td>
                  </tr>
                  <tr>
                    <th scope="row">{t('thermo.gas.meanFreePath')}</th>
                    <td>{`${gas.meanFreePathM.toExponential(2)} m`}</td>
                  </tr>
                  <tr>
                    <th scope="row">{t('thermo.gas.pressureWindow')}</th>
                    <td>{`${fmt(gas.pressureWindowSec * 1e3, 3)} ms · band ±${fmt(gas.pressureBandPa, 0)} Pa`}</td>
                  </tr>
                  <tr>
                    <th scope="row">{t('thermo.gas.workBy')}</th>
                    <td data-testid="thermo-gas-work">{`${fmt(gas.workByJ, 1)} J`}</td>
                  </tr>
                  <tr>
                    <th scope="row">{t('thermo.gas.heatIn')}</th>
                    <td>{`${fmt(gas.heatInJ, 1)} J`}</td>
                  </tr>
                  <tr>
                    <th scope="row">{t('thermo.gas.auditResidual')}</th>
                    <td data-testid="thermo-gas-residual">{`${fmt(gas.energyResidualJ, 2)} J`}</td>
                  </tr>
                  <tr>
                    <th scope="row">{t('thermo.gas.agreement')}</th>
                    <td data-testid="thermo-gas-agreement">{pct(gas.agreement, 0)}</td>
                  </tr>
                </tbody>
              </table>
              {gas.quasiStaticWarning ? (
                <p className="grav-card__err" data-testid="thermo-quasistatic-warning">
                  {t('thermo.gas.quasiStatic')}
                </p>
              ) : null}
              {gasHistory.length > 1 ? (
                <MiniSparkline
                  testId="thermo-gas-graph"
                  title={t('thermo.gas.trace')}
                  points={gasHistory.map((h) => [h.t, h.p] as const)}
                  color="#f59e0b"
                />
              ) : null}
            </section>
          ) : null}

          {mode === 'cycles' && cycle ? (
            <section className="grav-card fluid-card" data-testid="thermo-cycle-readouts">
              <header className="grav-card__head">
                <h3 className="grav-card__subtitle">{t('thermo.cycle.readouts')}</h3>
              </header>
              <table className="fluid-table num" data-testid="thermo-cycle-table">
                <tbody>
                  <tr>
                    <th scope="row">{t('thermo.cycle.efficiency')}</th>
                    <td data-testid="thermo-cycle-efficiency">{pct(cycle.efficiency, 2)}</td>
                  </tr>
                  <tr>
                    <th scope="row">{t('thermo.cycle.carnotBound')}</th>
                    <td data-testid="thermo-cycle-carnot">{pct(cycle.carnotEfficiency, 2)}</td>
                  </tr>
                  {cycle.params.kind === 'refrigerator' ? (
                    <>
                      <tr>
                        <th scope="row">{t('thermo.cycle.copR')}</th>
                        <td data-testid="thermo-cycle-cop">{fmt(cycle.copRefrigerator, 2)}</td>
                      </tr>
                      <tr>
                        <th scope="row">{t('thermo.cycle.copHP')}</th>
                        <td>{fmt(cycle.copHeatPump, 2)}</td>
                      </tr>
                    </>
                  ) : null}
                  <tr>
                    <th scope="row">{t('thermo.cycle.workNet')}</th>
                    <td data-testid="thermo-cycle-work">{`${fmt(cycle.workByNetJ, 1)} J`}</td>
                  </tr>
                  <tr>
                    <th scope="row">{t('thermo.cycle.heatHot')}</th>
                    <td data-testid="thermo-cycle-qin">{`${fmt(cycle.heatInJ, 1)} J`}</td>
                  </tr>
                  <tr>
                    <th scope="row">{t('thermo.cycle.heatCold')}</th>
                    <td data-testid="thermo-cycle-qout">{`${fmt(cycle.heatOutJ, 1)} J`}</td>
                  </tr>
                  <tr>
                    <th scope="row">{t('thermo.cycle.dUGas')}</th>
                    <td>{`${cycle.dUGasJ.toExponential(2)} J`}</td>
                  </tr>
                  <tr>
                    <th scope="row">{t('thermo.cycle.dSGas')}</th>
                    <td>{`${cycle.dSGasJ.toExponential(2)} J/K`}</td>
                  </tr>
                  <tr>
                    <th scope="row">{t('thermo.cycle.dSUniverse')}</th>
                    <td data-testid="thermo-cycle-dsuniverse">{`${fmt(cycle.dSUniverseJ, 3)} J/K`}</td>
                  </tr>
                  <tr>
                    <th scope="row">{t('thermo.cycle.pvAreaError')}</th>
                    <td data-testid="thermo-cycle-pv-error">{pct(cycle.pvAreaError, 3)}</td>
                  </tr>
                  <tr>
                    <th scope="row">{t('thermo.cycle.audit')}</th>
                    <td data-testid="thermo-cycle-audit">
                      {cycle.secondLawOk && cycle.carnotBoundOk && cycle.numericOk
                        ? t('thermo.cycle.auditOk')
                        : t('thermo.cycle.auditFail')}
                    </td>
                  </tr>
                </tbody>
              </table>
              <table className="fluid-table num" data-testid="thermo-cycle-legs">
                <thead>
                  <tr>
                    <th scope="col">{t('thermo.cycle.leg')}</th>
                    <th scope="col">W</th>
                    <th scope="col">Q</th>
                    <th scope="col">ΔU</th>
                    <th scope="col">ΔS</th>
                  </tr>
                </thead>
                <tbody>
                  {cycle.legs.map((leg, i) => (
                    <tr key={leg.id} data-testid={`thermo-leg-${i}`}>
                      <th scope="row">
                        {t(`thermo.cycle.legName.${leg.label}` as TranslationKey)}
                      </th>
                      <td>{fmt(leg.wByJ, 0)}</td>
                      <td>{fmt(leg.qJ, 0)}</td>
                      <td>{fmt(leg.dUJ, 0)}</td>
                      <td>{fmt(leg.dSJ, 2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="field-description">{t('thermo.cycle.playNote')}</p>
            </section>
          ) : null}

          {mode === 'conduction' && rod ? (
            <section className="grav-card fluid-card" data-testid="thermo-conduction-readouts">
              <header className="grav-card__head">
                <h3 className="grav-card__subtitle">{t('thermo.conduction.readouts')}</h3>
              </header>
              <table className="fluid-table num" data-testid="thermo-conduction-table">
                <tbody>
                  <tr>
                    <th scope="row">{t('thermo.conduction.material')}</th>
                    <td data-testid="thermo-conduction-material">{rod.material}</td>
                  </tr>
                  <tr>
                    <th scope="row">k</th>
                    <td>{`${fmt(rod.conductivity, 3)} W/(m·K)`}</td>
                  </tr>
                  <tr>
                    <th scope="row">α = k/(ρc)</th>
                    <td data-testid="thermo-conduction-alpha">{`${rod.diffusivity.toExponential(3)} m²/s`}</td>
                  </tr>
                  <tr>
                    <th scope="row">{t('thermo.conduction.rate')}</th>
                    <td data-testid="thermo-conduction-rate">{`${fmt(rod.heatRateW, 4)} W`}</td>
                  </tr>
                  <tr>
                    <th scope="row">{t('thermo.conduction.linearError')}</th>
                    <td data-testid="thermo-conduction-linear">{`${fmt(rod.steadyLinearErrorK, 3)} K`}</td>
                  </tr>
                  <tr>
                    <th scope="row">{t('thermo.conduction.substeps')}</th>
                    <td data-testid="thermo-conduction-substeps">{number(rod.substepsLast)}</td>
                  </tr>
                  <tr>
                    <th scope="row">{t('thermo.conduction.energyIn')}</th>
                    <td>{`${fmt(rod.energyInJ / 1000, 3)} kJ`}</td>
                  </tr>
                  <tr>
                    <th scope="row">{t('thermo.conduction.energyOut')}</th>
                    <td>{`${fmt(rod.energyOutJ / 1000, 3)} kJ`}</td>
                  </tr>
                  <tr>
                    <th scope="row">{t('thermo.conduction.residual')}</th>
                    <td data-testid="thermo-conduction-residual">{`${fmt(rod.energyResidualJ, 4)} J`}</td>
                  </tr>
                  <tr>
                    <th scope="row">{t('thermo.conduction.centerT')}</th>
                    <td data-testid="thermo-conduction-center">{`${fmt((rod.profile[Math.floor(rod.nodes / 2)] ?? 0) - 273.15, 2)} °C`}</td>
                  </tr>
                </tbody>
              </table>
            </section>
          ) : null}

          {mode === 'radiation' && rad ? (
            <section className="grav-card fluid-card" data-testid="thermo-radiation-readouts">
              <header className="grav-card__head">
                <h3 className="grav-card__subtitle">{t('thermo.radiation.readouts')}</h3>
              </header>
              <table className="fluid-table num" data-testid="thermo-radiation-table">
                <tbody>
                  <tr>
                    <th scope="row">{t('thermo.radiation.temp')}</th>
                    <td data-testid="thermo-rad-temp-readout">{`${fmt(rad.tempK, 1)} K`}</td>
                  </tr>
                  <tr>
                    <th scope="row">{t('thermo.radiation.env')}</th>
                    <td>{`${fmt(rad.envK, 1)} K`}</td>
                  </tr>
                  <tr>
                    <th scope="row">{t('thermo.radiation.power')}</th>
                    <td data-testid="thermo-rad-power">{`${fmt(rad.powerW, 3)} W`}</td>
                  </tr>
                  <tr>
                    <th scope="row">{t('thermo.radiation.wien')}</th>
                    <td data-testid="thermo-rad-wien">{`${fmt(rad.wienPeakNm, 0)} nm`}</td>
                  </tr>
                  <tr>
                    <th scope="row">{t('thermo.radiation.modeLabel')}</th>
                    <td>{t(`thermo.radiation.mode.${rad.mode}` as TranslationKey)}</td>
                  </tr>
                </tbody>
              </table>
            </section>
          ) : null}

          {mode === 'phase' && phase ? (
            <section className="grav-card fluid-card" data-testid="thermo-phase-readouts">
              <header className="grav-card__head">
                <h3 className="grav-card__subtitle">{t('thermo.phase.readouts')}</h3>
              </header>
              <table className="fluid-table num" data-testid="thermo-phase-table">
                <tbody>
                  <tr>
                    <th scope="row">{t('thermo.phase.temp')}</th>
                    <td data-testid="thermo-phase-temp">{`${fmt(phase.tempC, 2)} °C`}</td>
                  </tr>
                  <tr>
                    <th scope="row">{t('thermo.phase.energyReadout')}</th>
                    <td data-testid="thermo-phase-energy-readout">{`${fmt(phase.energyJ / 1000, 1)} kJ`}</td>
                  </tr>
                  <tr>
                    <th scope="row">{t('thermo.phase.total')}</th>
                    <td>{`${fmt(phase.totalEnergyJ / 1000, 1)} kJ`}</td>
                  </tr>
                  <tr>
                    <th scope="row">{t('thermo.phase.segment')}</th>
                    <td data-testid="thermo-phase-segment">
                      {phase.plateau
                        ? t('thermo.phase.plateau')
                        : t(`thermo.phase.seg.${phase.segmentId}` as TranslationKey)}
                    </td>
                  </tr>
                  <tr>
                    <th scope="row">{t('thermo.phase.fraction')}</th>
                    <td>{`${pct(phase.fraction, 1)}`}</td>
                  </tr>
                </tbody>
              </table>
              <table className="fluid-table num">
                <tbody>
                  {phase.segments.map((seg) => (
                    <tr key={seg.id}>
                      <th scope="row">{t(`thermo.phase.seg.${seg.id}` as TranslationKey)}</th>
                      <td>{`${fmt(seg.energyJ / 1000, 1)} kJ`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          ) : null}

          <section className="grav-card fluid-card" data-testid="thermo-inspector-card">
            <header className="grav-card__head">
              <h3 className="grav-card__subtitle">{t('thermo.inspector.modelVsReal')}</h3>
            </header>
            <p className="field-description" data-testid="thermo-model-note">
              {t(`thermo.inspector.${mode}Note` as TranslationKey)}
            </p>
            <details className="grav-details" open={advanced}>
              <summary>{t('thermo.glossary.title')}</summary>
              <dl className="field-description">
                <dt>{t('thermo.glossary.pressure')}</dt>
                <dd>{t('thermo.glossary.pressureDef')}</dd>
                <dt>{t('thermo.glossary.temperature')}</dt>
                <dd>{t('thermo.glossary.temperatureDef')}</dd>
                <dt>{t('thermo.glossary.adiabatic')}</dt>
                <dd>{t('thermo.glossary.adiabaticDef')}</dd>
                <dt>{t('thermo.glossary.entropy')}</dt>
                <dd>{t('thermo.glossary.entropyDef')}</dd>
                <dt>{t('thermo.glossary.efficiency')}</dt>
                <dd>{t('thermo.glossary.efficiencyDef')}</dd>
              </dl>
            </details>
            <details className="grav-details">
              <summary>{t('thermo.inspector.limitsTitle')}</summary>
              <p className="field-description">{t('thermo.inspector.limitsNote')}</p>
              <p className="field-description">{t('thermo.inspector.scalingNote')}</p>
            </details>
          </section>
        </aside>
      ) : (
        <LabPanelTab
          label={t('thermo.inspector.title')}
          side="end"
          testId="lab-tab-thermo-inspector"
          onOpen={() => setInspectorOpen(true)}
        />
      )}

      <section
        className={`time-cluster grav-time-cluster fluid-time-cluster glass${paused ? ' time-cluster--paused' : ''}`}
        aria-label={t('thermo.time.play')}
        data-testid="thermo-time-cluster"
      >
        <div className="time-cluster__row">
          <button
            type="button"
            className="icon-btn icon-btn--primary"
            aria-label={paused ? t('thermo.time.play') : t('thermo.time.pause')}
            data-testid="thermo-play-pause"
            onClick={togglePlay}
          >
            {paused ? '▶' : '❚❚'}
          </button>
          <label className="grav-speed-select">
            <span className="field-label">{t('thermo.time.speed')}</span>
            <select
              className="select"
              value={speed}
              data-testid="thermo-speed"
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
            aria-label={t('thermo.tool.reset')}
            data-testid="thermo-reset"
            onClick={resetScene}
          >
            ⟲
          </button>
          <output className="time-cluster__clock num" data-testid="thermo-clock">
            {t('thermo.time.clock', { time: `${fmt(diag?.timeSec ?? 0, 2)} s` })}
          </output>
        </div>
      </section>

      {toolsOpen ? (
        <div
          className="grav-dock wave-dock glass thermo-dock lab-panel-open"
          data-testid="thermo-dock"
          role="toolbar"
          aria-label={t('thermo.lab')}
        >
          <LabPanelCollapse
            label={t('common.close')}
            testId="lab-collapse-thermo-tools"
            onClose={() => setToolsOpen(false)}
          />
          <div className="mech-dock__row">
            <button
              type="button"
              className="icon-btn"
              aria-label={t('thermo.time.rewind')}
              data-testid="thermo-rewind"
              onClick={rewind}
            >
              ⟲
            </button>
            <button
              type="button"
              className="icon-btn"
              aria-label={t('thermo.time.step')}
              data-testid="thermo-step"
              onClick={stepOnce}
            >
              ▸
            </button>
            <button
              type="button"
              className="mech-tool-btn"
              data-testid="thermo-presets-dock"
              onClick={() => {
                setFailedFile(null);
                setPresetsOpen(true);
              }}
            >
              {t('thermo.tool.presets')}
            </button>
            <button
              type="button"
              className="mech-tool-btn"
              data-testid="thermo-guided-dock"
              onClick={startGuided}
            >
              {t('thermo.tool.guided')}
            </button>
            <button
              type="button"
              className={`mech-tool-btn${advanced ? ' mech-tool-btn--active' : ''}`}
              aria-pressed={advanced}
              data-testid="thermo-advanced-toggle"
              onClick={() => setAdvanced((v) => !v)}
            >
              {t('thermo.parts.advanced')}
            </button>
            <button
              type="button"
              className="mech-tool-btn"
              data-testid="thermo-csv"
              onClick={exportCsv}
            >
              {t('thermo.tool.csv')}
            </button>
          </div>
          <p className="field-description wave-dock__hint" data-testid="thermo-dock-hint">
            {t(`thermo.caption.${mode}` as TranslationKey)}
          </p>
        </div>
      ) : (
        <LabPanelTab
          label={t('lab.tools')}
          side="startBottom"
          testId="lab-tab-thermo-tools"
          onOpen={() => setToolsOpen(true)}
        />
      )}

      <Dialog
        open={presetsOpen}
        title={t('thermo.presets.title')}
        onClose={() => setPresetsOpen(false)}
        size="lg"
        closeLabel={labels.closeLabel}
        closeTooltip={labels.closeTooltip}
      >
        <p className="field-description num">
          {t('thermo.presets.count', { count: number(THERMO_EXPERIMENTS.length) })}
        </p>
        <div className="grav-preset-grid" data-testid="thermo-preset-dialog">
          {THERMO_EXPERIMENTS.map((entry) => (
            <button
              key={entry.file}
              type="button"
              className="grav-preset-card glass"
              data-preset-id={entry.id}
              data-testid={`thermo-preset-${entry.id}`}
              onClick={() => {
                setFailedFile(entry.file);
                void loadPresetFile(entry.file);
              }}
            >
              <strong>{experimentLabel(entry.id)}</strong>
              <span>{experimentDesc(entry.id)}</span>
              <small className="num">{entry.file}</small>
            </button>
          ))}
          <button
            type="button"
            className="grav-preset-card glass"
            data-preset-id="guided"
            data-testid="thermo-preset-guided"
            onClick={() => {
              setPresetsOpen(false);
              startGuided();
            }}
          >
            <strong>{experimentLabel('guided')}</strong>
            <span>{experimentDesc('guided')}</span>
            <small className="num">guided</small>
          </button>
        </div>
      </Dialog>

      <MissionOverlay lab="thermo" />

      <span className="sr-only" data-testid="thermo-ready">
        {ready ? 'true' : 'false'}
      </span>
      <span className="sr-only" data-testid="thermo-mode">
        {mode}
      </span>
      <span className="sr-only" data-testid="thermo-step-index">
        {number(diag?.stepIndex ?? 0)}
      </span>
      <span className="sr-only" data-testid="thermo-time">
        {(diag?.timeSec ?? 0).toFixed(6)}
      </span>
      <span className="sr-only" data-testid="thermo-preset">
        {experimentId}
      </span>
      <span className="sr-only" data-testid="thermo-guided-step-value">
        {number(guidedStep)}
      </span>
    </div>
  );
}

function ParamSlider(props: {
  readonly id: string;
  readonly testId?: string;
  readonly label: string;
  readonly value: number;
  readonly min: number;
  readonly max: number;
  readonly step: number;
  readonly digits?: number;
  readonly suffix?: string;
  readonly onChange: (value: number) => void;
}) {
  const digits = props.digits ?? 2;
  const rounded = Number(props.value.toFixed(digits));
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
      </div>
    </div>
  );
}

function MiniSparkline(props: {
  readonly testId: string;
  readonly title: string;
  readonly points: readonly (readonly [number, number])[];
  readonly color: string;
}) {
  const pts = props.points;
  if (pts.length < 2) return null;
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const xMin = Math.min(...xs);
  const xMax = Math.max(...xs);
  const yMin = Math.min(...ys);
  const yMax = Math.max(...ys);
  const spanX = Math.max(1e-12, xMax - xMin);
  const spanY = Math.max(1e-12, yMax - yMin);
  const poly = pts
    .map((p, i) => {
      const x = 6 + ((p[0] - xMin) / spanX) * 228;
      const y = 70 - ((p[1] - yMin) / spanY) * 58;
      return `${x.toFixed(1)},${y.toFixed(1)}${i < 0 ? '' : ''}`;
    })
    .join(' ');
  return (
    <svg
      className="fluid-graph"
      viewBox="0 0 240 84"
      role="img"
      aria-label={props.title}
      data-testid={props.testId}
    >
      <line x1="6" y1="70" x2="234" y2="70" className="fluid-axis" />
      <line x1="6" y1="8" x2="6" y2="70" className="fluid-axis" />
      <polyline points={poly} fill="none" stroke={props.color} strokeWidth="2.2" />
      <text x="8" y="82" className="fluid-graph-label" style={{ direction: 'ltr' }}>
        {props.title}
      </text>
    </svg>
  );
}
