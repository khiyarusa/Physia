import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent as ReactWheelEvent,
} from 'react';
import { labAccentHex, labFromLocationSearch } from '../config/lab-visuals';
import { QUALITY_TIERS, guessInitialTier, type QualityTier } from '../config/quality';
import { RENDER_CONFIG } from '../config/render';
import { Button, IconRefresh } from '../design/components';
import { isDarkSystemPreference, resolveTheme } from '../design/themes';
import { useI18n } from '../i18n';
import { toTierProbe } from '../platform/capabilities';
import { createRenderer } from '../render/renderer';
import {
  createBenchInstancingScene,
  createGravityShowcaseScene,
  createHeroScene,
} from '../render/scenes';
import { useSettingsStore } from '../state/settings';
import { useToastStore } from '../state/toasts';
import { qualityLabelKey } from './qualityLabels';
import { readScreenshotParams } from './screenshot-mode';
import type { Capabilities } from '../platform/capabilities';
import type { RendererHandle, RenderStats, SceneDescriptor, Transform } from '../render/types';

const PHOTO_SCALE = 2;

interface PlayLabProps {
  readonly capabilities: Capabilities;
}

interface PointerPoint {
  readonly x: number;
  readonly y: number;
}

interface NavigatorWithBattery extends Navigator {
  getBattery?: () => Promise<{
    readonly charging: boolean;
    readonly level: number;
    addEventListener: (event: string, listener: () => void) => void;
    removeEventListener: (event: string, listener: () => void) => void;
  }>;
}

interface LabDebugBridge {
  readonly handle: RendererHandle;
  readonly renderAt: (timeSeconds: number) => void;
  readonly setScene: (sceneId: 'hero' | 'bench-instancing') => void;
  readonly stats: () => RenderStats;
}

declare global {
  interface Window {
    __physiaLab?: LabDebugBridge;
  }
}

const POINTER_DRAG_THRESHOLD_PX = 2;
const PINCH_LOG_EPSILON = 0.0001;

export function PlayLab({ capabilities }: PlayLabProps) {
  const { t, number } = useI18n();
  const screenshot = useMemo(
    () => readScreenshotParams(typeof window === 'undefined' ? '' : window.location.search),
    [],
  );
  const settings = useSettingsStore((state) => state.settings);
  const updateSettings = useSettingsStore((state) => state.updateSettings);
  const pushToast = useToastStore((state) => state.pushToast);

  const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(() =>
    isDarkSystemPreference(),
  );
  const effectiveTheme = resolveTheme(settings.theme, systemPrefersDark);
  const reducedMotion = settings.reducedMotion || capabilities.prefersReducedMotion;
  const [ready, setReady] = useState(false);
  const [initError, setInitError] = useState<Error | null>(null);
  const [hintVisible, setHintVisible] = useState(!screenshot.active);
  const [contextLost, setContextLost] = useState(false);
  const [perfExpanded, setPerfExpanded] = useState(false);
  const [stats, setStats] = useState<RenderStats | null>(null);
  const [photoMode, setPhotoMode] = useState(false);
  const [exportingPhoto, setExportingPhoto] = useState(false);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const handleRef = useRef<RendererHandle | null>(null);
  const pointersRef = useRef(new Map<number, PointerPoint>());
  const dragModeRef = useRef<'orbit' | 'pan' | null>(null);
  const pinchRef = useRef<number | null>(null);
  const draggingRef = useRef(false);

  const showcase = useMemo(() => {
    if (typeof window === 'undefined') return false;
    const params = new URLSearchParams(window.location.search);
    return screenshot.scene === 'graphics-showcase' || params.get('graphics') === 'overhaul';
  }, [screenshot.scene]);
  const showcaseLab = useMemo(
    () => labFromLocationSearch(typeof window === 'undefined' ? '' : window.location.search),
    [],
  );
  const sceneId = screenshot.scene === 'bench-instancing' ? 'bench-instancing' : 'hero';
  const bodyCount =
    sceneId === 'bench-instancing'
      ? RENDER_CONFIG.bench.sphereCount + RENDER_CONFIG.bench.boxCount
      : RENDER_CONFIG.hero.ringCounts.reduce((total, count) => total + count, 0);

  const initialTier: QualityTier = useMemo(() => {
    if (screenshot.tier) {
      return screenshot.tier;
    }
    if (settings.quality !== 'auto') {
      return settings.quality;
    }
    return guessInitialTier(toTierProbe(capabilities)) ?? 'low';
  }, [capabilities, screenshot.tier, settings.quality]);

  useEffect(() => {
    if (ready && !screenshot.active) {
      stageRef.current?.setAttribute('data-render-ready', 'true');
    }
  }, [ready, screenshot.active]);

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
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }
    let cancelled = false;
    let localHandle: RendererHandle | null = null;
    let batteryObject: Awaited<ReturnType<NonNullable<NavigatorWithBattery['getBattery']>>> | null =
      null;
    let batteryListener: (() => void) | null = null;

    const rawBundle =
      sceneId === 'bench-instancing'
        ? createBenchInstancingScene(effectiveTheme)
        : showcase && showcaseLab === 'gravity'
          ? createGravityShowcaseScene(effectiveTheme)
          : createHeroScene(effectiveTheme);
    const bundle = showcase
      ? {
          ...rawBundle,
          descriptor: {
            ...rawBundle.descriptor,
            accentHex: labAccentHex(showcaseLab),
          },
        }
      : rawBundle;

    const adaptiveEnabled = !screenshot.active && settings.quality === 'auto';

    const options = {
      canvas,
      tier: initialTier,
      theme: effectiveTheme,
      accentHex: bundle.descriptor.accentHex,
      screenshotMode: screenshot.active,
      reducedMotion,
      colorBlindPalette: settings.colorBlindPalette,
      adaptiveEnabled,
      faultInjectShader: screenshot.fault === 'shader',
      ...(showcase ? { lab: showcaseLab, overhaul: true } : {}),
      ...(screenshot.active ? { fixedDpr: 1 } : {}),
      ...(screenshot.time !== null ? { fixedTime: screenshot.time } : {}),
      ...(sceneId === 'hero' && 'updateTransforms' in bundle && !screenshot.active
        ? {
            onBeforeFrame: (_timeSeconds: number, _dtSeconds: number) => {
              localHandle?.setTransforms(
                (bundle as ReturnType<typeof createHeroScene>).updateTransforms(_timeSeconds),
              );
            },
          }
        : {}),
      onFirstInteraction: () => setHintVisible(false),
      onShaderFallback: () => {
        pushToast('render.shaderFallback');
        stageRef.current?.setAttribute('data-shader-fallback', 'true');
      },
      onContextLost: () => setContextLost(true),
      onContextRestored: (restoreMs: number) => {
        setContextLost(false);
        stageRef.current?.setAttribute('data-restore-ms', String(Math.round(restoreMs)));
        stageRef.current?.setAttribute(
          'data-context-restored',
          String(Number(stageRef.current.getAttribute('data-context-restored') ?? '0') + 1),
        );
      },
      onAdaptiveChange: (update: { tier: string; ladder: unknown }, previousTier: string) => {
        void update;
        pushToast('render.qualityAdjusted', undefined, {
          labelKey: 'render.undo',
          onAction: () => {
            void useSettingsStore
              .getState()
              .updateSettings({ quality: previousTier as QualityTier });
          },
        });
      },
    };

    try {
      localHandle = createRenderer(options);
      handleRef.current = localHandle;
      localHandle.setScene(bundle.descriptor);
      localHandle.setTransforms(bundle.transforms);
      if (screenshot.active) {
        const time = screenshot.time ?? RENDER_CONFIG.screenshot.defaultT;
        if (sceneId === 'hero' && 'updateTransforms' in bundle) {
          const heroBundle = bundle as ReturnType<typeof createHeroScene>;
          localHandle.setTransforms(heroBundle.updateTransforms(time));
        }
        for (let i = 0; i < RENDER_CONFIG.screenshot.warmupFrames; i += 1) {
          localHandle.renderAt(time);
        }
        localHandle.renderAt(time);
        stageRef.current?.setAttribute('data-render-ready', 'true');
      } else {
        if (sceneId === 'hero' && 'updateTransforms' in bundle) {
          localHandle.setTransforms(
            (bundle as ReturnType<typeof createHeroScene>).updateTransforms(0),
          );
        }
        requestAnimationFrame(() => {
          if (!cancelled) {
            setReady(true);
          }
        });
      }

      if (screenshot.active || screenshot.debug || import.meta.env.DEV) {
        window.__physiaLab = {
          handle: localHandle,
          renderAt: (timeSeconds) => localHandle?.renderAt(timeSeconds),
          setScene: (nextSceneId) => {
            if (!localHandle) {
              return;
            }
            const nextBundle =
              nextSceneId === 'bench-instancing'
                ? createBenchInstancingScene(effectiveTheme)
                : createHeroScene(effectiveTheme);
            localHandle.setScene(nextBundle.descriptor as SceneDescriptor);
            localHandle.setTransforms(nextBundle.transforms as ReadonlyMap<string, Transform>);
          },
          stats: () => localHandle?.stats() ?? ({} as RenderStats),
        };
        if (showcase) {
          stageRef.current?.setAttribute('data-showcase-lab', showcaseLab);
        }
      }

      const nav = navigator as NavigatorWithBattery;
      if (typeof nav.getBattery === 'function') {
        void nav
          .getBattery()
          .then((battery) => {
            if (cancelled) {
              return;
            }
            batteryObject = battery;
            batteryListener = () => {
              handleRef.current?.setBatteryInfo({
                charging: battery.charging,
                level: battery.level,
              });
            };
            batteryListener();
            battery.addEventListener('chargingchange', batteryListener);
            battery.addEventListener('levelchange', batteryListener);
          })
          .catch(() => undefined);
      }
    } catch (error) {
      setInitError(error instanceof Error ? error : new Error(String(error)));
      return;
    }

    return () => {
      cancelled = true;
      if (batteryObject && batteryListener) {
        batteryObject.removeEventListener('chargingchange', batteryListener);
        batteryObject.removeEventListener('levelchange', batteryListener);
      }
      localHandle?.dispose();
      handleRef.current = null;
      if (window.__physiaLab?.handle === localHandle) {
        delete window.__physiaLab;
      }
    };
    // Mount-once renderer lifecycle; setting changes are synced by the effects below.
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

  useEffect(() => {
    if (screenshot.active) {
      return;
    }
    if (settings.quality === 'auto') {
      handleRef.current?.setQualityOverride('auto');
    } else if ((QUALITY_TIERS as readonly string[]).includes(settings.quality)) {
      handleRef.current?.setQualityOverride(settings.quality as QualityTier);
    }
  }, [settings.quality, screenshot.active]);

  useLayoutEffect(() => {
    if (typeof document === 'undefined') return;
    if (photoMode) document.documentElement.dataset.photoMode = 'true';
    else delete document.documentElement.dataset.photoMode;
    return () => {
      delete document.documentElement.dataset.photoMode;
    };
  }, [photoMode]);

  const exportPhoto = useCallback(async () => {
    const handle = handleRef.current;
    const stage = stageRef.current;
    if (!handle || !stage) return;
    setExportingPhoto(true);
    try {
      const width = Math.max(1, Math.round(stage.clientWidth * PHOTO_SCALE));
      const height = Math.max(1, Math.round(stage.clientHeight * PHOTO_SCALE));
      const blob = await handle.screenshot({ width, height });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = 'physia-photo.png';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
    } catch {
      pushToast('photo.exportFailed');
    } finally {
      setExportingPhoto(false);
    }
  }, [pushToast]);

  useEffect(() => {
    if (!ready) {
      return;
    }
    const timer = setInterval(() => {
      if (handleRef.current) {
        setStats(handleRef.current.stats());
      }
    }, RENDER_CONFIG.timing.perfMeterRefreshMs);
    return () => clearInterval(timer);
  }, [ready]);

  const togglePerfMeter = useCallback(() => {
    void updateSettings({
      showPerfMeter: !useSettingsStore.getState().settings.showPerfMeter,
    });
  }, [updateSettings]);

  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) {
        return;
      }
      const key = event.key.toLowerCase();
      if (key === 'p') {
        event.preventDefault();
        setPhotoMode((value) => !value);
        return;
      }
      if (key !== 'f') {
        return;
      }
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'SELECT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }
      event.preventDefault();
      togglePerfMeter();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [togglePerfMeter]);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const handle = handleRef.current;
    if (!handle) {
      return;
    }
    const stepAzimuth = RENDER_CONFIG.camera.keyboardOrbitStepRad;
    const stepPolar = RENDER_CONFIG.camera.keyboardPolarStepRad;
    switch (event.key) {
      case 'ArrowLeft':
        event.preventDefault();
        handle.orbitBy(-stepAzimuth, 0);
        break;
      case 'ArrowRight':
        event.preventDefault();
        handle.orbitBy(stepAzimuth, 0);
        break;
      case 'ArrowUp':
        event.preventDefault();
        handle.orbitBy(0, -stepPolar);
        break;
      case 'ArrowDown':
        event.preventDefault();
        handle.orbitBy(0, stepPolar);
        break;
      case '+':
      case '=':
        event.preventDefault();
        handle.zoomBy(-1);
        break;
      case '-':
      case '_':
        event.preventDefault();
        handle.zoomBy(1);
        break;
      case '1':
        event.preventDefault();
        handle.resetView('iso');
        break;
      case '2':
        event.preventDefault();
        handle.resetView('front');
        break;
      case '3':
        event.preventDefault();
        handle.resetView('top');
        break;
      default:
        break;
    }
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.target !== canvasRef.current) {
      return;
    }
    stageRef.current?.focus();
    if (stageRef.current?.setPointerCapture) {
      stageRef.current.setPointerCapture(event.pointerId);
    }
    pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointersRef.current.size === 1) {
      dragModeRef.current = event.button === 2 || event.shiftKey ? 'pan' : 'orbit';
      draggingRef.current = false;
    } else if (pointersRef.current.size === 2) {
      const points = [...pointersRef.current.values()];
      const first = points[0];
      const second = points[1];
      if (first && second) {
        pinchRef.current = Math.hypot(first.x - second.x, first.y - second.y);
      }
    }
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const previous = pointersRef.current.get(event.pointerId);
    const handle = handleRef.current;
    if (!previous || !handle) {
      return;
    }
    const next = { x: event.clientX, y: event.clientY };
    pointersRef.current.set(event.pointerId, next);
    if (pointersRef.current.size === 1 && dragModeRef.current) {
      const dx = next.x - previous.x;
      const dy = next.y - previous.y;
      if (Math.abs(dx) + Math.abs(dy) > POINTER_DRAG_THRESHOLD_PX) {
        draggingRef.current = true;
      }
      if (!draggingRef.current) {
        return;
      }
      if (dragModeRef.current === 'orbit') {
        handle.orbitBy(
          -dx * RENDER_CONFIG.camera.orbitSpeed,
          -dy * RENDER_CONFIG.camera.orbitSpeed,
        );
      } else {
        handle.panBy(-dx, dy);
      }
    } else if (pointersRef.current.size === 2) {
      const points = [...pointersRef.current.values()];
      const first = points[0];
      const second = points[1];
      if (first && second) {
        const distance = Math.hypot(first.x - second.x, first.y - second.y);
        const previousPinch = pinchRef.current;
        if (previousPinch !== null && previousPinch > 0 && distance > 0) {
          const factor = distance / Math.max(PINCH_LOG_EPSILON, previousPinch);
          handle.orbitBy(0, 0);
          handle.zoomBy(Math.log(factor) / Math.log(RENDER_CONFIG.camera.zoomFactor));
        }
        pinchRef.current = distance;
      }
    }
  };

  const onPointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    pointersRef.current.delete(event.pointerId);
    if (pointersRef.current.size < 2) {
      pinchRef.current = null;
    }
    if (pointersRef.current.size === 0) {
      dragModeRef.current = null;
      draggingRef.current = false;
    }
    if (stageRef.current?.hasPointerCapture?.(event.pointerId)) {
      stageRef.current.releasePointerCapture(event.pointerId);
    }
  };

  const onWheel = (event: ReactWheelEvent<HTMLDivElement>) => {
    event.preventDefault();
    handleRef.current?.zoomBy(event.deltaY > 0 ? 1 : -1);
  };

  const tierName = stats
    ? t(qualityLabelKey(stats.tier as QualityTier))
    : t(qualityLabelKey(initialTier));

  return (
    <div
      ref={stageRef}
      className="lab-stage"
      data-testid="lab-stage"
      data-scene={sceneId}
      tabIndex={0}
      role="application"
      aria-label={t('render.canvasLabel')}
      onKeyDown={onKeyDown}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onWheel={onWheel}
      onContextMenu={(event) => event.preventDefault()}
    >
      <canvas ref={canvasRef} className="lab-canvas" data-testid="lab-canvas" aria-hidden="true" />

      <div className="lab-badge glass" data-testid="lab-badge">
        {sceneId === 'bench-instancing'
          ? t('render.benchBadge', { count: number(bodyCount) })
          : t('render.heroBadge')}
      </div>

      {!ready && !screenshot.active && !initError ? (
        <div className="lab-overlay glass" role="status">
          {t('render.loading')}
        </div>
      ) : null}

      {hintVisible && !screenshot.active && ready && !contextLost ? (
        <div className="lab-hint glass" data-testid="drag-hint">
          {t('render.dragHint')}
        </div>
      ) : null}

      {contextLost ? (
        <div className="lab-overlay glass" role="status" data-testid="context-lost">
          {t('render.restoringGraphics')}
        </div>
      ) : null}

      {!screenshot.active && ready ? (
        <button
          type="button"
          className="sim-chip-btn play-photo-toggle glass"
          data-testid="photo-toggle"
          aria-pressed={photoMode}
          onClick={() => setPhotoMode((value) => !value)}
        >
          {photoMode ? t('photo.exit') : t('photo.enter')}
        </button>
      ) : null}

      {photoMode ? (
        <div
          className="play-photo-bar glass"
          role="toolbar"
          aria-label={t('photo.bar')}
          data-testid="photo-bar"
        >
          <Button variant="ghost" className="btn--small" onClick={() => setPhotoMode(false)}>
            {t('photo.exit')}
          </Button>
          <Button
            variant="secondary"
            className="btn--small"
            onClick={() => handleRef.current?.resetView('iso')}
          >
            {t('photo.viewIso')}
          </Button>
          <Button
            variant="secondary"
            className="btn--small"
            onClick={() => handleRef.current?.resetView('front')}
          >
            {t('photo.viewFront')}
          </Button>
          <Button
            variant="secondary"
            className="btn--small"
            onClick={() => handleRef.current?.resetView('top')}
          >
            {t('photo.viewTop')}
          </Button>
          <Button
            variant="primary"
            className="btn--small"
            loading={exportingPhoto}
            onClick={() => void exportPhoto()}
            data-testid="photo-export"
          >
            {t('photo.export')}
          </Button>
        </div>
      ) : null}

      {settings.showPerfMeter && stats ? (
        <button
          type="button"
          className="perf-pill glass"
          data-testid="perf-pill"
          aria-label={t('render.perfToggle')}
          onClick={() => setPerfExpanded((value) => !value)}
        >
          <span className="perf-pill__primary num">
            {t('render.fps', { fps: number(Math.round(stats.fps)) })}
          </span>
          <span className="perf-pill__sep" aria-hidden="true" />
          <span className="num">{t('render.tier', { tier: tierName })}</span>
          {perfExpanded ? (
            <>
              <span className="perf-pill__sep" aria-hidden="true" />
              <span className="num">
                {t('render.p95', { ms: number(stats.frameMsP95, { maximumFractionDigits: 1 }) })}
              </span>
              <span className="perf-pill__sep" aria-hidden="true" />
              <span className="num">{t('render.calls', { calls: number(stats.drawCalls) })}</span>
              <span className="perf-pill__sep" aria-hidden="true" />
              <span className="num">
                {t('render.tris', { tris: number(Math.round(stats.triangles)) })}
              </span>
            </>
          ) : null}
        </button>
      ) : null}

      {initError ? (
        <div className="lab-error glass" role="alert">
          <h2 className="lab-error__title">{t('render.unavailableTitle')}</h2>
          <p className="lab-error__body">{t('render.unavailableBody')}</p>
          <Button
            variant="primary"
            icon={<IconRefresh size={18} />}
            onClick={() => window.location.reload()}
          >
            {t('render.retry')}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
