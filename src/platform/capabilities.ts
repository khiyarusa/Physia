import { SCREENSHOT_CAPABILITY_FIXTURE } from '../config/quality';

export interface Capabilities {
  readonly webgl2: boolean;
  readonly webgpu: boolean;
  readonly maxTextureSize: number;
  readonly deviceMemoryGb: number | null;
  readonly hardwareConcurrency: number;
  readonly prefersReducedMotion: boolean;
  readonly rendererString: string | null;
}

interface NavigatorWithHints extends Navigator {
  readonly deviceMemory?: number;
  readonly gpu?: unknown;
}

function readDeviceMemory(): number | null {
  const nav = navigator as NavigatorWithHints;
  const memory = nav.deviceMemory;
  return typeof memory === 'number' && Number.isFinite(memory) ? memory : null;
}

function readWebGpu(): boolean {
  const nav = navigator as NavigatorWithHints;
  return 'gpu' in nav && nav.gpu !== undefined && nav.gpu !== null;
}

interface WebGlProbeResult {
  readonly webgl2: boolean;
  readonly maxTextureSize: number;
  readonly rendererString: string | null;
}

function probeWebGl2(): WebGlProbeResult {
  if (typeof document === 'undefined') {
    return { webgl2: false, maxTextureSize: 0, rendererString: null };
  }
  let canvas: HTMLCanvasElement | null = null;
  let gl: WebGL2RenderingContext | null = null;
  try {
    canvas = document.createElement('canvas');
    gl = canvas.getContext('webgl2', {
      failIfMajorPerformanceCaveat: false,
      antialias: false,
      depth: false,
      stencil: false,
    });
    if (!gl) {
      return { webgl2: false, maxTextureSize: 0, rendererString: null };
    }
    const maxTextureSize = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE));
    let rendererString: string | null = null;
    const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
    if (debugInfo) {
      const raw = gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL);
      rendererString = typeof raw === 'string' ? raw : null;
    }
    const loseContext = gl.getExtension('WEBGL_lose_context');
    loseContext?.loseContext();
    return {
      webgl2: true,
      maxTextureSize: Number.isFinite(maxTextureSize) ? maxTextureSize : 0,
      rendererString,
    };
  } catch {
    return { webgl2: false, maxTextureSize: 0, rendererString: null };
  } finally {
    canvas = null;
    gl = null;
  }
}

export function isScreenshotMode(
  search: string = typeof window === 'undefined' ? '' : window.location.search,
): boolean {
  return new URLSearchParams(search).get('screenshot') === '1';
}

/**
 * Capability probe stub (stage 00 §11): checks WebGL2 with a throwaway context,
 * reads MAX_TEXTURE_SIZE and renderer string when exposed, then loses the
 * context explicitly to avoid leaking context slots.
 */
export function probeCapabilities(): Capabilities {
  if (isScreenshotMode()) {
    return { ...SCREENSHOT_CAPABILITY_FIXTURE };
  }
  const webgl = probeWebGl2();
  const prefersReducedMotion =
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false;
  const cores =
    typeof navigator !== 'undefined' && Number.isFinite(navigator.hardwareConcurrency)
      ? navigator.hardwareConcurrency
      : 1;
  return {
    webgl2: webgl.webgl2,
    webgpu: readWebGpu(),
    maxTextureSize: webgl.maxTextureSize,
    deviceMemoryGb: readDeviceMemory(),
    hardwareConcurrency: cores,
    prefersReducedMotion,
    rendererString: webgl.rendererString,
  };
}

export function toTierProbe(capabilities: Capabilities) {
  return {
    webgl2: capabilities.webgl2,
    deviceMemoryGb: capabilities.deviceMemoryGb,
    hardwareConcurrency: capabilities.hardwareConcurrency,
    rendererString: capabilities.rendererString,
  };
}
