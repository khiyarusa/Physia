/** WebGPU progressive-enhancement probe (WebGL2 renderer remains the shipped path). */
export interface WebGpuCapability {
  readonly available: boolean;
  readonly reason: 'ok' | 'no-api' | 'no-adapter' | 'headless' | 'denied';
  readonly adapterInfo?: string;
}

export function hasWebGpuApi(): boolean {
  return typeof navigator !== 'undefined' && 'gpu' in navigator;
}

export async function probeWebGpu(): Promise<WebGpuCapability> {
  if (!hasWebGpuApi()) {
    return { available: false, reason: 'no-api' };
  }
  const gpu = (navigator as Navigator & { gpu?: { requestAdapter: () => Promise<unknown | null> } })
    .gpu;
  if (!gpu) return { available: false, reason: 'no-api' };
  try {
    const adapter = (await gpu.requestAdapter()) as {
      readonly info?: { vendor?: string; architecture?: string; description?: string };
      readonly isFallbackAdapter?: boolean;
    } | null;
    if (!adapter) return { available: false, reason: 'no-adapter' };
    if (adapter.isFallbackAdapter) return { available: false, reason: 'headless' };
    const info = adapter.info;
    return {
      available: true,
      reason: 'ok',
      ...(info
        ? {
            adapterInfo: [info.vendor, info.architecture, info.description]
              .filter(Boolean)
              .join(' '),
          }
        : {}),
    };
  } catch {
    return { available: false, reason: 'denied' };
  }
}
