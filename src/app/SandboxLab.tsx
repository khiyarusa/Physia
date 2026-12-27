import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent as ReactDragEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent as ReactWheelEvent,
} from 'react';
import { guessInitialTier, type QualityTier } from '../config/quality';
import { RENDER_CONFIG } from '../config/render';
import { SANDBOX_CONFIG } from '../config/sandbox';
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
  addLogicNode,
  addWire,
  alignSelection,
  appendSpawnResult,
  copySelection,
  createSandboxDocument,
  danglingLogicNodeIds,
  deleteEntities,
  distributeSelection,
  duplicateSelection,
  ensureSandboxDocument,
  groupSelection,
  mirrorSelection,
  pasteClipboard,
  removeLogicNode,
  removeWire,
  setEntityTransform,
  toolParamDefaults,
  ungroupSelection,
  updateEntityOptions,
  type ClipboardPayload,
} from '../labs/sandbox/editor';
import { SpatialPickIndex } from '../labs/sandbox/picking';
import { SandboxProbeRecorder } from '../labs/sandbox/probes';
import { CATEGORY_KEYS, SANDBOX_CATEGORIES, getTool, searchTools } from '../labs/sandbox/registry';
import { toTierProbe, type Capabilities } from '../platform/capabilities';
import { createRenderer } from '../render/renderer';
import { SimulationClient } from '../sim/client';
import { SimulationEngine } from '../sim/engine';
import { HistoryTree, cloneScene } from '../sim/history';
import { createLogicNode, LOGIC_KINDS, portsForKind, validateLogic } from '../sim/logic';
import {
  exportSceneJson,
  importSceneJson,
  AutosaveStore,
  type AutosaveAdapter,
} from '../sim/persistence';
import { ensureRapier } from '../sim/solvers/rapier/init';
import {
  clearGallery,
  deleteGalleryItem,
  documentHash,
  duplicateGalleryItem,
  listGallery,
  saveToGallery,
  thumbnailForDoc,
  updateGalleryItem,
} from '../state/gallery';
import { useLabPanelState } from '../state/lab-panels';
import { useSettingsStore } from '../state/settings';
import { useToastStore } from '../state/toasts';
import { LabPanelCollapse, LabPanelTab } from './LabPanelTab';
import {
  initialTransforms,
  interpolatedMap,
  snapValue,
  sortedEntityIds,
  toSceneDescriptor,
} from './mechanics/helpers';
import { EnergyPanel } from './mechanics/Panels';
import { readScreenshotParams } from './screenshot-mode';
import type { SandboxCategory } from '../labs/sandbox/registry';
import type { RendererHandle } from '../render/types';
import type { EntityIR, LogicNodeIR, SceneDocument, Vec3 } from '../sim/ir';

const STARTER_RAW = import.meta.glob('../content/sandbox/*.physia.json', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;
type SandboxMode = 'edit' | 'play';

function starterEntries(): { file: string; doc: SceneDocument }[] {
  return Object.entries(STARTER_RAW)
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([path, raw]) => ({
      file: path.split('/').pop() ?? path,
      doc: ensureSandboxDocument(JSON.parse(raw) as SceneDocument),
    }));
}
function starterTitleKey(file: string): TranslationKey {
  const base = file.replace(/\.physia\.json$/, '');
  return `sandbox.starters.${base}` as TranslationKey;
}
function entityName(doc: SceneDocument, id: string | undefined): string {
  return doc.entities.find((e) => e.id === id)?.name ?? '—';
}
function transformMap(doc: SceneDocument) {
  return initialTransforms(doc) as unknown as Map<
    string,
    {
      position: readonly [number, number, number];
      quaternion: readonly [number, number, number, number];
    }
  >;
}

export function SandboxLab({ capabilities }: { readonly capabilities: Capabilities }) {
  const { t, language, number } = useI18n();
  const settings = useSettingsStore((s) => s.settings);
  const pushToast = useToastStore((s) => s.pushToast);
  const labels = useDialogLabels();
  const screenshot = useMemo(
    () => readScreenshotParams(typeof window === 'undefined' ? '' : window.location.search),
    [],
  );
  const starters = useMemo(() => starterEntries(), []);
  const debugEnabled =
    screenshot.active ||
    screenshot.debug ||
    import.meta.env.DEV ||
    (typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('debug') === '1');
  const initialScene = useMemo(() => {
    const scene = screenshot.scene ?? '';
    const starter = starters.find((s) => s.file.startsWith('01-')) ?? starters[0];
    const doc = starter ? cloneScene(starter.doc) : createSandboxDocument({ name: 'Sandbox' });
    return {
      doc,
      logicMode: scene === 'sandbox-wiring' ? 'wire' : 'edit',
      playMode: (scene === 'sandbox-play' ? 'play' : 'edit') as SandboxMode,
    };
  }, [screenshot.scene, starters]);

  const [doc, setDoc] = useState<SceneDocument>(initialScene.doc);
  const docRef = useRef(doc);
  docRef.current = doc;
  const historyRef = useRef(new HistoryTree(initialScene.doc));
  const [historyVersion, setHistoryVersion] = useState(0);
  const [selectedIds, setSelectedIds] = useState<readonly string[]>([]);
  const selectedRef = useRef<readonly string[]>(selectedIds);
  selectedRef.current = selectedIds;
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [logicMode, setLogicMode] = useState<'edit' | 'wire'>(
    initialScene.logicMode as 'edit' | 'wire',
  );
  const [playMode, setPlayMode] = useState<SandboxMode>('edit');
  const playModeRef = useRef(playMode);
  playModeRef.current = playMode;
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [inspectorOpen, setInspectorOpen] = useLabPanelState('sandbox', 'inspector');
  const [toolsOpen, setToolsOpen] = useState(false);
  const [playToolsOpen, setPlayToolsOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<SandboxCategory | 'all' | 'favorites' | 'recents'>(
    'all',
  );
  const [favorites, setFavorites] = useState<readonly string[]>([]);
  const [recents, setRecents] = useState<readonly string[]>([]);
  const [activeToolId, setActiveToolId] = useState<string | null>(null);
  const activeToolRef = useRef(activeToolId);
  activeToolRef.current = activeToolId;
  const [snapGrid, setSnapGrid] = useState<number>(SANDBOX_CONFIG.snap.defaultGridM);
  const [snapAngle, setSnapAngle] = useState<number>(SANDBOX_CONFIG.snap.defaultAngleDeg);
  const [snapEnabled, setSnapEnabled] = useState(true);
  const snapRef = useRef({ snapGrid, snapAngle, snapEnabled });
  snapRef.current = { snapGrid, snapAngle, snapEnabled };
  const [ghost, setGhost] = useState<{
    x: number;
    y: number;
    radius: number;
    overlap: boolean;
    toolId: string;
  } | null>(null);
  const ghostRef = useRef<{
    doc: SceneDocument;
    result: ReturnType<NonNullable<ReturnType<typeof getTool>>['spawn']>;
    overlap: boolean;
  } | null>(null);
  const [marquee, setMarquee] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(
    null,
  );
  const [pendingPort, setPendingPort] = useState<{
    nodeId: string;
    port: string;
    type: string;
  } | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [galleryQuery, setGalleryQuery] = useState('');
  const [gallerySort, setGallerySort] = useState<'recent' | 'name'>('recent');
  const [startersOpen, setStartersOpen] = useState(false);
  const [galleryItems, setGalleryItems] = useState(() => listGallery());
  const [recovery, setRecovery] = useState<{ doc: SceneDocument; source: string } | null>(null);
  const [savedState, setSavedState] = useState<'saved' | 'dirty' | 'autosaved'>('saved');
  const [playUi, setPlayUi] = useState({
    stepIndex: 0,
    simTime: 0,
    hash: '',
    paused: false,
    speed: 1,
    droppedMs: 0,
  });
  const [playTransforms, setPlayTransforms] = useState<
    ReadonlyMap<
      string,
      {
        position: readonly [number, number, number];
        quaternion: readonly [number, number, number, number];
      }
    >
  >(new Map());
  const [playDiagnostics, setPlayDiagnostics] =
    useState<ReturnType<SimulationEngine['mechanicsDiagnostics']>>(null);
  const [pulses, setPulses] = useState<ReadonlyMap<string, number>>(new Map());
  const [showEnergy, setShowEnergy] = useState(false);
  const [showVectors, setShowVectors] = useState(false);
  const [probeEntityId, setProbeEntityId] = useState<string | null>(null);
  const [probeSamples, setProbeSamples] = useState(0);
  const [wasmError, setWasmError] = useState(false);
  const [, setTick] = useState(0);
  const rerender = () => setTick((v) => v + 1);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const handleRef = useRef<RendererHandle | null>(null);
  const clientRef = useRef<SimulationClient | null>(null);
  const engineRef = useRef<SimulationEngine | null>(null);
  const playDocRef = useRef<SceneDocument | null>(null);
  const latestStateRef = useRef<{
    prev: Float64Array;
    curr: Float64Array;
    alpha: number;
    stepIndex: number;
    simTime: number;
    hash: string;
    droppedMs: number;
  } | null>(null);
  const lastUiRef = useRef(0);
  const dirtyRef = useRef(false);
  const pickIndexRef = useRef<{ doc: SceneDocument; index: SpatialPickIndex } | null>(null);
  const autosaveRef = useRef<AutosaveStore | null>(null);
  const autosaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const probeRef = useRef(new SandboxProbeRecorder());
  const docHashRef = useRef(documentHash(doc));
  docHashRef.current = documentHash(doc);
  const pausedRef = useRef(false);
  const speedRef = useRef(1);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const effectiveTheme = resolveTheme(settings.theme, isDarkSystemPreference());
  const reducedMotion = settings.reducedMotion || capabilities.prefersReducedMotion;
  const initialTier: QualityTier =
    screenshot.tier ??
    (settings.quality !== 'auto'
      ? settings.quality
      : (guessInitialTier(toTierProbe(capabilities)) ?? 'low'));

  function currentPickIndex(): SpatialPickIndex {
    if (!pickIndexRef.current || pickIndexRef.current.doc !== docRef.current) {
      pickIndexRef.current = { doc: docRef.current, index: new SpatialPickIndex(docRef.current) };
    }
    return pickIndexRef.current.index;
  }

  function commit(
    label: { fa: string; en: string },
    next: SceneDocument,
    options?: { coalesceKey?: string; checkpoint?: string },
  ): void {
    const checked = ensureSandboxDocument(next);
    historyRef.current.commit(label, checked, { nowMs: performance.now(), ...(options ?? {}) });
    docRef.current = checked;
    setDoc(checked);
    setHistoryVersion((v) => v + 1);
    setSavedState('dirty');
    dirtyRef.current = true;
    setSelectedIds((ids) => ids.filter((id) => checked.entities.some((e) => e.id === id)));
    scheduleAutosave();
  }

  function scheduleAutosave(): void {
    if (screenshot.active) return;
    if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);
    autosaveTimerRef.current = setTimeout(() => {
      autosaveRef.current?.save(docRef.current);
      setSavedState('autosaved');
    }, SANDBOX_CONFIG.autosave.debounceMs);
  }

  function applyHistory(next: SceneDocument | null): void {
    if (!next) return;
    docRef.current = next;
    setDoc(next);
    setHistoryVersion((v) => v + 1);
    setSelectedIds((ids) => ids.filter((id) => next.entities.some((e) => e.id === id)));
    setSelectedNodeId((id) => (id && (next.logic ?? []).some((n) => n.id === id) ? id : null));
    setSavedState('dirty');
    dirtyRef.current = true;
    scheduleAutosave();
  }

  function selectIds(ids: readonly string[]): void {
    setSelectedIds(ids);
    setSelectedNodeId(null);
    setFieldError(null);
  }

  function recordRecent(toolId: string): void {
    setRecents((prev) => [toolId, ...prev.filter((id) => id !== toolId)].slice(0, 6));
  }

  async function startPlay(announceLoading = true): Promise<void> {
    if (playModeRef.current === 'play') return;
    setWasmError(false);
    setWasmLoading(true);
    if (announceLoading) pushToast('sandbox.toast.playNeedsRapier');
    try {
      await ensureRapier();
      setWasmLoading(false);
      const playDoc = cloneScene(docRef.current);
      playDocRef.current = playDoc;
      latestStateRef.current = null;
      probeRef.current.reset();
      setProbeSamples(0);
      pausedRef.current = false;
      speedRef.current = 1;
      setPlayUi({ stepIndex: 0, simTime: 0, hash: '', paused: false, speed: 1, droppedMs: 0 });
      setPlayTransforms(transformMap(playDoc));
      setPlayDiagnostics(null);
      setPlayMode('play');
      playModeRef.current = 'play';
      setSelectedNodeId(null);
      setPendingPort(null);
      handleRef.current?.setScene(toSceneDescriptor(playDoc, effectiveTheme, false));
      handleRef.current?.setTransforms(initialTransforms(playDoc));
      if (screenshot.active) {
        const engine = new SimulationEngine(playDoc);
        engineRef.current = engine;
        const time = screenshot.time ?? 1.2;
        const steps = Math.max(0, Math.round(time * playDoc.environment.dtHz));
        for (let i = 0; i < steps; i += 1) engine.stepOnce();
        const buffers = engine.getStateBuffers();
        latestStateRef.current = {
          prev: buffers.prev,
          curr: buffers.curr,
          alpha: 0,
          stepIndex: buffers.stepIndex,
          simTime: buffers.simTime,
          hash: buffers.hash,
          droppedMs: buffers.droppedMs,
        };
        setPlayTransforms(engine.interpolatedTransforms(0) as never);
        setPlayDiagnostics(engine.mechanicsDiagnostics());
        setPlayUi({
          stepIndex: buffers.stepIndex,
          simTime: buffers.simTime,
          hash: buffers.hash,
          paused: true,
          speed: 1,
          droppedMs: 0,
        });
        handleRef.current?.setTransforms(engine.interpolatedTransforms(0));
        for (let i = 0; i < 3; i += 1) handleRef.current?.renderAt(time);
        publishBridge();
        return;
      }
      const client = new SimulationClient(playDoc, {
        preferWorker: true,
        pingMs: SIM_CONFIG.worker.pingMs,
        onState: (reply) => handlePlayState(reply),
        onError: (err) => pushToast('sim.worker.error', { reason: tType(err.messageKey) }),
        onFallback: () => pushToast('mech.wasm.fallbackMain'),
        onWorkerRestart: () => pushToast('sim.worker.restarted'),
      });
      clientRef.current = client;
    } catch {
      setWasmLoading(false);
      setWasmError(true);
      setPlayMode('edit');
      playModeRef.current = 'edit';
      pushToast('sandbox.toast.playFailed');
    }
  }

  function tType(key: string): string {
    return t((key || 'sandbox.toast.playFailed') as TranslationKey);
  }

  function handlePlayState(reply: {
    prev: Float64Array;
    curr: Float64Array;
    alpha: number;
    stepIndex: number;
    simTime: number;
    hash: string;
    droppedMs: number;
    diagnostics?: ReturnType<SimulationEngine['mechanicsDiagnostics']>;
    entities?: readonly EntityIR[];
    events?: {
      contacts?: readonly { a: string; b: string; impulse: number }[];
      logicPulses?: readonly string[];
    };
  }): void {
    const playDoc = playDocRef.current;
    if (!playDoc) return;
    if (reply.entities && reply.entities.length !== (playDoc.entities?.length ?? 0)) {
      playDocRef.current = { ...playDoc, entities: [...reply.entities] } as SceneDocument;
      handleRef.current?.setScene(toSceneDescriptor(playDocRef.current, effectiveTheme, false));
    }
    const activeDoc = playDocRef.current ?? playDoc;
    latestStateRef.current = {
      prev: reply.prev,
      curr: reply.curr,
      alpha: reply.alpha,
      stepIndex: reply.stepIndex,
      simTime: reply.simTime,
      hash: reply.hash,
      droppedMs: reply.droppedMs,
    };
    const ids = sortedEntityIds(activeDoc);
    if (reply.curr.length === ids.length * 13) {
      const transforms = new Map<
        string,
        { position: Vec3; quaternion: readonly [number, number, number, number] }
      >();
      ids.forEach((id, index) => {
        const b = index * 13;
        transforms.set(id, {
          position: [reply.curr[b] ?? 0, reply.curr[b + 1] ?? 0, reply.curr[b + 2] ?? 0],
          quaternion: [
            reply.curr[b + 3] ?? 0,
            reply.curr[b + 4] ?? 0,
            reply.curr[b + 5] ?? 0,
            reply.curr[b + 6] ?? 1,
          ],
        });
      });
      setPlayTransforms(transforms);
      const probeId = probeEntityId ?? selectedRef.current[0];
      if (probeId) {
        const p = transforms.get(probeId)?.position;
        const idx = ids.indexOf(probeId) * 13;
        const vx = reply.curr[idx + 7] ?? 0,
          vy = reply.curr[idx + 8] ?? 0,
          vz = reply.curr[idx + 9] ?? 0;
        if (p) {
          probeRef.current.record({
            time: reply.simTime,
            x: p[0],
            y: p[1],
            speed: Math.hypot(vx, vy, vz),
          });
          setProbeSamples(probeRef.current.all().length);
        }
      }
    }
    if (reply.events?.logicPulses?.length) {
      const nowMs = performance.now();
      setPulses((prev) => {
        const next = new Map(prev);
        for (const id of reply.events?.logicPulses ?? [])
          next.set(id, nowMs + SANDBOX_CONFIG.logic.pulseMs);
        return next;
      });
    }
    const now = performance.now();
    if (now - lastUiRef.current >= SIM_CONFIG.ui.uiTickMs || reply.stepIndex === 0) {
      lastUiRef.current = now;
      setPlayDiagnostics(reply.diagnostics ?? null);
      setPlayUi({
        stepIndex: reply.stepIndex,
        simTime: reply.simTime,
        hash: reply.hash,
        paused: pausedRef.current,
        speed: speedRef.current,
        droppedMs: reply.droppedMs,
      });
      setProbeSamples(probeRef.current.all().length);
      publishBridge();
    }
  }

  function stopPlay(): void {
    clientRef.current?.dispose();
    clientRef.current = null;
    engineRef.current?.dispose();
    engineRef.current = null;
    playDocRef.current = null;
    latestStateRef.current = null;
    setPlayMode('edit');
    playModeRef.current = 'edit';
    setPulses(new Map());
    setPlayTransforms(new Map());
    setPlayDiagnostics(null);
    handleRef.current?.setScene(toSceneDescriptor(docRef.current, effectiveTheme, false));
    handleRef.current?.setTransforms(initialTransforms(docRef.current));
    pushToast('sandbox.toast.stop');
    publishBridge();
  }

  function keepResult(): void {
    const state = latestStateRef.current;
    const activeDoc = playDocRef.current;
    if (!state || !activeDoc) {
      stopPlay();
      return;
    }
    const ids = sortedEntityIds(activeDoc);
    const entities = docRef.current.entities;
    let matched = 0;
    let mismatch = false;
    const updated = cloneScene(docRef.current);
    for (let i = 0; i < ids.length; i += 1) {
      const target = updated.entities.find((e) => e.id === ids[i]);
      if (!target) {
        mismatch = true;
        continue;
      }
      const b = i * 13;
      if (b + 12 >= state.curr.length) {
        mismatch = true;
        break;
      }
      const p: Vec3 = [state.curr[b] ?? 0, state.curr[b + 1] ?? 0, state.curr[b + 2] ?? 0];
      const q: [number, number, number, number] = [
        state.curr[b + 3] ?? 0,
        state.curr[b + 4] ?? 0,
        state.curr[b + 5] ?? 0,
        state.curr[b + 6] ?? 1,
      ];
      target.position = p;
      target.orientation = q;
      target.velocity = [state.curr[b + 7] ?? 0, state.curr[b + 8] ?? 0, state.curr[b + 9] ?? 0];
      target.angularVelocity = [
        state.curr[b + 10] ?? 0,
        state.curr[b + 11] ?? 0,
        state.curr[b + 12] ?? 0,
      ];
      matched += 1;
    }
    if (mismatch || matched !== entities.length)
      pushToast('sandbox.toast.keepPartial', { count: number(matched) });
    else pushToast('sandbox.toast.keepResult');
    commit({ fa: 'نگه‌داشت نتیجهٔ اجرا', en: 'Keep result' }, updated);
    stopPlay();
  }

  function publishBridge(): void {
    if (!debugEnabled || typeof window === 'undefined') return;
    const state = latestStateRef.current;
    window.__physiaSandbox = {
      mode: playModeRef.current,
      logicMode,
      docHash: documentHash(docRef.current),
      selectedIds: selectedRef.current,
      stepIndex: state?.stepIndex ?? 0,
      simTime: state?.simTime ?? 0,
      hash: state?.hash ?? '',
      objects: docRef.current.entities.length,
      logicNodes: (docRef.current.logic ?? []).length,
      wires: (docRef.current.wires ?? []).length,
      logicValid: validateLogic(docRef.current).valid,
    };
  }

  function loadSceneSafe(nextDoc: SceneDocument): void {
    const clean = ensureSandboxDocument(nextDoc);
    historyRef.current = new HistoryTree(clean);
    docRef.current = clean;
    setDoc(clean);
    setHistoryVersion((v) => v + 1);
    setSelectedIds([]);
    setSelectedNodeId(null);
    setPendingPort(null);
    setSavedState('saved');
    dirtyRef.current = false;
    handleRef.current?.setScene(toSceneDescriptor(clean, effectiveTheme, false));
    handleRef.current?.setTransforms(initialTransforms(clean));
    publishBridge();
  }

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    return () => {
      void mq;
    };
  }, []);

  useEffect(() => {
    const prefix = SANDBOX_CONFIG.autosave.storagePrefix;
    const adapter: AutosaveAdapter = {
      read: (key) => {
        try {
          return window.localStorage.getItem(prefix + key);
        } catch {
          return null;
        }
      },
      write: (key, value) => {
        try {
          window.localStorage.setItem(prefix + key, value);
        } catch {
          /* ignore */
        }
      },
      remove: (key) => {
        try {
          window.localStorage.removeItem(prefix + key);
        } catch {
          /* ignore */
        }
      },
    };
    autosaveRef.current = new AutosaveStore(adapter);
    if (!screenshot.active) {
      try {
        const existing = adapter.read('autosave.1');
        if (existing) {
          const loaded = autosaveRef.current.load();
          if (loaded)
            setRecovery({ doc: ensureSandboxDocument(loaded.doc), source: loaded.recoveredFrom });
        }
      } catch {
        /* ignore */
      }
    }
    return () => {
      if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let cancelled = false;
    try {
      const handle = createRenderer({
        canvas,
        tier: initialTier,
        theme: effectiveTheme,
        accentHex: '#16A34A',
        screenshotMode: screenshot.active,
        reducedMotion,
        colorBlindPalette: settings.colorBlindPalette,
        adaptiveEnabled: false,
        ...(screenshot.active ? { fixedDpr: 1 } : {}),
        ...(screenshot.active ? { fixedTime: screenshot.time ?? 1.2 } : {}),
        onShaderFallback: () => pushToast('render.shaderFallback'),
        ...(screenshot.active
          ? {}
          : {
              onBeforeFrame: (_time: number, dtSeconds: number) => {
                if (playModeRef.current === 'play' && clientRef.current)
                  clientRef.current.advance(dtSeconds * 1000, speedRef.current);
                const state = latestStateRef.current;
                const h = handleRef.current;
                if (playModeRef.current === 'play' && state && h) {
                  const activeDoc = playDocRef.current ?? docRef.current;
                  if (state.curr.length === sortedEntityIds(activeDoc).length * 13) {
                    h.setTransforms(
                      interpolatedMap(activeDoc, state.prev, state.curr, state.alpha) as never,
                    );
                  }
                }
              },
            }),
      });
      handleRef.current = handle;
      handle.setScene(toSceneDescriptor(docRef.current, effectiveTheme, false));
      handle.setTransforms(initialTransforms(docRef.current));
      if (!screenshot.active) setReady(true);
      if (screenshot.active) {
        if (initialScene.playMode === 'play') void startPlayForScreenshot();
        else {
          for (let i = 0; i < 3; i += 1) handle.renderAt(screenshot.time ?? 1.2);
          handle.renderAt(screenshot.time ?? 1.2);
          setReadyForScreenshot();
        }
      }
    } catch {
      setWasmError(true);
    }
    return () => {
      cancelled = true;
      handleRef.current?.dispose();
      handleRef.current = null;
      void cancelled;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function startPlayForScreenshot(): Promise<void> {
    await ensureRapier();
    await startPlay(false);
    setReadyForScreenshot();
  }
  function setReadyForScreenshot(): void {
    stageRef.current?.setAttribute('data-render-ready', 'true');
    publishBridge();
  }

  useEffect(() => {
    if (!handleRef.current || playModeRef.current === 'play') return;
    handleRef.current.setScene(toSceneDescriptor(doc, effectiveTheme, false));
    handleRef.current.setTransforms(initialTransforms(doc));
    publishBridge();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc, effectiveTheme]);

  useEffect(() => {
    if (screenshot.active) return;
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest('input,select,textarea,[contenteditable="true"]')) return;
      if (event.key === 'Delete' || event.key === 'Backspace') {
        if (selectedIds.length > 0 && playMode === 'edit') {
          event.preventDefault();
          deleteSelected();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  function deleteSelected(): void {
    if (selectedIds.length === 0) return;
    const next = deleteEntities(docRef.current, selectedIds);
    commit({ fa: 'حذف', en: 'Delete' }, next);
    selectIds([]);
    pushToast('sandbox.toast.deleted', { count: number(selectedIds.length) });
  }
  function duplicateSelected(): void {
    if (selectedIds.length === 0) return;
    const res = duplicateSelection(docRef.current, selectedIds);
    commit({ fa: 'تکثیر', en: 'Duplicate' }, res.doc);
    selectIds(res.newIds);
    pushToast('sandbox.toast.duplicated', { count: number(res.newIds.length) });
  }
  function groupSelected(): void {
    const next = groupSelection(
      docRef.current,
      selectedIds,
      `Group ${(docRef.current.groups?.length ?? 0) + 1}`,
    );
    commit({ fa: 'گروه', en: 'Group' }, next);
    pushToast('sandbox.toast.grouped', { count: number(selectedIds.length) });
  }
  function ungroupSelected(): void {
    commit({ fa: 'جداسازی گروه', en: 'Ungroup' }, ungroupSelection(docRef.current, selectedIds));
    pushToast('sandbox.toast.ungrouped');
  }
  function alignSelected(mode: 'x-center' | 'y-center'): void {
    commit({ fa: 'تراز', en: 'Align' }, alignSelection(docRef.current, selectedIds, mode));
    pushToast('sandbox.toast.aligned');
  }
  function distributeSelected(): void {
    commit(
      { fa: 'پخش یکنواخت', en: 'Distribute' },
      distributeSelection(docRef.current, selectedIds, 0),
    );
    pushToast('sandbox.toast.distributed');
  }
  function mirrorSelected(): void {
    commit({ fa: 'قرینه', en: 'Mirror' }, mirrorSelection(docRef.current, selectedIds, 0));
    pushToast('sandbox.toast.mirrored');
  }
  function copySelected(): void {
    if (selectedIds.length === 0) return;
    const payload = copySelection(docRef.current, selectedIds);
    try {
      navigator.clipboard?.writeText(JSON.stringify(payload));
    } catch {
      /* ignore */
    }
    clipboardRef.current = payload;
    pushToast('sandbox.toast.copied', { count: number(selectedIds.length) });
  }
  const clipboardRef = useRef<ClipboardPayload | null>(null);
  function pasteSelected(): void {
    if (!clipboardRef.current) return;
    const res = pasteClipboard(docRef.current, clipboardRef.current);
    commit({ fa: 'چسباندن', en: 'Paste' }, res.doc);
    selectIds(res.newIds);
    pushToast('sandbox.toast.pasted', { count: number(res.newIds.length) });
  }
  function createCheckpoint(): void {
    const n = historyRef.current.allNodes().filter((node) => node.checkpoint).length + 1;
    const name = `cp-${n}`;
    historyRef.current.checkpoint(name, {
      fa: `نقطهٔ ذخیرهٔ ${n}`,
      en: `Checkpoint ${n}`,
      nowMs: performance.now(),
    });
    setHistoryVersion((v) => v + 1);
    pushToast('sandbox.toast.checkpoint', { name });
  }
  function undo(): void {
    applyHistory(historyRef.current.undo());
  }
  function redo(): void {
    applyHistory(historyRef.current.redo());
  }

  function placeFromTool(toolId: string, clientX: number, clientY: number): void {
    const tool = getTool(toolId);
    const handle = handleRef.current;
    if (!tool || !handle) return;
    if (docRef.current.entities.length >= SANDBOX_CONFIG.limits.maxObjects) {
      pushToast('sandbox.toast.maxObjects', { count: number(SANDBOX_CONFIG.limits.maxObjects) });
      return;
    }
    const ray = handle.screenToRay(clientX, clientY);
    if (!ray) return;
    const tY = (tool.defaultSize[1] / 2 + 0.35 - ray.origin[1]) / (ray.direction[1] || -1e-6);
    let point: Vec3 =
      tY > 0
        ? [
            ray.origin[0] + ray.direction[0] * tY,
            tool.defaultSize[1] / 2 + 0.35,
            ray.origin[2] + ray.direction[2] * tY,
          ]
        : [0, 1, 0];
    const { snapGrid: grid, snapAngle: angleStep, snapEnabled: snap } = snapRef.current;
    if (snap) point = [snapValue(point[0], grid), point[1], snapValue(point[2], grid)];
    const result = tool.spawn({ id: toolId, position: point, rotationDeg: 0, doc: docRef.current });
    const overlap = result.entities.some((candidate) => {
      const aMin = candidate.position.map(
        (v, axis) => v - (candidate.appearance.size[axis] ?? 0) / 2,
      );
      const aMax = candidate.position.map(
        (v, axis) => v + (candidate.appearance.size[axis] ?? 0) / 2,
      );
      return docRef.current.entities.some((other) => {
        if (other.id === 'floor') return false;
        const bMin = other.position.map((v, axis) => v - (other.appearance.size[axis] ?? 0) / 2);
        const bMax = other.position.map((v, axis) => v + (other.appearance.size[axis] ?? 0) / 2);
        return [0, 1, 2].every(
          (axis) =>
            (aMin[axis] ?? 0) < (bMax[axis] ?? 0) - 0.001 &&
            (aMax[axis] ?? 0) > (bMin[axis] ?? 0) + 0.001,
        );
      });
    });
    void angleStep;
    const toolName = t(tool.nameKey as TranslationKey);
    commit(
      { fa: `گذاشتن ${toolName}`, en: `Place ${toolName}` },
      appendSpawnResult(docRef.current, result),
    );
    selectIds([result.mainId]);
    recordRecent(toolId);
    pushToast(overlap ? 'sandbox.toast.overlap' : 'sandbox.toast.placed');
  }

  function updateGhost(event: ReactPointerEvent<HTMLDivElement>): void {
    const toolId = activeToolRef.current;
    const handle = handleRef.current;
    if (!toolId || !handle) {
      setGhost(null);
      ghostRef.current = null;
      return;
    }
    const tool = getTool(toolId);
    const ray = handle.screenToRay(event.clientX, event.clientY);
    if (!tool || !ray) return;
    const tY = (tool.defaultSize[1] / 2 + 0.35 - ray.origin[1]) / (ray.direction[1] || -1e-6);
    let point: Vec3 =
      tY > 0
        ? [
            ray.origin[0] + ray.direction[0] * tY,
            tool.defaultSize[1] / 2 + 0.35,
            ray.origin[2] + ray.direction[2] * tY,
          ]
        : [0, 1, 0];
    const { snapGrid: grid, snapEnabled: snap } = snapRef.current;
    if (snap) point = [snapValue(point[0], grid), point[1], snapValue(point[2], grid)];
    const result = tool.spawn({ id: toolId, position: point, rotationDeg: 0, doc: docRef.current });
    const main = result.entities.find((e) => e.id === result.mainId) ?? result.entities[0];
    if (!main) return;
    const center = handle.projectToScreen(main.position);
    const edge = handle.projectToScreen([
      main.position[0] + Math.max(...main.appearance.size) / 2,
      main.position[1],
      main.position[2],
    ]);
    const overlap = docRef.current.entities.some((other) => {
      if (other.id === 'floor') return false;
      return [0, 1, 2].every(
        (axis) =>
          Math.abs((main.position[axis] ?? 0) - (other.position[axis] ?? 0)) <
          ((main.appearance.size[axis] ?? 0) + (other.appearance.size[axis] ?? 0)) / 2 - 0.01,
      );
    });
    ghostRef.current = { doc: docRef.current, result, overlap };
    if (center?.visible)
      setGhost({
        x: center.x,
        y: center.y,
        radius: edge ? Math.max(10, Math.hypot(edge.x - center.x, edge.y - center.y)) : 22,
        overlap,
        toolId,
      });
  }

  type Gesture =
    | { readonly kind: 'orbit' | 'pan'; pointerId: number; lastX: number; lastY: number }
    | { readonly kind: 'marquee'; pointerId: number; x0: number; y0: number }
    | {
        readonly kind: 'gizmo';
        pointerId: number;
        mode: 'x' | 'y' | 'rotate' | 'scale';
        entityId: string;
        baseDoc: SceneDocument;
        startX: number;
        startY: number;
        startPos: Vec3;
        startRot: number;
        startSize: Vec3;
        axisX: number;
        axisY: number;
        axisPx: number;
      }
    | {
        readonly kind: 'grab';
        pointerId: number;
        entityId: string;
        planePoint: Vec3;
        planeNormal: Vec3;
        lastTarget: Vec3;
      };
  const gestureRef = useRef<Gesture | null>(null);
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchRef = useRef<number | null>(null);
  const [ready, setReady] = useState(false);
  const [wasmLoading, setWasmLoading] = useState(false);

  function gizmoScreen() {
    const handle = handleRef.current;
    const id = selectedIds[0];
    const entity = docRef.current.entities.find((e) => e.id === id);
    if (
      !handle ||
      !entity ||
      selectedIds.length !== 1 ||
      playMode === 'play' ||
      logicMode === 'wire'
    )
      return null;
    const center = handle.projectToScreen(entity.position);
    if (!center?.visible) return null;
    const px = handle.projectToScreen([
      entity.position[0] + 1,
      entity.position[1],
      entity.position[2],
    ]);
    const py = handle.projectToScreen([
      entity.position[0],
      entity.position[1] + 1,
      entity.position[2],
    ]);
    const rz = handle.projectToScreen([
      entity.position[0] + Math.cos(0.8),
      entity.position[1] + Math.sin(0.8),
      entity.position[2],
    ]);
    if (!px || !py || !rz) return null;
    const ax = px.x - center.x,
      ay = px.y - center.y;
    const bx = py.x - center.x,
      by = py.y - center.y;
    const axisLen = Math.max(8, Math.hypot(ax, ay));
    const axisYLen = Math.max(8, Math.hypot(bx, by));
    const ringR = SANDBOX_CONFIG.gizmo.rotateRadiusPx;
    return {
      center: { x: center.x, y: center.y },
      xTip: {
        x: center.x + (ax / axisLen) * SANDBOX_CONFIG.gizmo.axisLengthPx,
        y: center.y + (ay / axisLen) * SANDBOX_CONFIG.gizmo.axisLengthPx,
      },
      yTip: {
        x: center.x + (bx / axisYLen) * SANDBOX_CONFIG.gizmo.axisLengthPx,
        y: center.y + (by / axisYLen) * SANDBOX_CONFIG.gizmo.axisLengthPx,
      },
      axisX: ax / axisLen,
      axisY: ay / axisLen,
      axisPx: axisLen,
      ring: { x: center.x + ringR, y: center.y },
      ringR,
      scale: { x: center.x + ringR * 0.72, y: center.y + ringR * 0.72 },
      entity,
    };
  }

  function onPointerDown(event: ReactPointerEvent<HTMLDivElement>): void {
    if (event.target !== canvasRef.current) return;
    stageRef.current?.focus();
    try {
      stageRef.current?.setPointerCapture(event.pointerId);
    } catch {
      /* ignore */
    }
    pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointersRef.current.size === 2) {
      const pts = [...pointersRef.current.values()];
      if (pts[0] && pts[1]) pinchRef.current = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      return;
    }
    const handle = handleRef.current;
    if (!handle) return;
    if (playMode === 'play') {
      const ray = handle.screenToRay(event.clientX, event.clientY);
      if (!ray) return;
      const hit = currentPickIndex().pick(ray.origin, ray.direction, 200);
      if (hit) {
        selectIds([hit.entityId]);
        const state = latestStateRef.current;
        const activeDoc = playDocRef.current;
        if (state && activeDoc) {
          const ids = sortedEntityIds(activeDoc);
          const idx = ids.indexOf(hit.entityId) * 13;
          if (idx >= 0) {
            const planePoint: Vec3 = [
              state.curr[idx] ?? 0,
              state.curr[idx + 1] ?? 0,
              state.curr[idx + 2] ?? 0,
            ];
            const planeNormal: Vec3 = [ray.direction[0], ray.direction[1], ray.direction[2]];
            gestureRef.current = {
              kind: 'grab',
              pointerId: event.pointerId,
              entityId: hit.entityId,
              planePoint,
              planeNormal,
              lastTarget: planePoint,
            };
            clientRef.current?.command({
              type: 'grab',
              entityId: hit.entityId,
              target: planePoint,
            });
          }
        }
      } else selectIds([]);
      return;
    }
    if (logicMode === 'wire') return;
    if (activeToolRef.current) {
      updateGhost(event);
      if (ghostRef.current) {
        placeFromTool(activeToolRef.current, event.clientX, event.clientY);
        setGhost(null);
      }
      return;
    }
    const g = gizmoScreen();
    if (g) {
      const near = (p: { x: number; y: number }, r: number) =>
        Math.hypot(p.x - event.clientX, p.y - event.clientY) <= r;
      const hitR =
        event.pointerType === 'touch'
          ? SANDBOX_CONFIG.gizmo.touchHitPx
          : SANDBOX_CONFIG.gizmo.handleHitPx;
      let mode: 'x' | 'y' | 'rotate' | 'scale' | null = null;
      if (near(g.xTip, hitR)) mode = 'x';
      else if (near(g.yTip, hitR)) mode = 'y';
      else if (near(g.ring, hitR)) mode = 'rotate';
      else if (near(g.scale, hitR)) mode = 'scale';
      if (mode) {
        gestureRef.current = {
          kind: 'gizmo',
          pointerId: event.pointerId,
          mode,
          entityId: g.entity.id,
          baseDoc: docRef.current,
          startX: event.clientX,
          startY: event.clientY,
          startPos: [...g.entity.position] as Vec3,
          startRot:
            (2 * Math.atan2(g.entity.orientation?.[2] ?? 0, g.entity.orientation?.[3] ?? 1) * 180) /
            Math.PI,
          startSize: [...g.entity.appearance.size] as Vec3,
          axisX: g.axisX,
          axisY: g.axisY,
          axisPx: g.axisPx,
        };
        return;
      }
    }
    if (event.button === 2 || event.altKey || event.pointerType === 'touch') {
      gestureRef.current = {
        kind: event.button === 2 ? 'pan' : 'orbit',
        pointerId: event.pointerId,
        lastX: event.clientX,
        lastY: event.clientY,
      };
      return;
    }
    const ray = handle.screenToRay(event.clientX, event.clientY);
    const hit = ray ? currentPickIndex().pick(ray.origin, ray.direction, 200) : null;
    if (hit) {
      let nextSelection: readonly string[];
      if (event.shiftKey || event.metaKey || event.ctrlKey) {
        nextSelection = selectedIds.includes(hit.entityId)
          ? selectedIds.filter((id) => id !== hit.entityId)
          : [...selectedIds, hit.entityId];
      } else {
        nextSelection = selectedIds.includes(hit.entityId) ? selectedIds : [hit.entityId];
      }
      selectIds(nextSelection);
      if (nextSelection.length === 1 && ray) {
        const entity = docRef.current.entities.find((e) => e.id === hit.entityId);
        if (entity) {
          setGhost(null);
          // Drag body on horizontal plane (Alt/right used orbit/pan).
          gestureRef.current = {
            kind: 'gizmo',
            pointerId: event.pointerId,
            mode: 'x',
            entityId: entity.id,
            baseDoc: docRef.current,
            startX: event.clientX,
            startY: event.clientY,
            startPos: [...entity.position] as Vec3,
            startRot: 0,
            startSize: [...entity.appearance.size] as Vec3,
            axisX: 0,
            axisY: 0,
            axisPx: 0,
          };
          gestureRef.current = null;
          const planeHit = rayAtGround(ray.origin, ray.direction, entity.position[1]);
          if (planeHit) {
            bodyDragRef.current = {
              startDoc: docRef.current,
              entityId: entity.id,
              startWorld: planeHit,
              startPos: [...entity.position] as Vec3,
            };
          }
        }
      }
      return;
    }
    gestureRef.current = {
      kind: 'marquee',
      pointerId: event.pointerId,
      x0: event.clientX,
      y0: event.clientY,
    };
    setMarquee({ x0: event.clientX, y0: event.clientY, x1: event.clientX, y1: event.clientY });
  }
  const bodyDragRef = useRef<{
    startDoc: SceneDocument;
    entityId: string;
    startWorld: Vec3;
    startPos: Vec3;
  } | null>(null);

  function rayAtGround(
    origin: readonly [number, number, number],
    direction: readonly [number, number, number],
    y: number,
  ): Vec3 | null {
    if (Math.abs(direction[1]) < 1e-5) return null;
    const t = (y - origin[1]) / direction[1];
    if (t <= 0) return null;
    return [origin[0] + direction[0] * t, y, origin[2] + direction[2] * t];
  }

  function onPointerMove(event: ReactPointerEvent<HTMLDivElement>): void {
    pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const handle = handleRef.current;
    if (!handle) return;
    if (pointersRef.current.size === 2) {
      const pts = [...pointersRef.current.values()];
      if (pts[0] && pts[1]) {
        const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        if (pinchRef.current && pinchRef.current > 0)
          handle.zoomBy(Math.log(d / pinchRef.current) / Math.log(RENDER_CONFIG.camera.zoomFactor));
        pinchRef.current = d;
      }
      return;
    }
    if (playMode === 'edit' && activeToolRef.current) {
      updateGhost(event);
      return;
    }
    const gesture = gestureRef.current;
    if (gesture?.kind === 'grab' && playMode === 'play') {
      const ray = handle.screenToRay(event.clientX, event.clientY);
      if (!ray) return;
      const denom =
        ray.direction[0] * gesture.planeNormal[0] +
        ray.direction[1] * gesture.planeNormal[1] +
        ray.direction[2] * gesture.planeNormal[2];
      if (Math.abs(denom) < 1e-5) return;
      const t =
        ((gesture.planePoint[0] - ray.origin[0]) * gesture.planeNormal[0] +
          (gesture.planePoint[1] - ray.origin[1]) * gesture.planeNormal[1] +
          (gesture.planePoint[2] - ray.origin[2]) * gesture.planeNormal[2]) /
        denom;
      if (t > 0) {
        const target: Vec3 = [
          ray.origin[0] + ray.direction[0] * t,
          ray.origin[1] + ray.direction[1] * t,
          ray.origin[2] + ray.direction[2] * t,
        ];
        gesture.lastTarget = target;
        clientRef.current?.command({ type: 'grab', entityId: gesture.entityId, target });
      }
      return;
    }
    if (gesture?.kind === 'orbit' || gesture?.kind === 'pan') {
      const dx = event.clientX - gesture.lastX;
      const dy = event.clientY - gesture.lastY;
      gesture.lastX = event.clientX;
      gesture.lastY = event.clientY;
      if (gesture.kind === 'orbit')
        handle.orbitBy(
          -dx * RENDER_CONFIG.camera.orbitSpeed,
          -dy * RENDER_CONFIG.camera.orbitSpeed,
        );
      else handle.panBy(-dx, dy);
      rerender();
      return;
    }
    if (gesture?.kind === 'marquee') {
      setMarquee({ x0: gesture.x0, y0: gesture.y0, x1: event.clientX, y1: event.clientY });
      return;
    }
    if (gesture?.kind === 'gizmo') {
      const entity = docRef.current.entities.find((e) => e.id === gesture.entityId);
      if (!entity) return;
      const { snapGrid: grid, snapAngle: angleStep, snapEnabled: snapOn } = snapRef.current;
      const invert = event.altKey;
      let next = cloneScene(docRef.current);
      const dx = event.clientX - gesture.startX;
      const dy = event.clientY - gesture.startY;
      if (gesture.mode === 'x' || gesture.mode === 'y') {
        let delta =
          gesture.mode === 'x'
            ? dx / Math.max(8, gesture.axisPx)
            : -dy / Math.max(8, Math.max(8, gesture.axisPx * 0.8));
        if (snapOn && !invert) delta = snapValue(delta, grid);
        const pos: Vec3 = [...gesture.startPos] as Vec3;
        if (gesture.mode === 'x') pos[0] += delta;
        else pos[1] = Math.max(0.05, pos[1] + delta);
        next = setEntityTransform(next, gesture.entityId, { position: pos });
      } else if (gesture.mode === 'rotate') {
        let deg = gesture.startRot + dx * 0.5;
        if (snapOn && !invert) deg = snapValue(deg, angleStep);
        next = setEntityTransform(next, gesture.entityId, { rotationDeg: deg });
      } else {
        let factor = Math.max(0.2, 1 + dy / 100);
        if (snapOn && !invert) factor = Math.max(0.25, snapValue(factor, 0.25));
        const size: Vec3 = [
          gesture.startSize[0] * factor,
          gesture.startSize[1] * factor,
          gesture.startSize[2] * factor,
        ];
        next = setEntityTransform(next, gesture.entityId, { size });
      }
      const nextEntity = next.entities.find((e) => e.id === gesture.entityId);
      const live = nextEntity
        ? setEntityTransform(gesture.baseDoc, gesture.entityId, {
            position: nextEntity.position,
            rotationDeg:
              (2 *
                Math.atan2(nextEntity.orientation?.[2] ?? 0, nextEntity.orientation?.[3] ?? 1) *
                180) /
              Math.PI,
            size: nextEntity.appearance.size,
          })
        : gesture.baseDoc;
      docRef.current = live;
      setDoc(live);
      handle.setTransforms(initialTransforms(live));
      return;
    }
    if (bodyDragRef.current && playMode === 'edit') {
      const drag = bodyDragRef.current;
      const ray = handle.screenToRay(event.clientX, event.clientY);
      if (!ray) return;
      const hit = rayAtGround(ray.origin, ray.direction, drag.startPos[1]);
      if (!hit) return;
      const { snapGrid: grid, snapEnabled: snapOn } = snapRef.current;
      let pos: Vec3 = [
        drag.startPos[0] + hit[0] - drag.startWorld[0],
        drag.startPos[1],
        drag.startPos[2] + hit[2] - drag.startWorld[2],
      ];
      if (snapOn && !event.altKey) pos = [snapValue(pos[0], grid), pos[1], snapValue(pos[2], grid)];
      const live = setEntityTransform(drag.startDoc, drag.entityId, { position: pos });
      docRef.current = live;
      setDoc(live);
      handle.setTransforms(initialTransforms(live));
    }
  }

  function onPointerUp(event: ReactPointerEvent<HTMLDivElement>): void {
    pointersRef.current.delete(event.pointerId);
    pinchRef.current = null;
    const gesture = gestureRef.current;
    if (gesture?.kind === 'gizmo') {
      const entity = docRef.current.entities.find((e) => e.id === gesture.entityId);
      if (entity) {
        const base = gesture.baseDoc;
        const next = setEntityTransform(base, gesture.entityId, {
          position: entity.position,
          rotationDeg:
            (2 * Math.atan2(entity.orientation?.[2] ?? 0, entity.orientation?.[3] ?? 1) * 180) /
            Math.PI,
          size: entity.appearance.size,
        });
        commit({ fa: 'جابه‌جایی', en: 'Transform' }, next, {
          coalesceKey: `gizmo-${gesture.entityId}`,
        });
      }
      gestureRef.current = null;
    } else if (gesture?.kind === 'marquee') {
      const rect = marquee;
      const handle = handleRef.current;
      if (
        rect &&
        handle &&
        Math.abs(rect.x1 - rect.x0) > SANDBOX_CONFIG.selection.marqueeMinPx &&
        Math.abs(rect.y1 - rect.y0) > SANDBOX_CONFIG.selection.marqueeMinPx
      ) {
        const minX = Math.min(rect.x0, rect.x1),
          maxX = Math.max(rect.x0, rect.x1);
        const minY = Math.min(rect.y0, rect.y1),
          maxY = Math.max(rect.y0, rect.y1);
        const inside = docRef.current.entities
          .filter((e) => {
            const p = handle.projectToScreen(e.position);
            return p?.visible && p.x >= minX && p.x <= maxX && p.y >= minY && p.y <= maxY;
          })
          .map((e) => e.id);
        selectIds(inside);
      } else if (rect) {
        selectIds([]);
      }
      setMarquee(null);
      gestureRef.current = null;
    } else if (gesture?.kind === 'grab' && playMode === 'play') {
      clientRef.current?.command({ type: 'grab', entityId: gesture.entityId, target: null });
      gestureRef.current = null;
    } else {
      gestureRef.current = null;
    }
    if (bodyDragRef.current) {
      const drag = bodyDragRef.current;
      bodyDragRef.current = null;
      const liveEntity = docRef.current.entities.find((e) => e.id === drag.entityId);
      if (
        liveEntity &&
        Math.abs(liveEntity.position[0] - drag.startPos[0]) +
          Math.abs(liveEntity.position[2] - drag.startPos[2]) >
          1e-4
      ) {
        commit({ fa: 'جابه‌جایی', en: 'Move' }, docRef.current, {
          coalesceKey: `move-${drag.entityId}`,
        });
      }
    }
    try {
      stageRef.current?.releasePointerCapture(event.pointerId);
    } catch {
      /* ignore */
    }
  }

  function onWheel(event: ReactWheelEvent<HTMLDivElement>): void {
    event.preventDefault();
    handleRef.current?.zoomBy(event.deltaY > 0 ? 1 : -1);
    rerender();
  }

  function onDrop(event: ReactDragEvent<HTMLDivElement>): void {
    event.preventDefault();
    const toolId = event.dataTransfer.getData('text/plain');
    if (toolId && getTool(toolId)) placeFromTool(toolId, event.clientX, event.clientY);
  }

  function addNode(kind: (typeof LOGIC_KINDS)[number]): void {
    const current = docRef.current;
    const nodeId = `n-${(current.logic ?? []).length + 1}-${kind.replace(/\W/g, '')}`;
    if ((current.logic ?? []).length >= SANDBOX_CONFIG.logic.maxNodes) {
      pushToast('sandbox.toast.refused', { reason: t('sandbox.reason.maxNodes') });
      return;
    }
    const params: Record<string, number | string | boolean> = {};
    if (kind === 'timer') params.periodSec = SANDBOX_CONFIG.logic.timerDefaultSec;
    if (kind === 'counter') params.target = SANDBOX_CONFIG.logic.counterDefaultTarget;
    if (kind === 'sensor.speed') params.threshold = 2;
    if (kind === 'compare') {
      params.op = '>=';
      params.aValue = 0;
      params.bValue = 1;
    }
    if (kind === 'sensor.zone') {
      params.x = 0;
      params.y = 1;
      params.z = 0;
      params.width = 1.5;
      params.height = 1.5;
      params.depth = 1.5;
    }
    if (kind === 'action.spawn') {
      params.x = 0;
      params.y = 2;
      params.z = 0;
    }
    const bound = selectedIds[0];
    const node = createLogicNode(nodeId, kind, {
      ...(bound ? { boundObjectId: bound } : {}),
      position: [(current.logic ?? []).length * 22, ((current.logic ?? []).length % 3) * 26],
      params,
    });
    const next = addLogicNode(current, node);
    commit({ fa: `افزودن گرهٔ ${kind}`, en: `Add ${kind}` }, next);
    setSelectedNodeId(nodeId);
    selectIds([]);
  }

  function clickPort(node: LogicNodeIR, portId: string, direction: 'in' | 'out'): void {
    const ports = portsForKind(node.kind);
    const def = (direction === 'out' ? ports?.outputs : ports?.inputs)?.find(
      (p) => p.id === portId,
    );
    if (!def) return;
    if (!pendingPort) {
      if (direction === 'out') setPendingPort({ nodeId: node.id, port: portId, type: def.type });
      return;
    }
    if (direction === 'out') {
      setPendingPort({ nodeId: node.id, port: portId, type: def.type });
      return;
    }
    const wireId = `w-${(docRef.current.wires ?? []).length + 1}`;
    const res = addWire(docRef.current, {
      id: wireId,
      from: { nodeId: pendingPort.nodeId, port: pendingPort.port },
      to: { nodeId: node.id, port: portId },
    });
    setPendingPort(null);
    if (!res.ok) {
      const issue = res.issues[0];
      if (issue?.code === 'type-mismatch')
        pushToast('sandbox.logic.typeError', { from: pendingPort.type, to: def.type });
      else if (issue?.code === 'cycle')
        pushToast('sandbox.logic.cycleError', { path: issue.nodeIds.join(' → ') });
      else pushToast('sandbox.toast.refused', { reason: t('sandbox.reason.typeMismatch') });
      return;
    }
    commit({ fa: 'افزودن سیم', en: 'Add wire' }, res.doc);
    pushToast('sandbox.logic.connected');
  }

  function updateNode(
    node: LogicNodeIR,
    patch: {
      params?: Record<string, number | string | boolean>;
      boundObjectId?: string | undefined;
    },
  ): void {
    const next = cloneScene(docRef.current);
    next.logic = (next.logic ?? []).map((item) =>
      item.id === node.id
        ? {
            ...item,
            ...(patch.params ? { params: { ...item.params, ...patch.params } } : {}),
            ...(patch.boundObjectId !== undefined
              ? patch.boundObjectId
                ? { boundObjectId: patch.boundObjectId }
                : {}
              : {}),
          }
        : item,
    );
    commit({ fa: 'ویرایش گره', en: 'Edit node' }, next);
  }

  function syncFields(): void {
    const id = selectedIds[0];
    const entity = docRef.current.entities.find((e) => e.id === id);
    if (!entity) {
      setFields({});
      return;
    }
    const values: Record<string, string> = {
      px: String(entity.position[0]),
      py: String(entity.position[1]),
      pz: String(entity.position[2]),
      sx: String(entity.appearance.size[0]),
      sy: String(entity.appearance.size[1]),
      sz: String(entity.appearance.size[2]),
      rot: String(
        (2 * Math.atan2(entity.orientation?.[2] ?? 0, entity.orientation?.[3] ?? 1) * 180) /
          Math.PI,
      ),
    };
    for (const [key, value] of Object.entries(toolParamDefaults(entity)))
      values[`p:${key}`] = String(value);
    setFields(values);
    setFieldError(null);
  }

  useEffect(() => {
    syncFields(); /* eslint-disable-next-line react-hooks/exhaustive-deps */
  }, [selectedIds, doc]);

  function applyInspector(): void {
    const id = selectedIds[0];
    if (!id) return;
    const entity = docRef.current.entities.find((e) => e.id === id);
    if (!entity) return;
    const num = (key: string, min: number, max: number): number | null => {
      const value = Number(fields[key]);
      if (!Number.isFinite(value) || value < min || value > max) return null;
      return value;
    };
    const px = num('px', -50, 50),
      py = num('py', -50, 50),
      pz = num('pz', -50, 50);
    const sx = num(
      'sx',
      SANDBOX_CONFIG.limits.minObjectSizeM,
      SANDBOX_CONFIG.limits.maxObjectSizeM,
    );
    const sy = num(
      'sy',
      SANDBOX_CONFIG.limits.minObjectSizeM,
      SANDBOX_CONFIG.limits.maxObjectSizeM,
    );
    const sz = num(
      'sz',
      SANDBOX_CONFIG.limits.minObjectSizeM,
      SANDBOX_CONFIG.limits.maxObjectSizeM,
    );
    const rot = num('rot', -720, 720);
    if (
      px === null ||
      py === null ||
      pz === null ||
      sx === null ||
      sy === null ||
      sz === null ||
      rot === null
    ) {
      setFieldError(
        t('sim.inspector.invalid', {
          min: SANDBOX_CONFIG.limits.minObjectSizeM,
          max: SANDBOX_CONFIG.limits.maxObjectSizeM,
        }),
      );
      return;
    }
    let next = setEntityTransform(docRef.current, id, {
      position: [px, py, pz],
      rotationDeg: rot,
      size: [sx, sy, sz],
    });
    const tool = getTool(entity.toolId);
    const options: Record<string, number | string | boolean> = {};
    for (const schema of tool?.params ?? []) {
      const raw = fields[`p:${schema.key}`];
      if (raw === undefined) continue;
      if (schema.kind === 'number') {
        const v = Number(raw);
        if (!Number.isFinite(v)) {
          setFieldError(
            t('sim.inspector.invalid', { min: schema.min ?? -1e9, max: schema.max ?? 1e9 }),
          );
          return;
        }
        options[schema.key] = Math.min(schema.max ?? 1e9, Math.max(schema.min ?? -1e9, v));
      } else if (schema.kind === 'boolean') options[schema.key] = raw === 'true';
      else options[schema.key] = raw;
    }
    if (Object.keys(options).length > 0) next = updateEntityOptions(next, id, options);
    commit({ fa: 'ویرایش قطعه', en: 'Edit part' }, next);
    setFieldError(null);
  }

  function saveFile(): void {
    const blob = new Blob([exportSceneJson(docRef.current)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${docRef.current.name.replace(/\s+/g, '-').toLowerCase()}.physia.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setSavedState('saved');
    dirtyRef.current = false;
    pushToast('sandbox.toast.saved');
  }

  async function openFile(file: File | undefined): Promise<void> {
    if (!file) return;
    const text = await file.text();
    const res = importSceneJson(text);
    if (!res.ok || !res.doc) {
      pushToast('sandbox.toast.loadFailed', {
        reason: t((res.errors[0]?.messageKey ?? 'sim.error.corruptFile') as TranslationKey),
      });
      return;
    }
    loadSceneSafe(res.doc);
    pushToast('sandbox.toast.loaded');
    if (res.warnings.length > 0) pushToast(res.warnings[0]?.messageKey as TranslationKey);
  }

  function togglePlayPause(): void {
    if (playMode !== 'play') {
      void startPlay();
      return;
    }
    const next = !pausedRef.current;
    pausedRef.current = next;
    setPlayUi((u) => ({ ...u, paused: next }));
    clientRef.current?.setPaused(next);
    engineRef.current?.setPaused(next);
  }
  function stepPlay(): void {
    if (playMode !== 'play') return;
    pausedRef.current = true;
    setPlayUi((u) => ({ ...u, paused: true }));
    clientRef.current?.setPaused(true);
    clientRef.current?.stepOnce();
    if (engineRef.current) {
      engineRef.current.setPaused(true);
      engineRef.current.stepOnce();
      const b = engineRef.current.getStateBuffers();
      latestStateRef.current = {
        prev: b.prev,
        curr: b.curr,
        alpha: 0,
        stepIndex: b.stepIndex,
        simTime: b.simTime,
        hash: b.hash,
        droppedMs: 0,
      };
      setPlayUi((u) => ({ ...u, stepIndex: b.stepIndex, simTime: b.simTime, hash: b.hash }));
    }
  }
  function speedPlay(next: number): void {
    speedRef.current = next;
    setPlayUi((u) => ({ ...u, speed: next }));
    clientRef.current?.setTimeScale(next);
    engineRef.current?.setTimeScale(next);
  }
  function rewindPlay(): void {
    const state = latestStateRef.current;
    if (!state) return;
    const target = Math.max(0, state.stepIndex - docRef.current.environment.dtHz);
    clientRef.current?.restore(target);
    engineRef.current?.scrubToStep(target);
  }

  function keyDown(event: ReactKeyboardEvent<HTMLDivElement>): void {
    const target = event.target as HTMLElement | null;
    if (target?.closest('input,select,textarea,button,[contenteditable="true"]')) return;
    const mod = event.ctrlKey || event.metaKey;
    if (mod && event.key.toLowerCase() === 'z') {
      event.preventDefault();
      if (event.shiftKey) redo();
      else undo();
      return;
    }
    if (mod && event.key.toLowerCase() === 'd') {
      event.preventDefault();
      duplicateSelected();
      return;
    }
    if (mod && event.key.toLowerCase() === 'c') {
      event.preventDefault();
      copySelected();
      return;
    }
    if (mod && event.key.toLowerCase() === 'v') {
      event.preventDefault();
      pasteSelected();
      return;
    }
    if (mod && event.key.toLowerCase() === 's') {
      event.preventDefault();
      saveFile();
      return;
    }
    if (event.key === ' ') {
      event.preventDefault();
      togglePlayPause();
      return;
    }
    if (event.key === 'Escape') {
      selectIds([]);
      setActiveToolId(null);
      setGhost(null);
      return;
    }
    if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault();
      if (playMode === 'edit') deleteSelected();
      return;
    }
    if ((event.key === 'r' || event.key === 'R') && playMode === 'edit' && selectedIds[0]) {
      const firstId = selectedIds[0];
      const entity = firstId ? docRef.current.entities.find((e) => e.id === firstId) : undefined;
      if (entity) {
        const base =
          (2 * Math.atan2(entity.orientation?.[2] ?? 0, entity.orientation?.[3] ?? 1) * 180) /
          Math.PI;
        const step = snapRef.current.snapEnabled ? snapRef.current.snapAngle : 15;
        commit(
          { fa: 'چرخش', en: 'Rotate' },
          setEntityTransform(docRef.current, entity.id, { rotationDeg: base + step }),
        );
      }
      return;
    }
    if (event.key.startsWith('Arrow') && selectedIds[0]) {
      event.preventDefault();
      const step = snapRef.current.snapEnabled ? snapRef.current.snapGrid : 0.1;
      const dx = event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0;
      const dz = event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0;
      const ids = selectedIds;
      let next = cloneScene(docRef.current);
      for (const id of ids) {
        const e = next.entities.find((item) => item.id === id);
        if (e)
          next = setEntityTransform(next, id, {
            position: [e.position[0] + dx, e.position[1], e.position[2] + dz],
          });
      }
      commit({ fa: 'جابه‌جایی', en: 'Nudge' }, next, { coalesceKey: 'nudge' });
    }
  }

  useEffect(() => {
    if (!debugEnabled) return;
    publishBridge();
  });
  useEffect(() => {
    if (screenshot.active) return;
    const timer = setInterval(() => {
      if (pulses.size > 0) {
        const now = performance.now();
        setPulses((prev) => new Map([...prev].filter(([, until]) => until > now)));
      }
    }, 600);
    return () => clearInterval(timer);
  }, [pulses, screenshot.active]);

  const filteredTools = useMemo(() => {
    let tools = searchTools(search, (key) => t(key as TranslationKey));
    if (category === 'favorites') tools = tools.filter((tool) => favorites.includes(tool.toolId));
    else if (category === 'recents')
      tools = recents
        .map((id) => getTool(id))
        .filter((tool): tool is NonNullable<typeof tool> => tool !== null);
    else if (category !== 'all') tools = tools.filter((tool) => tool.category === category);
    return tools;
  }, [search, category, favorites, recents, t]);

  const selectedEntity =
    selectedIds.length === 1
      ? docRef.current.entities.find((e) => e.id === selectedIds[0])
      : undefined;
  const selectedTool = selectedEntity ? getTool(selectedEntity.toolId) : null;
  const selectedNode = selectedNodeId
    ? (docRef.current.logic ?? []).find((n) => n.id === selectedNodeId)
    : undefined;
  const dangling = new Set(danglingLogicNodeIds(docRef.current));
  const logicValidation = validateLogic(docRef.current);
  const g = gizmoScreen();
  const playActiveDoc =
    playMode === 'play' ? (playDocRef.current ?? docRef.current) : docRef.current;
  const playDisplayTransforms = playMode === 'play' ? playTransforms : transformMap(docRef.current);
  const energy = useMemo(
    () =>
      computeEnergy(
        playActiveDoc,
        playDisplayTransforms,
        playMode === 'play' ? playDiagnostics : null,
      ),
    [playActiveDoc, playDisplayTransforms, playMode, playDiagnostics],
  );
  const handle = handleRef.current;

  function chipPosition(node: LogicNodeIR) {
    const baseId = node.boundObjectId;
    const baseEntity = baseId ? docRef.current.entities.find((e) => e.id === baseId) : undefined;
    const center = handle && baseEntity ? handle.projectToScreen(baseEntity.position) : null;
    const bx = center?.x ?? (typeof window !== 'undefined' ? window.innerWidth * 0.5 : 500);
    const by = center?.y ?? (typeof window !== 'undefined' ? window.innerHeight * 0.35 : 300);
    return { x: bx + node.position[0], y: by - 120 + node.position[1] };
  }

  const wiresSvg =
    playMode === 'edit' || playMode === 'play'
      ? (docRef.current.wires ?? []).map((wire) => {
          const fromNode = (docRef.current.logic ?? []).find((n) => n.id === wire.from.nodeId);
          const toNode = (docRef.current.logic ?? []).find((n) => n.id === wire.to.nodeId);
          if (!fromNode || !toNode) return null;
          const a = chipPosition(fromNode);
          const b = chipPosition(toNode);
          const x1 = a.x + 156,
            y1 = a.y + 34;
          const x2 = b.x,
            y2 = b.y + 34;
          const mid = (x1 + x2) / 2;
          const active = (pulses.get(wire.id) ?? 0) > performance.now();
          return (
            <g
              key={wire.id}
              className={`sandbox-wire${active ? ' sandbox-wire--pulse' : ''}`}
              onClick={() => {
                if (logicMode === 'wire') {
                  commit({ fa: 'حذف سیم', en: 'Delete wire' }, removeWire(docRef.current, wire.id));
                }
              }}
            >
              <path
                d={`M ${x1} ${y1} C ${mid} ${y1}, ${mid} ${y2}, ${x2} ${y2}`}
                fill="none"
                stroke="transparent"
                strokeWidth="14"
                style={{ pointerEvents: 'stroke', cursor: 'pointer' }}
              />
              <path
                d={`M ${x1} ${y1} C ${mid} ${y1}, ${mid} ${y2}, ${x2} ${y2}`}
                fill="none"
                stroke={active ? '#F97316' : '#38BDF8'}
                strokeWidth={active ? 4 : 2.5}
                strokeDasharray={active ? '8 6' : undefined}
              />
            </g>
          );
        })
      : null;

  const galleryNeedle = galleryQuery.trim().toLowerCase();
  const galleryVisible = galleryItems
    .filter((item) => !galleryNeedle || item.name.toLowerCase().includes(galleryNeedle))
    .sort((a, b) =>
      gallerySort === 'name'
        ? a.name.localeCompare(b.name)
        : b.updatedAt.localeCompare(a.updatedAt),
    );
  const builtinVisible = starters.filter((starter) => {
    if (!galleryNeedle) return true;
    const label = t(starterTitleKey(starter.file));
    return (
      label.toLowerCase().includes(galleryNeedle) ||
      starter.file.toLowerCase().includes(galleryNeedle) ||
      starter.doc.name.toLowerCase().includes(galleryNeedle)
    );
  });

  return (
    <div
      ref={stageRef}
      className="lab-stage sandbox-stage"
      data-testid="sandbox-stage"
      data-mode={playMode}
      data-logic-mode={logicMode}
      tabIndex={0}
      role="application"
      aria-label={t('sandbox.lab')}
      onKeyDown={keyDown}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onWheel={onWheel}
      onDragOver={(e) => e.preventDefault()}
      onDrop={onDrop}
      onContextMenu={(e) => e.preventDefault()}
    >
      <canvas ref={canvasRef} className="lab-canvas" data-testid="lab-canvas" aria-hidden="true" />

      <svg className="sandbox-overlay" aria-hidden="true">
        {selectedIds.map((id) => {
          const e = docRef.current.entities.find((item) => item.id === id);
          const tform = playDisplayTransforms.get(id);
          const pos = tform?.position ?? e?.position;
          if (!handle || !e || !pos) return null;
          const c = handle.projectToScreen(pos);
          if (!c?.visible) return null;
          const edge = handle.projectToScreen([
            pos[0] + Math.max(...e.appearance.size) / 2,
            pos[1],
            pos[2],
          ]);
          const r = edge ? Math.max(16, Math.hypot(edge.x - c.x, edge.y - c.y) * 1.1) : 24;
          return (
            <circle
              key={id}
              cx={c.x}
              cy={c.y}
              r={r}
              className={`sandbox-select${reducedMotion ? ' sandbox-select--static' : ''}`}
            />
          );
        })}
        {ghost ? (
          <g className={`sandbox-ghost${ghost.overlap ? ' sandbox-ghost--overlap' : ''}`}>
            <circle cx={ghost.x} cy={ghost.y} r={ghost.radius} />
            <text x={ghost.x + ghost.radius + 6} y={ghost.y - 4}>
              {t(ghost.overlap ? 'sandbox.toast.overlap' : 'sandbox.toast.placed')}
            </text>
          </g>
        ) : null}
        {marquee ? (
          <rect
            x={Math.min(marquee.x0, marquee.x1)}
            y={Math.min(marquee.y0, marquee.y1)}
            width={Math.abs(marquee.x1 - marquee.x0)}
            height={Math.abs(marquee.y1 - marquee.y0)}
            className="sandbox-marquee"
          />
        ) : null}
        {g ? (
          <g className="sandbox-gizmo">
            <line
              x1={g.center.x}
              y1={g.center.y}
              x2={g.xTip.x}
              y2={g.xTip.y}
              stroke="#EF4444"
              strokeWidth="3"
            />
            <circle cx={g.xTip.x} cy={g.yTip.y} r="9" fill="#EF4444" />
            <line
              x1={g.center.x}
              y1={g.center.y}
              x2={g.yTip.x}
              y2={g.yTip.y}
              stroke="#22C55E"
              strokeWidth="3"
            />
            <circle cx={g.yTip.x} cy={g.yTip.y} r="9" fill="#22C55E" />
            <circle
              cx={g.ring.x}
              cy={g.ring.y}
              r="8"
              fill="none"
              stroke="#3B82F6"
              strokeWidth="3"
            />
            <rect x={g.scale.x - 7} y={g.scale.y - 7} width="14" height="14" fill="#F59E0B" />
            <circle cx={g.center.x} cy={g.center.y} r="3" fill="#fff" />
          </g>
        ) : null}
        {showVectors && selectedIds[0] && playMode === 'play' && handle
          ? (() => {
              const tform = playDisplayTransforms.get(selectedIds[0]);
              const state = latestStateRef.current;
              const activeDoc = playDocRef.current;
              if (!tform || !state || !activeDoc) return null;
              const idx = sortedEntityIds(activeDoc).indexOf(selectedIds[0]) * 13;
              const vx = state.curr[idx + 7] ?? 0,
                vy = state.curr[idx + 8] ?? 0,
                vz = state.curr[idx + 9] ?? 0;
              const p0 = handle.projectToScreen(tform.position);
              const p1 = handle.projectToScreen([
                tform.position[0] + vx * 0.25,
                tform.position[1] + vy * 0.25,
                tform.position[2] + vz * 0.25,
              ]);
              if (!p0?.visible || !p1?.visible) return null;
              return (
                <line
                  x1={p0.x}
                  y1={p0.y}
                  x2={p1.x}
                  y2={p1.y}
                  stroke="#22C55E"
                  strokeWidth="3"
                  markerEnd="url(#arrow)"
                />
              );
            })()
          : null}
        <g className="sandbox-wires">{wiresSvg}</g>
        <defs>
          <marker id="arrow" markerWidth="10" markerHeight="10" refX="8" refY="3" orient="auto">
            <path d="M0,0 L0,6 L9,3 z" fill="#22C55E" />
          </marker>
        </defs>
      </svg>

      <div className="lab-badge glass sandbox-badge" data-testid="sandbox-badge">
        <span>{t('sandbox.lab')}</span>
        <span className="sim-badge__sep" aria-hidden="true" />
        <span>{playMode === 'play' ? t('sandbox.playMode') : t('sandbox.editMode')}</span>
        <span className="sim-badge__sep" aria-hidden="true" />
        <span>{docRef.current.name}</span>
        <span className="sim-badge__sep" aria-hidden="true" />
        <span className={`sandbox-save sandbox-save--${savedState}`}>
          {t(
            savedState === 'dirty'
              ? 'sandbox.saveState.dirty'
              : savedState === 'autosaved'
                ? 'sandbox.saveState.autosaved'
                : 'sandbox.saveState.saved',
          )}
        </span>
        <span className="sim-badge__sep" aria-hidden="true" />
        <span className="sim-badge__honest">{t('sandbox.badge.honest')}</span>
      </div>

      {wasmError ? (
        <div className="lab-error glass" role="alert">
          <h2 className="lab-error__title">{t('sandbox.toast.playFailed')}</h2>
          <Button variant="primary" onClick={() => void startPlay()}>
            {t('sandbox.toolbar.play')}
          </Button>
        </div>
      ) : null}

      {paletteOpen && playMode === 'edit' ? (
        <aside
          className="sandbox-palette glass lab-panel-open"
          data-testid="sandbox-palette"
          aria-label={t('sandbox.palette.title')}
        >
          <header className="sandbox-panel-head">
            <h2 className="sim-panel__title">{t('sandbox.palette.title')}</h2>
            <button
              type="button"
              className="sim-chip-btn"
              onClick={() => setPaletteOpen(false)}
              aria-label={t('common.close')}
            >
              −
            </button>
          </header>
          <input
            className="input"
            data-testid="sandbox-search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('sandbox.palette.search')}
            aria-label={t('sandbox.palette.search')}
          />
          <div className="sandbox-tabs" role="tablist" aria-label={t('sandbox.palette.title')}>
            {(['all', ...SANDBOX_CATEGORIES, 'favorites', 'recents'] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                role="tab"
                aria-selected={category === cat}
                className={`sim-chip-btn${category === cat ? ' sandbox-chip--active' : ''}`}
                onClick={() => setCategory(cat)}
              >
                {cat === 'all'
                  ? t('sandbox.palette.title')
                  : cat === 'favorites'
                    ? t('sandbox.palette.favorites')
                    : cat === 'recents'
                      ? t('sandbox.palette.recents')
                      : t(CATEGORY_KEYS[cat] as TranslationKey)}
              </button>
            ))}
          </div>
          <p className="field-description">{t('sandbox.palette.placeHint')}</p>
          <div className="sandbox-tool-list">
            {filteredTools.length === 0 ? (
              <p className="field-description">{t('sandbox.palette.empty')}</p>
            ) : null}
            {filteredTools.map((tool) => (
              <div
                key={tool.toolId}
                className={`sandbox-tool-card${activeToolId === tool.toolId ? ' sandbox-tool-card--active' : ''}`}
              >
                <button
                  type="button"
                  className="sandbox-tool-main"
                  data-tool-id={tool.toolId}
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData('text/plain', tool.toolId);
                  }}
                  onClick={() => {
                    setActiveToolId(activeToolId === tool.toolId ? null : tool.toolId);
                    setLogicMode('edit');
                    setPaletteOpen(true);
                  }}
                >
                  <span className="sandbox-tool-icon" aria-hidden="true">
                    {tool.icon}
                  </span>
                  <span className="sandbox-tool-text">
                    <strong>{t(tool.nameKey as TranslationKey)}</strong>
                    <small>{t(tool.descriptionKey as TranslationKey)}</small>
                  </span>
                </button>
                <button
                  type="button"
                  className="sim-chip-btn sandbox-fav"
                  aria-pressed={favorites.includes(tool.toolId)}
                  aria-label={t(
                    favorites.includes(tool.toolId)
                      ? 'sandbox.palette.favoriteRemove'
                      : 'sandbox.palette.favoriteAdd',
                  )}
                  onClick={() =>
                    setFavorites((prev) =>
                      prev.includes(tool.toolId)
                        ? prev.filter((id) => id !== tool.toolId)
                        : [...prev, tool.toolId],
                    )
                  }
                >
                  ★
                </button>
              </div>
            ))}
          </div>
        </aside>
      ) : null}

      {playMode === 'edit' && !paletteOpen ? (
        <button
          type="button"
          className="sandbox-palette-toggle glass"
          data-testid="sandbox-palette-toggle"
          onClick={() => setPaletteOpen(true)}
        >
          {t('sandbox.palette.title')}
        </button>
      ) : null}

      {logicMode === 'wire' && playMode === 'edit' ? (
        <div className="sandbox-logic-layer" dir="ltr" data-testid="sandbox-logic-layer">
          {(docRef.current.logic ?? []).length === 0 ? (
            <p className="sandbox-logic-empty glass">{t('sandbox.logic.noNodes')}</p>
          ) : null}
          {(docRef.current.logic ?? []).map((node) => {
            const pos = chipPosition(node);
            const ports = portsForKind(node.kind);
            const isDangling = dangling.has(node.id);
            return (
              <div
                key={node.id}
                className={`sandbox-logic-chip glass${selectedNodeId === node.id ? ' sandbox-logic-chip--selected' : ''}${isDangling ? ' sandbox-logic-chip--dangling' : ''}`}
                style={{ insetInlineStart: pos.x, top: pos.y }}
                data-node-id={node.id}
                data-node-kind={node.kind}
              >
                <button
                  type="button"
                  className="sandbox-chip-title"
                  onClick={() => {
                    setSelectedNodeId(node.id);
                    selectIds([]);
                  }}
                >
                  {t(`sandbox.logic.kind.${node.kind}` as TranslationKey)}
                </button>
                <span className="sandbox-chip-bound">
                  {entityName(docRef.current, node.boundObjectId)}
                </span>
                {isDangling ? (
                  <span className="sandbox-chip-warn">{t('sandbox.inspector.dangling')}</span>
                ) : null}
                <div className="sandbox-ports">
                  <div>
                    {ports?.inputs.map((port) => (
                      <button
                        key={port.id}
                        type="button"
                        className={`sandbox-port sandbox-port--in${pendingPort ? ' sandbox-port--ready' : ''}`}
                        data-port={`${node.id}:${port.id}:in`}
                        title={`${port.id} · ${t(`sandbox.kind.${port.type}` as TranslationKey)}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          clickPort(node, port.id, 'in');
                        }}
                      >
                        {port.id}
                      </button>
                    ))}
                  </div>
                  <div>
                    {ports?.outputs.map((port) => (
                      <button
                        key={port.id}
                        type="button"
                        className={`sandbox-port sandbox-port--out${pendingPort?.nodeId === node.id && pendingPort.port === port.id ? ' sandbox-port--active' : ''}`}
                        data-port={`${node.id}:${port.id}:out`}
                        title={`${port.id} · ${t(`sandbox.kind.${port.type}` as TranslationKey)}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          clickPort(node, port.id, 'out');
                        }}
                      >
                        {port.id}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : null}

      {inspectorOpen ? (
        <aside
          className="sim-inspector sandbox-inspector glass lab-panel-open"
          data-testid="sandbox-inspector"
          aria-label={t('sandbox.inspector.title')}
        >
          <LabPanelCollapse
            label={t('common.close')}
            testId="lab-collapse-sandbox-inspector"
            onClose={() => setInspectorOpen(false)}
          />
          <header className="sandbox-panel-head">
            <h2 className="sim-panel__title">{t('sandbox.inspector.title')}</h2>
            <div className="mech-inspector__quick">
              <button
                type="button"
                className="sim-chip-btn"
                onClick={undo}
                disabled={!historyRef.current.canUndo()}
                aria-label={t('sandbox.toolbar.undo')}
              >
                ↶
              </button>
              <button
                type="button"
                className="sim-chip-btn"
                onClick={redo}
                disabled={!historyRef.current.canRedo()}
                aria-label={t('sandbox.toolbar.redo')}
              >
                ↷
              </button>
            </div>
          </header>
          {selectedNode ? (
            <>
              <div className="mech-badges">
                <span className="mech-pass-badge">
                  {t(`sandbox.logic.kind.${selectedNode.kind}` as TranslationKey)}
                </span>
                {dangling.has(selectedNode.id) ? (
                  <span className="mech-pass-badge mech-pass-badge--fail">
                    {t('sandbox.inspector.dangling')}
                  </span>
                ) : null}
              </div>
              <label className="sim-field">
                <span className="field-label">{t('sandbox.logic.binding')}</span>
                <select
                  className="select"
                  value={selectedNode.boundObjectId ?? ''}
                  onChange={(e) =>
                    updateNode(selectedNode, { boundObjectId: e.target.value || undefined })
                  }
                >
                  <option value="">—</option>
                  {docRef.current.entities.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.name}
                    </option>
                  ))}
                </select>
              </label>
              <div className="mech-card__section">
                <h3 className="mech-card__subtitle">{t('sandbox.logic.params')}</h3>
                {Object.entries(selectedNode.params).map(([key, value]) => {
                  const isNumeric = typeof value === 'number';
                  const labelKey = `sandbox.logic.param.${key}`;
                  return (
                    <label key={key} className="sim-field">
                      <span className="field-label">{t(labelKey as TranslationKey)}</span>
                      {isNumeric ? (
                        <input
                          className="input num"
                          type="number"
                          step="0.1"
                          value={value}
                          onChange={(e) => {
                            const v = Number(e.target.value);
                            if (Number.isFinite(v))
                              updateNode(selectedNode, { params: { [key]: v } });
                          }}
                        />
                      ) : (
                        <select
                          className="select"
                          value={String(value)}
                          onChange={(e) =>
                            updateNode(selectedNode, { params: { [key]: e.target.value } })
                          }
                        >
                          {key === 'op' ? (
                            ['<', '<=', '=', '>=', '>'].map((op) => (
                              <option key={op} value={op}>
                                {op}
                              </option>
                            ))
                          ) : (
                            <option value={String(value)}>{String(value)}</option>
                          )}
                        </select>
                      )}
                    </label>
                  );
                })}
              </div>
              <div className="sim-actions">
                <Button
                  variant="danger"
                  onClick={() => {
                    commit(
                      { fa: 'حذف گره', en: 'Delete node' },
                      removeLogicNode(docRef.current, selectedNode.id),
                    );
                    setSelectedNodeId(null);
                  }}
                >
                  {t('sandbox.inspector.deleteNode')}
                </Button>
              </div>
            </>
          ) : selectedEntity ? (
            <>
              <div className="mech-badges">
                <span className="mech-pass-badge">
                  {selectedTool
                    ? t(selectedTool.nameKey as TranslationKey)
                    : t('sandbox.inspector.unknown')}
                </span>
                {!selectedTool ? (
                  <span className="mech-pass-badge mech-pass-badge--fail">
                    {t('sandbox.inspector.unknown')}
                  </span>
                ) : null}
              </div>
              {selectedTool ? (
                <p className="field-description">
                  {t(selectedTool.modelNoteKey as TranslationKey)}
                </p>
              ) : null}
              <div className="mech-card__section">
                <h3 className="mech-card__subtitle">{t('sandbox.inspector.transform')}</h3>
                <div className="mech-fields-grid">
                  {(['px', 'py', 'pz'] as const).map((k, i) => (
                    <label key={k} className="sim-field">
                      <span className="field-label">{['x (m)', 'y (m)', 'z (m)'][i]}</span>
                      <input
                        className="input num"
                        type="number"
                        step={SANDBOX_CONFIG.snap.defaultGridM}
                        value={fields[k] ?? ''}
                        onChange={(e) => setFields((f) => ({ ...f, [k]: e.target.value }))}
                      />
                    </label>
                  ))}
                  <label className="sim-field">
                    <span className="field-label">{t('sandbox.inspector.rotation')}</span>
                    <input
                      className="input num"
                      type="number"
                      step={SANDBOX_CONFIG.snap.defaultAngleDeg}
                      value={fields.rot ?? ''}
                      onChange={(e) => setFields((f) => ({ ...f, rot: e.target.value }))}
                    />
                  </label>
                  {(['sx', 'sy', 'sz'] as const).map((k, i) => (
                    <label key={k} className="sim-field">
                      <span className="field-label">{['W (m)', 'H (m)', 'D (m)'][i]}</span>
                      <input
                        className="input num"
                        type="number"
                        step="0.05"
                        value={fields[k] ?? ''}
                        onChange={(e) => setFields((f) => ({ ...f, [k]: e.target.value }))}
                      />
                    </label>
                  ))}
                </div>
              </div>
              {selectedTool && selectedTool.params.length > 0 ? (
                <div className="mech-card__section">
                  <h3 className="mech-card__subtitle">{t('sandbox.inspector.optionsTitle')}</h3>
                  <div className="mech-fields-grid">
                    {selectedTool.params.map((schema) => {
                      const key = `p:${schema.key}`;
                      return (
                        <label key={schema.key} className="sim-field">
                          <span className="field-label">
                            {t(schema.labelKey as TranslationKey)}
                            {schema.unit ? ` (${schema.unit})` : ''}
                          </span>
                          {schema.kind === 'boolean' ? (
                            <select
                              className="select"
                              value={fields[key] ?? String(schema.defaultValue)}
                              onChange={(e) => setFields((f) => ({ ...f, [key]: e.target.value }))}
                            >
                              <option value="true">{t('route.yes')}</option>
                              <option value="false">{t('route.no')}</option>
                            </select>
                          ) : schema.kind === 'select' ? (
                            <select
                              className="select"
                              value={fields[key] ?? String(schema.defaultValue)}
                              onChange={(e) => setFields((f) => ({ ...f, [key]: e.target.value }))}
                            >
                              {schema.options?.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {t(opt.labelKey as TranslationKey)}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <input
                              className="input num"
                              type="number"
                              min={schema.min}
                              max={schema.max}
                              step={schema.step ?? 0.1}
                              value={fields[key] ?? ''}
                              onChange={(e) => setFields((f) => ({ ...f, [key]: e.target.value }))}
                            />
                          )}
                        </label>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <p className="field-description">{t('sandbox.inspector.noParams')}</p>
              )}
              {fieldError ? (
                <p className="sim-field-error" role="alert">
                  {fieldError}
                </p>
              ) : null}
              <div className="sim-actions">
                <Button variant="primary" onClick={applyInspector}>
                  {t('sandbox.inspector.apply')}
                </Button>
                <Button variant="secondary" onClick={duplicateSelected}>
                  {t('sandbox.toolbar.duplicate')}
                </Button>
                <Button variant="danger" onClick={deleteSelected}>
                  {t('sandbox.toolbar.delete')}
                </Button>
              </div>
              <p className="field-description">{t('sandbox.transform.gizmoHint')}</p>
              <p className="field-description">
                {t('sandbox.selection.count', { count: number(1) })} ·{' '}
                {t('sandbox.selection.size', {
                  size: number(Number(Math.max(...selectedEntity.appearance.size).toFixed(2))),
                })}
              </p>
            </>
          ) : selectedIds.length > 1 ? (
            <>
              <p className="field-description">
                {t('sandbox.inspector.multi', { count: number(selectedIds.length) })}
              </p>
              <div className="sim-actions">
                <Button variant="secondary" onClick={groupSelected}>
                  {t('sandbox.toolbar.group')}
                </Button>
                <Button variant="secondary" onClick={ungroupSelected}>
                  {t('sandbox.toolbar.ungroup')}
                </Button>
                <Button variant="secondary" onClick={() => alignSelected('x-center')}>
                  {t('sandbox.toolbar.alignX')}
                </Button>
                <Button variant="secondary" onClick={() => alignSelected('y-center')}>
                  {t('sandbox.toolbar.alignY')}
                </Button>
                <Button variant="secondary" onClick={distributeSelected}>
                  {t('sandbox.toolbar.distribute')}
                </Button>
                <Button variant="secondary" onClick={mirrorSelected}>
                  {t('sandbox.toolbar.mirror')}
                </Button>
                <Button variant="secondary" onClick={duplicateSelected}>
                  {t('sandbox.toolbar.duplicate')}
                </Button>
                <Button variant="danger" onClick={deleteSelected}>
                  {t('sandbox.toolbar.delete')}
                </Button>
              </div>
              <label className="sim-field">
                <span className="field-label">{t('sandbox.inspector.mixed')}</span>
              </label>
            </>
          ) : (
            <>
              <p className="field-description">{t('sandbox.inspector.noSelection')}</p>
              <p className="field-description num">
                {t('sandbox.logic.status', {
                  nodes: number((docRef.current.logic ?? []).length),
                  wires: number((docRef.current.wires ?? []).length),
                })}
              </p>
              {!logicValidation.valid ? (
                <p className="sim-field-error">{logicValidation.issues[0]?.message}</p>
              ) : null}
              {dangling.size > 0 ? (
                <p className="sim-field-error">{t('sandbox.toast.dangling')}</p>
              ) : null}
              <p className="field-description">{t('sandbox.play.hint')}</p>
            </>
          )}
        </aside>
      ) : (
        <LabPanelTab
          label={t('sandbox.inspector.title')}
          side="end"
          testId="lab-tab-sandbox-inspector"
          onOpen={() => setInspectorOpen(true)}
        />
      )}

      {playMode === 'play' && showEnergy ? (
        <EnergyPanel
          energy={energy}
          selectedId={selectedIds[0] ?? null}
          selectedName={selectedEntity?.name ?? null}
          colorBlindPalette={settings.colorBlindPalette}
        />
      ) : null}

      <section
        className="sandbox-dock glass"
        data-testid="sandbox-dock"
        role="toolbar"
        aria-label={playMode === 'play' ? t('sandbox.playMode') : t('sandbox.editMode')}
      >
        {playMode === 'edit' ? (
          <>
            <div className="mech-dock__row">
              {logicMode !== 'wire' ? (
                <>
                  <button
                    type="button"
                    className="mech-tool-btn"
                    data-testid="sandbox-wiring-toggle"
                    onClick={() => {
                      setLogicMode('wire');
                      setActiveToolId(null);
                      setGhost(null);
                    }}
                  >
                    {t('sandbox.toolbar.logic')}
                  </button>
                  <button
                    type="button"
                    className="mech-tool-btn"
                    data-testid="sandbox-gallery-open"
                    onClick={() => {
                      setGalleryItems(listGallery());
                      setGalleryOpen(true);
                    }}
                  >
                    {t('sandbox.toolbar.gallery')}
                  </button>
                  <button
                    type="button"
                    className="mech-tool-btn mech-tool-btn--active"
                    data-testid="sandbox-play"
                    onClick={() => void startPlay()}
                  >
                    {t('sandbox.toolbar.play')}
                  </button>
                </>
              ) : (
                <>
                  <span className="field-description">
                    {t('sandbox.toolbar.logicHint')}{' '}
                    {pendingPort ? t('sandbox.logic.pendingFrom') : ''}
                  </span>
                  <select
                    className="select"
                    data-testid="sandbox-node-kind"
                    value=""
                    onChange={(e) => {
                      if (e.target.value) addNode(e.target.value as (typeof LOGIC_KINDS)[number]);
                    }}
                  >
                    <option value="">{t('sandbox.logic.addNode')}</option>
                    {LOGIC_KINDS.filter(
                      (kind) =>
                        !screenshot.active ||
                        ![
                          'sensor.fluidLevel',
                          'action.pump',
                          'action.drain',
                          'action.emitter',
                          'sensor.lightScreen',
                          'action.source',
                          'action.laser',
                          'action.shutter',
                        ].includes(kind),
                    ).map((kind) => (
                      <option key={kind} value={kind}>
                        {t(`sandbox.logic.kind.${kind}` as TranslationKey)}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="mech-tool-btn"
                    onClick={() => {
                      setLogicMode('edit');
                      setPendingPort(null);
                    }}
                  >
                    {t('sandbox.toolbar.exitWire')}
                  </button>
                </>
              )}
              <button
                type="button"
                className="mech-tool-btn mech-tool-btn--more"
                aria-expanded={toolsOpen}
                data-testid="sandbox-more-tools"
                onClick={() => setToolsOpen((value) => !value)}
              >
                {toolsOpen ? '−' : '+'} {t('mech.tool.more')}
              </button>
            </div>
            {toolsOpen ? (
              <div className="mech-dock__row mech-dock__row--advanced">
                {logicMode !== 'wire' ? (
                  <>
                    <button
                      type="button"
                      className={`mech-tool-btn${!activeToolId ? ' mech-tool-btn--active' : ''}`}
                      onClick={() => {
                        setActiveToolId(null);
                        setGhost(null);
                      }}
                    >
                      {t('sandbox.toolbar.select')}
                    </button>
                    <button type="button" className="mech-tool-btn" onClick={duplicateSelected}>
                      {t('sandbox.toolbar.duplicate')}
                    </button>
                    <button type="button" className="mech-tool-btn" onClick={deleteSelected}>
                      {t('sandbox.toolbar.delete')}
                    </button>
                    <button type="button" className="mech-tool-btn" onClick={undo}>
                      {t('sandbox.toolbar.undo')}
                    </button>
                    <button type="button" className="mech-tool-btn" onClick={redo}>
                      {t('sandbox.toolbar.redo')}
                    </button>
                    <button type="button" className="mech-tool-btn" onClick={createCheckpoint}>
                      {t('sandbox.toolbar.checkpoint')}
                    </button>
                    <button
                      type="button"
                      className="mech-tool-btn"
                      onClick={() => setHistoryOpen(true)}
                    >
                      {t('sandbox.toolbar.history')}
                    </button>
                    <button
                      type="button"
                      className="mech-tool-btn"
                      onClick={() => setStartersOpen(true)}
                    >
                      {t('sandbox.toolbar.starters')}
                    </button>
                    <button type="button" className="mech-tool-btn" onClick={saveFile}>
                      {t('sandbox.toolbar.save')}
                    </button>
                    <button
                      type="button"
                      className="mech-tool-btn"
                      onClick={() => fileInputRef.current?.click()}
                    >
                      {t('sandbox.toolbar.open')}
                    </button>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".json,.physia.json,application/json"
                      className="sr-only"
                      onChange={(e) => void openFile(e.target.files?.[0])}
                    />
                    <button
                      type="button"
                      className="sim-chip-btn"
                      aria-pressed={snapEnabled}
                      onClick={() => setSnapEnabled((v) => !v)}
                    >
                      {t('sandbox.toolbar.snap')}
                    </button>
                    <label className="field-description">
                      {t('sandbox.toolbar.grid')}{' '}
                      <select
                        className="select"
                        value={snapGrid}
                        onChange={(e) => setSnapGrid(Number(e.target.value))}
                      >
                        {SANDBOX_CONFIG.snap.gridsM.map((v) => (
                          <option key={v} value={v}>
                            {t('sandbox.snap.gridValue', { value: String(v) })}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="field-description">
                      {t('sandbox.toolbar.angle')}{' '}
                      <select
                        className="select"
                        value={snapAngle}
                        onChange={(e) => setSnapAngle(Number(e.target.value))}
                      >
                        {SANDBOX_CONFIG.snap.anglesDeg.map((v) => (
                          <option key={v} value={v}>
                            {t('sandbox.snap.angleValue', { value: String(v) })}
                          </option>
                        ))}
                      </select>
                    </label>
                  </>
                ) : (
                  <>
                    <button type="button" className="mech-tool-btn" onClick={undo}>
                      {t('sandbox.toolbar.undo')}
                    </button>
                    <button type="button" className="mech-tool-btn" onClick={saveFile}>
                      {t('sandbox.toolbar.save')}
                    </button>
                  </>
                )}
              </div>
            ) : null}
          </>
        ) : null}
        {playMode === 'play' ? (
          <>
            <div className="mech-dock__row">
              <Tooltip
                content={playUi.paused ? t('sandbox.toolbar.play') : t('sandbox.toolbar.pause')}
              >
                <button
                  type="button"
                  className="icon-btn icon-btn--primary"
                  data-testid="sandbox-play-pause"
                  aria-label={
                    playUi.paused ? t('sandbox.toolbar.play') : t('sandbox.toolbar.pause')
                  }
                  onClick={togglePlayPause}
                >
                  {playUi.paused ? (
                    <IconPlay size={18} />
                  ) : (
                    <span className="pause-glyph" aria-hidden="true" />
                  )}
                </button>
              </Tooltip>
              <button
                type="button"
                className="icon-btn"
                aria-label={t('sandbox.toolbar.step')}
                data-testid="sandbox-step"
                onClick={stepPlay}
              >
                ▸
              </button>
              <select
                className="select time-cluster__speed"
                aria-label={t('sandbox.toolbar.speed')}
                data-testid="sandbox-speed"
                value={String(playUi.speed)}
                onChange={(event) => speedPlay(Number(event.target.value))}
              >
                {SIM_CONFIG.timeScales.map((v) => (
                  <option key={v} value={String(v)}>
                    {t('sim.time.speedOption', { speed: String(v) })}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="mech-tool-btn"
                data-testid="sandbox-stop"
                onClick={stopPlay}
              >
                {t('sandbox.toolbar.stop')}
              </button>
              <output className="time-cluster__clock num">
                {t('sim.time.clock', {
                  time: number(playUi.simTime, { maximumFractionDigits: 2 }),
                })}
              </output>
              <button
                type="button"
                className="mech-tool-btn mech-tool-btn--more"
                aria-expanded={playToolsOpen}
                data-testid="sandbox-play-more"
                onClick={() => setPlayToolsOpen((value) => !value)}
              >
                {playToolsOpen ? '−' : '+'} {t('mech.tool.more')}
              </button>
            </div>
            {playToolsOpen ? (
              <div className="mech-dock__row mech-dock__row--advanced">
                <Tooltip content={t('sandbox.toolbar.rewind')}>
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={t('sandbox.toolbar.rewind')}
                    onClick={rewindPlay}
                  >
                    <IconRefresh size={16} />
                  </button>
                </Tooltip>
                <button
                  type="button"
                  className="mech-tool-btn"
                  onClick={() => setProbeEntityId(probeEntityId ? null : (selectedIds[0] ?? null))}
                >
                  {t('sandbox.toolbar.probe')}
                </button>
                <button
                  type="button"
                  className="mech-tool-btn"
                  aria-pressed={showVectors}
                  onClick={() => setShowVectors((v) => !v)}
                >
                  {t('sandbox.toolbar.vectors')}
                </button>
                <button
                  type="button"
                  className="mech-tool-btn"
                  aria-pressed={showEnergy}
                  onClick={() => setShowEnergy((v) => !v)}
                >
                  {t('mech.energy.title')}
                </button>
                <button
                  type="button"
                  className="mech-tool-btn"
                  disabled={!probeEntityId}
                  onClick={() => {
                    if (!probeEntityId) return;
                    const csv = probeRef.current.toCsv(probeEntityId);
                    const blob = new Blob([csv], { type: 'text/csv' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `${probeEntityId}-probe.csv`;
                    document.body.appendChild(a);
                    a.click();
                    a.remove();
                    URL.revokeObjectURL(url);
                  }}
                >
                  {t('sandbox.probe.export')}
                </button>
                <button
                  type="button"
                  className="mech-tool-btn mech-tool-btn--active"
                  data-testid="sandbox-keep"
                  onClick={keepResult}
                >
                  {t('sandbox.toolbar.keep')}
                </button>
              </div>
            ) : null}
            <div className="mech-dock__row mech-dock__row--meta">
              <span className="field-description num">
                {t('sandbox.logic.status', {
                  nodes: number((docRef.current.logic ?? []).length),
                  wires: number((docRef.current.wires ?? []).length),
                })}
              </span>
              <span className="field-description num">
                {probeEntityId
                  ? `${t('sandbox.probe.title')}: ${entityName(docRef.current, probeEntityId)} · ${number(probeSamples)}`
                  : t('sandbox.probe.empty')}
              </span>
              {playUi.droppedMs > 0 ? (
                <span className="field-description">{t('sim.time.slowed')}</span>
              ) : null}
            </div>
          </>
        ) : null}
      </section>

      <Dialog
        open={historyOpen}
        title={t('sandbox.history.title')}
        onClose={() => setHistoryOpen(false)}
        size="md"
        closeLabel={labels.closeLabel}
        closeTooltip={labels.closeTooltip}
      >
        <div className="sandbox-history-list">
          {historyRef.current.allNodes().map((node) => {
            const isCurrent = node.id === historyRef.current.currentNodeId();
            const onPath = historyRef.current.pathTo().some((p) => p.id === node.id);
            return (
              <button
                key={node.id}
                type="button"
                className={`sandbox-history-node${isCurrent ? ' sandbox-history-node--current' : ''}${onPath ? ' sandbox-history-node--path' : ''}`}
                onClick={() => {
                  applyHistory(historyRef.current.goto(node.id));
                  setHistoryOpen(false);
                }}
              >
                <span>{language === 'fa' ? node.label.fa : node.label.en}</span>
                {node.checkpoint ? (
                  <span className="mech-pass-badge">{node.checkpoint}</span>
                ) : null}
                {isCurrent ? (
                  <span className="mech-pass-badge mech-pass-badge--pass">
                    {t('sandbox.history.current')}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
        <div className="sim-actions">
          <Button
            variant="secondary"
            onClick={() => {
              undo();
              rerender();
            }}
          >
            {t('sandbox.toolbar.undo')}
          </Button>
          <Button
            variant="secondary"
            onClick={() => {
              redo();
              rerender();
            }}
          >
            {t('sandbox.toolbar.redo')}
          </Button>
          <Button
            variant="primary"
            onClick={() => {
              createCheckpoint();
              rerender();
            }}
          >
            {t('sandbox.toolbar.checkpoint')}
          </Button>
        </div>
      </Dialog>

      <Dialog
        open={startersOpen}
        title={t('sandbox.starters.title')}
        onClose={() => setStartersOpen(false)}
        size="md"
        closeLabel={labels.closeLabel}
        closeTooltip={labels.closeTooltip}
      >
        <p className="field-description">
          {t('sandbox.starters.count', { count: number(starters.length) })}
        </p>
        <div className="sandbox-starters-grid">
          {starters.map((starter) => (
            <button
              key={starter.file}
              type="button"
              className="sandbox-starter-card glass"
              data-starter={starter.file}
              onClick={() => {
                loadSceneSafe(starter.doc);
                setStartersOpen(false);
              }}
            >
              <img src={thumbnailForDoc(starter.doc)} alt={t(starterTitleKey(starter.file))} />
              <span>{t(starterTitleKey(starter.file))}</span>
            </button>
          ))}
        </div>
      </Dialog>

      <Dialog
        open={galleryOpen}
        title={t('sandbox.gallery.title')}
        onClose={() => setGalleryOpen(false)}
        size="lg"
        closeLabel={labels.closeLabel}
        closeTooltip={labels.closeTooltip}
      >
        <div className="sim-actions">
          <Button
            variant="primary"
            onClick={() => {
              try {
                saveToGallery(docRef.current);
                setGalleryItems(listGallery());
                pushToast('sandbox.gallery.saved');
              } catch {
                pushToast('sandbox.gallery.failed');
              }
            }}
          >
            {t('sandbox.gallery.saveCurrent')}
          </Button>
          <Button variant="secondary" onClick={() => fileInputRef.current?.click()}>
            {t('sandbox.gallery.import')}
          </Button>
          <Button
            variant="secondary"
            onClick={() => {
              saveFile();
            }}
          >
            {t('sandbox.gallery.export')}
          </Button>
          <Button
            variant="ghost"
            onClick={() => {
              clearGallery();
              setGalleryItems([]);
            }}
          >
            {t('sandbox.gallery.delete')}
          </Button>
        </div>
        <div className="sim-actions">
          <label className="field-label" htmlFor="sandbox-gallery-search">
            {t('sandbox.gallery.search')}
          </label>
          <input
            id="sandbox-gallery-search"
            className="input"
            type="search"
            value={galleryQuery}
            data-testid="sandbox-gallery-search"
            placeholder={t('sandbox.gallery.search')}
            onChange={(event) => setGalleryQuery(event.target.value)}
          />
          <select
            className="select"
            aria-label={t('sandbox.gallery.sortRecent')}
            value={gallerySort}
            data-testid="sandbox-gallery-sort"
            onChange={(event) => setGallerySort(event.target.value as 'recent' | 'name')}
          >
            <option value="recent">{t('sandbox.gallery.sortRecent')}</option>
            <option value="name">{t('sandbox.gallery.sortName')}</option>
          </select>
        </div>
        <h3 className="grav-section__title">{t('sandbox.gallery.builtin')}</h3>
        <div className="sandbox-gallery-grid" data-testid="sandbox-builtin-gallery">
          {builtinVisible.map((starter) => (
            <article
              key={starter.file}
              className="sandbox-gallery-card"
              data-builtin={starter.file}
            >
              <img src={thumbnailForDoc(starter.doc)} alt={t(starterTitleKey(starter.file))} />
              <strong>{t(starterTitleKey(starter.file))}</strong>
              <div className="sim-actions">
                <button
                  type="button"
                  className="sim-chip-btn"
                  onClick={() => {
                    loadSceneSafe(starter.doc);
                    setGalleryOpen(false);
                  }}
                >
                  {t('sandbox.gallery.remix')}
                </button>
              </div>
            </article>
          ))}
        </div>
        <h3 className="grav-section__title">{t('sandbox.gallery.title')}</h3>
        {galleryVisible.length === 0 && galleryItems.length > 0 ? (
          <p className="field-description">{t('sandbox.gallery.noMatch')}</p>
        ) : null}
        {galleryItems.length === 0 ? (
          <p className="field-description">{t('sandbox.gallery.empty')}</p>
        ) : null}
        <div className="sandbox-gallery-grid">
          {galleryVisible.map((item) => (
            <article key={item.id} className="sandbox-gallery-card" data-gallery-id={item.id}>
              <img src={item.thumbnail} alt={item.name} />
              <strong>{item.name}</strong>
              <small className="num">{item.updatedAt.slice(0, 16).replace('T', ' ')}</small>
              <div className="sim-actions">
                <button
                  type="button"
                  className="sim-chip-btn"
                  onClick={() => {
                    loadSceneSafe(item.doc);
                    setGalleryOpen(false);
                  }}
                >
                  {t('sandbox.gallery.open')}
                </button>
                <button
                  type="button"
                  className="sim-chip-btn"
                  onClick={() => {
                    const name = window.prompt(t('sandbox.gallery.rename'), item.name);
                    if (name) {
                      updateGalleryItem(item.id, { name });
                      setGalleryItems(listGallery());
                    }
                  }}
                >
                  {t('sandbox.gallery.rename')}
                </button>
                <button
                  type="button"
                  className="sim-chip-btn"
                  onClick={() => {
                    duplicateGalleryItem(item.id);
                    setGalleryItems(listGallery());
                  }}
                >
                  {t('sandbox.gallery.duplicate')}
                </button>
                <button
                  type="button"
                  className="sim-chip-btn"
                  onClick={() => {
                    deleteGalleryItem(item.id);
                    setGalleryItems(listGallery());
                  }}
                >
                  {t('sandbox.gallery.delete')}
                </button>
              </div>
            </article>
          ))}
        </div>
      </Dialog>

      <Dialog
        open={recovery !== null}
        title={t('sandbox.recovery.title')}
        onClose={() => setRecovery(null)}
        size="sm"
        closeLabel={labels.closeLabel}
        closeTooltip={labels.closeTooltip}
      >
        <p className="field-description">
          {t('sandbox.recovery.body', { source: recovery?.source ?? '' })}
        </p>
        <div className="sim-actions">
          <Button
            variant="primary"
            onClick={() => {
              if (recovery) loadSceneSafe(recovery.doc);
              setRecovery(null);
              pushToast('sandbox.autosaveRecovered', { backup: recovery?.source ?? '' });
            }}
          >
            {t('sandbox.recovery.recover')}
          </Button>
          <Button variant="secondary" onClick={() => setRecovery(null)}>
            {t('sandbox.recovery.fresh')}
          </Button>
        </div>
      </Dialog>
      <span className="sr-only" data-testid="sandbox-hash">
        {playUi.hash}
      </span>
      <span className="sr-only" data-testid="sandbox-objects">
        {number(docRef.current.entities.length)}
      </span>
      <span className="sr-only" data-testid="sandbox-logic-validation">
        {logicValidation.valid ? 'valid' : 'invalid'}
      </span>
      <span className="sr-only" data-testid="sandbox-save-state">
        {savedState}
      </span>
      <span className="sr-only" data-testid="sandbox-mode">
        {playMode}
      </span>
      <span className="sr-only" data-testid="sandbox-palette-state">
        {paletteOpen ? 'open' : 'closed'}
      </span>
      <span className="sr-only" data-testid="sandbox-wire-count">
        {number((docRef.current.wires ?? []).length)}
      </span>
      <span className="sr-only" data-testid="sandbox-node-count">
        {number((docRef.current.logic ?? []).length)}
      </span>
      <span className="sr-only" data-testid="sandbox-ready">
        {ready ? 'true' : 'false'}
      </span>
      <span className="sr-only" data-testid="sandbox-wasm-loading">
        {wasmLoading ? 'true' : 'false'}
      </span>
      <span className="sr-only" data-testid="sandbox-recovery">
        {recovery ? 'true' : 'false'}
      </span>
      <span className="sr-only" data-testid="sandbox-history-version">
        {number(historyVersion)}
      </span>
      <span className="sr-only" data-testid="sandbox-play-time">
        {playUi.simTime.toFixed(2)}
      </span>
      <span className="sr-only" data-testid="sandbox-play-step">
        {number(playUi.stepIndex)}
      </span>
      <span className="sr-only" data-testid="sandbox-probe-samples">
        {number(probeSamples)}
      </span>
      <span className="sr-only" data-testid="sandbox-selected-count">
        {number(selectedIds.length)}
      </span>
      <span className="sr-only" data-testid="sandbox-doc-hash">
        {documentHash(docRef.current)}
      </span>
      <span className="sr-only" data-testid="sandbox-wiring-state">
        {logicMode === 'wire' ? 'wire' : 'edit'}
      </span>
      <span className="sr-only" data-testid="sandbox-pending-port">
        {pendingPort ? pendingPort.nodeId : ''}
      </span>
      <span className="sr-only" data-testid="sandbox-dangling-count">
        {number(dangling.size)}
      </span>
      <span className="sr-only" data-testid="sandbox-active-tool">
        {activeToolId ?? ''}
      </span>
      <span className="sr-only" data-testid="sandbox-selected-ids">
        {selectedIds.join(',')}
      </span>
      <span className="sr-only" data-testid="sandbox-energy-open">
        {showEnergy ? 'true' : 'false'}
      </span>
      <span className="sr-only" data-testid="sandbox-reduced-motion">
        {reducedMotion ? 'true' : 'false'}
      </span>
      <span className="sr-only" data-testid="sandbox-settings-palette">
        {settings.colorBlindPalette ? 'cb' : 'default'}
      </span>
      <span className="sr-only" data-testid="sandbox-tooltip-active">
        {activeToolId
          ? t((getTool(activeToolId)?.nameKey as TranslationKey) ?? 'sandbox.tool.box')
          : ''}
      </span>
    </div>
  );
}

declare global {
  interface Window {
    __physiaSandbox?: {
      readonly mode: SandboxMode;
      readonly logicMode: string;
      readonly docHash: string;
      readonly selectedIds: readonly string[];
      readonly stepIndex: number;
      readonly simTime: number;
      readonly hash: string;
      readonly objects: number;
      readonly logicNodes: number;
      readonly wires: number;
      readonly logicValid: boolean;
    };
  }
}
