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
  CORE_COMPONENT_KINDS,
  ELECTRICITY_CONFIG,
  type CircuitComponentKind,
} from '../config/electricity';
import { guessInitialTier, type QualityTier } from '../config/quality';
import { SIM_CONFIG } from '../config/sim';
import { Button, Dialog, useDialogLabels } from '../design/components';
import { isDarkSystemPreference, resolveTheme } from '../design/themes';
import { useI18n, type TranslationKey } from '../i18n';
import { mapElectricity } from '../missions/lab-mappers';
import { startMissionForLab } from '../missions/loader';
import { toTierProbe, type Capabilities } from '../platform/capabilities';
import { SimulationClient } from '../sim/client';
import { applyCommand, type SimCommand } from '../sim/commands';
import { defaultComponentParams } from '../sim/electricity/components';
import { SimulationEngine } from '../sim/engine';
import { useLabPanelState } from '../state/lab-panels';
import {
  missionSessionActiveFor,
  publishMissionSnapshot,
  registerMissionAdapter,
  missionInputLocked,
} from '../state/mission-live';
import { useSettingsStore } from '../state/settings';
import { useToastStore } from '../state/toasts';
import {
  allTerminalWorldPositions,
  buildCircuitCsv,
  buildGuidedScene,
  CIRCUIT_WORLD,
  circuitTransform,
  cloneDoc,
  computeFieldScene,
  ELECTRICITY_EXPERIMENTS,
  experimentIdOf,
  fieldExtent,
  modeOfDoc,
  type CircuitCsvRow,
} from './electricity/helpers';
import { GlossaryCard, ModePanel, type HistorySample } from './electricity/panels';
import { drawElectricityScene, fieldScreenProjection } from './electricity/render';
import { LabPanelCollapse, LabPanelTab } from './LabPanelTab';
import { MissionOverlay } from './MissionOverlay';
import { readScreenshotParams } from './screenshot-mode';
import type { ElectricityDiagnostics } from '../sim/electricity/solver';
import type { SceneDocument } from '../sim/ir';

const PRESET_URLS = import.meta.glob('../content/electricity/*.physia.json', {
  query: '?url',
  import: 'default',
  eager: true,
}) as Record<string, string>;

const SCREENSHOT_FILES: Readonly<Record<string, string>> = {
  'elec-circuit': '01-first-light.physia.json',
  'elec-fields': '10-dipole-lines.physia.json',
  'elec-motor': '18-motor-spinup.physia.json',
};
const SCREENSHOT_STEPS: Readonly<Record<string, number>> = {
  'elec-circuit': 4,
  'elec-fields': 2,
  'elec-motor': 240,
};
const SPEED_OPTIONS = [0.1, 0.25, 0.5, 1, 2] as const;

function presetUrl(file: string): string | null {
  const entry = Object.entries(PRESET_URLS).find(([path]) => path.endsWith(file));
  return entry ? entry[1] : null;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function downloadText(name: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

const GUIDED_KEYS = [
  {
    title: 'electricity.guided.step1.title',
    body: 'electricity.guided.step1.body',
    action: 'electricity.guided.step1.action',
  },
  {
    title: 'electricity.guided.step2.title',
    body: 'electricity.guided.step2.body',
    action: 'electricity.guided.step2.action',
  },
  {
    title: 'electricity.guided.step3.title',
    body: 'electricity.guided.step3.body',
    action: 'electricity.guided.step3.action',
  },
  {
    title: 'electricity.guided.step4.title',
    body: 'electricity.guided.step4.body',
    action: 'electricity.guided.step4.action',
  },
] as const;

export function ElectricityLab({ capabilities }: { readonly capabilities: Capabilities }) {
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
  const tier: QualityTier =
    settings.quality === 'auto'
      ? (guessInitialTier(toTierProbe(capabilities)) ?? 'low')
      : settings.quality;

  const [docState, setDocState] = useState<SceneDocument>(() => buildGuidedScene());
  const docRef = useRef(docState);
  docRef.current = docState;
  const baseDocRef = useRef<SceneDocument>(docState);
  const [diag, setDiag] = useState<ElectricityDiagnostics | null>(null);
  const displayDiag = useMemo(() => {
    if (!screenshot.active || !diag?.circuit) return diag;
    return {
      ...diag,
      circuit: { ...diag.circuit, solveMs: ELECTRICITY_CONFIG.render.screenshotSolveMs },
    };
  }, [diag, screenshot.active]);
  const diagRef = useRef<ElectricityDiagnostics | null>(null);
  const [ready, setReady] = useState(false);
  const [leftOpen, setLeftOpen] = useLabPanelState('electricity', 'left');
  const [inspectorOpen, setInspectorOpen] = useLabPanelState('electricity', 'inspector');
  const [toolsOpen, setToolsOpen] = useLabPanelState('electricity', 'tools');
  const [paused, setPaused] = useState(true);
  const pausedRef = useRef(true);
  const [speed, setSpeed] = useState(1);
  const speedRef = useRef(1);
  const [tick, setTick] = useState(0);
  const tickRef = useRef(0);
  const [selectedId, setSelectedIdState] = useState<string | null>(null);
  const selectedRef = useRef<string | null>(null);
  const [advanced, setAdvanced] = useState(false);
  useEffect(() => {
    if (settings.mode === 'advanced') setAdvanced(true);
  }, [settings.mode]);
  const [placeKind, setPlaceKind] = useState<CircuitComponentKind | null>(null);
  const placeKindRef = useRef<CircuitComponentKind | null>(null);
  const [wireFrom, setWireFrom] = useState<string | null>(null);
  const wireFromRef = useRef<string | null>(null);
  wireFromRef.current = wireFrom;
  const [pointerWorld, setPointerWorld] = useState<[number, number] | null>(null);
  const pointerWorldRef = useRef<[number, number] | null>(null);
  pointerWorldRef.current = pointerWorld;
  const [history, setHistory] = useState<HistorySample[]>([]);
  const historyRef = useRef<HistorySample[]>([]);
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
  const clientRef = useRef<SimulationClient | null>(null);
  const engineRef = useRef<SimulationEngine | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const lastUiRef = useRef(0);
  const ingestRef = useRef<(d: ElectricityDiagnostics, force: boolean) => void>(() => undefined);
  const drawRef = useRef<() => void>(() => undefined);
  const sessionRef = useRef(0);
  const dragRef = useRef<{
    id: string;
    moved: boolean;
    startSx: number;
    startSy: number;
    lastApplied: number;
    origZ: number;
    rotationY: number;
  } | null>(null);
  const probeDragRef = useRef(false);
  const lastProbeRef = useRef(0);

  const mode = diag?.mode ?? modeOfDoc(docState);
  const experimentId = experimentIdOf(docState);
  const experimentIdRef = useRef(experimentId);
  experimentIdRef.current = experimentId;
  const selectedIdRef = useRef(selectedId);
  selectedIdRef.current = selectedId;
  const placeKindNow = placeKind;
  placeKindRef.current = placeKindNow;

  const setSelectedId = useCallback((id: string | null) => {
    selectedRef.current = id;
    selectedIdRef.current = id;
    setSelectedIdState(id);
    historyRef.current = [];
    setHistory([]);
  }, []);

  const fieldScene = useMemo(() => {
    if (mode !== 'fields') return null;
    return computeFieldScene(docState, tier);
  }, [docState, mode, tier]);

  const setPausedState = useCallback((next: boolean) => {
    pausedRef.current = next;
    setPaused(next);
    clientRef.current?.setPaused(next);
    engineRef.current?.setPaused(next);
  }, []);

  const applyCmd = useCallback((command: SimCommand) => {
    const outcome = applyCommand(docRef.current, command);
    if (!outcome.ok || !outcome.doc) return;
    if (outcome.doc !== docRef.current) {
      docRef.current = outcome.doc;
      setDocState(outcome.doc);
    }
    if (clientRef.current) clientRef.current.command(command);
    else if (engineRef.current) {
      engineRef.current.applyCommand(command);
      const d = engineRef.current.electricityDiagnostics();
      if (d) ingestRef.current(d, true);
    }
  }, []);

  const drawNow = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const w = Math.max(1, canvas.clientWidth);
    const h = Math.max(1, canvas.clientHeight);
    const dpr = screenshot.active
      ? 1
      : Math.min(2, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);
    const fields = docRef.current.electricity?.fields;
    drawElectricityScene(
      canvas,
      {
        doc: docRef.current,
        diag: diagRef.current,
        theme: themeRef.current,
        selectedId: selectedRef.current,
        wireFrom: wireFromRef.current,
        pointerWorld: pointerWorldRef.current,
        fieldScene,
        probe: {
          xM: fields?.probe?.xM ?? ELECTRICITY_CONFIG.fields.probeDefault.xM,
          yM: fields?.probe?.yM ?? ELECTRICITY_CONFIG.fields.probeDefault.yM,
        },
        showVectors: fields?.showVectors !== false,
        colorBlindSafe: settings.colorBlindPalette,
        reducedMotion: reducedMotionRef.current,
        screenshot: screenshot.active,
        timeSec: diagRef.current?.timeSec ?? 0,
      },
      w,
      h,
      dpr,
    );
  }, [fieldScene, screenshot.active, settings.colorBlindPalette]);
  drawRef.current = drawNow;

  const ingest = useCallback((d: ElectricityDiagnostics, force: boolean) => {
    diagRef.current = d;
    if (missionSessionActiveFor('electricity')) {
      const cur = docRef.current;
      publishMissionSnapshot('electricity', mapElectricity(cur, d, { simTime: d.timeSec }), cur);
    }
    if (guidedOnRef.current && guidedStepRef.current === 2 && d.circuit) {
      const led = d.circuit.readings.led;
      if (led && Math.abs(led.currentA) > 0.02 && d.timeSec >= 0.5) {
        guidedStepRef.current = 3;
        setGuidedStep(3);
        setGuidedMessage(null);
      }
    }
    const sel = selectedIdRef.current;
    let sample: HistorySample | null = null;
    if (d.mode === 'circuit' && d.circuit && sel) {
      const r = d.circuit.readings[sel];
      if (r) sample = { t: d.timeSec, v: r.voltageV, i: r.currentA };
    } else if (d.mode === 'machine' && d.machine) {
      sample = { t: d.timeSec, v: d.machine.state.omega, i: d.machine.state.currentA };
    }
    if (sample) {
      const ring = historyRef.current;
      // avoid duplicate t while paused/forced
      if (ring.length === 0 || Math.abs(ring[ring.length - 1]!.t - sample.t) > 1e-9) {
        ring.push(sample);
        if (ring.length > ELECTRICITY_CONFIG.probes.csvHistory) ring.shift();
      }
    }
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (force || pausedRef.current || now - lastUiRef.current >= 40) {
      lastUiRef.current = now;
      setDiag(d);
      if (historyRef.current.length > 0) setHistory([...historyRef.current]);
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
      setGuidedMessage(null);
      setGuidedVerified(false);
      setGuidedDone(false);
      setWireFrom(null);
      setPlaceKind(null);
      historyRef.current = [];
      setHistory([]);
      lastUiRef.current = 0;
      const id = experimentIdOf(clean);
      experimentIdRef.current = id;
      const isGuided = id === 'guided';
      setGuidedOn(isGuided);
      guidedOnRef.current = isGuided;
      guidedStepRef.current = 0;
      setGuidedStep(0);
      const comps = clean.electricity?.circuit?.components ?? [];
      const preferred =
        comps.find((c) => c.kind === 'capacitor') ??
        comps.find((c) => c.kind === 'led') ??
        comps.find((c) => c.kind !== 'ground') ??
        comps[0];
      const initialSelected = preferred?.id ?? null;
      selectedRef.current = initialSelected;
      selectedIdRef.current = initialSelected;
      setSelectedIdState(initialSelected);
      if (screenshot.active) {
        const engine = new SimulationEngine(clean);
        engineRef.current = engine;
        const scene = options?.scene ?? screenshot.scene ?? '';
        const steps = SCREENSHOT_STEPS[scene] ?? 4;
        engine.setPaused(true);
        const shotMode = engine.electricityDiagnostics()?.mode;
        const shotHistory: HistorySample[] = [];
        for (let i = 0; i < steps; i += 1) {
          engine.stepOnce();
          if (shotMode === 'machine' && i % 20 === 0) {
            const m = engine.electricityDiagnostics()?.machine;
            if (m) {
              shotHistory.push({
                t: engine.electricityDiagnostics()?.timeSec ?? 0,
                v: m.state.omega,
                i: m.state.currentA,
              });
            }
          }
        }
        const dg = engine.electricityDiagnostics();
        if (dg) {
          diagRef.current = dg;
          setDiag(dg);
        }
        if (shotMode === 'machine' && shotHistory.length > 1) {
          historyRef.current = shotHistory;
          setHistory([...shotHistory]);
        } else if (shotMode === 'circuit' && initialSelected) {
          const r = engine.electricityDiagnostics()?.circuit?.readings[initialSelected];
          if (r) {
            historyRef.current = [
              { t: 0, v: r.voltageV, i: r.currentA },
              { t: dg?.timeSec ?? 0, v: r.voltageV, i: r.currentA },
            ];
            setHistory([...historyRef.current]);
          }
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
          if (reply.electricity) ingestRef.current(reply.electricity, reply.stepIndex === 0);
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
    return registerMissionAdapter('electricity', {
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
        setPresetError('electricity.presets.loadFailed');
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
        setPresetError('electricity.presets.loadFailed');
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
    const missionStart = !screenshot.active ? startMissionForLab('electricity') : null;
    if (missionStart) {
      loadDocument(missionStart.doc, {});
    } else if (screenshot.active) {
      const scene = screenshot.scene ?? 'elec-circuit';
      const file = SCREENSHOT_FILES[scene] ?? SCREENSHOT_FILES['elec-circuit']!;
      void loadPresetRef.current(file, { scene });
    } else if (presetQuery && presetQuery !== 'guided') {
      const match = ELECTRICITY_CONFIG.experiments.files.find(
        (f) =>
          f.replace(/^\d+-/, '').replace(/\.physia\.json$/, '') === presetQuery ||
          f.includes(presetQuery),
      );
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
  }, [drawNow, tick, diag, docState, selectedId, wireFrom, pointerWorld, fieldScene]);

  useEffect(() => {
    if (ready) stageRef.current?.setAttribute('data-render-ready', 'true');
  }, [ready]);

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
      const d = engineRef.current.electricityDiagnostics();
      if (d) ingestRef.current(d, true);
    }
  }, [setPausedState]);
  const rewind = useCallback(() => {
    const target = Math.max(0, (diagRef.current?.stepIndex ?? 0) - 10);
    if (clientRef.current) clientRef.current.restore(target);
    else if (engineRef.current) {
      engineRef.current.scrubToStep(target);
      const d = engineRef.current.electricityDiagnostics();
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
    pushToast('electricity.tool.reset');
  }, [loadDocument, pushToast]);
  const startGuided = useCallback(() => {
    loadDocument(buildGuidedScene(), {});
    setPresetsOpen(false);
    pushToast('electricity.guided.title');
  }, [loadDocument, pushToast]);

  const toggleSwitchById = useCallback(
    (id: string) => {
      const comp = docRef.current.electricity?.circuit?.components.find((c) => c.id === id);
      if (!comp || comp.kind !== 'switch') return;
      applyCmd({
        type: 'circuitSwitch',
        componentId: id,
        closed: (comp.params.closed ?? 0) < 0.5,
      });
    },
    [applyCmd],
  );

  const handleTerminal = useCallback(
    (terminalId: string) => {
      const current = wireFromRef.current;
      if (!current) {
        setWireFrom(terminalId);
        wireFromRef.current = terminalId;
        return;
      }
      if (current === terminalId) {
        setWireFrom(null);
        wireFromRef.current = null;
        return;
      }
      const wires = docRef.current.electricity?.circuit?.wires ?? [];
      let n = 1;
      while (wires.some((w) => w.id === `w${n}`)) n += 1;
      applyCmd({
        type: 'circuitAddWire',
        wire: { id: `w${n}`, from: current, to: terminalId, waypoints: [] },
      });
      setWireFrom(null);
      wireFromRef.current = null;
    },
    [applyCmd],
  );

  const deleteSelected = useCallback(() => {
    const sel = selectedRef.current;
    if (!sel) return;
    applyCmd({ type: 'circuitRemoveComponent', componentId: sel });
    setSelectedId(null);
  }, [applyCmd, setSelectedId]);

  const guidedAction = useCallback(() => {
    const step = guidedStepRef.current;
    const d = diagRef.current;
    if (step === 0) {
      applyCmd({ type: 'circuitSwitch', componentId: 'sw', closed: true });
      guidedStepRef.current = 1;
      setGuidedStep(1);
      setGuidedMessage(null);
    } else if (step === 1) {
      setPausedState(false);
      guidedStepRef.current = 2;
      setGuidedStep(2);
      setGuidedMessage(tRef.current('electricity.guided.waiting'));
    } else if (step === 2) {
      const led = d?.circuit?.readings.led;
      if (led && Math.abs(led.currentA) > 0.02 && (d?.timeSec ?? 0) >= 0.3) {
        guidedStepRef.current = 3;
        setGuidedStep(3);
        setGuidedMessage(null);
      } else {
        setGuidedMessage(tRef.current('electricity.guided.waiting'));
      }
    } else if (step === 3) {
      const snap = d?.circuit;
      const led = snap?.readings.led;
      const expected = (9 - 2) / (0.5 + 220 + 5);
      const measured = Math.abs(led?.currentA ?? 0);
      if (
        led?.lit &&
        Math.abs(measured - expected) / expected < 0.08 &&
        snap &&
        snap.kvlResidualV < 1e-6 &&
        snap.kclResidualA < 1e-6
      ) {
        guidedStepRef.current = 4;
        setGuidedStep(4);
        setGuidedVerified(true);
        setGuidedDone(true);
        setGuidedMessage(
          tRef.current('electricity.guided.verifyText', {
            measured: `${(measured * 1e3).toFixed(2)} mA`,
            formula: `${(expected * 1e3).toFixed(1)} mA`,
            error: `${((Math.abs(measured - expected) / expected) * 100).toFixed(2)}%`,
            kvl: `${snap.kvlResidualV.toExponential(1)} V`,
          }),
        );
      } else {
        setGuidedMessage(tRef.current('electricity.guided.waiting'));
      }
    }
  }, [applyCmd, setPausedState]);

  const canvasPoint = useCallback((event: ReactPointerEvent<HTMLDivElement>): [number, number] => {
    const canvas = canvasRef.current;
    if (!canvas) return [0, 0];
    const rect = canvas.getBoundingClientRect();
    return [event.clientX - rect.left, event.clientY - rect.top];
  }, []);

  const updateProbeFromScreen = useCallback(
    (sx: number, sy: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      const sources = docRef.current.electricity?.fields?.sources ?? [];
      const extent = fieldExtent(sources);
      const proj = fieldScreenProjection(w, h, extent);
      const [wx, wy] = proj.toWorld(sx, sy);
      const now = performance.now();
      if (now - lastProbeRef.current < 40) return;
      lastProbeRef.current = now;
      const x = clamp(wx, -extent, extent);
      const y = clamp(wy, -extent, extent);
      applyCmd({ type: 'electricSetting', key: 'fieldProbeX', value: x });
      applyCmd({ type: 'electricSetting', key: 'fieldProbeY', value: y });
    },
    [applyCmd],
  );

  const onPointerDown = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      const canvas = canvasRef.current;
      if (!canvas || event.target !== canvas) return;
      const [sx, sy] = canvasPoint(event);
      const currentMode = docRef.current.electricity?.mode ?? 'circuit';
      if (currentMode === 'fields') {
        probeDragRef.current = true;
        updateProbeFromScreen(sx, sy);
        return;
      }
      if (currentMode !== 'circuit') return;
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      const tr = circuitTransform(w, h);
      const [wx, wy] = tr.screenToWorld(sx, sy);
      const comps = docRef.current.electricity?.circuit?.components ?? [];
      const placing = placeKindRef.current;
      if (placing) {
        const idBase = placing === 'acSource' ? 'ac' : placing;
        let idx = 1;
        while (comps.some((c) => c.id === `${idBase}${idx}`)) idx += 1;
        applyCmd({
          type: 'circuitAddComponent',
          component: {
            id: `${idBase}${idx}`,
            kind: placing,
            params: defaultComponentParams(placing),
            position: [
              clamp(Math.round(wx * 20) / 20, CIRCUIT_WORLD.minX + 0.5, CIRCUIT_WORLD.maxX - 0.5),
              clamp(Math.round(wy * 20) / 20, CIRCUIT_WORLD.minY + 0.3, CIRCUIT_WORLD.maxY - 0.25),
              0,
            ],
            rotationY: 0,
          },
        });
        setPlaceKind(null);
        setSelectedId(`${idBase}${idx}`);
        return;
      }
      // terminal hit test
      const terminals = allTerminalWorldPositions(comps);
      for (const [tid, pos] of terminals) {
        const [tx, ty] = tr.worldToScreen(pos[0], pos[1]);
        if (Math.hypot(tx - sx, ty - sy) <= 18) {
          handleTerminal(tid);
          setPointerWorld([wx, wy]);
          return;
        }
      }
      // component hit test (topmost first)
      for (let i = comps.length - 1; i >= 0; i -= 1) {
        const comp = comps[i]!;
        const [cx, cy] = tr.worldToScreen(comp.position[0], comp.position[1]);
        const dx = sx - cx;
        const dy = sy - cy;
        const ang = -(comp.rotationY ?? 0);
        const lx = dx * Math.cos(ang) - dy * Math.sin(ang);
        const ly = dx * Math.sin(ang) + dy * Math.cos(ang);
        if (Math.abs(lx) <= 62 && Math.abs(ly) <= 40) {
          const wasSelected = selectedRef.current === comp.id;
          setSelectedId(comp.id);
          if (wasSelected && comp.kind === 'switch') {
            toggleSwitchById(comp.id);
            return;
          }
          dragRef.current = {
            id: comp.id,
            moved: false,
            startSx: sx,
            startSy: sy,
            lastApplied: 0,
            origZ: comp.position[2] ?? 0,
            rotationY: comp.rotationY ?? 0,
          };
          return;
        }
      }
      setSelectedId(null);
    },
    [applyCmd, canvasPoint, handleTerminal, setSelectedId, toggleSwitchById, updateProbeFromScreen],
  );

  const onPointerMove = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const [sx, sy] = canvasPoint(event);
      const currentMode = docRef.current.electricity?.mode ?? 'circuit';
      if (currentMode === 'fields') {
        if (probeDragRef.current) updateProbeFromScreen(sx, sy);
        return;
      }
      if (currentMode !== 'circuit') return;
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      const tr = circuitTransform(w, h);
      const [wx, wy] = tr.screenToWorld(sx, sy);
      if (wireFromRef.current) setPointerWorld([wx, wy]);
      const drag = dragRef.current;
      if (drag) {
        const dist = Math.hypot(sx - drag.startSx, sy - drag.startSy);
        if (dist > 5) drag.moved = true;
        if (drag.moved) {
          const now = performance.now();
          if (now - drag.lastApplied > 40) {
            drag.lastApplied = now;
            applyCmd({
              type: 'circuitMoveComponent',
              componentId: drag.id,
              position: [
                clamp(
                  Math.round(wx * 20) / 20,
                  CIRCUIT_WORLD.minX + 0.45,
                  CIRCUIT_WORLD.maxX - 0.45,
                ),
                clamp(
                  Math.round(wy * 20) / 20,
                  CIRCUIT_WORLD.minY + 0.28,
                  CIRCUIT_WORLD.maxY - 0.25,
                ),
                drag.origZ,
              ],
              rotationY: drag.rotationY,
            });
          }
        }
      }
    },
    [applyCmd, canvasPoint, updateProbeFromScreen],
  );

  const onPointerUp = useCallback(() => {
    dragRef.current = null;
    probeDragRef.current = false;
  }, []);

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
      } else if (event.key === 'Escape') {
        setWireFrom(null);
        wireFromRef.current = null;
        setPlaceKind(null);
        setPointerWorld(null);
      } else if (event.key === 'Delete' || event.key === 'Backspace') {
        if ((docRef.current.electricity?.mode ?? 'circuit') === 'circuit') {
          event.preventDefault();
          deleteSelected();
        }
      } else if (event.key === 'r' || event.key === 'R') {
        const sel = selectedRef.current;
        const comp = docRef.current.electricity?.circuit?.components.find((c) => c.id === sel);
        if (comp) {
          applyCmd({
            type: 'circuitMoveComponent',
            componentId: comp.id,
            position: comp.position,
            rotationY: (comp.rotationY ?? 0) + Math.PI / 2,
          });
        }
      }
    },
    [applyCmd, deleteSelected, stepOnce, togglePlay],
  );

  const exportCsv = useCallback(() => {
    const doc = docRef.current;
    const d = diagRef.current;
    const rows: CircuitCsvRow[] = [];
    const sel = selectedRef.current;
    if (d?.mode === 'circuit' && d.circuit && sel) {
      for (const h of historyRef.current) {
        rows.push({
          timeSec: h.t,
          metric: `${sel}_voltage_v`,
          measured: h.v,
          analytic: 0,
          unit: 'V',
        });
        rows.push({
          timeSec: h.t,
          metric: `${sel}_current_a`,
          measured: h.i,
          analytic: 0,
          unit: 'A',
        });
      }
      const r = d.circuit.readings[sel];
      if (r) {
        rows.push({
          timeSec: d.timeSec,
          metric: `${sel}_power_w`,
          measured: r.powerW,
          analytic: 0,
          unit: 'W',
        });
      }
    } else if (d?.mode === 'fields' && d.fields) {
      rows.push({
        timeSec: d.timeSec,
        metric: 'field_magnitude_v_per_m',
        measured: d.fields.probe.magnitudeE,
        analytic: 0,
        unit: 'V/m',
      });
      rows.push({
        timeSec: d.timeSec,
        metric: 'potential_v',
        measured: d.fields.probe.potentialV,
        analytic: 0,
        unit: 'V',
      });
    } else if (d?.mode === 'magnet' && d.magnet?.lorentz) {
      const l = d.magnet.lorentz;
      rows.push({
        timeSec: d.timeSec,
        metric: 'cyclotron_radius_m',
        measured: l.radiusMeasuredM,
        analytic: l.radiusAnalyticM,
        unit: 'm',
      });
      rows.push({
        timeSec: d.timeSec,
        metric: 'energy_drift_rel',
        measured: l.energyDriftRel,
        analytic: 0,
        unit: '1',
      });
    } else if (d?.mode === 'induction' && d.induction) {
      if (d.induction.kind === 'coil' && d.induction.coil) {
        for (const s of d.induction.samples) {
          rows.push({
            timeSec: s.t,
            metric: 'emf_v',
            measured: s.emfV,
            analytic: s.emfV,
            unit: 'V',
          });
          rows.push({
            timeSec: s.t,
            metric: 'flux_wb',
            measured: s.fluxWb,
            analytic: s.fluxWb,
            unit: 'Wb',
          });
        }
      } else if (d.induction.transformer) {
        const tr = d.induction.transformer;
        rows.push({
          timeSec: d.timeSec,
          metric: 'secondary_rms_v',
          measured: tr.secondaryRmsV,
          analytic: tr.primaryRmsV * tr.ratio,
          unit: 'V',
        });
      }
    } else if (d?.mode === 'machine' && d.machine) {
      rows.push({
        timeSec: d.timeSec,
        metric: 'omega_rad_per_s',
        measured: d.machine.state.omega,
        analytic: d.machine.kind === 'generator' ? d.machine.params.driveSpeed : 0,
        unit: 'rad/s',
      });
      rows.push({
        timeSec: d.timeSec,
        metric: 'current_a',
        measured: d.machine.state.currentA,
        analytic: 0,
        unit: 'A',
      });
    }
    const csv = buildCircuitCsv(rows, {
      sceneId: doc.id,
      sceneName: doc.name,
      mode: d?.mode ?? modeOfDoc(doc),
    });
    downloadText(`${doc.id}-measurements.csv`, csv, 'text/csv');
    pushToast('sim.actions.saved');
  }, [pushToast]);

  const publishBridge = useCallback(() => {
    if (!debugEnabled) return;
    const d = diagRef.current;
    (window as unknown as { __physiaElec?: Record<string, unknown> }).__physiaElec = {
      ready,
      preset: experimentIdRef.current,
      mode: d?.mode ?? modeOfDoc(docRef.current),
      stepIndex: d?.stepIndex ?? 0,
      time: d?.timeSec ?? 0,
      paused: pausedRef.current,
      guidedStep: guidedStepRef.current,
      guidedOn: guidedOnRef.current,
      selectedId: selectedRef.current,
      ledCurrent: d?.circuit?.readings.led?.currentA ?? null,
      fuseBlown: d?.circuit?.readings.fuse?.fuseBlown ?? false,
      kcl: d?.circuit?.kclResidualA ?? null,
      kvl: d?.circuit?.kvlResidualV ?? null,
      probeMagnitude: d?.fields?.probe.magnitudeE ?? null,
      radiusMeasured: d?.magnet?.lorentz?.radiusMeasuredM ?? null,
      radiusAnalytic: d?.magnet?.lorentz?.radiusAnalyticM ?? null,
      omega: d?.machine?.state.omega ?? null,
      machineCurrent: d?.machine?.state.currentA ?? null,
      stageBox: (() => {
        const c = canvasRef.current;
        if (!c) return null;
        const r = c.getBoundingClientRect();
        return { x: r.left, y: r.top, w: r.width, h: r.height };
      })(),
      debug: true,
    };
  }, [debugEnabled, ready]);

  useEffect(() => {
    publishBridge();
  }, [diag, ready, guidedStep, guidedOn, paused, selectedId, publishBridge]);

  const guidedDef = GUIDED_KEYS[Math.min(3, Math.max(0, guidedStep))] ?? GUIDED_KEYS[0];
  const presetMeta = docState.meta?.preset;
  const experimentLabel = (id: string): string => t(`electricity.preset.${id}` as TranslationKey);
  const experimentDesc = (id: string): string =>
    t(`electricity.presetDesc.${id}` as TranslationKey);
  const modeLabel = t(`electricity.mode.${mode}` as TranslationKey);
  const circuitComps = docState.electricity?.circuit?.components ?? [];
  const coreKinds: readonly CircuitComponentKind[] = advanced
    ? [...CORE_COMPONENT_KINDS, 'acSource', 'fuse', 'motor', 'generator', 'voltmeter', 'ammeter']
    : [...CORE_COMPONENT_KINDS];

  return (
    <div
      ref={stageRef}
      className="lab-stage grav-stage fluid-stage wave-stage elec-stage"
      data-testid="elec-stage"
      data-preset={experimentId}
      data-mode={mode}
      data-guided-step={guidedStep}
      tabIndex={0}
      role="application"
      aria-label={t('electricity.lab')}
      onKeyDown={stageKeyDown}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
    >
      <canvas
        ref={canvasRef}
        className="lab-canvas fluid-canvas wave-canvas elec-canvas"
        data-testid="elec-canvas"
        aria-hidden="true"
      />

      <div
        className="lab-badge glass sim-badge grav-badge wave-badge elec-badge"
        data-testid="elec-badge"
      >
        <span>{t('electricity.lab')}</span>
        <span className="sim-badge__sep" aria-hidden="true" />
        <span data-testid="elec-preset-name">{experimentLabel(experimentId)}</span>
        <span className="sim-badge__sep" aria-hidden="true" />
        <span className="sim-badge__honest">{t('electricity.badge.honest')}</span>
      </div>

      <div className="grav-chips wave-chips elec-chips" data-testid="elec-chips" aria-live="polite">
        <span className="grav-chip" data-testid="elec-mode-chip">
          {t('electricity.chip.mode', { mode: modeLabel })}
        </span>
        {diag?.mode === 'circuit' && diag.circuit ? (
          <>
            <span className="grav-chip" data-testid="elec-nodes-chip">
              {t('electricity.chip.nodes', { count: number(diag.circuit.unknownCount) })}
            </span>
            <span className="grav-chip" data-testid="elec-solve-chip">
              {t('electricity.chip.solve', {
                ms: number(displayDiag?.circuit?.solveMs ?? 0, { maximumFractionDigits: 3 }),
              })}
            </span>
            {diag.circuit.readings.fuse?.fuseBlown ? (
              <span className="grav-chip grav-chip--warn" data-testid="elec-fuse-chip">
                {t('electricity.fuse.blown')}
              </span>
            ) : null}
            {diag.circuit.blownFuses.length > 0 ? (
              <span className="grav-chip grav-chip--warn" data-testid="elec-short-chip">
                {t('electricity.chip.short')}
              </span>
            ) : null}
            {diag.circuit.floating.length > 0 ? (
              <span className="grav-chip grav-chip--warn" data-testid="elec-floating-chip">
                {t('electricity.readouts.floating', { ids: diag.circuit.floating.join(', ') })}
              </span>
            ) : null}
          </>
        ) : null}
        {diag?.mode === 'fields' && diag.fields ? (
          <>
            <span className="grav-chip" data-testid="elec-sources-chip">
              {t('electricity.fields.sources', { count: number(diag.fields.count) })}
            </span>
            {diag.fields.probe.capped ? (
              <span className="grav-chip grav-chip--warn" data-testid="elec-capped-chip">
                {t('electricity.chip.capped')}
              </span>
            ) : null}
          </>
        ) : null}
        {diag?.mode === 'magnet' && diag.magnet?.lorentz ? (
          <>
            <span className="grav-chip" data-testid="elec-radius-chip">
              {t('electricity.chip.radius', {
                measured: number(diag.magnet.lorentz.radiusMeasuredM, { maximumFractionDigits: 4 }),
                analytic: number(diag.magnet.lorentz.radiusAnalyticM, { maximumFractionDigits: 4 }),
              })}
            </span>
            <span className="grav-chip" data-testid="elec-timewarp-chip">
              {t('electricity.chip.timeWarp', {
                warp: diag.magnet.lorentz.timeWarpFactor.toExponential(1),
              })}
            </span>
          </>
        ) : null}
        {diag?.mode === 'induction' && diag.induction ? (
          <span className="grav-chip" data-testid="elec-induction-chip">
            {diag.induction.kind === 'coil' && diag.induction.coil
              ? `EMF ${diag.induction.coil.emfV.toFixed(3)} V`
              : diag.induction.transformer
                ? `Vs ${diag.induction.transformer.secondaryRmsV.toFixed(2)} V`
                : '—'}
          </span>
        ) : null}
        {diag?.mode === 'machine' && diag.machine ? (
          <span className="grav-chip" data-testid="elec-machine-chip">
            ω {number(diag.machine.state.omega, { maximumFractionDigits: 1 })} rad/s
          </span>
        ) : null}
        {diag?.nonFinite ? (
          <span className="grav-chip grav-chip--warn" data-testid="elec-nonfinite-chip">
            {t('electricity.chip.nonFinite')}
          </span>
        ) : null}
      </div>

      {presetLoading ? (
        <div className="lab-overlay glass" role="status" data-testid="elec-loading">
          {t('electricity.presets.loading')}
        </div>
      ) : null}
      {!ready && !presetLoading && !screenshot.active ? (
        <div className="lab-overlay glass" role="status" data-testid="elec-preparing">
          {t('electricity.presets.loading')}
        </div>
      ) : null}
      {workerError ? (
        <div className="lab-error glass" role="alert" data-testid="elec-error">
          <h2 className="lab-error__title">{t('electricity.error.load')}</h2>
          <p className="lab-error__body">
            {t('electricity.error.worker', { reason: workerError })}
          </p>
          <Button variant="primary" onClick={resetScene}>
            {t('electricity.tool.reset')}
          </Button>
        </div>
      ) : null}
      {presetError ? (
        <div className="lab-error glass" role="alert" data-testid="elec-preset-error">
          <h2 className="lab-error__title">{t('electricity.presets.loadFailed')}</h2>
          <div className="sim-actions">
            <Button
              variant="primary"
              onClick={() => {
                if (failedFile) void loadPresetFile(failedFile);
              }}
            >
              {t('electricity.presets.retry')}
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
        <aside className="grav-left wave-left glass lab-panel-open" data-testid="elec-left">
          <LabPanelCollapse
            label={t('common.close')}
            testId="lab-collapse-electricity-left"
            onClose={() => setLeftOpen(false)}
          />
          {guidedOn ? (
            <section className="grav-card fluid-card" data-testid="elec-guided-card">
              <header className="grav-card__head">
                <h2 className="sim-panel__title">{t('electricity.guided.title')}</h2>
                <span className="grav-muted num">
                  {t('electricity.guided.progress', {
                    step: number(Math.min(ELECTRICITY_CONFIG.guided.steps, guidedStep + 1)),
                    total: number(ELECTRICITY_CONFIG.guided.steps),
                  })}
                </span>
              </header>
              {guidedDone || guidedStep >= 4 ? (
                <p className="grav-card__ok" data-testid="elec-guided-complete">
                  {t('electricity.guided.complete')}
                </p>
              ) : (
                <>
                  <div
                    className="grav-steps"
                    role="progressbar"
                    aria-valuenow={guidedStep + 1}
                    aria-valuemin={1}
                    aria-valuemax={ELECTRICITY_CONFIG.guided.steps}
                  >
                    {Array.from({ length: ELECTRICITY_CONFIG.guided.steps }, (_, i) => (
                      <span
                        key={i}
                        className={`grav-step-dot${i < guidedStep ? ' grav-step-dot--done' : ''}${i === guidedStep ? ' grav-step-dot--current' : ''}`}
                      >
                        {number(i + 1)}
                      </span>
                    ))}
                  </div>
                  <h3 className="grav-card__subtitle" data-testid="elec-guided-title">
                    {t(guidedDef.title as TranslationKey)}
                  </h3>
                  <p className="grav-card__body" data-testid="elec-guided-body">
                    {t(guidedDef.body as TranslationKey)}
                  </p>
                  {guidedMessage ? (
                    <p className="grav-card__err" role="alert" data-testid="elec-guided-message">
                      {guidedMessage}
                    </p>
                  ) : null}
                  <div className="grav-card__actions">
                    <button
                      type="button"
                      className="grav-primary-btn"
                      data-testid="elec-guided-action"
                      onClick={guidedAction}
                    >
                      {t(guidedDef.action as TranslationKey)}
                    </button>
                  </div>
                </>
              )}
              {guidedVerified ? (
                <p className="grav-card__ok" data-testid="elec-guided-verified">
                  {t('electricity.guided.verified')}
                </p>
              ) : (
                <span className="sr-only" data-testid="elec-guided-verified">
                  false
                </span>
              )}
              <div className="grav-card__actions">
                <Button variant="ghost" onClick={startGuided}>
                  {t('electricity.guided.restart')}
                </Button>
              </div>
            </section>
          ) : (
            <section className="grav-card fluid-card" data-testid="elec-preset-card">
              <header className="grav-card__head">
                <h2 className="sim-panel__title">{experimentLabel(experimentId)}</h2>
                <button
                  type="button"
                  className="sim-chip-btn"
                  data-testid="elec-presets-open"
                  onClick={() => {
                    setFailedFile(null);
                    setPresetsOpen(true);
                  }}
                >
                  {t('electricity.presets.open')}
                </button>
              </header>
              <p className="grav-card__body">{experimentDesc(experimentId)}</p>
              {presetMeta ? (
                <details className="grav-details">
                  <summary>{t('electricity.presets.notes')}</summary>
                  <p>{language === 'fa' ? presetMeta.notesFa : presetMeta.notesEn}</p>
                </details>
              ) : null}
              {presetMeta?.source ? (
                <details className="grav-details">
                  <summary>{t('electricity.presets.source')}</summary>
                  <p>{presetMeta.source}</p>
                  {presetMeta.epoch ? <p>{presetMeta.epoch}</p> : null}
                </details>
              ) : null}
              <div className="grav-card__actions">
                <Button variant="primary" onClick={startGuided}>
                  {t('electricity.tool.guided')}
                </Button>
              </div>
            </section>
          )}

          <section className="grav-card fluid-card" data-testid="elec-experiment-card">
            <header className="grav-card__head">
              <h2 className="sim-panel__title">{experimentLabel(experimentId)}</h2>
              <span className="grav-muted num">{modeLabel}</span>
            </header>
            <p className="field-description">{experimentDesc(experimentId)}</p>
            <p className="field-description num">
              {t('electricity.time.clock', {
                time: `${number(diag?.timeSec ?? 0, { maximumFractionDigits: 3 })} s`,
              })}
            </p>
          </section>
        </aside>
      ) : (
        <LabPanelTab
          label={t('lab.scenes')}
          side="start"
          testId="lab-tab-electricity-left"
          onOpen={() => setLeftOpen(true)}
        />
      )}

      {inspectorOpen ? (
        <aside
          className="sim-inspector grav-inspector glass elec-inspector lab-panel-open"
          data-testid="elec-inspector"
        >
          <LabPanelCollapse
            label={t('common.close')}
            testId="lab-collapse-electricity-inspector"
            onClose={() => setInspectorOpen(false)}
          />
          <ModePanel
            doc={docState}
            diag={displayDiag}
            t={t}
            number={number}
            language={language}
            advanced={advanced}
            applyCmd={applyCmd}
            selectedId={selectedId}
            setSelectedId={setSelectedId}
            history={history}
            tier={tier}
            colorBlindSafe={settings.colorBlindPalette}
            wireFrom={wireFrom}
            onTerminalClick={handleTerminal}
          />

          <GlossaryCard t={t} mode={mode} advanced={advanced} />
        </aside>
      ) : (
        <LabPanelTab
          label={t('electricity.inspector.title')}
          side="end"
          testId="lab-tab-electricity-inspector"
          onOpen={() => setInspectorOpen(true)}
        />
      )}

      <section
        className={`time-cluster grav-time-cluster fluid-time-cluster glass${paused ? ' time-cluster--paused' : ''}`}
        aria-label={t('electricity.time.play')}
        data-testid="elec-time-cluster"
      >
        <div className="time-cluster__row">
          <button
            type="button"
            className="icon-btn icon-btn--primary"
            aria-label={paused ? t('electricity.time.play') : t('electricity.time.pause')}
            data-testid="elec-play-pause"
            onClick={togglePlay}
          >
            {paused ? '▶' : '❚❚'}
          </button>
          <label className="grav-speed-select">
            <span className="field-label">{t('electricity.time.speed')}</span>
            <select
              className="select"
              value={speed}
              data-testid="elec-speed"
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
            aria-label={t('electricity.tool.reset')}
            data-testid="elec-reset"
            onClick={resetScene}
          >
            ⟲
          </button>
          <output className="time-cluster__clock num" data-testid="elec-clock">
            {t('electricity.time.clock', {
              time: `${number(diag?.timeSec ?? 0, { maximumFractionDigits: 2 })} s`,
            })}
          </output>
        </div>
      </section>

      {toolsOpen ? (
        <div
          className="grav-dock wave-dock glass elec-dock lab-panel-open"
          data-testid="elec-dock"
          role="toolbar"
          aria-label={t('electricity.lab')}
        >
          <LabPanelCollapse
            label={t('common.close')}
            testId="lab-collapse-electricity-tools"
            onClose={() => setToolsOpen(false)}
          />
          <div className="mech-dock__row">
            <button
              type="button"
              className="icon-btn"
              aria-label={t('electricity.time.rewind')}
              data-testid="elec-rewind"
              onClick={rewind}
            >
              ⟲
            </button>
            <button
              type="button"
              className="icon-btn"
              aria-label={t('electricity.time.step')}
              data-testid="elec-step"
              onClick={stepOnce}
            >
              ▸
            </button>
            <button
              type="button"
              className="mech-tool-btn"
              data-testid="elec-presets-dock"
              onClick={() => {
                setFailedFile(null);
                setPresetsOpen(true);
              }}
            >
              {t('electricity.tool.presets')}
            </button>
            <button
              type="button"
              className="mech-tool-btn"
              data-testid="elec-guided-dock"
              onClick={startGuided}
            >
              {t('electricity.tool.guided')}
            </button>
            <button
              type="button"
              className={`mech-tool-btn${advanced ? ' mech-tool-btn--active' : ''}`}
              aria-pressed={advanced}
              data-testid="elec-advanced-toggle"
              onClick={() => setAdvanced((v) => !v)}
            >
              {advanced ? t('electricity.parts.advanced') : t('electricity.parts.advanced')}
            </button>
            {mode === 'circuit'
              ? coreKinds.map((kind) => (
                  <button
                    key={kind}
                    type="button"
                    className={`mech-tool-btn${placeKind === kind ? ' mech-tool-btn--active' : ''}`}
                    aria-pressed={placeKind === kind}
                    data-testid={`elec-comp-${kind}`}
                    onClick={() => {
                      setPlaceKind((cur) => (cur === kind ? null : kind));
                      setWireFrom(null);
                      wireFromRef.current = null;
                    }}
                  >
                    {t(`electricity.part.${kind}` as TranslationKey)}
                  </button>
                ))
              : null}
            {mode === 'circuit' && selectedId ? (
              <button
                type="button"
                className="mech-tool-btn"
                data-testid="elec-delete"
                onClick={deleteSelected}
              >
                {t('electricity.parts.remove')}
              </button>
            ) : null}
            <button
              type="button"
              className="mech-tool-btn"
              data-testid="elec-csv"
              onClick={exportCsv}
            >
              {t('electricity.tool.csv')}
            </button>
          </div>
          <p className="field-description wave-dock__hint" data-testid="elec-dock-hint">
            {mode === 'circuit'
              ? placeKind
                ? t('electricity.tool.placeHint')
                : wireFrom
                  ? t('electricity.wire.active', { terminal: wireFrom })
                  : t('electricity.caption.circuit')
              : mode === 'fields'
                ? t('electricity.caption.fields')
                : mode === 'magnet'
                  ? t('electricity.caption.magnet')
                  : mode === 'induction'
                    ? t('electricity.caption.induction')
                    : t('electricity.caption.machine')}
          </p>
        </div>
      ) : (
        <LabPanelTab
          label={t('lab.tools')}
          side="startBottom"
          testId="lab-tab-electricity-tools"
          onOpen={() => setToolsOpen(true)}
        />
      )}

      <Dialog
        open={presetsOpen}
        title={t('electricity.presets.title')}
        onClose={() => setPresetsOpen(false)}
        size="lg"
        closeLabel={labels.closeLabel}
        closeTooltip={labels.closeTooltip}
      >
        <p className="field-description num">
          {t('electricity.presets.count', { count: number(ELECTRICITY_EXPERIMENTS.length) })}
        </p>
        <div className="grav-preset-grid" data-testid="elec-preset-dialog">
          {ELECTRICITY_EXPERIMENTS.map((entry) => (
            <button
              key={entry.file}
              type="button"
              className="grav-preset-card glass"
              data-preset-id={entry.id}
              data-testid={`elec-preset-${entry.id}`}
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
            data-testid="elec-preset-guided"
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

      <MissionOverlay lab="electricity" />

      <span className="sr-only" data-testid="elec-ready">
        {ready ? 'true' : 'false'}
      </span>
      <span className="sr-only" data-testid="elec-mode">
        {mode}
      </span>
      <span className="sr-only" data-testid="elec-step-index">
        {number(diag?.stepIndex ?? 0)}
      </span>
      <span className="sr-only" data-testid="elec-time">
        {(diag?.timeSec ?? 0).toFixed(6)}
      </span>
      <span className="sr-only" data-testid="elec-preset">
        {experimentId}
      </span>
      <span className="sr-only" data-testid="elec-guided-step-value">
        {number(guidedStep)}
      </span>
      <span className="sr-only" data-testid="elec-led-current">
        {(diag?.circuit?.readings.led?.currentA ?? 0).toFixed(6)}
      </span>
      <span className="sr-only" data-testid="elec-fuse-blown">
        {diag?.circuit?.readings.fuse?.fuseBlown ? 'true' : 'false'}
      </span>
      <span className="sr-only" data-testid="elec-component-count">
        {number(circuitComps.length)}
      </span>
    </div>
  );
}
