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
    const restDoc: Record<string, unknown> = { ...doc };
    delete restDoc.gravity;
    const legacyEntities = Array.isArray(doc.entities) ? doc.entities : [];
    const legacyEnvironment = isRecord(doc.environment) ? doc.environment : {};
    doc = {
      ...restDoc,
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
  if (doc.schemaVersion === 1) {
    const entities = Array.isArray(doc.entities) ? (doc.entities as Record<string, unknown>[]) : [];
    const constraints = Array.isArray(doc.constraints)
      ? (doc.constraints as Record<string, unknown>[])
      : [];
    doc = {
      ...doc,
      schemaVersion: 2,
      entities: entities.map((entity) => ({
        ...entity,
        ...(typeof entity.toolId === 'string'
          ? {}
          : {
              toolId:
                typeof entity.kind === 'string' && entity.kind !== 'rigid-body'
                  ? `mech.${entity.kind}`
                  : `mech.${String((entity.params as Record<string, unknown> | undefined)?.toolShape ?? 'box')}`,
            }),
      })),
      constraints: constraints.map((constraint) => ({
        ...constraint,
        ...(typeof constraint.toolId === 'string'
          ? {}
          : { toolId: `mech.${String(constraint.type)}` }),
      })),
      groups: Array.isArray(doc.groups) ? doc.groups : [],
      logic: Array.isArray(doc.logic) ? doc.logic : [],
      wires: Array.isArray(doc.wires) ? doc.wires : [],
      meta: isRecord(doc.meta) ? doc.meta : { tags: [] },
    };
  }
  if (doc.schemaVersion === 2) {
    const legacyGraph = isRecord(doc.dataGraph) ? doc.dataGraph : null;
    const dock = legacyGraph?.dock;
    const graph = legacyGraph
      ? {
          ...legacyGraph,
          dock: dock === 'bottom' || dock === 'side' ? dock : 'floating',
          collapsed: typeof legacyGraph.collapsed === 'boolean' ? legacyGraph.collapsed : false,
          xMode: legacyGraph.xMode === 'xy' ? 'xy' : 'time',
        }
      : { dock: 'floating', collapsed: false, xMode: 'time' };
    doc = {
      ...doc,
      schemaVersion: 3,
      groups: Array.isArray(doc.groups) ? doc.groups : [],
      logic: Array.isArray(doc.logic) ? doc.logic : [],
      wires: Array.isArray(doc.wires) ? doc.wires : [],
      meta: isRecord(doc.meta) ? doc.meta : { tags: [] },
      dataGraph: graph,
      dataRecordings: Array.isArray(doc.dataRecordings) ? doc.dataRecordings : [],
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
    newerVersion: typeof after === 'number' && after > 3,
  };
}
