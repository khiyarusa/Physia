import type * as RapierModule from '@dimforge/rapier3d-compat';

export type RapierNamespace = typeof RapierModule;

let rapier: RapierNamespace | null = null;
let loadPromise: Promise<RapierNamespace> | null = null;

/**
 * Lazily load and initialise the Rapier WASM bundle. The dynamic import keeps
 * the ~1.6 MB gzip WASM chunk out of the home shell (stage 03 §13) and lets
 * the worker load only when a mechanics scene opens.
 */
export async function ensureRapier(): Promise<RapierNamespace> {
  if (rapier) {
    return rapier;
  }
  if (!loadPromise) {
    loadPromise = (async () => {
      const imported = await import('@dimforge/rapier3d-compat');
      const namespace = (imported.default ?? imported) as RapierNamespace;
      await namespace.init();
      rapier = namespace;
      return namespace;
    })().catch((error: unknown) => {
      loadPromise = null;
      throw error;
    });
  }
  return loadPromise;
}

export function getRapier(): RapierNamespace {
  if (!rapier) {
    throw new Error('mech.error.wasmNotReady');
  }
  return rapier;
}

export function isRapierReady(): boolean {
  return rapier !== null;
}
