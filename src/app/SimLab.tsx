import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
} from 'react';
import { guessInitialTier, type QualityTier } from '../config/quality';
import { RENDER_CONFIG } from '../config/render';
import { SIM_CONFIG, type ProbeQuantity } from '../config/sim';
import { Button, IconArrowForward, IconPlay, IconRefresh, Tooltip } from '../design/components';
import { isDarkSystemPreference, resolveTheme } from '../design/themes';
import { tokens } from '../design/tokens';
import { useI18n, type TranslationKey } from '../i18n';
import { toTierProbe } from '../platform/capabilities';
import { createRenderer } from '../render/renderer';
import { SimulationClient } from '../sim/client';
import { CommandStack, type SimCommand } from '../sim/commands';
import { SimulationEngine } from '../sim/engine';
import { interpolateTransforms } from '../sim/interpolation';
import {
  createDefaultSceneDocument,
  createProjectileEntity,
  createSpringMassEntity,
  type EntityIR,
  type SceneDocument,
} from '../sim/ir';
import {
  AutosaveStore,
  exportSceneJson,
  importSceneJson,
  type AutosaveAdapter,
} from '../sim/persistence';
import { ProbeManager, exportCsv } from '../sim/probes';
import { useSettingsStore } from '../state/settings';
import { useToastStore } from '../state/toasts';
import { readScreenshotParams } from './screenshot-mode';
import type { Capabilities } from '../platform/capabilities';
import type { BodyShape, MaterialId, SceneDescriptor, Transform } from '../render/types';
import type { WorkerReply } from '../sim/protocol';

type DemoId = 'projectile' | 'spring';
type GraphSeriesId = ProbeQuantity;

interface SimLabProps {
  readonly capabilities: Capabilities;
}

interface LatestState {
  readonly prev: Float64Array;
  readonly curr: Float64Array;
  readonly alpha: number;
  readonly stepIndex: number;
  readonly simTime: number;
  readonly hash: string;
  readonly droppedMs: number;
}

interface SimDebugBridge {
  readonly stepIndex: number;
  readonly simTime: number;
  readonly hash: string;
}

declare global {
  interface Window {
    __physiaSim?: SimDebugBridge;
    __physiaSimMode?: 'worker' | 'main';
  }
}

const SHAPES: readonly BodyShape[] = ['sphere', 'box', 'cylinder', 'capsule'];
const MATERIAL_IDS: readonly MaterialId[] = [
  'glossy',
  'matte',
  'metal',
  'glass',
  'emissive',
  'rubber',
  'wood',
  'ice',
];

function fieldValuesFor(doc: SceneDocument, entityId: string): Record<string, string> {
  const entity = doc.entities.find((item) => item.id === entityId) ?? doc.entities[0];
  if (!entity) {
    return {};
  }
  if (entity.kind === 'projectile') {
    return {
      mass: String(entity.params.mass ?? 1),
      velocityX: String(entity.velocity[0]),
      velocityY: String(entity.velocity[1]),
      dragK: String(entity.params.dragK ?? 0),
      dtHz: String(doc.environment.dtHz),
      integrator: doc.environment.integrator,
      seed: String(doc.environment.seed),
    };
  }
  return {
    mass: String(entity.params.mass ?? 1),
    springK: String(entity.params.springK ?? 50),
    damping: String(entity.params.damping ?? 0),
    restX: String(entity.params.restX ?? 0),
    dtHz: String(doc.environment.dtHz),
    integrator: doc.environment.integrator,
    seed: String(doc.environment.seed),
  };
}

function buildDemoDocument(demo: DemoId): SceneDocument {
  const base = createDefaultSceneDocument({
    name: demo === 'projectile' ? 'Projectile demo' : 'Spring demo',
    seed: 7,
    nowIso: '2026-01-01T00:00:00.000Z',
    lab: 'mechanics',
  });
  if (demo === 'projectile') {
    const cfg = SIM_CONFIG.ui.projectileDemo;
    const entity = createProjectileEntity('P1', {
      name: 'Ball',
      position: [...cfg.position] as [number, number, number],
      velocity: [...cfg.velocity] as [number, number, number],
      mass: cfg.mass,
      dragK: cfg.dragK,
    });
    return {
      ...base,
      camera: {
        ...base.camera,
        ...SIM_CONFIG.ui.camera.projectile,
        target: [...SIM_CONFIG.ui.camera.projectile.target] as [number, number, number],
      },
      entities: [entity],
      probes: [
        {
          id: 'probe-p1',
          entityId: 'P1',
          quantities: ['x', 'y', 'speed', 'ke', 'pe', 'energy'],
        },
      ],
    };
  }
  const cfg = SIM_CONFIG.ui.springDemo;
  const entity = createSpringMassEntity('S1', {
    name: 'Mass',
    position: [...cfg.position] as [number, number, number],
    velocity: [...cfg.velocity] as [number, number, number],
    mass: cfg.mass,
    springK: cfg.springK,
    damping: cfg.damping,
    restX: cfg.restX,
    color: '#7C3AED',
  });
  return {
    ...base,
    camera: {
      ...base.camera,
      ...SIM_CONFIG.ui.camera.spring,
      target: [...SIM_CONFIG.ui.camera.spring.target] as [number, number, number],
    },
    entities: [entity],
    probes: [
      {
        id: 'probe-s1',
        entityId: 'S1',
        quantities: ['x', 'speed', 'energy', 'ke', 'pe'],
      },
    ],
  };
}

function toSceneDescriptor(
  doc: SceneDocument,
  theme: 'light' | 'dark',
  accentHex: string,
): SceneDescriptor {
  return {
    id: `sim-${doc.name}`,
    lab: 'mechanics',
    accentHex,
    theme,
    floor: true,
    grid: true,
    camera: {
      azimuthRad: doc.camera.azimuth,
      polarRad: doc.camera.polar,
      distanceM: doc.camera.distance,
      target: [...doc.camera.target] as [number, number, number],
    },
    bodies: doc.entities.map((entity) => ({
      id: entity.id,
      shape: (SHAPES as readonly string[]).includes(entity.appearance.shape)
        ? (entity.appearance.shape as BodyShape)
        : 'sphere',
      size: [...entity.appearance.size] as [number, number, number],
      materialId: (MATERIAL_IDS as readonly string[]).includes(entity.appearance.materialId)
        ? (entity.appearance.materialId as MaterialId)
        : 'glossy',
      color: entity.appearance.color,
      castShadow: true,
      receiveShadow: true,
    })),
  };
}

function initialTransforms(doc: SceneDocument): Map<string, Transform> {
  const map = new Map<string, Transform>();
  for (const entity of doc.entities) {
    map.set(entity.id, {
      position: [...entity.position] as [number, number, number],
      quaternion: [0, 0, 0, 1],
    });
  }
  return map;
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

function createLocalAutosave(): AutosaveStore {
  const prefix = 'physia.';
  const adapter: AutosaveAdapter = {
    read(key) {
      try {
        return window.localStorage.getItem(prefix + key);
      } catch {
        return null;
      }
    },
    write(key, value) {
      try {
        window.localStorage.setItem(prefix + key, value);
      } catch {
        // ignore storage quota/private mode
      }
    },
    remove(key) {
      try {
        window.localStorage.removeItem(prefix + key);
      } catch {
        // ignore
      }
    },
  };
  return new AutosaveStore(adapter);
}

function sortedEntities(doc: SceneDocument): EntityIR[] {
  return [...doc.entities].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

function entityAcceleration(
  entity: EntityIR,
  state: Float64Array,
  base: number,
): [number, number, number] {
  const vx = state[base + 7] ?? 0;
  const vy = state[base + 8] ?? 0;
  const vz = state[base + 9] ?? 0;
  if (entity.kind === 'projectile') {
    const mass = entity.params.mass ?? 1;
    const dragK = entity.params.dragK ?? 0;
    const speed = Math.hypot(vx, vy, vz);
    return [
      -((dragK / mass) * speed * vx),
      -9.81 - (dragK / mass) * speed * vy,
      -((dragK / mass) * speed * vz),
    ];
  }
  const mass = entity.params.mass ?? 1;
  const springK = entity.params.springK ?? 0;
  const damping = entity.params.damping ?? 0;
  const restX = entity.params.restX ?? 0;
  const x = state[base] ?? 0;
  return [-(springK / mass) * (x - restX) - (damping / mass) * vx, 0, 0];
}

export function SimLab({ capabilities }: SimLabProps) {
  const { t, number, language } = useI18n();
  const settings = useSettingsStore((state) => state.settings);
  const pushToast = useToastStore((state) => state.pushToast);
  const screenshot = useMemo(
    () => readScreenshotParams(typeof window === 'undefined' ? '' : window.location.search),
    [],
  );
  const demo: DemoId = useMemo(() => {
    const params = new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search);
    const scene = screenshot.scene ?? params.get('demo');
    return scene === 'spring' ? 'spring' : 'projectile';
  }, [screenshot.scene]);
  const vectorsParam = useMemo(() => {
    if (typeof window === 'undefined') {
      return false;
    }
    return new URLSearchParams(window.location.search).get('vectors') === '1';
  }, []);
  const initialDoc = useMemo(() => buildDemoDocument(demo), [demo]);

  const [docState, setDocState] = useState<SceneDocument>(initialDoc);
  const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(() =>
    isDarkSystemPreference(),
  );
  const effectiveTheme = resolveTheme(settings.theme, systemPrefersDark);
  const reducedMotion = settings.reducedMotion || capabilities.prefersReducedMotion;
  const initialTier: QualityTier = useMemo(() => {
    if (screenshot.tier) {
      return screenshot.tier;
    }
    if (settings.quality !== 'auto') {
      return settings.quality;
    }
    return guessInitialTier(toTierProbe(capabilities)) ?? 'low';
  }, [capabilities, screenshot.tier, settings.quality]);

  const [ready, setReady] = useState(false);
  const [hasState, setHasState] = useState(screenshot.active);
  const [paused, setPaused] = useState(screenshot.active);
  const [speed, setSpeed] = useState<number>(1);
  const [uiTime, setUiTime] = useState(0);
  const [uiStep, setUiStep] = useState(0);
  const [uiHash, setUiHash] = useState('');
  const [droppedMs, setDroppedMs] = useState(0);
  const [uiTick, setUiTick] = useState(0);
  const [graphFrozen, setGraphFrozen] = useState(false);
  const [showTable, setShowTable] = useState(false);
  const [vectorsEnabled, setVectorsEnabled] = useState(vectorsParam);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const globalMode = settings.mode;
  useEffect(() => {
    if (globalMode === 'advanced') setAdvancedOpen(true);
  }, [globalMode]);
  const [selectedEntityId, setSelectedEntityId] = useState(initialDoc.entities[0]?.id ?? '');
  const [fieldValues, setFieldValues] = useState<Record<string, string>>(() =>
    fieldValuesFor(initialDoc, initialDoc.entities[0]?.id ?? ''),
  );
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [hoverReadout, setHoverReadout] = useState<string | null>(null);
  const [derived, setDerived] = useState<
    { readonly min: number; readonly max: number; readonly current: number }[]
  >([]);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const graphCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const handleRef = useRef<ReturnType<typeof createRenderer> | null>(null);
  const clientRef = useRef<SimulationClient | null>(null);
  const engineRef = useRef<SimulationEngine | null>(null);
  const probesRef = useRef<ProbeManager | null>(null);
  const latestStateRef = useRef<LatestState | null>(null);
  const pausedRef = useRef(paused);
  const speedRef = useRef(speed);
  const docRef = useRef(docState);
  const commandStackRef = useRef<CommandStack | null>(null);
  const autosaveRef = useRef<AutosaveStore | null>(null);
  const lastUiTickRef = useRef(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const lastReplyKeyRef = useRef('');
  pausedRef.current = paused;
  speedRef.current = speed;
  docRef.current = docState;

  const seriesQuantity: readonly [GraphSeriesId, GraphSeriesId] =
    demo === 'projectile' ? ['x', 'y'] : ['x', 'speed'];
  const seriesLabelKeys: readonly [TranslationKey, TranslationKey] =
    demo === 'projectile'
      ? ['sim.quantity.x', 'sim.quantity.y']
      : ['sim.quantity.x', 'sim.quantity.speed'];

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => setSystemPrefersDark(media.matches);
    setSystemPrefersDark(media.matches);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    if (ready) {
      stageRef.current?.setAttribute('data-render-ready', 'true');
    }
  }, [ready]);

  const updateFieldsFromDoc = useCallback((doc: SceneDocument, entityId: string) => {
    setFieldValues(fieldValuesFor(doc, entityId));
  }, []);

  useEffect(() => {
    updateFieldsFromDoc(docState, selectedEntityId);
  }, [docState, selectedEntityId, updateFieldsFromDoc]);

  const applyStateReply = useCallback(
    (reply: {
      readonly prev: Float64Array;
      readonly curr: Float64Array;
      readonly alpha: number;
      readonly stepIndex: number;
      readonly simTime: number;
      readonly hash: string;
      readonly droppedMs: number;
    }) => {
      latestStateRef.current = {
        prev: reply.prev,
        curr: reply.curr,
        alpha: reply.alpha,
        stepIndex: reply.stepIndex,
        simTime: reply.simTime,
        hash: reply.hash,
        droppedMs: reply.droppedMs,
      };
      const doc = docRef.current;
      const probes = probesRef.current;
      if (probes) {
        probes.sampleStep(
          reply.curr,
          reply.simTime,
          1 / doc.environment.dtHz,
          doc.environment.gravity,
        );
      }
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      if (now - lastUiTickRef.current >= SIM_CONFIG.ui.uiTickMs) {
        lastUiTickRef.current = now;
        setUiTime(reply.simTime);
        setUiStep(reply.stepIndex);
        setUiHash(reply.hash);
        setDroppedMs(reply.droppedMs);
        setUiTick((value) => value + 1);
        setHasState(true);
      }
    },
    [],
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }
    let cancelled = false;
    const doc = initialDoc;
    commandStackRef.current = new CommandStack(doc);
    const entities = sortedEntities(doc);
    const initialAccent =
      demo === 'projectile' ? tokens.color.labs.mechanics : tokens.color.labs.gravity;
    const initialDescriptor = toSceneDescriptor(doc, effectiveTheme, initialAccent);
    const probes = new ProbeManager(entities);
    probes.configure(doc.probes);
    probesRef.current = probes;
    autosaveRef.current = screenshot.active ? null : createLocalAutosave();

    let localHandle: ReturnType<typeof createRenderer> | null = null;
    let localClient: SimulationClient | null = null;
    let localEngine: SimulationEngine | null = null;

    try {
      localHandle = createRenderer({
        canvas,
        tier: initialTier,
        theme: effectiveTheme,
        accentHex: initialAccent,
        screenshotMode: screenshot.active,
        reducedMotion,
        colorBlindPalette: settings.colorBlindPalette,
        adaptiveEnabled: false,
        ...(screenshot.active ? { fixedDpr: 1 } : {}),
        ...(screenshot.active
          ? { fixedTime: screenshot.time ?? SIM_CONFIG.ui.defaultScreenshotSimTime }
          : {}),
        onShaderFallback: () => pushToast('render.shaderFallback'),
        ...(screenshot.active
          ? {}
          : {
              onBeforeFrame: (_timeSeconds: number, dtSeconds: number) => {
                if (clientRef.current) {
                  clientRef.current.advance(dtSeconds * 1000, speedRef.current);
                }
                const state = latestStateRef.current;
                if (state && handleRef.current) {
                  const ids = sortedEntities(docRef.current).map((entity) => entity.id);
                  handleRef.current.setTransforms(
                    interpolateTransforms(state.prev, state.curr, state.alpha, ids, false) as Map<
                      string,
                      Transform
                    >,
                  );
                }
              },
            }),
      });
      handleRef.current = localHandle;
      localHandle.setScene(initialDescriptor);
      localHandle.setTransforms(initialTransforms(doc));

      if (screenshot.active) {
        localEngine = new SimulationEngine(doc);
        engineRef.current = localEngine;
        const targetSteps = Math.round(
          (screenshot.time ?? SIM_CONFIG.ui.defaultScreenshotSimTime) * doc.environment.dtHz,
        );
        for (let i = 0; i < targetSteps; i += 1) {
          localEngine.stepOnce();
        }
        const buffers = localEngine.getStateBuffers();
        probesRef.current = localEngine.probeManager();
        applyStateReply({
          prev: buffers.prev,
          curr: buffers.curr,
          alpha: 0,
          stepIndex: buffers.stepIndex,
          simTime: buffers.simTime,
          hash: buffers.hash,
          droppedMs: buffers.droppedMs,
        });
        localHandle.setTransforms(localEngine.interpolatedTransforms(0) as Map<string, Transform>);
        const time = screenshot.time ?? SIM_CONFIG.ui.defaultScreenshotSimTime;
        for (let i = 0; i < RENDER_CONFIG.screenshot.warmupFrames; i += 1) {
          localHandle.renderAt(time);
        }
        localHandle.renderAt(time);
        if (typeof window !== 'undefined') {
          window.__physiaSim = {
            stepIndex: buffers.stepIndex,
            simTime: buffers.simTime,
            hash: buffers.hash,
          };
        }
        setReady(true);
        setUiTime(buffers.simTime);
        setUiStep(buffers.stepIndex);
        setUiHash(buffers.hash);
        setHasState(true);
      } else {
        localClient = new SimulationClient(doc, {
          preferWorker: true,
          pingMs: SIM_CONFIG.worker.pingMs,
          onState: (reply) => {
            if (cancelled) {
              return;
            }
            const key = `${reply.stepIndex}-${reply.hash}`;
            if (key === lastReplyKeyRef.current) {
              return;
            }
            lastReplyKeyRef.current = key;
            applyStateReply({
              prev: reply.prev,
              curr: reply.curr,
              alpha: reply.alpha,
              stepIndex: reply.stepIndex,
              simTime: reply.simTime,
              hash: reply.hash,
              droppedMs: reply.droppedMs,
            });
            setHasState(true);
          },
          onError: (error: Extract<WorkerReply, { type: 'error' }>) => {
            pushToast('sim.worker.error', {
              reason: t(error.messageKey as TranslationKey),
            });
          },
          onFallback: () => pushToast('sim.worker.fallback'),
          onWorkerRestart: () => pushToast('sim.worker.restarted'),
        });
        clientRef.current = localClient;
        if (typeof window !== 'undefined') {
          window.__physiaSimMode = localClient.modeKind();
        }
        requestAnimationFrame(() => {
          if (!cancelled) {
            setReady(true);
          }
        });
      }
    } catch {
      setReady(true);
    }

    const saveAutosave = () => {
      const store = autosaveRef.current;
      if (store) {
        store.save(docRef.current);
      }
    };
    const autosaveTimer = screenshot.active
      ? null
      : setInterval(saveAutosave, SIM_CONFIG.ui.autosaveIntervalMs);

    return () => {
      cancelled = true;
      if (autosaveTimer) {
        clearInterval(autosaveTimer);
      }
      saveAutosave();
      localClient?.dispose();
      localEngine?.dispose?.();
      localHandle?.dispose();
      handleRef.current = null;
      clientRef.current = null;
      engineRef.current = null;
      if (typeof window !== 'undefined') {
        delete window.__physiaSim;
        delete window.__physiaSimMode;
      }
    };
    // Mount once; settings changes are synced below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    handleRef.current?.setTheme(effectiveTheme);
  }, [effectiveTheme]);
  useEffect(() => {
    handleRef.current?.setReducedMotion(reducedMotion);
  }, [reducedMotion]);
  useEffect(() => {
    handleRef.current?.setColorBlindPalette(settings.colorBlindPalette);
  }, [settings.colorBlindPalette]);

  const sendCommand = (command: SimCommand) => {
    if (clientRef.current) {
      clientRef.current.command(command);
    } else if (engineRef.current) {
      engineRef.current.applyCommand(command);
    }
  };

  const togglePause = () => {
    const next = !paused;
    setPaused(next);
    clientRef.current?.setPaused(next);
    if (engineRef.current) {
      engineRef.current.setPaused(next);
    }
  };

  const stepOnce = () => {
    setPaused(true);
    clientRef.current?.setPaused(true);
    clientRef.current?.stepOnce();
    if (engineRef.current) {
      engineRef.current.setPaused(true);
      engineRef.current.stepOnce();
      applyStateReply({
        ...engineRef.current.getStateBuffers(),
        droppedMs: 0,
      });
      handleRef.current?.setTransforms(
        engineRef.current.interpolatedTransforms(0) as Map<string, Transform>,
      );
      handleRef.current?.renderAt(engineRef.current.time());
    }
  };

  const rewind = () => {
    const state = latestStateRef.current;
    if (!state) {
      return;
    }
    const target = Math.max(
      0,
      state.stepIndex - Math.round(SIM_CONFIG.ui.rewindSeconds * docRef.current.environment.dtHz),
    );
    if (clientRef.current) {
      clientRef.current.restore(target);
    } else if (engineRef.current) {
      engineRef.current.scrubToStep(target);
      applyStateReply({ ...engineRef.current.getStateBuffers(), droppedMs: 0 });
      handleRef.current?.setTransforms(
        engineRef.current.interpolatedTransforms(0) as Map<string, Transform>,
      );
    }
  };

  const onScrub = (value: number) => {
    if (clientRef.current) {
      clientRef.current.restore(Math.round(value));
    } else if (engineRef.current) {
      engineRef.current.scrubToStep(Math.round(value));
      applyStateReply({ ...engineRef.current.getStateBuffers(), droppedMs: 0 });
    }
  };

  const changeSpeed = (next: number) => {
    setSpeed(next);
    clientRef.current?.setTimeScale(next);
    if (engineRef.current) {
      engineRef.current.setTimeScale(next);
    }
  };

  const undo = () => {
    const stack = commandStackRef.current;
    if (!stack || !stack.canUndo()) {
      return;
    }
    const next = stack.undo();
    if (next) {
      setDocState(next);
      setFieldError(null);
      if (clientRef.current) {
        clientRef.current.load(next);
      } else if (engineRef.current) {
        engineRef.current.setDocument(next);
      }
      const probes = new ProbeManager(sortedEntities(next));
      probes.configure(next.probes);
      probesRef.current = probes;
    }
  };

  const redo = () => {
    const stack = commandStackRef.current;
    if (!stack || !stack.canRedo()) {
      return;
    }
    const next = stack.redo();
    if (next) {
      setDocState(next);
      setFieldError(null);
      if (clientRef.current) {
        clientRef.current.load(next);
      } else if (engineRef.current) {
        engineRef.current.setDocument(next);
      }
      const probes = new ProbeManager(sortedEntities(next));
      probes.configure(next.probes);
      probesRef.current = probes;
    }
  };

  const applyFields = () => {
    const doc = docRef.current;
    const entity = doc.entities.find((item) => item.id === selectedEntityId) ?? doc.entities[0];
    const stack = commandStackRef.current;
    if (!entity || !stack) {
      return;
    }
    const parse = (key: string): number | null => {
      const raw = Number(fieldValues[key]);
      return Number.isFinite(raw) ? raw : null;
    };
    const mass = parse('mass');
    if (mass === null || mass < SIM_CONFIG.ranges.mass[0] || mass > SIM_CONFIG.ranges.mass[1]) {
      setFieldError(
        t('sim.inspector.invalid', {
          min: SIM_CONFIG.ranges.mass[0],
          max: SIM_CONFIG.ranges.mass[1],
        }),
      );
      return;
    }
    const commands: SimCommand[] = [];
    if (entity.kind === 'projectile') {
      const vx = parse('velocityX');
      const vy = parse('velocityY');
      const dragK = parse('dragK');
      if (
        vx === null ||
        vy === null ||
        dragK === null ||
        dragK < 0 ||
        Math.hypot(vx, vy) > SIM_CONFIG.ranges.speed
      ) {
        setFieldError(t('sim.inspector.invalid', { min: 0, max: SIM_CONFIG.ranges.speed }));
        return;
      }
      commands.push({ type: 'setParam', entityId: entity.id, key: 'mass', value: mass });
      commands.push({ type: 'setParam', entityId: entity.id, key: 'dragK', value: dragK });
      commands.push({ type: 'moveEntity', id: entity.id, velocity: [vx, vy, entity.velocity[2]] });
    } else {
      const springK = parse('springK');
      const damping = parse('damping');
      const restX = parse('restX');
      if (
        springK === null ||
        damping === null ||
        restX === null ||
        springK < SIM_CONFIG.ranges.springK[0] ||
        springK > SIM_CONFIG.ranges.springK[1] ||
        damping < 0
      ) {
        setFieldError(
          t('sim.inspector.invalid', {
            min: SIM_CONFIG.ranges.springK[0],
            max: SIM_CONFIG.ranges.springK[1],
          }),
        );
        return;
      }
      commands.push({ type: 'setParam', entityId: entity.id, key: 'mass', value: mass });
      commands.push({ type: 'setParam', entityId: entity.id, key: 'springK', value: springK });
      commands.push({ type: 'setParam', entityId: entity.id, key: 'damping', value: damping });
      commands.push({ type: 'setParam', entityId: entity.id, key: 'restX', value: restX });
    }
    if (advancedOpen) {
      const dtHz = Number(fieldValues.dtHz);
      const selectedIntegrator = fieldValues.integrator === 'rk4' ? 'rk4' : 'semi-implicit-euler';
      if (
        !pausedRef.current &&
        (dtHz !== doc.environment.dtHz || selectedIntegrator !== doc.environment.integrator)
      ) {
        setFieldError(t('sim.inspector.pauseToEdit'));
        return;
      }
      if (dtHz === 60 || dtHz === 120 || dtHz === 240) {
        if (dtHz !== doc.environment.dtHz || selectedIntegrator !== doc.environment.integrator) {
          commands.push({
            type: 'setEnvironment',
            patch: { dtHz, integrator: selectedIntegrator },
          });
        }
      }
    }
    let latestDoc = stack.document();
    for (const command of commands) {
      const outcome = stack.execute(command);
      if (!outcome.ok) {
        setFieldError(t('sim.inspector.invalid', { min: 0, max: 1 }));
        return;
      }
      latestDoc = outcome.doc ?? latestDoc;
      sendCommand(command);
    }
    setDocState(latestDoc);
    setFieldError(null);
  };

  const exportCsvFile = () => {
    const probes = probesRef.current;
    if (!probes) {
      return;
    }
    const doc = docRef.current;
    const result = exportCsv(
      probes,
      doc.name,
      1 / doc.environment.dtHz,
      doc.environment.integrator,
      doc.environment.seed,
    );
    downloadText(`${doc.name.replace(/\s+/g, '-').toLowerCase()}.csv`, result.csv, 'text/csv');
  };

  const saveScene = () => {
    const doc = docRef.current;
    downloadText(
      `${doc.name.replace(/\s+/g, '-').toLowerCase()}.physia.json`,
      exportSceneJson(doc),
      'application/json',
    );
    pushToast('sim.actions.saved');
  };

  const loadSceneFile = async (file: File | undefined) => {
    if (!file) {
      return;
    }
    const text = await file.text();
    const result = importSceneJson(text);
    if (!result.ok || !result.doc) {
      const reasonKey = result.errors[0]?.messageKey ?? 'sim.error.corruptFile';
      pushToast('sim.actions.loadFailed', { reason: t(reasonKey as TranslationKey) });
      return;
    }
    commandStackRef.current?.reset(result.doc);
    setDocState(result.doc);
    setSelectedEntityId(result.doc.entities[0]?.id ?? '');
    const probes = new ProbeManager(sortedEntities(result.doc));
    probes.configure(result.doc.probes);
    probesRef.current = probes;
    if (clientRef.current) {
      clientRef.current.load(result.doc);
    } else if (engineRef.current) {
      engineRef.current.setDocument(result.doc);
    }
    pushToast('sim.actions.loaded');
    if (result.warnings.length > 0) {
      pushToast(result.warnings[0]?.messageKey as TranslationKey);
    }
  };

  const sortedForLookup = useMemo(() => sortedEntities(docState), [docState]);

  // Graph drawing + accessible series summary.
  useEffect(() => {
    const canvas = graphCanvasRef.current;
    const probes = probesRef.current;
    if (!canvas || !probes || graphFrozen) {
      return;
    }
    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    const width = SIM_CONFIG.ui.graphWidth;
    const height = SIM_CONFIG.ui.graphHeight;
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    const padding = SIM_CONFIG.ui.graphPadding;
    const plotW = width - padding * 2;
    const plotH = height - padding * 2;
    ctx.strokeStyle = 'rgba(128,140,170,0.35)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i += 1) {
      const y = padding + (plotH * i) / 4;
      ctx.beginPath();
      ctx.moveTo(padding, y);
      ctx.lineTo(padding + plotW, y);
      ctx.stroke();
    }
    const nextDerived: { min: number; max: number; current: number }[] = [];
    let minTime = 0;
    let maxTime = 1;
    for (let series = 0; series < 2; series += 1) {
      const quantity = seriesQuantity[series];
      const stream = probes.stream(selectedEntityId, quantity ?? 'x');
      if (!stream || stream.count === 0) {
        nextDerived.push({ min: 0, max: 0, current: 0 });
        continue;
      }
      const capacity = probes.getCapacity();
      const count = stream.count;
      const start = count < capacity ? 0 : stream.head;
      const stride = Math.max(1, Math.ceil(count / SIM_CONFIG.ui.graphMaxSamples));
      let min = Number.POSITIVE_INFINITY;
      let max = Number.NEGATIVE_INFINITY;
      const points: [number, number][] = [];
      let firstTime = stream.times[start] ?? 0;
      let lastTime = firstTime;
      let current = 0;
      for (let i = 0; i < count; i += stride) {
        const index = (start + i) % capacity;
        const time = stream.times[index] ?? 0;
        const value = stream.values[index] ?? 0;
        min = Math.min(min, value);
        max = Math.max(max, value);
        firstTime = Math.min(firstTime, time);
        lastTime = Math.max(lastTime, time);
        current = value;
        points.push([time, value]);
      }
      const lastIndex = (start + count - 1) % capacity;
      current = stream.values[lastIndex] ?? current;
      min = Math.min(min, current);
      max = Math.max(max, current);
      if (!Number.isFinite(min) || !Number.isFinite(max)) {
        min = 0;
        max = 0;
      }
      nextDerived.push({ min, max, current });
      minTime = Math.min(minTime, firstTime);
      maxTime = Math.max(maxTime, lastTime);
      const span = max - min || 1;
      ctx.strokeStyle = SIM_CONFIG.ui.graphSeriesColors[series] ?? '#F97316';
      ctx.lineWidth = 2;
      if (series === 1) {
        ctx.setLineDash([5, 4]);
      } else {
        ctx.setLineDash([]);
      }
      ctx.beginPath();
      points.forEach(([time, value], index) => {
        const x = padding + ((time - minTime) / (maxTime - minTime || 1)) * plotW;
        const y = padding + plotH - ((value - min) / span) * plotH;
        if (index === 0) {
          ctx.moveTo(x, y);
        } else {
          ctx.lineTo(x, y);
        }
      });
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.fillStyle = 'var(--color-text-muted)';
    ctx.fillStyle = '#8A96B2';
    ctx.font = '11px sans-serif';
    ctx.fillText(t('sim.graph.timeAxis'), width - padding - 46, height - 6);
    setDerived(nextDerived);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uiTick, selectedEntityId, graphFrozen, demo, language]);

  const graphMouseMove = (event: ReactMouseEvent<HTMLCanvasElement>) => {
    const canvas = graphCanvasRef.current;
    const probes = probesRef.current;
    if (!canvas || !probes) {
      return;
    }
    const rect = canvas.getBoundingClientRect();
    const relative = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    const stream = probes.stream(selectedEntityId, seriesQuantity[0]);
    if (!stream || stream.count === 0) {
      setHoverReadout(null);
      return;
    }
    const capacity = probes.getCapacity();
    const count = stream.count;
    const start = count < capacity ? 0 : stream.head;
    const index = (start + Math.floor(relative * (count - 1))) % capacity;
    const time = stream.times[index] ?? 0;
    const parts = [t('sim.time.clock', { time: number(time, { maximumFractionDigits: 2 }) })];
    for (const quantity of seriesQuantity) {
      const s = probes.stream(selectedEntityId, quantity);
      if (s) {
        const sIndex = (start + Math.floor(relative * (s.count - 1))) % capacity;
        parts.push(
          `${t(`sim.quantity.${quantity}` as TranslationKey)}: ${number(s.values[sIndex] ?? 0, { maximumFractionDigits: 3 })}`,
        );
      }
    }
    setHoverReadout(parts.join(' · '));
  };

  const selectedEntity =
    docState.entities.find((entity) => entity.id === selectedEntityId) ?? docState.entities[0];

  const stageKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.tagName === 'TEXTAREA')
    ) {
      return;
    }
    if (event.key === ' ' || event.code === 'Space') {
      event.preventDefault();
      togglePause();
    } else if (event.key === '.') {
      event.preventDefault();
      stepOnce();
    } else if (event.key === '[' || event.key === ']') {
      event.preventDefault();
      const index = SIM_CONFIG.timeScales.indexOf(speed as (typeof SIM_CONFIG.timeScales)[number]);
      const nextIndex = Math.min(
        SIM_CONFIG.timeScales.length - 1,
        Math.max(0, index + (event.key === ']' ? 1 : -1)),
      );
      changeSpeed(SIM_CONFIG.timeScales[nextIndex] ?? 1);
    }
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        if (event.shiftKey) {
          redo();
        } else {
          undo();
        }
      } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'y') {
        event.preventDefault();
        redo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // Vector overlay computation (SVG projection).
  const arrows = useMemo(() => {
    const handle = handleRef.current;
    const state = latestStateRef.current;
    if (!handle || !state || !vectorsEnabled) {
      return [];
    }
    const result: { id: string; x1: number; y1: number; x2: number; y2: number; color: string }[] =
      [];
    sortedForLookup.forEach((entity, index) => {
      const base = index * SIM_CONFIG.worker.stateStride;
      const position: [number, number, number] = [
        state.curr[base] ?? 0,
        state.curr[base + 1] ?? 0,
        state.curr[base + 2] ?? 0,
      ];
      const origin = handle.projectToScreen(position);
      if (!origin?.visible) {
        return;
      }
      const velocity: [number, number, number] = [
        state.curr[base + 7] ?? 0,
        state.curr[base + 8] ?? 0,
        state.curr[base + 9] ?? 0,
      ];
      const accel = entityAcceleration(entity, state.curr, base);
      const velTip = handle.projectToScreen([
        position[0] + velocity[0] * SIM_CONFIG.ui.vectorSeconds,
        position[1] + velocity[1] * SIM_CONFIG.ui.vectorSeconds,
        position[2] + velocity[2] * SIM_CONFIG.ui.vectorSeconds,
      ]);
      if (velTip?.visible) {
        result.push({
          id: `${entity.id}-v`,
          x1: origin.x,
          y1: origin.y,
          x2: velTip.x,
          y2: velTip.y,
          color: 'var(--vector-velocity)',
        });
      }
      const accTip = handle.projectToScreen([
        position[0] + accel[0] * SIM_CONFIG.ui.vectorSeconds,
        position[1] + accel[1] * SIM_CONFIG.ui.vectorSeconds,
        position[2] + accel[2] * SIM_CONFIG.ui.vectorSeconds,
      ]);
      if (accTip?.visible) {
        result.push({
          id: `${entity.id}-a`,
          x1: origin.x,
          y1: origin.y,
          x2: accTip.x,
          y2: accTip.y,
          color: 'var(--vector-acceleration)',
        });
      }
    });
    return result;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uiTick, vectorsEnabled, sortedForLookup]);

  const graphTable = derived.map((item, index) => ({
    label: t(seriesLabelKeys[index] ?? 'sim.quantity.x'),
    min: item.min,
    max: item.max,
    current: item.current,
  }));

  const showSlow = droppedMs > 0;

  return (
    <div
      ref={stageRef}
      className="lab-stage sim-stage"
      data-testid="sim-stage"
      data-demo={demo}
      tabIndex={0}
      role="application"
      aria-label={t(demo === 'projectile' ? 'sim.demo.projectile' : 'sim.demo.spring')}
      onKeyDown={stageKeyDown}
    >
      <canvas ref={canvasRef} className="lab-canvas" data-testid="lab-canvas" aria-hidden="true" />

      {vectorsEnabled ? (
        <svg className="sim-vectors" aria-hidden="true">
          {arrows.map((arrow) => {
            const dx = arrow.x2 - arrow.x1;
            const dy = arrow.y2 - arrow.y1;
            const length = Math.hypot(dx, dy);
            if (length < 4) {
              return null;
            }
            const ux = dx / length;
            const uy = dy / length;
            const head = Math.min(10, length * 0.3);
            const bx = arrow.x2 - ux * head;
            const by = arrow.y2 - uy * head;
            const px = -uy * head * 0.5;
            const py = ux * head * 0.5;
            return (
              <g key={arrow.id}>
                <line
                  x1={arrow.x1}
                  y1={arrow.y1}
                  x2={bx}
                  y2={by}
                  stroke={arrow.color}
                  strokeWidth="3"
                  strokeLinecap="round"
                />
                <polygon
                  points={`${arrow.x2},${arrow.y2} ${bx + px},${by + py} ${bx - px},${by - py}`}
                  fill={arrow.color}
                />
              </g>
            );
          })}
        </svg>
      ) : null}

      <div className="lab-badge glass sim-badge" data-testid="sim-badge">
        <span>{t(demo === 'projectile' ? 'sim.demo.projectile' : 'sim.demo.spring')}</span>
        <span className="sim-badge__sep" aria-hidden="true" />
        <span className="sim-badge__honest">{t('sim.badge')}</span>
      </div>

      {vectorsEnabled ? (
        <div className="sim-vector-legend glass" data-testid="vector-legend">
          <span className="sim-legend-item">
            <span className="sim-legend-swatch sim-legend-swatch--v" aria-hidden="true" />
            {t('sim.vectors.velocity')}
          </span>
          <span className="sim-legend-item">
            <span className="sim-legend-swatch sim-legend-swatch--a" aria-hidden="true" />
            {t('sim.vectors.acceleration')}
          </span>
          <span className="sim-legend-scale">
            {t('sim.vectors.scale', { scale: SIM_CONFIG.ui.vectorScaleLabel })}
          </span>
        </div>
      ) : null}

      {!hasState && !screenshot.active ? (
        <div className="lab-overlay glass" role="status">
          {t('render.loading')}
        </div>
      ) : null}

      {showSlow ? (
        <div className="sim-slowed glass" role="status">
          {t('sim.time.slowed')}
        </div>
      ) : null}

      <aside
        className="sim-inspector glass"
        aria-label={t('sim.inspector.title')}
        data-testid="sim-inspector"
      >
        <h2 className="sim-panel__title">{t('sim.inspector.title')}</h2>
        <label className="sim-field">
          <span className="field-label">{t('sim.inspector.entity')}</span>
          <select
            className="select"
            value={selectedEntityId}
            onChange={(event) => {
              setSelectedEntityId(event.target.value);
              setFieldError(null);
            }}
          >
            {docState.entities.map((entity) => (
              <option key={entity.id} value={entity.id}>
                {entity.name}
              </option>
            ))}
          </select>
        </label>
        {selectedEntity ? (
          <>
            <label className="sim-field">
              <span className="field-label">{t('sim.field.mass')}</span>
              <input
                className="input num"
                type="number"
                step="0.1"
                value={fieldValues.mass ?? ''}
                onChange={(event) => setFieldValues((v) => ({ ...v, mass: event.target.value }))}
              />
            </label>
            {selectedEntity.kind === 'projectile' ? (
              <>
                <label className="sim-field">
                  <span className="field-label">{t('sim.field.velocityX')}</span>
                  <input
                    className="input num"
                    type="number"
                    step="0.5"
                    value={fieldValues.velocityX ?? ''}
                    onChange={(event) =>
                      setFieldValues((v) => ({ ...v, velocityX: event.target.value }))
                    }
                  />
                </label>
                <label className="sim-field">
                  <span className="field-label">{t('sim.field.velocityY')}</span>
                  <input
                    className="input num"
                    type="number"
                    step="0.5"
                    value={fieldValues.velocityY ?? ''}
                    onChange={(event) =>
                      setFieldValues((v) => ({ ...v, velocityY: event.target.value }))
                    }
                  />
                </label>
              </>
            ) : (
              <>
                <label className="sim-field">
                  <span className="field-label">{t('sim.field.springK')}</span>
                  <input
                    className="input num"
                    type="number"
                    step="1"
                    value={fieldValues.springK ?? ''}
                    onChange={(event) =>
                      setFieldValues((v) => ({ ...v, springK: event.target.value }))
                    }
                  />
                </label>
                <label className="sim-field">
                  <span className="field-label">{t('sim.field.damping')}</span>
                  <input
                    className="input num"
                    type="number"
                    step="0.1"
                    value={fieldValues.damping ?? ''}
                    onChange={(event) =>
                      setFieldValues((v) => ({ ...v, damping: event.target.value }))
                    }
                  />
                </label>
              </>
            )}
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
                {selectedEntity.kind === 'projectile' ? (
                  <label className="sim-field">
                    <span className="field-label">{t('sim.field.dragK')}</span>
                    <input
                      className="input num"
                      type="number"
                      step="0.01"
                      value={fieldValues.dragK ?? ''}
                      onChange={(event) =>
                        setFieldValues((v) => ({ ...v, dragK: event.target.value }))
                      }
                    />
                  </label>
                ) : (
                  <label className="sim-field">
                    <span className="field-label">{t('sim.field.restX')}</span>
                    <input
                      className="input num"
                      type="number"
                      step="0.1"
                      value={fieldValues.restX ?? ''}
                      onChange={(event) =>
                        setFieldValues((v) => ({ ...v, restX: event.target.value }))
                      }
                    />
                  </label>
                )}
                <label className="sim-field">
                  <span className="field-label">{t('sim.field.dtHz')}</span>
                  <select
                    className="select"
                    value={fieldValues.dtHz ?? '120'}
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
                <label className="sim-field">
                  <span className="field-label">{t('sim.field.integrator')}</span>
                  <select
                    className="select"
                    value={fieldValues.integrator ?? 'semi-implicit-euler'}
                    onChange={(event) =>
                      setFieldValues((v) => ({ ...v, integrator: event.target.value }))
                    }
                  >
                    {SIM_CONFIG.integrators.map((id) => (
                      <option key={id} value={id}>
                        {id}
                      </option>
                    ))}
                  </select>
                </label>
                <p className="field-description num">
                  {t('sim.field.seedValue', {
                    label: t('sim.field.seed'),
                    value: fieldValues.seed ?? '',
                  })}
                </p>
              </div>
            ) : null}
            {fieldError ? (
              <p className="sim-field-error" role="alert">
                {fieldError}
              </p>
            ) : null}
            <div className="sim-actions">
              <Button variant="primary" onClick={applyFields}>
                {t('sim.inspector.apply')}
              </Button>
              <Button variant="secondary" tooltip={t('sim.export.csv')} onClick={exportCsvFile}>
                {t('sim.export.csv')}
              </Button>
            </div>
          </>
        ) : null}
        <div className="sim-actions sim-actions--files">
          <Button variant="secondary" onClick={saveScene}>
            {t('sim.actions.save')}
          </Button>
          <Button variant="secondary" onClick={() => fileInputRef.current?.click()}>
            {t('sim.actions.load')}
          </Button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,.physia.json,application/json"
            className="sr-only"
            onChange={(event) => void loadSceneFile(event.target.files?.[0])}
          />
        </div>
        <button
          type="button"
          className="sim-vector-toggle"
          aria-pressed={vectorsEnabled}
          onClick={() => setVectorsEnabled((value) => !value)}
        >
          {t('sim.vectors.show')}
        </button>
      </aside>

      <section
        className="sim-graph glass"
        aria-label={t('sim.graph.title')}
        data-testid="sim-graph"
      >
        <header className="sim-graph__header">
          <h2 className="sim-panel__title">{t('sim.graph.title')}</h2>
          <button
            type="button"
            className="sim-chip-btn"
            aria-pressed={graphFrozen}
            onClick={() => setGraphFrozen((value) => !value)}
          >
            {graphFrozen ? t('sim.graph.resume') : t('sim.graph.freeze')}
          </button>
          <button
            type="button"
            className="sim-chip-btn"
            aria-pressed={showTable}
            onClick={() => setShowTable((value) => !value)}
          >
            {t('sim.graph.table')}
          </button>
        </header>
        <div className="sim-graph__legend">
          {seriesQuantity.map((quantity, index) => (
            <span key={quantity} className="sim-legend-item">
              <span
                className={`sim-legend-swatch ${index === 1 ? 'sim-legend-swatch--dashed' : ''}`}
                style={{ backgroundColor: SIM_CONFIG.ui.graphSeriesColors[index] }}
                aria-hidden="true"
              />
              {t(seriesLabelKeys[index] ?? 'sim.quantity.x')}
            </span>
          ))}
        </div>
        <canvas
          ref={graphCanvasRef}
          className="sim-graph__canvas"
          style={{ width: SIM_CONFIG.ui.graphWidth, height: SIM_CONFIG.ui.graphHeight }}
          onMouseMove={graphMouseMove}
          onMouseLeave={() => setHoverReadout(null)}
          aria-hidden="true"
        />
        {hoverReadout ? <p className="sim-graph__readout num">{hoverReadout}</p> : null}
        {uiStep === 0 && !screenshot.active ? (
          <p className="field-description">{t('sim.graph.noData')}</p>
        ) : null}
        {showTable ? (
          <table className="sim-graph__table num">
            <thead>
              <tr>
                <th scope="col">{t('sim.graph.title')}</th>
                <th scope="col">{t('sim.graph.min')}</th>
                <th scope="col">{t('sim.graph.max')}</th>
                <th scope="col">{t('sim.graph.now')}</th>
              </tr>
            </thead>
            <tbody>
              {graphTable.map((row) => (
                <tr key={row.label}>
                  <th scope="row">{row.label}</th>
                  <td>{number(row.min, { maximumFractionDigits: 3 })}</td>
                  <td>{number(row.max, { maximumFractionDigits: 3 })}</td>
                  <td>{number(row.current, { maximumFractionDigits: 3 })}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : null}
      </section>

      <section
        className={`time-cluster glass${paused ? ' time-cluster--paused' : ''}`}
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
              onClick={stepOnce}
            >
              <IconArrowForward size={18} />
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
        <span className="sr-only num" data-testid="sim-hash">
          {uiHash}
        </span>
      </section>

      {!screenshot.active ? <div className="sim-hint glass">{t('sim.time.hint')}</div> : null}
    </div>
  );
}
