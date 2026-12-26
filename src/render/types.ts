import type { EffectId } from '../config/effects';
import type { VisualLabId } from '../config/lab-visuals';
import type { LabId } from '../labs/types';

export type MaterialId =
  | 'glossy'
  | 'matte'
  | 'metal'
  | 'glass'
  | 'emissive'
  | 'rubber'
  | 'wood'
  | 'ice';

export type BodyShape = 'sphere' | 'box' | 'cylinder' | 'capsule' | 'cone';

export interface BodyDescriptor {
  readonly id: string;
  readonly shape: BodyShape;
  readonly size: readonly [number, number, number];
  readonly materialId: MaterialId;
  /** sRGB hex; converted once to linear at material/pool creation. */
  readonly color: string;
  readonly castShadow: boolean;
  readonly receiveShadow: boolean;
}

export interface Transform {
  readonly position: readonly [number, number, number];
  readonly quaternion: readonly [number, number, number, number];
}

export interface SceneProp {
  readonly id: string;
  readonly kind: 'spring';
  readonly color: string;
  readonly coils: number;
  readonly radius: number;
  readonly height: number;
}

export interface SceneCamera {
  readonly azimuthRad: number;
  readonly polarRad: number;
  readonly distanceM: number;
  readonly target: readonly [number, number, number];
}

export interface SceneDescriptor {
  readonly id: string;
  readonly lab: LabId;
  readonly accentHex: string;
  readonly theme: 'light' | 'dark';
  readonly bodies: readonly BodyDescriptor[];
  readonly floor: boolean;
  readonly grid: boolean;
  readonly props?: readonly SceneProp[];
  readonly camera?: SceneCamera;
}

export interface ScreenshotOpts {
  readonly tier?: 'potato' | 'low' | 'medium' | 'high' | 'ultra';
  readonly width?: number;
  readonly height?: number;
  readonly time?: number;
}

export interface RenderStats {
  readonly drawCalls: number;
  readonly triangles: number;
  readonly programs: number;
  readonly textures: number;
  readonly geometries: number;
  readonly dpr: number;
  readonly frameMsP50: number;
  readonly frameMsP95: number;
  readonly tier: string;
  readonly bodyDrawCalls: number;
  readonly fps: number;
  readonly backend: 'webgl2';
  readonly contextLosses: number;
  readonly gpuTimerMs: number | null;
  readonly memoryEstimateMb: number;
  readonly ladderDprOffset: number;
  readonly ladderSsao: boolean;
  readonly ladderBloomScale: number;
  readonly ladderShadowThrottle: boolean;
}

export interface AdaptiveUpdate {
  readonly tier: string;
  readonly ladder: {
    readonly dprOffset: number;
    readonly ssaoEnabled: boolean;
    readonly bloomScaleFactor: number;
    readonly shadowThrottle: boolean;
  };
}

export interface RendererOptions {
  readonly canvas: HTMLCanvasElement;
  readonly tier: 'potato' | 'low' | 'medium' | 'high' | 'ultra';
  readonly theme: 'light' | 'dark';
  readonly accentHex: string;
  readonly screenshotMode?: boolean;
  readonly reducedMotion?: boolean;
  readonly colorBlindPalette?: boolean;
  readonly fixedDpr?: number;
  readonly fixedTime?: number;
  readonly faultInjectShader?: boolean;
  readonly adaptiveEnabled?: boolean;
  readonly onAdaptiveChange?: (update: AdaptiveUpdate, previousTier: string) => void;
  readonly onFirstInteraction?: () => void;
  readonly onShaderFallback?: (shaderId: string) => void;
  readonly onContextLost?: () => void;
  readonly onContextRestored?: (restoreMs: number) => void;
  readonly onBeforeFrame?: (timeSeconds: number, dtSeconds: number) => void;
  readonly lab?: VisualLabId;
  readonly overhaul?: boolean;
  readonly effectOverrides?: Readonly<Partial<Record<EffectId, boolean>>>;
}

export interface RendererHandle {
  setScene(scene: SceneDescriptor): void;
  setTransforms(transforms: ReadonlyMap<string, Transform>): void;
  setTier(tier: 'potato' | 'low' | 'medium' | 'high' | 'ultra'): void;
  focusOn(id: string): void;
  screenshot(opts: ScreenshotOpts): Promise<Blob>;
  stats(): RenderStats;
  dispose(): void;
  /** Extra stage-01 controls used by the lab shell. */
  renderAt(timeSeconds: number): void;
  setTime(timeSeconds: number): void;
  setReducedMotion(reducedMotion: boolean): void;
  setTheme(theme: 'light' | 'dark'): void;
  setColorBlindPalette(enabled: boolean): void;
  resetView(preset?: 'iso' | 'front' | 'top'): void;
  orbitBy(deltaAzimuthRad: number, deltaPolarRad: number): void;
  panBy(deltaX: number, deltaY: number): void;
  zoomBy(notches: number): void;
  setQualityOverride(override: 'auto' | 'potato' | 'low' | 'medium' | 'high' | 'ultra'): void;
  setBatteryInfo(info: { charging: boolean; level: number } | null): void;
  controllerLog(): readonly unknown[];
  isAttractIdle(): boolean;
  setSelectedForDof(id: string | null): void;
  setVisualLab(lab: VisualLabId): void;
  setOverhaul(enabled: boolean): void;
  setEffectOverrides(overrides: Readonly<Partial<Record<EffectId, boolean>>>): void;
  activeEffects(): readonly EffectId[];
  visualLab(): VisualLabId;
  backendInfo(): {
    readonly backend: 'webgl2';
    readonly webgpuApi: boolean;
    readonly lab: VisualLabId;
    readonly overhaul: boolean;
  };
  getCanvas(): HTMLCanvasElement;
  projectToScreen(
    point: readonly [number, number, number],
  ): { readonly x: number; readonly y: number; readonly visible: boolean } | null;
  /** Ray through a screen position (CSS pixels) for pointer picking/grab planes. */
  screenToRay(
    clientX: number,
    clientY: number,
  ): {
    readonly origin: readonly [number, number, number];
    readonly direction: readonly [number, number, number];
  } | null;
}
