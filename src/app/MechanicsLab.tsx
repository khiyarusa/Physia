import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent as ReactWheelEvent,
} from 'react';
import {
  GRAVITY_PRESETS,
  MECHANICS_CONFIG,
  MATERIAL_PRESET_IDS,
  type GravityPresetId,
  type MaterialPresetId,
} from '../config/mechanics';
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
import { computeEnergy } from '../labs/mechanics/energy';
import {
  EXPERIMENTS,
  createDefaultParams,
  experimentById,
  formulaResult,
} from '../labs/mechanics/experiments';
import { MissionEvaluator, type MissionRuntime } from '../labs/mechanics/mission-checker';
import { MISSIONS } from '../labs/mechanics/missions';
import {
  createSandboxTemplate,
  createStarterScene,
  type SandboxTemplateId,
} from '../labs/mechanics/scenarios';
import { createExperimentTracker } from '../labs/mechanics/tracker';
import { localized } from '../labs/mechanics/types';
import { mapMechanics } from '../missions/lab-mappers';
import { startMissionForLab } from '../missions/loader';
import { toTierProbe } from '../platform/capabilities';
import { mulberry32 } from '../render/random';
import { createRenderer } from '../render/renderer';
import { SimulationClient } from '../sim/client';
import { CommandStack, type SimCommand } from '../sim/commands';
import { SimulationEngine } from '../sim/engine';
import {
  createConstraint,
  createRigidBodyEntity,
  type ConstraintIR,
  type EntityIR,
  type SceneDocument,
  type Vec3,
} from '../sim/ir';
import { materialForEntity } from '../sim/mechanics/materials';
import { importSceneJson, exportSceneJson } from '../sim/persistence';
import { ensureRapier } from '../sim/solvers/rapier/init';
import {
  missionSessionActiveFor,
  publishMissionSnapshot,
  registerMissionAdapter,
  missionInputLocked,
} from '../state/mission-live';
import {
  useMissionStore,
  exportMissionProgressJson,
  importMissionProgressJson,
} from '../state/missions';
import { useSettingsStore } from '../state/settings';
import { useToastStore } from '../state/toasts';
import {
  MECH_ACCENT,
  buildPlacementCandidate,
  dominantRotationZ,
  duplicateEntity,
  initialTransforms,
  interpolatedMap,
  materialVisual,
  multiplyQuatZ,
  nextConstraintId,
  nextEntityId,
  overlapsExisting,
  projectedScreenPick,
  quatZ,
  rayAtHeight,
  rayPlanePoint,
  snapValue,
  snapshotFromState,
  sortedEntityIds,
  toSceneDescriptor,
  type PlacementCandidate,
  type PlacementTool,
  SPRING_DEFAULTS,
} from './mechanics/helpers';
import {
  Overlays,
  type ExplosionFlash,
  type GhostPreview,
  type GrabTether,
  type ImpactParticle,
  type OverlayForces,
  type PushArrow,
} from './mechanics/Overlays';
import {
  EnergyPanel,
  ExperimentCard,
  ExperimentsOverview,
  MissionsDialog,
  type CheckView,
} from './mechanics/Panels';
import { MissionOverlay } from './MissionOverlay';
import { readScreenshotParams, type ScreenshotParams } from './screenshot-mode';
import type {
  ExperimentMeasurements,
  ExperimentParams,
  MissionCheckContext,
} from '../labs/mechanics/types';
import type { Capabilities } from '../platform/capabilities';
import type { RendererHandle, Transform } from '../render/types';
import type { MechanicsDiagnostics } from '../sim/solvers';
import type { FormulaCheckResult } from './mechanics/types';

type LabMode = 'play' | 'learn' | 'build';
type ToolId =
  | 'grab'
  | 'push'
  | 'ball'
  | 'box'
  | 'ramp'
  | 'spring'
  | 'erase'
  | 'rope'
  | 'pulley'
  | 'motor'
  | 'conveyor'
  | 'explosive'
  | 'hull';

interface MechanicsLabProps {
  readonly capabilities: Capabilities;
  readonly mode: LabMode;
}

interface InitialSetup {
  readonly doc: SceneDocument;
  readonly experimentId: string | null;
  readonly params: ExperimentParams;
  readonly selectedId: string | null;
  readonly vectors: boolean;
  readonly fbd: boolean;
  readonly overviewOpen: boolean;
}

function buildInitialSetup(mode: LabMode, screenshot: ScreenshotParams): InitialSetup {
  const scene = screenshot.scene ?? '';
  if (scene.startsWith('mechanics-exp-')) {
    const id = scene.slice('mechanics-exp-'.length);
    const experiment = experimentById(id);
    if (experiment) {
      const params = createDefaultParams(experiment);
      return {
        doc: experiment.buildScene(params),
        experimentId: experiment.id,
        params,
        selectedId: null,
        vectors: false,
        fbd: false,
        overviewOpen: false,
      };
    }
  }
  if (scene === 'mechanics-fbd') {
    return {
      doc: createStarterScene(),
      experimentId: null,
      params: {},
      selectedId: 'starter-ball-0',
      vectors: true,
      fbd: true,
      overviewOpen: false,
    };
  }
  if (scene === 'mechanics-template-tower') {
    return {
      doc: createSandboxTemplate('tower'),
      experimentId: null,
      params: {},
      selectedId: null,
      vectors: false,
      fbd: false,
      overviewOpen: false,
    };
  }
  if (scene === 'mechanics-build') {
    return {
      doc: createSandboxTemplate('tower'),
      experimentId: null,
      params: {},
      selectedId: null,
      vectors: false,
      fbd: false,
      overviewOpen: false,
    };
  }
  return {
    doc: createStarterScene(),
    experimentId: null,
    params: {},
    selectedId: null,
    vectors: false,
    fbd: false,
    overviewOpen: mode === 'learn' || mode === 'build',
  };
}

interface UiState {
  readonly tick: number;
  readonly transforms: ReadonlyMap<
    string,
    {
      readonly position: readonly [number, number, number];
      readonly quaternion: readonly [number, number, number, number];
    }
  >;
  readonly velocities: ReadonlyMap<string, readonly [number, number, number]>;
  readonly accelerations: ReadonlyMap<string, readonly [number, number, number]>;
  readonly diagnostics: MechanicsDiagnostics | null;
  readonly measurements: ExperimentMeasurements | null;
  readonly passedChecks: readonly string[];
  readonly missionRuntime: readonly MissionRuntime[];
  readonly forces: OverlayForces | null;
}

interface FieldValues {
  mass: string;
  speed: string;
  material: string;
  density: string;
  friction: string;
  restitution: string;
  linearDamping: string;
  angularDamping: string;
  ccd: string;
  visualMaterial: string;
  color: string;
  sizeX: string;
  sizeY: string;
  sizeZ: string;
  posX: string;
  posY: string;
  posZ: string;
  rotZ: string;
  vx: string;
  vy: string;
  vz: string;
  gravityPreset: string;
  gravityY: string;
  dtHz: string;
}

const BODY_TOOLS: readonly ToolId[] = [
  'grab',
  'push',
  'erase',
  'spring',
  'rope',
  'pulley',
  'motor',
];
const PLACEMENT_TOOLS: readonly PlacementTool[] = ['ball', 'box', 'ramp', 'conveyor', 'hull'];

function roundField(value: number): string {
  return String(Number(value.toFixed(4)));
}

function fieldsForEntity(
  entity: EntityIR | undefined,
  doc: SceneDocument,
  diagnostics: MechanicsDiagnostics | null,
): FieldValues {
  const env = doc.environment;
  const gravityY = env.gravity[1];
  let gravityPreset: GravityPresetId | 'custom' = 'custom';
  for (const id of Object.keys(GRAVITY_PRESETS) as GravityPresetId[]) {
    if (
      Math.abs(gravityY + GRAVITY_PRESETS[id]) < 0.005 ||
      (id === 'zero' && Math.abs(gravityY) < 0.005)
    ) {
      gravityPreset = id;
      break;
    }
  }
  if (!entity) {
    return {
      mass: '',
      speed: '',
      material: 'wood',
      density: '',
      friction: '',
      restitution: '',
      linearDamping: '0',
      angularDamping: '0',
      ccd: 'auto',
      visualMaterial: 'matte',
      color: '#f97316',
      sizeX: '',
      sizeY: '',
      sizeZ: '',
      posX: '',
      posY: '',
      posZ: '',
      rotZ: '0',
      vx: '0',
      vy: '0',
      vz: '0',
      gravityPreset,
      gravityY: roundField(gravityY),
      dtHz: String(env.dtHz),
    };
  }
  const resolved = materialForEntity(entity);
  const body = diagnostics?.bodies.find((item) => item.entityId === entity.id);
  const mass = entity.params.mass ?? body?.mass ?? 1;
  const speed = Math.hypot(entity.velocity[0], entity.velocity[1], entity.velocity[2]);
  return {
    mass: roundField(mass),
    speed: roundField(speed),
    material: typeof entity.material === 'string' ? entity.material : 'custom',
    density: roundField(resolved.density),
    friction: roundField(resolved.friction),
    restitution: roundField(resolved.restitution),
    linearDamping: roundField(entity.linearDamping ?? 0),
    angularDamping: roundField(entity.angularDamping ?? 0),
    ccd: entity.ccd === true ? 'true' : entity.ccd === false ? 'false' : 'auto',
    visualMaterial: entity.appearance.materialId,
    color: entity.appearance.color,
    sizeX: roundField(entity.appearance.size[0]),
    sizeY: roundField(entity.appearance.size[1]),
    sizeZ: roundField(entity.appearance.size[2]),
    posX: roundField(entity.position[0]),
    posY: roundField(entity.position[1]),
    posZ: roundField(entity.position[2]),
    rotZ: roundField(dominantRotationZ(entity.orientation ?? [0, 0, 0, 1])),
    vx: roundField(entity.velocity[0]),
    vy: roundField(entity.velocity[1]),
    vz: roundField(entity.velocity[2]),
    gravityPreset,
    gravityY: roundField(gravityY),
    dtHz: String(env.dtHz),
  };
}

function downloadText(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export function MechanicsLab({ capabilities, mode }: MechanicsLabProps) {
  const { t, language, number } = useI18n();
  const settings = useSettingsStore((state) => state.settings);
  const pushToast = useToastStore((state) => state.pushToast);
  const missionProgress = useMissionStore((state) => state.progress);
  const missionHydrated = useMissionStore((state) => state.hydrated);
  const hydrateMissions = useMissionStore((state) => state.hydrate);
  const completeMission = useMissionStore((state) => state.completeMission);
  const recordAttempt = useMissionStore((state) => state.recordAttempt);
  const unlockHint = useMissionStore((state) => state.unlockHint);
  const importProgress = useMissionStore((state) => state.importProgress);
  const labels = useDialogLabels();
  const screenshot = useMemo(
    () => readScreenshotParams(typeof window === 'undefined' ? '' : window.location.search),
    [],
  );
  const initialSetup = useMemo(() => {
    if (!screenshot.active) {
      const start = startMissionForLab('mechanics');
      if (start) {
        return {
          doc: start.doc,
          experimentId: null,
          params: {},
          selectedId: null,
          vectors: false,
          fbd: false,
          overviewOpen: false,
        };
      }
    }
    return buildInitialSetup(mode, screenshot);
  }, [mode, screenshot]);
  const debugEnabled =
    screenshot.active ||
    screenshot.debug ||
    import.meta.env.DEV ||
    (typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('debug') === '1');

  const [docState, setDocState] = useState<SceneDocument>(initialSetup.doc);
  const [activeExperimentId, setActiveExperimentId] = useState<string | null>(
    initialSetup.experimentId,
  );
  const [expParams, setExpParams] = useState<ExperimentParams>(initialSetup.params);
  const [overviewOpen, setOverviewOpen] = useState(initialSetup.overviewOpen);
  const [selectedId, setSelectedId] = useState<string | null>(initialSetup.selectedId);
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

  const [ready, setReady] = useState(false);
  const [hasState, setHasState] = useState(screenshot.active);
  const [wasmLoading, setWasmLoading] = useState(!screenshot.active);
  const [wasmError, setWasmError] = useState(false);
  const [retryToken, setRetryToken] = useState(0);
  const [paused, setPaused] = useState(screenshot.active);
  const [speed, setSpeed] = useState(1);
  const [uiTime, setUiTime] = useState(0);
  const [uiStep, setUiStep] = useState(0);
  const [uiHash, setUiHash] = useState('');
  const [droppedMs, setDroppedMs] = useState(0);
  const [tool, setTool] = useState<ToolId>('grab');
  const [advancedTools, setAdvancedTools] = useState(mode === 'build');
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [rotationDeg, setRotationDeg] = useState(0);
  const [vectorsEnabled, setVectorsEnabled] = useState(initialSetup.vectors);
  const [fbdEnabled, setFbdEnabled] = useState(initialSetup.fbd);
  const [cardCollapsed, setCardCollapsed] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const [skippedSteps, setSkippedSteps] = useState<readonly number[]>([]);
  const [missionOpen, setMissionOpen] = useState(false);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const [impulseOpen, setImpulseOpen] = useState(false);
  const [impulseFields, setImpulseFields] = useState({ x: '0', y: '1', z: '0' });
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const globalMode = settings.mode;
  useEffect(() => {
    if (globalMode === 'advanced') {
      setAdvancedOpen(true);
      setAdvancedTools(true);
    }
  }, [globalMode]);
  const [fieldValues, setFieldValues] = useState<FieldValues>(() =>
    fieldsForEntity(undefined, initialSetup.doc, null),
  );
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [fieldsVersion, setFieldsVersion] = useState(0);
  const [celebration, setCelebration] = useState<{
    readonly title: string;
    readonly key: number;
  } | null>(null);
  const [particles, setParticles] = useState<readonly ImpactParticle[]>([]);
  const [flash, setFlash] = useState<ExplosionFlash | null>(null);
  const [ghost, setGhost] = useState<GhostPreview | null>(null);
  const [grabTether, setGrabTether] = useState<GrabTether | null>(null);
  const [pushArrow, setPushArrow] = useState<PushArrow | null>(null);
  const [connectionFirst, setConnectionFirst] = useState<string | null>(null);
  const [explosiveRadius, setExplosiveRadius] = useState<number>(
    MECHANICS_CONFIG.explosive.radiusDefault,
  );
  const [frozenIds, setFrozenIds] = useState<readonly string[]>([]);
  const [ui, setUi] = useState<UiState>(() => ({
    tick: 0,
    transforms: initialTransforms(initialSetup.doc) as UiState['transforms'],
    velocities: new Map(),
    accelerations: new Map(),
    diagnostics: null,
    measurements: null,
    passedChecks: [],
    missionRuntime: [],
    forces: null,
  }));
  const languageRef = useRef(language);
  languageRef.current = language;
  const tRef = useRef(t);
  tRef.current = t;

  // Refs for simulation, renderer and interaction state.
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const handleRef = useRef<RendererHandle | null>(null);
  const clientRef = useRef<SimulationClient | null>(null);
  const engineRef = useRef<SimulationEngine | null>(null);
  const docRef = useRef<SceneDocument>(initialSetup.doc);
  const activeExpRef = useRef<string | null>(initialSetup.experimentId);
  const paramsRef = useRef<ExperimentParams>(initialSetup.params);
  const templateRef = useRef<SandboxTemplateId | null>(null);
  const selectedRef = useRef<string | null>(initialSetup.selectedId);
  const pausedRef = useRef(paused);
  const speedRef = useRef(speed);
  const toolRef = useRef(tool);
  const snapRef = useRef(snapEnabled);
  const rotationRef = useRef(rotationDeg);
  const commandStackRef = useRef<CommandStack | null>(null);
  const dirtyRef = useRef(false);
  const trackerRef = useRef<ReturnType<typeof createExperimentTracker> | null>(null);
  const latestStateRef = useRef<{
    prev: Float64Array;
    curr: Float64Array;
    alpha: number;
    stepIndex: number;
    simTime: number;
    hash: string;
    droppedMs: number;
  } | null>(null);
  const latestTransformsRef = useRef<UiState['transforms']>(initialTransforms(initialSetup.doc));
  const latestVelocitiesRef = useRef<UiState['velocities']>(new Map());
  const latestAccelRef = useRef<UiState['accelerations']>(new Map());
  const latestDiagnosticsRef = useRef<MechanicsDiagnostics | null>(null);
  const latestMeasurementsRef = useRef<ExperimentMeasurements | null>(null);
  const passedChecksRef = useRef<Set<string>>(new Set());
  const prevVelRef = useRef<UiState['velocities']>(new Map());
  const prevSimTimeRef = useRef(0);
  const lastUiTickRef = useRef(0);
  const lastSceneDocRef = useRef<SceneDocument | null>(null);
  const initialEnergyRef = useRef<number | null>(null);
  const frozenRef = useRef<Set<string>>(new Set());
  const particlesRef = useRef<Array<ImpactParticle & { readonly createdAt: number }>>([]);
  const particlesIdRef = useRef(1);
  const flashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const celebrationTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rngRef = useRef(mulberry32(1337));
  const contactForcesRef = useRef<Map<string, { vector: Vec3; normal: Vec3 }>>(new Map());
  const appliedImpulseRef = useRef<Map<string, { impulse: Vec3; time: number }>>(new Map());
  const lastExplosionRef = useRef(-100);
  const missionEvaluatorRef = useRef(new MissionEvaluator());
  const missionRuntimeRef = useRef<
    Map<string, { completion: number; heldSec: number; holdRequiredSec: number }>
  >(new Map());
  const lastMissionSimRef = useRef<number | null>(null);
  const progressRef = useRef(missionProgress);
  progressRef.current = missionProgress;
  const hydratedRef = useRef(missionHydrated);
  hydratedRef.current = missionHydrated;
  const effectiveThemeRef = useRef(effectiveTheme);
  effectiveThemeRef.current = effectiveTheme;
  const reducedMotionRef = useRef(reducedMotion);
  reducedMotionRef.current = reducedMotion;
  const colorBlindRef = useRef(settings.colorBlindPalette);
  colorBlindRef.current = settings.colorBlindPalette;
  const tierRef = useRef<QualityTier>(initialTier);
  tierRef.current = initialTier;
  const processStateRef = useRef<
    (reply: {
      prev: Float64Array;
      curr: Float64Array;
      alpha: number;
      stepIndex: number;
      simTime: number;
      hash: string;
      droppedMs: number;
      events?: {
        contacts: readonly {
          a: string;
          b: string;
          impulse: number;
          point: readonly [number, number, number];
          normal: readonly [number, number, number];
        }[];
      };
      diagnostics?: MechanicsDiagnostics | null;
    }) => void
  >(() => undefined);
  const setupScreenshotRef = useRef<() => void>(() => undefined);
  const undoRef = useRef<() => void>(() => undefined);
  const redoRef = useRef<() => void>(() => undefined);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchRef = useRef<number | null>(null);
  const activityRef = useRef(0);

  pausedRef.current = paused;
  speedRef.current = speed;
  toolRef.current = tool;
  snapRef.current = snapEnabled;
  rotationRef.current = rotationDeg;
  selectedRef.current = selectedId;
  docRef.current = docState;

  // Pointer gesture and transient tool state.
  type Gesture =
    | { readonly mode: 'orbit' | 'pan'; readonly pointerId: number; lastX: number; lastY: number }
    | {
        readonly mode: 'pick';
        readonly pointerId: number;
        readonly startX: number;
        readonly startY: number;
        readonly candidateId: string;
        readonly tool: ToolId;
        readonly shift: boolean;
      }
    | {
        readonly mode: 'grab';
        readonly pointerId: number;
        readonly entityId: string;
        readonly planePoint: Vec3;
        readonly planeNormal: Vec3;
        readonly samples: { t: number; point: Vec3 }[];
        lastSent: number;
      }
    | {
        readonly mode: 'push';
        readonly pointerId: number;
        readonly entityId: string;
        readonly planePoint: Vec3;
        readonly planeNormal: Vec3;
        readonly startWorld: Vec3;
        lastWorld: Vec3;
      };
  const gestureRef = useRef<Gesture | null>(null);
  const ghostCandidateRef = useRef<PlacementCandidate | null>(null);
  const longPressRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  void fileInputRef;

  // Dark system preference listening.
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => setSystemPrefersDark(media.matches);
    setSystemPrefersDark(media.matches);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    hydrateMissions();
  }, [hydrateMissions]);

  useEffect(() => {
    if (ready && !screenshot.active) stageRef.current?.setAttribute('data-render-ready', 'true');
  }, [ready, screenshot.active]);

  useEffect(() => {
    const entity = docState.entities.find((item) => item.id === selectedId);
    setFieldValues(fieldsForEntity(entity, docState, latestDiagnosticsRef.current));
    setFieldError(null);
  }, [selectedId, docState, fieldsVersion]);

  useEffect(() => {
    handleRef.current?.setSelectedForDof(selectedId);
  }, [selectedId]);

  useEffect(
    () => () => {
      if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
      if (celebrationTimerRef.current) clearTimeout(celebrationTimerRef.current);
      if (longPressRef.current) clearTimeout(longPressRef.current);
    },
    [],
  );

  function currentTransforms(): UiState['transforms'] {
    const map = latestTransformsRef.current;
    return map.size > 0 ? map : initialTransforms(docRef.current);
  }

  function spawnParticlesAt(
    position: Vec3,
    count: number,
    impulse: number,
    createdAt: number,
  ): void {
    const cap = MECHANICS_CONFIG.impact.particleCapsByTier[tierRef.current];
    const current = particlesRef.current;
    const room = Math.max(0, cap - current.length);
    const toAdd = Math.min(room, count);
    if (toAdd <= 0) return;
    const rng = rngRef.current;
    const flash = MECHANICS_CONFIG.impact.flashRadiusScale * Math.sqrt(Math.max(0, impulse));
    for (let i = 0; i < toAdd; i += 1) {
      const theta = rng.next() * Math.PI * 2;
      const phi = Math.acos(2 * rng.next() - 1);
      const radius = flash * (0.3 + rng.next() * 0.7);
      particlesRef.current.push({
        id: particlesIdRef.current++,
        position: [
          position[0] + Math.sin(phi) * Math.cos(theta) * radius,
          position[1] + Math.abs(Math.cos(phi)) * radius,
          position[2] + Math.sin(phi) * Math.sin(theta) * radius,
        ],
        sizePx: 1.8 + rng.next() * 2.2 + Math.min(3, impulse * 0.4),
        color: impulse > 1.2 ? '#FBBF24' : '#CBD5E1',
        kind: impulse > 1.2 ? 'spark' : 'dust',
        createdAt,
      });
    }
  }

  function updateContactsAndParticles(
    contacts: readonly {
      a: string;
      b: string;
      impulse: number;
      point: readonly [number, number, number];
      normal: readonly [number, number, number];
    }[],
    dt: number,
    simTime: number,
  ): void {
    const map = contactForcesRef.current;
    for (const [id, entry] of [...map.entries()]) {
      const decayed: Vec3 = [entry.vector[0] * 0.9, entry.vector[1] * 0.9, entry.vector[2] * 0.9];
      if (Math.hypot(decayed[0], decayed[1], decayed[2]) < 0.05) map.delete(id);
      else map.set(id, { ...entry, vector: decayed });
    }
    let spawned = false;
    for (const contact of contacts) {
      if (contact.impulse < MECHANICS_CONFIG.impact.minImpulse) continue;
      const force: Vec3 = [
        contact.normal[0] * (contact.impulse / Math.max(dt, 1e-4)),
        contact.normal[1] * (contact.impulse / Math.max(dt, 1e-4)),
        contact.normal[2] * (contact.impulse / Math.max(dt, 1e-4)),
      ];
      for (const id of [contact.a, contact.b]) {
        if (!docRef.current.entities.some((entity) => entity.id === id)) continue;
        const existing = map.get(id);
        map.set(id, {
          vector: existing
            ? [
                existing.vector[0] + force[0],
                existing.vector[1] + force[1],
                existing.vector[2] + force[2],
              ]
            : force,
          normal: [contact.normal[0], contact.normal[1], contact.normal[2]],
        });
      }
      const count = Math.min(
        MECHANICS_CONFIG.impact.maxEventsPerStep * 4,
        Math.round(contact.impulse * MECHANICS_CONFIG.impact.particlesPerImpulse),
      );
      if (count > 0) {
        spawnParticlesAt(
          [contact.point[0], contact.point[1], contact.point[2]],
          count,
          contact.impulse,
          simTime,
        );
        spawned = true;
      }
    }
    if (spawned) {
      const expiredAt = simTime;
      setParticles(
        particlesRef.current
          .filter((particle) => expiredAt - particle.createdAt < 0.7)
          .map((particle) => ({
            id: particle.id,
            position: particle.position,
            sizePx: particle.sizePx,
            color: particle.color,
            kind: particle.kind,
          })),
      );
    }
  }

  function computeForces(
    selected: string | null,
    simTime: number,
    diagnostics: MechanicsDiagnostics | null,
  ): OverlayForces | null {
    if (!selected || !diagnostics) return null;
    const body = diagnostics.bodies.find((item) => item.entityId === selected);
    if (!body || body.bodyType !== 'dynamic') return null;
    const gravityVec = docRef.current.environment.gravity;
    const gravity: Vec3 = [
      gravityVec[0] * body.mass,
      gravityVec[1] * body.mass,
      gravityVec[2] * body.mass,
    ];
    const entry = contactForcesRef.current.get(selected);
    let total: Vec3 = entry ? ([...entry.vector] as Vec3) : [0, 0, 0];
    let normal: Vec3 = entry ? ([...entry.normal] as Vec3) : [0, 1, 0];
    if (!Number.isFinite(total[0] + total[1] + total[2])) total = [0, 0, 0];
    if (normal[1] < 0) normal = [-normal[0], -normal[1], -normal[2]];
    if (total[1] < 0 && Math.abs(total[1]) > Math.abs(total[0]) + Math.abs(total[2])) {
      total = [-total[0], -total[1], -total[2]];
    }
    const normalLen = Math.hypot(normal[0], normal[1], normal[2]) || 1;
    const unitNormal: Vec3 = [normal[0] / normalLen, normal[1] / normalLen, normal[2] / normalLen];
    const along = total[0] * unitNormal[0] + total[1] * unitNormal[1] + total[2] * unitNormal[2];
    const contactNormal: Vec3 = [
      unitNormal[0] * along,
      unitNormal[1] * along,
      unitNormal[2] * along,
    ];
    const contactFriction: Vec3 = [
      total[0] - contactNormal[0],
      total[1] - contactNormal[1],
      total[2] - contactNormal[2],
    ];
    const appliedEntry = appliedImpulseRef.current.get(selected);
    let applied: Vec3 = [0, 0, 0];
    if (appliedEntry && simTime - appliedEntry.time < 0.35) {
      applied = [
        appliedEntry.impulse[0] * 4,
        appliedEntry.impulse[1] * 4,
        appliedEntry.impulse[2] * 4,
      ];
    }
    return { gravity, contactTotal: total, contactNormal, contactFriction, applied };
  }

  function buildUiSnapshot(
    transforms: UiState['transforms'],
    velocities: UiState['velocities'],
    accelerations: UiState['accelerations'],
    diagnostics: MechanicsDiagnostics | null,
    measurements: ExperimentMeasurements | null,
    simTime: number,
  ): UiState {
    const exp = activeExpRef.current ? experimentById(activeExpRef.current) : null;
    const passed =
      exp && measurements
        ? exp.checks
            .filter((check) => formulaResult(check, paramsRef.current, measurements.values).passes)
            .map((check) => check.id)
        : [];
    const selected = selectedRef.current;
    return {
      tick: (ui.tick ?? 0) + 1,
      transforms,
      velocities,
      accelerations,
      diagnostics,
      measurements,
      passedChecks: passed,
      missionRuntime: [...missionRuntimeRef.current.entries()].map(([id, value]) => ({
        id,
        completed: progressRef.current[id]?.completed ?? false,
        heldSec: value.heldSec,
        holdRequiredSec: value.holdRequiredSec,
        progress: value.completion,
      })),
      forces: computeForces(selected, simTime, diagnostics),
    };
  }

  function evaluateMissions(
    simTime: number,
    transforms: UiState['transforms'],
    velocities: UiState['velocities'],
    diagnostics: MechanicsDiagnostics | null,
  ): void {
    if (!hydratedRef.current) return;
    const prevSim = lastMissionSimRef.current;
    const dt = prevSim === null ? 0 : Math.max(0, Math.min(0.25, simTime - prevSim));
    lastMissionSimRef.current = simTime;
    const exp = activeExpRef.current ? experimentById(activeExpRef.current) : null;
    const measurements = latestMeasurementsRef.current?.values ?? {};
    const ctx: MissionCheckContext = {
      experimentId: activeExpRef.current,
      measurements,
      passedChecks: passedChecksRef.current,
      dt,
      time: simTime,
      doc: docRef.current,
      diagnostics,
      transforms,
      velocities,
    };
    const completedIds = new Set(
      Object.values(progressRef.current)
        .filter((entry) => entry.completed)
        .map((entry) => entry.id),
    );
    const { runtime, transitions } = missionEvaluatorRef.current.evaluate(ctx, completedIds);
    const map = new Map<string, { completion: number; heldSec: number; holdRequiredSec: number }>();
    for (const item of runtime) {
      map.set(item.id, {
        completion: item.progress,
        heldSec: item.heldSec,
        holdRequiredSec: item.holdRequiredSec,
      });
    }
    missionRuntimeRef.current = map;
    for (const transition of transitions) {
      completeMission(transition.mission.id);
      pushToast('mech.mission.celebration');
      setCelebration({
        title: localized(transition.mission.title, languageRef.current),
        key: Date.now(),
      });
      if (celebrationTimerRef.current) clearTimeout(celebrationTimerRef.current);
      celebrationTimerRef.current = setTimeout(() => setCelebration(null), 2600);
    }
    void exp;
  }

  function processState(reply: {
    prev: Float64Array;
    curr: Float64Array;
    alpha: number;
    stepIndex: number;
    simTime: number;
    hash: string;
    droppedMs: number;
    events?: {
      contacts: readonly {
        a: string;
        b: string;
        impulse: number;
        point: readonly [number, number, number];
        normal: readonly [number, number, number];
      }[];
    };
    diagnostics?: MechanicsDiagnostics | null;
  }): void {
    const doc = docRef.current;
    const ids = sortedEntityIds(doc);
    if (reply.curr.length !== ids.length * 13) return;
    latestStateRef.current = {
      prev: reply.prev,
      curr: reply.curr,
      alpha: reply.alpha,
      stepIndex: reply.stepIndex,
      simTime: reply.simTime,
      hash: reply.hash,
      droppedMs: reply.droppedMs,
    };
    const snapshot = snapshotFromState(doc, reply.curr);
    const dtSim = Math.max(0, reply.simTime - prevSimTimeRef.current);
    const accelMap = new Map<string, Vec3>();
    for (const id of ids) {
      const v = snapshot.velocities.get(id) ?? [0, 0, 0];
      const prevV = prevVelRef.current.get(id) ?? v;
      const prevA = latestAccelRef.current.get(id) ?? [0, 0, 0];
      let raw: Vec3 = [0, 0, 0];
      if (dtSim > 1e-4) {
        raw = [
          Math.max(-200, Math.min(200, (v[0] - prevV[0]) / dtSim)),
          Math.max(-200, Math.min(200, (v[1] - prevV[1]) / dtSim)),
          Math.max(-200, Math.min(200, (v[2] - prevV[2]) / dtSim)),
        ];
      }
      accelMap.set(id, [
        prevA[0] * 0.55 + raw[0] * 0.45,
        prevA[1] * 0.55 + raw[1] * 0.45,
        prevA[2] * 0.55 + raw[2] * 0.45,
      ]);
    }
    prevVelRef.current = snapshot.velocities;
    latestAccelRef.current = accelMap;
    prevSimTimeRef.current = reply.simTime;
    const dt = 1 / doc.environment.dtHz;
    const contacts = reply.events?.contacts ?? [];
    updateContactsAndParticles(contacts, dt, reply.simTime);
    const diagnostics = reply.diagnostics ?? null;
    let measurements = latestMeasurementsRef.current;
    if (trackerRef.current) {
      measurements = trackerRef.current.update({
        time: reply.simTime,
        dt,
        transforms: snapshot.transforms,
        velocities: snapshot.velocities,
        diagnostics,
        doc,
        events: { contacts },
      });
      latestMeasurementsRef.current = measurements;
      const exp = activeExpRef.current ? experimentById(activeExpRef.current) : null;
      const passed = new Set<string>();
      if (exp) {
        for (const check of exp.checks) {
          if (formulaResult(check, paramsRef.current, measurements.values).passes)
            passed.add(check.id);
        }
      }
      passedChecksRef.current = passed;
    }
    if (initialEnergyRef.current === null && diagnostics && reply.simTime <= 0.05) {
      const start = computeEnergy(doc, snapshot.transforms, diagnostics, { startEnergy: null });
      initialEnergyRef.current = start.system.total;
    }
    latestTransformsRef.current = snapshot.transforms;
    latestVelocitiesRef.current = snapshot.velocities;
    latestDiagnosticsRef.current = diagnostics;
    if (missionSessionActiveFor('mechanics')) {
      const masses = new Map<string, number>();
      if (diagnostics) for (const b of diagnostics.bodies) masses.set(b.entityId, b.mass);
      publishMissionSnapshot(
        'mechanics',
        mapMechanics(
          doc,
          snapshot.transforms,
          snapshot.velocities,
          masses,
          diagnostics,
          reply.simTime,
        ),
        doc,
      );
    }
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const forceTick = reply.stepIndex === 0 || lastUiTickRef.current === 0;
    if (forceTick || now - lastUiTickRef.current >= SIM_CONFIG.ui.uiTickMs) {
      lastUiTickRef.current = now;
      const nextUi = buildUiSnapshot(
        snapshot.transforms,
        snapshot.velocities,
        accelMap,
        diagnostics,
        measurements,
        reply.simTime,
      );
      evaluateMissions(reply.simTime, snapshot.transforms, snapshot.velocities, diagnostics);
      const filteredParticles = particlesRef.current
        .filter((particle) => reply.simTime - particle.createdAt < 0.7)
        .map((particle) => ({
          id: particle.id,
          position: particle.position,
          sizePx: particle.sizePx,
          color: particle.color,
          kind: particle.kind,
        }));
      particlesRef.current = particlesRef.current.filter(
        (particle) => reply.simTime - particle.createdAt < 0.7,
      );
      setParticles(filteredParticles);
      setUi(nextUi);
      setUiTime(reply.simTime);
      setUiStep(reply.stepIndex);
      setUiHash(reply.hash);
      setDroppedMs(reply.droppedMs);
      setHasState(true);
      if (typeof window !== 'undefined' && debugEnabled) {
        window.__physiaMechanics = {
          stepIndex: reply.stepIndex,
          simTime: reply.simTime,
          hash: reply.hash,
          experimentId: activeExpRef.current,
          passedChecks: nextUi.passedChecks,
          measurements: nextUi.measurements?.values ?? {},
          solver: 'rapier',
          selectedId: selectedRef.current,
          project: (entityId: string) => {
            const transform = latestTransformsRef.current.get(entityId);
            const point = transform ? handleRef.current?.projectToScreen(transform.position) : null;
            return point && point.visible ? { x: point.x, y: point.y } : null;
          },
        };
      }
    }
  }
  processStateRef.current = processState;

  function executeCommands(
    commands: readonly SimCommand[],
    options?: { readonly transient?: boolean; readonly coalesceKey?: string },
  ): boolean {
    if (commands.length === 0) return true;
    if (options?.transient) {
      for (const command of commands) {
        if (clientRef.current) {
          clientRef.current.command(command);
        } else if (engineRef.current) {
          const outcome = engineRef.current.applyCommand(command);
          if (!outcome.ok) {
            const key = (outcome.messageKey ?? 'sim.error.commandFailed') as TranslationKey;
            pushToast('mech.error.actionFailed', { reason: tRef.current(key) });
            return false;
          }
        }
      }
      return true;
    }
    const stack = commandStackRef.current;
    if (!stack) return false;
    let nextDoc = stack.document();
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    for (const command of commands) {
      const outcome = stack.execute(command, {
        ...(options?.coalesceKey !== undefined ? { coalesceKey: options.coalesceKey } : {}),
        nowMs: now,
      });
      if (!outcome.ok || !outcome.doc) {
        const key = (outcome.error?.messageKey ?? 'sim.error.commandFailed') as TranslationKey;
        pushToast('mech.error.actionFailed', { reason: tRef.current(key) });
        return false;
      }
      nextDoc = outcome.doc;
    }
    docRef.current = nextDoc;
    setDocState(nextDoc);
    dirtyRef.current = true;
    for (const command of commands) {
      if (clientRef.current) {
        clientRef.current.command(command);
      } else if (engineRef.current) {
        const outcome = engineRef.current.applyCommand(command);
        if (!outcome.ok) {
          const key = (outcome.messageKey ?? 'sim.error.commandFailed') as TranslationKey;
          pushToast('mech.error.actionFailed', { reason: tRef.current(key) });
          return false;
        }
      }
    }
    return true;
  }

  function pauseForStructural(): void {
    pausedRef.current = true;
    setPaused(true);
    clientRef.current?.setPaused(true);
    engineRef.current?.setPaused(true);
  }

  function recordAttemptsFor(experimentId: string | null): void {
    for (const mission of MISSIONS) {
      if (mission.experimentId === experimentId && !progressRef.current[mission.id]?.completed) {
        recordAttempt(mission.id);
      }
    }
  }

  function applyScene(
    doc: SceneDocument,
    options: {
      readonly experimentId: string | null;
      readonly params: ExperimentParams;
      readonly selectedId: string | null;
      readonly resetStack?: boolean;
      readonly paused?: boolean;
    },
  ): void {
    docRef.current = doc;
    activeExpRef.current = options.experimentId;
    paramsRef.current = options.params;
    selectedRef.current = options.selectedId;
    setDocState(doc);
    setActiveExperimentId(options.experimentId);
    setExpParams(options.params);
    setSelectedId(options.selectedId);
    if (options.resetStack !== false) {
      commandStackRef.current = new CommandStack(doc);
      dirtyRef.current = false;
    } else {
      dirtyRef.current = true;
    }
    const exp = options.experimentId ? experimentById(options.experimentId) : null;
    trackerRef.current = exp ? createExperimentTracker(exp.id, options.params, doc) : null;
    latestStateRef.current = null;
    latestMeasurementsRef.current = null;
    passedChecksRef.current = new Set();
    latestTransformsRef.current = initialTransforms(doc);
    latestVelocitiesRef.current = new Map();
    latestAccelRef.current = new Map();
    latestDiagnosticsRef.current = null;
    prevVelRef.current = new Map();
    prevSimTimeRef.current = 0;
    lastUiTickRef.current = 0;
    initialEnergyRef.current = null;
    frozenRef.current.clear();
    setFrozenIds([]);
    particlesRef.current = [];
    setParticles([]);
    contactForcesRef.current.clear();
    appliedImpulseRef.current.clear();
    lastExplosionRef.current = -100;
    lastMissionSimRef.current = null;
    missionEvaluatorRef.current.resetHold();
    missionRuntimeRef.current.clear();
    setFlash(null);
    setGhost(null);
    setGrabTether(null);
    setPushArrow(null);
    setConnectionFirst(null);
    setStepIndex(0);
    setSkippedSteps([]);
    setCardCollapsed(false);
    setFieldsVersion((value) => value + 1);
    setUi({
      tick: 0,
      transforms: initialTransforms(doc) as UiState['transforms'],
      velocities: new Map(),
      accelerations: new Map(),
      diagnostics: null,
      measurements: null,
      passedChecks: [],
      missionRuntime: [],
      forces: null,
    });
    setUiTime(0);
    setUiStep(0);
    setUiHash('');
    setDroppedMs(0);
    if (!screenshot.active) {
      setHasState(false);
      setPaused(options.paused ?? false);
      pausedRef.current = options.paused ?? false;
    }
    const handle = handleRef.current;
    if (handle) {
      handle.setScene(toSceneDescriptor(doc, effectiveThemeRef.current, true));
      handle.setTransforms(initialTransforms(doc) as Map<string, Transform>);
      handle.setSelectedForDof(options.selectedId);
      lastSceneDocRef.current = doc;
    }
    if (screenshot.active) {
      setupScreenshotRef.current();
    } else if (clientRef.current) {
      clientRef.current.load(doc);
      clientRef.current.setPaused(options.paused ?? false);
    } else if (engineRef.current) {
      engineRef.current.setDocument(doc);
      engineRef.current.setPaused(options.paused ?? false);
      const buffers = engineRef.current.getStateBuffers();
      processStateRef.current({
        ...buffers,
        events: { contacts: [] },
        diagnostics: engineRef.current.mechanicsDiagnostics(),
      });
    }
  }

  function setupScreenshotEngine(): void {
    const doc = docRef.current;
    const handle = handleRef.current;
    if (!handle) return;
    engineRef.current?.dispose();
    const engine = new SimulationEngine(doc);
    engineRef.current = engine;
    const exp = activeExpRef.current ? experimentById(activeExpRef.current) : null;
    const tracker = exp ? createExperimentTracker(exp.id, paramsRef.current, doc) : null;
    trackerRef.current = tracker;
    const dt = 1 / doc.environment.dtHz;
    const initialDiag = engine.mechanicsDiagnostics();
    initialEnergyRef.current = computeEnergy(doc, initialTransforms(doc), initialDiag, {
      startEnergy: null,
    }).system.total;
    let measurements: ExperimentMeasurements | null = null;
    const targetTime = screenshot.time ?? (exp ? 0.6 : 1.1);
    const steps = Math.max(0, Math.round(targetTime * doc.environment.dtHz));
    for (let i = 0; i < steps; i += 1) {
      const result = engine.stepOnce();
      if (tracker) {
        const buffers = engine.getStateBuffers();
        const snap = snapshotFromState(doc, buffers.curr);
        measurements = tracker.update({
          time: buffers.simTime,
          dt,
          transforms: snap.transforms,
          velocities: snap.velocities,
          diagnostics: engine.mechanicsDiagnostics(),
          doc,
          events: { contacts: result.events.contacts },
        });
      }
    }
    const buffers = engine.getStateBuffers();
    const snap = snapshotFromState(doc, buffers.curr);
    const diagnostics = engine.mechanicsDiagnostics();
    latestStateRef.current = {
      prev: buffers.prev,
      curr: buffers.curr,
      alpha: 0,
      stepIndex: buffers.stepIndex,
      simTime: buffers.simTime,
      hash: buffers.hash,
      droppedMs: buffers.droppedMs,
    };
    latestTransformsRef.current = snap.transforms;
    latestVelocitiesRef.current = snap.velocities;
    latestAccelRef.current = new Map();
    latestDiagnosticsRef.current = diagnostics;
    latestMeasurementsRef.current = measurements;
    const passed = new Set<string>();
    if (exp && measurements) {
      for (const check of exp.checks) {
        if (formulaResult(check, paramsRef.current, measurements.values).passes)
          passed.add(check.id);
      }
    }
    passedChecksRef.current = passed;
    const nextUi = buildUiSnapshot(
      snap.transforms,
      snap.velocities,
      new Map(),
      diagnostics,
      measurements,
      buffers.simTime,
    );
    setUi(nextUi);
    setUiTime(buffers.simTime);
    setUiStep(buffers.stepIndex);
    setUiHash(buffers.hash);
    setDroppedMs(0);
    handle.setScene(toSceneDescriptor(doc, effectiveThemeRef.current, true));
    handle.setTransforms(snap.transforms as Map<string, Transform>);
    handle.setSelectedForDof(selectedRef.current);
    lastSceneDocRef.current = doc;
    for (let i = 0; i < RENDER_CONFIG.screenshot.warmupFrames; i += 1) handle.renderAt(targetTime);
    handle.renderAt(targetTime);
    setHasState(true);
    setReady(true);
    stageRef.current?.setAttribute('data-render-ready', 'true');
    if (typeof window !== 'undefined') {
      window.__physiaMechanics = {
        stepIndex: buffers.stepIndex,
        simTime: buffers.simTime,
        hash: buffers.hash,
        experimentId: activeExpRef.current,
        passedChecks: [...passed],
        measurements: measurements?.values ?? {},
        solver: 'rapier',
        selectedId: selectedRef.current,
        project: (entityId: string) => {
          const transform = latestTransformsRef.current.get(entityId);
          const point = transform ? handleRef.current?.projectToScreen(transform.position) : null;
          return point && point.visible ? { x: point.x, y: point.y } : null;
        },
      };
    }
  }
  setupScreenshotRef.current = setupScreenshotEngine;

  // Renderer lifecycle (mount once).
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let cancelled = false;
    try {
      const handle = createRenderer({
        canvas,
        tier: initialTier,
        theme: effectiveThemeRef.current,
        accentHex: MECH_ACCENT,
        screenshotMode: screenshot.active,
        reducedMotion: reducedMotionRef.current,
        colorBlindPalette: colorBlindRef.current,
        adaptiveEnabled: !screenshot.active && settings.quality === 'auto',
        ...(screenshot.active ? { fixedDpr: 1 } : {}),
        ...(screenshot.active ? { fixedTime: screenshot.time ?? 0 } : {}),
        onShaderFallback: () => pushToast('render.shaderFallback'),
        onContextLost: () =>
          pushToast('sim.worker.error', { reason: tRef.current('render.shaderFallback') }),
        ...(screenshot.active
          ? {}
          : {
              onBeforeFrame: (_time: number, dtSeconds: number) => {
                if (clientRef.current)
                  clientRef.current.advance(dtSeconds * 1000, speedRef.current);
                const state = latestStateRef.current;
                const h = handleRef.current;
                if (!state || !h) return;
                const doc = docRef.current;
                const ids = sortedEntityIds(doc);
                if (state.curr.length !== ids.length * 13) return;
                const map = interpolatedMap(doc, state.prev, state.curr, state.alpha);
                h.setTransforms(map as Map<string, Transform>);
              },
            }),
      });
      handleRef.current = handle;
      handle.setScene(toSceneDescriptor(docRef.current, effectiveThemeRef.current, true));
      handle.setTransforms(initialTransforms(docRef.current) as Map<string, Transform>);
      handle.setSelectedForDof(selectedRef.current);
      lastSceneDocRef.current = docRef.current;
      if (!screenshot.active) {
        requestAnimationFrame(() => {
          if (!cancelled) setReady(true);
        });
      }
    } catch {
      setWasmError(true);
    }
    return () => {
      cancelled = true;
      handleRef.current?.dispose();
      handleRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Simulation worker / screenshot engine lifecycle.
  useEffect(() => {
    let cancelled = false;
    const start = async () => {
      setWasmLoading(!screenshot.active);
      setWasmError(false);
      try {
        await ensureRapier();
        if (cancelled) return;
        setWasmLoading(false);
        if (screenshot.active) {
          setupScreenshotRef.current();
          return;
        }
        const client = new SimulationClient(docRef.current, {
          preferWorker: true,
          pingMs: SIM_CONFIG.worker.pingMs,
          onState: (reply) => {
            if (cancelled) return;
            processStateRef.current(reply);
          },
          onError: (error) => {
            const key = (error.messageKey ?? 'sim.error.commandFailed') as TranslationKey;
            pushToast('sim.worker.error', { reason: tRef.current(key) });
          },
          onFallback: () => pushToast('mech.wasm.fallbackMain'),
          onWorkerRestart: () => pushToast('sim.worker.restarted'),
        });
        clientRef.current = client;
        client.setPaused(pausedRef.current);
      } catch {
        if (!cancelled) {
          setWasmLoading(false);
          setWasmError(true);
        }
      }
    };
    void start();
    return () => {
      cancelled = true;
      clientRef.current?.dispose();
      clientRef.current = null;
      engineRef.current?.dispose?.();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [retryToken]);

  useEffect(() => {
    return registerMissionAdapter('mechanics', {
      loadDoc: (doc) => {
        applyScene(doc, { experimentId: null, params: {}, selectedId: null });
      },
      applyCommand: (command) => {
        executeCommands([command], {
          transient:
            command.type === 'impulse' ||
            command.type === 'grab' ||
            command.type === 'explode' ||
            command.type === 'frozen',
        });
      },
      docNow: () => docRef.current,
      pause: () => {
        pausedRef.current = true;
        setPaused(true);
        clientRef.current?.setPaused(true);
        engineRef.current?.setPaused(true);
      },
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Update renderer bodies when the document changes (no camera reset).
  useEffect(() => {
    if (!handleRef.current || lastSceneDocRef.current === docState) return;
    const handle = handleRef.current;
    handle.setScene(toSceneDescriptor(docState, effectiveThemeRef.current, false));
    const base = initialTransforms(docState);
    for (const entity of docState.entities) {
      const live = latestTransformsRef.current.get(entity.id);
      if (live) base.set(entity.id, live as Transform);
    }
    handle.setTransforms(base as Map<string, Transform>);
    lastSceneDocRef.current = docState;
  }, [docState]);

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
    if (settings.quality === 'auto') {
      handleRef.current?.setQualityOverride('auto');
    } else if ((QUALITY_TIERS as readonly string[]).includes(settings.quality)) {
      handleRef.current?.setQualityOverride(settings.quality as QualityTier);
    }
  }, [settings.quality, screenshot.active]);

  useEffect(() => {
    if (!clientRef.current) return;
    if (document.visibilityState === 'hidden') {
      clientRef.current.setPaused(true);
    } else {
      clientRef.current.setPaused(pausedRef.current);
    }
  }, []);

  // Route mode changes reset to the appropriate scene.
  const prevModeRef = useRef(mode);
  useEffect(() => {
    if (prevModeRef.current === mode) return;
    prevModeRef.current = mode;
    if (screenshot.active) return;
    setAdvancedTools(mode === 'build');
    setOverviewOpen(mode === 'learn' || mode === 'build');
    setActiveExperimentId(null);
    activeExpRef.current = null;
    paramsRef.current = {};
    setExpParams({});
    templateRef.current = null;
    applyScene(createStarterScene(), {
      experimentId: null,
      params: {},
      selectedId: null,
      paused: false,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  const TOOL_LABELS: Record<ToolId, TranslationKey> = {
    grab: 'mech.tool.grab',
    push: 'mech.tool.push',
    ball: 'mech.tool.ball',
    box: 'mech.tool.box',
    ramp: 'mech.tool.ramp',
    spring: 'mech.tool.spring',
    erase: 'mech.tool.erase',
    rope: 'mech.tool.rope',
    pulley: 'mech.tool.pulley',
    motor: 'mech.tool.motor',
    conveyor: 'mech.tool.conveyor',
    explosive: 'mech.tool.explosive',
    hull: 'mech.tool.hull',
  };
  const TOOL_TIPS: Record<ToolId, TranslationKey> = {
    grab: 'mech.tool.tooltip.grab',
    push: 'mech.tool.tooltip.push',
    ball: 'mech.tool.tooltip.ball',
    box: 'mech.tool.tooltip.box',
    ramp: 'mech.tool.tooltip.ramp',
    spring: 'mech.tool.tooltip.spring',
    erase: 'mech.tool.tooltip.erase',
    rope: 'mech.tool.tooltip.rope',
    pulley: 'mech.tool.tooltip.pulley',
    motor: 'mech.tool.tooltip.motor',
    conveyor: 'mech.tool.tooltip.conveyor',
    explosive: 'mech.tool.tooltip.explosive',
    hull: 'mech.tool.tooltip.hull',
  };

  function togglePause(): void {
    if (missionInputLocked()) return;
    const next = !pausedRef.current;
    pausedRef.current = next;
    setPaused(next);
    clientRef.current?.setPaused(next);
    engineRef.current?.setPaused(next);
  }

  function refreshEngineUi(): void {
    const engine = engineRef.current;
    if (!engine) return;
    const buffers = engine.getStateBuffers();
    processStateRef.current({
      ...buffers,
      events: { contacts: [] },
      diagnostics: engine.mechanicsDiagnostics(),
    });
  }

  function stepOnce(): void {
    if (missionInputLocked()) return;
    pausedRef.current = true;
    setPaused(true);
    clientRef.current?.setPaused(true);
    clientRef.current?.stepOnce();
    if (engineRef.current) {
      engineRef.current.setPaused(true);
      engineRef.current.stepOnce();
      refreshEngineUi();
    }
  }

  function changeSpeed(next: number): void {
    setSpeed(next);
    speedRef.current = next;
    clientRef.current?.setTimeScale(next);
    engineRef.current?.setTimeScale(next);
  }

  function rewind(): void {
    const state = latestStateRef.current;
    if (!state) return;
    const dtHz = docRef.current.environment.dtHz;
    const target = Math.max(0, state.stepIndex - Math.round(SIM_CONFIG.ui.rewindSeconds * dtHz));
    resetTrackerForRestore();
    if (clientRef.current) clientRef.current.restore(target);
    else if (engineRef.current) {
      engineRef.current.scrubToStep(target);
      refreshEngineUi();
    }
  }

  function resetTrackerForRestore(): void {
    const exp = activeExpRef.current ? experimentById(activeExpRef.current) : null;
    trackerRef.current = exp
      ? createExperimentTracker(exp.id, paramsRef.current, docRef.current)
      : null;
    latestMeasurementsRef.current = null;
    passedChecksRef.current = new Set();
    missionEvaluatorRef.current.resetHold();
    lastMissionSimRef.current = null;
  }

  function onScrub(value: number): void {
    resetTrackerForRestore();
    if (clientRef.current) clientRef.current.restore(Math.round(value));
    else if (engineRef.current) {
      engineRef.current.scrubToStep(Math.round(value));
      refreshEngineUi();
    }
  }

  function selectEntity(id: string | null): void {
    selectedRef.current = id;
    setSelectedId(id);
    handleRef.current?.setSelectedForDof(id);
  }

  function selectExperiment(id: string): void {
    const exp = experimentById(id);
    if (!exp) return;
    const params = createDefaultParams(exp);
    templateRef.current = null;
    setOverviewOpen(false);
    setExpParams(params);
    paramsRef.current = params;
    applyScene(exp.buildScene(params), { experimentId: exp.id, params, selectedId: null });
  }

  function backToExperiments(): void {
    templateRef.current = null;
    setOverviewOpen(true);
    setExpParams({});
    paramsRef.current = {};
    applyScene(createStarterScene(), {
      experimentId: null,
      params: {},
      selectedId: null,
      paused: false,
    });
  }

  function startSandbox(): void {
    templateRef.current = null;
    setOverviewOpen(false);
    setExpParams({});
    paramsRef.current = {};
    applyScene(createStarterScene(), { experimentId: null, params: {}, selectedId: null });
  }

  function selectTemplate(id: SandboxTemplateId): void {
    templateRef.current = id;
    setOverviewOpen(false);
    setExpParams({});
    paramsRef.current = {};
    applyScene(createSandboxTemplate(id), { experimentId: null, params: {}, selectedId: null });
  }

  function onParamChange(key: string, value: number | string): void {
    const exp = activeExpRef.current ? experimentById(activeExpRef.current) : null;
    if (!exp) return;
    recordAttemptsFor(exp.id);
    const nextParams: ExperimentParams = { ...paramsRef.current, [key]: value };
    paramsRef.current = nextParams;
    setExpParams(nextParams);
    applyScene(exp.buildScene(nextParams), {
      experimentId: exp.id,
      params: nextParams,
      selectedId: null,
    });
  }

  function doReset(): void {
    setResetConfirmOpen(false);
    const exp = activeExpRef.current ? experimentById(activeExpRef.current) : null;
    if (exp) {
      recordAttemptsFor(exp.id);
      applyScene(exp.buildScene(paramsRef.current), {
        experimentId: exp.id,
        params: paramsRef.current,
        selectedId: null,
      });
      return;
    }
    recordAttemptsFor(null);
    const template = templateRef.current;
    applyScene(template ? createSandboxTemplate(template) : createStarterScene(), {
      experimentId: null,
      params: {},
      selectedId: null,
    });
  }

  function requestReset(): void {
    if (dirtyRef.current) setResetConfirmOpen(true);
    else doReset();
  }

  function selectTool(next: ToolId): void {
    setTool(next);
    toolRef.current = next;
    setConnectionFirst(null);
    setGhost(null);
    setPushArrow(null);
    ghostCandidateRef.current = null;
    if (!BODY_TOOLS.includes(next) && next !== 'explosive') {
      handleRef.current?.setSelectedForDof(selectedRef.current);
    }
  }

  function updateGhostFromClient(clientX: number, clientY: number): void {
    const handle = handleRef.current;
    const activeTool = toolRef.current;
    if (!handle || !PLACEMENT_TOOLS.includes(activeTool as PlacementTool)) {
      setGhost(null);
      ghostCandidateRef.current = null;
      return;
    }
    const ray = handle.screenToRay(clientX, clientY);
    if (!ray) return;
    const placementTool = activeTool as PlacementTool;
    const rot = rotationRef.current;
    let height = 0.3;
    if (placementTool === 'box') height = 0.35;
    else if (placementTool === 'conveyor') height = 0.11;
    else if (placementTool === 'hull') height = 0.45;
    else if (placementTool === 'ramp') {
      const angle = ((20 + Math.max(-60, Math.min(60, rot))) * Math.PI) / 180;
      height = 1.3 * Math.abs(Math.sin(angle)) + 0.09 * Math.cos(angle) + 0.01;
    }
    const hit =
      rayAtHeight(ray.origin, ray.direction, height) ?? rayAtHeight(ray.origin, ray.direction, 0);
    if (!hit) return;
    const candidate = buildPlacementCandidate(
      placementTool,
      hit,
      rot,
      docRef.current,
      snapRef.current,
    );
    ghostCandidateRef.current = candidate;
    const center = handle.projectToScreen(candidate.entity.position);
    if (!center?.visible) {
      setGhost(null);
      return;
    }
    const radiusWorld = Math.max(...candidate.ghostSize) / 2;
    const edge = handle.projectToScreen([
      candidate.entity.position[0] + radiusWorld,
      candidate.entity.position[1],
      candidate.entity.position[2],
    ]);
    const radiusPx = edge ? Math.max(12, Math.hypot(edge.x - center.x, edge.y - center.y)) : 24;
    const dragRotation =
      placementTool === 'ramp' ? -(20 + rot) : placementTool === 'conveyor' ? 0 : rot;
    setGhost({
      screen: { x: center.x, y: center.y },
      radiusPx,
      shape: candidate.ghostShape,
      overlap: overlapsExisting(candidate.entity, docRef.current),
      rotationDeg: dragRotation,
    });
  }

  function placeEntity(entity: EntityIR, overlap: boolean): void {
    pauseForStructural();
    if (!executeCommands([{ type: 'addEntity', entity }])) return;
    selectEntity(entity.id);
    if (overlap) pushToast('mech.toast.overlap');
    else pushToast('mech.toast.placed');
    refreshFields();
  }

  function refreshFields(): void {
    setFieldsVersion((value) => value + 1);
  }

  function deleteEntityById(id: string): void {
    pauseForStructural();
    if (!executeCommands([{ type: 'removeEntity', id }])) return;
    if (selectedRef.current === id) selectEntity(null);
    pushToast('mech.toast.deleted');
    refreshFields();
  }

  function deleteSelected(): void {
    if (selectedRef.current) deleteEntityById(selectedRef.current);
  }

  function duplicateSelected(): void {
    const id = selectedRef.current;
    if (!id) return;
    const entity = docRef.current.entities.find((item) => item.id === id);
    if (!entity) return;
    const copy = duplicateEntity(entity, docRef.current);
    pauseForStructural();
    if (!executeCommands([{ type: 'addEntity', entity: copy }])) return;
    selectEntity(copy.id);
    pushToast('mech.toast.duplicated');
    refreshFields();
  }

  function rotateSelected(): void {
    const id = selectedRef.current;
    if (!id) return;
    const entity = docRef.current.entities.find((item) => item.id === id);
    if (!entity) return;
    const liveQuat = latestTransformsRef.current.get(id)?.quaternion ??
      entity.orientation ?? [0, 0, 0, 1];
    const next = multiplyQuatZ(liveQuat, (15 * Math.PI) / 180);
    if (
      !executeCommands([{ type: 'rotateEntity', id, orientation: next }], {
        coalesceKey: `rotate-${id}`,
      })
    )
      return;
    refreshFields();
  }

  function nudgeSelected(dx: number, dy: number, dz: number): void {
    const id = selectedRef.current;
    if (!id) return;
    const entity = docRef.current.entities.find((item) => item.id === id);
    if (!entity) return;
    const live = latestTransformsRef.current.get(id)?.position ?? entity.position;
    const nextPos: Vec3 = [live[0] + dx, live[1] + dy, live[2] + dz];
    if (
      !executeCommands([{ type: 'moveEntity', id, position: nextPos }], {
        coalesceKey: `nudge-${id}`,
      })
    )
      return;
    refreshFields();
  }

  function toggleFreeze(): void {
    const id = selectedRef.current;
    if (!id) return;
    const nextFrozen = !frozenRef.current.has(id);
    if (
      !executeCommands([{ type: 'frozen', entityId: id, frozen: nextFrozen }], { transient: true })
    )
      return;
    if (nextFrozen) frozenRef.current.add(id);
    else frozenRef.current.delete(id);
    setFrozenIds([...frozenRef.current]);
    pushToast(nextFrozen ? 'mech.toast.frozen' : 'mech.toast.unfrozen');
  }

  function applyImpulseCommand(entityId: string, impulse: Vec3): void {
    if (!executeCommands([{ type: 'impulse', entityId, impulse }], { transient: true })) return;
    const simTime = latestStateRef.current?.simTime ?? 0;
    appliedImpulseRef.current.set(entityId, { impulse, time: simTime });
  }

  function handleExplode(point: Vec3): void {
    const simTime = latestStateRef.current?.simTime ?? 0;
    const cooldownS = MECHANICS_CONFIG.explosive.cooldownMs / 1000;
    if (simTime - lastExplosionRef.current < cooldownS) {
      pushToast('mech.toast.explosionCooldown');
      return;
    }
    lastExplosionRef.current = simTime;
    const ok = executeCommands(
      [
        {
          type: 'explode',
          origin: point,
          radius: explosiveRadius,
          impulseMax: MECHANICS_CONFIG.explosive.impulseMax,
        },
      ],
      { transient: true },
    );
    if (!ok) return;
    spawnParticlesAt(
      point,
      Math.round(MECHANICS_CONFIG.explosive.particleCapByTier[tierRef.current] / 4),
      6,
      simTime,
    );
    setParticles(
      particlesRef.current
        .slice(-MECHANICS_CONFIG.explosive.particleCapByTier[tierRef.current])
        .map((particle) => ({
          id: particle.id,
          position: particle.position,
          sizePx: particle.sizePx,
          color: particle.color,
          kind: particle.kind,
        })),
    );
    setFlash({ id: Date.now(), position: point, radiusM: explosiveRadius });
    if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
    flashTimerRef.current = setTimeout(() => setFlash(null), 420);
  }

  function addConstraintBetween(type: 'spring' | 'rope', a: string, b: string): void {
    const entityA = docRef.current.entities.find((item) => item.id === a);
    const entityB = docRef.current.entities.find((item) => item.id === b);
    if (!entityA || !entityB || a === b) return;
    const posA = latestTransformsRef.current.get(a)?.position ?? entityA.position;
    const posB = latestTransformsRef.current.get(b)?.position ?? entityB.position;
    const distance = Math.max(
      0.1,
      Math.hypot(posB[0] - posA[0], posB[1] - posA[1], posB[2] - posA[2]),
    );
    const constraint: ConstraintIR =
      type === 'spring'
        ? createConstraint({
            id: nextConstraintId('spring', docRef.current),
            type: 'spring',
            a,
            b,
            restLength: distance,
            stiffness: SPRING_DEFAULTS.stiffness,
            damping: SPRING_DEFAULTS.damping,
          })
        : createConstraint({
            id: nextConstraintId('rope', docRef.current),
            type: 'rope',
            a,
            b,
            maxLength: distance,
          });
    pauseForStructural();
    if (!executeCommands([{ type: 'addConstraint', constraint }])) return;
    pushToast('mech.toast.placed');
    refreshFields();
  }

  function makePulley(bodyId: string): void {
    const body = docRef.current.entities.find((item) => item.id === bodyId);
    if (!body) return;
    const pos = latestTransformsRef.current.get(bodyId)?.position ?? body.position;
    const pulleyPos: Vec3 = [
      pos[0],
      Math.min(8, pos[1] + SPRING_DEFAULTS.pulleyRopeLength),
      pos[2],
    ];
    const pulley = createRigidBodyEntity({
      id: nextEntityId('pulley', docRef.current),
      name: 'Pulley wheel',
      shape: 'cylinder',
      size: [0.3, 0.22, 0.3],
      position: pulleyPos,
      bodyType: 'fixed',
      material: 'steel',
      color: '#94A3B8',
      visualMaterialId: 'metal',
    });
    const rope = createConstraint({
      id: nextConstraintId('pulley-rope', docRef.current),
      type: 'rope',
      a: pulley.id,
      b: bodyId,
      maxLength: SPRING_DEFAULTS.pulleyRopeLength,
    });
    pauseForStructural();
    if (
      !executeCommands([
        { type: 'addEntity', entity: pulley },
        { type: 'addConstraint', constraint: rope },
      ])
    )
      return;
    selectEntity(bodyId);
    pushToast('mech.toast.placed');
    refreshFields();
  }

  function makeMotor(bodyId: string): void {
    const body = docRef.current.entities.find((item) => item.id === bodyId);
    if (!body) return;
    const pos = latestTransformsRef.current.get(bodyId)?.position ?? body.position;
    const basePos: Vec3 = [pos[0], Math.max(0.2, pos[1] - 0.75), pos[2]];
    const base = createRigidBodyEntity({
      id: nextEntityId('motor-base', docRef.current),
      name: 'Motor base',
      shape: 'box',
      size: [0.3, 0.3, 0.3],
      position: basePos,
      bodyType: 'fixed',
      material: 'steel',
      color: '#64748B',
      visualMaterialId: 'metal',
    });
    const hinge = createConstraint({
      id: nextConstraintId('motor-hinge', docRef.current),
      type: 'hinge',
      a: base.id,
      b: bodyId,
      anchorA: [0, Math.max(0.1, pos[1] - basePos[1]), 0],
      anchorB: [0, 0, 0],
      axis: [0, 0, 1],
      motor: { speed: SPRING_DEFAULTS.motorSpeed, maxTorque: SPRING_DEFAULTS.motorTorque },
    });
    pauseForStructural();
    if (
      !executeCommands([
        { type: 'addEntity', entity: base },
        { type: 'addConstraint', constraint: hinge },
      ])
    )
      return;
    pushToast('mech.toast.placed');
    refreshFields();
  }

  function processConnection(type: 'spring' | 'rope', entityId: string): void {
    const first = connectionFirst;
    if (!first) {
      setConnectionFirst(entityId);
      selectEntity(entityId);
      return;
    }
    if (first === entityId) {
      pushToast('mech.tool.pickSecond');
      return;
    }
    addConstraintBetween(type, first, entityId);
    setConnectionFirst(null);
    selectEntity(entityId);
  }

  function handlePickedBody(entityId: string, pickedTool: ToolId, shift: boolean): void {
    const entity = docRef.current.entities.find((item) => item.id === entityId);
    if (!entity) return;
    selectEntity(entityId);
    if (pickedTool === 'erase') {
      deleteEntityById(entityId);
      gestureRef.current = null;
      return;
    }
    if (pickedTool === 'spring' || pickedTool === 'rope') {
      processConnection(pickedTool, entityId);
      gestureRef.current = null;
      return;
    }
    if (pickedTool === 'pulley') {
      makePulley(entityId);
      gestureRef.current = null;
      return;
    }
    if (pickedTool === 'motor') {
      makeMotor(entityId);
      gestureRef.current = null;
      return;
    }
    if (pickedTool === 'grab' || pickedTool === 'push') {
      const diagBody = latestDiagnosticsRef.current?.bodies.find(
        (item) => item.entityId === entityId,
      );
      const dynamic =
        (entity.bodyType ?? 'dynamic') === 'dynamic' && !frozenRef.current.has(entityId);
      if (!dynamic) {
        gestureRef.current = null;
        return;
      }
      const handle = handleRef.current;
      const transform = currentTransforms().get(entityId) ?? {
        position: entity.position,
        quaternion: entity.orientation ?? [0, 0, 0, 1],
      };
      const planePoint: Vec3 = [...transform.position];
      const lastPointer = [...pointersRef.current.values()][0];
      const ray = handle && lastPointer ? handle.screenToRay(lastPointer.x, lastPointer.y) : null;
      const planeNormal: Vec3 = ray
        ? shift
          ? (() => {
              const l = Math.hypot(ray.direction[0], ray.direction[2]) || 1;
              return [ray.direction[0] / l, 0, ray.direction[2] / l];
            })()
          : [...ray.direction]
        : [0, 0, 1];
      void diagBody;
      if (pickedTool === 'grab') {
        const samples = [{ t: performance.now(), point: planePoint }];
        gestureRef.current = {
          mode: 'grab',
          pointerId: [...pointersRef.current.keys()][0] ?? -1,
          entityId,
          planePoint,
          planeNormal,
          samples,
          lastSent: 0,
        };
        if (
          !executeCommands([{ type: 'grab', entityId, target: planePoint, vertical: shift }], {
            transient: true,
          })
        ) {
          gestureRef.current = null;
          return;
        }
        const screen = handle?.projectToScreen(planePoint);
        setGrabTether({
          fromScreen: screen ? { x: screen.x, y: screen.y } : null,
          targetScreen: screen ? { x: screen.x, y: screen.y } : null,
          targetWorld: planePoint,
        });
      } else {
        const startWorld =
          ray && handle
            ? (rayPlanePoint(ray.origin, ray.direction, planePoint, planeNormal) ?? planePoint)
            : planePoint;
        gestureRef.current = {
          mode: 'push',
          pointerId: [...pointersRef.current.keys()][0] ?? -1,
          entityId,
          planePoint,
          planeNormal,
          startWorld,
          lastWorld: startWorld,
        };
        const screen = handle?.projectToScreen(planePoint);
        if (screen) setPushArrow({ x1: screen.x, y1: screen.y, x2: screen.x, y2: screen.y });
      }
    } else {
      gestureRef.current = null;
    }
  }

  function resolvePickAt(
    clientX: number,
    clientY: number,
    pointerId: number,
    candidateId: string,
    pickedTool: ToolId,
    shift: boolean,
  ): void {
    const handle = handleRef.current;
    if (!handle) {
      gestureRef.current = null;
      return;
    }
    const ray = handle.screenToRay(clientX, clientY);
    if (!ray) {
      handlePickedBody(candidateId, pickedTool, shift);
      return;
    }
    const finish = (hit: { entityId: string } | null) => {
      const current = gestureRef.current;
      if (!current || current.mode !== 'pick' || current.pointerId !== pointerId) return;
      let resolvedId = hit?.entityId ?? candidateId;
      if (hit?.entityId && hit.entityId !== candidateId) {
        const hitEntity = docRef.current.entities.find((item) => item.id === hit.entityId);
        const candEntity = docRef.current.entities.find((item) => item.id === candidateId);
        const hitFixed = (hitEntity?.bodyType ?? 'dynamic') === 'fixed';
        const candDynamic = candEntity ? (candEntity.bodyType ?? 'dynamic') === 'dynamic' : false;
        if (hitFixed && candDynamic) resolvedId = candidateId;
      }
      handlePickedBody(resolvedId, pickedTool, shift);
    };
    if (engineRef.current) {
      finish(engineRef.current.raycast(ray.origin, ray.direction, 200));
    } else if (clientRef.current) {
      void clientRef.current
        .pick(ray.origin, ray.direction, 200)
        .then(finish)
        .catch(() => finish(null));
    } else {
      finish(null);
    }
  }

  function clearGesture(): void {
    const gesture = gestureRef.current;
    if (gesture?.mode === 'grab') {
      executeCommands([{ type: 'grab', entityId: gesture.entityId, target: null }], {
        transient: true,
      });
      setGrabTether(null);
    }
    if (gesture?.mode === 'push') setPushArrow(null);
    gestureRef.current = null;
    if (longPressRef.current) {
      clearTimeout(longPressRef.current);
      longPressRef.current = null;
    }
  }

  function onPointerDown(event: ReactPointerEvent<HTMLDivElement>): void {
    if (event.target !== canvasRef.current) return;
    stageRef.current?.focus();
    if (stageRef.current?.setPointerCapture) {
      try {
        stageRef.current.setPointerCapture(event.pointerId);
      } catch {
        // ignore
      }
    }
    pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointersRef.current.size === 2) {
      clearGesture();
      const points = [...pointersRef.current.values()];
      const first = points[0];
      const second = points[1];
      if (first && second) pinchRef.current = Math.hypot(first.x - second.x, first.y - second.y);
      return;
    }
    if (pointersRef.current.size !== 1) return;
    const activeTool = toolRef.current;
    if (PLACEMENT_TOOLS.includes(activeTool as PlacementTool)) {
      updateGhostFromClient(event.clientX, event.clientY);
      const candidate = ghostCandidateRef.current;
      if (candidate) {
        const overlap = overlapsExisting(candidate.entity, docRef.current);
        placeEntity(candidate.entity, overlap);
      }
      return;
    }
    if (activeTool === 'explosive') {
      const handle = handleRef.current;
      const ray = handle?.screenToRay(event.clientX, event.clientY);
      const point = ray
        ? (rayAtHeight(ray.origin, ray.direction, 0.8) ?? [0, 0.8, 0])
        : [0, 0.8, 0];
      handleExplode(point as Vec3);
      return;
    }
    if (BODY_TOOLS.includes(activeTool)) {
      const handle = handleRef.current;
      const hit = handle
        ? projectedScreenPick(
            docRef.current,
            currentTransforms(),
            handle,
            event.clientX,
            event.clientY,
          )
        : null;
      if (hit) {
        gestureRef.current = {
          mode: 'pick',
          pointerId: event.pointerId,
          startX: event.clientX,
          startY: event.clientY,
          candidateId: hit.entityId,
          tool: activeTool,
          shift: event.shiftKey,
        };
        if (event.pointerType === 'touch') {
          longPressRef.current = setTimeout(() => {
            const selected = selectedRef.current;
            if (selected === hit.entityId) selectEntity(hit.entityId);
            longPressRef.current = null;
          }, 500);
        }
        resolvePickAt(
          event.clientX,
          event.clientY,
          event.pointerId,
          hit.entityId,
          activeTool,
          event.shiftKey,
        );
        return;
      }
    }
    const pan = event.button === 2 || event.shiftKey;
    gestureRef.current = {
      mode: pan ? 'pan' : 'orbit',
      pointerId: event.pointerId,
      lastX: event.clientX,
      lastY: event.clientY,
    };
  }

  function onPointerMove(event: ReactPointerEvent<HTMLDivElement>): void {
    const previous = pointersRef.current.get(event.pointerId);
    if (previous) pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const handle = handleRef.current;
    if (!handle) return;
    if (pointersRef.current.size === 2) {
      const points = [...pointersRef.current.values()];
      const first = points[0];
      const second = points[1];
      if (first && second) {
        const distance = Math.hypot(first.x - second.x, first.y - second.y);
        const prevPinch = pinchRef.current;
        if (prevPinch !== null && prevPinch > 0 && distance > 0) {
          handle.zoomBy(Math.log(distance / prevPinch) / Math.log(RENDER_CONFIG.camera.zoomFactor));
        }
        pinchRef.current = distance;
      }
      return;
    }
    if (longPressRef.current) {
      const gesture = gestureRef.current;
      if (
        gesture?.mode === 'pick' &&
        Math.abs(event.clientX - gesture.startX) + Math.abs(event.clientY - gesture.startY) > 8
      ) {
        clearTimeout(longPressRef.current);
        longPressRef.current = null;
      }
    }
    const activeTool = toolRef.current;
    if (!gestureRef.current && PLACEMENT_TOOLS.includes(activeTool as PlacementTool)) {
      updateGhostFromClient(event.clientX, event.clientY);
      return;
    }
    const gesture = gestureRef.current;
    if (!gesture) return;
    if (gesture.mode === 'orbit' || gesture.mode === 'pan') {
      const dx = event.clientX - gesture.lastX;
      const dy = event.clientY - gesture.lastY;
      gesture.lastX = event.clientX;
      gesture.lastY = event.clientY;
      if (gesture.mode === 'orbit') {
        handle.orbitBy(
          -dx * RENDER_CONFIG.camera.orbitSpeed,
          -dy * RENDER_CONFIG.camera.orbitSpeed,
        );
      } else {
        handle.panBy(-dx, dy);
      }
      activityRef.current += 1;
      return;
    }
    if (gesture.mode === 'grab') {
      const ray = handle.screenToRay(event.clientX, event.clientY);
      if (!ray) return;
      let target = rayPlanePoint(
        ray.origin,
        ray.direction,
        gesture.planePoint,
        gesture.planeNormal,
      );
      if (!target) return;
      if (snapRef.current) {
        const stepM = MECHANICS_CONFIG.sandbox.snapPositionM;
        target = [
          snapValue(target[0], stepM),
          snapValue(target[1], stepM),
          snapValue(target[2], stepM),
        ];
      }
      target = [
        Math.max(-9.5, Math.min(9.5, target[0])),
        Math.max(0.05, Math.min(9.5, target[1])),
        Math.max(-9.5, Math.min(9.5, target[2])),
      ];
      const now = performance.now();
      gesture.samples.push({ t: now, point: target });
      while (gesture.samples.length > 2 && now - (gesture.samples[0]?.t ?? now) > 600)
        gesture.samples.shift();
      if (now - gesture.lastSent > 24) {
        gesture.lastSent = now;
        executeCommands(
          [
            {
              type: 'grab',
              entityId: gesture.entityId,
              target,
              vertical: gesture.planeNormal[1] === 0,
            },
          ],
          { transient: true },
        );
      }
      const entityTransform = currentTransforms().get(gesture.entityId);
      const from = entityTransform ? handle.projectToScreen(entityTransform.position) : null;
      const to = handle.projectToScreen(target);
      setGrabTether({
        fromScreen: from?.visible ? { x: from.x, y: from.y } : null,
        targetScreen: to?.visible ? { x: to.x, y: to.y } : null,
        targetWorld: target,
      });
      return;
    }
    if (gesture.mode === 'push') {
      const ray = handle.screenToRay(event.clientX, event.clientY);
      if (!ray) return;
      const world =
        rayPlanePoint(ray.origin, ray.direction, gesture.planePoint, gesture.planeNormal) ??
        gesture.lastWorld;
      gesture.lastWorld = world;
      const transform = currentTransforms().get(gesture.entityId);
      const origin = transform ? handle.projectToScreen(transform.position) : null;
      if (origin?.visible) {
        setPushArrow({ x1: origin.x, y1: origin.y, x2: event.clientX, y2: event.clientY });
      }
    }
  }

  function onPointerUp(event: ReactPointerEvent<HTMLDivElement>): void {
    pointersRef.current.delete(event.pointerId);
    if (pointersRef.current.size < 2) pinchRef.current = null;
    const gesture = gestureRef.current;
    if (longPressRef.current) {
      clearTimeout(longPressRef.current);
      longPressRef.current = null;
    }
    if (
      gesture &&
      gesture.pointerId === event.pointerId &&
      (gesture.mode === 'grab' || gesture.mode === 'push')
    ) {
      if (gesture.mode === 'grab') {
        const now = performance.now();
        const windowMs = MECHANICS_CONFIG.grab.throwWindowMs;
        const recent = gesture.samples.filter((sample) => now - sample.t <= windowMs);
        let throwVel: Vec3 = [0, 0, 0];
        if (recent.length >= 2) {
          const first = recent[0];
          const last = recent[recent.length - 1];
          if (first && last && last.t > first.t) {
            const dt = (last.t - first.t) / 1000;
            throwVel = [
              (last.point[0] - first.point[0]) / dt,
              (last.point[1] - first.point[1]) / dt,
              (last.point[2] - first.point[2]) / dt,
            ];
            const speedMag = Math.hypot(throwVel[0], throwVel[1], throwVel[2]);
            const cap = MECHANICS_CONFIG.grab.maxSpeed;
            if (speedMag > cap) {
              throwVel = [
                throwVel[0] * (cap / speedMag),
                throwVel[1] * (cap / speedMag),
                throwVel[2] * (cap / speedMag),
              ];
            }
          }
        }
        const body = latestDiagnosticsRef.current?.bodies.find(
          (item) => item.entityId === gesture.entityId,
        );
        const currentVel = latestVelocitiesRef.current.get(gesture.entityId) ?? [0, 0, 0];
        const speedMag = Math.hypot(throwVel[0], throwVel[1], throwVel[2]);
        if (body && speedMag > 0.25) {
          const impulse: Vec3 = [
            body.mass * (throwVel[0] - currentVel[0]),
            body.mass * (throwVel[1] - currentVel[1]),
            body.mass * (throwVel[2] - currentVel[2]),
          ];
          applyImpulseCommand(gesture.entityId, impulse);
        }
        executeCommands([{ type: 'grab', entityId: gesture.entityId, target: null }], {
          transient: true,
        });
        setGrabTether(null);
      } else if (gesture.mode === 'push') {
        const dx = gesture.lastWorld[0] - gesture.startWorld[0];
        const dy = gesture.lastWorld[1] - gesture.startWorld[1];
        const dz = gesture.lastWorld[2] - gesture.startWorld[2];
        const length = Math.hypot(dx, dy, dz);
        const body = latestDiagnosticsRef.current?.bodies.find(
          (item) => item.entityId === gesture.entityId,
        );
        if (body && length > 0.02) {
          const scale = Math.min(8, body.mass * 2.5);
          const cap = 400;
          let impulse: Vec3 = [dx * scale, dy * scale, dz * scale];
          const mag = Math.hypot(impulse[0], impulse[1], impulse[2]);
          if (mag > cap)
            impulse = [
              impulse[0] * (cap / mag),
              impulse[1] * (cap / mag),
              impulse[2] * (cap / mag),
            ];
          applyImpulseCommand(gesture.entityId, impulse);
        }
        setPushArrow(null);
      }
      gestureRef.current = null;
    } else if (gesture && (gesture.mode === 'orbit' || gesture.mode === 'pan')) {
      gestureRef.current = null;
      setUi((prev) => ({ ...prev, tick: prev.tick + 1 }));
    }
    if (stageRef.current?.hasPointerCapture?.(event.pointerId)) {
      try {
        stageRef.current.releasePointerCapture(event.pointerId);
      } catch {
        // ignore
      }
    }
  }

  function onPointerCancel(event: ReactPointerEvent<HTMLDivElement>): void {
    pointersRef.current.delete(event.pointerId);
    pinchRef.current = null;
    clearGesture();
    if (stageRef.current?.hasPointerCapture?.(event.pointerId)) {
      try {
        stageRef.current.releasePointerCapture(event.pointerId);
      } catch {
        // ignore
      }
    }
  }

  function onWheel(event: ReactWheelEvent<HTMLDivElement>): void {
    event.preventDefault();
    handleRef.current?.zoomBy(event.deltaY > 0 ? 1 : -1);
  }

  function undo(): void {
    const stack = commandStackRef.current;
    if (!stack?.canUndo()) return;
    const next = stack.undo();
    if (!next) return;
    setOverviewOpen(false);
    applyScene(next, {
      experimentId: activeExpRef.current,
      params: paramsRef.current,
      selectedId: selectedRef.current,
      resetStack: false,
      paused: pausedRef.current,
    });
  }

  function redo(): void {
    const stack = commandStackRef.current;
    if (!stack?.canRedo()) return;
    const next = stack.redo();
    if (!next) return;
    setOverviewOpen(false);
    applyScene(next, {
      experimentId: activeExpRef.current,
      params: paramsRef.current,
      selectedId: selectedRef.current,
      resetStack: false,
      paused: pausedRef.current,
    });
  }
  undoRef.current = undo;
  redoRef.current = redo;

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && target.closest('input,select,textarea,[contenteditable="true"]')) return;
      if (!(event.ctrlKey || event.metaKey)) return;
      const key = event.key.toLowerCase();
      if (key === 'z') {
        event.preventDefault();
        if (event.shiftKey) redoRef.current();
        else undoRef.current();
      } else if (key === 'y') {
        event.preventDefault();
        redoRef.current();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  function stageKeyDown(event: ReactKeyboardEvent<HTMLDivElement>): void {
    const target = event.target as HTMLElement | null;
    if (target && target.closest('input,select,textarea,button,[contenteditable="true"]')) return;
    const key = event.key;
    if ((event.ctrlKey || event.metaKey) && key.toLowerCase() === 'z') {
      event.preventDefault();
      if (event.shiftKey) redo();
      else undo();
      return;
    }
    if ((event.ctrlKey || event.metaKey) && key.toLowerCase() === 'y') {
      event.preventDefault();
      redo();
      return;
    }
    if ((event.ctrlKey || event.metaKey) && key.toLowerCase() === 'd') {
      event.preventDefault();
      duplicateSelected();
      return;
    }
    if (key === ' ' || event.code === 'Space') {
      event.preventDefault();
      togglePause();
    } else if (key === '.') {
      event.preventDefault();
      stepOnce();
    } else if (key === '[' || key === ']') {
      event.preventDefault();
      const idx = SIM_CONFIG.timeScales.indexOf(
        speedRef.current as (typeof SIM_CONFIG.timeScales)[number],
      );
      const nextIdx = Math.min(
        SIM_CONFIG.timeScales.length - 1,
        Math.max(0, idx + (key === ']' ? 1 : -1)),
      );
      changeSpeed(SIM_CONFIG.timeScales[nextIdx] ?? 1);
    } else if (key.toLowerCase() === 'r') {
      event.preventDefault();
      if (PLACEMENT_TOOLS.includes(toolRef.current as PlacementTool)) {
        const nextRot = rotationRef.current + 15;
        rotationRef.current = nextRot;
        setRotationDeg(nextRot);
        const handle = handleRef.current;
        const pointer = [...pointersRef.current.values()][0];
        if (handle && pointer) updateGhostFromClient(pointer.x, pointer.y);
      } else {
        rotateSelected();
      }
    } else if (key === 'Delete' || key === 'Backspace') {
      event.preventDefault();
      deleteSelected();
    } else if (key === 'Escape') {
      event.preventDefault();
      selectEntity(null);
      setGhost(null);
      ghostCandidateRef.current = null;
    } else if (key === 'Enter') {
      if (selectedRef.current && !overviewOpen) {
        event.preventDefault();
        setImpulseOpen(true);
      }
    } else if (key.startsWith('Arrow')) {
      event.preventDefault();
      if (selectedRef.current) {
        const stepM = event.shiftKey
          ? MECHANICS_CONFIG.sandbox.nudgeFineM
          : MECHANICS_CONFIG.sandbox.nudgeM;
        if (key === 'ArrowLeft') nudgeSelected(-stepM, 0, 0);
        else if (key === 'ArrowRight') nudgeSelected(stepM, 0, 0);
        else if (key === 'ArrowUp') nudgeSelected(0, stepM, 0);
        else if (key === 'ArrowDown') nudgeSelected(0, -stepM, 0);
      } else if (handleRef.current) {
        const az = RENDER_CONFIG.camera.keyboardOrbitStepRad;
        const pol = RENDER_CONFIG.camera.keyboardPolarStepRad;
        if (key === 'ArrowLeft') handleRef.current.orbitBy(-az, 0);
        else if (key === 'ArrowRight') handleRef.current.orbitBy(az, 0);
        else if (key === 'ArrowUp') handleRef.current.orbitBy(0, -pol);
        else if (key === 'ArrowDown') handleRef.current.orbitBy(0, pol);
      }
    }
  }

  function applyImpulseDialog(): void {
    const id = selectedRef.current;
    if (!id) return;
    const parse = (value: string) => Number(value);
    const x = parse(impulseFields.x);
    const y = parse(impulseFields.y);
    const z = parse(impulseFields.z);
    if (![x, y, z].every(Number.isFinite)) return;
    const cap = MECHANICS_CONFIG.solver.bodyLimits.massMax;
    applyImpulseCommand(id, [
      Math.max(-cap, Math.min(cap, x)),
      Math.max(-cap, Math.min(cap, y)),
      Math.max(-cap, Math.min(cap, z)),
    ]);
    setImpulseOpen(false);
    refreshFields();
  }

  function applyFields(): void {
    const entity = docRef.current.entities.find((item) => item.id === selectedRef.current);
    if (!entity) return;
    const limits = MECHANICS_CONFIG.solver.bodyLimits;
    let clamped = false;
    const parse = (key: keyof FieldValues, min: number, max: number): number | null => {
      const raw = Number(fieldValues[key]);
      if (!Number.isFinite(raw)) {
        setFieldError(tRef.current('sim.inspector.invalid', { min, max }));
        return null;
      }
      let value = raw;
      if (value < min) {
        value = min;
        clamped = true;
      } else if (value > max) {
        value = max;
        clamped = true;
      }
      return value;
    };
    const mass = parse('mass', limits.massMin, limits.massMax);
    const speedVal = parse('speed', 0, SIM_CONFIG.ranges.speed);
    const density = parse('density', limits.densityMin, limits.densityMax);
    const friction = parse('friction', limits.frictionMin, limits.frictionMax);
    const restitution = parse('restitution', limits.restitutionMin, limits.restitutionMax);
    const linearDamping = parse('linearDamping', limits.dampingMin, limits.dampingMax);
    const angularDamping = parse('angularDamping', limits.dampingMin, limits.dampingMax);
    const sizeX = parse(
      'sizeX',
      MECHANICS_CONFIG.sandbox.objectScaleMin,
      MECHANICS_CONFIG.sandbox.objectScaleMax,
    );
    const sizeY = parse(
      'sizeY',
      MECHANICS_CONFIG.sandbox.objectScaleMin,
      MECHANICS_CONFIG.sandbox.objectScaleMax,
    );
    const sizeZ = parse(
      'sizeZ',
      MECHANICS_CONFIG.sandbox.objectScaleMin,
      MECHANICS_CONFIG.sandbox.objectScaleMax,
    );
    const posX = parse('posX', -50, 50);
    const posY = parse('posY', -50, 50);
    const posZ = parse('posZ', -50, 50);
    const rotZ = parse('rotZ', -720, 720);
    const vx = parse('vx', -SIM_CONFIG.ranges.speed, SIM_CONFIG.ranges.speed);
    const vy = parse('vy', -SIM_CONFIG.ranges.speed, SIM_CONFIG.ranges.speed);
    const vz = parse('vz', -SIM_CONFIG.ranges.speed, SIM_CONFIG.ranges.speed);
    const gravityY = parse(
      'gravityY',
      -MECHANICS_CONFIG.solver.gravityMax,
      MECHANICS_CONFIG.solver.gravityMax,
    );
    if (
      mass === null ||
      speedVal === null ||
      density === null ||
      friction === null ||
      restitution === null ||
      linearDamping === null ||
      angularDamping === null ||
      sizeX === null ||
      sizeY === null ||
      sizeZ === null ||
      posX === null ||
      posY === null ||
      posZ === null ||
      rotZ === null ||
      vx === null ||
      vy === null ||
      vz === null ||
      gravityY === null
    )
      return;

    const commands: SimCommand[] = [];
    const resolvedOld = materialForEntity(entity);
    const oldPreset =
      typeof entity.material === 'string' ? (entity.material as MaterialPresetId) : null;
    const selectedMaterialKey = fieldValues.material;
    const materialChanged =
      selectedMaterialKey !== 'custom' &&
      selectedMaterialKey !== (oldPreset ?? 'custom') &&
      (MATERIAL_PRESET_IDS as readonly string[]).includes(selectedMaterialKey);
    if (materialChanged) {
      const presetId = selectedMaterialKey as MaterialPresetId;
      const paired = materialVisual(presetId);
      const decoupled =
        fieldValues.visualMaterial !== paired.materialId ||
        fieldValues.color.toLowerCase() !== paired.color.toLowerCase();
      commands.push({
        type: 'setMaterial',
        entityId: entity.id,
        material: presetId,
        appearance: decoupled
          ? { materialId: fieldValues.visualMaterial, color: fieldValues.color }
          : { materialId: paired.materialId, color: paired.color },
      });
    } else if (
      fieldValues.visualMaterial !== entity.appearance.materialId ||
      fieldValues.color.toLowerCase() !== entity.appearance.color.toLowerCase()
    ) {
      commands.push({
        type: 'setAppearance',
        entityId: entity.id,
        materialId: fieldValues.visualMaterial,
        color: fieldValues.color,
      });
    }
    if (Math.abs(density - resolvedOld.density) > 1e-4)
      commands.push({ type: 'setParam', entityId: entity.id, key: 'density', value: density });
    if (Math.abs(friction - resolvedOld.friction) > 1e-4)
      commands.push({ type: 'setParam', entityId: entity.id, key: 'friction', value: friction });
    if (Math.abs(restitution - resolvedOld.restitution) > 1e-4)
      commands.push({
        type: 'setParam',
        entityId: entity.id,
        key: 'restitution',
        value: restitution,
      });
    const body = latestDiagnosticsRef.current?.bodies.find((item) => item.entityId === entity.id);
    const oldMass = entity.params.mass ?? body?.mass ?? mass;
    if (Math.abs(mass - oldMass) > 1e-4)
      commands.push({ type: 'setParam', entityId: entity.id, key: 'mass', value: mass });
    if (
      Math.abs(linearDamping - (entity.linearDamping ?? 0)) > 1e-4 ||
      Math.abs(angularDamping - (entity.angularDamping ?? 0)) > 1e-4
    ) {
      commands.push({ type: 'setBodyOptions', entityId: entity.id, linearDamping, angularDamping });
    }
    if (
      fieldValues.ccd !== (entity.ccd === true ? 'true' : entity.ccd === false ? 'false' : 'auto')
    ) {
      commands.push({
        type: 'setBodyOptions',
        entityId: entity.id,
        ccd: fieldValues.ccd === 'true' ? true : fieldValues.ccd === 'false' ? false : 'auto',
      });
    }
    const sizeChanged =
      Math.abs(sizeX - entity.appearance.size[0]) > 1e-4 ||
      Math.abs(sizeY - entity.appearance.size[1]) > 1e-4 ||
      Math.abs(sizeZ - entity.appearance.size[2]) > 1e-4;
    if (sizeChanged)
      commands.push({ type: 'resizeEntity', id: entity.id, size: [sizeX, sizeY, sizeZ] });
    const posChanged =
      Math.abs(posX - entity.position[0]) > 1e-4 ||
      Math.abs(posY - entity.position[1]) > 1e-4 ||
      Math.abs(posZ - entity.position[2]) > 1e-4;
    if (posChanged)
      commands.push({ type: 'moveEntity', id: entity.id, position: [posX, posY, posZ] });
    const oldRot = dominantRotationZ(entity.orientation ?? [0, 0, 0, 1]);
    if (Math.abs(rotZ - oldRot) > 1e-3) {
      commands.push({
        type: 'rotateEntity',
        id: entity.id,
        orientation: quatZ((rotZ * Math.PI) / 180),
      });
    }
    const velocityChanged =
      Math.abs(vx - entity.velocity[0]) > 1e-4 ||
      Math.abs(vy - entity.velocity[1]) > 1e-4 ||
      Math.abs(vz - entity.velocity[2]) > 1e-4;
    const oldSpeed = Math.hypot(entity.velocity[0], entity.velocity[1], entity.velocity[2]);
    let nextVelocity: Vec3 | null = null;
    if (advancedOpen && velocityChanged) nextVelocity = [vx, vy, vz];
    else if (Math.abs(speedVal - oldSpeed) > 1e-4) {
      const dir: Vec3 =
        oldSpeed > 1e-6
          ? [
              entity.velocity[0] / oldSpeed,
              entity.velocity[1] / oldSpeed,
              entity.velocity[2] / oldSpeed,
            ]
          : [1, 0, 0];
      nextVelocity = [dir[0] * speedVal, dir[1] * speedVal, dir[2] * speedVal];
    }
    if (nextVelocity) commands.push({ type: 'moveEntity', id: entity.id, velocity: nextVelocity });
    if (advancedOpen) {
      const env = docRef.current.environment;
      const dtHz = Number(fieldValues.dtHz);
      if ((dtHz === 60 || dtHz === 120 || dtHz === 240) && dtHz !== env.dtHz) {
        commands.push({ type: 'setEnvironment', patch: { dtHz } });
      }
      const preset = fieldValues.gravityPreset;
      let nextGravityY = env.gravity[1];
      if (preset in GRAVITY_PRESETS) nextGravityY = -GRAVITY_PRESETS[preset as GravityPresetId];
      else nextGravityY = gravityY;
      if (Math.abs(nextGravityY - env.gravity[1]) > 1e-3) {
        commands.push({
          type: 'setEnvironment',
          patch: { gravity: [env.gravity[0], nextGravityY, env.gravity[2]] },
        });
      }
    }
    if (commands.length === 0) {
      setFieldError(null);
      return;
    }
    if (!executeCommands(commands)) return;
    setFieldError(null);
    if (clamped) pushToast('mech.toast.clamped');
    refreshFields();
  }

  function saveScene(): void {
    const doc = docRef.current;
    downloadText(
      `${doc.name.replace(/\s+/g, '-').toLowerCase()}.physia.json`,
      exportSceneJson(doc),
      'application/json',
    );
    pushToast('sim.actions.saved');
  }

  async function loadSceneFile(file: File | undefined): Promise<void> {
    if (!file) return;
    const text = await file.text();
    const result = importSceneJson(text);
    if (!result.ok || !result.doc) {
      const key = (result.errors[0]?.messageKey ?? 'sim.error.corruptFile') as TranslationKey;
      pushToast('sim.actions.loadFailed', { reason: tRef.current(key) });
      return;
    }
    templateRef.current = null;
    setOverviewOpen(false);
    applyScene(result.doc, { experimentId: null, params: {}, selectedId: null });
    pushToast('sim.actions.loaded');
    if (result.warnings.length > 0) pushToast(result.warnings[0]?.messageKey as TranslationKey);
  }

  function exportMissions(): void {
    downloadText(
      'physia-missions.json',
      exportMissionProgressJson(progressRef.current),
      'application/json',
    );
    pushToast('mech.toast.exported');
  }

  async function importMissions(file: File | undefined): Promise<void> {
    if (!file) return;
    const text = await file.text();
    const parsed = importMissionProgressJson(text);
    if (!parsed.ok) {
      pushToast('mech.toast.importFailed');
      return;
    }
    importProgress(parsed.progress);
    pushToast('mech.toast.imported');
  }

  const activeExperiment = activeExperimentId ? experimentById(activeExperimentId) : null;
  const measurements = ui.measurements;
  const checkViews: CheckView[] = activeExperiment
    ? activeExperiment.checks.map((check) => ({
        check,
        result: formulaResult(check, expParams, measurements?.values ?? {}) as FormulaCheckResult,
      }))
    : [];
  const currentStep = activeExperiment?.steps[stepIndex];
  const stepDone = currentStep
    ? skippedSteps.includes(stepIndex) ||
      ((currentStep.minTimeSec === undefined || uiTime >= currentStep.minTimeSec) &&
        (currentStep.passCheckId === undefined ||
          ui.passedChecks.includes(currentStep.passCheckId)))
    : true;
  const stepsDone = activeExperiment
    ? activeExperiment.steps.map(
        (step, index) =>
          skippedSteps.includes(index) ||
          index < stepIndex ||
          ((step.minTimeSec === undefined || uiTime >= step.minTimeSec) &&
            (step.passCheckId === undefined || ui.passedChecks.includes(step.passCheckId))),
      )
    : [];
  const selectedEntity = docState.entities.find((entity) => entity.id === selectedId) ?? null;
  const selectedDiagnostics =
    ui.diagnostics?.bodies.find((body) => body.entityId === selectedId) ?? null;
  const selectedVelocity: readonly [number, number, number] = selectedId
    ? (ui.velocities.get(selectedId) ?? [0, 0, 0])
    : [0, 0, 0];
  const selectedAcceleration: readonly [number, number, number] = selectedId
    ? (ui.accelerations.get(selectedId) ?? [0, 0, 0])
    : [0, 0, 0];
  const selectedMass = selectedDiagnostics?.mass ?? 1;
  const selectedForces = ui.forces;
  const energy = computeEnergy(docState, ui.transforms, ui.diagnostics, {
    startEnergy: initialEnergyRef.current,
  });
  const missionRuntimeMap = new Map(
    ui.missionRuntime.map((item) => [
      item.id,
      { completion: item.progress, heldSec: item.heldSec, holdRequiredSec: item.holdRequiredSec },
    ]),
  );
  const missionsDone = Object.values(missionProgress).filter((entry) => entry.completed).length;
  const massList = (ui.diagnostics?.bodies ?? [])
    .filter((body) => body.bodyType === 'dynamic')
    .map((body) => body.mass)
    .filter((mass) => Number.isFinite(mass) && mass > 0);
  const massRatioWarn =
    massList.length > 1 &&
    Math.max(...massList) / Math.max(1e-6, Math.min(...massList)) >
      MECHANICS_CONFIG.solver.maxMassRatioWarn;
  const heavyScene = docState.entities.length >= MECHANICS_CONFIG.solver.warnBodies;
  const tunnelingSuspects = ui.diagnostics?.tunnelingSuspects ?? [];
  const iterations = MECHANICS_CONFIG.solver.iterationsByTier[tierRef.current] ?? 4;
  const substeps = MECHANICS_CONFIG.solver.substepsByHz[docState.environment.dtHz] ?? 1;
  const showSlow = droppedMs > 0;
  const solverInfo = t('mech.inspector.solverInfo', {
    hz: number(docState.environment.dtHz),
    sub: number(substeps),
    iters: number(iterations),
  });
  const toolLabelKey = TOOL_LABELS[tool];
  const toolTipKey = TOOL_TIPS[tool];
  const arrowColors = settings.colorBlindPalette
    ? MECHANICS_CONFIG.presentation.arrowColors.colorBlind
    : MECHANICS_CONFIG.presentation.arrowColors;
  const guidance = activeExperiment
    ? localized(activeExperiment.title, language)
    : templateRef.current
      ? t(
          templateRef.current === 'tower'
            ? 'mech.template.tower'
            : templateRef.current === 'chain'
              ? 'mech.template.chain'
              : 'mech.template.pendulumRow',
        )
      : t('mech.scene.starter');

  return (
    <div
      ref={stageRef}
      className={`lab-stage mech-stage${overviewOpen ? ' mech-stage--overview' : ''}`}
      data-testid="mech-stage"
      data-experiment={activeExperimentId ?? 'sandbox'}
      data-tool={tool}
      tabIndex={0}
      role="application"
      aria-label={t('mech.lab')}
      onKeyDown={stageKeyDown}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      onWheel={onWheel}
      onContextMenu={(event) => event.preventDefault()}
    >
      <canvas ref={canvasRef} className="lab-canvas" data-testid="lab-canvas" aria-hidden="true" />

      {ready && handleRef.current ? (
        <Overlays
          handle={handleRef.current}
          doc={docState}
          transforms={ui.transforms}
          velocities={ui.velocities}
          accelerations={ui.accelerations}
          diagnostics={ui.diagnostics}
          selectedId={selectedId}
          vectorsEnabled={vectorsEnabled}
          fbdEnabled={fbdEnabled}
          colorBlindPalette={settings.colorBlindPalette}
          reducedMotion={reducedMotion}
          forces={selectedForces}
          ghost={ghost}
          pushArrow={pushArrow}
          grabTether={grabTether}
          particles={particles}
          flash={flash}
          uiTick={ui.tick}
          measurements={measurements}
        />
      ) : null}

      <div className="lab-badge glass sim-badge mech-badge" data-testid="mech-badge">
        <span>{t('mech.lab')}</span>
        <span className="sim-badge__sep" aria-hidden="true" />
        <span>{guidance}</span>
        <span className="sim-badge__sep" aria-hidden="true" />
        <span className="sim-badge__honest">{t('mech.badge.honest')}</span>
        {!screenshot.active ? (
          <button
            type="button"
            className="sim-chip-btn mech-gravity-entry"
            data-testid="mech-open-experiments"
            onClick={() => setOverviewOpen(true)}
          >
            {t('mech.tool.experiments')}
          </button>
        ) : null}
        {!screenshot.active ? (
          <button
            type="button"
            className="sim-chip-btn mech-gravity-entry"
            data-testid="open-gravity-lab"
            onClick={() => {
              const params = new URLSearchParams(window.location.search);
              params.set('lab', 'gravity');
              window.location.href = `${window.location.pathname}?${params.toString()}${window.location.hash || '#/play'}`;
            }}
          >
            {t('mech.lab.gravity')}
          </button>
        ) : null}
        {!screenshot.active ? (
          <button
            type="button"
            className="sim-chip-btn mech-gravity-entry"
            data-testid="open-fluids-lab"
            onClick={() => {
              const params = new URLSearchParams(window.location.search);
              params.set('lab', 'fluids');
              window.location.href = `${window.location.pathname}?${params.toString()}${window.location.hash || '#/play'}`;
            }}
          >
            {t('mech.lab.fluids')}
          </button>
        ) : null}
        {!screenshot.active ? (
          <button
            type="button"
            className="sim-chip-btn mech-gravity-entry"
            data-testid="open-thermo-lab"
            onClick={() => {
              const params = new URLSearchParams(window.location.search);
              params.set('lab', 'thermo');
              window.location.href = `${window.location.pathname}?${params.toString()}${window.location.hash || '#/play'}`;
            }}
          >
            {t('mech.lab.thermo')}
          </button>
        ) : null}
        {!screenshot.active ? (
          <button
            type="button"
            className="sim-chip-btn mech-gravity-entry"
            data-testid="open-electricity-lab"
            onClick={() => {
              const params = new URLSearchParams(window.location.search);
              params.set('lab', 'electricity');
              window.location.href = `${window.location.pathname}?${params.toString()}${window.location.hash || '#/play'}`;
            }}
          >
            {t('mech.lab.electricity')}
          </button>
        ) : null}
        {!screenshot.active ? (
          <button
            type="button"
            className="sim-chip-btn mech-gravity-entry"
            data-testid="open-rq-lab"
            onClick={() => {
              const params = new URLSearchParams(window.location.search);
              params.set('lab', 'rq');
              window.location.href = `${window.location.pathname}?${params.toString()}${window.location.hash || '#/play'}`;
            }}
          >
            {t('mech.lab.rq')}
          </button>
        ) : null}
        {!screenshot.active ? (
          <button
            type="button"
            className="sim-chip-btn mech-gravity-entry"
            data-testid="open-waves-lab"
            onClick={() => {
              const params = new URLSearchParams(window.location.search);
              params.set('lab', 'waves');
              window.location.href = `${window.location.pathname}?${params.toString()}${window.location.hash || '#/play'}`;
            }}
          >
            {t('mech.lab.waves')}
          </button>
        ) : null}
      </div>

      {wasmLoading && !screenshot.active ? (
        <div className="lab-overlay glass" role="status" data-testid="mech-wasm-loading">
          {t('mech.wasm.loading')}
        </div>
      ) : null}

      {wasmError ? (
        <div className="lab-error glass" role="alert" data-testid="mech-wasm-error">
          <h2 className="lab-error__title">{t('mech.wasm.failedTitle')}</h2>
          <p className="lab-error__body">{t('mech.wasm.failedBody')}</p>
          <Button
            variant="primary"
            icon={<IconRefresh size={18} />}
            onClick={() => setRetryToken((value) => value + 1)}
          >
            {t('mech.wasm.retry')}
          </Button>
        </div>
      ) : null}

      {!hasState && !wasmError && !wasmLoading && !screenshot.active ? (
        <div className="lab-overlay glass" role="status">
          {t('render.loading')}
        </div>
      ) : null}

      {overviewOpen ? (
        <ExperimentsOverview
          experiments={EXPERIMENTS}
          missionsDone={missionsDone}
          missionsTotal={MISSIONS.length}
          variant={mode === 'build' ? 'build' : 'learn'}
          onSelectExperiment={selectExperiment}
          onSelectTemplate={(id) => selectTemplate(id)}
          onStartSandbox={startSandbox}
          onClose={mode === 'play' ? () => setOverviewOpen(false) : undefined}
        />
      ) : null}

      {activeExperiment && !overviewOpen ? (
        <ExperimentCard
          key={activeExperiment.id}
          experiment={activeExperiment}
          params={expParams}
          measurements={measurements}
          checks={checkViews}
          stepIndex={stepIndex}
          stepDone={stepDone}
          stepsDone={stepsDone}
          collapsed={cardCollapsed}
          onToggleCollapse={() => setCardCollapsed((value) => !value)}
          onStepChange={(index) => setStepIndex(index)}
          onParamChange={onParamChange}
          onBack={backToExperiments}
          onReset={requestReset}
          onSkip={() => {
            setSkippedSteps((prev) => [...new Set([...prev, stepIndex])]);
            if (stepIndex < activeExperiment.steps.length - 1) setStepIndex(stepIndex + 1);
          }}
        />
      ) : null}

      {!overviewOpen ? (
        <EnergyPanel
          energy={energy}
          shifted={Boolean(activeExperiment && !overviewOpen)}
          selectedId={selectedId}
          selectedName={selectedEntity?.name ?? null}
          colorBlindPalette={settings.colorBlindPalette}
        />
      ) : null}

      <aside
        className="sim-inspector mech-inspector glass"
        data-testid="mech-inspector"
        aria-label={t('sim.inspector.title')}
      >
        <header className="mech-inspector__header">
          <h2 className="sim-panel__title">{t('sim.inspector.title')}</h2>
          <div className="mech-inspector__quick">
            <Tooltip content={t('mech.action.duplicateTooltip')}>
              <button
                type="button"
                className="sim-chip-btn"
                data-testid="mech-undo"
                onClick={undo}
                aria-label={t('mech.action.undo')}
                title={t('mech.action.undo')}
              >
                ↶
              </button>
            </Tooltip>
            <button
              type="button"
              className="sim-chip-btn"
              data-testid="mech-redo"
              onClick={redo}
              aria-label={t('mech.action.redo')}
              title={t('mech.action.redo')}
            >
              ↷
            </button>
            <button
              type="button"
              className="sim-chip-btn"
              data-testid="mech-reset"
              onClick={requestReset}
              aria-label={t('mech.action.reset')}
              title={t('mech.action.reset')}
            >
              <IconRefresh size={14} />
            </button>
          </div>
        </header>

        <button
          type="button"
          className="mech-mission-btn glass"
          data-testid="mech-mission-button"
          onClick={() => setMissionOpen(true)}
        >
          {t('mech.mission.open', { done: number(missionsDone), total: number(MISSIONS.length) })}
        </button>

        <label className="sim-field">
          <span className="field-label">{t('sim.inspector.entity')}</span>
          <select
            className="select"
            value={selectedId ?? ''}
            onChange={(event) => selectEntity(event.target.value || null)}
          >
            <option value="">—</option>
            {docState.entities.map((entity) => (
              <option key={entity.id} value={entity.id}>
                {entity.name}
              </option>
            ))}
          </select>
        </label>

        {selectedEntity ? (
          <>
            <div className="mech-badges">
              <span className="mech-pass-badge">
                {t(`mech.bodyType.${selectedEntity.bodyType ?? 'dynamic'}` as TranslationKey)}
              </span>
              {selectedDiagnostics ? (
                <>
                  <span className="mech-pass-badge">
                    {selectedDiagnostics.sleeping
                      ? t('mech.state.sleeping')
                      : t('mech.state.awake')}
                  </span>
                  {selectedDiagnostics.ccd ? (
                    <span className="mech-pass-badge">{t('mech.state.ccd')}</span>
                  ) : null}
                </>
              ) : null}
              {frozenIds.includes(selectedEntity.id) ? (
                <span className="mech-pass-badge mech-pass-badge--fail">
                  {t('mech.state.frozen')}
                </span>
              ) : null}
            </div>

            <div className="mech-fields-grid">
              <label className="sim-field">
                <span className="field-label">{t('mech.field.material')}</span>
                <select
                  className="select"
                  data-testid="mech-field-material"
                  value={fieldValues.material}
                  onChange={(event) =>
                    setFieldValues((v) => ({ ...v, material: event.target.value }))
                  }
                >
                  {fieldValues.material === 'custom' ? (
                    <option value="custom">{t('mech.material.custom')}</option>
                  ) : null}
                  {MATERIAL_PRESET_IDS.map((id) => (
                    <option key={id} value={id}>
                      {t(`mech.material.${id}` as TranslationKey)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="sim-field">
                <span className="field-label">{t('mech.field.mass')}</span>
                <input
                  className="input num"
                  type="number"
                  step="0.1"
                  data-testid="mech-field-mass"
                  value={fieldValues.mass}
                  onChange={(event) => setFieldValues((v) => ({ ...v, mass: event.target.value }))}
                />
              </label>
              <label className="sim-field">
                <span className="field-label">{t('mech.field.speed')}</span>
                <input
                  className="input num"
                  type="number"
                  step="0.5"
                  value={fieldValues.speed}
                  onChange={(event) => setFieldValues((v) => ({ ...v, speed: event.target.value }))}
                />
              </label>
            </div>

            <button
              type="button"
              className="sim-advanced-toggle"
              aria-expanded={advancedOpen}
              onClick={() => setAdvancedOpen((value) => !value)}
            >
              {t('sim.inspector.advanced')}
            </button>

            {advancedOpen ? (
              <div className="sim-advanced">
                <div className="mech-fields-grid">
                  <label className="sim-field">
                    <span className="field-label">{t('mech.field.density')}</span>
                    <input
                      className="input num"
                      type="number"
                      step="10"
                      value={fieldValues.density}
                      onChange={(event) =>
                        setFieldValues((v) => ({ ...v, density: event.target.value }))
                      }
                    />
                  </label>
                  <label className="sim-field">
                    <span className="field-label">{t('mech.field.friction')}</span>
                    <input
                      className="input num"
                      type="number"
                      step="0.05"
                      value={fieldValues.friction}
                      onChange={(event) =>
                        setFieldValues((v) => ({ ...v, friction: event.target.value }))
                      }
                    />
                  </label>
                  <label className="sim-field">
                    <span className="field-label">{t('mech.field.restitution')}</span>
                    <input
                      className="input num"
                      type="number"
                      step="0.05"
                      value={fieldValues.restitution}
                      onChange={(event) =>
                        setFieldValues((v) => ({ ...v, restitution: event.target.value }))
                      }
                    />
                  </label>
                  <label className="sim-field">
                    <span className="field-label">{t('mech.field.linearDamping')}</span>
                    <input
                      className="input num"
                      type="number"
                      step="0.1"
                      value={fieldValues.linearDamping}
                      onChange={(event) =>
                        setFieldValues((v) => ({ ...v, linearDamping: event.target.value }))
                      }
                    />
                  </label>
                  <label className="sim-field">
                    <span className="field-label">{t('mech.field.angularDamping')}</span>
                    <input
                      className="input num"
                      type="number"
                      step="0.1"
                      value={fieldValues.angularDamping}
                      onChange={(event) =>
                        setFieldValues((v) => ({ ...v, angularDamping: event.target.value }))
                      }
                    />
                  </label>
                  <label className="sim-field">
                    <span className="field-label">{t('mech.field.ccd')}</span>
                    <select
                      className="select"
                      value={fieldValues.ccd}
                      onChange={(event) =>
                        setFieldValues((v) => ({ ...v, ccd: event.target.value }))
                      }
                    >
                      <option value="auto">{t('mech.ccd.auto')}</option>
                      <option value="true">{t('mech.ccd.on')}</option>
                      <option value="false">{t('mech.ccd.off')}</option>
                    </select>
                  </label>
                  <label className="sim-field">
                    <span className="field-label">{t('mech.field.material')}</span>
                    <select
                      className="select"
                      value={fieldValues.visualMaterial}
                      onChange={(event) =>
                        setFieldValues((v) => ({ ...v, visualMaterial: event.target.value }))
                      }
                    >
                      {[
                        'glossy',
                        'matte',
                        'metal',
                        'glass',
                        'emissive',
                        'rubber',
                        'wood',
                        'ice',
                      ].map((id) => (
                        <option key={id} value={id}>
                          {id}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="sim-field">
                    <span className="field-label">{t('mech.field.color')}</span>
                    <input
                      className="input mech-color-input"
                      type="color"
                      value={fieldValues.color}
                      onChange={(event) =>
                        setFieldValues((v) => ({ ...v, color: event.target.value }))
                      }
                    />
                  </label>
                  <label className="sim-field">
                    <span className="field-label">{t('mech.field.sizeX')}</span>
                    <input
                      className="input num"
                      type="number"
                      step="0.1"
                      value={fieldValues.sizeX}
                      onChange={(event) =>
                        setFieldValues((v) => ({ ...v, sizeX: event.target.value }))
                      }
                    />
                  </label>
                  <label className="sim-field">
                    <span className="field-label">{t('mech.field.sizeY')}</span>
                    <input
                      className="input num"
                      type="number"
                      step="0.1"
                      value={fieldValues.sizeY}
                      onChange={(event) =>
                        setFieldValues((v) => ({ ...v, sizeY: event.target.value }))
                      }
                    />
                  </label>
                  <label className="sim-field">
                    <span className="field-label">{t('mech.field.sizeZ')}</span>
                    <input
                      className="input num"
                      type="number"
                      step="0.1"
                      value={fieldValues.sizeZ}
                      onChange={(event) =>
                        setFieldValues((v) => ({ ...v, sizeZ: event.target.value }))
                      }
                    />
                  </label>
                  <label className="sim-field">
                    <span className="field-label">{t('mech.field.positionX')}</span>
                    <input
                      className="input num"
                      type="number"
                      step="0.1"
                      value={fieldValues.posX}
                      onChange={(event) =>
                        setFieldValues((v) => ({ ...v, posX: event.target.value }))
                      }
                    />
                  </label>
                  <label className="sim-field">
                    <span className="field-label">{t('mech.field.positionY')}</span>
                    <input
                      className="input num"
                      type="number"
                      step="0.1"
                      value={fieldValues.posY}
                      onChange={(event) =>
                        setFieldValues((v) => ({ ...v, posY: event.target.value }))
                      }
                    />
                  </label>
                  <label className="sim-field">
                    <span className="field-label">{t('mech.field.positionZ')}</span>
                    <input
                      className="input num"
                      type="number"
                      step="0.1"
                      value={fieldValues.posZ}
                      onChange={(event) =>
                        setFieldValues((v) => ({ ...v, posZ: event.target.value }))
                      }
                    />
                  </label>
                  <label className="sim-field">
                    <span className="field-label">{t('mech.field.rotationZ')}</span>
                    <input
                      className="input num"
                      type="number"
                      step="15"
                      value={fieldValues.rotZ}
                      onChange={(event) =>
                        setFieldValues((v) => ({ ...v, rotZ: event.target.value }))
                      }
                    />
                  </label>
                  <label className="sim-field">
                    <span className="field-label">{t('mech.field.vx')}</span>
                    <input
                      className="input num"
                      type="number"
                      step="0.5"
                      value={fieldValues.vx}
                      onChange={(event) =>
                        setFieldValues((v) => ({ ...v, vx: event.target.value }))
                      }
                    />
                  </label>
                  <label className="sim-field">
                    <span className="field-label">{t('mech.field.vy')}</span>
                    <input
                      className="input num"
                      type="number"
                      step="0.5"
                      value={fieldValues.vy}
                      onChange={(event) =>
                        setFieldValues((v) => ({ ...v, vy: event.target.value }))
                      }
                    />
                  </label>
                  <label className="sim-field">
                    <span className="field-label">{t('mech.field.vz')}</span>
                    <input
                      className="input num"
                      type="number"
                      step="0.5"
                      value={fieldValues.vz}
                      onChange={(event) =>
                        setFieldValues((v) => ({ ...v, vz: event.target.value }))
                      }
                    />
                  </label>
                  <label className="sim-field">
                    <span className="field-label">{t('mech.field.gravity')}</span>
                    <select
                      className="select"
                      value={fieldValues.gravityPreset}
                      onChange={(event) =>
                        setFieldValues((v) => ({ ...v, gravityPreset: event.target.value }))
                      }
                    >
                      <option value="earth">{t('mech.gravity.earth')}</option>
                      <option value="moon">{t('mech.gravity.moon')}</option>
                      <option value="mars">{t('mech.gravity.mars')}</option>
                      <option value="jupiter">{t('mech.gravity.jupiter')}</option>
                      <option value="zero">{t('mech.gravity.zero')}</option>
                      <option value="custom">{t('mech.gravity.custom')}</option>
                    </select>
                  </label>
                  <label className="sim-field">
                    <span className="field-label">{t('mech.field.gravityY')}</span>
                    <input
                      className="input num"
                      type="number"
                      step="0.1"
                      value={fieldValues.gravityY}
                      onChange={(event) =>
                        setFieldValues((v) => ({ ...v, gravityY: event.target.value }))
                      }
                    />
                  </label>
                  <label className="sim-field">
                    <span className="field-label">{t('sim.field.dtHz')}</span>
                    <select
                      className="select"
                      value={fieldValues.dtHz}
                      onChange={(event) =>
                        setFieldValues((v) => ({ ...v, dtHz: event.target.value }))
                      }
                    >
                      {SIM_CONFIG.dtOptions.map((hz) => (
                        <option key={hz} value={hz}>
                          {hz}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <p className="field-description">{solverInfo}</p>
                <p className="field-description">{t('mech.material.note')}</p>
                <p className="field-description">{t('mech.debug.determinism')}</p>
              </div>
            ) : null}

            {fieldError ? (
              <p className="sim-field-error" role="alert">
                {fieldError}
              </p>
            ) : null}
            {massRatioWarn ? (
              <p className="sim-field-error">{t('mech.state.massRatioWarn')}</p>
            ) : null}
            {heavyScene ? (
              <p className="sim-field-error">
                {t('mech.state.heavyScene', { count: number(docState.entities.length) })}
              </p>
            ) : null}
            {tunnelingSuspects.length > 0 ? (
              <p className="sim-field-error" data-testid="mech-tunneling">
                {t('mech.state.tunneling', { count: number(tunnelingSuspects.length) })}
              </p>
            ) : null}

            <div className="sim-actions">
              <Button variant="primary" onClick={applyFields}>
                {t('sim.inspector.apply')}
              </Button>
              <Tooltip content={t('mech.action.freezeTooltip')}>
                <Button variant="secondary" onClick={toggleFreeze}>
                  {frozenIds.includes(selectedEntity.id)
                    ? t('mech.action.unfreeze')
                    : t('mech.action.freeze')}
                </Button>
              </Tooltip>
              <Button
                variant="secondary"
                tooltip={t('mech.action.duplicateTooltip')}
                onClick={duplicateSelected}
              >
                {t('mech.action.duplicate')}
              </Button>
              <Button
                variant="danger"
                tooltip={t('mech.action.deleteTooltip')}
                onClick={deleteSelected}
              >
                {t('mech.action.delete')}
              </Button>
              <Button variant="secondary" onClick={() => setImpulseOpen(true)}>
                {t('mech.action.impulse')}
              </Button>
            </div>

            <div className="mech-toggle-row">
              <button
                type="button"
                className="sim-vector-toggle"
                aria-pressed={vectorsEnabled}
                onClick={() => setVectorsEnabled((value) => !value)}
              >
                {t('mech.overlay.vectors')}
              </button>
              <button
                type="button"
                className="sim-vector-toggle"
                data-testid="mech-fbd-toggle"
                aria-pressed={fbdEnabled}
                onClick={() => setFbdEnabled((value) => !value)}
              >
                {t('mech.overlay.fbd')}
              </button>
            </div>
            {fbdEnabled ? (
              <p className="field-description" data-testid="mech-fbd-note">
                {selectedDiagnostics?.bodyType === 'dynamic'
                  ? t('mech.overlay.fbdNote')
                  : t('mech.overlay.fbdEmpty')}
              </p>
            ) : null}
            <table
              className="mech-components num"
              data-testid="mech-components"
              aria-label={t('mech.overlay.components')}
            >
              <tbody>
                <tr>
                  <th scope="row">{t('mech.overlay.velocity')}</th>
                  <td>
                    {number(selectedVelocity[0], { maximumFractionDigits: 2 })},{' '}
                    {number(selectedVelocity[1], { maximumFractionDigits: 2 })},{' '}
                    {number(selectedVelocity[2], { maximumFractionDigits: 2 })} m/s
                  </td>
                </tr>
                <tr>
                  <th scope="row">{t('mech.overlay.acceleration')}</th>
                  <td>
                    {number(selectedAcceleration[0], { maximumFractionDigits: 2 })},{' '}
                    {number(selectedAcceleration[1], { maximumFractionDigits: 2 })},{' '}
                    {number(selectedAcceleration[2], { maximumFractionDigits: 2 })} m/s²
                  </td>
                </tr>
                <tr>
                  <th scope="row">{t('mech.overlay.netForce')}</th>
                  <td>
                    {number(selectedMass * selectedAcceleration[0], { maximumFractionDigits: 1 })},{' '}
                    {number(selectedMass * selectedAcceleration[1], { maximumFractionDigits: 1 })},{' '}
                    {number(selectedMass * selectedAcceleration[2], { maximumFractionDigits: 1 })} N
                  </td>
                </tr>
              </tbody>
            </table>
          </>
        ) : (
          <p className="field-description" data-testid="mech-no-selection">
            {t('mech.inspector.noSelection')}
          </p>
        )}

        <div className="sim-actions sim-actions--files">
          <Button variant="secondary" onClick={saveScene}>
            {t('sim.actions.save')}
          </Button>
          <Button variant="secondary" onClick={() => fileRef.current?.click()}>
            {t('sim.actions.load')}
          </Button>
          <input
            ref={fileRef}
            type="file"
            accept=".json,.physia.json,application/json"
            className="sr-only"
            onChange={(event) => void loadSceneFile(event.target.files?.[0])}
          />
        </div>
        <p className="field-description num">{solverInfo}</p>
      </aside>

      {(vectorsEnabled || fbdEnabled) && !overviewOpen ? (
        <div className="mech-legend glass" data-testid="mech-legend">
          {vectorsEnabled ? (
            <>
              <span className="sim-legend-item">
                <span
                  className="sim-legend-swatch"
                  style={{ background: arrowColors.velocity }}
                  aria-hidden="true"
                />
                {t('mech.overlay.velocity')}
              </span>
              <span className="sim-legend-item">
                <span
                  className="sim-legend-swatch"
                  style={{ background: arrowColors.acceleration }}
                  aria-hidden="true"
                />
                {t('mech.overlay.acceleration')}
              </span>
              <span className="sim-legend-item">
                <span
                  className="sim-legend-swatch"
                  style={{ background: arrowColors.force }}
                  aria-hidden="true"
                />
                {t('mech.overlay.netForce')}
              </span>
            </>
          ) : null}
          {fbdEnabled ? (
            <>
              <span className="sim-legend-item">
                <span
                  className="sim-legend-swatch"
                  style={{ background: MECHANICS_CONFIG.presentation.arrowColors.force }}
                  aria-hidden="true"
                />
                {t('mech.overlay.gravity')}
              </span>
              <span className="sim-legend-item">
                <span
                  className="sim-legend-swatch"
                  style={{ background: '#3B82F6' }}
                  aria-hidden="true"
                />
                {t('mech.overlay.normal')}
              </span>
              <span className="sim-legend-item">
                <span
                  className="sim-legend-swatch"
                  style={{ background: '#F59E0B' }}
                  aria-hidden="true"
                />
                {t('mech.overlay.friction')}
              </span>
            </>
          ) : null}
          <span className="sim-legend-scale">{t('mech.overlay.arrowOverflow')}</span>
        </div>
      ) : null}

      <section
        className={`time-cluster mech-time-cluster glass${paused ? ' time-cluster--paused' : ''}`}
        aria-label={t('sim.time.label')}
        data-testid="time-cluster"
      >
        <div className="time-cluster__row">
          <Tooltip content={t('sim.time.rewind')}>
            <button
              type="button"
              className="icon-btn"
              aria-label={t('sim.time.rewind')}
              onClick={rewind}
            >
              <IconRefresh size={18} />
            </button>
          </Tooltip>
          <Tooltip content={paused ? t('sim.time.play') : t('sim.time.pause')}>
            <button
              type="button"
              className="icon-btn icon-btn--primary"
              aria-label={paused ? t('sim.time.play') : t('sim.time.pause')}
              data-testid="mech-play-pause"
              onClick={togglePause}
            >
              {paused ? (
                <IconPlay size={20} />
              ) : (
                <span className="pause-glyph" aria-hidden="true" />
              )}
            </button>
          </Tooltip>
          <Tooltip content={t('sim.time.step')}>
            <button
              type="button"
              className="icon-btn"
              aria-label={t('sim.time.step')}
              data-testid="mech-step"
              onClick={stepOnce}
            >
              <span aria-hidden="true">▸</span>
            </button>
          </Tooltip>
          <div className="segmented" role="radiogroup" aria-label={t('sim.time.speed')}>
            {SIM_CONFIG.timeScales.map((value) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={speed === value}
                className={`segmented__option${speed === value ? ' segmented__option--selected' : ''}`}
                onClick={() => changeSpeed(value)}
              >
                {t('sim.time.speedOption', { speed: String(value) })}
              </button>
            ))}
          </div>
          <output
            className="time-cluster__clock num"
            aria-label={t('sim.time.clock', { time: '0' })}
          >
            {t('sim.time.clock', { time: number(uiTime, { maximumFractionDigits: 2 }) })}
          </output>
        </div>
        <input
          type="range"
          className="time-cluster__timeline"
          aria-label={t('sim.time.slider')}
          min={0}
          max={Math.max(1, uiStep)}
          step={1}
          value={Math.min(uiStep, Math.max(1, uiStep))}
          onChange={(event) => onScrub(Number(event.target.value))}
        />
        <span className="sr-only num" data-testid="mech-hash">
          {uiHash}
        </span>
      </section>

      <div
        className="mech-dock glass"
        data-testid="mech-tool-dock"
        role="toolbar"
        aria-label={t('mech.tools.label')}
      >
        <div className="mech-dock__row">
          {(['grab', 'push', 'ball', 'box', 'ramp', 'spring', 'erase'] as readonly ToolId[]).map(
            (id) => (
              <Tooltip key={id} content={t(TOOL_TIPS[id])}>
                <button
                  type="button"
                  className={`mech-tool-btn${tool === id ? ' mech-tool-btn--active' : ''}`}
                  aria-pressed={tool === id}
                  aria-label={t(TOOL_LABELS[id])}
                  data-tool={id}
                  onClick={() => selectTool(id)}
                >
                  {t(TOOL_LABELS[id])}
                </button>
              </Tooltip>
            ),
          )}
          <button
            type="button"
            className="mech-tool-btn mech-tool-btn--more"
            aria-expanded={advancedTools}
            aria-label={t('mech.tool.advanced')}
            data-testid="mech-more-tools"
            onClick={() => setAdvancedTools((value) => !value)}
          >
            {advancedTools ? '−' : '+'} {t('mech.tool.more')}
          </button>
        </div>
        {advancedTools ? (
          <div className="mech-dock__row mech-dock__row--advanced">
            {(
              ['rope', 'pulley', 'motor', 'conveyor', 'explosive', 'hull'] as readonly ToolId[]
            ).map((id) => (
              <Tooltip key={id} content={t(TOOL_TIPS[id])}>
                <button
                  type="button"
                  className={`mech-tool-btn${tool === id ? ' mech-tool-btn--active' : ''}`}
                  aria-pressed={tool === id}
                  aria-label={t(TOOL_LABELS[id])}
                  data-tool={id}
                  onClick={() => selectTool(id)}
                >
                  {t(TOOL_LABELS[id])}
                </button>
              </Tooltip>
            ))}
          </div>
        ) : null}
        {tool === 'explosive' ? (
          <div className="mech-dock__options">
            <label className="mech-var mech-var--inline">
              <span className="field-label">{t('mech.tool.explosiveRadius')}</span>
              <input
                className="input num"
                type="number"
                min={MECHANICS_CONFIG.explosive.radiusMin}
                max={MECHANICS_CONFIG.explosive.radiusMax}
                step="0.1"
                value={explosiveRadius}
                onChange={(event) => {
                  const value = Number(event.target.value);
                  if (Number.isFinite(value)) {
                    setExplosiveRadius(
                      Math.min(
                        MECHANICS_CONFIG.explosive.radiusMax,
                        Math.max(MECHANICS_CONFIG.explosive.radiusMin, value),
                      ),
                    );
                  }
                }}
              />
            </label>
            <span className="field-description">{t('mech.tool.explosiveNote')}</span>
          </div>
        ) : null}
        {connectionFirst && (tool === 'spring' || tool === 'rope') ? (
          <div className="mech-dock__status" role="status">
            {t('mech.tool.pickSecond')}
          </div>
        ) : null}
        <div className="mech-dock__row mech-dock__row--meta">
          <button
            type="button"
            className="sim-chip-btn"
            aria-pressed={snapEnabled}
            onClick={() => setSnapEnabled((value) => !value)}
          >
            {t('mech.tool.snap')}
          </button>
          <span className="field-description">{t('mech.tool.rotateHint')}</span>
          <span className="field-description">{t('mech.overlay.fbdNote')}</span>
        </div>
      </div>

      {showSlow ? (
        <div className="sim-slowed glass" role="status">
          {t('sim.time.slowed')}
        </div>
      ) : null}

      {celebration ? (
        <div className="mech-celebration glass" role="status" data-testid="mech-celebration">
          {!reducedMotion
            ? Array.from({ length: MECHANICS_CONFIG.missions.confettiParticles }, (_, index) => (
                <span
                  key={`${celebration.key}-${index}`}
                  className="mech-confetti"
                  style={{
                    insetInlineStart: `${8 + ((index * 37) % 84)}%`,
                    animationDelay: `${(index % 6) * 40}ms`,
                    background: ['#F97316', '#22C55E', '#7C3AED', '#0EA5E9', '#EAB308'][index % 5],
                  }}
                  aria-hidden="true"
                />
              ))
            : null}
          <span>{t('mech.mission.celebration')}</span>
          <strong>{celebration.title}</strong>
        </div>
      ) : null}

      <MissionsDialog
        open={missionOpen}
        onClose={() => setMissionOpen(false)}
        missions={MISSIONS}
        progress={missionProgress}
        runtime={missionRuntimeMap}
        onUnlockHint={unlockHint}
        onExport={exportMissions}
        onImportFile={(file) => void importMissions(file)}
      />

      <Dialog
        open={resetConfirmOpen}
        title={t('mech.action.resetConfirmTitle')}
        onClose={() => setResetConfirmOpen(false)}
        size="sm"
        closeLabel={labels.closeLabel}
        closeTooltip={labels.closeTooltip}
      >
        <p className="field-description">{t('mech.action.resetConfirmBody')}</p>
        <div className="sim-actions">
          <Button variant="danger" onClick={doReset}>
            {t('mech.action.resetConfirm')}
          </Button>
          <Button variant="secondary" onClick={() => setResetConfirmOpen(false)}>
            {t('mech.action.cancel')}
          </Button>
        </div>
      </Dialog>

      <Dialog
        open={impulseOpen}
        title={t('mech.impulse.title')}
        onClose={() => setImpulseOpen(false)}
        size="sm"
        closeLabel={labels.closeLabel}
        closeTooltip={labels.closeTooltip}
      >
        <div className="mech-fields-grid">
          <label className="sim-field">
            <span className="field-label">{t('mech.impulse.x')}</span>
            <input
              className="input num"
              type="number"
              step="0.5"
              value={impulseFields.x}
              onChange={(event) => setImpulseFields((v) => ({ ...v, x: event.target.value }))}
            />
          </label>
          <label className="sim-field">
            <span className="field-label">{t('mech.impulse.y')}</span>
            <input
              className="input num"
              type="number"
              step="0.5"
              value={impulseFields.y}
              onChange={(event) => setImpulseFields((v) => ({ ...v, y: event.target.value }))}
            />
          </label>
          <label className="sim-field">
            <span className="field-label">{t('mech.impulse.z')}</span>
            <input
              className="input num"
              type="number"
              step="0.5"
              value={impulseFields.z}
              onChange={(event) => setImpulseFields((v) => ({ ...v, z: event.target.value }))}
            />
          </label>
        </div>
        <p className="field-description">{t('mech.impulse.note')}</p>
        <div className="sim-actions">
          <Button variant="primary" onClick={applyImpulseDialog}>
            {t('mech.impulse.apply')}
          </Button>
          <Button variant="secondary" onClick={() => setImpulseOpen(false)}>
            {t('mech.impulse.close')}
          </Button>
        </div>
      </Dialog>

      <MissionOverlay lab="mechanics" />

      <span className="sr-only" data-testid="mech-tool-label">
        {t(toolLabelKey)} {t(toolTipKey)}
      </span>
      <span className="sr-only">{guidance}</span>
      <span className="sr-only">{t('mech.keyboard.hint')}</span>
    </div>
  );
}

declare global {
  interface Window {
    __physiaMechanics?: {
      readonly stepIndex: number;
      readonly simTime: number;
      readonly hash: string;
      readonly experimentId: string | null;
      readonly passedChecks: readonly string[];
      readonly measurements: Readonly<Record<string, number>>;
      readonly solver: string;
      readonly selectedId?: string | null;
      readonly project?: (entityId: string) => { readonly x: number; readonly y: number } | null;
    };
  }
}
