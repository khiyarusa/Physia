/**
 * Renderer diagnostics registry for "copy diagnostics" (deep/01 §20).
 * Pure module (no Three.js import) so the error screen and About dialog can
 * read renderer stats without pulling the renderer into the initial bundle.
 */
export interface RendererDiagnosticsSnapshot {
  readonly backend: string;
  readonly rendererString: string | null;
  readonly tier: string;
  readonly ladder: {
    readonly dprOffset: number;
    readonly ssaoEnabled: boolean;
    readonly bloomScaleFactor: number;
    readonly shadowThrottle: boolean;
  };
  readonly dpr: number;
  readonly canvasSize: readonly [number, number];
  readonly drawCalls: number;
  readonly triangles: number;
  readonly programs: number;
  readonly textures: number;
  readonly geometries: number;
  readonly frameMsP50: number;
  readonly frameMsP95: number;
  readonly contextLosses: number;
  readonly controllerLog: readonly unknown[];
}

export type RendererDiagnosticsProvider = () => RendererDiagnosticsSnapshot | null;

let activeProvider: RendererDiagnosticsProvider | null = null;

export function registerRendererDiagnostics(provider: RendererDiagnosticsProvider): () => void {
  activeProvider = provider;
  return () => {
    if (activeProvider === provider) {
      activeProvider = null;
    }
  };
}

export function getRendererDiagnostics(): RendererDiagnosticsSnapshot | null {
  try {
    return activeProvider?.() ?? null;
  } catch {
    return null;
  }
}
