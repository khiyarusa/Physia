import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { SIM_CONFIG } from '../config/sim';
import { WAVES_CONFIG, type WaveColorMode } from '../config/waves';
import { Button, Dialog, useDialogLabels } from '../design/components';
import { isDarkSystemPreference, resolveTheme } from '../design/themes';
import { useI18n, type TranslationKey } from '../i18n';
import { mapWaves } from '../missions/lab-mappers';
import { startMissionForLab } from '../missions/loader';
import { SimulationClient } from '../sim/client';
import { applyCommand, type SimCommand } from '../sim/commands';
import { SimulationEngine } from '../sim/engine';
import { malusIntensity } from '../sim/waves/formulas';
import { criticalAngle, refractiveIndex } from '../sim/waves/optics';
import { fringeBandForDoc, lensReading, prismReading, tankFringe } from '../sim/waves/readings';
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
  buildWaveCsv,
  experimentIdOf,
  mapForWaveMode,
  WAVE_EXPERIMENTS,
  type WaveProbeRow,
} from './waves/helpers';
import { drawWaveScene, opticsWorldMapping } from './waves/render';
import type { Capabilities } from '../platform/capabilities';
import type { SceneDocument } from '../sim/ir';
import type { WaveDiagnostics } from '../sim/waves/solver';

const PRESET_URLS = import.meta.glob('../content/waves/*.physia.json', {
  query: '?url',
  import: 'default',
  eager: true,
}) as Record<string, string>;

const SCREENSHOT_FILES: Readonly<Record<string, string>> = {
  'wave-tank': '02-double-slit-tank.physia.json',
  'wave-bench': '05-lens-bench.physia.json',
  'wave-prism': '06-prism-rainbow.physia.json',
};
const SCREENSHOT_STEPS: Readonly<Record<string, number>> = {
  'wave-tank': 1440,
  'wave-bench': 2,
  'wave-prism': 2,
};
const SPEED_OPTIONS = [0.1, 0.25, 0.5, 1, 2] as const;
const COLOR_MODES: readonly WaveColorMode[] = WAVES_CONFIG.render.colorMaps;
const MUTE_KEY = 'physia.waves.muted.v1';

function presetUrl(file: string): string | null {
  const entry = Object.entries(PRESET_URLS).find(([path]) => path.endsWith(file));
  return entry ? entry[1] : null;
}
function cloneDoc(doc: SceneDocument): SceneDocument {
  return JSON.parse(JSON.stringify(doc)) as SceneDocument;
}

function buildGuidedScene(): SceneDocument {
  return {
    schemaVersion: 2,
    id: 'waves-guided-interference',
    name: 'Guided first interference',
    createdAt: '2026-01-01T00:00:00.000Z',
    modifiedAt: '2026-01-01T00:00:00.000Z',
    lab: 'waves',
    environment: {
      gravity: [0, -9.81, 0],
      airDensity: 1.225,
      dtHz: 120,
      integrator: 'semi-implicit-euler',
      seed: 511,
      timeScaleDefault: 1,
    },
    wave: {
      mode: 'ripple',
      tank: {
        sizeM: 3,
        gridSize: 512,
        waveSpeedMps: 0.4,
        damping: 0.015,
        absorbing: true,
        sources: [
          {
            id: 'a',
            kind: 'point',
            xM: 0.25,
            yM: 1.25,
            frequencyHz: 5,
            amplitude: 0.09,
            phaseRad: 0,
            enabled: true,
          },
          {
            id: 'b',
            kind: 'point',
            xM: 0.25,
            yM: 1.75,
            frequencyHz: 5,
            amplitude: 0.09,
            phaseRad: 1.2,
            enabled: false,
          },
        ],
      },
      notes: {
        en: 'Guided first interference: enable second pebble, lock phase to zero, watch quiet nodal lines form, measure fringe spacing and verify Δy = λL/d.',
        fa: 'نخستین تداخل راهنما: سنگ‌ریزهٔ دوم را روشن کن، فاز را صفر کن، تشکیل خطوط گرهی را ببین، فاصلهٔ نوارها را اندازه بگیر و Δy = λL/d را بررسی کن.',
      },
    },
    entities: [],
    constraints: [],
    probes: [],
    camera: { target: [0, 0, 0], distance: 10, azimuth: 0, polar: 1.2 },
    groups: [],
    logic: [],
    wires: [],
    meta: {
      description: 'Guided first interference using the scalar 2D wave tank.',
      tags: ['waves', 'guided'],
      preset: {
        id: 'guided',
        source:
          'Guided first interference in the scalar linear wave tank: two coherent point sources at 5 Hz, c=0.4 m/s (λ=0.08 m), separation d=0.5 m, 512² grid (≈13.7 cells/λ).',
        epoch: 'tank-scale idealised',
        lengthScale: '1 world unit = 1 m (tank scale)',
        timeScale: '1 s sim = 1 s real at 1×',
        massScale: 'kg (SI)',
        notesFa:
          'تداخل راهنما در حوضچهٔ موج اسکالر: دو چشمهٔ هم‌فاز ۵ هرتز، c=۰٫۴ متر بر ثانیه (λ=۰٫۰۸ متر)، فاصلهٔ d=۰٫۵ متر و شبکهٔ ۵۱۲²؛ فاصلهٔ نوارها Δy=λL/d. مدل موج اسکالر است نه الکترومغناطیس.',
        notesEn:
          'Guided interference in the scalar wave tank: two coherent 5 Hz sources, c=0.4 m/s (λ=0.08 m), d=0.5 m, 512² grid; fringe spacing Δy=λL/d. Scalar wave model, not EM.',
      },
    },
  };
}

export function WavesLab({ capabilities }: { readonly capabilities: Capabilities }) {
  const { t, number } = useI18n();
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

  const [docState, setDocState] = useState<SceneDocument>(() => buildGuidedScene());
  const docRef = useRef(docState);
  docRef.current = docState;
  const baseDocRef = useRef<SceneDocument>(docState);
  const [diag, setDiag] = useState<WaveDiagnostics | null>(null);
  const diagRef = useRef<WaveDiagnostics | null>(null);
  const [ready, setReady] = useState(false);
  const [leftOpen, setLeftOpen] = useLabPanelState('waves', 'left');
  const [toolsOpen, setToolsOpen] = useLabPanelState('waves', 'tools');
  const [paused, setPaused] = useState(true);
  const pausedRef = useRef(true);
  const [speed, setSpeed] = useState(1);
  const speedRef = useRef(1);
  const [tick, setTick] = useState(0);
  const tickRef = useRef(0);
  const [colorMode, setColorMode] = useState<WaveColorMode>('height');
  const [polarAngleDeg, setPolarAngleDeg] = useState(60);
  const [advanced, setAdvanced] = useState(false);
  const colorModeRef = useRef<WaveColorMode>('height');
  colorModeRef.current = colorMode;
  const [colorBlindSafe, setColorBlindSafe] = useState(settings.colorBlindPalette);
  const colorBlindRef = useRef(settings.colorBlindPalette);
  colorBlindRef.current = colorBlindSafe || settings.colorBlindPalette;
  const [showProtractor, setShowProtractor] = useState(false);
  const [probeX, setProbeX] = useState(2.6);
  const probeXRef = useRef(2.6);
  probeXRef.current = probeX;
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
  const [audioOn, setAudioOn] = useState(false);
  const [audioError, setAudioError] = useState<string | null>(null);
  const audioRef = useRef<{ ctx: AudioContext; osc: OscillatorNode; gain: GainNode } | null>(null);
  const [muted, setMuted] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    try {
      return window.localStorage.getItem(MUTE_KEY) !== '0';
    } catch {
      return true;
    }
  });
  const clientRef = useRef<SimulationClient | null>(null);
  const engineRef = useRef<SimulationEngine | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const lastUiRef = useRef(0);
  const ingestRef = useRef<(d: WaveDiagnostics, force: boolean) => void>(() => undefined);
  const drawRef = useRef<() => void>(() => undefined);
  const sessionRef = useRef(0);
  const dragLensRef = useRef(false);
  const experimentId = experimentIdOf(docState);
  const experimentIdRef = useRef(experimentId);
  experimentIdRef.current = experimentId;
  const mode = diag?.mode ?? docState.wave?.mode ?? 'ripple';
  const probeRef = useRef({ x: probeX, y: 1.2 });
  probeRef.current.x = probeX;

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
      const d = engineRef.current.waveDiagnostics();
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
    drawWaveScene(
      canvas,
      {
        diag: diagRef.current,
        doc: docRef.current,
        theme: themeRef.current,
        colorMode: colorModeRef.current,
        colorBlindSafe: colorBlindRef.current,
        showProtractor,
        probeX: probeXRef.current,
        strobeFrozen: pausedRef.current,
        screenshot: screenshot.active,
        reducedMotion: reducedMotionRef.current,
      },
      w,
      h,
      dpr,
    );
  }, [screenshot.active, showProtractor]);
  drawRef.current = drawNow;

  const ingest = useCallback((d: WaveDiagnostics, force: boolean) => {
    diagRef.current = d;
    if (missionSessionActiveFor('waves')) {
      const cur = docRef.current;
      publishMissionSnapshot('waves', mapWaves(cur, d, { probeX: probeXRef.current }), cur);
    }
    // guided auto-advance when measurement ready
    if (guidedOnRef.current && guidedStepRef.current === 3 && d.tank && d.tank.timeSec >= 12.0) {
      guidedStepRef.current = 4;
      setGuidedStep(4);
      setGuidedMessage(null);
    }
    // update live audio frequency
    if (audioRef.current && d.sound) {
      try {
        audioRef.current.osc.frequency.setValueAtTime(
          Math.min(WAVES_CONFIG.sound.maxBoostFrequencyHz, d.sound.observedHz),
          audioRef.current.ctx.currentTime,
        );
      } catch {
        // ignore audio frequency update errors
      }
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

  const stopAudio = useCallback(() => {
    const a = audioRef.current;
    if (a) {
      try {
        a.osc.stop();
        a.gain.disconnect();
        void a.ctx.close();
      } catch {
        // ignore
      }
      audioRef.current = null;
    }
    setAudioOn(false);
  }, []);

  const loadDocument = useCallback(
    (nextDoc: SceneDocument, options?: { readonly scene?: string | null }) => {
      sessionRef.current += 1;
      const session = sessionRef.current;
      stopAudio();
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
      lastUiRef.current = 0;
      const id = experimentIdOf(clean);
      experimentIdRef.current = id;
      const isGuided = id === 'guided';
      setGuidedOn(isGuided);
      guidedOnRef.current = isGuided;
      guidedStepRef.current = 0;
      setGuidedStep(0);
      setProbeX(id === 'double-slit-tank' || id === 'guided' ? 2.75 : 2.7);
      if (screenshot.active) {
        const engine = new SimulationEngine(clean);
        engineRef.current = engine;
        const scene = options?.scene ?? screenshot.scene ?? '';
        const steps = SCREENSHOT_STEPS[scene] ?? 4;
        for (let i = 0; i < steps; i += 1) engine.stepOnce();
        const dg = engine.waveDiagnostics();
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
          if (reply.wave) ingestRef.current(reply.wave, reply.stepIndex === 0);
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
    [screenshot.active, screenshot.scene, pushToast, stopAudio],
  );

  useEffect(() => {
    return registerMissionAdapter('waves', {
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
        setPresetError('wave.presets.loadFailed');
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
        setPresetError('wave.presets.loadFailed');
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
    const missionStart = !screenshot.active ? startMissionForLab('waves') : null;
    if (missionStart) {
      loadDocument(missionStart.doc, {});
    } else if (screenshot.active) {
      const scene = screenshot.scene ?? 'wave-tank';
      const file = SCREENSHOT_FILES[scene] ?? SCREENSHOT_FILES['wave-tank']!;
      void loadPresetRef.current(file, { scene });
    } else if (presetQuery && presetQuery !== 'guided') {
      const match = WAVES_CONFIG.experiments.files.find(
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
      stopAudio();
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
  }, [drawNow, tick, diag, colorMode, colorBlindSafe, probeX, showProtractor, docState]);

  useEffect(() => {
    if (ready) stageRef.current?.setAttribute('data-render-ready', 'true');
  }, [ready]);

  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden) stopAudio();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [stopAudio]);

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
      const d = engineRef.current.waveDiagnostics();
      if (d) ingestRef.current(d, true);
    }
  }, [setPausedState]);
  const rewind = useCallback(() => {
    const target = Math.max(0, (diagRef.current?.stepIndex ?? 0) - 10);
    if (clientRef.current) clientRef.current.restore(target);
    else if (engineRef.current) {
      engineRef.current.scrubToStep(target);
      const d = engineRef.current.waveDiagnostics();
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
    pushToast('wave.tool.reset');
  }, [loadDocument, pushToast]);
  const startGuided = useCallback(() => {
    loadDocument(buildGuidedScene(), {});
    setPresetsOpen(false);
    pushToast('wave.guided.title');
  }, [loadDocument, pushToast]);

  const updateDocLive = useCallback(
    (mutate: (doc: SceneDocument) => void) => {
      const next = cloneDoc(docRef.current);
      mutate(next);
      loadDocument(next, {});
    },
    [loadDocument],
  );

  const tankSources = docState.wave?.tank?.sources ?? [];
  const tankSrcA = tankSources[0];
  const tankSrcB = tankSources[1];
  const fringeBand = fringeBandForDoc(docState, diag, probeX);
  const readFringe = useMemo(
    () => tankFringe(diag, probeX, fringeBand[0], fringeBand[1]),
    [diag, probeX, fringeBand],
  );
  const readingD = Math.hypot((tankSrcA?.yM ?? 1.25) - (tankSrcB?.yM ?? 1.75), 0);
  const cWave = diag?.tank?.waveSpeedMps ?? docState.wave?.tank?.waveSpeedMps ?? 0.4;
  const fWave = tankSrcA?.frequencyHz ?? 5;
  const lambdaWave = cWave / fWave;
  const Lprobe = Math.max(0.05, probeX - (tankSrcA?.xM ?? 0.25));
  const expectedFringe = (lambdaWave * Lprobe) / Math.max(1e-6, Math.abs(readingD));
  const fringeError = readFringe ? (readFringe.spacingM - expectedFringe) / expectedFringe : null;
  const visibilityNow = useMemo(() => {
    const tank = diag?.tank;
    if (!tank) return 0;
    const n = tank.gridSize;
    let max = 0;
    let min = Infinity;
    const xIdx = Math.max(1, Math.min(n - 2, Math.round(probeX / tank.cellM)));
    for (let iy = 0; iy < n; iy += 4) {
      const v = tank.avgIntensity[iy * n + xIdx] ?? 0;
      if (v > max) max = v;
      if (v < min) min = v;
    }
    return max > 0 && Number.isFinite(min) ? (max - min) / (max + min) : 0;
  }, [diag, probeX]);

  const lens = useMemo(() => lensReading(diag), [diag]);
  const prism = useMemo(() => prismReading(diag), [diag]);
  const tirAngle =
    diag?.optics?.components.find((c) => c.id === 'laser')?.angleDeg ??
    docState.wave?.optics?.components.find((c) => c.id === 'laser')?.angleDeg ??
    20;
  const nCrown532 = refractiveIndex('crown', 532);
  const thetaC =
    criticalAngle(nCrown532, WAVES_CONFIG.materials.air.n) ?? Math.asin(Math.min(1, 1 / nCrown532));
  const airIncidence = Math.abs(tirAngle) * (Math.PI / 180);
  const insideAngle = Math.asin(Math.min(1, Math.sin(airIncidence) / nCrown532));
  const topFaceIncidence = Math.PI / 2 - insideAngle;
  const tirActive = topFaceIncidence > thetaC;
  const snd = diag?.sound ?? null;
  const soundFormula = (() => {
    if (!snd) return 0;
    const v = snd.soundSpeedMps;
    const vs = snd.effectiveSourceSpeedMps ?? snd.sourceSpeedMps;
    const vo = snd.observerSpeedMps;
    if (Math.abs(vs) >= v) return snd.frequencyHz * 1.15;
    return snd.frequencyHz * ((v + vo) / (v - vs));
  })();

  const startAudio = useCallback(() => {
    if (audioRef.current) return true;
    if (typeof window === 'undefined') return false;
    const Ctor =
      (
        window as unknown as {
          AudioContext?: typeof AudioContext;
          webkitAudioContext?: typeof AudioContext;
        }
      ).AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) {
      setAudioError(tRef.current('wave.panel.sound.audioUnavailable'));
      return false;
    }
    try {
      const ctx = new Ctor();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = docRef.current.wave?.sound?.waveform ?? 'sine';
      osc.frequency.value = Math.min(
        WAVES_CONFIG.sound.maxBoostFrequencyHz,
        diagRef.current?.sound?.observedHz ?? docRef.current.wave?.sound?.frequencyHz ?? 440,
      );
      gain.gain.value = Math.min(WAVES_CONFIG.soundDefaults.gainGuard, 0.1);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      audioRef.current = { ctx, osc, gain };
      setAudioOn(true);
      setAudioError(null);
      return true;
    } catch {
      setAudioError(tRef.current('wave.panel.sound.audioUnavailable'));
      return false;
    }
  }, []);

  const toggleAudio = useCallback(() => {
    if (audioRef.current) {
      stopAudio();
      try {
        window.localStorage.setItem(MUTE_KEY, '1');
      } catch {
        // ignore
      }
      setMuted(true);
      return;
    }
    if (startAudio()) {
      try {
        window.localStorage.setItem(MUTE_KEY, '0');
      } catch {
        // ignore
      }
      setMuted(false);
    }
  }, [startAudio, stopAudio]);

  const toggleRandomPhase = useCallback(() => {
    updateDocLive((next) => {
      if (!next.wave?.tank) return;
      const cur = next.wave.tank.sources?.some((s) => s.randomPhase === true) ?? false;
      next.wave = {
        ...next.wave,
        tank: {
          ...next.wave.tank,
          sources: (next.wave.tank.sources ?? []).map((s) => ({ ...s, randomPhase: !cur })),
        },
      };
    });
  }, [updateDocLive]);

  const guidedAction = useCallback(() => {
    const step = guidedStepRef.current;
    if (step === 0) {
      applyCmd({ type: 'waveSource', sourceId: 'b', enabled: true });
      guidedStepRef.current = 1;
      setGuidedStep(1);
      setGuidedMessage(null);
    } else if (step === 1) {
      applyCmd({ type: 'waveSource', sourceId: 'b', phaseRad: 0 });
      guidedStepRef.current = 2;
      setGuidedStep(2);
      setGuidedMessage(null);
    } else if (step === 2) {
      setPausedState(false);
      guidedStepRef.current = 3;
      setGuidedStep(3);
      setGuidedMessage(null);
    } else if (step === 3) {
      if (!readFringe) {
        setGuidedMessage(tRef.current('wave.guided.waiting'));
        return;
      }
      guidedStepRef.current = 4;
      setGuidedStep(4);
      setGuidedMessage(null);
    } else if (step === 4) {
      const doc = docRef.current;
      const band = fringeBandForDoc(doc, diagRef.current, probeXRef.current);
      const r = tankFringe(diagRef.current, probeXRef.current, band[0], band[1]);
      const srcs = doc.wave?.tank?.sources ?? [];
      const c = diagRef.current?.tank?.waveSpeedMps ?? doc.wave?.tank?.waveSpeedMps ?? 0.4;
      const f = srcs[0]?.frequencyHz ?? 5;
      const lambda = c / f;
      const d = Math.abs((srcs[0]?.yM ?? 1.25) - (srcs[1]?.yM ?? 1.75));
      const L = probeXRef.current - (srcs[0]?.xM ?? 0.25);
      const formula = (lambda * L) / Math.max(1e-6, d);
      if (!r) {
        setGuidedMessage(tRef.current('wave.guided.verifyFailed'));
        return;
      }
      const err = Math.abs(r.spacingM - formula) / formula;
      setGuidedMessage(
        tRef.current('wave.guided.verifyText', {
          measured: `${number(r.spacingM, { maximumFractionDigits: 3 })} m`,
          formula: `${number(formula, { maximumFractionDigits: 3 })} m`,
          error: `${number(err * 100, { maximumFractionDigits: 2 })}%`,
        }),
      );
      if (err <= 0.05) {
        setGuidedVerified(true);
        setGuidedDone(true);
        guidedStepRef.current = 5;
        setGuidedStep(5);
      }
    }
  }, [applyCmd, number, readFringe, setPausedState]);

  const updateLensByPointer = useCallback(
    (clientX: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const comps = diagRef.current?.optics?.components ?? [];
      const map = opticsWorldMapping(rect.width, rect.height, comps);
      const xM = Math.max(0.04, Math.min(0.42, map.invX(clientX - rect.left)));
      applyCmd({ type: 'waveOptics', componentId: 'lens', xM });
    },
    [applyCmd],
  );

  const onPointerDown = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (event.target !== canvasRef.current) return;
      if ((diagRef.current?.mode ?? docRef.current.wave?.mode) !== 'optics') return;
      if (experimentIdRef.current !== 'lens-bench') return;
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const lensComp = diagRef.current?.optics?.components.find((c) => c.kind === 'lens');
      if (!lensComp) return;
      const map = opticsWorldMapping(
        rect.width,
        rect.height,
        diagRef.current?.optics?.components ?? [],
      );
      const lx = map.sx(lensComp.xM) + rect.left;
      if (Math.abs(event.clientX - lx) > 60) return;
      event.preventDefault();
      dragLensRef.current = true;
      try {
        stageRef.current?.setPointerCapture(event.pointerId);
      } catch {
        // ignore
      }
      updateLensByPointer(event.clientX);
    },
    [updateLensByPointer],
  );
  const onPointerMove = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (!dragLensRef.current) return;
      updateLensByPointer(event.clientX);
    },
    [updateLensByPointer],
  );
  const onPointerUp = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    dragLensRef.current = false;
    try {
      stageRef.current?.releasePointerCapture(event.pointerId);
    } catch {
      // ignore
    }
  }, []);

  const stageKeyDown = useCallback(
    (event: ReactKeyboardEvent<HTMLDivElement>) => {
      const target = event.target as HTMLElement | null;
      if (target && target.closest('input,select,textarea,button,a,[contenteditable="true"]'))
        return;
      if (event.code === 'Space' || event.key === ' ') {
        event.preventDefault();
        stopAudio();
        togglePlay();
      } else if (event.key === '.') {
        event.preventDefault();
        stepOnce();
      }
    },
    [stepOnce, stopAudio, togglePlay],
  );

  const exportCsv = useCallback(() => {
    const doc = docRef.current;
    const rows: WaveProbeRow[] = [];
    const time = diagRef.current?.timeSec ?? 0;
    if (readFringe && (experimentId === 'two-pebbles' || experimentId === 'double-slit-tank')) {
      rows.push({
        timeSec: time,
        metric: 'fringe_spacing_m',
        measured: readFringe.spacingM,
        analytic: expectedFringe,
        unit: 'm',
      });
    }
    if (lens) {
      rows.push({
        timeSec: time,
        metric: 'image_distance_m',
        measured: lens.measuredDImageM ?? Number.NaN,
        analytic: lens.formulaDImageM,
        unit: 'm',
      });
      rows.push({
        timeSec: time,
        metric: 'magnification',
        measured: lens.measuredM ?? Number.NaN,
        analytic: lens.formulaM,
        unit: '1',
      });
    }
    if (prism) {
      rows.push({
        timeSec: time,
        metric: 'red_deviation_deg',
        measured: prism.redDeg,
        analytic: prism.cauchyRed,
        unit: 'deg',
      });
      rows.push({
        timeSec: time,
        metric: 'blue_deviation_deg',
        measured: prism.blueDeg,
        analytic: prism.cauchyBlue,
        unit: 'deg',
      });
    }
    if (snd) {
      rows.push({
        timeSec: time,
        metric: 'observed_hz',
        measured: snd.observedHz,
        analytic: soundFormula,
        unit: 'Hz',
      });
      rows.push({
        timeSec: time,
        metric: 'beat_hz',
        measured: snd.beatHz,
        analytic: Math.abs(snd.frequencyHz - (doc.wave?.sound?.secondFrequencyHz ?? 444)),
        unit: 'Hz',
      });
    }
    if (diag?.tank) {
      const n = diag.tank.gridSize;
      const xIdx = Math.max(1, Math.min(n - 2, Math.round(probeX / diag.tank.cellM)));
      for (let i = 0; i < 41; i += 1) {
        const yPos = fringeBand[0] + ((fringeBand[1] - fringeBand[0]) * i) / 40;
        const iy = Math.min(n - 2, Math.round(yPos / diag.tank.cellM));
        rows.push({
          timeSec: time,
          metric: `probe_line_y_${yPos.toFixed(2)}`,
          measured: diag.tank.avgIntensity[iy * n + xIdx] ?? 0,
          analytic: 0,
          unit: 'eta2',
        });
      }
    }
    const csv = buildWaveCsv(rows, {
      sceneId: doc.id,
      sceneName: doc.name,
      mode: diag?.mode ?? doc.wave?.mode ?? 'ripple',
    });
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${doc.id}-measurements.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    pushToast('sim.actions.saved');
  }, [
    diag,
    expectedFringe,
    experimentId,
    fringeBand,
    lens,
    prism,
    probeX,
    pushToast,
    readFringe,
    snd,
    soundFormula,
  ]);

  const publishBridge = useCallback(() => {
    if (!debugEnabled || typeof window === 'undefined') return;
    const canvas = canvasRef.current;
    const rect = canvas?.getBoundingClientRect() ?? null;
    const opticsComps = diagRef.current?.optics?.components ?? [];
    const lensComp = opticsComps.find((c) => c.kind === 'lens');
    const map = rect ? opticsWorldMapping(rect.width, rect.height, opticsComps) : null;
    (window as unknown as { __physiaWave?: Record<string, unknown> }).__physiaWave = {
      ready,
      preset: experimentIdOf(docRef.current),
      mode: diagRef.current?.mode ?? docRef.current.wave?.mode ?? 'ripple',
      stepIndex: diagRef.current?.stepIndex ?? 0,
      simTime: diagRef.current?.timeSec ?? 0,
      waterTime: diagRef.current?.tank?.timeSec ?? 0,
      guidedStep,
      guidedOn,
      paused: pausedRef.current,
      fringeSpacing:
        tankFringe(
          diagRef.current,
          probeXRef.current,
          ...fringeBandForDoc(docRef.current, diagRef.current, probeXRef.current),
        )?.spacingM ?? null,
      lensXM: lensComp?.xM ?? null,
      lensScreen:
        rect && map && lensComp
          ? { x: rect.left + map.sx(lensComp.xM), y: rect.top + map.sy(lensComp.yM) }
          : null,
      canvasRect: rect ? { x: rect.x, y: rect.y, width: rect.width, height: rect.height } : null,
      audioOn,
    };
  }, [audioOn, debugEnabled, guidedOn, guidedStep, ready]);
  const publishRef = useRef(publishBridge);
  publishRef.current = publishBridge;
  useEffect(() => {
    publishRef.current();
  }, [diag, guidedStep, guidedOn, ready, paused, audioOn]);
  const modeLabel = mode;
  const experimentLabel = (id: string): string => t(`wave.preset.${id}` as TranslationKey);
  const experimentDesc = (id: string): string => t(`wave.presetDesc.${id}` as TranslationKey);
  const guidedDefs = [
    {
      title: 'wave.guided.step1.title',
      body: 'wave.guided.step1.body',
      action: 'wave.guided.step1.action',
    },
    {
      title: 'wave.guided.step2.title',
      body: 'wave.guided.step2.body',
      action: 'wave.guided.step2.action',
    },
    {
      title: 'wave.guided.step3.title',
      body: 'wave.guided.step3.body',
      action: 'wave.guided.step3.action',
    },
    {
      title: 'wave.guided.step4.title',
      body: 'wave.guided.step4.body',
      action: 'wave.guided.step4.action',
    },
    {
      title: 'wave.guided.step5.title',
      body: 'wave.guided.step5.body',
      action: 'wave.guided.step5.action',
    },
  ] as const;
  const guidedDef = guidedDefs[Math.min(4, Math.max(0, guidedStep))] ?? guidedDefs[0];
  const presetMeta = docState.meta?.preset;
  const fmt = (value: number | null | undefined, digits = 2): string =>
    value === null || value === undefined || !Number.isFinite(value)
      ? '—'
      : number(value, { maximumFractionDigits: digits });
  const pct = (value: number | null | undefined): string =>
    value === null || value === undefined || !Number.isFinite(value)
      ? '—'
      : `${number(value * 100, { maximumFractionDigits: 2 })}%`;
  const band = fringeBand;
  const probeProfile = (() => {
    const tank = diag?.tank;
    if (!tank) return null;
    const count = 81;
    const gx = Math.max(0, Math.min(tank.gridSize - 1.001, probeX / tank.cellM));
    const ix = Math.floor(gx);
    const fx = gx - ix;
    const ix1 = Math.min(tank.gridSize - 1, ix + 1);
    const vals: number[] = [];
    for (let i = 0; i < count; i += 1) {
      const y = band[0] + ((band[1] - band[0]) * i) / (count - 1);
      const gy = Math.max(0, Math.min(tank.gridSize - 1.001, y / tank.cellM));
      const iy = Math.floor(gy);
      const fy = gy - iy;
      const iy1 = Math.min(tank.gridSize - 1, iy + 1);
      const n = tank.gridSize;
      const a =
        (tank.avgIntensity[iy * n + ix] ?? 0) * (1 - fx) +
        (tank.avgIntensity[iy * n + ix1] ?? 0) * fx;
      const b =
        (tank.avgIntensity[iy1 * n + ix] ?? 0) * (1 - fx) +
        (tank.avgIntensity[iy1 * n + ix1] ?? 0) * fx;
      vals.push(a * (1 - fy) + b * fy);
    }
    const max = Math.max(...vals, 1e-12);
    const polyline = vals
      .map((v, i) => `${((i / (count - 1)) * 220).toFixed(1)},${(72 - (v / max) * 60).toFixed(1)}`)
      .join(' ');
    return { polyline, samples: vals.length };
  })();
  const tankSizeM = docState.wave?.tank?.sizeM ?? 4;
  const tankDamping = docState.wave?.tank?.damping ?? WAVES_CONFIG.tank.defaultDamping;
  const legendStops = mapForWaveMode(colorMode, colorBlindSafe);
  const legendTitle =
    colorMode === 'energy'
      ? t('wave.legend.energy')
      : colorMode === 'phase'
        ? t('wave.legend.phase')
        : t('wave.legend.height');
  const selectedLaser = docState.wave?.optics?.components.find((c) => c.id === 'laser');
  const barrier = docState.wave?.tank?.barrier ?? null;
  const effectiveSlitMm =
    barrier && diag?.tank
      ? Math.max(
          diag.tank.cellM,
          Math.round(barrier.slitWidthM / diag.tank.cellM) * diag.tank.cellM,
        ) * 1000
      : barrier
        ? barrier.slitWidthM * 1000
        : 0;
  const laserEnabled = diag?.optics?.components.find((c) => c.kind === 'laser')?.enabled !== false;
  const shutterEnabled =
    diag?.optics?.components.find((c) => c.kind === 'shutter')?.enabled === true;
  const screenHits = diag?.optics?.hits.length ?? 0;
  const str = diag?.string ?? null;
  const strTension = docState.wave?.string?.tensionN ?? WAVES_CONFIG.string.defaultTensionN;
  const strDensity = docState.wave?.string?.densityKgM ?? WAVES_CONFIG.string.defaultDensityKgM;
  const strLength = docState.wave?.string?.lengthM ?? WAVES_CONFIG.string.defaultLengthM;
  const strF1 =
    Math.sqrt(strTension / Math.max(1e-9, strDensity)) / (2 * Math.max(1e-9, strLength));
  const strF2 = strEndFixedFree() ? strF1 * 3 : strF1 * 2;
  function strEndFixedFree(): boolean {
    return docState.wave?.string?.endMode === 'fixed-free';
  }
  const membrane = diag?.membrane ?? null;
  const hasLaserComp = Boolean(docState.wave?.optics?.components.some((c) => c.kind === 'laser'));

  return (
    <div
      ref={stageRef}
      className="lab-stage grav-stage fluid-stage wave-stage"
      data-testid="wave-stage"
      data-preset={experimentId}
      data-mode={mode}
      data-guided-step={guidedStep}
      tabIndex={0}
      role="application"
      aria-label={t('wave.lab')}
      onKeyDown={stageKeyDown}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
    >
      <canvas
        ref={canvasRef}
        className="lab-canvas fluid-canvas wave-canvas"
        data-testid="wave-canvas"
        aria-hidden="true"
      />

      <div className="lab-badge glass sim-badge grav-badge wave-badge" data-testid="wave-badge">
        <span>{t('wave.lab')}</span>
        <span className="sim-badge__sep" aria-hidden="true" />
        <span data-testid="wave-preset-name">{experimentLabel(experimentId)}</span>
        <span className="sim-badge__sep" aria-hidden="true" />
        <span className="sim-badge__honest">{t('wave.badge.honest')}</span>
      </div>

      <div className="grav-chips wave-chips" data-testid="wave-chips" aria-live="polite">
        <span className="grav-chip" data-testid="wave-mode-chip">
          {t('wave.chip.mode', { mode: modeLabel })}
        </span>
        {diag?.tank ? (
          <>
            <span className="grav-chip" data-testid="wave-grid-chip">
              {t('wave.chip.tank', {
                n: number(diag.tank.gridSize),
                dx: number(diag.tank.cellM * 1000, { maximumFractionDigits: 1 }),
              })}
            </span>
            <span className="grav-chip" data-testid="wave-dt-chip">
              {t('wave.chip.dt', {
                dt: number(diag.tank.dtLast * 1000, { maximumFractionDigits: 2 }),
                sub: number(diag.tank.substepsLast),
              })}
            </span>
            <span className="grav-chip" data-testid="wave-cfl-chip">
              {t('wave.chip.cfl')}
            </span>
            {diag.tank.dispersionWarning ? (
              <span className="grav-chip grav-chip--warn" data-testid="wave-dispersion-chip">
                {t('wave.chip.dispersion', {
                  cells: number(diag.tank.cellsPerWavelength, { maximumFractionDigits: 1 }),
                })}
              </span>
            ) : null}
            {diag.tank.slowed ? (
              <span className="grav-chip grav-chip--warn" data-testid="wave-slowed-chip">
                {t('wave.chip.slowed')}
              </span>
            ) : null}
          </>
        ) : null}
        {diag?.nonFinite ? (
          <span className="grav-chip grav-chip--warn" data-testid="wave-nonfinite-chip">
            {t('wave.chip.nonFinite')}
          </span>
        ) : null}
        {prism?.readings ? (
          <span className="grav-chip" data-testid="wave-prism-chip">
            {t('wave.panel.spread')}: {fmt(prism.spreadDeg, 2)}°
          </span>
        ) : null}
        {lens && Number.isFinite(lens.formulaDImageM) ? (
          <span className="grav-chip" data-testid="wave-lens-chip">
            d_i = {fmt(lens.formulaDImageM * 100, 1)} cm · m = {fmt(lens.formulaM, 2)}
          </span>
        ) : null}
        {snd ? (
          <span className="grav-chip" data-testid="wave-sound-chip">
            f′ = {fmt(snd.observedHz, 1)} Hz
          </span>
        ) : null}
      </div>

      {presetLoading ? (
        <div className="lab-overlay glass" role="status" data-testid="wave-loading">
          {t('wave.presets.loading')}
        </div>
      ) : null}
      {!ready && !presetLoading && !screenshot.active ? (
        <div className="lab-overlay glass" role="status" data-testid="wave-preparing">
          {t('wave.presets.loading')}
        </div>
      ) : null}
      {workerError ? (
        <div className="lab-error glass" role="alert" data-testid="wave-error">
          <h2 className="lab-error__title">{t('wave.error.load')}</h2>
          <p className="lab-error__body">{t('wave.error.worker', { reason: workerError })}</p>
          <Button variant="primary" onClick={resetScene}>
            {t('wave.tool.reset')}
          </Button>
        </div>
      ) : null}
      {presetError ? (
        <div className="lab-error glass" role="alert" data-testid="wave-preset-error">
          <h2 className="lab-error__title">{t('wave.presets.loadFailed')}</h2>
          <div className="sim-actions">
            <Button
              variant="primary"
              onClick={() => {
                if (failedFile) void loadPresetFile(failedFile);
              }}
            >
              {t('wave.presets.retry')}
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
        <aside className="grav-left wave-left glass lab-panel-open" data-testid="wave-left">
          <LabPanelCollapse
            label={t('common.close')}
            testId="lab-collapse-waves-left"
            onClose={() => setLeftOpen(false)}
          />
          {guidedOn ? (
            <section className="grav-card fluid-card" data-testid="wave-guided-card">
              <header className="grav-card__head">
                <h2 className="sim-panel__title">{t('wave.guided.title')}</h2>
                <span className="grav-muted num">
                  {t('wave.guided.progress', {
                    step: number(Math.min(WAVES_CONFIG.guided.steps, guidedStep + 1)),
                    total: number(WAVES_CONFIG.guided.steps),
                  })}
                </span>
              </header>
              {guidedDone || guidedStep >= 5 ? (
                <p className="grav-card__ok" data-testid="wave-guided-complete">
                  {t('wave.guided.complete')}
                </p>
              ) : (
                <>
                  <div
                    className="grav-steps"
                    role="progressbar"
                    aria-valuenow={guidedStep + 1}
                    aria-valuemin={1}
                    aria-valuemax={WAVES_CONFIG.guided.steps}
                  >
                    {Array.from({ length: WAVES_CONFIG.guided.steps }, (_, i) => (
                      <span
                        key={i}
                        className={`grav-step-dot${i < guidedStep ? ' grav-step-dot--done' : ''}${i === guidedStep ? ' grav-step-dot--current' : ''}`}
                      >
                        {number(i + 1)}
                      </span>
                    ))}
                  </div>
                  <h3 className="grav-card__subtitle" data-testid="wave-guided-title">
                    {t(guidedDef.title as TranslationKey)}
                  </h3>
                  <p className="grav-card__body" data-testid="wave-guided-body">
                    {t(guidedDef.body as TranslationKey)}
                  </p>
                  {guidedMessage ? (
                    <p className="grav-card__err" role="alert" data-testid="wave-guided-message">
                      {guidedMessage}
                    </p>
                  ) : null}
                  <div className="grav-card__actions">
                    <button
                      type="button"
                      className="grav-primary-btn"
                      data-testid="wave-guided-action"
                      onClick={guidedAction}
                    >
                      {t(guidedDef.action as TranslationKey)}
                    </button>
                  </div>
                  {guidedStep === 3 ? (
                    <p className="field-description">{t('wave.guided.waiting')}</p>
                  ) : null}
                </>
              )}
              {guidedVerified ? (
                <p className="grav-card__ok" data-testid="wave-guided-verified">
                  {t('wave.guided.verified')}
                </p>
              ) : (
                <span className="sr-only" data-testid="wave-guided-verified">
                  false
                </span>
              )}
              <div className="grav-card__actions">
                <Button variant="ghost" onClick={startGuided}>
                  {t('wave.guided.restart')}
                </Button>
              </div>
            </section>
          ) : (
            <section className="grav-card fluid-card" data-testid="wave-preset-card">
              <header className="grav-card__head">
                <h2 className="sim-panel__title">{experimentLabel(experimentId)}</h2>
                <button
                  type="button"
                  className="sim-chip-btn"
                  data-testid="wave-presets-open"
                  onClick={() => {
                    setFailedFile(null);
                    setPresetsOpen(true);
                  }}
                >
                  {t('wave.presets.open')}
                </button>
              </header>
              <p className="grav-card__body">{experimentDesc(experimentId)}</p>
              <ModelCard lab="waves" experimentId={experimentId} presetMeta={presetMeta} />
              <div className="grav-card__actions">
                <Button variant="primary" onClick={startGuided}>
                  {t('wave.tool.guided')}
                </Button>
              </div>
            </section>
          )}

          <section className="grav-card fluid-card" data-testid="wave-experiment-card">
            <header className="grav-card__head">
              <h2 className="sim-panel__title">{experimentLabel(experimentId)}</h2>
              <span className="grav-muted num">{modeLabel}</span>
            </header>
            <p className="field-description">
              {mode === 'ripple'
                ? t('wave.caption.tank')
                : mode === 'optics'
                  ? t('wave.caption.optics')
                  : mode === 'sound'
                    ? t('wave.inspector.soundNote')
                    : t('wave.inspector.scalarNote')}
            </p>
            <p className="field-description num">
              {t('wave.time.clock', {
                time: `${number(diag?.timeSec ?? 0, { maximumFractionDigits: 2 })} s`,
              })}
            </p>
          </section>

          {mode === 'ripple' ? (
            <section className="grav-card fluid-card" data-testid="wave-panel-tank">
              <header className="grav-card__head">
                <h2 className="sim-panel__title">{t('wave.panel.predictTitle')}</h2>
              </header>
              <table className="fluid-table num" data-testid="wave-fringe-table">
                <tbody>
                  <tr>
                    <th scope="row">{t('wave.panel.tank.fringe')}</th>
                    <td data-testid="wave-fringe-measured">
                      {readFringe ? `${fmt(readFringe.spacingM, 3)} m` : '—'}
                    </td>
                  </tr>
                  <tr>
                    <th scope="row">{t('wave.panel.tank.lambdaLd')}</th>
                    <td data-testid="wave-fringe-expected">{`${fmt(expectedFringe, 3)} m`}</td>
                  </tr>
                  <tr>
                    <th scope="row">{t('wave.panel.error')}</th>
                    <td data-testid="wave-fringe-error">{pct(fringeError)}</td>
                  </tr>
                  <tr>
                    <th scope="row">{t('wave.panel.tank.contrast')}</th>
                    <td data-testid="wave-contrast">{fmt(visibilityNow, 2)}</td>
                  </tr>
                </tbody>
              </table>
              <p className="field-description">{t('wave.panel.tank.quiet')}</p>
              {barrier ? (
                <p className="field-description num" data-testid="wave-slit-effective">
                  {t('wave.panel.tank.huygens', {
                    width: number(effectiveSlitMm, { maximumFractionDigits: 1 }),
                  })}
                </p>
              ) : null}
              <label className="field-label" htmlFor="wave-probe-x">
                {t('wave.probe.sliceTitle')}
              </label>
              <input
                id="wave-probe-x"
                type="range"
                className="fluid-slider"
                min={0.4}
                max={Math.max(0.8, tankSizeM - 0.15)}
                step={0.05}
                value={probeX}
                data-testid="wave-probe-slider"
                onChange={(event) => setProbeX(Number(event.target.value))}
              />
              {probeProfile ? (
                <svg
                  className="fluid-graph"
                  viewBox="0 0 228 84"
                  role="img"
                  aria-label={t('wave.panel.tank.probeGraph')}
                  data-testid="wave-probe-graph"
                >
                  <line x1="4" y1="72" x2="224" y2="72" className="fluid-axis" />
                  <line x1="4" y1="8" x2="4" y2="72" className="fluid-axis" />
                  <polyline
                    points={probeProfile.polyline}
                    fill="none"
                    className="fluid-line-measured"
                    transform="translate(4,0)"
                  />
                  <text x="8" y="82" className="fluid-graph-label" style={{ direction: 'ltr' }}>
                    {t('wave.probe.axis')}
                  </text>
                </svg>
              ) : null}
              <div className="fluid-stack">
                <label className="field-label" htmlFor="wave-freq">
                  {t('wave.panel.tank.freq')}: {fmt(fWave, 1)} Hz
                </label>
                <input
                  id="wave-freq"
                  type="range"
                  className="fluid-slider"
                  min={0.5}
                  max={6}
                  step={0.1}
                  value={fWave}
                  data-testid="wave-freq"
                  onChange={(event) => {
                    const v = Number(event.target.value);
                    (docState.wave?.tank?.sources ?? []).forEach((s) =>
                      applyCmd({ type: 'waveSource', sourceId: s.id, frequencyHz: v }),
                    );
                  }}
                />
                <label className="field-label" htmlFor="wave-amp">
                  {t('wave.panel.tank.amp')}: {fmt(tankSrcA?.amplitude ?? 0.09, 2)}
                </label>
                <input
                  id="wave-amp"
                  type="range"
                  className="fluid-slider"
                  min={0.02}
                  max={0.2}
                  step={0.01}
                  value={tankSrcA?.amplitude ?? 0.09}
                  data-testid="wave-amp"
                  onChange={(event) => {
                    const v = Number(event.target.value);
                    (docState.wave?.tank?.sources ?? []).forEach((s) =>
                      applyCmd({ type: 'waveSource', sourceId: s.id, amplitude: v }),
                    );
                  }}
                />
                {tankSrcB ? (
                  <>
                    <label className="field-label" htmlFor="wave-phase">
                      {t('wave.panel.tank.phase')}:{' '}
                      {number(((tankSrcB.phaseRad ?? 0) * 180) / Math.PI, {
                        maximumFractionDigits: 0,
                      })}
                      °
                    </label>
                    <input
                      id="wave-phase"
                      type="range"
                      className="fluid-slider"
                      min={0}
                      max={360}
                      step={15}
                      value={Math.round(((tankSrcB.phaseRad ?? 0) * 180) / Math.PI)}
                      data-testid="wave-phase"
                      onChange={(event) =>
                        applyCmd({
                          type: 'waveSource',
                          sourceId: tankSrcB.id,
                          phaseRad: (Number(event.target.value) * Math.PI) / 180,
                        })
                      }
                    />
                  </>
                ) : null}
                <div className="grav-card__actions">
                  <button
                    type="button"
                    className={`grav-chip-btn${tankSrcA?.enabled !== false ? ' grav-chip-btn--active' : ''}`}
                    aria-pressed={tankSrcA?.enabled !== false}
                    data-testid="wave-source1"
                    onClick={() =>
                      tankSrcA &&
                      applyCmd({
                        type: 'waveSource',
                        sourceId: tankSrcA.id,
                        enabled: tankSrcA.enabled === false,
                      })
                    }
                  >
                    {t('wave.panel.tank.source1')}
                  </button>
                  {tankSrcB ? (
                    <button
                      type="button"
                      className={`grav-chip-btn${tankSrcB.enabled !== false ? ' grav-chip-btn--active' : ''}`}
                      aria-pressed={tankSrcB.enabled !== false}
                      data-testid="wave-source2"
                      onClick={() =>
                        applyCmd({
                          type: 'waveSource',
                          sourceId: tankSrcB.id,
                          enabled: tankSrcB.enabled === false,
                        })
                      }
                    >
                      {t('wave.panel.tank.source2')}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className={`grav-chip-btn${tankSrcA?.randomPhase ? ' grav-chip-btn--active' : ''}`}
                    aria-pressed={Boolean(tankSrcA?.randomPhase)}
                    data-testid="wave-random-phase"
                    onClick={toggleRandomPhase}
                  >
                    {t('wave.panel.tank.randomPhase')}
                  </button>
                  <button
                    type="button"
                    className="grav-chip-btn"
                    data-testid="wave-pulse"
                    onClick={() =>
                      applyCmd({
                        type: 'wavePulse',
                        xM: (diag?.tank?.sizeM ?? tankSizeM) / 2,
                        yM: (diag?.tank?.sizeM ?? tankSizeM) / 2,
                        amplitude: 0.35,
                        radiusM: 0.12,
                      })
                    }
                  >
                    {t('wave.panel.tank.pulse')}
                  </button>
                </div>
                {advanced ? (
                  <>
                    <label className="field-label" htmlFor="wave-damping">
                      {t('wave.panel.tank.damping')}: {fmt(tankDamping, 3)}
                    </label>
                    <input
                      id="wave-damping"
                      type="range"
                      className="fluid-slider"
                      min={0}
                      max={0.2}
                      step={0.005}
                      value={tankDamping}
                      data-testid="wave-damping"
                      onChange={(event) =>
                        applyCmd({
                          type: 'waveSetting',
                          key: 'damping',
                          value: Number(event.target.value),
                        })
                      }
                    />
                  </>
                ) : null}
              </div>
            </section>
          ) : null}

          {mode === 'string' ? (
            <section className="grav-card fluid-card" data-testid="wave-panel-string">
              <header className="grav-card__head">
                <h2 className="sim-panel__title">{t('wave.panel.string.title')}</h2>
              </header>
              <table className="fluid-table num" data-testid="wave-string-table">
                <tbody>
                  <tr>
                    <th scope="row">{t('wave.panel.string.f1')}</th>
                    <td data-testid="wave-string-f1">{`${fmt(strF1, 2)} Hz`}</td>
                  </tr>
                  <tr>
                    <th scope="row">{t('wave.panel.string.f2')}</th>
                    <td data-testid="wave-string-f2">{`${fmt(strF2, 2)} Hz`}</td>
                  </tr>
                  <tr>
                    <th scope="row">{t('wave.panel.string.measured')}</th>
                    <td data-testid="wave-string-measured">
                      {str?.measuredFrequencyHz ? `${fmt(str.measuredFrequencyHz, 2)} Hz` : '—'}
                    </td>
                  </tr>
                  <tr>
                    <th scope="row">{t('wave.panel.error')}</th>
                    <td data-testid="wave-string-error">
                      {pct(
                        str?.measuredFrequencyHz ? (str.measuredFrequencyHz - strF1) / strF1 : null,
                      )}
                    </td>
                  </tr>
                </tbody>
              </table>
              <div className="fluid-stack">
                <label className="field-label" htmlFor="wave-string-tension">
                  {t('wave.panel.string.tension')}: {fmt(strTension, 0)} N
                </label>
                <input
                  id="wave-string-tension"
                  type="range"
                  className="fluid-slider"
                  min={10}
                  max={400}
                  step={5}
                  value={strTension}
                  data-testid="wave-string-tension"
                  onChange={(event) => {
                    const v = Number(event.target.value);
                    updateDocLive((next) => {
                      if (next.wave?.string)
                        next.wave = { ...next.wave, string: { ...next.wave.string, tensionN: v } };
                    });
                  }}
                />
                <label className="field-label" htmlFor="wave-string-density">
                  {t('wave.panel.string.density')}: {fmt(strDensity, 3)}
                </label>
                <input
                  id="wave-string-density"
                  type="range"
                  className="fluid-slider"
                  min={0.002}
                  max={0.05}
                  step={0.001}
                  value={strDensity}
                  data-testid="wave-string-density"
                  onChange={(event) => {
                    const v = Number(event.target.value);
                    updateDocLive((next) => {
                      if (next.wave?.string)
                        next.wave = {
                          ...next.wave,
                          string: { ...next.wave.string, densityKgM: v },
                        };
                    });
                  }}
                />
                <label className="field-label" htmlFor="wave-string-length">
                  {t('wave.panel.string.length')}: {fmt(strLength, 2)}
                </label>
                <input
                  id="wave-string-length"
                  type="range"
                  className="fluid-slider"
                  min={0.4}
                  max={2}
                  step={0.05}
                  value={strLength}
                  data-testid="wave-string-length"
                  onChange={(event) => {
                    const v = Number(event.target.value);
                    updateDocLive((next) => {
                      if (next.wave?.string)
                        next.wave = { ...next.wave, string: { ...next.wave.string, lengthM: v } };
                    });
                  }}
                />
                <label className="field-label" htmlFor="wave-string-harmonic">
                  {t('wave.panel.string.harmonic')}
                </label>
                <select
                  id="wave-string-harmonic"
                  className="select"
                  value={docState.wave?.string?.harmonic ?? 1}
                  data-testid="wave-string-harmonic"
                  onChange={(event) =>
                    applyCmd({
                      type: 'waveSetting',
                      key: 'harmonic',
                      value: Number(event.target.value),
                    })
                  }
                >
                  {[1, 2, 3, 4, 5, 6].map((n) => (
                    <option key={n} value={n}>
                      {number(n)}
                    </option>
                  ))}
                </select>
                <label className="field-label" htmlFor="wave-string-ends">
                  {t('wave.panel.string.endMode')}
                </label>
                <select
                  id="wave-string-ends"
                  className="select"
                  value={docState.wave?.string?.endMode ?? 'fixed-fixed'}
                  data-testid="wave-string-ends"
                  onChange={(event) => {
                    const modeVal = event.target.value as 'fixed-fixed' | 'fixed-free';
                    updateDocLive((next) => {
                      if (next.wave?.string)
                        next.wave = {
                          ...next.wave,
                          string: { ...next.wave.string, endMode: modeVal },
                        };
                    });
                  }}
                >
                  <option value="fixed-fixed">{t('wave.panel.string.fixedFixed')}</option>
                  <option value="fixed-free">{t('wave.panel.string.fixedFree')}</option>
                </select>
                <div className="grav-card__actions">
                  <button
                    type="button"
                    className="grav-primary-btn"
                    data-testid="wave-string-pluck"
                    onClick={() => applyCmd({ type: 'waveSetting', key: 'pluck', value: 1 })}
                  >
                    {t('wave.panel.string.pluck')}
                  </button>
                </div>
              </div>
              <p className="field-description">{t('wave.panel.string.note')}</p>
            </section>
          ) : null}

          {mode === 'membrane' ? (
            <section className="grav-card fluid-card" data-testid="wave-panel-membrane">
              <header className="grav-card__head">
                <h2 className="sim-panel__title">{t('wave.panel.membrane.title')}</h2>
              </header>
              <table className="fluid-table num">
                <tbody>
                  <tr>
                    <th scope="row">m · n</th>
                    <td>
                      {number(membrane?.modeM ?? docState.wave?.membrane?.modeM ?? 1)} ·{' '}
                      {number(membrane?.modeN ?? docState.wave?.membrane?.modeN ?? 1)}
                    </td>
                  </tr>
                  <tr>
                    <th scope="row">{t('wave.panel.string.measured')}</th>
                    <td>{membrane ? `${fmt(membrane.frequencyHz, 2)} Hz` : '—'}</td>
                  </tr>
                </tbody>
              </table>
              <div className="fluid-stack">
                <label className="field-label" htmlFor="wave-mode-m">
                  m
                </label>
                <input
                  id="wave-mode-m"
                  type="range"
                  className="fluid-slider"
                  min={1}
                  max={5}
                  step={1}
                  value={membrane?.modeM ?? docState.wave?.membrane?.modeM ?? 1}
                  data-testid="wave-mode-m"
                  onChange={(event) =>
                    applyCmd({
                      type: 'waveSetting',
                      key: 'modeM',
                      value: Number(event.target.value),
                    })
                  }
                />
                <label className="field-label" htmlFor="wave-mode-n">
                  n
                </label>
                <input
                  id="wave-mode-n"
                  type="range"
                  className="fluid-slider"
                  min={1}
                  max={5}
                  step={1}
                  value={membrane?.modeN ?? docState.wave?.membrane?.modeN ?? 1}
                  data-testid="wave-mode-n"
                  onChange={(event) =>
                    applyCmd({
                      type: 'waveSetting',
                      key: 'modeN',
                      value: Number(event.target.value),
                    })
                  }
                />
              </div>
              <p className="field-description">{t('wave.panel.membrane.note')}</p>
            </section>
          ) : null}

          {mode === 'optics' ? (
            <>
              {experimentId === 'lens-bench' && lens ? (
                <section className="grav-card fluid-card" data-testid="wave-panel-lens">
                  <header className="grav-card__head">
                    <h2 className="sim-panel__title">{t('wave.panel.optics.lensTitle')}</h2>
                  </header>
                  <p className="field-description num">
                    {t('wave.panel.optics.objectDist', {
                      d: `${fmt(lens.dObjectM * 100, 1)} cm`,
                    })}
                  </p>
                  <table className="fluid-table num" data-testid="wave-lens-table">
                    <tbody>
                      <tr>
                        <th scope="row">{t('wave.panel.optics.focal')}</th>
                        <td>{`${fmt(lens.focalM * 100, 1)} cm`}</td>
                      </tr>
                      <tr>
                        <th scope="row">{t('wave.panel.optics.diMeasured')}</th>
                        <td data-testid="wave-lens-di-measured">
                          {lens.measuredDImageM !== null
                            ? `${fmt(lens.measuredDImageM * 100, 1)} cm`
                            : '—'}
                        </td>
                      </tr>
                      <tr>
                        <th scope="row">{t('wave.panel.optics.diFormula')}</th>
                        <td data-testid="wave-lens-di-formula">
                          {lens.infinite
                            ? t('wave.panel.optics.infinite')
                            : `${fmt(lens.formulaDImageM * 100, 1)} cm`}
                        </td>
                      </tr>
                      <tr>
                        <th scope="row">{t('wave.panel.optics.mMeasured')}</th>
                        <td data-testid="wave-lens-m-measured">{fmt(lens.measuredM, 3)}</td>
                      </tr>
                      <tr>
                        <th scope="row">{t('wave.panel.optics.mFormula')}</th>
                        <td data-testid="wave-lens-m-formula">{fmt(lens.formulaM, 3)}</td>
                      </tr>
                      <tr>
                        <th scope="row">{t('wave.panel.error')}</th>
                        <td data-testid="wave-lens-error">
                          d_i {pct(lens.errorDi)} · m {pct(lens.errorM)}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                  <p className="grav-card__body" data-testid="wave-lens-kind">
                    {lens.infinite
                      ? t('wave.panel.optics.infinite')
                      : lens.virtual
                        ? t('wave.panel.optics.virtual')
                        : t('wave.panel.optics.real')}
                  </p>
                  <div className="fluid-stack">
                    <label className="field-label" htmlFor="wave-lens-x">
                      {t('wave.panel.optics.lensX')}: {fmt(lens.lensX * 100, 1)} cm
                    </label>
                    <input
                      id="wave-lens-x"
                      type="range"
                      className="fluid-slider"
                      min={0.04}
                      max={0.42}
                      step={0.005}
                      value={
                        docState.wave?.optics?.components.find((c) => c.id === lens.lensId)?.xM ??
                        lens.lensX
                      }
                      data-testid="wave-lens-x"
                      onChange={(event) =>
                        applyCmd({
                          type: 'waveOptics',
                          componentId: lens.lensId,
                          xM: Number(event.target.value),
                        })
                      }
                    />
                    <label className="field-label" htmlFor="wave-lens-f">
                      {t('wave.panel.optics.focal')}: {fmt(lens.focalM * 100, 1)} cm
                    </label>
                    <input
                      id="wave-lens-f"
                      type="range"
                      className="fluid-slider"
                      min={0.04}
                      max={0.25}
                      step={0.005}
                      value={lens.focalM}
                      data-testid="wave-lens-f"
                      onChange={(event) =>
                        applyCmd({
                          type: 'waveOptics',
                          componentId: lens.lensId,
                          focalM: Number(event.target.value),
                        })
                      }
                    />
                  </div>
                  <p className="field-description">{t('wave.panel.optics.dragHint')}</p>
                  <p className="field-description">{t('wave.panel.optics.note')}</p>
                </section>
              ) : null}

              {experimentId === 'prism-rainbow' && prism ? (
                <section className="grav-card fluid-card" data-testid="wave-panel-prism">
                  <header className="grav-card__head">
                    <h2 className="sim-panel__title">{t('wave.panel.optics.prismTitle')}</h2>
                  </header>
                  <table className="fluid-table num" data-testid="wave-prism-table">
                    <tbody>
                      <tr>
                        <th scope="row">{t('wave.panel.optics.redDev')}</th>
                        <td data-testid="wave-prism-red">{`${fmt(prism.redDeg, 2)}°`}</td>
                      </tr>
                      <tr>
                        <th scope="row">{t('wave.panel.optics.cauchy')}</th>
                        <td data-testid="wave-prism-cauchy-red">{`${fmt(prism.cauchyRed, 2)}°`}</td>
                      </tr>
                      <tr>
                        <th scope="row">{t('wave.panel.optics.blueDev')}</th>
                        <td data-testid="wave-prism-blue">{`${fmt(prism.blueDeg, 2)}°`}</td>
                      </tr>
                      <tr>
                        <th scope="row">{t('wave.panel.optics.cauchy')}</th>
                        <td data-testid="wave-prism-cauchy-blue">{`${fmt(prism.cauchyBlue, 2)}°`}</td>
                      </tr>
                      <tr>
                        <th scope="row">{t('wave.panel.optics.spread')}</th>
                        <td data-testid="wave-prism-spread">
                          {`${fmt(prism.spreadDeg, 2)}° / ${fmt(prism.cauchySpreadDeg, 2)}°`}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                  <p className="grav-card__body" data-testid="wave-prism-order">
                    {prism.orderOk ? t('wave.panel.optics.orderOk') : t('wave.panel.error')}
                  </p>
                  <p className="field-description">{t('wave.panel.optics.note')}</p>
                </section>
              ) : null}

              {experimentId === 'total-internal-reflection' ? (
                <section className="grav-card fluid-card" data-testid="wave-panel-tir">
                  <header className="grav-card__head">
                    <h2 className="sim-panel__title">{t('wave.panel.optics.tirTitle')}</h2>
                  </header>
                  <table className="fluid-table num" data-testid="wave-tir-table">
                    <tbody>
                      <tr>
                        <th scope="row">{t('wave.panel.optics.thetaC')}</th>
                        <td data-testid="wave-tir-theta-c">{`${fmt((thetaC * 180) / Math.PI, 2)}°`}</td>
                      </tr>
                      <tr>
                        <th scope="row">{t('wave.panel.optics.incidence')}</th>
                        <td data-testid="wave-tir-incidence">
                          {`${fmt((topFaceIncidence * 180) / Math.PI, 2)}°`}
                        </td>
                      </tr>
                      <tr>
                        <th scope="row">{t('wave.panel.optics.angle')}</th>
                        <td>{`${fmt(tirAngle, 1)}°`}</td>
                      </tr>
                    </tbody>
                  </table>
                  <p className="grav-card__body" data-testid="wave-tir-status">
                    {tirActive ? t('wave.panel.optics.tirNow') : t('wave.panel.optics.noTir')}
                  </p>
                  <label className="field-label" htmlFor="wave-laser-angle">
                    {t('wave.panel.optics.angle')}: {fmt(tirAngle, 1)}°
                  </label>
                  <input
                    id="wave-laser-angle"
                    type="range"
                    className="fluid-slider"
                    min={0}
                    max={70}
                    step={1}
                    value={tirAngle}
                    data-testid="wave-laser-angle"
                    onChange={(event) =>
                      applyCmd({
                        type: 'waveOptics',
                        componentId: 'laser',
                        angleDeg: Number(event.target.value),
                      })
                    }
                  />
                  <p className="field-description">{t('wave.panel.optics.tirNote')}</p>
                </section>
              ) : null}

              {experimentId === 'laser-maze' ? (
                <section className="grav-card fluid-card" data-testid="wave-panel-laser-maze">
                  <header className="grav-card__head">
                    <h2 className="sim-panel__title">{t('wave.panel.laserMaze.title')}</h2>
                  </header>
                  <table className="fluid-table num">
                    <tbody>
                      <tr>
                        <th scope="row">{t('wave.panel.laserMaze.hits')}</th>
                        <td data-testid="wave-maze-hits">{number(screenHits)}</td>
                      </tr>
                      <tr>
                        <th scope="row">{t('wave.panel.laserMaze.shutter')}</th>
                        <td data-testid="wave-maze-shutter">{shutterEnabled ? '✓' : '—'}</td>
                      </tr>
                      <tr>
                        <th scope="row">{t('wave.panel.laserMaze.laser')}</th>
                        <td data-testid="wave-maze-laser">{laserEnabled ? '✓' : '—'}</td>
                      </tr>
                    </tbody>
                  </table>
                  <p className="field-description">{t('wave.panel.laserMaze.note')}</p>
                </section>
              ) : null}

              {(experimentId === 'lens-bench' ||
                experimentId === 'prism-rainbow' ||
                experimentId === 'total-internal-reflection') &&
              !(experimentId === 'lens-bench' && lens) &&
              !(experimentId === 'prism-rainbow' && prism) ? (
                <section className="grav-card fluid-card" data-testid="wave-panel-optics">
                  <p className="field-description">
                    {t('wave.panel.optics.screenHits')}: {number(screenHits)}
                  </p>
                </section>
              ) : null}

              <section className="grav-card fluid-card" data-testid="wave-panel-optics-controls">
                <header className="grav-card__head">
                  <h2 className="sim-panel__title">{t('wave.panel.predictTitle')}</h2>
                </header>
                {hasLaserComp &&
                experimentId !== 'lens-bench' &&
                experimentId !== 'total-internal-reflection' ? (
                  <>
                    <label className="field-label" htmlFor="wave-laser-angle-2">
                      {t('wave.panel.optics.angle')}:{' '}
                      {fmt(
                        selectedLaser?.angleDeg ??
                          docState.wave?.optics?.components.find((c) => c.kind === 'laser')
                            ?.angleDeg ??
                          0,
                        1,
                      )}
                      °
                    </label>
                    <input
                      id="wave-laser-angle-2"
                      type="range"
                      className="fluid-slider"
                      min={-45}
                      max={45}
                      step={1}
                      value={
                        selectedLaser?.angleDeg ??
                        docState.wave?.optics?.components.find((c) => c.kind === 'laser')
                          ?.angleDeg ??
                        0
                      }
                      data-testid="wave-laser-angle-2"
                      onChange={(event) => {
                        const comp = docState.wave?.optics?.components.find(
                          (c) => c.kind === 'laser',
                        );
                        if (comp)
                          applyCmd({
                            type: 'waveOptics',
                            componentId: comp.id,
                            angleDeg: Number(event.target.value),
                          });
                      }}
                    />
                  </>
                ) : null}
                {hasLaserComp ? (
                  <>
                    <label className="field-label" htmlFor="wave-wavelength">
                      {t('wave.panel.optics.wavelength')}:{' '}
                      {number(
                        selectedLaser?.wavelengthNm ?? docState.wave?.optics?.wavelengthNm ?? 532,
                      )}
                    </label>
                    <input
                      id="wave-wavelength"
                      type="range"
                      className="fluid-slider"
                      min={400}
                      max={700}
                      step={5}
                      value={
                        selectedLaser?.wavelengthNm ?? docState.wave?.optics?.wavelengthNm ?? 532
                      }
                      data-testid="wave-wavelength"
                      onChange={(event) => {
                        const comp = docState.wave?.optics?.components.find(
                          (c) => c.kind === 'laser',
                        );
                        if (comp)
                          applyCmd({
                            type: 'waveOptics',
                            componentId: comp.id,
                            wavelengthNm: Number(event.target.value),
                          });
                      }}
                    />
                  </>
                ) : null}
                <label className="field-label" htmlFor="wave-ray-count">
                  {t('wave.panel.optics.rayCount')}:{' '}
                  {number(docState.wave?.optics?.rayCount ?? WAVES_CONFIG.optics.defaultRayCount)}
                </label>
                <input
                  id="wave-ray-count"
                  type="range"
                  className="fluid-slider"
                  min={5}
                  max={81}
                  step={4}
                  value={docState.wave?.optics?.rayCount ?? WAVES_CONFIG.optics.defaultRayCount}
                  data-testid="wave-ray-count"
                  onChange={(event) => {
                    const v = Number(event.target.value);
                    updateDocLive((next) => {
                      if (next.wave?.optics)
                        next.wave = {
                          ...next.wave,
                          optics: {
                            ...next.wave.optics,
                            rayCount: v,
                            components: next.wave.optics.components.map((c) =>
                              c.kind === 'source' ? { ...c, rayCount: v } : c,
                            ),
                          },
                        };
                    });
                  }}
                />
                <div className="grav-card__actions">
                  <button
                    type="button"
                    className={`grav-chip-btn${docState.wave?.optics?.fresnelSplit ? ' grav-chip-btn--active' : ''}`}
                    aria-pressed={Boolean(docState.wave?.optics?.fresnelSplit)}
                    data-testid="wave-fresnel"
                    onClick={() =>
                      applyCmd({
                        type: 'waveSetting',
                        key: 'fresnelSplit',
                        value: !docState.wave?.optics?.fresnelSplit,
                      })
                    }
                  >
                    {t('wave.panel.optics.fresnel')}
                  </button>
                </div>
                <p className="field-description num" data-testid="wave-optics-hits">
                  {t('wave.panel.optics.screenHits')}: {number(screenHits)} ·{' '}
                  {t('wave.panel.optics.pruned', {
                    count: number(diag?.optics?.prunedCount ?? 0),
                  })}
                </p>
                <p className="field-description">{t('wave.caption.optics')}</p>
              </section>
            </>
          ) : null}

          {mode === 'sound' ? (
            <>
              {experimentId === 'doppler-passby' ? (
                <section className="grav-card fluid-card" data-testid="wave-panel-doppler">
                  <header className="grav-card__head">
                    <h2 className="sim-panel__title">{t('wave.panel.sound.dopplerTitle')}</h2>
                  </header>
                  <table className="fluid-table num" data-testid="wave-doppler-table">
                    <tbody>
                      <tr>
                        <th scope="row">{t('wave.panel.sound.fObs')}</th>
                        <td data-testid="wave-doppler-observed">
                          {snd ? `${fmt(snd.observedHz, 1)} Hz` : '—'}
                        </td>
                      </tr>
                      <tr>
                        <th scope="row">{t('wave.panel.sound.fFormula')}</th>
                        <td data-testid="wave-doppler-formula">{`${fmt(soundFormula, 1)} Hz`}</td>
                      </tr>
                      <tr>
                        <th scope="row">{t('wave.panel.error')}</th>
                        <td data-testid="wave-doppler-error">
                          {snd && soundFormula > 0
                            ? pct((snd.observedHz - soundFormula) / soundFormula)
                            : '—'}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                  {snd?.shock ? (
                    <p className="grav-card__err">{t('wave.panel.sound.shock')}</p>
                  ) : null}
                  <div className="fluid-stack">
                    <label className="field-label" htmlFor="wave-doppler-speed">
                      {t('wave.panel.sound.speed')}: {fmt(snd?.sourceSpeedMps ?? 0, 1)}
                    </label>
                    <input
                      id="wave-doppler-speed"
                      type="range"
                      className="fluid-slider"
                      min={-100}
                      max={200}
                      step={1}
                      value={snd?.sourceSpeedMps ?? 0}
                      data-testid="wave-doppler-speed"
                      onChange={(event) =>
                        applyCmd({
                          type: 'waveSetting',
                          key: 'waveSourceSpeed',
                          value: Number(event.target.value),
                        })
                      }
                    />
                    <label className="field-label" htmlFor="wave-doppler-obs">
                      {t('wave.panel.sound.observerSpeed')}: {fmt(snd?.observerSpeedMps ?? 0, 1)}
                    </label>
                    <input
                      id="wave-doppler-obs"
                      type="range"
                      className="fluid-slider"
                      min={-60}
                      max={60}
                      step={1}
                      value={snd?.observerSpeedMps ?? 0}
                      data-testid="wave-doppler-obs"
                      onChange={(event) =>
                        applyCmd({
                          type: 'waveSetting',
                          key: 'waveObserverSpeed',
                          value: Number(event.target.value),
                        })
                      }
                    />
                  </div>
                </section>
              ) : null}

              {experimentId === 'beats-resonance' ? (
                <>
                  <section className="grav-card fluid-card" data-testid="wave-panel-beats">
                    <header className="grav-card__head">
                      <h2 className="sim-panel__title">{t('wave.panel.sound.beatsTitle')}</h2>
                    </header>
                    <table className="fluid-table num" data-testid="wave-beats-table">
                      <tbody>
                        <tr>
                          <th scope="row">{t('wave.panel.sound.beatHz')}</th>
                          <td data-testid="wave-beats-hz">
                            {snd ? `${fmt(snd.beatHz, 2)} Hz` : '—'}
                          </td>
                        </tr>
                        <tr>
                          <th scope="row">{t('wave.panel.sound.secondFreq')}</th>
                          <td>{number(docState.wave?.sound?.secondFrequencyHz ?? 444)} Hz</td>
                        </tr>
                        <tr>
                          <th scope="row">{t('wave.panel.sound.beatFormula')}</th>
                          <td>{snd && snd.beatHz > 0 ? `${fmt(1 / snd.beatHz, 3)} s` : '—'}</td>
                        </tr>
                      </tbody>
                    </table>
                    <div className="fluid-stack">
                      <label className="field-label" htmlFor="wave-beat-f2">
                        {t('wave.panel.sound.secondFreq')}:{' '}
                        {number(docState.wave?.sound?.secondFrequencyHz ?? 444)} Hz
                      </label>
                      <input
                        id="wave-beat-f2"
                        type="range"
                        className="fluid-slider"
                        min={430}
                        max={460}
                        step={1}
                        value={docState.wave?.sound?.secondFrequencyHz ?? 444}
                        data-testid="wave-beat-f2"
                        onChange={(event) =>
                          applyCmd({
                            type: 'waveSetting',
                            key: 'soundSecondFrequency',
                            value: Number(event.target.value),
                          })
                        }
                      />
                    </div>
                  </section>
                  <section className="grav-card fluid-card" data-testid="wave-panel-resonance">
                    <header className="grav-card__head">
                      <h2 className="sim-panel__title">{t('wave.panel.sound.resonanceTitle')}</h2>
                    </header>
                    <table className="fluid-table num" data-testid="wave-resonance-table">
                      <tbody>
                        <tr>
                          <th scope="row">{t('wave.panel.sound.tubeLength')}</th>
                          <td data-testid="wave-tube-length">
                            {snd ? `${fmt(snd.tubeLengthM, 4)} m` : '—'}
                          </td>
                        </tr>
                        <tr>
                          <th scope="row">{t('wave.panel.sound.resLength')}</th>
                          <td data-testid="wave-resonance-length">
                            {snd ? `${fmt(snd.resonanceLengthM, 4)} m` : '—'}
                          </td>
                        </tr>
                        <tr>
                          <th scope="row">{t('wave.panel.sound.gain')}</th>
                          <td data-testid="wave-resonance-gain">
                            {snd ? fmt(snd.resonanceGain, 3) : '—'}
                          </td>
                        </tr>
                      </tbody>
                    </table>
                    <label className="field-label" htmlFor="wave-tube-length">
                      {t('wave.panel.sound.tubeLength')}: {snd ? fmt(snd.tubeLengthM, 4) : '—'} m
                    </label>
                    <input
                      id="wave-tube-length"
                      type="range"
                      className="fluid-slider"
                      min={0.05}
                      max={0.6}
                      step={0.005}
                      value={docState.wave?.sound?.tubeLengthM ?? 0.1951}
                      data-testid="wave-tube-length-slider"
                      onChange={(event) =>
                        applyCmd({
                          type: 'waveSetting',
                          key: 'tubeLengthM',
                          value: Number(event.target.value),
                        })
                      }
                    />
                    <p className="field-description">{t('wave.panel.sound.beatsNote')}</p>
                  </section>
                </>
              ) : null}

              <section className="grav-card fluid-card" data-testid="wave-panel-sound">
                <header className="grav-card__head">
                  <h2 className="sim-panel__title">{t('wave.panel.sound.audioOn')}</h2>
                </header>
                <div className="fluid-stack">
                  <label className="field-label" htmlFor="wave-sound-freq">
                    {t('wave.panel.tank.freq')}: {number(docState.wave?.sound?.frequencyHz ?? 440)}{' '}
                    Hz
                  </label>
                  <input
                    id="wave-sound-freq"
                    type="range"
                    className="fluid-slider"
                    min={100}
                    max={1200}
                    step={10}
                    value={docState.wave?.sound?.frequencyHz ?? 440}
                    data-testid="wave-sound-freq"
                    onChange={(event) =>
                      applyCmd({
                        type: 'waveSetting',
                        key: 'soundFrequency',
                        value: Number(event.target.value),
                      })
                    }
                  />
                  <label className="field-label" htmlFor="wave-sound-temp">
                    {t('wave.panel.sound.temp')}: {number(docState.wave?.sound?.temperatureC ?? 20)}{' '}
                    °C
                  </label>
                  <input
                    id="wave-sound-temp"
                    type="range"
                    className="fluid-slider"
                    min={-10}
                    max={40}
                    step={1}
                    value={docState.wave?.sound?.temperatureC ?? 20}
                    data-testid="wave-sound-temp"
                    onChange={(event) =>
                      applyCmd({
                        type: 'waveSetting',
                        key: 'temperatureC',
                        value: Number(event.target.value),
                      })
                    }
                  />
                  <label className="field-label" htmlFor="wave-sound-waveform">
                    Waveform
                  </label>
                  <select
                    id="wave-sound-waveform"
                    className="select"
                    value={docState.wave?.sound?.waveform ?? 'sine'}
                    data-testid="wave-sound-waveform"
                    onChange={(event) => {
                      const wf = event.target.value as 'sine' | 'square' | 'sawtooth';
                      updateDocLive((next) => {
                        if (next.wave?.sound)
                          next.wave = { ...next.wave, sound: { ...next.wave.sound, waveform: wf } };
                      });
                    }}
                  >
                    <option value="sine">sine</option>
                    <option value="square">square</option>
                    <option value="sawtooth">sawtooth</option>
                  </select>
                  <div className="grav-card__actions">
                    <button
                      type="button"
                      className={`grav-primary-btn${audioOn ? ' grav-chip-btn--active' : ''}`}
                      data-testid="wave-audio-toggle"
                      onClick={toggleAudio}
                    >
                      {audioOn ? t('wave.panel.sound.audioOn') : t('wave.panel.sound.audioOff')}
                    </button>
                  </div>
                  {audioError ? (
                    <p className="grav-card__err" role="alert">
                      {audioError}
                    </p>
                  ) : null}
                  <p className="field-description num">
                    {t('wave.panel.sound.audioNote', {
                      gain: number(WAVES_CONFIG.soundDefaults.gainGuard * 100),
                    })}
                  </p>
                  <p className="field-description">{t('wave.inspector.soundNote')}</p>
                </div>
              </section>
            </>
          ) : null}

          <section className="grav-card fluid-card" data-testid="wave-inspector-card">
            <header className="grav-card__head">
              <h2 className="sim-panel__title">{t('wave.inspector.modelVsReal')}</h2>
            </header>
            <p className="field-description">{t('wave.inspector.scalarNote')}</p>
            <p className="field-description">{t('wave.inspector.geometricNote')}</p>
            <p className="field-description">{t('wave.inspector.dispersionNote')}</p>
            <p className="field-description">{t('wave.inspector.cflNote')}</p>
            <p className="field-description num">
              {t('wave.inspector.audioGuard')}: ≤{' '}
              {number(WAVES_CONFIG.soundDefaults.gainGuard * 100)}% ·{' '}
              {t('wave.inspector.strobeGuard')}: {number(WAVES_CONFIG.render.strobeMaxHz)} Hz
            </p>
            <div className="grav-section" data-testid="wave-polarization-panel">
              <h3 className="grav-section__title">{t('wave.polarization.title')}</h3>
              <label className="sim-field">
                <span className="field-label num">
                  {t('wave.polarization.angle')}: {number(polarAngleDeg)}°
                </span>
                <input
                  type="range"
                  min={0}
                  max={90}
                  step={1}
                  value={polarAngleDeg}
                  data-testid="wave-polarization-angle"
                  onChange={(event) => setPolarAngleDeg(Number(event.target.value))}
                />
              </label>
              <div
                className="wave-polarization-track"
                role="meter"
                aria-valuemin={0}
                aria-valuemax={1}
                aria-valuenow={malusIntensity(1, (polarAngleDeg * Math.PI) / 180)}
                aria-label={t('wave.polarization.title')}
                data-testid="wave-polarization-meter"
              >
                <span
                  className="wave-polarization-fill"
                  style={{
                    width: `${(malusIntensity(1, (polarAngleDeg * Math.PI) / 180) * 100).toFixed(1)}%`,
                  }}
                />
              </div>
              <p className="field-description num" data-testid="wave-polarization-intensity">
                {t('wave.polarization.intensity', {
                  value: number(malusIntensity(1, (polarAngleDeg * Math.PI) / 180) * 100, {
                    maximumFractionDigits: 1,
                  }),
                })}
              </p>
              <p className="field-description">{t('wave.polarization.note')}</p>
            </div>
          </section>
        </aside>
      ) : (
        <LabPanelTab
          label={t('lab.scenes')}
          side="start"
          testId="lab-tab-waves-left"
          onOpen={() => setLeftOpen(true)}
        />
      )}

      {mode === 'ripple' ? (
        <>
          {toolsOpen ? (
            <div
              className="wave-view-bar glass lab-panel-open"
              data-testid="wave-view-bar"
              role="group"
              aria-label={t('wave.color.label')}
            >
              {COLOR_MODES.map((m) => (
                <button
                  key={m}
                  type="button"
                  className={`grav-chip-btn${colorMode === m ? ' grav-chip-btn--active' : ''}`}
                  aria-pressed={colorMode === m}
                  data-testid={`wave-color-${m}`}
                  onClick={() => setColorMode(m)}
                >
                  {t(`wave.color.${m}` as TranslationKey)}
                </button>
              ))}
              <button
                type="button"
                className={`grav-chip-btn${colorBlindSafe ? ' grav-chip-btn--active' : ''}`}
                aria-pressed={colorBlindSafe}
                data-testid="wave-colourblind"
                onClick={() => setColorBlindSafe((v) => !v)}
              >
                {t('wave.legend.colorBlind')}
              </button>
            </div>
          ) : null}
          <div className="wave-legend glass" data-testid="wave-legend">
            <span className="fluid-legend__title">{legendTitle}</span>
            <div
              className="fluid-legend__bar"
              style={{
                background: `linear-gradient(to right, ${legendStops
                  .map((s) => `rgb(${s.rgb[0]},${s.rgb[1]},${s.rgb[2]})`)
                  .join(',')})`,
              }}
            />
            <div className="fluid-legend__scale num" style={{ direction: 'ltr' }}>
              <span>−</span>
              <span>0</span>
              <span>+</span>
            </div>
          </div>
        </>
      ) : null}

      <section
        className={`time-cluster grav-time-cluster fluid-time-cluster glass${paused ? ' time-cluster--paused' : ''}`}
        aria-label={t('wave.time.play')}
        data-testid="wave-time-cluster"
      >
        <div className="time-cluster__row">
          <button
            type="button"
            className="icon-btn icon-btn--primary"
            aria-label={paused ? t('wave.time.play') : t('wave.time.pause')}
            data-testid="wave-play-pause"
            onClick={togglePlay}
          >
            {paused ? '▶' : '❚❚'}
          </button>
          <label className="grav-speed-select">
            <span className="field-label">{t('wave.time.speed')}</span>
            <select
              className="select"
              value={speed}
              data-testid="wave-speed"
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
            aria-label={t('wave.tool.reset')}
            data-testid="wave-reset"
            onClick={resetScene}
          >
            ⟲
          </button>
          <output className="time-cluster__clock num" data-testid="wave-clock">
            {t('wave.time.clock', {
              time: `${number(diag?.timeSec ?? 0, { maximumFractionDigits: 2 })} s`,
            })}
          </output>
        </div>
      </section>

      {toolsOpen ? (
        <div
          className="grav-dock wave-dock glass lab-panel-open"
          data-testid="wave-dock"
          role="toolbar"
          aria-label={t('wave.lab')}
        >
          <LabPanelCollapse
            label={t('common.close')}
            testId="lab-collapse-waves-tools"
            onClose={() => setToolsOpen(false)}
          />
          <div className="mech-dock__row">
            <button
              type="button"
              className="icon-btn"
              aria-label={t('wave.time.rewind')}
              data-testid="wave-rewind"
              onClick={rewind}
            >
              ⟲
            </button>
            <button
              type="button"
              className="icon-btn"
              aria-label={t('wave.time.step')}
              data-testid="wave-step"
              onClick={stepOnce}
            >
              ▸
            </button>
            <button
              type="button"
              className="mech-tool-btn"
              data-testid="wave-presets-dock"
              onClick={() => {
                setFailedFile(null);
                setPresetsOpen(true);
              }}
            >
              {t('wave.tool.presets')}
            </button>
            <button
              type="button"
              className="mech-tool-btn"
              data-testid="wave-guided-dock"
              onClick={startGuided}
            >
              {t('wave.tool.guided')}
            </button>
            {mode === 'string' ? (
              <button
                type="button"
                className="mech-tool-btn"
                data-testid="wave-tool-pluck"
                onClick={() => applyCmd({ type: 'waveSetting', key: 'pluck', value: 1 })}
              >
                {t('wave.tool.pluck')}
              </button>
            ) : null}
            {mode === 'ripple' ? (
              <button
                type="button"
                className="mech-tool-btn"
                data-testid="wave-tool-pulse"
                onClick={() =>
                  applyCmd({
                    type: 'wavePulse',
                    xM: (diag?.tank?.sizeM ?? tankSizeM) / 2,
                    yM: (diag?.tank?.sizeM ?? tankSizeM) / 2,
                    amplitude: 0.35,
                    radiusM: 0.12,
                  })
                }
              >
                {t('wave.tool.pulse')}
              </button>
            ) : null}
            {mode === 'optics' ? (
              <button
                type="button"
                className={`mech-tool-btn${showProtractor ? ' mech-tool-btn--active' : ''}`}
                aria-pressed={showProtractor}
                data-testid="wave-tool-protractor"
                onClick={() => setShowProtractor((v) => !v)}
              >
                {t('wave.tool.protractor')}
              </button>
            ) : null}
            {mode === 'sound' ? (
              <button
                type="button"
                className={`mech-tool-btn${audioOn ? ' mech-tool-btn--active' : ''}`}
                aria-pressed={audioOn}
                data-testid="wave-tool-audio"
                onClick={toggleAudio}
              >
                {audioOn ? t('wave.panel.sound.audioOn') : t('wave.panel.sound.audioOff')}
              </button>
            ) : null}
            <button
              type="button"
              className={`mech-tool-btn${advanced ? ' mech-tool-btn--active' : ''}`}
              aria-pressed={advanced}
              data-testid="wave-advanced-toggle"
              onClick={() => setAdvanced((v) => !v)}
            >
              {t('wave.tool.advanced')}
            </button>
            <button
              type="button"
              className="mech-tool-btn"
              data-testid="wave-csv"
              onClick={exportCsv}
            >
              {t('wave.tool.csv')}
            </button>
          </div>
          <p className="field-description wave-dock__hint">
            {mode === 'ripple'
              ? t('wave.caption.tank')
              : mode === 'optics'
                ? t('wave.caption.optics')
                : mode === 'sound'
                  ? t('wave.inspector.soundNote')
                  : t('wave.inspector.scalarNote')}
          </p>
        </div>
      ) : (
        <LabPanelTab
          label={t('lab.tools')}
          side="startBottom"
          testId="lab-tab-waves-tools"
          onOpen={() => setToolsOpen(true)}
        />
      )}

      <Dialog
        open={presetsOpen}
        title={t('wave.presets.title')}
        onClose={() => setPresetsOpen(false)}
        size="lg"
        closeLabel={labels.closeLabel}
        closeTooltip={labels.closeTooltip}
      >
        <p className="field-description num">
          {t('wave.presets.count', { count: number(WAVE_EXPERIMENTS.length) })}
        </p>
        <div className="grav-preset-grid" data-testid="wave-preset-dialog">
          {WAVE_EXPERIMENTS.map((entry) => (
            <button
              key={entry.file}
              type="button"
              className="grav-preset-card glass"
              data-preset-id={entry.id}
              data-testid={`wave-preset-${entry.id}`}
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
            data-testid="wave-preset-guided"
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

      <MissionOverlay lab="waves" />

      <span className="sr-only" data-testid="wave-ready">
        {ready ? 'true' : 'false'}
      </span>
      <span className="sr-only" data-testid="wave-mode">
        {mode}
      </span>
      <span className="sr-only" data-testid="wave-step-index">
        {number(diag?.stepIndex ?? 0)}
      </span>
      <span className="sr-only" data-testid="wave-time">
        {(diag?.timeSec ?? 0).toFixed(6)}
      </span>
      <span className="sr-only" data-testid="wave-preset">
        {experimentId}
      </span>
      <span className="sr-only" data-testid="wave-guided-step-value">
        {number(guidedStep)}
      </span>
      <span className="sr-only" data-testid="wave-fringe-spacing">
        {readFringe ? readFringe.spacingM.toFixed(4) : ''}
      </span>
      <span className="sr-only" data-testid="wave-audio-state">
        {audioOn ? 'on' : muted ? 'muted' : 'off'}
      </span>
    </div>
  );
}
