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
import { GRAVITY_CONFIG } from '../config/gravity';
import { QUALITY_TIERS, guessInitialTier, type QualityTier } from '../config/quality';
import { RENDER_CONFIG } from '../config/render';
import { SIM_CONFIG } from '../config/sim';
import {
  Button,
  Dialog,
  IconPlay,
  IconRefresh,
  Tooltip,
  useDialogLabels,
} from '../design/components';
import { isDarkSystemPreference, resolveTheme } from '../design/themes';
import { useI18n, type TranslationKey } from '../i18n';
import { mapGravity } from '../missions/lab-mappers';
import { startMissionForLab } from '../missions/loader';
import { toTierProbe, type Capabilities } from '../platform/capabilities';
import { createRenderer } from '../render/renderer';
import { SimulationClient } from '../sim/client';
import { SimulationEngine } from '../sim/engine';
import {
  predictTrajectory as predictTrajectoryPoints,
  type GravityBodyState,
  type GravityDiagnostics,
} from '../sim/gravity/core';
import {
  geostationaryRadius,
  hohmannTransfer,
  rocheLimit,
  transitCurve,
  transitFluxAt,
  type KeplerElements,
} from '../sim/gravity/kepler';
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
  buildGravityProbeCsv as buildGravityProbeCsvLocal,
  measuredPeriodFromSamples as measuredPeriodFromSamplesLocal,
} from './gravity/csv';
import { makeFormatters } from './gravity/format';
import {
  applyFramePosition,
  barycentre,
  bodyStatesMap,
  buildEditorScene,
  buildGuidedStarOnlyScene,
  buildSceneDescriptor,
  buildTransformsMap,
  cloneDoc,
  entityBodyKind,
  GRAV_ACCENT,
  gravityEnv,
  isHiddenEntity,
  makeCircularVelocity,
  makeEscapeVelocity,
  massFactorOf,
  pickBodyByRay,
  presetIdOf,
  relativeToPrimary,
  scaleFactorOf,
  scenePointFromScreenRay,
  searchableBodies,
  suggestNewBody,
  timeFactorOf,
  updateEntityMass,
  updateEntityPositionVelocity,
  updateEntityVelocity,
  withEntity,
  type FrameState,
  type PrimaryRelative,
} from './gravity/helpers';
import { GalaxyCanvas, GravityOverlay, type PredictionOverlay } from './gravity/Overlay';
import { LabPanelCollapse, LabPanelTab } from './LabPanelTab';
import { MissionOverlay } from './MissionOverlay';
import { readScreenshotParams } from './screenshot-mode';
import type { RendererHandle } from '../render/types';
import type { GravityEnvIR, SceneDocument, Vec3 } from '../sim/ir';

const PRESET_URLS = import.meta.glob('../content/gravity/*.physia.json', {
  query: '?url',
  import: 'default',
  eager: true,
}) as Record<string, string>;

const GUIDED_STORAGE_KEY = 'physia.gravity.guided.v1';
const PLACE_DEPTH_STEP_M = 0.5;

type LabTool = 'select' | 'place' | 'velocity';

interface ProbeSample {
  readonly timeSec: number;
  readonly distanceM: number;
  readonly speedMps: number;
  readonly specificEnergy: number;
  readonly angularMomentum: number;
  readonly periodSec: number | null;
}

interface UiDiagnosticsState {
  readonly diag: GravityDiagnostics | null;
  readonly bodies: readonly GravityBodyState[];
  readonly stepIndex: number;
  readonly simTimeSec: number;
  readonly hash: string;
  readonly droppedMs: number;
}

interface VelocityDragState {
  readonly pointerId: number;
  readonly entityId: string;
  readonly startBody: Vec3;
  readonly planeY: number;
  readonly velocityPerSceneUnit: number;
  readonly tipScreen: { readonly x: number; readonly y: number };
  readonly velocity: Vec3;
  readonly primary: PrimaryRelative;
}

interface BridgeState {
  readonly ready: boolean;
  readonly preset: string;
  readonly selectedId: string | null;
  readonly stepIndex: number;
  readonly simTime: number;
  readonly hash: string;
  readonly bodies: number;
  readonly mergedTotal: number;
  readonly method: string;
  readonly energyDrift: number;
  readonly kepler: KeplerElements | null;
  readonly predictionPoints: number;
  readonly predictionTruncated: boolean;
  readonly guidedStep: number;
  readonly tool: string;
  readonly frame: string;
  readonly zoom: number;
  readonly project: (id: string) => { readonly x: number; readonly y: number } | null;
  readonly bodyPosition: (id: string) => readonly [number, number, number] | null;
  readonly predictionEnd: { readonly x: number; readonly y: number } | null;
}

declare global {
  interface Window {
    __physiaGravity?: BridgeState;
  }
}

function presetFileForScene(scene: string | null): string | null {
  if (!scene) return null;
  if (scene === 'gravity-editor' || scene === 'gravity-guide') return null;
  if (scene === 'gravity-solar') return '04-full-solar.physia.json';
  if (scene === 'gravity-galaxy') return '07-galaxy-collision.physia.json';
  if (scene === 'gravity-earthmoon') return '02-earth-moon.physia.json';
  if (scene === 'gravity-figure8') return '06-figure-eight.physia.json';
  if (scene === 'gravity-hohmann') return '08-hohmann-leo-geo.physia.json';
  if (scene === 'gravity-lagrange') return '09-lagrange-playground.physia.json';
  if (scene === 'gravity-binary') return '05-binary-stars.physia.json';
  if (scene === 'gravity-inner-solar') return '03-inner-solar.physia.json';
  if (scene === 'gravity-escape') return '10-escape-velocity.physia.json';
  if (scene === 'gravity-apple') return '01-apple-drop.physia.json';
  return null;
}

function presetUrl(file: string): string | null {
  const entry = Object.entries(PRESET_URLS).find(([path]) => path.endsWith(file));
  return entry ? entry[1] : null;
}

function guessScreenshotSteps(scene: string | null): number {
  if (scene === 'gravity-galaxy') return 2;
  if (scene === 'gravity-solar') return 220;
  if (scene === 'gravity-edge' || scene === 'gravity-editor' || scene === 'gravity-guide')
    return 120;
  if (scene === 'gravity-earthmoon') return 180;
  if (scene === 'gravity-hohmann') return 60;
  if (scene === 'gravity-lagrange') return 500;
  if (scene === 'gravity-escape') return 40;
  return 80;
}

function readGuidedProgress(): number {
  try {
    const raw = localStorage.getItem(GUIDED_STORAGE_KEY);
    if (!raw) return 0;
    const parsed = JSON.parse(raw) as { step?: number };
    return typeof parsed.step === 'number' && parsed.step >= 0 && parsed.step <= 5
      ? Math.floor(parsed.step)
      : 0;
  } catch {
    return 0;
  }
}

function saveGuidedProgress(step: number): void {
  try {
    localStorage.setItem(GUIDED_STORAGE_KEY, JSON.stringify({ step }));
  } catch {
    // localStorage optional
  }
}

export function GravityLab({ capabilities }: { readonly capabilities: Capabilities }) {
  const { t, language, number } = useI18n();
  const format = useMemo(
    () => makeFormatters(number as never, t as never, language),
    [number, t, language],
  );
  const settings = useSettingsStore((state) => state.settings);
  const pushToast = useToastStore((state) => state.pushToast);
  const labels = useDialogLabels();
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
  const reducedMotion = settings.reducedMotion || capabilities.prefersReducedMotion;
  const initialTier: QualityTier = useMemo(() => {
    if (screenshot.tier) return screenshot.tier;
    if (settings.quality !== 'auto') return settings.quality;
    return guessInitialTier(toTierProbe(capabilities)) ?? 'low';
  }, [capabilities, screenshot.tier, settings.quality]);
  const tierRef = useRef<QualityTier>(initialTier);
  tierRef.current = initialTier;
  const themeRef = useRef(effectiveTheme);
  themeRef.current = effectiveTheme;

  const [docState, setDocState] = useState<SceneDocument>(() => buildEditorScene());
  const docRef = useRef(docState);
  docRef.current = docState;
  const [selectedId, setSelectedId] = useState<string | null>('editor-planet');
  const selectedRef = useRef<string | null>(selectedId);
  selectedRef.current = selectedId;
  const [tool, setTool] = useState<LabTool>('select');
  const toolRef = useRef<LabTool>(tool);
  toolRef.current = tool;
  const [paused, setPaused] = useState(true);
  const pausedRef = useRef(true);
  pausedRef.current = paused;
  const [speed, setSpeed] = useState<number>(1e6);
  const speedRef = useRef(speed);
  speedRef.current = speed;
  const [frameMode, setFrameMode] = useState<'inertial' | 'follow' | 'rotating'>('inertial');
  const frameModeRef = useRef(frameMode);
  frameModeRef.current = frameMode;
  const [followId, setFollowId] = useState<string | null>(null);
  const followIdRef = useRef<string | null>(null);
  followIdRef.current = followId;
  const [showTrails, setShowTrails] = useState(true);
  const [showGrid, setShowGrid] = useState(true);
  const [showLensing, setShowLensing] = useState(false);
  const [showLabels, setShowLabels] = useState(true);
  const [presetsOpen, setPresetsOpen] = useState(false);
  const [leftOpen, setLeftOpen] = useLabPanelState('gravity', 'left');
  const [inspectorOpen, setInspectorOpen] = useLabPanelState('gravity', 'inspector');
  const [toolsOpen, setToolsOpen] = useLabPanelState('gravity', 'tools');
  const [presetLoading, setPresetLoading] = useState(false);
  const [presetLoadError, setPresetLoadError] = useState<string | null>(null);
  const [ui, setUi] = useState<UiDiagnosticsState>({
    diag: null,
    bodies: [],
    stepIndex: 0,
    simTimeSec: 0,
    hash: '',
    droppedMs: 0,
  });
  const uiRef = useRef(ui);
  uiRef.current = ui;
  const [tick, setTick] = useState(0);
  const tickRef = useRef(0);
  const [ready, setReady] = useState(false);
  const [workerError, setWorkerError] = useState<string | null>(null);
  const [selectedPreview, setSelectedPreview] = useState<PrimaryRelative | null>(null);
  const [prediction, setPrediction] = useState<PredictionOverlay | null>(null);
  const [predictionNote, setPredictionNote] = useState<string | null>(null);
  const [arrowState, setArrowState] = useState<{
    readonly tipScreen: { readonly x: number; readonly y: number };
    readonly speed: number;
    readonly boundLabel: 'bound' | 'escaping' | 'borderline';
  } | null>(null);
  const [placeDepth, setPlaceDepth] = useState(0);
  const placeDepthRef = useRef(0);
  placeDepthRef.current = placeDepth;
  const [fieldValues, setFieldValues] = useState({ mass: '', vx: '', vy: '', vz: '' });
  const [massUnit, setMassUnit] = useState<'kg' | 'earth' | 'sun'>('kg');
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [appliedFormula, setAppliedFormula] = useState<string | null>(null);
  const [guidedOn, setGuidedOn] = useState<boolean>(false);
  const [guidedStep, setGuidedStep] = useState<number>(0);
  const [guidedDone, setGuidedDone] = useState<boolean>(false);
  const [guidedVerified, setGuidedVerified] = useState<boolean>(false);
  const [guidedCheck, setGuidedCheck] = useState<string | null>(null);
  const [guidedError, setGuidedError] = useState<string | null>(null);
  const [probeSamples, setProbeSamples] = useState<readonly ProbeSample[]>([]);
  const [probeOpen, setProbeOpen] = useState(true);
  const [bodySearch, setBodySearch] = useState('');
  const [hohmannBurns, setHohmannBurns] = useState({
    burn1: false,
    burn2: false,
    dv1: 0,
    dv2: 0,
    message: '',
  });
  const [escapeSlider, setEscapeSlider] = useState<number | null>(null);
  const [appleUniform, setAppleUniform] = useState(false);
  const [baseDoc, setBaseDoc] = useState<SceneDocument>(() => buildEditorScene());
  const baseDocRef = useRef(baseDoc);
  baseDocRef.current = baseDoc;
  const sessionRef = useRef(0);

  const clientRef = useRef<SimulationClient | null>(null);
  const engineRef = useRef<SimulationEngine | null>(null);
  const handleRef = useRef<RendererHandle | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const latestStateRef = useRef<{
    prev: Float64Array;
    curr: Float64Array;
    alpha: number;
    stepIndex: number;
    simTime: number;
    hash: string;
    droppedMs: number;
  } | null>(null);
  const bodiesRef = useRef<readonly GravityBodyState[]>([]);
  const predictionInfoRef = useRef<{ readonly points: number; readonly truncated: boolean }>({
    points: 0,
    truncated: false,
  });
  const trailsRef = useRef<Map<string, Vec3[]>>(new Map());
  const probeRef = useRef<ProbeSample[]>([]);
  const probeKeyRef = useRef<string>('');
  const lastUiRef = useRef(0);
  const dragRef = useRef<VelocityDragState | null>(null);
  const gestureRef = useRef<{
    readonly mode: 'orbit' | 'pan';
    readonly pointerId: number;
    lastX: number;
    lastY: number;
  } | null>(null);
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchRef = useRef<number | null>(null);
  const hoverPlaceRef = useRef<{ x: number; y: number } | null>(null);
  const initialDocLoadedRef = useRef(false);
  const startGuidedRef = useRef<() => void>(() => undefined);

  const scaleFactor = scaleFactorOf(docState);
  const env = gravityEnv(docState);
  const presetId = presetIdOf(docState);
  const presetMeta = docState.meta?.preset;
  const timeFactor = timeFactorOf(docState);
  const massFactor = massFactorOf(docState);
  const isGalaxy = ui.bodies.length > 300 || presetId === 'galaxy-collision';
  const bodies = ui.bodies;
  const selectedBody = selectedId
    ? (bodies.find((b) => b.id === selectedId && b.alive) ?? null)
    : null;

  const frameState: FrameState = useMemo(() => {
    let rotatingCenter: Vec3 = [0, 0, 0];
    let rotatingAngle = 0;
    if (frameMode === 'rotating') {
      const bc = barycentre(
        bodies
          .filter((b) => b.alive)
          .map((b) => ({ massKg: b.massKg, position: b.position, fixed: b.fixed })),
      );
      rotatingCenter = bc.position;
      let lY = 0;
      let inertia = 0;
      for (const b of bodies) {
        if (!b.alive || b.fixed) continue;
        const rx = b.position[0] - bc.position[0];
        const rz = b.position[2] - bc.position[2];
        lY += b.massKg * (rz * b.velocity[0] - rx * b.velocity[2]);
        inertia += b.massKg * (rx * rx + rz * rz);
      }
      const omega = Math.abs(inertia) > 1e-30 ? lY / inertia : 0;
      rotatingAngle = -omega * ui.simTimeSec;
    }
    const followBody =
      frameMode === 'follow' && followId
        ? bodies.find((b) => b.id === followId && b.alive)
        : undefined;
    return {
      frame:
        frameMode === 'rotating'
          ? 'rotating'
          : followId && frameMode === 'follow'
            ? 'follow'
            : 'inertial',
      followPosition: followBody ? followBody.position : null,
      rotatingAngle,
      rotatingCenter,
      ...(docState.meta?.preset?.displayWarpSqrtUnits
        ? { warpSqrtUnits: docState.meta.preset.displayWarpSqrtUnits }
        : {}),
    };
  }, [frameMode, followId, bodies, ui.simTimeSec, docState.meta?.preset?.displayWarpSqrtUnits]);
  const frameStateRef = useRef(frameState);
  frameStateRef.current = frameState;

  const currentDisplayTransforms = useCallback(
    (doc: SceneDocument, bodyList: readonly GravityBodyState[], state: FrameState) => {
      const map = bodyStatesMap({ bodies: bodyList } as never);
      return buildTransformsMap(doc, map, state, scaleFactorOf(doc));
    },
    [],
  );
  void currentDisplayTransforms;

  const publishBridge = useCallback(
    (extra?: { readonly predictionPoints?: number; readonly predictionTruncated?: boolean }) => {
      if (!debugEnabled || typeof window === 'undefined') return;
      const doc = docRef.current;
      const state = latestStateRef.current;
      const sel = selectedRef.current;
      const primaryRel = sel ? relativeToPrimary(sel, bodiesRef.current, gravityEnv(doc).G) : null;
      const scale = scaleFactorOf(doc);
      window.__physiaGravity = {
        ready: initialDocLoadedRef.current,
        preset: presetIdOf(doc),
        selectedId: sel,
        stepIndex: state?.stepIndex ?? 0,
        simTime: state?.simTime ?? 0,
        hash: state?.hash ?? '',
        bodies: bodiesRef.current.filter((b) => b.alive).length,
        mergedTotal: uiRef.current.diag?.mergedTotal ?? 0,
        method: uiRef.current.diag?.method ?? 'direct',
        energyDrift: uiRef.current.diag?.energyDriftFraction ?? 0,
        kepler: primaryRel?.elements ?? null,
        predictionPoints: extra?.predictionPoints ?? predictionInfoRef.current.points,
        predictionTruncated: extra?.predictionTruncated ?? predictionInfoRef.current.truncated,
        guidedStep,
        tool: toolRef.current,
        frame: frameStateRef.current.frame,
        zoom: 1,
        bodyPosition: (id: string) => {
          const body = bodiesRef.current.find((b) => b.id === id && b.alive);
          return body ? ([body.position[0], body.position[1], body.position[2]] as const) : null;
        },
        project: (id: string) => {
          const body = bodiesRef.current.find((b) => b.id === id && b.alive);
          if (!body) return null;
          const p = applyFramePosition(body.position, frameStateRef.current, scale);
          const s = handleRef.current?.projectToScreen(p);
          return s && s.visible ? { x: s.x, y: s.y } : null;
        },
        predictionEnd: (() => {
          const pts = (window as unknown as { __physiaGravityPrediction?: readonly Vec3[] })
            .__physiaGravityPrediction;
          const last = pts?.[pts.length - 1];
          if (!last) return null;
          const s = handleRef.current?.projectToScreen(
            applyFramePosition(last, frameStateRef.current, scale),
          );
          return s && s.visible ? { x: s.x, y: s.y } : null;
        })(),
      };
    },
    [debugEnabled, guidedStep],
  );
  const publishBridgeRef = useRef(publishBridge);
  publishBridgeRef.current = publishBridge;

  const updateArrowForSelected = useCallback(
    (doc: SceneDocument, bodyList: readonly GravityBodyState[], selId: string | null) => {
      if (dragRef.current) return;
      const handle = handleRef.current;
      const body = selId ? bodyList.find((b) => b.id === selId && b.alive) : undefined;
      if (!handle || !body || body.fixed) {
        setArrowState(null);
        return;
      }
      const rel = relativeToPrimary(selId, bodyList, gravityEnv(doc).G);
      if (!rel || !(rel.mu > 0) || body.massKg <= 0) {
        setArrowState(null);
        return;
      }
      const scale = scaleFactorOf(doc);
      const rPhys = Math.hypot(rel.relPosition[0], rel.relPosition[1], rel.relPosition[2]);
      const rScene = rPhys / scale;
      const vCirc = Math.sqrt(rel.mu / Math.max(rPhys, 1e-12));
      const arrowSeconds = (0.55 * Math.max(rScene, 0.2)) / Math.max(vCirc, 1e-12);
      const endPhys: Vec3 = [
        body.position[0] + body.velocity[0] * arrowSeconds,
        body.position[1] + body.velocity[1] * arrowSeconds,
        body.position[2] + body.velocity[2] * arrowSeconds,
      ];
      const endScene = applyFramePosition(endPhys, frameStateRef.current, scale);
      const tip = handle.projectToScreen(endScene);
      const startScene = applyFramePosition(body.position, frameStateRef.current, scale);
      const start = handle.projectToScreen(startScene);
      if (!tip || !start || !tip.visible || !start.visible) {
        setArrowState(null);
        return;
      }
      const speed = Math.hypot(body.velocity[0], body.velocity[1], body.velocity[2]);
      const e = rel.elements.specificEnergy;
      const pe = Math.abs(rel.mu / Math.max(rPhys, 1e-12));
      const relRatio = pe > 0 ? Math.abs(e) / pe : 1;
      const boundLabel: 'bound' | 'escaping' | 'borderline' =
        relRatio < 1e-9 ? 'borderline' : e < 0 ? 'bound' : 'escaping';
      setArrowState({ tipScreen: { x: tip.x, y: tip.y }, speed, boundLabel });
    },
    [],
  );

  const computePredictionFor = useCallback(
    (doc: SceneDocument, selId: string | null, velocityOverride?: Vec3) => {
      const g = gravityEnv(doc);
      const bodyList = bodiesRef.current;
      if (!selId) {
        setPrediction(null);
        setPredictionNote(null);
        setSelectedPreview(null);
        return;
      }
      const body = bodyList.find((b) => b.id === selId && b.alive);
      if (!body) {
        setPrediction(null);
        setPredictionNote(null);
        setSelectedPreview(null);
        predictionInfoRef.current = { points: 0, truncated: false };
        return;
      }
      if (body.massKg <= 0) {
        setSelectedPreview(null);
        setPrediction(null);
        setPredictionNote(t('grav.editor.noPrimary'));
        return;
      }
      const rel = relativeToPrimary(selId, bodyList, g.G);
      setSelectedPreview(rel);
      if (!rel || !rel.primary) {
        setPrediction(null);
        setPredictionNote(null);
        return;
      }
      const others = bodyList.filter((b) => b.alive && b.id !== selId && b.massKg > 0);
      if (others.length > 300) {
        setPrediction(null);
        setPredictionNote(t('grav.editor.predictionUnavailable'));
        predictionInfoRef.current = { points: 0, truncated: false };
        publishBridge({ predictionPoints: 0, predictionTruncated: false });
        return;
      }
      const startVel = velocityOverride ?? body.velocity;
      const period = rel.elements.period;
      const horizonSteps =
        period !== null && period > 0
          ? Math.min(GRAVITY_CONFIG.preview.maxSteps, Math.max(8, Math.ceil(period / g.dtSeconds)))
          : GRAVITY_CONFIG.preview.maxSteps;
      const steps = Math.min(GRAVITY_CONFIG.preview.maxSteps, horizonSteps);
      const sampleEvery = Math.max(1, Math.ceil(steps / GRAVITY_CONFIG.preview.maxPoints));
      const pts = predictTrajectoryPoints(
        others.map((b) => ({ massKg: b.massKg, position: b.position })),
        { position: body.position, velocity: startVel },
        {
          G: g.G,
          softeningM: g.softeningM,
          integrator: g.integrator,
          dtSeconds: g.dtSeconds,
          steps,
          sampleEvery,
        },
      );
      const truncated =
        period !== null && period > 0 && period / g.dtSeconds > GRAVITY_CONFIG.preview.maxSteps;
      const relTo = (p: Vec3): Vec3 => [
        p[0] - (rel.primary?.position[0] ?? 0),
        p[1] - (rel.primary?.position[1] ?? 0),
        p[2] - (rel.primary?.position[2] ?? 0),
      ];
      let peri: Vec3 | null = null;
      let apo: Vec3 | null = null;
      let minR = Infinity;
      let maxR = -Infinity;
      for (const p of pts) {
        const rp = relTo(p);
        const r = Math.hypot(rp[0], rp[1], rp[2]);
        if (r < minR) {
          minR = r;
          peri = p;
        }
        if (r > maxR) {
          maxR = r;
          apo = p;
        }
      }
      if (!rel.elements.bound) apo = null;
      const overlay: PredictionOverlay = {
        points: pts,
        truncated,
        bound: rel.elements.bound,
        peri,
        apo,
        primaryId: rel.primary.id,
      };
      setPrediction(overlay);
      setPredictionNote(
        truncated
          ? t('grav.editor.predictionTruncated', { steps: number(steps) })
          : t('grav.editor.predictionFrozen'),
      );
      predictionInfoRef.current = { points: pts.length, truncated };
      (
        window as unknown as { __physiaGravityPrediction?: readonly Vec3[] }
      ).__physiaGravityPrediction = pts;
      publishBridge({ predictionPoints: pts.length, predictionTruncated: truncated });
    },
    [number, publishBridge, t],
  );

  const updateTrails = useCallback((doc: SceneDocument, bodyList: readonly GravityBodyState[]) => {
    if (bodyList.length > 300) return;
    const tier = tierRef.current;
    const maxTotal = GRAVITY_CONFIG.trails.maxPointsByTier[tier];
    const trailBodies = bodyList.filter((b) => b.alive && b.trail && b.massKg > 0);
    const perBody = Math.max(
      GRAVITY_CONFIG.trails.minPoints,
      Math.floor(maxTotal / Math.max(1, trailBodies.length)),
    );
    const maxLen = Math.min(GRAVITY_CONFIG.trails.defaultLengthSteps, perBody);
    const activeIds = new Set(
      doc.entities
        .filter((e) => e.kind === 'grav-body' && e.options?.trail !== false)
        .map((e) => e.id),
    );
    const map = trailsRef.current;
    for (const id of [...map.keys()]) {
      if (!activeIds.has(id)) map.delete(id);
    }
    for (const b of trailBodies) {
      if (!activeIds.has(b.id)) continue;
      const list = map.get(b.id) ?? [];
      const last = list[list.length - 1];
      if (
        !last ||
        Math.hypot(b.position[0] - last[0], b.position[1] - last[1], b.position[2] - last[2]) > 0
      ) {
        list.push([b.position[0], b.position[1], b.position[2]]);
      }
      while (list.length > maxLen) list.shift();
      map.set(b.id, list);
    }
  }, []);

  const recordProbe = useCallback(
    (
      doc: SceneDocument,
      bodyList: readonly GravityBodyState[],
      simTime: number,
      stepIndex: number,
    ) => {
      const sel = selectedRef.current;
      const key = `${doc.id}:${sel ?? ''}`;
      if (probeKeyRef.current !== key) {
        probeKeyRef.current = key;
        probeRef.current = [];
        setProbeSamples([]);
      }
      if (!sel) return;
      const rel = relativeToPrimary(sel, bodyList, gravityEnv(doc).G);
      const body = bodyList.find((b) => b.id === sel && b.alive);
      if (!rel || !body) return;
      const distanceM = Math.hypot(rel.relPosition[0], rel.relPosition[1], rel.relPosition[2]);
      const speedMps = Math.hypot(body.velocity[0], body.velocity[1], body.velocity[2]);
      const sample: ProbeSample = {
        timeSec: simTime,
        distanceM,
        speedMps,
        specificEnergy: rel.elements.specificEnergy,
        angularMomentum: rel.elements.specificAngularMomentum,
        periodSec: rel.elements.period,
      };
      const prev = probeRef.current;
      const last = prev[prev.length - 1];
      if (last && Math.abs(last.timeSec - simTime) < 1e-9) return;
      const next = [...prev, sample].slice(-GRAVITY_CONFIG.diagnostics.historySamples);
      probeRef.current = next;
      if (stepIndex % 1 === 0) {
        setProbeSamples(next);
      }
    },
    [],
  );

  const updateFromLocalEngine = useCallback(
    (
      doc: SceneDocument,
      diag: GravityDiagnostics,
      stepIndex: number,
      simTime: number,
      hash: string,
      droppedMs: number,
    ) => {
      const bodyList = diag.bodies;
      bodiesRef.current = bodyList;
      updateTrails(doc, bodyList);
      recordProbe(doc, bodyList, simTime, stepIndex);
      const nextUi: UiDiagnosticsState = {
        diag,
        bodies: bodyList,
        stepIndex,
        simTimeSec: simTime,
        hash,
        droppedMs,
      };
      uiRef.current = nextUi;
      setUi(nextUi);
      const handle = handleRef.current;
      if (handle) {
        const alive = new Set(bodyList.filter((b) => b.alive).map((b) => b.id));
        handle.setScene(buildSceneDescriptor(doc, themeRef.current, scaleFactorOf(doc), alive));
        handle.setTransforms(
          buildTransformsMap(
            doc,
            bodyStatesMap({ bodies: bodyList } as never),
            frameStateRef.current,
            scaleFactorOf(doc),
          ),
        );
      }
      tickRef.current += 1;
      setTick(tickRef.current);
      publishBridgeRef.current();
    },
    [recordProbe, updateTrails],
  );

  const processWorkerReply = useCallback(
    (reply: {
      prev: Float64Array;
      curr: Float64Array;
      alpha: number;
      stepIndex: number;
      simTime: number;
      hash: string;
      droppedMs: number;
      gravity?: GravityDiagnostics | null;
    }) => {
      const doc = docRef.current;
      latestStateRef.current = {
        prev: reply.prev,
        curr: reply.curr,
        alpha: reply.alpha,
        stepIndex: reply.stepIndex,
        simTime: reply.simTime,
        hash: reply.hash,
        droppedMs: reply.droppedMs,
      };
      const diag = reply.gravity ?? null;
      if (diag) {
        bodiesRef.current = diag.bodies;
        if (missionSessionActiveFor('gravity')) {
          publishMissionSnapshot('gravity', mapGravity(doc, diag), doc);
        }
        const handle = handleRef.current;
        const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
        const force = reply.stepIndex === 0 || lastUiRef.current === 0;
        if (force || now - lastUiRef.current >= SIM_CONFIG.ui.uiTickMs) {
          lastUiRef.current = now;
          updateTrails(doc, diag.bodies);
          recordProbe(doc, diag.bodies, reply.simTime, reply.stepIndex);
          const nextUi: UiDiagnosticsState = {
            diag,
            bodies: diag.bodies,
            stepIndex: reply.stepIndex,
            simTimeSec: reply.simTime,
            hash: reply.hash,
            droppedMs: reply.droppedMs,
          };
          uiRef.current = nextUi;
          setUi(nextUi);
          if (handle) {
            const alive = new Set(diag.bodies.filter((b) => b.alive).map((b) => b.id));
            handle.setScene(buildSceneDescriptor(doc, themeRef.current, scaleFactorOf(doc), alive));
            handle.setTransforms(
              buildTransformsMap(
                doc,
                bodyStatesMap({ bodies: diag.bodies } as never),
                frameStateRef.current,
                scaleFactorOf(doc),
              ),
            );
          }
          tickRef.current += 1;
          setTick(tickRef.current);
          updateArrowForSelected(doc, diag.bodies, selectedRef.current);
          publishBridgeRef.current();
          if (guidedOnRef.current && reply.stepIndex > 0 && guidedStepRef.current === 2) {
            advanceGuidedRef.current(3);
          }
        }
        if (diag.nonFinite) {
          setPaused(true);
          pausedRef.current = true;
          clientRef.current?.setPaused(true);
          pushToast('grav.chip.nonFinite');
        }
      }
    },
    [recordProbe, updateTrails, updateArrowForSelected, pushToast],
  );

  const processWorkerReplyRef = useRef(processWorkerReply);
  processWorkerReplyRef.current = processWorkerReply;

  const guidedStepRef = useRef(guidedStep);
  guidedStepRef.current = guidedStep;
  const guidedOnRef = useRef(guidedOn);
  guidedOnRef.current = guidedOn;
  const advanceGuided = useCallback((nextStep: number) => {
    const clamped = Math.min(
      GRAVITY_CONFIG.guided.steps,
      Math.max(guidedStepRef.current, nextStep),
    );
    setGuidedStep(clamped);
    guidedStepRef.current = clamped;
    saveGuidedProgress(clamped);
    if (clamped >= GRAVITY_CONFIG.guided.steps) {
      setGuidedDone(true);
    }
    window.setTimeout(() => publishBridgeRef.current(), 0);
  }, []);
  const advanceGuidedRef = useRef(advanceGuided);
  advanceGuidedRef.current = advanceGuided;

  // Dark preference listener
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => setSystemPrefersDark(media.matches);
    setSystemPrefersDark(media.matches);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);

  const setHasReady = useCallback(() => setReady(true), []);

  const setupScreenshot = useCallback(
    (doc: SceneDocument, scene: string | null) => {
      const handle = handleRef.current;
      if (!handle) return;
      engineRef.current?.dispose();
      const engine = new SimulationEngine(doc);
      engineRef.current = engine;
      const envG = gravityEnv(doc);
      const gSteps =
        screenshot.time !== null
          ? Math.max(1, Math.round(screenshot.time))
          : guessScreenshotSteps(scene);
      const maxSteps = doc.entities.length > 300 ? Math.min(gSteps, 3) : Math.min(gSteps, 600);
      const scale = scaleFactorOf(doc);
      const alive = new Set(doc.entities.filter((e) => e.kind === 'grav-body').map((e) => e.id));
      handle.setScene(buildSceneDescriptor(doc, themeRef.current, scale, alive));
      const selId =
        scene === 'gravity-galaxy'
          ? null
          : scene === 'gravity-solar'
            ? 'earth'
            : scene === 'gravity-hohmann'
              ? 'sat'
              : scene === 'gravity-earthmoon'
                ? 'moon'
                : scene === 'gravity-lagrange'
                  ? 'l4-particle'
                  : scene === 'gravity-escape'
                    ? 'probe'
                    : scene === 'gravity-binary'
                      ? 'star-a'
                      : scene === 'gravity-figure8'
                        ? 'body-a'
                        : 'editor-planet';
      const exists = doc.entities.some((e) => e.id === selId);
      if (exists) {
        selectedRef.current = selId;
        setSelectedId(selId);
      }
      trailsRef.current = new Map();
      const bodyIds = doc.entities
        .filter((e) => e.kind === 'grav-body' && !isHiddenEntity(e))
        .map((e) => e.id);
      for (let i = 0; i < maxSteps; i += 1) {
        engine.stepOnce();
        if (bodyIds.length <= 30) {
          const b = engine.gravityDiagnostics()?.bodies ?? [];
          for (const body of b) {
            if (!body.alive || !body.trail) continue;
            const list = trailsRef.current.get(body.id) ?? [];
            const last = list[list.length - 1];
            if (
              !last ||
              Math.hypot(
                body.position[0] - last[0],
                body.position[1] - last[1],
                body.position[2] - last[2],
              ) > 0
            ) {
              list.push([body.position[0], body.position[1], body.position[2]]);
            }
            while (list.length > GRAVITY_CONFIG.trails.defaultLengthSteps) list.shift();
            trailsRef.current.set(body.id, list);
          }
        }
      }
      const diag = engine.gravityDiagnostics();
      const buffers = engine.getStateBuffers();
      const bodyList = diag?.bodies ?? [];
      bodiesRef.current = bodyList;
      const stepIndex = buffers.stepIndex;
      const simTime = buffers.simTime;
      latestStateRef.current = {
        prev: buffers.prev,
        curr: buffers.curr,
        alpha: 0,
        stepIndex,
        simTime,
        hash: buffers.hash,
        droppedMs: 0,
      };
      const nextUi: UiDiagnosticsState = {
        diag,
        bodies: bodyList,
        stepIndex,
        simTimeSec: simTime,
        hash: buffers.hash,
        droppedMs: 0,
      };
      uiRef.current = nextUi;
      setUi(nextUi);
      if (selId && exists) {
        const rel = relativeToPrimary(selId, bodyList, envG.G);
        setSelectedPreview(rel);
        if (rel && rel.primary && bodyList.length <= 300) {
          const body = bodyList.find((b) => b.id === selId);
          if (body) {
            const period = rel.elements.period;
            const horizon =
              period && period > 0
                ? Math.min(
                    GRAVITY_CONFIG.preview.maxSteps,
                    Math.max(8, Math.ceil(period / envG.dtSeconds)),
                  )
                : GRAVITY_CONFIG.preview.maxSteps;
            const sampleEvery = Math.max(1, Math.ceil(horizon / GRAVITY_CONFIG.preview.maxPoints));
            const pts = predictTrajectoryPoints(
              bodyList
                .filter((b) => b.alive && b.id !== selId && b.massKg > 0)
                .map((b) => ({ massKg: b.massKg, position: b.position })),
              { position: body.position, velocity: body.velocity },
              {
                G: envG.G,
                softeningM: envG.softeningM,
                integrator: envG.integrator,
                dtSeconds: envG.dtSeconds,
                steps: horizon,
                sampleEvery,
              },
            );
            let peri: Vec3 | null = null;
            let apo: Vec3 | null = null;
            let minR = Infinity;
            let maxR = -Infinity;
            for (const p of pts) {
              const r = Math.hypot(
                p[0] - rel.primary.position[0],
                p[1] - rel.primary.position[1],
                p[2] - rel.primary.position[2],
              );
              if (r < minR) {
                minR = r;
                peri = p;
              }
              if (r > maxR) {
                maxR = r;
                apo = p;
              }
            }
            const overlay: PredictionOverlay = {
              points: pts,
              truncated:
                period !== null &&
                period > 0 &&
                period / envG.dtSeconds > GRAVITY_CONFIG.preview.maxSteps,
              bound: rel.elements.bound,
              peri,
              apo: rel.elements.bound ? apo : null,
              primaryId: rel.primary.id,
            };
            setPrediction(overlay);
            predictionInfoRef.current = { points: pts.length, truncated: overlay.truncated };
            (
              window as unknown as { __physiaGravityPrediction?: readonly Vec3[] }
            ).__physiaGravityPrediction = pts;
          }
        }
        const fm = frameStateRef.current;
        const mapBodies = bodyStatesMap({ bodies: bodyList } as never);
        const transforms = buildTransformsMap(doc, mapBodies, fm, scale);
        handle.setTransforms(transforms);
        if (selId) {
          const selBody = bodyList.find((b) => b.id === selId && b.alive);
          if (selBody && !selBody.fixed && rel && rel.mu > 0) {
            const rPhys = Math.hypot(rel.relPosition[0], rel.relPosition[1], rel.relPosition[2]);
            const vCirc = Math.sqrt(rel.mu / Math.max(rPhys, 1e-12));
            const arrowSeconds = (0.55 * Math.max(rPhys / scale, 0.2)) / Math.max(vCirc, 1e-12);
            const endPhys: Vec3 = [
              selBody.position[0] + selBody.velocity[0] * arrowSeconds,
              selBody.position[1] + selBody.velocity[1] * arrowSeconds,
              selBody.position[2] + selBody.velocity[2] * arrowSeconds,
            ];
            const tip = handle.projectToScreen(applyFramePosition(endPhys, fm, scale));
            if (tip && tip.visible) {
              setArrowState({
                tipScreen: { x: tip.x, y: tip.y },
                speed: Math.hypot(selBody.velocity[0], selBody.velocity[1], selBody.velocity[2]),
                boundLabel: rel.elements.specificEnergy < 0 ? 'bound' : 'escaping',
              });
            }
          }
        }
      }
      if (scene === 'gravity-galaxy') {
        setShowGrid(false);
        setShowLensing(false);
        setShowLabels(false);
        setShowTrails(false);
      }
      const fixedTime = screenshot.time ?? 1;
      for (let i = 0; i < RENDER_CONFIG.screenshot.warmupFrames; i += 1) handle.renderAt(fixedTime);
      handle.renderAt(fixedTime);
      setHasReady();
      stageRef.current?.setAttribute('data-render-ready', 'true');
      publishBridgeRef.current();
    },
    [screenshot.time, publishBridgeRef, setHasReady],
  );

  const loadDocument = useCallback(
    (
      nextDoc: SceneDocument,
      options?: {
        readonly keepSelection?: string | null;
        readonly updateBase?: boolean;
        readonly screenshotScene?: string | null;
      },
    ) => {
      const clean = cloneDoc(nextDoc);
      clean.environment = { ...clean.environment, timeScaleDefault: 1 };
      const prevPresetId = presetIdOf(docRef.current);
      const preserveGuide =
        presetIdOf(clean) === 'guided' && prevPresetId === 'guided' && guidedOnRef.current;
      docRef.current = clean;
      setDocState(clean);
      if (options?.updateBase !== false) {
        baseDocRef.current = cloneDoc(clean);
        setBaseDoc(cloneDoc(clean));
      }
      setPresetLoadError(null);
      const isGalaxyDoc = presetIdOf(clean) === 'galaxy-collision' || clean.entities.length > 300;
      const sel =
        options?.keepSelection !== undefined
          ? options.keepSelection
          : isGalaxyDoc
            ? null
            : (clean.entities.find((e) => e.kind === 'grav-body' && !isHiddenEntity(e))?.id ??
              null);
      selectedRef.current = sel;
      setSelectedId(sel);
      trailsRef.current = new Map();
      probeRef.current = [];
      probeKeyRef.current = '';
      setProbeSamples([]);
      setPrediction(null);
      setPredictionNote(null);
      setSelectedPreview(null);
      predictionInfoRef.current = { points: 0, truncated: false };
      setArrowState(null);
      setAppliedFormula(null);
      setFieldError(null);
      latestStateRef.current = null;
      lastUiRef.current = 0;
      sessionRef.current += 1;
      const envG = gravityEnv(clean);
      setPaused(true);
      pausedRef.current = true;
      setSpeed(envG.timeScale);
      speedRef.current = envG.timeScale;
      setFrameMode(envG.frame);
      frameModeRef.current = envG.frame;
      setFollowId(null);
      followIdRef.current = null;
      setAppleUniform(envG.uniformGravityMps2 !== undefined);
      setHohmannBurns({ burn1: false, burn2: false, dv1: 0, dv2: 0, message: '' });
      setEscapeSlider(null);
      setPlaceDepth(0);
      placeDepthRef.current = 0;
      const id = presetIdOf(clean);
      const forEditor = id === 'editor' || id === 'guided';
      if (forEditor) {
        if (preserveGuide) {
          setGuidedOn(true);
        } else {
          const stored = readGuidedProgress();
          const on =
            id === 'guided' ||
            (!screenshot.active &&
              id === 'editor' &&
              stored > 0 &&
              stored < GRAVITY_CONFIG.guided.steps);
          const step = id === 'guided' ? 0 : stored;
          setGuidedOn(on);
          setGuidedStep(step);
          guidedStepRef.current = step;
          setGuidedDone(false);
          setGuidedVerified(false);
          setGuidedCheck(null);
          setGuidedError(null);
        }
      } else {
        setGuidedOn(false);
        setGuidedDone(false);
      }
      const scale = scaleFactorOf(clean);
      const alive = new Set(clean.entities.filter((e) => e.kind === 'grav-body').map((e) => e.id));
      handleRef.current?.setScene(buildSceneDescriptor(clean, themeRef.current, scale, alive));
      handleRef.current?.setTransforms(
        buildTransformsMap(clean, new Map(), frameStateRef.current, scale),
      );
      if (screenshot.active) {
        setPresetLoading(false);
        setTool('select');
        toolRef.current = 'select';
        setupScreenshot(clean, options?.screenshotScene ?? screenshot.scene);
        initialDocLoadedRef.current = true;
        publishBridgeRef.current();
        return;
      }
      setReady(false);
      const client = clientRef.current;
      if (client) {
        client.load(clean);
        client.setPaused(true);
        client.setTimeScale(envG.timeScale);
      }
      setTool(id === 'editor' || id === 'guided' ? 'select' : 'select');
      toolRef.current = 'select';
      setPresetLoading(false);
      setFailedFile(null);
      setReady(true);
      initialDocLoadedRef.current = true;
      const bodyList = clean.entities
        .filter((e) => e.kind === 'grav-body')
        .map((e) => ({
          id: e.id,
          position: [...e.position] as Vec3,
          velocity: [...e.velocity] as Vec3,
          massKg: e.params.massKg ?? 0,
          alive: true,
          fixed: e.bodyType === 'fixed',
          displayRadiusM: e.params.displayRadiusM ?? e.appearance.size[0] / 2,
          physicalRadiusM: e.params.physicalRadiusM ?? 0,
          color: e.appearance.color,
          trail: e.options?.trail !== false,
          kind: entityBodyKind(e),
        }));
      bodiesRef.current = bodyList;
      const initialUi: UiDiagnosticsState = {
        diag: null,
        bodies: bodyList,
        stepIndex: 0,
        simTimeSec: 0,
        hash: '',
        droppedMs: 0,
      };
      uiRef.current = initialUi;
      setUi(initialUi);
      setTick((value) => value + 1);
      window.setTimeout(() => publishBridgeRef.current(), 0);
      publishBridgeRef.current();
    },
    [publishBridgeRef, screenshot, setupScreenshot],
  );

  const loadPresetFile = useCallback(
    async (file: string, options?: { readonly screenshotScene?: string | null }) => {
      const url = presetUrl(file);
      if (!url) {
        setPresetLoadError(t('grav.presets.loadFailed'));
        return;
      }
      setPresetLoading(true);
      setPresetLoadError(null);
      try {
        const res = await fetch(url);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const parsed = (await res.json()) as SceneDocument;
        setPresetsOpen(false);
        loadDocument(parsed, {
          updateBase: true,
          ...(options?.screenshotScene ? { screenshotScene: options.screenshotScene } : {}),
        });
      } catch {
        setPresetLoading(false);
        setPresetLoadError(t('grav.presets.loadFailed'));
      }
    },
    [loadDocument, t],
  );

  // Mount renderer + client + load initial document
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let cancelled = false;
    try {
      const handle = createRenderer({
        canvas,
        tier: initialTier,
        theme: themeRef.current,
        accentHex: GRAV_ACCENT,
        screenshotMode: screenshot.active,
        reducedMotion,
        colorBlindPalette: settings.colorBlindPalette,
        adaptiveEnabled: !screenshot.active && settings.quality === 'auto',
        ...(screenshot.active ? { fixedDpr: 1 } : {}),
        ...(screenshot.active ? { fixedTime: screenshot.time ?? 0 } : {}),
        onShaderFallback: () => pushToast('render.shaderFallback'),
        onContextLost: () => pushToast('sim.worker.error', { reason: t('render.shaderFallback') }),
        ...(screenshot.active
          ? {}
          : {
              onBeforeFrame: (_time: number, dtSeconds: number) => {
                const client = clientRef.current;
                if (client) client.advance(dtSeconds * 1000, speedRef.current);
                const state = latestStateRef.current;
                const h = handleRef.current;
                const doc = docRef.current;
                if (!state || !h || !state.curr || bodiesRef.current.length > 300) return;
                const ids = [...doc.entities]
                  .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
                  .map((e) => e.id);
                if (
                  state.curr.length !== ids.length * 13 ||
                  state.prev.length !== state.curr.length
                )
                  return;
                const scale = scaleFactorOf(doc);
                const fm = frameStateRef.current;
                const map = new Map<
                  string,
                  {
                    position: readonly [number, number, number];
                    quaternion: readonly [number, number, number, number];
                  }
                >();
                const alpha = Math.min(1, Math.max(0, state.alpha));
                for (let i = 0; i < ids.length; i += 1) {
                  const entity = doc.entities.find((e) => e.id === ids[i]);
                  if (!entity || entity.kind !== 'grav-body' || isHiddenEntity(entity)) continue;
                  const base = i * 13;
                  const p: Vec3 = [
                    (state.prev[base] ?? 0) +
                      ((state.curr[base] ?? 0) - (state.prev[base] ?? 0)) * alpha,
                    (state.prev[base + 1] ?? 0) +
                      ((state.curr[base + 1] ?? 0) - (state.prev[base + 1] ?? 0)) * alpha,
                    (state.prev[base + 2] ?? 0) +
                      ((state.curr[base + 2] ?? 0) - (state.prev[base + 2] ?? 0)) * alpha,
                  ];
                  map.set(ids[i]!, {
                    position: applyFramePosition(p, fm, scale),
                    quaternion: [0, 0, 0, 1],
                  });
                }
                h.setTransforms(map as never);
                void dtSeconds;
              },
            }),
      });
      handleRef.current = handle;
      if (!screenshot.active) {
        const client = new SimulationClient(docRef.current, {
          preferWorker: true,
          pingMs: SIM_CONFIG.worker.pingMs,
          onState: (reply) => {
            if (!cancelled) processWorkerReplyRef.current(reply);
          },
          onError: (error) => {
            if (cancelled) return;
            const key = (error.messageKey ?? 'sim.error.commandFailed') as TranslationKey;
            setWorkerError(tRef.current(key));
            pushToast('sim.worker.error', { reason: tRef.current(key) });
          },
          onFallback: () => pushToast('mech.wasm.fallbackMain'),
          onWorkerRestart: () => pushToast('sim.worker.restarted'),
        });
        clientRef.current = client;
        client.setPaused(true);
        client.setTimeScale(gravityEnv(docRef.current).timeScale);
      }
    } catch {
      setWorkerError(tRef.current('grav.error.nonFinite'));
    }
    const missionStart = !screenshot.active ? startMissionForLab('gravity') : null;
    if (missionStart) {
      loadDocumentRef.current(missionStart.doc, { keepSelection: null, updateBase: true });
      setReady(true);
    } else if (!screenshot.active) {
      const sceneFile = presetFileForScene(screenshot.scene);
      if (sceneFile) {
        void loadPresetFileRef.current(sceneFile, { screenshotScene: screenshot.scene });
      } else if (presetQuery === 'editor' || presetQuery === 'guided') {
        const initial = presetQuery === 'guided' ? buildGuidedStarOnlyScene() : buildEditorScene();
        loadDocumentRef.current(initial, {
          keepSelection: presetQuery === 'editor' ? 'editor-planet' : null,
          updateBase: true,
        });
        setReady(true);
      } else if (presetQuery) {
        const file = presetQuery.endsWith('.physia.json')
          ? presetQuery
          : `${presetQuery}.physia.json`;
        const match = GRAVITY_CONFIG.presets.files.find(
          (f) => f === file || f.includes(presetQuery),
        );
        if (match) void loadPresetFileRef.current(match, {});
      } else {
        const initial = buildGuidedStarOnlyScene();
        loadDocumentRef.current(initial, {
          keepSelection: null,
          updateBase: true,
          screenshotScene: screenshot.scene,
        });
        setReady(true);
      }
    } else {
      const sceneFile = presetFileForScene(screenshot.scene);
      if (sceneFile) {
        void loadPresetFileRef.current(sceneFile, { screenshotScene: screenshot.scene });
      } else {
        const initial =
          screenshot.scene === 'gravity-guide' ? buildGuidedStarOnlyScene() : buildEditorScene();
        loadDocumentRef.current(initial, {
          keepSelection: screenshot.scene === 'gravity-guide' ? null : 'editor-planet',
          updateBase: true,
          screenshotScene: screenshot.scene,
        });
      }
    }
    return () => {
      cancelled = true;
      handleRef.current?.dispose();
      handleRef.current = null;
      clientRef.current?.dispose();
      clientRef.current = null;
      engineRef.current?.dispose();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const tRef = useRef(t);
  tRef.current = t;
  const loadDocumentRef = useRef(loadDocument);
  loadDocumentRef.current = loadDocument;
  const loadPresetFileRef = useRef(loadPresetFile);
  loadPresetFileRef.current = loadPresetFile;

  useEffect(() => {
    return registerMissionAdapter('gravity', {
      loadDoc: (doc) => loadDocumentRef.current(doc, { keepSelection: null, updateBase: true }),
      applyCommand: (command) => {
        if (clientRef.current) clientRef.current.command(command);
        else engineRef.current?.applyCommand(command);
      },
      docNow: () => docRef.current,
      pause: () => {
        pausedRef.current = true;
        setPaused(true);
        clientRef.current?.setPaused(true);
        engineRef.current?.setPaused(true);
      },
    });
  }, []);

  useEffect(() => {
    if (ready && !screenshot.active) stageRef.current?.setAttribute('data-render-ready', 'true');
  }, [ready, screenshot.active]);
  useEffect(() => {
    publishBridgeRef.current();
  }, [frameMode, followId, tool, selectedId, guidedStep]);

  // Theme / quality / reduced-motion sync
  useEffect(() => {
    handleRef.current?.setTheme(effectiveTheme);
  }, [effectiveTheme]);
  useEffect(() => {
    handleRef.current?.setReducedMotion(reducedMotion);
  }, [reducedMotion]);
  useEffect(() => {
    handleRef.current?.setColorBlindPalette(settings.colorBlindPalette);
  }, [settings.colorBlindPalette]);
  useEffect(() => {
    if (screenshot.active) return;
    if (settings.quality === 'auto') handleRef.current?.setQualityOverride('auto');
    else if ((QUALITY_TIERS as readonly string[]).includes(settings.quality)) {
      handleRef.current?.setQualityOverride(settings.quality as QualityTier);
    }
  }, [settings.quality, screenshot.active]);

  // Sync selection fields
  useEffect(() => {
    const entity = docRef.current.entities.find((e) => e.id === selectedId);
    if (!entity) {
      setFieldValues({ mass: '', vx: '', vy: '', vz: '' });
      return;
    }
    const body = bodiesRef.current.find((b) => b.id === selectedId);
    const massKg = entity.params.massKg ?? 0;
    const factor =
      massUnit === 'kg'
        ? 1
        : massUnit === 'earth'
          ? GRAVITY_CONFIG.constants.earthMassKg
          : GRAVITY_CONFIG.constants.solarMassKg;
    const vel = body?.velocity ?? entity.velocity;
    const fmt = (v: number) => (Number.isFinite(v) ? Number(v.toPrecision(6)).toString() : '0');
    setFieldValues({
      mass: fmt(massKg / factor),
      vx: fmt(vel[0]),
      vy: fmt(vel[1]),
      vz: fmt(vel[2]),
    });
    setFieldError(null);
  }, [selectedId, docState, massUnit]);

  // Recompute prediction / arrow when selection or paused state changes
  useEffect(() => {
    if (dragRef.current) return;
    if (bodiesRef.current.length === 0) return;
    if (!paused && ui.stepIndex > 0) return;
    computePredictionFor(docRef.current, selectedRef.current);
    updateArrowForSelected(docRef.current, bodiesRef.current, selectedRef.current);
  }, [selectedId, docState, paused, computePredictionFor, updateArrowForSelected, ui.stepIndex]);

  const selectBody = useCallback((id: string | null) => {
    selectedRef.current = id;
    setSelectedId(id);
    setAppliedFormula(null);
    if (id) {
      handleRef.current?.setSelectedForDof(id);
    }
    if (followIdRef.current && id !== followIdRef.current) {
      // keep follow target unless it disappeared
    }
  }, []);

  const setPausedState = useCallback((next: boolean) => {
    pausedRef.current = next;
    setPaused(next);
    clientRef.current?.setPaused(next);
    engineRef.current?.setPaused(next);
  }, []);

  const togglePlay = useCallback(() => {
    if (missionInputLocked()) return;
    const next = !pausedRef.current;
    setPausedState(next);
    if (!next && guidedOnRef.current && guidedStepRef.current === 2) {
      // Advanced when the first simulation step arrives, never before.
    }
  }, [setPausedState]);

  const stepOnce = useCallback(() => {
    if (missionInputLocked()) return;
    setPausedState(true);
    if (clientRef.current) clientRef.current.stepOnce();
    if (engineRef.current) {
      engineRef.current.setPaused(true);
      engineRef.current.stepOnce();
      const d = engineRef.current.gravityDiagnostics();
      const b = engineRef.current.getStateBuffers();
      if (d) updateFromLocalEngine(docRef.current, d, b.stepIndex, b.simTime, b.hash, 0);
    }
  }, [setPausedState, updateFromLocalEngine]);

  const changeSpeed = useCallback((next: number) => {
    speedRef.current = next;
    setSpeed(next);
    clientRef.current?.setTimeScale(next);
    engineRef.current?.setTimeScale(next);
  }, []);

  const rewind = useCallback(() => {
    const state = latestStateRef.current;
    if (!state) return;
    const target = Math.max(0, state.stepIndex - 10);
    clientRef.current?.restore(target);
    if (engineRef.current) {
      engineRef.current.scrubToStep(target);
    }
    probeRef.current = [];
    setProbeSamples([]);
  }, []);

  const resetScene = useCallback(() => {
    loadDocument(cloneDoc(baseDocRef.current), { keepSelection: null, updateBase: false });
    pushToast('grav.tool.reset');
  }, [loadDocument, pushToast]);

  const framePhysicalToScene = useCallback((p: Vec3, fm: FrameState, scale: number): Vec3 => {
    if (fm.frame === 'follow' && fm.followPosition) {
      return [
        (p[0] - fm.followPosition[0]) / scale,
        (p[1] - fm.followPosition[1]) / scale,
        (p[2] - fm.followPosition[2]) / scale,
      ];
    }
    return [p[0] / scale, p[1] / scale, p[2] / scale];
  }, []);
  void framePhysicalToScene;

  const inverseSceneToPhysical = useCallback(
    (scenePoint: Vec3, fm: FrameState, scale: number): Vec3 => {
      let p: Vec3 = [scenePoint[0] * scale, scenePoint[1] * scale, scenePoint[2] * scale];
      if (fm.warpSqrtUnits && fm.warpSqrtUnits > 0) {
        const rScene = Math.hypot(scenePoint[0], scenePoint[1], scenePoint[2]);
        if (rScene > 0) {
          const rPhys = 149_597_870_700 * (rScene / fm.warpSqrtUnits) ** 2;
          const k = rPhys / rScene;
          p = [scenePoint[0] * k, scenePoint[1] * k, scenePoint[2] * k];
        }
      }
      if (fm.frame === 'follow' && fm.followPosition) {
        p = [p[0] + fm.followPosition[0], p[1] + fm.followPosition[1], p[2] + fm.followPosition[2]];
      }
      if (fm.frame === 'rotating') {
        const rel: Vec3 = [
          p[0] - fm.rotatingCenter[0],
          p[1] - fm.rotatingCenter[1],
          p[2] - fm.rotatingCenter[2],
        ];
        const angle = -fm.rotatingAngle;
        const c = Math.cos(angle);
        const s = Math.sin(angle);
        const rot: Vec3 = [rel[0] * c + rel[2] * s, rel[1], -rel[0] * s + rel[2] * c];
        p = [
          rot[0] + fm.rotatingCenter[0],
          rot[1] + fm.rotatingCenter[1],
          rot[2] + fm.rotatingCenter[2],
        ];
      }
      return p;
    },
    [],
  );

  const addBodyPhysically = useCallback(
    (
      physicalPos: Vec3,
      options?: { readonly velocity?: Vec3; readonly advanceGuide?: boolean },
    ) => {
      const doc = docRef.current;
      const scale = scaleFactorOf(doc);
      const fm = frameStateRef.current;
      const scenePos = applyFramePosition(physicalPos, fm, scale);
      let index = doc.entities.length + 1;
      let id = `body-${index}`;
      while (doc.entities.some((e) => e.id === id)) {
        index += 1;
        id = `body-${index}`;
      }
      const entity = suggestNewBody(doc, physicalPos, id);
      if (options?.velocity) entity.velocity = [...options.velocity] as Vec3;
      const next = withEntity(doc, entity);
      loadDocument(next, { keepSelection: id, updateBase: false });
      selectedRef.current = id;
      setSelectedId(id);
      setTool('velocity');
      toolRef.current = 'velocity';
      pushToast('grav.editor.bodyPlaced');
      if (options?.advanceGuide) advanceGuidedRef.current(1);
      void scenePos;
      if (guidedOnRef.current) advanceGuidedRef.current(1);
    },
    [loadDocument, pushToast],
  );

  const addBodyAtScenePoint = useCallback(
    (scenePoint: Vec3) => {
      const doc = docRef.current;
      const scale = scaleFactorOf(doc);
      const physical = inverseSceneToPhysical(scenePoint, frameStateRef.current, scale);
      addBodyPhysically(physical);
    },
    [addBodyPhysically, inverseSceneToPhysical],
  );

  const startVelocityDrag = useCallback(
    (
      pointerId: number,
      clientX: number,
      clientY: number,
      entityId: string,
      ray: {
        origin: readonly [number, number, number];
        direction: readonly [number, number, number];
      },
    ) => {
      const doc = docRef.current;
      const g = gravityEnv(doc);
      const bodyList = bodiesRef.current;
      const body = bodyList.find((b) => b.id === entityId && b.alive);
      if (!body || body.fixed) return false;
      const rel = relativeToPrimary(entityId, bodyList, g.G);
      if (!rel || !rel.primary || !(rel.mu > 0)) return false;
      const scale = scaleFactorOf(doc);
      const fm = frameStateRef.current;
      const rPhys = Math.hypot(rel.relPosition[0], rel.relPosition[1], rel.relPosition[2]);
      const rScene = rPhys / scale;
      const vCirc = Math.sqrt(rel.mu / Math.max(rPhys, 1e-12));
      const velocityPerSceneUnit = vCirc / (0.55 * Math.max(rScene, 0.2));
      const bodyScene = applyFramePosition(body.position, fm, scale);
      const planeY = bodyScene[1];
      const hit = hitPlane(ray.origin, ray.direction, planeY);
      const dx = (hit ? hit[0] : bodyScene[0] + 1) - bodyScene[0];
      const dz = (hit ? hit[2] : bodyScene[2]) - bodyScene[2];
      const onMove = { x: clientX, y: clientY };
      const planeHit = hitPlane(ray.origin, ray.direction, planeY);
      const vx = planeHit
        ? (planeHit[0] - bodyScene[0]) * velocityPerSceneUnit
        : dx * velocityPerSceneUnit;
      const vz = planeHit
        ? (planeHit[2] - bodyScene[2]) * velocityPerSceneUnit
        : dz * velocityPerSceneUnit;
      const vy = body.velocity[1];
      const velocity: Vec3 = [vx, vy, vz];
      dragRef.current = {
        pointerId,
        entityId,
        startBody: [...body.position] as Vec3,
        planeY,
        velocityPerSceneUnit,
        tipScreen: onMove,
        velocity,
        primary: rel,
      };
      setTool('velocity');
      toolRef.current = 'velocity';
      const e = specificEnergyWith(rel, body.position, velocity);
      const pe = Math.abs(
        rel.mu /
          Math.max(Math.hypot(rel.relPosition[0], rel.relPosition[1], rel.relPosition[2]), 1e-12),
      );
      const boundLabel: 'bound' | 'escaping' | 'borderline' =
        pe > 0 && Math.abs(e) / pe < 1e-9 ? 'borderline' : e < 0 ? 'bound' : 'escaping';
      setArrowState({ tipScreen: onMove, speed: Math.hypot(vx, vy, vz), boundLabel });
      computePredictionFor(doc, entityId, velocity);
      return true;
    },
    [computePredictionFor],
  );

  const updateVelocityDrag = useCallback(
    (clientX: number, clientY: number) => {
      const drag = dragRef.current;
      const handle = handleRef.current;
      if (!drag || !handle) return;
      const ray = handle.screenToRay(clientX, clientY);
      if (!ray) return;
      const doc = docRef.current;
      const scale = scaleFactorOf(doc);
      const fm = frameStateRef.current;
      const bodyScene = applyFramePosition(drag.startBody, fm, scale);
      const hit = hitPlane(ray.origin, ray.direction, drag.planeY);
      if (!hit) return;
      const velocity: Vec3 = [
        (hit[0] - bodyScene[0]) * drag.velocityPerSceneUnit,
        drag.velocity[1],
        (hit[2] - bodyScene[2]) * drag.velocityPerSceneUnit,
      ];
      const nextDrag: VelocityDragState = {
        ...drag,
        velocity,
        tipScreen: { x: clientX, y: clientY },
      };
      dragRef.current = nextDrag;
      const rel = drag.primary;
      const e = specificEnergyWith(rel, drag.startBody, velocity);
      const rMag = Math.hypot(rel.relPosition[0], rel.relPosition[1], rel.relPosition[2]);
      const pe = Math.abs(rel.mu / Math.max(rMag, 1e-12));
      const boundLabel: 'bound' | 'escaping' | 'borderline' =
        pe > 0 && Math.abs(e) / pe < 1e-9 ? 'borderline' : e < 0 ? 'bound' : 'escaping';
      setArrowState({
        tipScreen: { x: clientX, y: clientY },
        speed: Math.hypot(velocity[0], velocity[1], velocity[2]),
        boundLabel,
      });
      computePredictionFor(doc, drag.entityId, velocity);
    },
    [computePredictionFor],
  );

  const finishVelocityDrag = useCallback(
    (commit: boolean) => {
      const drag = dragRef.current;
      if (!drag) return;
      dragRef.current = null;
      if (commit) {
        const id = drag.entityId;
        const next = updateEntityVelocity(docRef.current, id, drag.velocity);
        loadDocument(next, { keepSelection: id, updateBase: false });
        setAppliedFormula(null);
        if (guidedOnRef.current && guidedStepRef.current === 1) advanceGuidedRef.current(2);
        setTool('select');
        toolRef.current = 'select';
        pushToast('grav.editor.velocitySet', {
          speed: format.speed(Math.hypot(drag.velocity[0], drag.velocity[1], drag.velocity[2])),
        });
      } else {
        setTool('select');
        toolRef.current = 'select';
        computePredictionFor(docRef.current, selectedRef.current);
        updateArrowForSelected(docRef.current, bodiesRef.current, selectedRef.current);
      }
    },
    [computePredictionFor, format, loadDocument, pushToast, updateArrowForSelected],
  );

  const pickDisplayBody = useCallback(
    (
      origin: readonly [number, number, number],
      direction: readonly [number, number, number],
    ): string | null => {
      const doc = docRef.current;
      const scale = scaleFactorOf(doc);
      const fm = frameStateRef.current;
      const map = new Map<string, GravityBodyState>();
      for (const b of bodiesRef.current) {
        if (!b.alive) continue;
        const scenePos = applyFramePosition(b.position, fm, scale);
        map.set(b.id, {
          ...b,
          position: [scenePos[0], scenePos[1], scenePos[2]],
          displayRadiusM: b.displayRadiusM / scale,
        });
      }
      return pickBodyByRay(map, origin, direction, 1);
    },
    [],
  );

  function hitPlane(
    origin: readonly [number, number, number],
    direction: readonly [number, number, number],
    y: number,
  ): Vec3 | null {
    return scenePointFromScreenRay(origin, direction, y);
  }

  function specificEnergyWith(rel: PrimaryRelative, _bodyPos: Vec3, velocity: Vec3): number {
    const rMag = Math.hypot(rel.relPosition[0], rel.relPosition[1], rel.relPosition[2]);
    const pv = rel.primary?.velocity ?? [0, 0, 0];
    const vrel: Vec3 = [velocity[0] - pv[0], velocity[1] - pv[1], velocity[2] - pv[2]];
    const v2 = vrel[0] * vrel[0] + vrel[1] * vrel[1] + vrel[2] * vrel[2];
    return 0.5 * v2 - rel.mu / Math.max(rMag, 1e-12);
  }

  const onPointerDown = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (event.target !== canvasRef.current) return;
      stageRef.current?.focus();
      try {
        stageRef.current?.setPointerCapture(event.pointerId);
      } catch {
        // ignore capture errors
      }
      pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (pointersRef.current.size === 2) {
        const pts = [...pointersRef.current.values()];
        if (pts[0] && pts[1])
          pinchRef.current = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        return;
      }
      if (pointersRef.current.size !== 1) return;
      const handle = handleRef.current;
      if (!handle) return;
      const ray = handle.screenToRay(event.clientX, event.clientY);
      if (!ray) return;
      if (toolRef.current === 'place') {
        const scenePoint = hitPlane(ray.origin, ray.direction, placeDepthRef.current);
        if (scenePoint) {
          addBodyAtScenePoint(scenePoint);
          setPlaceDepth(0);
          placeDepthRef.current = 0;
        }
        return;
      }
      const hitId = pickDisplayBody(ray.origin, ray.direction);
      if (hitId) {
        const wasSelected = selectedRef.current === hitId;
        selectBody(hitId);
        if (toolRef.current === 'velocity' || wasSelected) {
          if (startVelocityDrag(event.pointerId, event.clientX, event.clientY, hitId, ray)) return;
        }
        gestureRef.current = null;
        return;
      }
      const pan = event.button === 2 || event.shiftKey;
      gestureRef.current = {
        mode: pan ? 'pan' : 'orbit',
        pointerId: event.pointerId,
        lastX: event.clientX,
        lastY: event.clientY,
      };
    },
    [addBodyAtScenePoint, pickDisplayBody, selectBody, startVelocityDrag],
  );

  const onPointerMove = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
      const handle = handleRef.current;
      if (!handle) return;
      if (pointersRef.current.size === 2) {
        const pts = [...pointersRef.current.values()];
        if (pts[0] && pts[1]) {
          const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
          if (pinchRef.current && pinchRef.current > 0) {
            handle.zoomBy(
              Math.log(d / pinchRef.current) / Math.log(RENDER_CONFIG.camera.zoomFactor),
            );
          }
          pinchRef.current = d;
        }
        return;
      }
      if (dragRef.current) {
        updateVelocityDrag(event.clientX, event.clientY);
        return;
      }
      if (toolRef.current === 'place') {
        hoverPlaceRef.current = { x: event.clientX, y: event.clientY };
        return;
      }
      const gesture = gestureRef.current;
      if (gesture) {
        const dx = event.clientX - gesture.lastX;
        const dy = event.clientY - gesture.lastY;
        gesture.lastX = event.clientX;
        gesture.lastY = event.clientY;
        if (gesture.mode === 'orbit')
          handle.orbitBy(
            -dx * RENDER_CONFIG.camera.orbitSpeed,
            -dy * RENDER_CONFIG.camera.orbitSpeed,
          );
        else handle.panBy(-dx, dy);
        setTick((v) => v + 1);
      }
    },
    [updateVelocityDrag],
  );

  const onPointerUp = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      pointersRef.current.delete(event.pointerId);
      pinchRef.current = null;
      if (dragRef.current && dragRef.current.pointerId === event.pointerId) {
        finishVelocityDrag(true);
      }
      if (gestureRef.current && gestureRef.current.pointerId === event.pointerId) {
        gestureRef.current = null;
      }
      try {
        stageRef.current?.releasePointerCapture(event.pointerId);
      } catch {
        // ignore
      }
    },
    [finishVelocityDrag],
  );

  const onPointerCancel = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      pointersRef.current.delete(event.pointerId);
      pinchRef.current = null;
      if (dragRef.current) finishVelocityDrag(false);
      gestureRef.current = null;
      try {
        stageRef.current?.releasePointerCapture(event.pointerId);
      } catch {
        // ignore
      }
    },
    [finishVelocityDrag],
  );

  const onWheel = useCallback((event: ReactWheelEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (toolRef.current === 'place') {
      const nextDepth = Math.max(
        -50,
        Math.min(
          50,
          placeDepthRef.current + (event.deltaY > 0 ? -PLACE_DEPTH_STEP_M : PLACE_DEPTH_STEP_M),
        ),
      );
      placeDepthRef.current = nextDepth;
      setPlaceDepth(nextDepth);
      return;
    }
    handleRef.current?.zoomBy(event.deltaY > 0 ? 1 : -1);
    setTick((v) => v + 1);
  }, []);

  const stageKeyDown = useCallback(
    (event: ReactKeyboardEvent<HTMLDivElement>) => {
      const target = event.target as HTMLElement | null;
      if (target && target.closest('input,select,textarea,button,[contenteditable="true"]')) return;
      const key = event.key;
      if (key === ' ' || event.code === 'Space') {
        event.preventDefault();
        togglePlay();
        return;
      }
      if (key === '.') {
        event.preventDefault();
        stepOnce();
        return;
      }
      if (key === 'Escape') {
        event.preventDefault();
        if (dragRef.current) finishVelocityDrag(false);
        setTool('select');
        toolRef.current = 'select';
        selectBody(null);
        return;
      }
      if (key === 'Enter') {
        event.preventDefault();
        if (dragRef.current) {
          finishVelocityDrag(true);
          return;
        }
        if (toolRef.current === 'place') {
          const doc = docRef.current;
          const cam = doc.camera;
          const focalScene: Vec3 = [
            cam.target[0] + Math.max(1, cam.distance * 0.32),
            cam.target[1],
            cam.target[2],
          ];
          addBodyAtScenePoint(focalScene);
          return;
        }
        return;
      }
      if (key.startsWith('Arrow') && selectedRef.current) {
        const body = bodiesRef.current.find((b) => b.id === selectedRef.current && b.alive);
        if (!body || body.fixed) return;
        event.preventDefault();
        const g = gravityEnv(docRef.current);
        const step = Math.abs(g.G - GRAVITY_CONFIG.G) > 1e-9 ? 0.05 : 100;
        const v: Vec3 = [...body.velocity] as Vec3;
        if (key === 'ArrowLeft') v[0] -= step;
        else if (key === 'ArrowRight') v[0] += step;
        else if (key === 'ArrowUp') v[1] += step;
        else if (key === 'ArrowDown') v[1] -= step;
        const next = updateEntityVelocity(docRef.current, body.id, v);
        loadDocument(next, { keepSelection: body.id, updateBase: false });
      }
    },
    [addBodyAtScenePoint, finishVelocityDrag, loadDocument, selectBody, stepOnce, togglePlay],
  );

  const applyInspector = useCallback(() => {
    const id = selectedRef.current;
    if (!id) return;
    const entity = docRef.current.entities.find((e) => e.id === id);
    if (!entity) return;
    const vx = Number(fieldValues.vx);
    const vy = Number(fieldValues.vy);
    const vz = Number(fieldValues.vz);
    if (![vx, vy, vz].every(Number.isFinite)) {
      setFieldError(t('grav.inspector.velocity'));
      return;
    }
    const cap = GRAVITY_CONFIG.limits.maxSpeedMps;
    const velocity: Vec3 = [
      Math.max(-cap, Math.min(cap, vx)),
      Math.max(-cap, Math.min(cap, vy)),
      Math.max(-cap, Math.min(cap, vz)),
    ];
    const next = updateEntityVelocity(docRef.current, id, velocity);
    loadDocument(next, { keepSelection: id, updateBase: false });
    setFieldError(null);
    setAppliedFormula(null);
    if (guidedOnRef.current && guidedStepRef.current === 1) advanceGuidedRef.current(2);
  }, [fieldValues, loadDocument, t]);

  const applyMass = useCallback(() => {
    const id = selectedRef.current;
    if (!id) return;
    const entity = docRef.current.entities.find((e) => e.id === id);
    if (!entity) return;
    const raw = Number(fieldValues.mass);
    if (!Number.isFinite(raw) || raw < 0) {
      setFieldError(t('grav.inspector.mass'));
      return;
    }
    const factor =
      massUnit === 'kg'
        ? 1
        : massUnit === 'earth'
          ? GRAVITY_CONFIG.constants.earthMassKg
          : GRAVITY_CONFIG.constants.solarMassKg;
    const massKg = Math.min(GRAVITY_CONFIG.limits.maxMassKg, Math.max(0, raw * factor));
    const next = updateEntityMass(docRef.current, id, massKg);
    loadDocument(next, { keepSelection: id, updateBase: false });
    setFieldError(null);
  }, [fieldValues.mass, loadDocument, massUnit, t]);

  const applyMakeCircular = useCallback(() => {
    const id = selectedRef.current;
    if (!id) return;
    const rel = relativeToPrimary(id, bodiesRef.current, gravityEnv(docRef.current).G);
    if (!rel || !rel.primary) return;
    const pv = rel.primary.velocity;
    const vel = makeCircularVelocity(rel, pv);
    const next = updateEntityVelocity(docRef.current, id, vel);
    loadDocument(next, { keepSelection: id, updateBase: false });
    const speed = Math.hypot(vel[0] - pv[0], vel[1] - pv[1], vel[2] - pv[2]);
    setAppliedFormula(`v_c = √(GM/r) = ${format.speed(speed)}`);
    if (guidedOnRef.current && guidedStepRef.current === 1) advanceGuidedRef.current(2);
  }, [format, loadDocument]);

  const applyMakeEscape = useCallback(() => {
    const id = selectedRef.current;
    if (!id) return;
    const rel = relativeToPrimary(id, bodiesRef.current, gravityEnv(docRef.current).G);
    if (!rel || !rel.primary) return;
    const pv = rel.primary.velocity;
    const vel = makeEscapeVelocity(rel, pv, 1.01);
    const next = updateEntityVelocity(docRef.current, id, vel);
    loadDocument(next, { keepSelection: id, updateBase: false });
    const speed = Math.hypot(vel[0] - pv[0], vel[1] - pv[1], vel[2] - pv[2]);
    setAppliedFormula(`v = 1.01·√(2GM/r) = ${format.speed(speed)}`);
  }, [format, loadDocument]);

  const guidedPlacePlanet = useCallback(() => {
    const doc = docRef.current;
    const star =
      doc.entities.find((e) => e.kind === 'grav-body' && entityBodyKind(e) === 'star') ??
      doc.entities.find((e) => e.kind === 'grav-body');
    const primaryPos: Vec3 = star
      ? [star.position[0], star.position[1], star.position[2]]
      : [0, 0, 0];
    const g = gravityEnv(doc);
    const rDefault =
      Math.abs(g.G - GRAVITY_CONFIG.G) > 1e-9 ? 4 : GRAVITY_CONFIG.constants.auM * 0.8;
    const pos: Vec3 = [primaryPos[0] + rDefault, primaryPos[1], primaryPos[2]];
    setTool('place');
    toolRef.current = 'place';
    addBodyPhysically(pos, { advanceGuide: true });
  }, [addBodyPhysically]);

  const guidedMakeCircular = useCallback(() => {
    if (!selectedRef.current) {
      const planet = docRef.current.entities.find(
        (e) => e.id !== 'editor-star' && e.kind === 'grav-body',
      );
      if (planet) selectBody(planet.id);
      else return;
    }
    applyMakeCircular();
  }, [applyMakeCircular, selectBody]);

  const guidedVerifyKepler = useCallback(() => {
    const id = selectedRef.current;
    if (!id) {
      setGuidedError(t('grav.editor.noPrimary'));
      return;
    }
    const rel = relativeToPrimary(id, bodiesRef.current, gravityEnv(docRef.current).G);
    if (!rel || !rel.primary || !(rel.elements.a > 0) || rel.elements.period === null) {
      setGuidedError(t('grav.guided.verifyFailed'));
      setGuidedCheck(null);
      return;
    }
    const formula = 2 * Math.PI * Math.sqrt(rel.elements.a ** 3 / Math.max(rel.mu, 1e-30));
    const measured = measuredPeriodFromProbeSamples(probeRef.current) ?? rel.elements.period;
    const err = Math.abs(measured - formula) / formula;
    setGuidedCheck(
      t('grav.guided.keplerCheck', {
        measured: format.time(measured),
        formula: format.time(formula),
        error: number(err * 100, { maximumFractionDigits: 3 }) + '%',
      }),
    );
    if (err <= 0.05) {
      setGuidedVerified(true);
      setGuidedError(null);
      advanceGuidedRef.current(5);
    } else {
      setGuidedVerified(false);
      setGuidedError(t('grav.guided.verifyFailed'));
    }
  }, [format, number, t]);

  function measuredPeriodFromProbeSamples(samples: readonly ProbeSample[]): number | null {
    return measuredPeriodFromSamplesLocal(samples);
  }

  const bringBackSelected = useCallback(() => {
    const id = selectedRef.current;
    if (!id) return;
    const baseEntity = baseDocRef.current.entities.find((e) => e.id === id);
    if (!baseEntity) return;
    const next = updateEntityPositionVelocity(
      docRef.current,
      id,
      baseEntity.position,
      baseEntity.velocity,
    );
    loadDocument(next, { keepSelection: id, updateBase: false });
  }, [loadDocument]);

  const applyHohmannBurn = useCallback(
    (which: 1 | 2) => {
      const doc = docRef.current;
      const g = gravityEnv(doc);
      const sat =
        doc.entities.find((e) => e.id === 'sat') ??
        doc.entities.find(
          (e) => e.toolId === 'grav.testParticle' || entityBodyKind(e) === 'testParticle',
        );
      const earth = doc.entities.find((e) => e.id === 'earth');
      if (!sat || !earth) return;
      const mu = g.G * (earth.params.massKg ?? 0);
      const baseSat = baseDocRef.current.entities.find((e) => e.id === sat.id) ?? sat;
      const r1 = Math.hypot(...baseSat.position);
      const r2 = geostationaryRadius(mu, GRAVITY_CONFIG.constants.geoPeriodSec);
      const h = hohmannTransfer(mu, r1, r2);
      const body = bodiesRef.current.find((b) => b.id === sat.id);
      if (!body) return;
      const rNow = Math.hypot(...body.position);
      if (which === 2 && Math.abs(rNow - r2) / r2 > 0.08) {
        setHohmannBurns((prev) => ({
          ...prev,
          message: t('grav.hohmann.waitApogee', {
            r2: format.distance(r2),
            r: format.distance(rNow),
          }),
        }));
        return;
      }
      const dv = which === 1 ? h.dv1 : h.dv2;
      const speed = Math.hypot(body.velocity[0], body.velocity[1], body.velocity[2]) || 1;
      const dir: Vec3 = [
        body.velocity[0] / speed,
        body.velocity[1] / speed,
        body.velocity[2] / speed,
      ];
      const mass = sat.params.massKg ?? body.massKg;
      const impulse: Vec3 = [dir[0] * dv * mass, dir[1] * dv * mass, dir[2] * dv * mass];
      clientRef.current?.command({ type: 'impulse', entityId: sat.id, impulse });
      engineRef.current?.applyCommand({ type: 'impulse', entityId: sat.id, impulse });
      setHohmannBurns((prev) => {
        const next = {
          burn1: prev.burn1 || which === 1,
          burn2: prev.burn2 || which === 2,
          dv1: which === 1 ? dv : prev.dv1,
          dv2: which === 2 ? dv : prev.dv2,
          message: '',
        };
        const ok1 = !next.burn1 || Math.abs(next.dv1 - h.dv1) / h.dv1 <= 0.05;
        const ok2 = !next.burn2 || Math.abs(next.dv2 - h.dv2) / h.dv2 <= 0.05;
        return {
          ...next,
          message: next.burn1 && next.burn2 && ok1 && ok2 ? t('grav.hohmann.success') : '',
        };
      });
    },
    [format, t],
  );

  const applyEscapeSpeed = useCallback(() => {
    const doc = docRef.current;
    const probe =
      doc.entities.find((e) => e.id === 'probe') ??
      doc.entities.find((e) => entityBodyKind(e) === 'testParticle');
    const earth = doc.entities.find((e) => e.id === 'earth');
    if (!probe || !earth) return;
    const body = bodiesRef.current.find((b) => b.id === probe.id);
    if (!body) return;
    const g = gravityEnv(doc);
    const mu = g.G * (earth.params.massKg ?? 0);
    const rPos = Math.hypot(...body.position);
    const vEsc = Math.sqrt((2 * mu) / Math.max(rPos, 1e-12));
    const speed = escapeSlider ?? vEsc;
    const currentSpeed = Math.hypot(body.velocity[0], body.velocity[1], body.velocity[2]);
    let dir: Vec3 =
      currentSpeed > 1e-6
        ? [
            body.velocity[0] / currentSpeed,
            body.velocity[1] / currentSpeed,
            body.velocity[2] / currentSpeed,
          ]
        : [0, 0, 1];
    if (currentSpeed <= 1e-6) {
      const rHat: Vec3 = [
        body.position[0] / rPos,
        body.position[1] / rPos,
        body.position[2] / rPos,
      ];
      dir = [-rHat[2], 0, rHat[0]];
    }
    const dv: Vec3 = [
      dir[0] * speed - body.velocity[0],
      dir[1] * speed - body.velocity[1],
      dir[2] * speed - body.velocity[2],
    ];
    const mass = probe.params.massKg ?? body.massKg;
    const impulse: Vec3 = [dv[0] * mass, dv[1] * mass, dv[2] * mass];
    clientRef.current?.command({ type: 'impulse', entityId: probe.id, impulse });
    engineRef.current?.applyCommand({ type: 'impulse', entityId: probe.id, impulse });
  }, [escapeSlider]);

  const toggleAppleUniform = useCallback(() => {
    const doc = cloneDoc(docRef.current);
    const g = gravityEnv(doc);
    const nextUniform = !appleUniform;
    const nextGravity: GravityEnvIR = { ...g };
    if (nextUniform) nextGravity.uniformGravityMps2 = -9.81;
    else delete nextGravity.uniformGravityMps2;
    const next: SceneDocument = { ...doc, gravity: nextGravity };
    setAppleUniform(nextUniform);
    loadDocument(next, { keepSelection: selectedRef.current, updateBase: false });
  }, [appleUniform, loadDocument]);

  const exportProbeCsv = useCallback(() => {
    const id = selectedRef.current;
    if (!id) return;
    const doc = docRef.current;
    const g = gravityEnv(doc);
    const rel = relativeToPrimary(id, bodiesRef.current, g.G);
    const csv = buildGravityProbeCsvLocal(probeRef.current, {
      sceneId: doc.id,
      sceneName: doc.name,
      bodyId: id,
      primary: rel?.primary?.id ?? 'none',
      G: g.G,
      softeningM: g.softeningM,
      integrator: g.integrator,
      dtSeconds: g.dtSeconds,
    });
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${doc.id}-${id}-probe.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    pushToast('sim.actions.saved');
  }, [pushToast]);

  const presetEntries = GRAVITY_CONFIG.presets.files.map((file) => {
    const idFromFile = file.replace(/^\d+-/, '').replace(/\.physia\.json$/, '');
    return { file, id: idFromFile };
  });

  const frameButtons = (
    <div className="grav-frame-row" role="radiogroup" aria-label={t('grav.frame.inertial')}>
      {(['inertial', 'follow', 'rotating'] as const).map((mode) => (
        <button
          key={mode}
          type="button"
          role="radio"
          aria-checked={frameMode === mode}
          className={`grav-chip-btn${frameMode === mode ? ' grav-chip-btn--active' : ''}`}
          data-testid={`grav-frame-${mode}`}
          onClick={() => {
            setFrameMode(mode);
            frameModeRef.current = mode;
            if (mode === 'follow') {
              const fallback =
                docRef.current.entities.find((e) => e.kind === 'grav-body' && !isHiddenEntity(e))
                  ?.id ?? null;
              const target = selectedRef.current ?? followIdRef.current ?? fallback;
              if (target) {
                setFollowId(target);
                followIdRef.current = target;
              }
            }
            setTick((v) => v + 1);
          }}
        >
          {t(`grav.frame.${mode}` as TranslationKey)}
        </button>
      ))}
    </div>
  );

  const startGuidedOrbit = useCallback(() => {
    const doc = buildGuidedStarOnlyScene();
    loadDocument(doc, { keepSelection: null, updateBase: true });
    setGuidedOn(true);
    setGuidedStep(0);
    guidedStepRef.current = 0;
    setGuidedDone(false);
    setGuidedVerified(false);
    setGuidedCheck(null);
    setGuidedError(null);
    saveGuidedProgress(0);
    setPresetsOpen(false);
    setTool('place');
    toolRef.current = 'place';
    pushToast('grav.guided.title');
  }, [loadDocument, pushToast]);
  startGuidedRef.current = startGuidedOrbit;

  const [failedFile, setFailedFile] = useState<string | null>(null);
  const [guideCollapsed, setGuideCollapsed] = useState(false);

  const envG = env;
  const scale = scaleFactor;
  const diag = ui.diag;
  const energyDrift = diag?.energyDriftFraction ?? 0;
  const driftAmber = Math.abs(energyDrift) > GRAVITY_CONFIG.diagnostics.energyDriftAmberFraction;
  const driftLabel = `${energyDrift >= 0 ? '+' : ''}${number(energyDrift * 100, { maximumFractionDigits: 3 })}%`;
  const physicalTime = ui.simTimeSec * timeFactor;
  const rate = speed * timeFactor;
  const elements = selectedPreview?.elements ?? null;
  const primaryName = selectedPreview?.primary
    ? (docState.entities.find((e) => e.id === selectedPreview.primary?.id)?.name ??
      selectedPreview.primary.id)
    : '—';
  const selectedEntity = selectedId
    ? (docState.entities.find((e) => e.id === selectedId) ?? null)
    : null;
  const escapingSelected = Boolean(elements && selectedBody && elements.escaping);
  const keplerCheckText = guidedCheck;
  const measuredProbePeriod = measuredPeriodFromSamplesLocal(probeSamples);
  const probePeriod = elements?.period ?? measuredProbePeriod;
  const speedOptions = GRAVITY_CONFIG.time.ladder.includes(
    speed as (typeof GRAVITY_CONFIG.time.ladder)[number],
  )
    ? GRAVITY_CONFIG.time.ladder
    : [...GRAVITY_CONFIG.time.ladder, speed].sort((a, b) => a - b);
  const listBodies = searchableBodies(docState, bodySearch);
  const listCap = 40;
  const shownBodies = listBodies.slice(0, listCap);
  const lensingAllowed = initialTier === 'high' || initialTier === 'ultra';

  const guidedStepDefs: readonly {
    readonly titleKey: TranslationKey;
    readonly bodyKey: TranslationKey;
    readonly actionKey: TranslationKey;
  }[] = [
    {
      titleKey: 'grav.guided.step1.title',
      bodyKey: 'grav.guided.step1.body',
      actionKey: 'grav.guided.step1.action',
    },
    {
      titleKey: 'grav.guided.step2.title',
      bodyKey: 'grav.guided.step2.body',
      actionKey: 'grav.guided.step2.action',
    },
    {
      titleKey: 'grav.guided.step3.title',
      bodyKey: 'grav.guided.step3.body',
      actionKey: 'grav.guided.step3.action',
    },
    {
      titleKey: 'grav.guided.step4.title',
      bodyKey: 'grav.guided.step4.body',
      actionKey: 'grav.guided.step4.action',
    },
    {
      titleKey: 'grav.guided.step5.title',
      bodyKey: 'grav.guided.step5.body',
      actionKey: 'grav.guided.step5.action',
    },
  ];
  const guidedDef = guidedStepDefs[Math.min(4, Math.max(0, guidedStep))] ?? guidedStepDefs[0]!;
  const guidedAction = () => {
    if (guidedStep === 0) guidedPlacePlanet();
    else if (guidedStep === 1) guidedMakeCircular();
    else if (guidedStep === 2) {
      if (paused) togglePlay();
    } else if (guidedStep === 3) advanceGuided(4);
    else if (guidedStep === 4) guidedVerifyKepler();
  };

  // Hohmann derived numbers
  const hohmannEarth = docState.entities.find((e) => e.id === 'earth');
  const hohmannSat = docState.entities.find((e) => e.id === 'sat');
  const hohmannBaseSat = baseDoc.entities.find((e) => e.id === 'sat') ?? hohmannSat;
  const hohmannMu = envG.G * (hohmannEarth?.params.massKg ?? 0);
  const hohmannR1 = hohmannBaseSat ? Math.hypot(...hohmannBaseSat.position) : 0;
  const hohmannR2 =
    hohmannMu > 0 ? geostationaryRadius(hohmannMu, GRAVITY_CONFIG.constants.geoPeriodSec) : 0;
  const hohmann =
    hohmannMu > 0 && hohmannR1 > 0 ? hohmannTransfer(hohmannMu, hohmannR1, hohmannR2) : null;
  const hohmannSatBody = bodies.find((b) => b.id === 'sat');
  const hohmannNowR = hohmannSatBody ? Math.hypot(...hohmannSatBody.position) : 0;

  // Escape panel derived
  const escapeEarth = docState.entities.find((e) => e.id === 'earth');
  const escapeProbe = docState.entities.find((e) => e.id === 'probe');
  const escapeMu = envG.G * (escapeEarth?.params.massKg ?? 0);
  const escapeProbeBody = bodies.find((b) => b.id === 'probe');
  const escapeR = escapeProbeBody
    ? Math.hypot(...escapeProbeBody.position)
    : escapeProbe
      ? Math.hypot(...escapeProbe.position)
      : 0;
  const escapeVesc = escapeMu > 0 && escapeR > 0 ? Math.sqrt((2 * escapeMu) / escapeR) : 0;
  const escapeValue = escapeSlider ?? escapeVesc;
  const escapeRatio = escapeVesc > 0 ? escapeValue / escapeVesc : 0;
  const escapeBound = elements ? elements.bound : escapeRatio < 1;
  const appleBody = bodies.find((b) => b.id === 'apple');
  const appleStart = baseDoc.entities.find((e) => e.id === 'earth');
  const appleHeight =
    appleBody && appleStart
      ? Math.max(
          0,
          appleBody.position[1] - (appleStart.position[1] + GRAVITY_CONFIG.constants.earthRadiusM),
        )
      : 0;
  const appleFallTime = Math.sqrt((2 * Math.max(appleHeight, 0)) / 9.81);

  // Stage 24 slingshot / Roche / transit derived values
  const slingshotBase = baseDoc.entities.find((e) => e.id === 'probe');
  const slingshotBody = bodies.find((b) => b.id === 'probe');
  const slingshotInitialSpeed = slingshotBase ? Math.hypot(...slingshotBase.velocity) : 0;
  const slingshotCurrentSpeed = slingshotBody ? Math.hypot(...slingshotBody.velocity) : 0;
  const slingshotRatio =
    slingshotInitialSpeed > 0 ? slingshotCurrentSpeed / slingshotInitialSpeed : 1;
  const rochePlanet = docState.entities.find((e) => e.id === 'planet');
  const rochePlanetRadius =
    rochePlanet?.params.physicalRadiusM ?? GRAVITY_CONFIG.roche.planetRadiusUnits;
  const rocheFluid = rocheLimit(
    rochePlanetRadius,
    GRAVITY_CONFIG.roche.planetDensityKgM3,
    GRAVITY_CONFIG.roche.moonDensityKgM3,
    true,
  );
  const rocheRigid = rocheLimit(
    rochePlanetRadius,
    GRAVITY_CONFIG.roche.planetDensityKgM3,
    GRAVITY_CONFIG.roche.moonDensityKgM3,
    false,
  );
  const rocheMoonBody = bodies.find((b) => b.id === 'moon');
  const rocheMoonRadius = rocheMoonBody
    ? Math.hypot(rocheMoonBody.position[0], rocheMoonBody.position[1], rocheMoonBody.position[2])
    : 0;
  const transitStar = docState.entities.find((e) => e.id === 'star');
  const transitPlanetBody = bodies.find((b) => b.id === 'planet');
  const transitStarRadius =
    transitStar?.params.physicalRadiusM ?? GRAVITY_CONFIG.transit.starRadiusM;
  const transitPlanetRadius = GRAVITY_CONFIG.transit.planetRadiusM;
  const transitMu = envG.G * (transitStar?.params.massKg ?? 0);
  const transitNow =
    transitPlanetBody && transitStar
      ? transitFluxAt(
          transitPlanetBody.position,
          transitStar.position,
          transitStarRadius,
          transitPlanetRadius,
        )
      : null;
  const transitBasePlanet = baseDoc.entities.find((e) => e.id === 'planet');
  const transitOrbitRadius = transitBasePlanet
    ? Math.hypot(...transitBasePlanet.position)
    : GRAVITY_CONFIG.transit.orbitRadiusM;
  const transitSamples =
    transitMu > 0
      ? transitCurve({
          mu: transitMu,
          orbitRadiusM: transitOrbitRadius,
          starRadiusM: transitStarRadius,
          planetRadiusM: transitPlanetRadius,
          inclinationDeg: GRAVITY_CONFIG.transit.inclinationDeg,
          samples: GRAVITY_CONFIG.transit.samples,
        })
      : [];
  const transitDepth = (transitPlanetRadius / Math.max(1e-9, transitStarRadius)) ** 2;
  const transitPeriod =
    transitMu > 0 && transitOrbitRadius > 0
      ? 2 * Math.PI * Math.sqrt(transitOrbitRadius ** 3 / transitMu)
      : 0;
  const transitGraph = (() => {
    if (transitSamples.length < 4) return null;
    const w = 220;
    const h = 58;
    const curvePath = transitSamples
      .map((sample, i) => {
        const x = (i / (transitSamples.length - 1)) * w;
        const y = 4 + ((1 - sample.flux) / Math.max(1e-9, transitDepth)) * (h - 10);
        return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
      })
      .join(' ');
    let marker: { readonly x: number; readonly y: number } | null = null;
    if (transitPlanetBody && transitNow) {
      const inc = (GRAVITY_CONFIG.transit.inclinationDeg * Math.PI) / 180;
      const px = transitPlanetBody.position[0];
      const pu =
        transitPlanetBody.position[1] * Math.cos(inc) +
        transitPlanetBody.position[2] * Math.sin(inc);
      const phase = Math.atan2(pu, px);
      const phase01 = (((phase % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) / (Math.PI * 2);
      marker = {
        x: phase01 * w,
        y: 4 + ((1 - transitNow.flux) / Math.max(1e-9, transitDepth)) * (h - 10),
      };
    }
    return { w, h, curvePath, marker };
  })();

  // Probe graph paths
  const probeGraph = (() => {
    if (probeSamples.length < 2) return null;
    const w = 220;
    const h = 58;
    const maxDist = Math.max(...probeSamples.map((s) => s.distanceM), 1e-9);
    const maxSpeed = Math.max(...probeSamples.map((s) => s.speedMps), 1e-9);
    const t0 = probeSamples[0]?.timeSec ?? 0;
    const t1 = probeSamples[probeSamples.length - 1]?.timeSec ?? t0 + 1;
    const span = Math.max(t1 - t0, 1e-9);
    const distPath = probeSamples
      .map(
        (s, i) =>
          `${i === 0 ? 'M' : 'L'} ${(((s.timeSec - t0) / span) * w).toFixed(1)} ${(h - (s.distanceM / maxDist) * (h - 6) - 3).toFixed(1)}`,
      )
      .join(' ');
    const speedPath = probeSamples
      .map(
        (s, i) =>
          `${i === 0 ? 'M' : 'L'} ${(((s.timeSec - t0) / span) * w).toFixed(1)} ${(h - (s.speedMps / maxSpeed) * (h - 6) - 3).toFixed(1)}`,
      )
      .join(' ');
    return { w, h, distPath, speedPath };
  })();

  const scaledG = envG.G !== GRAVITY_CONFIG.G;
  const displayedScaleFactor = scale;
  const scaleChipTitle = `${presetMeta?.lengthScale ?? '—'} · ${presetMeta?.massScale ?? '—'}`;
  const physicalTimeLabel = format.time(physicalTime);
  const rateLabel = format.time(rate);

  return (
    <div
      ref={stageRef}
      className={`lab-stage grav-stage${isGalaxy ? ' grav-stage--galaxy' : ''}`}
      data-testid="grav-stage"
      data-preset={presetId}
      data-tool={tool}
      data-guided-step={guidedStep}
      tabIndex={0}
      role="application"
      aria-label={t('grav.lab')}
      onKeyDown={stageKeyDown}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      onWheel={onWheel}
      onContextMenu={(event) => event.preventDefault()}
    >
      <canvas ref={canvasRef} className="lab-canvas" data-testid="lab-canvas" aria-hidden="true" />

      {isGalaxy && bodies.length > 0 ? (
        <div className="grav-galaxy-wrap">
          <GalaxyCanvas bodies={bodies} scaleFactor={scale} theme={effectiveTheme} tick={tick} />
        </div>
      ) : null}

      {!isGalaxy ? (
        <GravityOverlay
          handle={handleRef.current}
          doc={docState}
          bodies={bodies}
          frame={frameState}
          scaleFactor={scale}
          selectedId={selectedId}
          trails={trailsRef.current}
          prediction={prediction}
          dragArrow={arrowState}
          showGrid={showGrid}
          showLensing={showLensing}
          showLabels={showLabels}
          showTrails={showTrails}
          tier={initialTier}
          theme={effectiveTheme}
          reducedMotion={reducedMotion}
          uiTick={tick}
        />
      ) : null}

      <div className="lab-badge glass sim-badge grav-badge" data-testid="grav-badge">
        <span>{t('grav.lab')}</span>
        <span className="sim-badge__sep" aria-hidden="true" />
        <span data-testid="grav-preset-name">{t(`grav.preset.${presetId}` as TranslationKey)}</span>
        <span className="sim-badge__sep" aria-hidden="true" />
        <span className="sim-badge__honest">{t('grav.badge.honest')}</span>
      </div>

      <div className="grav-chips" data-testid="grav-chips" aria-live="polite">
        <span
          className="grav-chip grav-chip--scale"
          data-testid="grav-scale-chip"
          title={scaleChipTitle}
        >
          {t('grav.chip.scale')}: {presetMeta?.lengthScale ?? '—'} · {presetMeta?.massScale ?? '—'}
        </span>
        <span className="grav-chip" data-testid="grav-time-chip">
          {t('grav.time.rate', { rate: rateLabel })}
        </span>
        <span className="grav-chip" data-testid="grav-method-chip">
          {diag?.method === 'barnes-hut'
            ? t('grav.chip.methodBH', { theta: String(envG.theta) })
            : t('grav.chip.methodDirect')}
        </span>
        <span className="grav-chip" data-testid="grav-softening-chip">
          {t('grav.chip.softening', {
            value: number(envG.softeningM, { maximumFractionDigits: 3 }),
          })}
        </span>
        <span className="grav-chip" data-testid="grav-integrator-chip">
          {envG.integrator === 'yoshida4'
            ? t('grav.chip.integratorYoshida')
            : t('grav.chip.integratorLeapfrog')}
        </span>
        <span
          className={`grav-chip${driftAmber ? ' grav-chip--warn' : ''}`}
          data-testid="grav-drift-chip"
        >
          {driftAmber
            ? t('grav.chip.energyDriftWarn', { value: driftLabel })
            : t('grav.chip.energyDrift', { value: driftLabel })}
        </span>
        {diag?.accuracyLimited ? (
          <span className="grav-chip grav-chip--warn" data-testid="grav-accuracy-chip">
            {t('grav.chip.accuracyLimited')}
          </span>
        ) : null}
        {diag && diag.substepsLast > 1 && !diag.accuracyLimited ? (
          <span className="grav-chip grav-chip--info" data-testid="grav-substeps-chip">
            {t('grav.chip.slowing', { count: number(diag.substepsLast) })}
          </span>
        ) : null}
        {scaledG ? (
          <span className="grav-chip grav-chip--info" data-testid="grav-scaled-g-chip">
            {t('grav.chip.scaledG', { value: String(envG.G) })}
          </span>
        ) : null}
        {diag && diag.mergedTotal > 0 ? (
          <span className="grav-chip grav-chip--info" data-testid="grav-merged-chip">
            {t('grav.chip.merged', {
              count: number(diag.mergedTotal),
              heat: format.energy(diag.heatJ),
            })}
          </span>
        ) : null}
        {frameMode === 'rotating' ? (
          <span className="grav-chip grav-chip--info" data-testid="grav-rotating-note">
            {t('grav.frame.rotatingNote')}
          </span>
        ) : null}
        {frameMode === 'rotating' && followId ? (
          <span className="grav-chip grav-chip--warn" data-testid="grav-follow-precedence">
            {t('grav.frame.followPrecedence')}
          </span>
        ) : null}
        {escapingSelected ? (
          <span className="grav-chip grav-chip--warn" data-testid="grav-escaping-chip">
            {t('grav.chip.escaping', { name: selectedEntity?.name ?? '' })}
            <button
              type="button"
              className="grav-inline-btn"
              data-testid="grav-bring-back"
              onClick={bringBackSelected}
            >
              {t('grav.chip.bringBack')}
            </button>
          </span>
        ) : null}
        {diag?.nonFinite ? (
          <span className="grav-chip grav-chip--warn" data-testid="grav-nonfinite-chip">
            {t('grav.chip.nonFinite')}
          </span>
        ) : null}
      </div>

      {isGalaxy ? (
        <div className="grav-galaxy-note glass" data-testid="grav-galaxy-note">
          <strong>
            {t('grav.galaxy.count', { count: number(bodies.filter((b) => b.alive).length) })}
          </strong>
          <span>{t('grav.galaxy.topDown')}</span>
        </div>
      ) : null}

      {presetLoading ? (
        <div className="lab-overlay glass" role="status" data-testid="grav-loading">
          {t('grav.presets.loading')}
        </div>
      ) : null}
      {!ready && !presetLoading && !screenshot.active ? (
        <div className="lab-overlay glass" role="status" data-testid="grav-preparing">
          {t('grav.status.loading')}
        </div>
      ) : null}
      {workerError ? (
        <div className="lab-error glass" role="alert" data-testid="grav-error">
          <h2 className="lab-error__title">{t('grav.error.load')}</h2>
          <p className="lab-error__body">{workerError}</p>
          <Button variant="primary" icon={<IconRefresh size={18} />} onClick={resetScene}>
            {t('grav.tool.reset')}
          </Button>
        </div>
      ) : null}
      {presetLoadError ? (
        <div className="lab-error glass" role="alert" data-testid="grav-preset-error">
          <h2 className="lab-error__title">{t('grav.presets.loadFailed')}</h2>
          <div className="sim-actions">
            <Button
              variant="primary"
              onClick={() => {
                if (failedFile) void loadPresetFile(failedFile);
              }}
            >
              {t('grav.presets.retry')}
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                setPresetLoadError(null);
                setFailedFile(null);
              }}
            >
              {t('common.close')}
            </Button>
          </div>
        </div>
      ) : null}

      {leftOpen ? (
        <aside className="grav-left glass lab-panel-open" data-testid="grav-left">
          <LabPanelCollapse
            label={t('common.close')}
            testId="lab-collapse-gravity-left"
            onClose={() => setLeftOpen(false)}
          />
          {guidedOn && (presetId === 'editor' || presetId === 'guided') ? (
            <section className="grav-card" data-testid="grav-guided-card">
              <header className="grav-card__head">
                <h2 className="sim-panel__title">{t('grav.guided.title')}</h2>
                <div className="grav-card__actions">
                  <button
                    type="button"
                    className="sim-chip-btn"
                    data-testid="grav-guided-collapse"
                    onClick={() => setGuideCollapsed((v) => !v)}
                  >
                    {guideCollapsed ? '+' : '−'}
                  </button>
                  <button
                    type="button"
                    className="sim-chip-btn"
                    onClick={() => {
                      setGuidedOn(false);
                    }}
                  >
                    {t('common.close')}
                  </button>
                </div>
              </header>
              {!guideCollapsed ? (
                guidedDone || guidedStep >= 5 ? (
                  <p className="grav-card__body" data-testid="grav-guided-complete">
                    {t('grav.guided.complete')}
                  </p>
                ) : (
                  <>
                    <p className="grav-card__progress">
                      {t('grav.guided.progress', {
                        step: number(guidedStep + 1),
                        total: number(GRAVITY_CONFIG.guided.steps),
                      })}
                    </p>
                    <div
                      className="grav-steps"
                      role="progressbar"
                      aria-valuenow={guidedStep + 1}
                      aria-valuemin={1}
                      aria-valuemax={GRAVITY_CONFIG.guided.steps}
                    >
                      {Array.from({ length: GRAVITY_CONFIG.guided.steps }, (_, i) => (
                        <span
                          key={i}
                          className={`grav-step-dot${i < guidedStep ? ' grav-step-dot--done' : ''}${i === guidedStep ? ' grav-step-dot--current' : ''}`}
                        >
                          {number(i + 1)}
                        </span>
                      ))}
                    </div>
                    <h3 className="grav-card__subtitle" data-testid="grav-guided-title">
                      {t(guidedDef.titleKey)}
                    </h3>
                    <p className="grav-card__body" data-testid="grav-guided-body">
                      {t(guidedDef.bodyKey)}
                    </p>
                    {guidedStep === 4 && keplerCheckText ? (
                      <p className="grav-card__body num" data-testid="grav-guided-check">
                        {keplerCheckText}
                      </p>
                    ) : null}
                    {guidedVerified ? (
                      <p className="grav-card__ok">{t('grav.guided.verified')}</p>
                    ) : null}
                    {guidedError ? (
                      <p className="grav-card__err" role="alert">
                        {guidedError}
                      </p>
                    ) : null}
                    <div className="grav-card__actions">
                      <button
                        type="button"
                        className="grav-primary-btn"
                        data-testid="grav-guided-action"
                        onClick={guidedAction}
                      >
                        {t(guidedDef.actionKey)}
                      </button>
                      <Button
                        variant="secondary"
                        onClick={() => advanceGuided(Math.min(5, guidedStep + 1))}
                      >
                        {t('grav.guided.next')}
                      </Button>
                      <Button
                        variant="ghost"
                        onClick={() => advanceGuided(Math.min(5, guidedStep + 1))}
                      >
                        {t('grav.guided.skip')}
                      </Button>
                    </div>
                    <p className="field-description">{t('grav.guided.planetsNote')}</p>
                  </>
                )
              ) : null}
              <div className="grav-card__actions">
                <Button variant="ghost" onClick={startGuidedOrbit}>
                  {t('grav.guided.restart')}
                </Button>
              </div>
            </section>
          ) : (
            <section className="grav-card" data-testid="grav-preset-card">
              <header className="grav-card__head">
                <h2 className="sim-panel__title">
                  {t(`grav.preset.${presetId}` as TranslationKey)}
                </h2>
                <button
                  type="button"
                  className="sim-chip-btn"
                  data-testid="grav-preset-open"
                  onClick={() => {
                    setFailedFile(null);
                    setPresetsOpen(true);
                  }}
                >
                  {t('grav.presets.open')}
                </button>
              </header>
              <p className="grav-card__body">
                {t(`grav.presetDesc.${presetId}` as TranslationKey)}
              </p>
              {presetMeta ? (
                <details className="grav-details">
                  <summary>{t('grav.presets.notes')}</summary>
                  <p>{language === 'fa' ? presetMeta.notesFa : presetMeta.notesEn}</p>
                </details>
              ) : null}
              {presetMeta?.source ? (
                <details className="grav-details">
                  <summary>{t('grav.presets.source')}</summary>
                  <p>{presetMeta.source}</p>
                  {presetMeta.epoch ? <p>{presetMeta.epoch}</p> : null}
                </details>
              ) : null}
              <div className="grav-card__actions">
                <Button variant="primary" onClick={startGuidedOrbit}>
                  {t('grav.tool.guided')}
                </Button>
              </div>
            </section>
          )}

          <section className="grav-card" data-testid="grav-bodies-card">
            <header className="grav-card__head">
              <h2 className="sim-panel__title">{t('grav.bodies.title')}</h2>
              <span className="grav-muted num">
                {t('grav.bodies.count', {
                  shown: number(Math.min(listBodies.length, listCap)),
                  total: number(
                    docState.entities.filter((e) => e.kind === 'grav-body' && !isHiddenEntity(e))
                      .length,
                  ),
                })}
              </span>
            </header>
            <input
              className="input grav-search"
              type="search"
              value={bodySearch}
              onChange={(event) => setBodySearch(event.target.value)}
              placeholder={t('grav.bodies.search')}
              aria-label={t('grav.bodies.search')}
              data-testid="grav-body-search"
            />
            {shownBodies.length === 0 ? (
              <p className="field-description">{t('grav.bodies.empty')}</p>
            ) : null}
            <ul
              className="grav-body-list"
              role="listbox"
              aria-label={t('grav.bodies.listLabel')}
              data-testid="grav-bodies"
            >
              {shownBodies.map((entity) => {
                const b = bodies.find((item) => item.id === entity.id);
                const isSel = entity.id === selectedId;
                return (
                  <li key={entity.id} role="presentation">
                    <button
                      type="button"
                      role="option"
                      aria-selected={isSel}
                      className={`grav-body-item${isSel ? ' grav-body-item--selected' : ''}`}
                      data-testid={`grav-body-${entity.id}`}
                      data-body-id={entity.id}
                      onClick={() => selectBody(entity.id)}
                      onDoubleClick={() => {
                        selectBody(entity.id);
                        setFollowId(entity.id);
                        followIdRef.current = entity.id;
                        setFrameMode('follow');
                        frameModeRef.current = 'follow';
                        handleRef.current?.focusOn(entity.id);
                      }}
                    >
                      <span
                        className="grav-body-dot"
                        style={{ background: entity.appearance.color }}
                        aria-hidden="true"
                      />
                      <span className="grav-body-name">{entity.name}</span>
                      {b ? (
                        <span className="grav-body-mass num">{format.mass(b.massKg)}</span>
                      ) : null}
                    </button>
                  </li>
                );
              })}
            </ul>
            {listBodies.length > listCap ? (
              <p className="field-description num">
                {t('grav.bodies.truncated', {
                  shown: number(listCap),
                  total: number(listBodies.length),
                })}
              </p>
            ) : null}
          </section>

          <section className="grav-card" data-testid="grav-probe-card">
            <header className="grav-card__head">
              <h2 className="sim-panel__title">{t('grav.probe.title')}</h2>
              <div className="grav-card__actions">
                <button
                  type="button"
                  className="sim-chip-btn"
                  data-testid="grav-probe-csv"
                  disabled={!selectedId || probeSamples.length === 0}
                  onClick={exportProbeCsv}
                >
                  {t('grav.probe.exportCsv')}
                </button>
                <button
                  type="button"
                  className="sim-chip-btn"
                  onClick={() => setProbeOpen((v) => !v)}
                >
                  {probeOpen ? '−' : '+'}
                </button>
              </div>
            </header>
            {probeOpen ? (
              !selectedId || probeSamples.length < 2 ? (
                <p className="field-description" data-testid="grav-probe-empty">
                  {t('grav.probe.empty')}
                </p>
              ) : (
                <>
                  <svg
                    className="grav-probe-graph"
                    viewBox={`0 0 ${probeGraph?.w ?? 220} ${probeGraph?.h ?? 58}`}
                    role="img"
                    aria-label={t('grav.probe.series')}
                    data-testid="grav-probe-graph"
                  >
                    <rect x="0" y="0" width="220" height="58" rx="6" className="grav-graph-bg" />
                    {probeGraph ? (
                      <path
                        d={probeGraph.distPath}
                        fill="none"
                        stroke="#7C3AED"
                        strokeWidth="1.6"
                      />
                    ) : null}
                    {probeGraph ? (
                      <path
                        d={probeGraph.speedPath}
                        fill="none"
                        stroke="#0EA5E9"
                        strokeWidth="1.6"
                      />
                    ) : null}
                  </svg>
                  <div className="grav-legend-row">
                    <span>
                      <i className="grav-swatch grav-swatch--dist" />
                      {t('grav.probe.legendDistance')}
                    </span>
                    <span>
                      <i className="grav-swatch grav-swatch--speed" />
                      {t('grav.probe.legendSpeed')}
                    </span>
                  </div>
                  <dl className="grav-readout num">
                    <div>
                      <dt>{t('grav.probe.distance')}</dt>
                      <dd data-testid="grav-probe-distance">
                        {format.distance(probeSamples[probeSamples.length - 1]?.distanceM ?? 0)}
                      </dd>
                    </div>
                    <div>
                      <dt>{t('grav.probe.speed')}</dt>
                      <dd data-testid="grav-probe-speed">
                        {format.speed(probeSamples[probeSamples.length - 1]?.speedMps ?? 0)}
                      </dd>
                    </div>
                    <div>
                      <dt>{t('grav.probe.energy')}</dt>
                      <dd data-testid="grav-probe-energy">
                        {format.energy(probeSamples[probeSamples.length - 1]?.specificEnergy ?? 0)}
                      </dd>
                    </div>
                    <div>
                      <dt>{t('grav.probe.angularMomentum')}</dt>
                      <dd>
                        {number(probeSamples[probeSamples.length - 1]?.angularMomentum ?? 0, {
                          maximumFractionDigits: 3,
                        })}{' '}
                        m²/s
                      </dd>
                    </div>
                    <div>
                      <dt>{t('grav.probe.period')}</dt>
                      <dd>
                        {probePeriod
                          ? format.time(probePeriod)
                          : t('grav.inspector.undefinedHyperbolic')}
                      </dd>
                    </div>
                    <div>
                      <dt>{t('grav.probe.measuredPeriod')}</dt>
                      <dd data-testid="grav-probe-measured-period">
                        {measuredProbePeriod
                          ? format.time(measuredProbePeriod)
                          : t('grav.probe.measuring')}
                      </dd>
                    </div>
                  </dl>
                  <p className="field-description num">
                    {t('grav.probe.samples', { count: number(probeSamples.length) })}
                  </p>
                </>
              )
            ) : null}
          </section>
        </aside>
      ) : (
        <LabPanelTab
          label={t('lab.scenes')}
          side="start"
          testId="lab-tab-gravity-left"
          onOpen={() => setLeftOpen(true)}
        />
      )}

      {inspectorOpen ? (
        <aside
          className="sim-inspector grav-inspector glass lab-panel-open"
          data-testid="grav-inspector"
          aria-label={t('grav.inspector.title')}
        >
          <LabPanelCollapse
            label={t('common.close')}
            testId="lab-collapse-gravity-inspector"
            onClose={() => setInspectorOpen(false)}
          />
          <header className="grav-card__head">
            <h2 className="sim-panel__title">{t('grav.inspector.title')}</h2>
            <span className="grav-muted num" data-testid="grav-frame-chip">
              {localizedFrame(frameMode, t)}
            </span>
          </header>
          <div className="grav-card__actions">{frameButtons}</div>
          {presetId === 'apple-drop' ? (
            <section className="grav-section" data-testid="grav-apple-panel">
              <h3 className="grav-section__title">{t('grav.apple.title')}</h3>
              <div className="grav-card__actions">
                <Button
                  variant={appleUniform ? 'primary' : 'secondary'}
                  onClick={toggleAppleUniform}
                  data-testid="grav-apple-toggle"
                >
                  {appleUniform ? t('grav.apple.uniform') : t('grav.apple.inverseSquare')}
                </Button>
              </div>
              <p className="field-description num">
                {t('grav.apple.mode')}:{' '}
                {appleUniform ? t('grav.apple.uniform') : t('grav.apple.inverseSquare')}
              </p>
              <p className="field-description num">
                {t('grav.apple.height', { value: format.distance(Math.max(0, appleHeight)) })}
              </p>
              <p className="field-description num">
                {t('grav.apple.fallTime', {
                  height: format.distance(10),
                  time: format.time(appleFallTime),
                })}
              </p>
              <p className="field-description">{t('grav.apple.note')}</p>
              <p className="field-description">{t('grav.apple.bounceNote')}</p>
            </section>
          ) : null}
          {presetId === 'escape-velocity' ? (
            <section className="grav-section" data-testid="grav-escape-panel">
              <h3 className="grav-section__title">{t('grav.escape.title')}</h3>
              <label className="sim-field">
                <span className="field-label">{t('grav.escape.launchSpeed')}</span>
                <input
                  type="range"
                  min={0}
                  max={Math.max(100, Math.round(escapeVesc * 2))}
                  step={Math.max(1, Math.round(escapeVesc / 200))}
                  value={Math.round(escapeValue)}
                  data-testid="grav-escape-slider"
                  onChange={(event) => setEscapeSlider(Number(event.target.value))}
                />
              </label>
              <p className="field-description num">
                {number(escapeValue, { maximumFractionDigits: 0 })} m/s ·{' '}
                {t('grav.escape.ratio', {
                  ratio: number(escapeRatio, { maximumFractionDigits: 3 }),
                })}
              </p>
              <p className="field-description num">
                {t('grav.escape.threshold', { speed: format.speed(escapeVesc) })}
              </p>
              <p className="field-description num">
                {escapeBound
                  ? `● ${t('grav.inspector.bound')}`
                  : `↗ ${t('grav.inspector.escaping')}`}
              </p>
              <Button variant="primary" onClick={applyEscapeSpeed} data-testid="grav-escape-apply">
                {t('grav.escape.apply')}
              </Button>
              <p className="field-description">{t('grav.escape.hint')}</p>
            </section>
          ) : null}
          {presetId === 'hohmann-leo-geo' && hohmann ? (
            <section className="grav-section" data-testid="grav-hohmann-panel">
              <h3 className="grav-section__title">{t('grav.hohmann.title')}</h3>
              <dl className="grav-readout num">
                <div>
                  <dt>{t('grav.hohmann.r1')}</dt>
                  <dd>{format.distance(hohmannR1)}</dd>
                </div>
                <div>
                  <dt>{t('grav.hohmann.r2')}</dt>
                  <dd>{format.distance(hohmannR2)}</dd>
                </div>
                <div>
                  <dt>{t('grav.hohmann.dv1')}</dt>
                  <dd data-testid="grav-hohmann-dv1">{format.speed(hohmann.dv1)}</dd>
                </div>
                <div>
                  <dt>{t('grav.hohmann.dv2')}</dt>
                  <dd data-testid="grav-hohmann-dv2">{format.speed(hohmann.dv2)}</dd>
                </div>
                <div>
                  <dt>{t('grav.hohmann.transfer')}</dt>
                  <dd data-testid="grav-hohmann-transfer">
                    {format.time(hohmann.transferTimeSec)}
                  </dd>
                </div>
                <div>
                  <dt>{t('grav.hohmann.total')}</dt>
                  <dd>{format.speed(hohmann.totalDv)}</dd>
                </div>
                <div>
                  <dt>{t('grav.hohmann.currentRadius')}</dt>
                  <dd>{format.distance(hohmannNowR)}</dd>
                </div>
              </dl>
              <div className="grav-card__actions">
                <Button
                  variant={hohmannBurns.burn1 ? 'secondary' : 'primary'}
                  onClick={() => applyHohmannBurn(1)}
                  data-testid="grav-hohmann-burn1"
                >
                  {t('grav.hohmann.burn1')}
                </Button>
                <Button
                  variant={hohmannBurns.burn2 ? 'secondary' : 'primary'}
                  onClick={() => applyHohmannBurn(2)}
                  data-testid="grav-hohmann-burn2"
                >
                  {t('grav.hohmann.burn2')}
                </Button>
              </div>
              {hohmannBurns.burn1 || hohmannBurns.burn2 ? (
                <p className="field-description num" data-testid="grav-hohmann-applied">
                  {t('grav.hohmann.applied', {
                    dv1: format.speed(hohmannBurns.dv1),
                    dv2: format.speed(hohmannBurns.dv2),
                  })}
                </p>
              ) : null}
              {hohmannBurns.message ? (
                <p className="grav-card__ok" data-testid="grav-hohmann-message">
                  {hohmannBurns.message}
                </p>
              ) : null}
              <p className="field-description">{t('grav.hohmann.notes')}</p>
              <Button variant="ghost" onClick={resetScene}>
                {t('grav.hohmann.reset')}
              </Button>
            </section>
          ) : null}
          {presetId === 'slingshot-assist' ? (
            <section className="grav-section" data-testid="grav-slingshot-panel">
              <h3 className="grav-section__title">{t('grav.slingshot.title')}</h3>
              <dl className="grav-readout num">
                <div>
                  <dt>{t('grav.slingshot.initialSpeed')}</dt>
                  <dd>{format.speed(slingshotInitialSpeed)}</dd>
                </div>
                <div>
                  <dt>{t('grav.slingshot.currentSpeed')}</dt>
                  <dd data-testid="grav-slingshot-speed">{format.speed(slingshotCurrentSpeed)}</dd>
                </div>
                <div>
                  <dt>{t('grav.slingshot.boost')}</dt>
                  <dd data-testid="grav-slingshot-boost">
                    ×{number(slingshotRatio, { maximumFractionDigits: 2 })}
                  </dd>
                </div>
              </dl>
              <p className="field-description">{t('grav.slingshot.notes')}</p>
            </section>
          ) : null}
          {presetId === 'roche-limit' ? (
            <section className="grav-section" data-testid="grav-roche-panel">
              <h3 className="grav-section__title">{t('grav.roche.title')}</h3>
              <dl className="grav-readout num">
                <div>
                  <dt>{t('grav.roche.fluid')}</dt>
                  <dd data-testid="grav-roche-fluid">
                    {format.distance(rocheFluid * GRAVITY_CONFIG.roche.scaledUnitM)}
                  </dd>
                </div>
                <div>
                  <dt>{t('grav.roche.rigid')}</dt>
                  <dd data-testid="grav-roche-rigid">
                    {format.distance(rocheRigid * GRAVITY_CONFIG.roche.scaledUnitM)}
                  </dd>
                </div>
                <div>
                  <dt>{t('grav.roche.moon')}</dt>
                  <dd>{format.distance(rocheMoonRadius * GRAVITY_CONFIG.roche.scaledUnitM)}</dd>
                </div>
              </dl>
              <p className="field-description">{t('grav.roche.notes')}</p>
            </section>
          ) : null}
          {presetId === 'exoplanet-transit' ? (
            <section className="grav-section" data-testid="grav-transit-panel">
              <h3 className="grav-section__title">{t('grav.transit.title')}</h3>
              <dl className="grav-readout num">
                <div>
                  <dt>{t('grav.transit.depth')}</dt>
                  <dd data-testid="grav-transit-depth">
                    {number(transitDepth * 100, { maximumFractionDigits: 3 })}%
                  </dd>
                </div>
                <div>
                  <dt>{t('grav.transit.period')}</dt>
                  <dd>{format.time(transitPeriod)}</dd>
                </div>
                <div>
                  <dt>{t('grav.transit.flux')}</dt>
                  <dd data-testid="grav-transit-flux">
                    {number((transitNow?.flux ?? 1) * 100, { maximumFractionDigits: 3 })}%
                  </dd>
                </div>
              </dl>
              {transitGraph ? (
                <svg
                  className="grav-transit-graph"
                  viewBox={`0 0 ${transitGraph.w} ${transitGraph.h}`}
                  role="img"
                  aria-label={t('grav.transit.curveLabel')}
                  data-testid="grav-transit-graph"
                >
                  <path
                    d={transitGraph.curvePath}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.4"
                  />
                  {transitGraph.marker ? (
                    <circle
                      cx={transitGraph.marker.x}
                      cy={transitGraph.marker.y}
                      r="3"
                      fill="currentColor"
                    />
                  ) : null}
                </svg>
              ) : null}
              <p className="field-description">
                {transitNow?.inFront ? t('grav.transit.inFront') : t('grav.transit.behind')}
              </p>
              <p className="field-description">{t('grav.transit.notes')}</p>
            </section>
          ) : null}
          {presetId === 'lagrange-playground' ? (
            <section className="grav-section" data-testid="grav-lagrange-panel">
              <h3 className="grav-section__title">{t('grav.lagrange.title')}</h3>
              <p className="field-description">{t('grav.lagrange.stable')}</p>
              <p className="field-description">{t('grav.lagrange.rotating')}</p>
              <p className="field-description">{t('grav.lagrange.markers')}</p>
              <dl className="grav-readout num">
                {docState.entities
                  .filter((e) => e.kind === 'grav-marker')
                  .map((e) => (
                    <div key={e.id}>
                      <dt>{e.name}</dt>
                      <dd>{format.distance(Math.hypot(...e.position))}</dd>
                    </div>
                  ))}
              </dl>
            </section>
          ) : null}
          {presetId === 'galaxy-collision' ? (
            <p className="field-description" data-testid="grav-galaxy-model-note">
              {t('grav.galaxy.note')}
            </p>
          ) : null}
          {presetId === 'figure-eight' ? (
            <p className="field-description">{t('grav.figure8.note')}</p>
          ) : null}
          {presetId === 'binary-stars' ? (
            <p className="field-description">{t('grav.binary.note')}</p>
          ) : null}
          {presetId === 'full-solar' || presetId === 'inner-solar' ? (
            <p className="field-description">{t('grav.solar.note')}</p>
          ) : null}

          {selectedEntity && selectedBody ? (
            <>
              <div className="mech-badges">
                <span className="mech-pass-badge" data-testid="grav-selected-name">
                  {selectedEntity.name}
                </span>
                {selectedBody.fixed ? (
                  <span className="mech-pass-badge">{t('grav.chip.fixedNote')}</span>
                ) : null}
                {elements ? (
                  <span
                    className={`mech-pass-badge ${elements.escaping ? 'mech-pass-badge--fail' : elements.bound ? 'mech-pass-badge--pass' : ''}`}
                    data-testid="grav-bound-badge"
                  >
                    {elements.bound
                      ? `● ${t('grav.inspector.bound')}`
                      : elements.escaping
                        ? `↗ ${t('grav.inspector.escaping')}`
                        : `± ${t('grav.inspector.borderline')}`}
                  </span>
                ) : null}
              </div>
              <div className="grav-inspector-row">
                <label className="sim-field">
                  <span className="field-label">{t('grav.inspector.mass')}</span>
                  <input
                    className="input num"
                    type="number"
                    step="any"
                    data-testid="grav-field-mass"
                    value={fieldValues.mass}
                    onChange={(event) =>
                      setFieldValues((v) => ({ ...v, mass: event.target.value }))
                    }
                  />
                </label>
                <label className="sim-field">
                  <span className="field-label">{t('grav.inspector.massUnit')}</span>
                  <select
                    className="select"
                    value={massUnit}
                    onChange={(event) => setMassUnit(event.target.value as 'kg' | 'earth' | 'sun')}
                  >
                    <option value="kg">{t('grav.unit.kg')}</option>
                    <option value="earth">{t('grav.unit.earth')}</option>
                    <option value="sun">{t('grav.unit.sun')}</option>
                  </select>
                </label>
                <Button variant="secondary" onClick={applyMass} data-testid="grav-apply-mass">
                  {t('grav.inspector.applyMass')}
                </Button>
              </div>
              <p className="field-description num">
                {t('grav.inspector.radius')}: {format.distance(selectedBody.displayRadiusM)} ·{' '}
                {t('grav.inspector.physicalRadius')}:{' '}
                {selectedBody.physicalRadiusM > 0
                  ? format.distance(selectedBody.physicalRadiusM)
                  : '—'}
              </p>
              <p className="field-description">{t('grav.inspector.drawnNote')}</p>
              <div className="grav-inspector-velocity">
                <span className="field-label">{t('grav.inspector.velocity')}</span>
                <div className="grav-vel-grid">
                  {(['vx', 'vy', 'vz'] as const).map((key) => (
                    <label key={key} className="sim-field">
                      <span className="field-label">
                        {t(`grav.inspector.${key}` as TranslationKey)}
                      </span>
                      <input
                        className="input num"
                        type="number"
                        step="any"
                        data-testid={`grav-field-${key}`}
                        value={fieldValues[key]}
                        onChange={(event) =>
                          setFieldValues((v) => ({ ...v, [key]: event.target.value }))
                        }
                        onKeyDown={(event) => {
                          if (event.key === 'Enter') applyInspector();
                        }}
                      />
                    </label>
                  ))}
                </div>
                <div className="grav-card__actions">
                  <Button
                    variant="primary"
                    onClick={applyInspector}
                    data-testid="grav-apply-velocity"
                  >
                    {t('grav.inspector.applyVelocity')}
                  </Button>
                  <Button
                    variant="secondary"
                    tooltip={t('grav.inspector.makeCircularTip', {
                      speed: format.speed(
                        selectedPreview && selectedPreview.mu > 0
                          ? Math.sqrt(
                              selectedPreview.mu /
                                Math.max(Math.hypot(...selectedPreview.relPosition), 1e-12),
                            )
                          : 0,
                      ),
                    })}
                    onClick={applyMakeCircular}
                    data-testid="grav-make-circular"
                  >
                    {t('grav.inspector.makeCircular')}
                  </Button>
                  <Button
                    variant="secondary"
                    tooltip={t('grav.inspector.makeEscapeTip', {
                      speed: format.speed(
                        selectedPreview && selectedPreview.mu > 0
                          ? Math.sqrt(
                              (2 * selectedPreview.mu) /
                                Math.max(Math.hypot(...selectedPreview.relPosition), 1e-12),
                            ) * 1.01
                          : 0,
                      ),
                    })}
                    onClick={applyMakeEscape}
                    data-testid="grav-make-escape"
                  >
                    {t('grav.inspector.makeEscape')}
                  </Button>
                </div>
                {appliedFormula ? (
                  <p className="field-description num" data-testid="grav-applied-formula">
                    {t('grav.inspector.appliedFormula', { formula: appliedFormula })}
                  </p>
                ) : null}
                {fieldError ? (
                  <p className="sim-field-error" role="alert">
                    {fieldError}
                  </p>
                ) : null}
                <p className="field-description">{t('grav.inspector.velocityHint')}</p>
              </div>
              <div className="grav-card__actions">
                <button
                  type="button"
                  className="sim-chip-btn"
                  aria-pressed={selectedEntity.options?.trail !== false}
                  onClick={() => {
                    const next = cloneDoc(docRef.current);
                    const ent = next.entities.find((e) => e.id === selectedEntity.id);
                    if (ent)
                      ent.options = { ...(ent.options ?? {}), trail: ent.options?.trail === false };
                    loadDocument(next, { keepSelection: selectedEntity.id, updateBase: false });
                  }}
                >
                  {t('grav.inspector.trail')}
                </button>
                <button
                  type="button"
                  className="sim-chip-btn"
                  aria-pressed={frameMode === 'follow' && followId === selectedEntity.id}
                  data-testid="grav-follow"
                  onClick={() => {
                    const nextId =
                      frameMode === 'follow' && followId === selectedEntity.id
                        ? null
                        : selectedEntity.id;
                    setFollowId(nextId);
                    followIdRef.current = nextId;
                    if (nextId && frameMode === 'inertial') {
                      setFrameMode('follow');
                      frameModeRef.current = 'follow';
                    }
                    setTick((v) => v + 1);
                  }}
                >
                  {frameMode === 'follow' && followId === selectedEntity.id
                    ? t('grav.inspector.following')
                    : t('grav.inspector.follow')}
                </button>
              </div>
              <section className="grav-section" data-testid="grav-kepler-section">
                <h3 className="grav-section__title">{t('grav.inspector.kepler')}</h3>
                {elements ? (
                  <>
                    <p className="field-description num">
                      {t('grav.inspector.primary')}: {primaryName}
                    </p>
                    <dl className="grav-readout num">
                      <div>
                        <dt>{t('grav.inspector.a')}</dt>
                        <dd data-testid="grav-kep-a">{format.distance(elements.a)}</dd>
                      </div>
                      <div>
                        <dt>{t('grav.inspector.e')}</dt>
                        <dd data-testid="grav-kep-e">
                          {number(elements.e, { maximumFractionDigits: 5 })}
                        </dd>
                      </div>
                      <div>
                        <dt>{t('grav.inspector.period')}</dt>
                        <dd data-testid="grav-kep-period">
                          {elements.period !== null
                            ? format.time(elements.period)
                            : t('grav.inspector.undefinedHyperbolic')}
                        </dd>
                      </div>
                      <div>
                        <dt>{t('grav.inspector.periapsis')}</dt>
                        <dd data-testid="grav-kep-peri">
                          {elements.e < 1e-6
                            ? '—'
                            : elements.periapsis !== null
                              ? format.distance(elements.periapsis)
                              : '—'}
                        </dd>
                      </div>
                      <div>
                        <dt>{t('grav.inspector.apoapsis')}</dt>
                        <dd data-testid="grav-kep-apo">
                          {elements.apoapsis !== null ? format.distance(elements.apoapsis) : '—'}
                        </dd>
                      </div>
                      <div>
                        <dt>{t('grav.inspector.energy')}</dt>
                        <dd data-testid="grav-kep-energy">
                          {format.energy(elements.specificEnergy)}
                        </dd>
                      </div>
                      <div>
                        <dt>{t('grav.inspector.angularMomentum')}</dt>
                        <dd>
                          {number(elements.specificAngularMomentum, { maximumFractionDigits: 3 })}{' '}
                          m²/s
                        </dd>
                      </div>
                      <div>
                        <dt>{t('grav.inspector.inclination')}</dt>
                        <dd>
                          {number((elements.inclination * 180) / Math.PI, {
                            maximumFractionDigits: 1,
                          })}
                          °
                        </dd>
                      </div>
                      <div>
                        <dt>{t('grav.inspector.speedHere')}</dt>
                        <dd>{format.speed(Math.hypot(...selectedBody.velocity))}</dd>
                      </div>
                      <div>
                        <dt>{t('grav.inspector.escapeHere')}</dt>
                        <dd data-testid="grav-kep-esc">
                          {format.speed(
                            selectedPreview && selectedPreview.mu > 0
                              ? Math.sqrt(
                                  (2 * selectedPreview.mu) /
                                    Math.max(Math.hypot(...selectedPreview.relPosition), 1e-12),
                                )
                              : 0,
                          )}
                        </dd>
                      </div>
                      <div>
                        <dt>{t('grav.inspector.distance')}</dt>
                        <dd>{format.distance(Math.hypot(...selectedPreview!.relPosition))}</dd>
                      </div>
                    </dl>
                    {predictionNote ? (
                      <p className="field-description" data-testid="grav-prediction-note">
                        {predictionNote}
                      </p>
                    ) : null}
                  </>
                ) : (
                  <p className="field-description">{t('grav.editor.noPrimary')}</p>
                )}
              </section>
            </>
          ) : (
            <p className="field-description" data-testid="grav-no-selection">
              {t('grav.inspector.noSelection')}
            </p>
          )}
        </aside>
      ) : (
        <LabPanelTab
          label={t('grav.inspector.title')}
          side="end"
          testId="lab-tab-gravity-inspector"
          onOpen={() => setInspectorOpen(true)}
        />
      )}

      <section
        className={`time-cluster grav-time-cluster glass${paused ? ' time-cluster--paused' : ''}`}
        aria-label={t('sim.time.label')}
        data-testid="time-cluster"
      >
        <div className="time-cluster__row">
          <Tooltip content={paused ? t('grav.time.play') : t('grav.time.pause')}>
            <button
              type="button"
              className="icon-btn icon-btn--primary"
              aria-label={paused ? t('grav.time.play') : t('grav.time.pause')}
              data-testid="grav-play-pause"
              onClick={togglePlay}
            >
              {paused ? (
                <IconPlay size={20} />
              ) : (
                <span className="pause-glyph" aria-hidden="true" />
              )}
            </button>
          </Tooltip>
          <label className="grav-speed-select">
            <span className="field-label">{t('grav.time.speed')}</span>
            <select
              className="select"
              value={speed}
              data-testid="grav-speed"
              onChange={(event) => changeSpeed(Number(event.target.value))}
            >
              {speedOptions.map((value) => (
                <option key={value} value={value}>{`×${value}`}</option>
              ))}
            </select>
          </label>
          <Tooltip content={t('grav.tool.reset')}>
            <button
              type="button"
              className="icon-btn"
              aria-label={t('grav.tool.reset')}
              data-testid="grav-reset"
              onClick={resetScene}
            >
              <IconRefresh size={17} />
            </button>
          </Tooltip>
          <output
            className="time-cluster__clock num"
            aria-label={t('grav.time.clock', { time: physicalTimeLabel })}
            data-testid="grav-clock"
          >
            {t('grav.time.clock', { time: physicalTimeLabel })}
          </output>
        </div>
      </section>

      {toolsOpen ? (
        <div
          className="grav-dock glass lab-panel-open"
          data-testid="grav-dock"
          role="toolbar"
          aria-label={t('grav.lab')}
        >
          <LabPanelCollapse
            label={t('common.close')}
            testId="lab-collapse-gravity-tools"
            onClose={() => setToolsOpen(false)}
          />
          <div className="mech-dock__row">
            <Tooltip content={t('grav.time.rewind')}>
              <button
                type="button"
                className="icon-btn"
                aria-label={t('grav.time.rewind')}
                data-testid="grav-rewind"
                onClick={rewind}
              >
                <IconRefresh size={17} />
              </button>
            </Tooltip>
            <Tooltip content={t('grav.time.step')}>
              <button
                type="button"
                className="icon-btn"
                aria-label={t('grav.time.step')}
                data-testid="grav-step"
                onClick={stepOnce}
              >
                <span aria-hidden="true">▸</span>
              </button>
            </Tooltip>
            {(['select', 'place', 'velocity'] as const).map((id) => (
              <Tooltip key={id} content={t(`grav.tool.${id}Tip` as TranslationKey)}>
                <button
                  type="button"
                  className={`mech-tool-btn${tool === id ? ' mech-tool-btn--active' : ''}`}
                  aria-pressed={tool === id}
                  data-testid={`grav-tool-${id}`}
                  onClick={() => {
                    if (dragRef.current) finishVelocityDrag(true);
                    setTool(id);
                    toolRef.current = id;
                  }}
                >
                  {t(`grav.tool.${id}` as TranslationKey)}
                </button>
              </Tooltip>
            ))}
          </div>
          <div className="mech-dock__row grav-dock__toggles">
            <button
              type="button"
              className={`sim-chip-btn${showTrails ? ' grav-chip-btn--active' : ''}`}
              aria-pressed={showTrails}
              title={t('grav.tool.trailsTip')}
              data-testid="grav-toggle-trails"
              onClick={() => setShowTrails((v) => !v)}
            >
              {t('grav.tool.trails')}
            </button>
            <button
              type="button"
              className={`sim-chip-btn${showGrid ? ' grav-chip-btn--active' : ''}`}
              aria-pressed={showGrid}
              title={t('grav.tool.gridTip')}
              data-testid="grav-toggle-grid"
              onClick={() => setShowGrid((v) => !v)}
            >
              {t('grav.tool.grid')}
            </button>
            <button
              type="button"
              className={`sim-chip-btn${showLensing ? ' grav-chip-btn--active' : ''}`}
              aria-pressed={showLensing}
              disabled={!lensingAllowed}
              title={lensingAllowed ? t('grav.tool.lensingTip') : t('grav.tool.lensingUnavailable')}
              data-testid="grav-toggle-lensing"
              onClick={() => setShowLensing((v) => !v)}
            >
              {t('grav.tool.lensing')}
            </button>
            <button
              type="button"
              className={`sim-chip-btn${showLabels ? ' grav-chip-btn--active' : ''}`}
              aria-pressed={showLabels}
              title={t('grav.tool.labelsTip')}
              data-testid="grav-toggle-labels"
              onClick={() => setShowLabels((v) => !v)}
            >
              {t('grav.tool.labels')}
            </button>
            <button
              type="button"
              className="mech-tool-btn"
              data-testid="grav-presets-dock"
              onClick={() => {
                setFailedFile(null);
                setPresetsOpen(true);
              }}
            >
              {t('grav.presets.open')}
            </button>
            <button
              type="button"
              className="mech-tool-btn"
              data-testid="grav-guided-dock"
              onClick={startGuidedOrbit}
            >
              {t('grav.tool.guided')}
            </button>
          </div>
          {tool === 'place' ? (
            <span className="sr-only" data-testid="grav-place-hint">
              {t('grav.editor.placeHint', {
                depth: number(placeDepth * scale, { maximumFractionDigits: 0 }),
              })}
            </span>
          ) : null}
        </div>
      ) : (
        <LabPanelTab
          label={t('lab.tools')}
          side="startBottom"
          testId="lab-tab-gravity-tools"
          onOpen={() => setToolsOpen(true)}
        />
      )}

      <Dialog
        open={presetsOpen}
        title={t('grav.presets.title')}
        onClose={() => setPresetsOpen(false)}
        size="lg"
        closeLabel={labels.closeLabel}
        closeTooltip={labels.closeTooltip}
      >
        <p className="field-description num">
          {t('grav.presets.count', { count: number(presetEntries.length) })}
        </p>
        <div className="grav-preset-grid" data-testid="grav-preset-dialog">
          {presetEntries.map((entry) => (
            <button
              key={entry.file}
              type="button"
              className="grav-preset-card glass"
              data-preset-id={entry.id}
              data-testid={`grav-preset-${entry.id}`}
              onClick={() => {
                setFailedFile(entry.file);
                void loadPresetFile(entry.file);
              }}
            >
              <strong>{t(`grav.preset.${entry.id}` as TranslationKey)}</strong>
              <span>{t(`grav.presetDesc.${entry.id}` as TranslationKey)}</span>
              <small className="num">{entry.file}</small>
            </button>
          ))}
        </div>
      </Dialog>

      <span className="sr-only" data-testid="grav-hash">
        {ui.hash}
      </span>
      <span className="sr-only" data-testid="grav-step-index">
        {number(ui.stepIndex)}
      </span>
      <span className="sr-only" data-testid="grav-time">
        {physicalTime.toFixed(6)}
      </span>
      <MissionOverlay lab="gravity" />

      <span className="sr-only" data-testid="grav-ready">
        {ready ? 'true' : 'false'}
      </span>
      <span className="sr-only" data-testid="grav-selected-id">
        {selectedId ?? ''}
      </span>
      <span className="sr-only" data-testid="grav-scaled-g">
        {String(envG.G)}
      </span>
      <span className="sr-only" data-testid="grav-display-scale">
        {String(displayedScaleFactor)}
      </span>
      <span className="sr-only" data-testid="grav-time-factor">
        {String(timeFactor)}
      </span>
      <span className="sr-only" data-testid="grav-mass-factor">
        {String(massFactor)}
      </span>
      <span className="sr-only" data-testid="grav-body-count">
        {number(bodies.filter((b) => b.alive && b.massKg > 0).length)}
      </span>
      <span className="sr-only" data-testid="grav-method">
        {diag?.method ?? 'direct'}
      </span>
      <span className="sr-only" data-testid="grav-guided-step-value">
        {number(guidedStep)}
      </span>
      <span className="sr-only" data-testid="grav-guided-on">
        {guidedOn ? 'true' : 'false'}
      </span>
      <span className="sr-only" data-testid="grav-space-focused">
        {String(physicalTimeLabel.length > 0)}
      </span>
    </div>
  );
}

function localizedFrame(
  mode: 'inertial' | 'follow' | 'rotating',
  t: (key: TranslationKey) => string,
): string {
  return t(`grav.frame.${mode}` as TranslationKey);
}
