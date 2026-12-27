import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { FLUIDS_CONFIG, type FluidColorMap } from '../config/fluids';
import { guessInitialTier, type QualityTier } from '../config/quality';
import { SIM_CONFIG } from '../config/sim';
import { Button, Dialog, useDialogLabels } from '../design/components';
import { isDarkSystemPreference, resolveTheme } from '../design/themes';
import { useI18n, type TranslationKey } from '../i18n';
import { mapFluids } from '../missions/lab-mappers';
import { startMissionForLab } from '../missions/loader';
import { toTierProbe, type Capabilities } from '../platform/capabilities';
import { SimulationClient } from '../sim/client';
import { applyCommand as applySimCommand, type SimCommand } from '../sim/commands';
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
  buildFluidProbeCsv,
  damFrontX,
  densityLabel,
  experimentIdOf,
  FLUID_EXPERIMENTS,
  flowAcrossSection,
  jetStats,
  mapForMode,
  predictedDraft,
  probeSph,
  tankDimsOf,
  tankSpacingOf,
  waveCelerity,
  type FluidProbeRow,
} from './fluids/helpers';
import { drawFluidScene, fitFluidTank, type ProbeMarker } from './fluids/render';
import { LabPanelCollapse, LabPanelTab } from './LabPanelTab';
import { MissionOverlay } from './MissionOverlay';
import { readScreenshotParams } from './screenshot-mode';
import type { FluidDiagnostics } from '../sim/fluids/solver';
import type { SceneDocument } from '../sim/ir';

const PRESET_URLS = import.meta.glob('../content/fluids/*.physia.json', {
  query: '?url',
  import: 'default',
  eager: true,
}) as Record<string, string>;

const MATERIAL_OPTIONS: readonly {
  readonly id: string;
  readonly density: number;
  readonly color: string;
}[] = [
  { id: 'cork', density: 240, color: '#E7C9A9' },
  { id: 'wood', density: 600, color: '#B45309' },
  { id: 'ice', density: 917, color: '#BAE6FD' },
  { id: 'plastic', density: 950, color: '#F472B6' },
  { id: 'aluminium', density: 2700, color: '#CBD5E1' },
  { id: 'steel', density: 7800, color: '#64748B' },
];

const SCREENSHOT_FILES: Readonly<Record<string, string | null>> = {
  'fluid-tank': '01-float-or-sink.physia.json',
  'fluid-pool': '07-wave-pool.physia.json',
  'fluid-venturi': '04-bernoulli-venturi.physia.json',
  'fluid-guide': null,
};

const SCREENSHOT_STEPS: Readonly<Record<string, number>> = {
  'fluid-tank': 230,
  'fluid-pool': 360,
  'fluid-venturi': 140,
  'fluid-guide': 0,
};

const SPEED_OPTIONS = [0.1, 0.25, 0.5, 1, 2] as const;

const VISUAL_MODES: readonly FluidColorMap[] = FLUIDS_CONFIG.render.colorMaps;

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
    id: 'fluids-guided-first-pour',
    name: 'Guided first pour',
    createdAt: '2026-01-01T00:00:00.000Z',
    modifiedAt: '2026-01-01T00:00:00.000Z',
    lab: 'fluids',
    environment: {
      gravity: [0, -9.81, 0],
      airDensity: 1.225,
      dtHz: 120,
      integrator: 'semi-implicit-euler',
      seed: 611,
      timeScaleDefault: 1,
    },
    fluid: {
      mode: 'sph',
      tank: {
        widthM: 0.9,
        heightM: 0.75,
        initialFillM: 0.05,
        spacingM: 0.06,
        c0: 18,
        alpha: 0.25,
        xsph: 0.03,
      },
      emitters: [
        {
          id: 'spout',
          xM: 0.45,
          yM: 0.68,
          vxMps: 0,
          vyMps: -0.75,
          ratePerSec: 320,
          spreadDeg: 8,
          dye: 0.08,
          enabled: false,
          color: '#0EA5E9',
        },
      ],
      maxParticles: 2000,
      maxSubsteps: 8,
    },
    entities: [],
    constraints: [],
    probes: [],
    camera: { target: [0.45, 0.4, 0], distance: 3, azimuth: 0, polar: 1.2 },
    groups: [],
    logic: [],
    wires: [],
    meta: {
      description:
        'Guided first pour: pour water, predict wood vs steel from densities, drop both and check Archimedes.',
      tags: ['fluids', 'guided'],
      preset: {
        id: 'guided',
        source:
          'Guided first pour using the same WCSPH tank solver and Archimedes density rule as experiment 1; wood 600 kg/m3 (60% draft), steel 7800 kg/m3 (sinks).',
        epoch: 'tank-scale idealised',
        lengthScale: '1 world unit = 1 m',
        timeScale: '1 s sim = 1 s real at 1× (slow motion available)',
        massScale: 'kg (SI)',
        notesFa:
          'نخستین ریزش راهنما: آب را بریز، چوب و فولاد را از روی چگالی پیش‌بینی کن، رها کن و ارشمیدس را بسنج. SPH مدل ذرات درشت است نه مولکول.',
        notesEn:
          'Guided first pour: pour water, predict wood and steel from density, drop them and check Archimedes. SPH particles are coarse numerical packets, not molecules.',
      },
    },
  };
}

function sampleEtaGrid(
  eta: Float32Array,
  gridSize: number,
  sizeM: number,
  x: number,
  z: number,
): number {
  const dx = sizeM / gridSize;
  const gx = Math.max(0, Math.min(gridSize - 1.001, x / dx));
  const gz = Math.max(0, Math.min(gridSize - 1.001, z / dx));
  const ix = Math.floor(gx);
  const iz = Math.floor(gz);
  const fx = gx - ix;
  const fz = gz - iz;
  const ix1 = Math.min(gridSize - 1, ix + 1);
  const iz1 = Math.min(gridSize - 1, iz + 1);
  const e00 = eta[iz * gridSize + ix] ?? 0;
  const e10 = eta[iz * gridSize + ix1] ?? 0;
  const e01 = eta[iz1 * gridSize + ix] ?? 0;
  const e11 = eta[iz1 * gridSize + ix1] ?? 0;
  return (e00 * (1 - fx) + e10 * fx) * (1 - fz) + (e01 * (1 - fx) + e11 * fx) * fz;
}

function levelsFromParticles(diag: FluidDiagnostics | null, x0: number, x1: number): number {
  const sph = diag?.sph;
  if (!sph) return 0;
  let top = 0;
  for (let k = 0; k + sph.particleStride - 1 < sph.particles.length; k += sph.particleStride) {
    const x = sph.particles[k] ?? 0;
    if (x < x0 || x > x1) continue;
    const y = sph.particles[k + 1] ?? 0;
    if (y > top) top = y;
  }
  return top;
}

function makeProbeMarker(id: string, xM: number, yM: number): ProbeMarker {
  return { id, xM, yM };
}

interface PredictionState {
  readonly material: string;
  readonly choice: 'float' | 'sink';
}

export function FluidsLab({ capabilities }: { readonly capabilities: Capabilities }) {
  void capabilities;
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
  const presetQuery = useMemo(() => {
    if (typeof window === 'undefined') return null;
    return new URLSearchParams(window.location.search).get('preset');
  }, []);
  const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(() =>
    isDarkSystemPreference(),
  );
  const effectiveTheme = resolveTheme(settings.theme, systemPrefersDark);
  const reducedMotion = settings.reducedMotion || (capabilities.prefersReducedMotion ?? false);
  const initialTier: QualityTier = useMemo(() => {
    if (screenshot.tier) return screenshot.tier;
    if (settings.quality !== 'auto') return settings.quality;
    return guessInitialTier(toTierProbe(capabilities)) ?? 'low';
  }, [screenshot.tier, settings.quality, capabilities]);
  const tierRef = useRef<QualityTier>(initialTier);
  tierRef.current = initialTier;
  const themeRef = useRef(effectiveTheme);
  themeRef.current = effectiveTheme;
  const tRef = useRef(t);
  tRef.current = t;

  const [docState, setDocState] = useState<SceneDocument>(() => buildGuidedScene());
  const docRef = useRef(docState);
  docRef.current = docState;
  const baseDocRef = useRef<SceneDocument>(docState);
  const [diag, setDiag] = useState<FluidDiagnostics | null>(null);
  const diagRef = useRef<FluidDiagnostics | null>(null);
  const [ready, setReady] = useState(false);
  const [paused, setPaused] = useState(true);
  const pausedRef = useRef(true);
  const [speed, setSpeed] = useState<number>(1);
  const speedRef = useRef(1);
  const [tick, setTick] = useState(0);
  const tickRef = useRef(0);
  const [visualMode, setVisualMode] = useState<FluidColorMap>('realistic');
  const visualModeRef = useRef<FluidColorMap>('realistic');
  visualModeRef.current = visualMode;
  const [colorBlindSafe, setColorBlindSafe] = useState<boolean>(false);
  const colorBlindRef = useRef(false);
  colorBlindRef.current = colorBlindSafe || settings.colorBlindPalette;
  const [presetsOpen, setPresetsOpen] = useState(false);
  const [leftOpen, setLeftOpen] = useLabPanelState('fluids', 'left');
  const [inspectorOpen, setInspectorOpen] = useLabPanelState('fluids', 'inspector');
  const [toolsOpen, setToolsOpen] = useLabPanelState('fluids', 'tools');
  const [presetLoading, setPresetLoading] = useState(false);
  const [presetError, setPresetError] = useState<string | null>(null);
  const [failedFile, setFailedFile] = useState<string | null>(null);
  const [workerError, setWorkerError] = useState<string | null>(null);
  const [selectedMaterial, setSelectedMaterial] = useState<string>('wood');
  const [prediction, setPrediction] = useState<PredictionState | null>(null);
  const [activeTool, setActiveTool] = useState<'probe' | 'flow' | null>(null);
  const activeToolRef = useRef<'probe' | 'flow' | null>(null);
  activeToolRef.current = activeTool;
  const [probe, setProbe] = useState<{ x: number; y: number }>({ x: 0.45, y: 0.25 });
  const probeRef = useRef(probe);
  probeRef.current = probe;
  const [flowX, setFlowX] = useState<number | null>(null);
  const flowXRef = useRef<number | null>(null);
  flowXRef.current = flowX;
  const [pinned, setPinned] = useState<readonly ProbeMarker[]>([]);
  const [guidedOn, setGuidedOn] = useState(true);
  const guidedOnRef = useRef(true);
  const [guidedStep, setGuidedStep] = useState(0);
  const guidedStepRef = useRef(0);
  const [guidedDone, setGuidedDone] = useState(false);
  const [guidedVerified, setGuidedVerified] = useState(false);
  const [guidedMessage, setGuidedMessage] = useState<string | null>(null);
  const [guidedChoice, setGuidedChoice] = useState<{
    wood?: 'float' | 'sink';
    steel?: 'float' | 'sink';
  }>({});
  const guidedChoiceRef = useRef<{ wood?: 'float' | 'sink'; steel?: 'float' | 'sink' }>({});
  guidedChoiceRef.current = guidedChoice;
  const [flowSmooth, setFlowSmooth] = useState(0);
  const flowSmoothRef = useRef(0);

  const clientRef = useRef<SimulationClient | null>(null);
  const engineRef = useRef<SimulationEngine | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const lastUiRef = useRef(0);
  const dropCounterRef = useRef(0);
  const draggingRef = useRef(false);
  const experimentIdRef = useRef('guided');
  const waveSeriesRef = useRef<{ times: number[]; a: number[]; b: number[] }>({
    times: [],
    a: [],
    b: [],
  });
  const torrSamplesRef = useRef<{ t: number; core: number; mean: number; expected: number }[]>([]);
  const damSamplesRef = useRef<{ t: number; front: number }[]>([]);
  const probeHistoryRef = useRef<FluidProbeRow[]>([]);
  const ingestRef = useRef<(d: FluidDiagnostics, force: boolean) => void>(() => undefined);
  const drawNowRef = useRef<() => void>(() => undefined);
  const initialLoadedRef = useRef(false);
  const sessionRef = useRef(0);

  const dims = tankDimsOf(docState);
  const spacing = tankSpacingOf(docState);
  const experimentId = experimentIdOf(docState);
  experimentIdRef.current = experimentId;
  const mode = diag?.mode ?? docState.fluid?.mode ?? 'sph';
  const levelM = diag?.levelM ?? docState.fluid?.tank?.initialFillM ?? 0;
  const probeMarkers = useMemo<ProbeMarker[]>(
    () => [makeProbeMarker('P1', probe.x, probe.y), ...pinned],
    [probe.x, probe.y, pinned],
  );
  const probeMarkersRef = useRef<ProbeMarker[]>(probeMarkers);
  probeMarkersRef.current = probeMarkers;

  const setPausedState = useCallback((next: boolean) => {
    pausedRef.current = next;
    setPaused(next);
    clientRef.current?.setPaused(next);
    engineRef.current?.setPaused(next);
  }, []);

  const applyCmd = useCallback((command: SimCommand) => {
    if (clientRef.current) {
      clientRef.current.command(command);
    } else if (engineRef.current) {
      const outcome = engineRef.current.applyCommand(command);
      if (outcome.ok) {
        const d = engineRef.current.fluidDiagnostics();
        if (d) ingestRef.current(d, true);
      }
    }
  }, []);

  const applyFluidModel = useCallback(
    (patch: {
      alpha?: number;
      viscosityModel?: 'morris' | 'artificial';
      viscosity?: number;
      surfaceTension?: number;
    }) => {
      const cmd: SimCommand = { type: 'fluidModel', patch };
      applyCmd(cmd);
      const outcome = applySimCommand(docRef.current, cmd);
      if (outcome.ok && outcome.doc) {
        docRef.current = outcome.doc;
        setDocState(outcome.doc);
      }
    },
    [applyCmd],
  );

  const drawNow = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const w = Math.max(1, canvas.clientWidth);
    const h = Math.max(1, canvas.clientHeight);
    const dpr = screenshot.active
      ? 1
      : Math.min(2, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);
    drawFluidScene(
      canvas,
      {
        diag: diagRef.current,
        doc: docRef.current,
        theme: themeRef.current,
        visualMode: visualModeRef.current,
        colorBlindSafe: colorBlindRef.current,
        probes: probeMarkersRef.current,
        flowProbeX: flowXRef.current,
        screenshot: screenshot.active,
        reducedMotion,
      },
      w,
      h,
      dpr,
    );
  }, [screenshot.active, reducedMotion]);
  drawNowRef.current = drawNow;

  useEffect(() => {
    drawNowRef.current();
  }, [drawNow, tick, diag, visualMode, colorBlindSafe, probe, flowX, pinned, docState]);

  const ingest = useCallback(
    (d: FluidDiagnostics, force: boolean) => {
      diagRef.current = d;
      const doc = docRef.current;
      if (missionSessionActiveFor('fluids') && doc) {
        publishMissionSnapshot(
          'fluids',
          mapFluids(doc, d, { probeX: probeRef.current.x, probeY: probeRef.current.y }),
          doc,
        );
      }
      const expId = experimentIdRef.current;
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      // --- experiment time series ---
      if (d.mode === 'heightfield' && d.heightfield && doc.fluid?.heightfield) {
        const hfCfg = doc.fluid.heightfield;
        const n = d.heightfield.gridSize;
        const size = hfCfg.sizeM;
        const sampling = expId === 'wave-pool';
        if (sampling) {
          const t = d.timeSec;
          const s = waveSeriesRef.current;
          if (s.times.length === 0 || t > (s.times[s.times.length - 1] ?? -1) + 1e-4) {
            s.times.push(t);
            s.a.push(sampleEtaGrid(d.heightfield.eta, n, size, size * 0.24, size * 0.5));
            s.b.push(sampleEtaGrid(d.heightfield.eta, n, size, size * 0.44, size * 0.5));
            if (s.times.length > 420) {
              s.times.shift();
              s.a.shift();
              s.b.shift();
            }
          }
        }
      }
      if (d.mode === 'sph' && d.sph) {
        const tank = doc.fluid?.tank;
        const W = tank?.widthM ?? 1.2;
        const H = tank?.heightM ?? 0.9;
        const sp = tank?.spacingM ?? spacing;
        if (expId === 'torricelli' && tank?.outlet) {
          const yMin = tank.outlet.yMinM;
          const yMax = tank.outlet.yMaxM;
          const jets = jetStats(d, W - 0.03, W + 0.25, yMin, yMax);
          if (jets.sampleCount >= 3) {
            const head = Math.max(0.02, d.levelM - 0.5 * (yMin + yMax));
            const arr = torrSamplesRef.current;
            arr.push({
              t: d.timeSec,
              core: jets.coreSpeedMps,
              mean: jets.meanSpeedMps,
              expected: Math.sqrt(2 * 9.81 * head),
            });
            if (arr.length > 240) arr.shift();
          }
        }
        if (expId === 'dam-break') {
          const arr = damSamplesRef.current;
          const front = damFrontX(d, sp * 2.5);
          if (arr.length === 0 || Math.abs(d.timeSec - (arr[arr.length - 1]?.t ?? 0)) > 1e-4) {
            arr.push({ t: d.timeSec, front });
            if (arr.length > 260) arr.shift();
          }
        }
        // probe history + smoothed flow
        const pr = probeSph(d, probeRef.current.x, probeRef.current.y, sp, d.levelM);
        let flow = 0;
        if (flowXRef.current !== null) {
          const q = flowAcrossSection(d, flowXRef.current, sp);
          flowSmoothRef.current = flowSmoothRef.current * 0.86 + q * 0.14;
          flow = flowSmoothRef.current;
        } else {
          flowSmoothRef.current = 0;
        }
        const hist = probeHistoryRef.current;
        const last = hist[hist.length - 1];
        if (!last || Math.abs(last.timeSec - d.timeSec) > 1e-5) {
          hist.push({
            timeSec: d.timeSec,
            probeId: 'P1',
            xM: probeRef.current.x,
            yM: probeRef.current.y,
            depthM: pr.depthM,
            pressurePa: pr.pressurePa,
            densityKgM3: pr.densityKgM3,
            speedMps: pr.speedMps,
            dye: pr.dye,
            sampleCount: pr.sampleCount,
            flowRateM3S: flow,
          });
          if (hist.length > FLUIDS_CONFIG.probes.historySamples) hist.shift();
        }
        // guided first pour automatic checkpoints
        if (guidedOnRef.current) {
          const step = guidedStepRef.current;
          if (step === 0 && d.levelM >= 0.32) {
            clientRef.current?.command({ type: 'fluidTool', targetId: 'spout', enabled: false });
            engineRef.current?.applyCommand({
              type: 'fluidTool',
              targetId: 'spout',
              enabled: false,
            });
            setPausedState(true);
            guidedStepRef.current = 1;
            setGuidedStep(1);
            setGuidedMessage(null);
          } else if (step === 4) {
            const wood = d.sph.bodies.find((b) => b.id === 'guided-wood');
            const steel = d.sph.bodies.find((b) => b.id === 'guided-steel');
            if (
              wood &&
              steel &&
              wood.submergedFraction > 0.35 &&
              wood.submergedFraction < 0.88 &&
              steel.onFloor
            ) {
              setGuidedVerified(true);
              setGuidedDone(true);
              guidedStepRef.current = 5;
              setGuidedStep(5);
            }
          }
        }
        void H;
      }
      if (force || now - lastUiRef.current >= 38) {
        lastUiRef.current = now;
        setDiag(d);
        setPrevFlow(flowSmoothRef.current);
        setReady(true);
        tickRef.current += 1;
        setTick(tickRef.current);
        if (stageRef.current && !screenshot.active)
          stageRef.current.setAttribute('data-render-ready', 'true');
      }
    },
    [setPausedState, spacing, screenshot.active],
  );
  ingestRef.current = ingest;

  function setPrevFlow(v: number) {
    setFlowSmooth(v);
  }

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
      setPrediction(null);
      setActiveTool(null);
      setPinned([]);
      setGuidedMessage(null);
      setGuidedVerified(false);
      setGuidedDone(false);
      setGuidedChoice({});
      guidedChoiceRef.current = {};
      waveSeriesRef.current = { times: [], a: [], b: [] };
      torrSamplesRef.current = [];
      damSamplesRef.current = [];
      probeHistoryRef.current = [];
      flowSmoothRef.current = 0;
      setFlowSmooth(0);
      lastUiRef.current = 0;
      const expId = experimentIdOf(clean);
      experimentIdRef.current = expId;
      const isGuided = expId === 'guided';
      setGuidedOn(isGuided);
      guidedOnRef.current = isGuided;
      guidedStepRef.current = 0;
      setGuidedStep(0);
      const d = clean.fluid?.tank;
      const widthM = d?.widthM ?? 1.2;
      const initialProbe = { x: widthM / 2, y: Math.max(0.05, (d?.initialFillM ?? 0.4) * 0.5) };
      probeRef.current = initialProbe;
      setProbe(initialProbe);
      flowXRef.current = null;
      setFlowX(null);
      setVisualMode('realistic');
      if (screenshot.active) {
        const engine = new SimulationEngine(clean);
        engineRef.current = engine;
        const scene = options?.scene ?? screenshot.scene ?? '';
        const steps = SCREENSHOT_STEPS[scene] ?? 90;
        const poolSeries: { t: number; a: number; b: number }[] = [];
        for (let i = 0; i < steps; i += 1) {
          engine.stepOnce();
          if (scene === 'fluid-pool' && clean.fluid?.heightfield && i >= 60 && i % 3 === 0) {
            const dh = engine.fluidDiagnostics()?.heightfield;
            if (dh) {
              const n = dh.gridSize;
              const size = clean.fluid.heightfield.sizeM;
              poolSeries.push({
                t: dh.timeSec,
                a: sampleEtaGrid(dh.eta, n, size, size * 0.24, size * 0.5),
                b: sampleEtaGrid(dh.eta, n, size, size * 0.44, size * 0.5),
              });
            }
          }
        }
        const dg = engine.fluidDiagnostics();
        if (dg) {
          ingest(dg, true);
          if (scene === 'fluid-pool' && poolSeries.length > 0) {
            const s = waveSeriesRef.current;
            s.times = poolSeries.map((p) => p.t);
            s.a = poolSeries.map((p) => p.a);
            s.b = poolSeries.map((p) => p.b);
          }
          diagRef.current = dg;
          setDiag(dg);
        }
        const finish = () => {
          if (session !== sessionRef.current) return;
          window.setTimeout(() => {
            if (session !== sessionRef.current) return;
            drawNowRef.current();
            stageRef.current?.setAttribute('data-render-ready', 'true');
            setReady(true);
            tickRef.current += 1;
            setTick(tickRef.current);
          }, 120);
        };
        if (typeof document !== 'undefined' && document.fonts?.ready) {
          void document.fonts.ready.then(finish);
        } else {
          finish();
        }
        return;
      }
      // normal interactive mode: worker-backed engine
      const client = new SimulationClient(clean, {
        preferWorker: true,
        pingMs: SIM_CONFIG.worker.pingMs,
        onState: (reply) => {
          if (session !== sessionRef.current) return;
          if (reply.fluid) ingestRef.current(reply.fluid, reply.stepIndex === 0);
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
      initialLoadedRef.current = true;
    },
    [ingest, pushToast, screenshot.active, screenshot.scene],
  );

  useEffect(() => {
    return registerMissionAdapter('fluids', {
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
        setPresetError('fluid.presets.loadFailed');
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
        setPresetError('fluid.presets.loadFailed');
      }
    },
    [loadDocument],
  );
  const loadPresetFileRef = useRef(loadPresetFile);
  loadPresetFileRef.current = loadPresetFile;

  // mount / theme / dark preference / resize / RAF
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => setSystemPrefersDark(media.matches);
    setSystemPrefersDark(media.matches);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    const missionStart = !screenshot.active ? startMissionForLab('fluids') : null;
    if (missionStart) {
      loadDocument(missionStart.doc, {});
    } else if (screenshot.active) {
      const scene = screenshot.scene ?? 'fluid-tank';
      const file = SCREENSHOT_FILES[scene] ?? '01-float-or-sink.physia.json';
      if (file) void loadPresetFileRef.current(file, { scene });
      else loadDocument(buildGuidedScene(), { scene });
    } else if (presetQuery && presetQuery !== 'guided') {
      const match = FLUIDS_CONFIG.experiments.files.find(
        (f) =>
          f.replace(/^\d+-/, '').replace(/\.physia\.json$/, '') === presetQuery ||
          f.includes(presetQuery),
      );
      if (match) void loadPresetFileRef.current(match, {});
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
      if (!pausedRef.current && clientRef.current) {
        clientRef.current.advance(dt, speedRef.current);
      }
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
    drawNowRef.current();
  }, [effectiveTheme, reducedMotion, drawNow]);

  useEffect(() => {
    setColorBlindSafe(settings.colorBlindPalette);
  }, [settings.colorBlindPalette]);

  const togglePlay = useCallback(() => {
    if (missionInputLocked()) return;
    const next = !pausedRef.current;
    setPausedState(next);
  }, [setPausedState]);

  const stepOnce = useCallback(() => {
    if (missionInputLocked()) return;
    setPausedState(true);
    if (clientRef.current) {
      clientRef.current.stepOnce();
    } else if (engineRef.current) {
      engineRef.current.stepOnce();
      const d = engineRef.current.fluidDiagnostics();
      if (d) {
        diagRef.current = d;
        setDiag(d);
        tickRef.current += 1;
        setTick(tickRef.current);
      }
    }
  }, [setPausedState]);

  const rewind = useCallback(() => {
    const step = diagRef.current?.stepIndex ?? 0;
    const target = Math.max(0, step - 10);
    if (clientRef.current) clientRef.current.restore(target);
    else if (engineRef.current) {
      engineRef.current.scrubToStep(target);
      const d = engineRef.current.fluidDiagnostics();
      if (d) {
        diagRef.current = d;
        setDiag(d);
      }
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
    pushToast('fluid.tool.reset');
  }, [loadDocument, pushToast]);

  const startGuided = useCallback(() => {
    loadDocument(buildGuidedScene(), {});
    setPresetsOpen(false);
    pushToast('fluid.guided.title');
  }, [loadDocument, pushToast]);

  const pointerToTank = useCallback(
    (clientX: number, clientY: number): { x: number; y: number } | null => {
      const canvas = canvasRef.current;
      if (!canvas) return null;
      const rect = canvas.getBoundingClientRect();
      const layout = fitFluidTank(rect.width, rect.height, dims.widthM, dims.heightM);
      const x = (clientX - rect.left - layout.rect.x) / layout.scale;
      const y = (layout.rect.y + layout.rect.h - (clientY - rect.top)) / layout.scale;
      return {
        x: Math.max(0, Math.min(dims.widthM, x)),
        y: Math.max(0, Math.min(dims.heightM, y)),
      };
    },
    [dims.widthM, dims.heightM],
  );

  const onPointerDown = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (event.target !== canvasRef.current) return;
      const tool = activeToolRef.current;
      if (!tool || (diagRef.current?.mode ?? docRef.current.fluid?.mode) !== 'sph') return;
      event.preventDefault();
      draggingRef.current = true;
      try {
        stageRef.current?.setPointerCapture(event.pointerId);
      } catch {
        // pointer capture optional
      }
      const p = pointerToTank(event.clientX, event.clientY);
      if (!p) return;
      if (tool === 'probe') {
        probeRef.current = p;
        setProbe(p);
      } else {
        flowXRef.current = p.x;
        setFlowX(p.x);
      }
    },
    [pointerToTank],
  );

  const onPointerMove = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (!draggingRef.current) return;
      const tool = activeToolRef.current;
      const p = pointerToTank(event.clientX, event.clientY);
      if (!tool || !p) return;
      if (tool === 'probe') {
        probeRef.current = p;
        setProbe(p);
      } else {
        flowXRef.current = p.x;
        setFlowX(p.x);
      }
    },
    [pointerToTank],
  );

  const onPointerUp = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    draggingRef.current = false;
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
        togglePlay();
      } else if (event.key === '.') {
        event.preventDefault();
        stepOnce();
      } else if (event.key === 'Escape') {
        event.preventDefault();
        setActiveTool(null);
      }
    },
    [stepOnce, togglePlay],
  );

  const guidedPour = useCallback(() => {
    const tools = diagRef.current?.tools ?? [];
    const spout = tools.find((tl) => tl.id === 'spout' || tl.kind === 'emitter');
    const isOn = spout?.enabled === true;
    if (isOn) {
      applyCmd({ type: 'fluidTool', targetId: spout?.id ?? 'spout', enabled: false });
      setPausedState(true);
    } else {
      applyCmd({ type: 'fluidTool', targetId: spout?.id ?? 'spout', enabled: true });
      setPausedState(false);
    }
  }, [applyCmd, setPausedState]);

  const guidedPredict = useCallback((which: 'wood' | 'steel', choice: 'float' | 'sink') => {
    setGuidedChoice((prev) => ({ ...prev, [which]: choice }));
    const expected = which === 'wood' ? 'float' : 'sink';
    if (choice !== expected) {
      setGuidedMessage(tRef.current('fluid.guided.wrongHint'));
      return;
    }
    setGuidedMessage(null);
    if (which === 'wood' && guidedStepRef.current === 1) {
      guidedStepRef.current = 2;
      setGuidedStep(2);
    } else if (which === 'steel' && guidedStepRef.current === 3) {
      guidedStepRef.current = 4;
      setGuidedStep(4);
    }
  }, []);

  const guidedDrop = useCallback(
    (which: 'wood' | 'steel') => {
      const id = which === 'wood' ? 'guided-wood' : 'guided-steel';
      const density = which === 'wood' ? 600 : 7800;
      const color = which === 'wood' ? '#B45309' : '#64748B';
      applyCmd({
        type: 'fluidDrop',
        id,
        name: which === 'wood' ? 'Wood block' : 'Steel ball',
        x: which === 'wood' ? dims.widthM * 0.32 : dims.widthM * 0.68,
        y: dims.heightM - 0.14,
        widthM: which === 'wood' ? 0.2 : 0.16,
        heightM: which === 'wood' ? 0.16 : 0.16,
        densityKgM3: density,
        color,
        shape: which === 'steel' ? 'sphere' : 'box',
      });
      setPausedState(false);
      if (which === 'wood' && guidedStepRef.current === 2) {
        guidedStepRef.current = 3;
        setGuidedStep(3);
      } else if (which === 'steel' && guidedStepRef.current === 4) {
        // stay on step 4 - ingest() will advance to 5 when steel on floor and wood floats
      }
    },
    [applyCmd, dims.heightM, dims.widthM, setPausedState],
  );

  const dropSelected = useCallback(() => {
    const material =
      MATERIAL_OPTIONS.find((m) => m.id === selectedMaterial) ?? MATERIAL_OPTIONS[1]!;
    dropCounterRef.current += 1;
    const offset = ((dropCounterRef.current % 3) - 1) * 0.12;
    applyCmd({
      type: 'fluidDrop',
      id: `drop-${material.id}-${dropCounterRef.current}`,
      name: `${material.id} body`,
      x: dims.widthM / 2 + offset,
      y: dims.heightM - 0.14,
      widthM: material.id === 'steel' || material.id === 'aluminium' ? 0.14 : 0.16,
      heightM: material.id === 'steel' || material.id === 'aluminium' ? 0.14 : 0.16,
      densityKgM3: material.density,
      color: material.color,
      shape: material.id === 'steel' || material.id === 'aluminium' ? 'sphere' : 'box',
    });
    setPausedState(false);
  }, [applyCmd, dims.heightM, dims.widthM, selectedMaterial, setPausedState]);

  const toggleTool = useCallback(
    (id: string, kind: string) => {
      const tool = (diagRef.current?.tools ?? []).find((tl) => tl.id === id);
      applyCmd({ type: 'fluidTool', targetId: id, enabled: !(tool?.enabled ?? false) });
      if (!pausedRef.current) return;
      if (kind !== 'drain') setPausedState(false);
    },
    [applyCmd, setPausedState],
  );

  const switchPipeFluid = useCallback(
    (kind: 'water' | 'oil') => {
      const next = cloneDoc(docRef.current);
      if (!next.fluid?.pipe) return;
      const pipe =
        kind === 'water'
          ? {
              ...next.fluid.pipe,
              viscosityPaS: FLUIDS_CONFIG.water.realViscosity,
              deltaPressurePa: 1000,
              densityKgM3: 1000,
            }
          : {
              ...next.fluid.pipe,
              viscosityPaS: FLUIDS_CONFIG.water.realViscosity,
              deltaPressurePa: 0.5,
              densityKgM3: 1000,
            };
      next.fluid = { ...next.fluid, pipe };
      loadDocument(next, {});
    },
    [loadDocument],
  );

  const pinProbe = useCallback(() => {
    const id = `P${pinned.length + 2}`;
    const marker = makeProbeMarker(id, probeRef.current.x, probeRef.current.y);
    setPinned((prev) => [...prev, marker].slice(0, 4));
  }, [pinned.length]);

  const exportProbeCsv = useCallback(() => {
    const doc = docRef.current;
    const tank = doc.fluid?.tank;
    const csv = buildFluidProbeCsv(probeHistoryRef.current, {
      sceneId: doc.id,
      sceneName: doc.name,
      mode: mode,
      spacingM: tankSpacingOf(doc),
      restDensity: FLUIDS_CONFIG.water.restDensity,
      soundSpeed: tank?.c0 ?? FLUIDS_CONFIG.sph.defaultC0,
      viscosityModel: doc.fluid?.viscosityModel ?? 'artificial',
      surfaceTension: tank?.surfaceTension ?? FLUIDS_CONFIG.sph.defaultSigmaModel,
    });
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${doc.id}-probe.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    pushToast('sim.actions.saved');
  }, [mode, pushToast]);

  // derived values
  const probeReading = useMemo(
    () => probeSph(diag, probe.x, probe.y, spacing, levelM),
    [diag, probe.x, probe.y, spacing, levelM],
  );
  const pinnedReadings = useMemo(
    () =>
      pinned.map((p) => ({
        marker: p,
        reading: probeSph(diag, p.xM, p.yM, spacing, levelM),
      })),
    [pinned, diag, spacing, levelM],
  );
  const selectedMaterialInfo =
    MATERIAL_OPTIONS.find((m) => m.id === selectedMaterial) ?? MATERIAL_OPTIONS[1]!;
  const predicted = predictedDraft(selectedMaterialInfo.density);
  const predictionCorrect =
    prediction && prediction.material === selectedMaterial
      ? (prediction.choice === 'float') === predicted.floats
      : null;
  const bodies = diag?.sph?.bodies ?? [];
  const tools = diag?.tools ?? [];
  const mapStops = mapForMode(
    visualMode === 'realistic' || visualMode === 'particles' ? 'pressure' : visualMode,
    colorBlindRef.current,
  );
  let maxParticlePressure = 1;
  let maxParticleSpeed = 0.1;
  if (diag?.sph) {
    const p = diag.sph.particles;
    for (let k = 0; k + 6 < p.length; k += diag.sph.particleStride) {
      if ((p[k + 4] ?? 0) > maxParticlePressure) maxParticlePressure = p[k + 4] ?? 0;
      const s = Math.hypot(p[k + 2] ?? 0, p[k + 3] ?? 0);
      if (s > maxParticleSpeed) maxParticleSpeed = s;
    }
  }
  // series derived
  const waveReading = (() => {
    const s = waveSeriesRef.current;
    if (s.times.length < 24) return null;
    const c = waveCelerity(s.times, s.a, s.b, (docState.fluid?.heightfield?.sizeM ?? 4) * 0.2);
    const theory = Math.sqrt(
      FLUIDS_CONFIG.heightfield.gravityMps2 * (docState.fluid?.heightfield?.depthM ?? 0.5),
    );
    return { measured: c, theory };
  })();
  const torrAvg = (() => {
    const arr = torrSamplesRef.current;
    if (arr.length === 0) return null;
    const early = arr.filter((s) => s.t <= 0.34);
    const recent = early.length > 0 ? early : arr.slice(-40);
    let core = 0;
    let mean = 0;
    let expected = 0;
    for (const s of recent) {
      core += s.core;
      mean += s.mean;
      expected += s.expected;
    }
    const n = recent.length || 1;
    return {
      core: core / n,
      mean: mean / n,
      expected: expected / n,
      count: recent.length,
      last: arr[arr.length - 1]!,
    };
  })();
  const commLevels = (() => {
    const W = dims.widthM;
    return {
      leftLevel: levelsFromParticles(diag, 0.02, W * 0.42),
      rightLevel: levelsFromParticles(diag, W * 0.58, W * 0.98),
    };
  })();
  const damNow = (() => {
    const arr = damSamplesRef.current;
    const last = arr[arr.length - 1];
    const t = last?.t ?? 0;
    const ritter = 2 * Math.sqrt(9.81 * 0.3) * t;
    return {
      t,
      front: last?.front ?? 0,
      ritter,
      ratio: ritter > 1e-6 ? (last?.front ?? 0) / ritter : 0,
      samples: arr,
    };
  })();
  const archData = (() => {
    const wood = bodies.find((b) => b.id === 'wood' || b.id === 'guided-wood');
    const sph = diag?.sph;
    const cfgBody = docState.fluid?.bodies?.[0];
    const bw = cfgBody?.widthM ?? 0.24;
    const bh = cfgBody?.heightM ?? 0.24;
    if (!wood || !sph) return null;
    const overflowVolume = sph.overflowed * sph.particleVolumeM3;
    const submergedVolume = bw * bh * wood.submergedFraction;
    return {
      overflowVolume,
      submergedVolume,
      error: submergedVolume > 0 ? (overflowVolume - submergedVolume) / submergedVolume : 0,
    };
  })();
  const guidedWood = bodies.find((b) => b.id === 'guided-wood') ?? null;
  const outlet = docState.fluid?.tank?.outlet;
  const torrLive = (() => {
    if (!outlet || !diag?.sph) return null;
    const W = dims.widthM;
    const jets = jetStats(diag, W - 0.03, W + 0.25, outlet.yMinM, outlet.yMaxM);
    const head = Math.max(0.02, levelM - 0.5 * (outlet.yMinM + outlet.yMaxM));
    return { ...jets, expected: Math.sqrt(2 * 9.81 * head), head };
  })();
  const pressureRows = [0.25, 0.5, 1.0].map((depth) => {
    const y = Math.max(0, levelM - depth);
    const r = probeSph(diag, dims.widthM / 2, y, spacing, levelM);
    const expected = 1000 * 9.81 * depth;
    return { depth, reading: r, expected };
  });
  const pressureReadingsSvg = pressureRows.map((row) => {
    const maxP = 1000 * 9.81 * 1.0 * 1.1;
    const maxD = 1.05;
    return { x: 20 + (row.depth / maxD) * 200, y: 72 - (row.reading.pressurePa / maxP) * 60 };
  });
  const probeGraphPath = (() => {
    const hist = probeHistoryRef.current.slice(-120);
    if (hist.length < 2) return null;
    const maxP = Math.max(1000, ...hist.map((h) => h.pressurePa)) * 1.1;
    const t0 = hist[0]!.timeSec;
    const t1 = hist[hist.length - 1]!.timeSec;
    const span = Math.max(1e-6, t1 - t0);
    return hist
      .map(
        (h, i) =>
          `${i === 0 ? 'M' : 'L'} ${(20 + ((h.timeSec - t0) / span) * 200).toFixed(1)} ${(72 - (h.pressurePa / maxP) * 58).toFixed(1)}`,
      )
      .join(' ');
  })();
  const waveGraphPath = (() => {
    const s = waveSeriesRef.current;
    if (s.times.length < 4) return { a: '', b: '' };
    const n = Math.min(120, s.times.length);
    const off = s.times.length - n;
    let maxAbs = 0.001;
    for (let i = off; i < s.times.length; i += 1) {
      maxAbs = Math.max(maxAbs, Math.abs(s.a[i] ?? 0), Math.abs(s.b[i] ?? 0));
    }
    const mk = (arr: number[]): string =>
      arr
        .slice(off)
        .map(
          (v, i) =>
            `${i === 0 ? 'M' : 'L'} ${(8 + (i / Math.max(1, n - 1)) * 224).toFixed(1)} ${(30 - (v / maxAbs) * 24).toFixed(1)}`,
        )
        .join(' ');
    return { a: mk(s.a), b: mk(s.b) };
  })();
  const damGraph = (() => {
    const arr = damNow.samples.slice(-160);
    if (arr.length < 2) return { measured: '', ritter: '', band: '' };
    const maxT = Math.max(0.2, arr[arr.length - 1]!.t);
    const ritterMax = 2 * Math.sqrt(9.81 * 0.3) * maxT;
    const maxX = Math.max(0.2, ritterMax, ...arr.map((s) => s.front));
    const tx = (t: number) => 22 + (t / maxT) * 208;
    const xy = (x: number) => 78 - (x / maxX) * 64;
    const measured = arr
      .map((s, i) => `${i === 0 ? 'M' : 'L'} ${tx(s.t).toFixed(1)} ${xy(s.front).toFixed(1)}`)
      .join(' ');
    const ritter = `M ${tx(0)} ${xy(0)} L ${tx(maxT)} ${xy(ritterMax)}`;
    const band = `M ${tx(0)} ${xy(0)} L ${tx(maxT)} ${xy(0.8 * ritterMax)} L ${tx(maxT)} ${xy(0.4 * ritterMax)} Z`;
    return { measured, ritter, band };
  })();
  const torrGraph = (() => {
    const arr = torrSamplesRef.current.slice(-120);
    if (arr.length < 3) return { core: '', expected: '' };
    const maxT = Math.max(0.05, arr[arr.length - 1]!.t);
    const maxV = Math.max(1, ...arr.map((s) => Math.max(s.core, s.expected))) * 1.1;
    const tx = (t: number) => 22 + (t / maxT) * 208;
    const vy = (v: number) => 76 - (v / maxV) * 62;
    return {
      core: arr
        .map((s, i) => `${i === 0 ? 'M' : 'L'} ${tx(s.t).toFixed(1)} ${vy(s.core).toFixed(1)}`)
        .join(' '),
      expected: arr
        .map((s, i) => `${i === 0 ? 'M' : 'L'} ${tx(s.t).toFixed(1)} ${vy(s.expected).toFixed(1)}`)
        .join(' '),
    };
  })();
  const timeLabel = (seconds: number): string =>
    `${number(seconds, { maximumFractionDigits: 2 })} s`;
  const pressurePaLabel = (pa: number): string => `${number(pa, { maximumFractionDigits: 1 })} Pa`;
  const flowLabel = (q: number): string => `${number(q, { maximumFractionDigits: 4 })} m³/s`;
  const errorLabel = (frac: number): string =>
    `${number(frac * 100, { maximumFractionDigits: 1 })}%`;

  const publishBridge = useCallback(() => {
    if (!debugEnabled || typeof window === 'undefined') return;
    const d = diagRef.current;
    const doc = docRef.current;
    (window as unknown as { __physiaFluid?: Record<string, unknown> }).__physiaFluid = {
      ready,
      preset: experimentIdOf(doc),
      mode: d?.mode ?? doc.fluid?.mode ?? 'sph',
      stepIndex: d?.stepIndex ?? 0,
      simTime: d?.timeSec ?? 0,
      levelM: d?.levelM ?? 0,
      fluid: d?.sph?.fluidCount ?? 0,
      bodyCount: d?.sph?.bodies.length ?? 0,
      guidedStep,
      guidedOn,
      paused: pausedRef.current,
      probePressurePa: probeSph(
        d ?? null,
        probeRef.current.x,
        probeRef.current.y,
        tankSpacingOf(doc),
        d?.levelM ?? 0,
      ).pressurePa,
      canvasRect: (() => {
        const canvas = canvasRef.current;
        if (!canvas) return null;
        const r = canvas.getBoundingClientRect();
        return { x: r.x, y: r.y, width: r.width, height: r.height };
      })(),
      tankRect: (() => {
        const canvas = canvasRef.current;
        if (!canvas) return null;
        const r = canvas.getBoundingClientRect();
        const dim = tankDimsOf(doc);
        const layout = fitFluidTank(r.width, r.height, dim.widthM, dim.heightM);
        return {
          x: r.x + layout.rect.x,
          y: r.y + layout.rect.y,
          width: layout.rect.w,
          height: layout.rect.h,
        };
      })(),
    };
  }, [debugEnabled, guidedOn, guidedStep, ready]);
  const publishRef = useRef(publishBridge);
  publishRef.current = publishBridge;
  useEffect(() => {
    publishRef.current();
  }, [diag, guidedStep, guidedOn, ready, paused]);

  const presetMeta = docState.meta?.preset;
  const experimentLabel = (id: string): string => t(`fluid.preset.${id}` as TranslationKey);
  const experimentDesc = (id: string): string => t(`fluid.presetDesc.${id}` as TranslationKey);
  const colorMapLabel = (m: FluidColorMap): TranslationKey => `fluid.visual.${m}` as TranslationKey;
  const legendTitle =
    visualMode === 'pressure'
      ? t('fluid.legend.pressure')
      : visualMode === 'velocity'
        ? t('fluid.legend.velocity')
        : visualMode === 'dye'
          ? t('fluid.legend.dye')
          : t('fluid.legend.particles');
  const legendMaxText =
    visualMode === 'pressure'
      ? pressurePaLabel(maxParticlePressure)
      : visualMode === 'velocity'
        ? `${number(maxParticleSpeed, { maximumFractionDigits: 2 })} m/s`
        : visualMode === 'dye'
          ? '1'
          : '—';
  const legendMidText =
    visualMode === 'pressure'
      ? pressurePaLabel(maxParticlePressure / 2)
      : visualMode === 'velocity'
        ? `${number(maxParticleSpeed / 2, { maximumFractionDigits: 2 })} m/s`
        : visualMode === 'dye'
          ? '0.5'
          : '—';
  const legendMinText =
    visualMode === 'dye' ? '0' : visualMode === 'pressure' || visualMode === 'velocity' ? '0' : '';

  const guidedStepDefs = [
    {
      title: 'fluid.guided.step1.title',
      body: 'fluid.guided.step1.body',
      action: 'fluid.guided.step1.action',
    },
    { title: 'fluid.guided.step2.title', body: 'fluid.guided.step2.body', action: '' },
    {
      title: 'fluid.guided.step3.title',
      body: 'fluid.guided.step3.body',
      action: 'fluid.guided.step3.action',
    },
    { title: 'fluid.guided.step4.title', body: 'fluid.guided.step4.body', action: '' },
    {
      title: 'fluid.guided.step5.title',
      body: 'fluid.guided.step5.body',
      action: 'fluid.guided.step5.action',
    },
  ] as const;
  const guidedDef = guidedStepDefs[Math.min(4, Math.max(0, guidedStep))] ?? guidedStepDefs[0];
  const pressureDepthMax = 1.1;

  return (
    <div
      ref={stageRef}
      className="lab-stage grav-stage fluid-stage"
      data-testid="fluid-stage"
      data-preset={experimentId}
      data-mode={mode}
      data-guided-step={guidedStep}
      data-tool={activeTool ?? ''}
      tabIndex={0}
      role="application"
      aria-label={t('fluid.lab')}
      onKeyDown={stageKeyDown}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
    >
      <canvas
        ref={canvasRef}
        className="lab-canvas fluid-canvas"
        data-testid="fluid-canvas"
        aria-hidden="true"
      />

      <div className="lab-badge glass sim-badge grav-badge fluid-badge" data-testid="fluid-badge">
        <span>{t('fluid.lab')}</span>
        <span className="sim-badge__sep" aria-hidden="true" />
        <span data-testid="fluid-preset-name">{experimentLabel(experimentId)}</span>
        <span className="sim-badge__sep" aria-hidden="true" />
        <span className="sim-badge__honest">{t('fluid.badge.honest')}</span>
      </div>

      <div className="grav-chips fluid-chips" data-testid="fluid-chips" aria-live="polite">
        <span className="grav-chip" data-testid="fluid-mode-chip">
          {mode === 'sph'
            ? t('fluid.chip.modeSph')
            : mode === 'heightfield'
              ? t('fluid.chip.modeHf')
              : mode === 'venturi'
                ? t('fluid.chip.modeVenturi')
                : t('fluid.chip.modePipe')}
        </span>
        {mode === 'sph' && diag?.sph ? (
          <>
            <span className="grav-chip" data-testid="fluid-particle-chip">
              {t('fluid.chip.particles', { count: number(diag.particleCount) })}
            </span>
            <span className="grav-chip" data-testid="fluid-dt-chip">
              {t('fluid.chip.dt', { dt: `${(diag.sph.dtLast * 1000).toFixed(2)} ms` })}
            </span>
            <span className="grav-chip" data-testid="fluid-substeps-chip">
              {t('fluid.chip.substeps', { count: number(diag.sph.substepsLast) })}
            </span>
            <span
              className={`grav-chip${diag.sph.densityFluctuationRms > FLUIDS_CONFIG.sph.maxDensityFluctWarn ? ' grav-chip--warn' : ''}`}
              data-testid="fluid-fluct-chip"
            >
              {diag.sph.densityFluctuationRms > FLUIDS_CONFIG.sph.maxDensityFluctWarn
                ? t('fluid.chip.fluctWarn', { value: errorLabel(diag.sph.densityFluctuationRms) })
                : t('fluid.chip.fluct', { value: errorLabel(diag.sph.densityFluctuationRms) })}
            </span>
          </>
        ) : null}
        {diag?.sph?.slowed ? (
          <span className="grav-chip grav-chip--warn" data-testid="fluid-slowed-chip">
            {t('fluid.chip.slowed')}
          </span>
        ) : null}
        {diag?.sph?.capped ? (
          <span className="grav-chip grav-chip--warn" data-testid="fluid-capped-chip">
            {t('fluid.chip.capped')}
          </span>
        ) : null}
        {diag?.sph && diag.sph.couplingClamped > 0 ? (
          <span className="grav-chip grav-chip--warn" data-testid="fluid-clamp-chip">
            {t('fluid.chip.clamped', { count: number(diag.sph.couplingClamped) })}
          </span>
        ) : null}
        {diag?.sph && diag.sph.overflowed > 0 ? (
          <span className="grav-chip" data-testid="fluid-overflow-chip">
            {t('fluid.chip.overflow', { count: number(diag.sph.overflowed) })}
          </span>
        ) : null}
        {diag?.sph && diag.sph.escaped > 0 ? (
          <span className="grav-chip" data-testid="fluid-escaped-chip">
            {t('fluid.chip.escaped', { count: number(diag.sph.escaped) })}
          </span>
        ) : null}
        {diag?.nonFinite ? (
          <span className="grav-chip grav-chip--warn" data-testid="fluid-nonfinite-chip">
            {t('fluid.chip.nonFinite')}
          </span>
        ) : null}
      </div>

      {presetLoading ? (
        <div className="lab-overlay glass" role="status" data-testid="fluid-loading">
          {t('fluid.presets.loading')}
        </div>
      ) : null}
      {!ready && !presetLoading && !screenshot.active ? (
        <div className="lab-overlay glass" role="status" data-testid="fluid-preparing">
          {t('fluid.presets.loading')}
        </div>
      ) : null}
      {workerError ? (
        <div className="lab-error glass" role="alert" data-testid="fluid-error">
          <h2 className="lab-error__title">{t('fluid.error.load')}</h2>
          <p className="lab-error__body">{workerError}</p>
          <Button variant="primary" onClick={resetScene}>
            {t('fluid.tool.reset')}
          </Button>
        </div>
      ) : null}
      {presetError ? (
        <div className="lab-error glass" role="alert" data-testid="fluid-preset-error">
          <h2 className="lab-error__title">{t('fluid.presets.loadFailed')}</h2>
          <div className="sim-actions">
            <Button
              variant="primary"
              onClick={() => {
                if (failedFile) void loadPresetFile(failedFile);
              }}
            >
              {t('fluid.presets.retry')}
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
        <aside className="grav-left fluid-left glass lab-panel-open" data-testid="fluid-left">
          <LabPanelCollapse
            label={t('common.close')}
            testId="lab-collapse-fluids-left"
            onClose={() => setLeftOpen(false)}
          />
          {guidedOn ? (
            <section className="grav-card fluid-card" data-testid="fluid-guided-card">
              <header className="grav-card__head">
                <h2 className="sim-panel__title">{t('fluid.guided.title')}</h2>
                <span className="grav-muted num">
                  {t('fluid.guided.progress', {
                    step: number(Math.min(FLUIDS_CONFIG.guided.steps, guidedStep + 1)),
                    total: number(FLUIDS_CONFIG.guided.steps),
                  })}
                </span>
              </header>
              {guidedDone || guidedStep >= 5 ? (
                <p className="grav-card__ok" data-testid="fluid-guided-complete">
                  {t('fluid.guided.complete')}
                </p>
              ) : (
                <>
                  <div
                    className="grav-steps"
                    role="progressbar"
                    aria-valuenow={guidedStep + 1}
                    aria-valuemin={1}
                    aria-valuemax={FLUIDS_CONFIG.guided.steps}
                  >
                    {Array.from({ length: FLUIDS_CONFIG.guided.steps }, (_, i) => (
                      <span
                        key={i}
                        className={`grav-step-dot${i < guidedStep ? ' grav-step-dot--done' : ''}${i === guidedStep ? ' grav-step-dot--current' : ''}`}
                      >
                        {number(i + 1)}
                      </span>
                    ))}
                  </div>
                  <h3 className="grav-card__subtitle" data-testid="fluid-guided-title">
                    {t(guidedDef.title as TranslationKey)}
                  </h3>
                  <p className="grav-card__body" data-testid="fluid-guided-body">
                    {t(guidedDef.body as TranslationKey)}
                  </p>
                  {guidedMessage ? (
                    <p className="grav-card__err" role="alert" data-testid="fluid-guided-message">
                      {guidedMessage}
                    </p>
                  ) : null}
                  {guidedStep === 0 ? (
                    <div className="grav-card__actions">
                      <button
                        type="button"
                        className="grav-primary-btn"
                        data-testid="fluid-guided-action"
                        onClick={guidedPour}
                      >
                        {t('fluid.guided.step1.action')}
                      </button>
                    </div>
                  ) : null}
                  {guidedStep === 0 && !paused ? (
                    <p className="field-description">{t('fluid.guided.pourRunning')}</p>
                  ) : null}
                  {guidedStep === 0 && paused && levelM > 0.05 ? (
                    <p className="field-description">{t('fluid.guided.waiting')}</p>
                  ) : null}
                  {guidedStep === 1 ? (
                    <div className="grav-card__actions">
                      <button
                        type="button"
                        className="grav-chip-btn"
                        data-testid="fluid-guided-predict-float"
                        onClick={() => guidedPredict('wood', 'float')}
                      >
                        {t('fluid.experiment.float')}
                      </button>
                      <button
                        type="button"
                        className="grav-chip-btn"
                        data-testid="fluid-guided-predict-sink"
                        onClick={() => guidedPredict('wood', 'sink')}
                      >
                        {t('fluid.experiment.sink')}
                      </button>
                    </div>
                  ) : null}
                  {guidedStep === 2 ? (
                    <div className="grav-card__actions">
                      <button
                        type="button"
                        className="grav-primary-btn"
                        data-testid="fluid-guided-action"
                        onClick={() => guidedDrop('wood')}
                      >
                        {t('fluid.guided.step3.action')}
                      </button>
                    </div>
                  ) : null}
                  {guidedStep === 3 ? (
                    <div className="grav-card__actions">
                      <button
                        type="button"
                        className="grav-chip-btn"
                        data-testid="fluid-guided-predict-steel-float"
                        onClick={() => guidedPredict('steel', 'float')}
                      >
                        {t('fluid.experiment.float')}
                      </button>
                      <button
                        type="button"
                        className="grav-chip-btn"
                        data-testid="fluid-guided-predict-steel-sink"
                        onClick={() => guidedPredict('steel', 'sink')}
                      >
                        {t('fluid.experiment.sink')}
                      </button>
                    </div>
                  ) : null}
                  {guidedStep === 4 ? (
                    <div className="grav-card__actions">
                      <button
                        type="button"
                        className="grav-primary-btn"
                        data-testid="fluid-guided-action"
                        onClick={() => guidedDrop('steel')}
                      >
                        {t('fluid.guided.step5.action')}
                      </button>
                    </div>
                  ) : null}
                  {guidedStep === 2 && guidedWood ? (
                    <p className="field-description num" data-testid="fluid-guided-wood-check">
                      {t('fluid.guided.woodChecked', {
                        draft: number(guidedWood.submergedFraction * 100, {
                          maximumFractionDigits: 1,
                        }),
                      })}
                    </p>
                  ) : null}
                  <p className="field-description">{t('fluid.inspector.moleculeNote')}</p>
                </>
              )}
              {guidedVerified ? (
                <p className="grav-card__ok" data-testid="fluid-guided-verified">
                  {t('fluid.guided.verified')}
                </p>
              ) : (
                <span className="sr-only" data-testid="fluid-guided-verified">
                  false
                </span>
              )}
              <div className="grav-card__actions">
                <Button variant="ghost" onClick={startGuided}>
                  {t('fluid.guided.restart')}
                </Button>
              </div>
            </section>
          ) : (
            <section className="grav-card fluid-card" data-testid="fluid-preset-card">
              <header className="grav-card__head">
                <h2 className="sim-panel__title">{experimentLabel(experimentId)}</h2>
                <button
                  type="button"
                  className="sim-chip-btn"
                  data-testid="fluid-presets-open"
                  onClick={() => {
                    setFailedFile(null);
                    setPresetsOpen(true);
                  }}
                >
                  {t('fluid.presets.open')}
                </button>
              </header>
              <p className="grav-card__body">{experimentDesc(experimentId)}</p>
              {presetMeta ? (
                <details className="grav-details">
                  <summary>{t('fluid.presets.notes')}</summary>
                  <p>{language === 'fa' ? presetMeta.notesFa : presetMeta.notesEn}</p>
                </details>
              ) : null}
              {presetMeta?.source ? (
                <details className="grav-details">
                  <summary>{t('fluid.presets.source')}</summary>
                  <p>{presetMeta.source}</p>
                  {presetMeta.epoch ? <p>{presetMeta.epoch}</p> : null}
                </details>
              ) : null}
              <div className="grav-card__actions">
                <Button variant="primary" onClick={startGuided}>
                  {t('fluid.tool.guided')}
                </Button>
              </div>
            </section>
          )}

          <section className="grav-card fluid-card" data-testid="fluid-experiment-card">
            <header className="grav-card__head">
              <h2 className="sim-panel__title">{experimentLabel(experimentId)}</h2>
              <span className="grav-muted num">{mode}</span>
            </header>

            {experimentId === 'float-or-sink' ? (
              <div className="fluid-stack" data-testid="fluid-panel-float">
                <h3 className="grav-section__title">{t('fluid.experiment.predictTitle')}</h3>
                <div className="fluid-material-row" role="group" aria-label={t('fluid.tool.drop')}>
                  {MATERIAL_OPTIONS.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      className={`grav-chip-btn${selectedMaterial === m.id ? ' grav-chip-btn--active' : ''}`}
                      data-testid={`fluid-material-${m.id}`}
                      aria-pressed={selectedMaterial === m.id}
                      onClick={() => {
                        setSelectedMaterial(m.id);
                        setPrediction(null);
                      }}
                    >
                      {m.id}
                    </button>
                  ))}
                </div>
                <p className="field-description num" data-testid="fluid-density-readout">
                  {selectedMaterialInfo.id} · {densityLabel(selectedMaterialInfo.density)} ·{' '}
                  {t('fluid.experiment.densityReadout', {
                    ratio: number(selectedMaterialInfo.density / 1000, {
                      maximumFractionDigits: 2,
                    }),
                    draft: number(predicted.draftFraction * 100, { maximumFractionDigits: 1 }),
                  })}
                </p>
                <p className="field-description" data-testid="fluid-predict-prompt">
                  {t('fluid.experiment.predictPrompt', {
                    density: densityLabel(selectedMaterialInfo.density),
                  })}
                </p>
                <div className="grav-card__actions">
                  <button
                    type="button"
                    className={`grav-chip-btn${prediction?.material === selectedMaterial && prediction.choice === 'float' ? ' grav-chip-btn--active' : ''}`}
                    data-testid="fluid-predict-float"
                    onClick={() => setPrediction({ material: selectedMaterial, choice: 'float' })}
                  >
                    ● {t('fluid.experiment.float')}
                  </button>
                  <button
                    type="button"
                    className={`grav-chip-btn${prediction?.material === selectedMaterial && prediction.choice === 'sink' ? ' grav-chip-btn--active' : ''}`}
                    data-testid="fluid-predict-sink"
                    onClick={() => setPrediction({ material: selectedMaterial, choice: 'sink' })}
                  >
                    ↓ {t('fluid.experiment.sink')}
                  </button>
                </div>
                {prediction ? (
                  <p
                    className={predictionCorrect ? 'grav-card__ok' : 'grav-card__err'}
                    data-testid="fluid-predict-result"
                    role="status"
                  >
                    {predictionCorrect
                      ? t('fluid.experiment.correct')
                      : t('fluid.experiment.wrong')}
                  </p>
                ) : (
                  <p className="field-description">{t('fluid.experiment.predictionNoChoice')}</p>
                )}
                <Button variant="primary" onClick={dropSelected} data-testid="fluid-drop-selected">
                  {t('fluid.experiment.dropSelected')}
                </Button>
                <p className="field-description">{t('fluid.experiment.dropHint')}</p>
                <h3 className="grav-section__title">{t('fluid.experiment.bodiesTitle')}</h3>
                <table className="fluid-table num" data-testid="fluid-bodies-table">
                  <thead>
                    <tr>
                      <th>{t('fluid.experiment.measured')}</th>
                      <th>{t('fluid.experiment.analytic')}</th>
                      <th>{t('fluid.experiment.error')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {bodies.map((b) => {
                      const theory = predictedDraft(b.density);
                      return (
                        <tr key={b.id} data-testid={`fluid-body-row-${b.id}`}>
                          <td>
                            {b.id} · {Math.round(b.density)} ·{' '}
                            {predictedDraft(b.density).floats
                              ? t('fluid.experiment.float')
                              : t('fluid.experiment.sink')}
                            {b.onFloor ? ' (floor)' : ''}
                          </td>
                          <td>
                            {theory.floats ? `${Math.round(theory.draftFraction * 100)}%` : 'sink'}
                          </td>
                          <td>
                            {theory.floats
                              ? `${number((b.submergedFraction - theory.draftFraction) * 100, { maximumFractionDigits: 1 })} pts`
                              : b.submergedFraction > 0.9
                                ? t('fluid.experiment.correct')
                                : '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : null}

            {experimentId === 'pressure-vs-depth' ? (
              <div className="fluid-stack" data-testid="fluid-panel-pressure">
                <h3 className="grav-section__title">{t('fluid.experiment.depthTitle')}</h3>
                <svg
                  className="fluid-graph"
                  viewBox="0 0 240 88"
                  role="img"
                  aria-label={t('fluid.experiment.depthTitle')}
                  data-testid="fluid-pressure-graph"
                >
                  <rect x="0" y="0" width="240" height="88" rx="8" className="grav-graph-bg" />
                  <line x1="20" y1="72" x2="224" y2="72" className="fluid-axis" />
                  <line x1="20" y1="10" x2="20" y2="72" className="fluid-axis" />
                  <line
                    x1="20"
                    y1="72"
                    x2={20 + (1.0 / pressureDepthMax) * 200}
                    y2={72 - (9810 / (1000 * 9.81 * 1.1)) * 60}
                    className="fluid-line-analytic"
                  />
                  {pressureReadingsSvg.map((pt, i) => (
                    <circle key={i} cx={pt.x} cy={pt.y} r="4" className="fluid-dot-measured" />
                  ))}
                  <text x="26" y="83" className="fluid-graph-label">
                    0…1 m depth
                  </text>
                  <text x="154" y="18" className="fluid-graph-label">
                    0…10.8 kPa
                  </text>
                </svg>
                <table className="fluid-table num" data-testid="fluid-pressure-table">
                  <thead>
                    <tr>
                      <th>{t('fluid.experiment.measured')}</th>
                      <th>{t('fluid.experiment.analytic')}</th>
                      <th>{t('fluid.experiment.error')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pressureRows.map((row) => (
                      <tr key={row.depth}>
                        <td>
                          {t('fluid.experiment.depth', {
                            value: `${number(row.depth, { maximumFractionDigits: 2 })} m`,
                          })}{' '}
                          · {pressurePaLabel(row.reading.pressurePa)}
                        </td>
                        <td>{pressurePaLabel(row.expected)}</td>
                        <td>
                          {errorLabel((row.reading.pressurePa - row.expected) / row.expected)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="field-description">{t('fluid.inspector.soundNote')}</p>
              </div>
            ) : null}

            {experimentId === 'archimedes' ? (
              <div className="fluid-stack" data-testid="fluid-panel-archimedes">
                <h3 className="grav-section__title">{t('fluid.experiment.archTitle')}</h3>
                <dl className="grav-readout num">
                  <div>
                    <dt>{t('fluid.experiment.overflowVolume')}</dt>
                    <dd data-testid="fluid-overflow-volume">
                      {archData ? `${archData.overflowVolume.toExponential(3)} m³` : '—'}
                    </dd>
                  </div>
                  <div>
                    <dt>{t('fluid.experiment.submergedVolume')}</dt>
                    <dd data-testid="fluid-submerged-volume">
                      {archData ? `${archData.submergedVolume.toExponential(3)} m³` : '—'}
                    </dd>
                  </div>
                  <div>
                    <dt>{t('fluid.experiment.error')}</dt>
                    <dd data-testid="fluid-arch-error">
                      {archData ? errorLabel(archData.error) : '—'}
                    </dd>
                  </div>
                  <div>
                    <dt>{t('fluid.experiment.measured')}</dt>
                    <dd>
                      {archData
                        ? `${number((bodies.find((b) => b.id === 'wood')?.submergedFraction ?? 0) * 100, { maximumFractionDigits: 1 })}% draft`
                        : '—'}
                    </dd>
                  </div>
                </dl>
                <p className="field-description">{t('fluid.inspector.moleculeNote')}</p>
              </div>
            ) : null}

            {experimentId === 'bernoulli-venturi' && diag?.venturi ? (
              <div className="fluid-stack" data-testid="fluid-panel-venturi">
                <h3 className="grav-section__title">{t('fluid.experiment.venturiTitle')}</h3>
                <p className="field-description num">
                  {t('fluid.experiment.venturiFormula')}: ½·1000·(2² − 1²) = 1500 Pa
                </p>
                <dl className="grav-readout num">
                  <div>
                    <dt>{t('fluid.experiment.measured')}</dt>
                    <dd data-testid="fluid-venturi-measured">
                      {diag.venturi.pressureDropPa.toFixed(1)} Pa
                    </dd>
                  </div>
                  <div>
                    <dt>{t('fluid.experiment.spread')}</dt>
                    <dd data-testid="fluid-venturi-spread">
                      ± {diag.venturi.pressureDropSpreadPa.toFixed(1)} Pa
                    </dd>
                  </div>
                  <div>
                    <dt>{t('fluid.experiment.analytic')}</dt>
                    <dd data-testid="fluid-venturi-analytic">
                      {diag.venturi.analyticDropPa.toFixed(1)} Pa
                    </dd>
                  </div>
                  <div>
                    <dt>{t('fluid.experiment.error')}</dt>
                    <dd data-testid="fluid-venturi-error">
                      {errorLabel(diag.venturi.errorFraction)}
                    </dd>
                  </div>
                  <div>
                    <dt>v₁ / v₂</dt>
                    <dd>
                      {number(diag.venturi.inletVelocityMps, { maximumFractionDigits: 2 })} /{' '}
                      {number(diag.venturi.throatVelocityMps, { maximumFractionDigits: 2 })} m/s
                    </dd>
                  </div>
                </dl>
                <p className="field-description">
                  {t('fluid.inspector.reduceTitle')} · 1D quasi-steady streamline model; samples:{' '}
                  {number(diag.venturi.samples)}
                </p>
              </div>
            ) : null}

            {experimentId === 'torricelli' ? (
              <div className="fluid-stack" data-testid="fluid-panel-torricelli">
                <h3 className="grav-section__title">{t('fluid.experiment.torrTitle')}</h3>
                <dl className="grav-readout num">
                  <div>
                    <dt>{t('fluid.experiment.jetCore')}</dt>
                    <dd data-testid="fluid-torr-core">
                      {torrAvg ? `${number(torrAvg.core, { maximumFractionDigits: 2 })} m/s` : '—'}
                    </dd>
                  </div>
                  <div>
                    <dt>{t('fluid.experiment.jetMean')}</dt>
                    <dd data-testid="fluid-torr-mean">
                      {torrAvg ? `${number(torrAvg.mean, { maximumFractionDigits: 2 })} m/s` : '—'}
                    </dd>
                  </div>
                  <div>
                    <dt>
                      {t('fluid.experiment.torrExpected', {
                        h: `${number(torrLive?.head ?? 0, { maximumFractionDigits: 2 })} m`,
                      })}
                    </dt>
                    <dd data-testid="fluid-torr-expected">
                      {torrAvg
                        ? `${number(torrAvg.expected, { maximumFractionDigits: 2 })} m/s`
                        : '—'}
                    </dd>
                  </div>
                  <div>
                    <dt>{t('fluid.experiment.error')}</dt>
                    <dd data-testid="fluid-torr-error">
                      {torrAvg
                        ? errorLabel(
                            (torrAvg.core - torrAvg.expected) / Math.max(0.01, torrAvg.expected),
                          )
                        : '—'}
                    </dd>
                  </div>
                </dl>
                <svg
                  className="fluid-graph"
                  viewBox="0 0 240 84"
                  role="img"
                  aria-label={t('fluid.experiment.torrTitle')}
                  data-testid="fluid-torr-graph"
                >
                  <rect x="0" y="0" width="240" height="84" rx="8" className="grav-graph-bg" />
                  <path d={torrGraph.expected} fill="none" className="fluid-line-analytic" />
                  <path d={torrGraph.core} fill="none" className="fluid-line-measured" />
                </svg>
                <p className="field-description">{t('fluid.experiment.venaNote')}</p>
              </div>
            ) : null}

            {experimentId === 'communicating-vessels' ? (
              <div className="fluid-stack" data-testid="fluid-panel-communicating">
                <h3 className="grav-section__title">{t('fluid.experiment.commTitle')}</h3>
                <dl className="grav-readout num">
                  <div>
                    <dt>{t('fluid.experiment.leftLevel')}</dt>
                    <dd>{number(commLevels.leftLevel, { maximumFractionDigits: 3 })} m</dd>
                  </div>
                  <div>
                    <dt>{t('fluid.experiment.rightLevel')}</dt>
                    <dd>{number(commLevels.rightLevel, { maximumFractionDigits: 3 })} m</dd>
                  </div>
                  <div>
                    <dt>{t('fluid.experiment.levelDiff')}</dt>
                    <dd data-testid="fluid-comm-diff">
                      {number(Math.abs(commLevels.leftLevel - commLevels.rightLevel), {
                        maximumFractionDigits: 3,
                      })}{' '}
                      m
                    </dd>
                  </div>
                  <div>
                    <dt>{t('fluid.experiment.oneSpacing')}</dt>
                    <dd>{number(spacing, { maximumFractionDigits: 3 })} m</dd>
                  </div>
                </dl>
                <p
                  className={
                    Math.abs(commLevels.leftLevel - commLevels.rightLevel) < spacing
                      ? 'grav-card__ok'
                      : 'field-description'
                  }
                  data-testid="fluid-comm-status"
                >
                  {Math.abs(commLevels.leftLevel - commLevels.rightLevel) < spacing
                    ? t('fluid.experiment.equalized')
                    : t('fluid.experiment.notYet')}
                </p>
                <p className="field-description">{t('fluid.experiment.unequalNote')}</p>
              </div>
            ) : null}

            {experimentId === 'wave-pool' && diag?.heightfield ? (
              <div className="fluid-stack" data-testid="fluid-panel-wave">
                <h3 className="grav-section__title">{t('fluid.experiment.waveTitle')}</h3>
                <svg
                  className="fluid-graph"
                  viewBox="0 0 240 58"
                  role="img"
                  aria-label={t('fluid.experiment.waveTitle')}
                  data-testid="fluid-wave-graph"
                >
                  <rect x="0" y="0" width="240" height="58" rx="8" className="grav-graph-bg" />
                  <path d={waveGraphPath.a} fill="none" className="fluid-line-analytic" />
                  <path d={waveGraphPath.b} fill="none" className="fluid-line-measured" />
                </svg>
                <dl className="grav-readout num">
                  <div>
                    <dt>{t('fluid.experiment.celerityMeasured')}</dt>
                    <dd data-testid="fluid-wave-measured">
                      {waveReading?.measured
                        ? `${number(waveReading.measured, { maximumFractionDigits: 2 })} m/s`
                        : '—'}
                    </dd>
                  </div>
                  <div>
                    <dt>{t('fluid.experiment.celerityTheory')}</dt>
                    <dd data-testid="fluid-wave-theory">
                      {number(
                        waveReading?.theory ??
                          Math.sqrt(9.81 * (docState.fluid?.heightfield?.depthM ?? 0.5)),
                        { maximumFractionDigits: 2 },
                      )}{' '}
                      m/s
                    </dd>
                  </div>
                  <div>
                    <dt>{t('fluid.experiment.error')}</dt>
                    <dd>
                      {waveReading?.measured
                        ? errorLabel(
                            (waveReading.measured - waveReading.theory) / waveReading.theory,
                          )
                        : '—'}
                    </dd>
                  </div>
                  <div>
                    <dt>
                      {t('fluid.experiment.waveMakerOn', {
                        freq: number(diag.heightfield.waveMakerFrequency, {
                          maximumFractionDigits: 1,
                        }),
                        amp: number(diag.heightfield.waveMakerAmplitude, {
                          maximumFractionDigits: 2,
                        }),
                      })}
                    </dt>
                    <dd>{diag.heightfield.waveMakerOn ? 'on' : 'off'}</dd>
                  </div>
                </dl>
                <h4 className="field-label">{t('fluid.experiment.floatDraft')}</h4>
                <dl className="grav-readout num">
                  {diag.heightfield.floats.map((f) => (
                    <div key={f.id}>
                      <dt>
                        {f.id} · {Math.round(f.density)} kg/m³
                      </dt>
                      <dd>
                        {number(f.submergedFraction * 100, { maximumFractionDigits: 1 })}% /{' '}
                        {number((f.density / 1000) * 100, { maximumFractionDigits: 1 })}%
                      </dd>
                    </div>
                  ))}
                </dl>
                <p className="field-description">{t('fluid.inspector.heightfieldLimits')}</p>
              </div>
            ) : null}

            {experimentId === 'laminar-turbulent' && diag?.pipe ? (
              <div className="fluid-stack" data-testid="fluid-panel-pipe">
                <h3 className="grav-section__title">{t('fluid.experiment.pipeTitle')}</h3>
                <div className="grav-card__actions">
                  <button
                    type="button"
                    className={`grav-chip-btn${diag.pipe.deltaPressurePa >= 10 ? ' grav-chip-btn--active' : ''}`}
                    data-testid="fluid-pipe-water"
                    onClick={() => switchPipeFluid('water')}
                  >
                    {t('fluid.experiment.waterHighRe')}
                  </button>
                  <button
                    type="button"
                    className={`grav-chip-btn${diag.pipe.deltaPressurePa < 10 ? ' grav-chip-btn--active' : ''}`}
                    data-testid="fluid-pipe-oil"
                    onClick={() => switchPipeFluid('oil')}
                  >
                    {t('fluid.experiment.oilLaminar')}
                  </button>
                </div>
                <dl className="grav-readout num">
                  <div>
                    <dt>{t('fluid.experiment.flowRate')}</dt>
                    <dd data-testid="fluid-pipe-measured">
                      {diag.pipe.flowRateM3S.toExponential(3)} m³/s
                    </dd>
                  </div>
                  <div>
                    <dt>{t('fluid.experiment.poiseuille')}</dt>
                    <dd data-testid="fluid-pipe-analytic">
                      {diag.pipe.analyticFlowRateM3S.toExponential(3)} m³/s
                    </dd>
                  </div>
                  <div>
                    <dt>{t('fluid.experiment.error')}</dt>
                    <dd data-testid="fluid-pipe-error">{errorLabel(diag.pipe.errorFraction)}</dd>
                  </div>
                  <div>
                    <dt>{t('fluid.experiment.reynolds')}</dt>
                    <dd data-testid="fluid-reynolds">
                      {number(diag.pipe.reynolds, { maximumFractionDigits: 0 })}
                    </dd>
                  </div>
                </dl>
                <p
                  className={diag.pipe.regime === 'laminar' ? 'grav-card__ok' : 'grav-card__err'}
                  data-testid="fluid-pipe-regime"
                >
                  {diag.pipe.regime === 'laminar'
                    ? t('fluid.experiment.regimeLaminar')
                    : diag.pipe.regime === 'transitional'
                      ? t('fluid.experiment.regimeTransitional')
                      : t('fluid.experiment.regimeTurbulent')}
                </p>
                <p className="field-description">{t('fluid.experiment.pipeSwitchNote')}</p>
              </div>
            ) : null}

            {experimentId === 'dam-break' ? (
              <div className="fluid-stack" data-testid="fluid-panel-dam">
                <h3 className="grav-section__title">{t('fluid.experiment.damTitle')}</h3>
                <svg
                  className="fluid-graph"
                  viewBox="0 0 240 88"
                  role="img"
                  aria-label={t('fluid.experiment.damTitle')}
                  data-testid="fluid-dam-graph"
                >
                  <rect x="0" y="0" width="240" height="88" rx="8" className="grav-graph-bg" />
                  <path d={damGraph.band} className="fluid-band" />
                  <path d={damGraph.ritter} fill="none" className="fluid-line-analytic" />
                  <path d={damGraph.measured} fill="none" className="fluid-line-measured" />
                  <text x="24" y="84" className="fluid-graph-label">
                    t · x front
                  </text>
                </svg>
                <dl className="grav-readout num">
                  <div>
                    <dt>{t('fluid.experiment.frontNow')}</dt>
                    <dd data-testid="fluid-dam-front">
                      {number(damNow.front, { maximumFractionDigits: 3 })} m
                    </dd>
                  </div>
                  <div>
                    <dt>{t('fluid.experiment.ritterLine')}</dt>
                    <dd data-testid="fluid-dam-ritter">
                      {number(damNow.ritter, { maximumFractionDigits: 3 })} m
                    </dd>
                  </div>
                  <div>
                    <dt>front / Ritter</dt>
                    <dd data-testid="fluid-dam-ratio">
                      {number(damNow.ratio, { maximumFractionDigits: 2 })}
                    </dd>
                  </div>
                </dl>
                <p className="field-description">{t('fluid.experiment.bandLabel')}</p>
              </div>
            ) : null}

            {experimentId === 'sandbox-pump' ? (
              <div className="fluid-stack" data-testid="fluid-panel-pump">
                <h3 className="grav-section__title">{t('fluid.experiment.pumpTitle')}</h3>
                <dl className="grav-readout num">
                  <div>
                    <dt>{t('fluid.experiment.levelNow')}</dt>
                    <dd data-testid="fluid-pump-level">
                      {number(levelM, { maximumFractionDigits: 3 })} m
                    </dd>
                  </div>
                  <div>
                    <dt>{t('fluid.experiment.threshold')}</dt>
                    <dd>0.34 m</dd>
                  </div>
                  <div>
                    <dt>{t('fluid.experiment.sensorTripped')}</dt>
                    <dd data-testid="fluid-sensor-state">
                      {levelM > 0.34
                        ? t('fluid.experiment.stateOn')
                        : t('fluid.experiment.stateOff')}
                    </dd>
                  </div>
                  <div>
                    <dt>{t('fluid.experiment.pumpState')}</dt>
                    <dd data-testid="fluid-pump-state">
                      {tools.find((tl) => tl.kind === 'pump')?.enabled ? 'on' : 'off'}
                    </dd>
                  </div>
                  <div>
                    <dt>{t('fluid.experiment.emitterState')}</dt>
                    <dd data-testid="fluid-emitter-state">
                      {tools.find((tl) => tl.kind === 'emitter')?.enabled ? 'on' : 'off'}
                    </dd>
                  </div>
                </dl>
                <p className="grav-card__ok" data-testid="fluid-pump-note">
                  {t('fluid.experiment.levelHeld')}
                </p>
              </div>
            ) : null}
          </section>
        </aside>
      ) : (
        <LabPanelTab
          label={t('lab.scenes')}
          side="start"
          testId="lab-tab-fluids-left"
          onOpen={() => setLeftOpen(true)}
        />
      )}

      {inspectorOpen ? (
        <aside
          className="sim-inspector grav-inspector fluid-inspector glass lab-panel-open"
          data-testid="fluid-inspector"
          aria-label={t('fluid.inspector.title')}
        >
          <LabPanelCollapse
            label={t('common.close')}
            testId="lab-collapse-fluids-inspector"
            onClose={() => setInspectorOpen(false)}
          />
          <header className="grav-card__head">
            <h2 className="sim-panel__title">{t('fluid.inspector.title')}</h2>
            <span className="grav-muted num">{mode.toUpperCase()}</span>
          </header>
          <section className="grav-section" data-testid="fluid-probe-section">
            <header className="grav-card__head">
              <h3 className="grav-section__title">{t('fluid.probe.title')}</h3>
              <div className="grav-card__actions">
                <button
                  type="button"
                  className="sim-chip-btn"
                  data-testid="fluid-probe-pin"
                  onClick={pinProbe}
                >
                  {t('fluid.tool.pin')}
                </button>
                <button
                  type="button"
                  className="sim-chip-btn"
                  data-testid="fluid-probe-csv"
                  disabled={probeHistoryRef.current.length === 0}
                  onClick={exportProbeCsv}
                >
                  {t('fluid.probe.exportCsv')}
                </button>
              </div>
            </header>
            {mode === 'sph' ? (
              <>
                <label className="sim-field">
                  <span className="field-label">{t('fluid.probe.x')}</span>
                  <input
                    className="fluid-slider"
                    type="range"
                    min={0}
                    max={dims.widthM}
                    step={spacing * 0.5}
                    value={probe.x}
                    data-testid="fluid-probe-x"
                    onChange={(event) => {
                      const x = Number(event.target.value);
                      const next = { x, y: probeRef.current.y };
                      probeRef.current = next;
                      setProbe(next);
                    }}
                  />
                </label>
                <label className="sim-field">
                  <span className="field-label">{t('fluid.probe.depth')}</span>
                  <input
                    className="fluid-slider"
                    type="range"
                    min={0}
                    max={Math.max(0.05, levelM)}
                    step={spacing * 0.25}
                    value={Math.max(0, Math.min(levelM, levelM - probe.y))}
                    data-testid="fluid-probe-depth"
                    onChange={(event) => {
                      const depth = Number(event.target.value);
                      const next = { x: probeRef.current.x, y: Math.max(0, levelM - depth) };
                      probeRef.current = next;
                      setProbe(next);
                    }}
                  />
                </label>
                <p className="field-description">
                  {probeReading.sampleCount > 0
                    ? t('fluid.probe.sampleCount', {
                        count: number(probeReading.sampleCount),
                        history: number(probeHistoryRef.current.length),
                      })
                    : t('fluid.probe.dry')}
                </p>
                <dl className="grav-readout num">
                  <div>
                    <dt>{t('fluid.probe.pressure')}</dt>
                    <dd data-testid="fluid-probe-pressure">
                      {pressurePaLabel(probeReading.pressurePa)}
                    </dd>
                  </div>
                  <div>
                    <dt>{t('fluid.probe.density')}</dt>
                    <dd data-testid="fluid-probe-density">
                      {number(probeReading.densityKgM3, { maximumFractionDigits: 1 })} kg/m³
                    </dd>
                  </div>
                  <div>
                    <dt>{t('fluid.probe.speed')}</dt>
                    <dd data-testid="fluid-probe-speed">
                      {number(probeReading.speedMps, { maximumFractionDigits: 2 })} m/s
                    </dd>
                  </div>
                  <div>
                    <dt>{t('fluid.probe.flowRate')}</dt>
                    <dd data-testid="fluid-probe-flow">
                      {flowX !== null ? flowLabel(flowSmooth) : '—'}
                    </dd>
                  </div>
                </dl>
                {probeGraphPath ? (
                  <svg
                    className="fluid-graph"
                    viewBox="0 0 240 84"
                    role="img"
                    aria-label={t('fluid.probe.graph')}
                    data-testid="fluid-probe-graph"
                  >
                    <rect x="0" y="0" width="240" height="84" rx="8" className="grav-graph-bg" />
                    <path d={probeGraphPath} fill="none" className="fluid-line-measured" />
                  </svg>
                ) : null}
                {pinned.length > 0 ? (
                  <div data-testid="fluid-pinned-probes">
                    <span className="field-label">{t('fluid.probe.pinned')}</span>
                    {pinnedReadings.map(({ marker, reading }) => (
                      <p key={marker.id} className="field-description num">
                        {marker.id} · {pressurePaLabel(reading.pressurePa)} ·{' '}
                        {number(reading.depthM, { maximumFractionDigits: 2 })} m
                      </p>
                    ))}
                    <button
                      type="button"
                      className="sim-chip-btn"
                      data-testid="fluid-probe-clear"
                      onClick={() => setPinned([])}
                    >
                      {t('fluid.tool.clearProbes')}
                    </button>
                  </div>
                ) : null}
                {flowX !== null ? (
                  <p className="field-description">
                    {t('fluid.probe.flowWindow', {
                      window: number(FLUIDS_CONFIG.probes.flowWindowSec, {
                        maximumFractionDigits: 1,
                      }),
                    })}
                  </p>
                ) : null}
              </>
            ) : (
              <p className="field-description">{t('fluid.probe.empty')}</p>
            )}
          </section>

          <section className="grav-section" data-testid="fluid-inspector-model">
            <h3 className="grav-section__title">{t('fluid.inspector.modelVsReal')}</h3>
            <dl className="grav-readout num">
              <div>
                <dt>{t('fluid.inspector.restDensity')}</dt>
                <dd>{FLUIDS_CONFIG.water.restDensity} kg/m³</dd>
              </div>
              <div>
                <dt>{t('fluid.inspector.spacing')}</dt>
                <dd>{spacing.toFixed(3)} m</dd>
              </div>
              <div>
                <dt>{t('fluid.inspector.soundSpeed')}</dt>
                <dd>
                  {number(docState.fluid?.tank?.c0 ?? FLUIDS_CONFIG.sph.defaultC0, {
                    maximumFractionDigits: 1,
                  })}{' '}
                  m/s
                </dd>
              </div>
              <div>
                <dt>{t('fluid.inspector.realSound')}</dt>
                <dd>{FLUIDS_CONFIG.water.realSoundSpeed} m/s</dd>
              </div>
              <div>
                <dt>{t('fluid.inspector.viscosityModel')}</dt>
                <dd>
                  {docState.fluid?.viscosityModel ?? 'artificial'} (α ={' '}
                  {number(docState.fluid?.tank?.alpha ?? FLUIDS_CONFIG.sph.defaultAlpha, {
                    maximumFractionDigits: 2,
                  })}
                  )
                </dd>
              </div>
              <div>
                <dt>{t('fluid.inspector.viscosityReal')}</dt>
                <dd>{FLUIDS_CONFIG.water.realViscosity.toExponential(1)} Pa·s</dd>
              </div>
              <div>
                <dt>{t('fluid.inspector.surfaceTension')}</dt>
                <dd>
                  {number(
                    docState.fluid?.tank?.surfaceTension ?? FLUIDS_CONFIG.sph.defaultSigmaModel,
                    { maximumFractionDigits: 3 },
                  )}{' '}
                  N/m
                </dd>
              </div>
              <div>
                <dt>{t('fluid.inspector.realSigma')}</dt>
                <dd>{FLUIDS_CONFIG.water.realSurfaceTension} N/m</dd>
              </div>
              <div>
                <dt>{t('fluid.inspector.fluctuation')}</dt>
                <dd>{diag?.sph ? errorLabel(diag.sph.densityFluctuationRms) : '—'}</dd>
              </div>
            </dl>
            <p className="field-description">{t('fluid.inspector.moleculeNote')}</p>
            <p className="field-description">{t('fluid.inspector.soundNote')}</p>
            <p className="field-description">{t('fluid.inspector.capillaryNote')}</p>
            <p className="field-description">{t('fluid.inspector.xsphNote')}</p>
            {mode === 'heightfield' ? (
              <>
                <p className="field-description">{t('fluid.inspector.heightfieldLimits')}</p>
                <p className="field-description">{t('fluid.inspector.heightfieldFloatNote')}</p>
              </>
            ) : null}
            {mode === 'pipe' ? (
              <p className="field-description">{t('fluid.inspector.pipeNote')}</p>
            ) : null}
            {mode === 'venturi' ? (
              <p className="field-description">{t('fluid.inspector.reduceTitle')}</p>
            ) : null}
            {mode === 'sph' ? (
              <div className="grav-section" data-testid="fluid-model-controls">
                <h3 className="grav-section__title">{t('fluid.controls.title')}</h3>
                <label className="sim-field">
                  <span className="field-label">{t('fluid.controls.viscosityModel')}</span>
                  <select
                    className="select"
                    data-testid="fluid-viscosity-model"
                    value={docState.fluid?.viscosityModel ?? 'artificial'}
                    onChange={(event) =>
                      applyFluidModel({
                        viscosityModel: event.target.value === 'morris' ? 'morris' : 'artificial',
                      })
                    }
                  >
                    <option value="artificial">{t('fluid.controls.artificialModel')}</option>
                    <option value="morris">{t('fluid.controls.morrisModel')}</option>
                  </select>
                </label>
                {(docState.fluid?.viscosityModel ?? 'artificial') === 'morris' ? (
                  <label className="sim-field">
                    <span className="field-label num">
                      {t('fluid.controls.morris')}:{' '}
                      {number(docState.fluid?.viscosity ?? FLUIDS_CONFIG.water.realViscosity, {
                        maximumFractionDigits: 4,
                      })}{' '}
                      Pa·s
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={FLUIDS_CONFIG.sph.modelRanges.viscosityMax}
                      step={0.001}
                      value={docState.fluid?.viscosity ?? FLUIDS_CONFIG.water.realViscosity}
                      data-testid="fluid-viscosity"
                      onChange={(event) =>
                        applyFluidModel({ viscosity: Number(event.target.value) })
                      }
                    />
                  </label>
                ) : (
                  <label className="sim-field">
                    <span className="field-label num">
                      {t('fluid.controls.artificial')}:{' '}
                      {number(docState.fluid?.tank?.alpha ?? FLUIDS_CONFIG.sph.defaultAlpha, {
                        maximumFractionDigits: 2,
                      })}
                    </span>
                    <input
                      type="range"
                      min={FLUIDS_CONFIG.sph.modelRanges.alphaMin}
                      max={FLUIDS_CONFIG.sph.modelRanges.alphaMax}
                      step={0.05}
                      value={docState.fluid?.tank?.alpha ?? FLUIDS_CONFIG.sph.defaultAlpha}
                      data-testid="fluid-alpha"
                      onChange={(event) => applyFluidModel({ alpha: Number(event.target.value) })}
                    />
                  </label>
                )}
                <label className="sim-field">
                  <span className="field-label num">
                    {t('fluid.controls.surfaceTension')}:{' '}
                    {number(
                      docState.fluid?.tank?.surfaceTension ?? FLUIDS_CONFIG.sph.defaultSigmaModel,
                      { maximumFractionDigits: 3 },
                    )}{' '}
                    N/m
                  </span>
                  <input
                    type="range"
                    min={FLUIDS_CONFIG.sph.modelRanges.surfaceTensionMin}
                    max={FLUIDS_CONFIG.sph.modelRanges.surfaceTensionMax}
                    step={0.004}
                    value={
                      docState.fluid?.tank?.surfaceTension ?? FLUIDS_CONFIG.sph.defaultSigmaModel
                    }
                    data-testid="fluid-surface-tension"
                    onChange={(event) =>
                      applyFluidModel({ surfaceTension: Number(event.target.value) })
                    }
                  />
                </label>
                <p className="field-description">{t('fluid.controls.note')}</p>
              </div>
            ) : null}
          </section>
        </aside>
      ) : (
        <LabPanelTab
          label={t('fluid.inspector.title')}
          side="end"
          testId="lab-tab-fluids-inspector"
          onOpen={() => setInspectorOpen(true)}
        />
      )}

      {toolsOpen ? (
        <div
          className="fluid-view-bar glass lab-panel-open"
          data-testid="fluid-view-bar"
          role="group"
          aria-label={t('fluid.visual.title')}
        >
          {VISUAL_MODES.map((m) => (
            <button
              key={m}
              type="button"
              className={`grav-chip-btn${visualMode === m ? ' grav-chip-btn--active' : ''}`}
              aria-pressed={visualMode === m}
              data-testid={`fluid-visual-${m}`}
              onClick={() => setVisualMode(m)}
            >
              {t(colorMapLabel(m))}
            </button>
          ))}
          <button
            type="button"
            className={`grav-chip-btn${colorBlindSafe ? ' grav-chip-btn--active' : ''}`}
            aria-pressed={colorBlindSafe}
            data-testid="fluid-colourblind"
            onClick={() => setColorBlindSafe((v) => !v)}
          >
            {t('fluid.visual.colorBlind')}
          </button>
        </div>
      ) : null}

      {visualMode === 'pressure' || visualMode === 'velocity' || visualMode === 'dye' ? (
        <div className="fluid-legend glass" data-testid="fluid-legend">
          <span className="fluid-legend__title">{legendTitle}</span>
          <div
            className="fluid-legend__bar"
            style={{
              background: `linear-gradient(to right, ${mapStops.map((s) => `rgb(${s.rgb[0]},${s.rgb[1]},${s.rgb[2]})`).join(',')})`,
            }}
          />
          <div className="fluid-legend__scale num" style={{ direction: 'ltr' }}>
            <span>{legendMinText}</span>
            <span>{legendMidText}</span>
            <span>{legendMaxText}</span>
          </div>
          <span className="fluid-legend__model">{t('fluid.legend.model')}</span>
        </div>
      ) : visualMode === 'particles' ? (
        <div className="fluid-legend glass" data-testid="fluid-legend">
          <span className="fluid-legend__title">{t('fluid.legend.particles')}</span>
        </div>
      ) : null}

      <section
        className={`time-cluster grav-time-cluster fluid-time-cluster glass${paused ? ' time-cluster--paused' : ''}`}
        aria-label={t('fluid.time.play')}
        data-testid="fluid-time-cluster"
      >
        <div className="time-cluster__row">
          <button
            type="button"
            className="icon-btn icon-btn--primary"
            aria-label={paused ? t('fluid.time.play') : t('fluid.time.pause')}
            data-testid="fluid-play-pause"
            onClick={togglePlay}
          >
            {paused ? '▶' : '❚❚'}
          </button>
          <label className="grav-speed-select">
            <span className="field-label">{t('fluid.time.speed')}</span>
            <select
              className="select"
              value={speed}
              data-testid="fluid-speed"
              onChange={(event) => changeSpeed(Number(event.target.value))}
            >
              {SPEED_OPTIONS.map((v) => (
                <option key={v} value={v}>
                  {v < 1 ? `${v}× (${t('fluid.time.slow')})` : `${v}×`}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="icon-btn"
            aria-label={t('fluid.tool.reset')}
            data-testid="fluid-reset"
            onClick={resetScene}
          >
            ⟲
          </button>
          <output className="time-cluster__clock num" data-testid="fluid-clock">
            {t('fluid.time.clock', { time: timeLabel(diag?.timeSec ?? 0) })}
          </output>
        </div>
      </section>

      {toolsOpen ? (
        <div
          className="grav-dock fluid-dock glass lab-panel-open"
          data-testid="fluid-dock"
          role="toolbar"
          aria-label={t('fluid.lab')}
        >
          <LabPanelCollapse
            label={t('common.close')}
            testId="lab-collapse-fluids-tools"
            onClose={() => setToolsOpen(false)}
          />
          <div className="mech-dock__row">
            <button
              type="button"
              className="icon-btn"
              aria-label={t('fluid.time.rewind')}
              data-testid="fluid-rewind"
              onClick={rewind}
            >
              ⟲
            </button>
            <button
              type="button"
              className="icon-btn"
              aria-label={t('fluid.time.step')}
              data-testid="fluid-step"
              onClick={stepOnce}
            >
              ▸
            </button>
            {mode === 'sph' ? (
              <>
                <button
                  type="button"
                  className={`mech-tool-btn${activeTool === 'probe' ? ' mech-tool-btn--active' : ''}`}
                  aria-pressed={activeTool === 'probe'}
                  data-testid="fluid-tool-probe"
                  title={t('fluid.tool.probeTip')}
                  onClick={() => setActiveTool((v) => (v === 'probe' ? null : 'probe'))}
                >
                  {t('fluid.tool.probe')}
                </button>
                <button
                  type="button"
                  className={`mech-tool-btn${activeTool === 'flow' ? ' mech-tool-btn--active' : ''}`}
                  aria-pressed={activeTool === 'flow'}
                  data-testid="fluid-tool-flow"
                  title={t('fluid.tool.flowTip')}
                  onClick={() => setActiveTool((v) => (v === 'flow' ? null : 'flow'))}
                >
                  {t('fluid.tool.flow')}
                </button>
              </>
            ) : null}
            {tools
              .filter((tl) => tl.kind === 'emitter')
              .slice(0, 1)
              .map((tl) => (
                <button
                  key={tl.id}
                  type="button"
                  className={`mech-tool-btn${tl.enabled ? ' mech-tool-btn--active' : ''}`}
                  data-testid="fluid-tool-pour"
                  aria-pressed={tl.enabled}
                  onClick={() => toggleTool(tl.id, tl.kind)}
                >
                  {t('fluid.tool.pour')}
                </button>
              ))}
            {mode !== 'sph' && mode !== 'heightfield' ? null : experimentId !== 'guided' ? (
              <button
                type="button"
                className="mech-tool-btn"
                data-testid="fluid-tool-drop"
                onClick={dropSelected}
              >
                {t('fluid.tool.drop')}
              </button>
            ) : null}
            {tools
              .filter((tl) => tl.kind === 'drain')
              .slice(0, 1)
              .map((tl) => (
                <button
                  key={tl.id}
                  type="button"
                  className={`mech-tool-btn${tl.enabled ? ' mech-tool-btn--active' : ''}`}
                  data-testid="fluid-tool-drain"
                  aria-pressed={tl.enabled}
                  onClick={() => toggleTool(tl.id, tl.kind)}
                >
                  {t('fluid.tool.drain')}
                </button>
              ))}
            {experimentId !== 'sandbox-pump'
              ? tools
                  .filter((tl) => tl.kind === 'pump')
                  .slice(0, 1)
                  .map((tl) => (
                    <button
                      key={tl.id}
                      type="button"
                      className={`mech-tool-btn${tl.enabled ? ' mech-tool-btn--active' : ''}`}
                      data-testid="fluid-tool-pump"
                      aria-pressed={tl.enabled}
                      onClick={() => toggleTool(tl.id, tl.kind)}
                    >
                      {t('fluid.tool.pump')}
                    </button>
                  ))
              : null}
            {tools
              .filter((tl) => tl.kind === 'stirrer')
              .slice(0, 1)
              .map((tl) => (
                <button
                  key={tl.id}
                  type="button"
                  className={`mech-tool-btn${tl.enabled ? ' mech-tool-btn--active' : ''}`}
                  data-testid="fluid-tool-stir"
                  aria-pressed={tl.enabled}
                  onClick={() => toggleTool(tl.id, tl.kind)}
                >
                  {t('fluid.tool.stir')}
                </button>
              ))}
            {tools
              .filter((tl) => tl.kind === 'rain')
              .slice(0, 1)
              .map((tl) => (
                <button
                  key={tl.id}
                  type="button"
                  className={`mech-tool-btn${tl.enabled ? ' mech-tool-btn--active' : ''}`}
                  data-testid="fluid-tool-rain"
                  aria-pressed={tl.enabled}
                  onClick={() => toggleTool(tl.id, tl.kind)}
                >
                  {t('fluid.tool.rain')}
                </button>
              ))}
            {tools
              .filter((tl) => tl.kind === 'waveMaker')
              .slice(0, 1)
              .map((tl) => (
                <button
                  key={tl.id}
                  type="button"
                  className={`mech-tool-btn${tl.enabled ? ' mech-tool-btn--active' : ''}`}
                  data-testid="fluid-tool-wave"
                  aria-pressed={tl.enabled}
                  onClick={() => toggleTool(tl.id, tl.kind)}
                >
                  {t('fluid.tool.wave')}
                </button>
              ))}
            {mode === 'heightfield' ? (
              <button
                type="button"
                className="mech-tool-btn"
                data-testid="fluid-pulse"
                onClick={() =>
                  applyCmd({
                    type: 'fluidPulse',
                    x: (docState.fluid?.heightfield?.sizeM ?? 4) / 2,
                    y: (docState.fluid?.heightfield?.sizeM ?? 4) / 2,
                    amplitude: 0.035,
                    radiusM: 0.4,
                  })
                }
              >
                Pulse
              </button>
            ) : null}
            <button
              type="button"
              className="mech-tool-btn"
              data-testid="fluid-presets-dock"
              onClick={() => {
                setFailedFile(null);
                setPresetsOpen(true);
              }}
            >
              {t('fluid.tool.presets')}
            </button>
            <button
              type="button"
              className="mech-tool-btn"
              data-testid="fluid-guided-dock"
              onClick={startGuided}
            >
              {t('fluid.tool.guided')}
            </button>
          </div>
          <p className="field-description fluid-dock__hint">
            {mode === 'sph'
              ? activeTool === 'probe'
                ? t('fluid.tool.probeTip')
                : activeTool === 'flow'
                  ? t('fluid.tool.flowTip')
                  : t('fluid.legend.particles')
              : mode === 'heightfield'
                ? t('fluid.inspector.heightfieldLimits')
                : mode === 'venturi'
                  ? t('fluid.inspector.reduceTitle')
                  : t('fluid.experiment.pipeSwitchNote')}
          </p>
        </div>
      ) : (
        <LabPanelTab
          label={t('lab.tools')}
          side="startBottom"
          testId="lab-tab-fluids-tools"
          onOpen={() => setToolsOpen(true)}
        />
      )}

      <Dialog
        open={presetsOpen}
        title={t('fluid.presets.title')}
        onClose={() => setPresetsOpen(false)}
        size="lg"
        closeLabel={labels.closeLabel}
        closeTooltip={labels.closeTooltip}
      >
        <p className="field-description num">
          {t('fluid.presets.count', { count: number(FLUID_EXPERIMENTS.length) })}
        </p>
        <div className="grav-preset-grid" data-testid="fluid-preset-dialog">
          {FLUID_EXPERIMENTS.map((entry) => (
            <button
              key={entry.file}
              type="button"
              className="grav-preset-card glass"
              data-preset-id={entry.id}
              data-testid={`fluid-preset-${entry.id}`}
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
            data-testid="fluid-preset-guided"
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

      <MissionOverlay lab="fluids" />

      <span className="sr-only" data-testid="fluid-ready">
        {ready ? 'true' : 'false'}
      </span>
      <span className="sr-only" data-testid="fluid-mode">
        {mode}
      </span>
      <span className="sr-only" data-testid="fluid-step-index">
        {number(diag?.stepIndex ?? 0)}
      </span>
      <span className="sr-only" data-testid="fluid-time">
        {(diag?.timeSec ?? 0).toFixed(6)}
      </span>
      <span className="sr-only" data-testid="fluid-level">
        {levelM.toFixed(4)}
      </span>
      <span className="sr-only" data-testid="fluid-preset">
        {experimentId}
      </span>
      <span className="sr-only" data-testid="fluid-guided-step-value">
        {number(guidedStep)}
      </span>
    </div>
  );
}
