import wasmUrl from '../../wasm/physia_core.wasm?url';
import { PhysiaCore } from './core';

let loaded: PhysiaCore | null = null;
let pending: Promise<PhysiaCore | null> | null = null;

export async function instantiatePhysiaCore(bytes: BufferSource): Promise<PhysiaCore> {
  const result = await WebAssembly.instantiate(bytes);
  return new PhysiaCore(result.instance);
}

/**
 * Lazily fetch and instantiate the committed wasm artifact. Returns null when
 * the environment cannot load WebAssembly (callers fall back to the TS core).
 */
export function loadPhysiaCore(): Promise<PhysiaCore | null> {
  if (loaded) {
    return Promise.resolve(loaded);
  }
  if (!pending) {
    pending = (async () => {
      if (typeof WebAssembly === 'undefined' || typeof fetch !== 'function') {
        return null;
      }
      const response = await fetch(wasmUrl);
      if (!response.ok) {
        return null;
      }
      const bytes = await response.arrayBuffer();
      const core = await instantiatePhysiaCore(bytes);
      loaded = core;
      return core;
    })().catch(() => null);
  }
  return pending;
}

export function getLoadedPhysiaCore(): PhysiaCore | null {
  return loaded;
}

/** Test/debug hook: inject an already-instantiated core (or clear it). */
export function setLoadedPhysiaCore(core: PhysiaCore | null): void {
  loaded = core;
  pending = core ? Promise.resolve(core) : null;
}
