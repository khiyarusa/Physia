import { SIM_CONFIG } from '../config/sim';
import { createDefaultSceneDocument } from './ir';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Migration chain. v0 was never shipped; fixture included to prove the chain.
 * Pure and idempotent (calling on an already migrated doc returns unchanged).
 */
export function migrateSceneDocument(input: unknown): unknown {
  if (!isRecord(input)) {
    return input;
  }
  let doc: Record<string, unknown> = { ...input };
  if (doc.schemaVersion === 0) {
    const defaults = createDefaultSceneDocument({
      name: typeof doc.name === 'string' ? doc.name : 'Untitled scene',
      seed: typeof doc.seed === 'number' ? doc.seed : SIM_CONFIG.defaults.seed,
      lab: typeof doc.lab === 'string' ? doc.lab : 'mechanics',
    });
    const legacyGravity = doc.gravity;
    const legacyEntities = Array.isArray(doc.entities) ? doc.entities : [];
    const legacyEnvironment = isRecord(doc.environment) ? doc.environment : {};
    doc = {
      ...doc,
      schemaVersion: 1,
      id: typeof doc.id === 'string' ? doc.id : defaults.id,
      name: defaults.name,
      createdAt: typeof doc.createdAt === 'string' ? doc.createdAt : defaults.createdAt,
      modifiedAt: typeof doc.modifiedAt === 'string' ? doc.modifiedAt : defaults.modifiedAt,
      environment: {
        ...defaults.environment,
        ...legacyEnvironment,
        ...(Array.isArray(legacyGravity) ? { gravity: legacyGravity } : {}),
        ...(typeof doc.seed === 'number' ? { seed: doc.seed } : {}),
      },
      entities: legacyEntities,
      constraints: Array.isArray(doc.constraints) ? doc.constraints : [],
      probes: Array.isArray(doc.probes) ? doc.probes : [],
      camera: isRecord(doc.camera) ? doc.camera : defaults.camera,
      lab: typeof doc.lab === 'string' ? doc.lab : defaults.lab,
    };
  }
  return doc;
}

export function migrateAndReport(input: unknown): {
  readonly doc: unknown;
  readonly migrated: boolean;
  readonly newerVersion: boolean;
} {
  const before = isRecord(input) ? input.schemaVersion : undefined;
  const migratedDoc = migrateSceneDocument(input);
  const after = isRecord(migratedDoc) ? migratedDoc.schemaVersion : undefined;
  return {
    doc: migratedDoc,
    migrated: before !== after,
    newerVersion: typeof after === 'number' && after > 1,
  };
}
