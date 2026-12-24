import { SANDBOX_CONFIG } from '../../config/sandbox';
import { cloneScene } from '../../sim/history';
import { validateLogic, type LogicValidationIssue } from '../../sim/logic';
import { getTool, isKnownToolId, type SandboxToolDef, type SpawnResult } from './registry';
import type {
  ConstraintIR,
  EntityIR,
  GroupIR,
  LogicNodeIR,
  SceneDocument,
  Vec3,
  WireIR,
} from '../../sim/ir';

export interface ClipboardPayload {
  readonly entities: readonly EntityIR[];
  readonly constraints: readonly ConstraintIR[];
  readonly logic: readonly LogicNodeIR[];
  readonly wires: readonly WireIR[];
}

export function createSandboxDocument(options?: {
  readonly name?: string;
  readonly seed?: number;
}): SceneDocument {
  const base = createEmptySandbox(options);
  return base;
}

function createEmptySandbox(options?: {
  readonly name?: string;
  readonly seed?: number;
}): SceneDocument {
  const doc: SceneDocument = {
    schemaVersion: 2,
    id: `sandbox-${options?.seed ?? 1}`,
    name: options?.name ?? 'Untitled sandbox',
    createdAt: '2026-01-01T00:00:00.000Z',
    modifiedAt: '2026-01-01T00:00:00.000Z',
    environment: {
      gravity: [0, -9.81, 0],
      airDensity: 1.225,
      dtHz: 120,
      integrator: 'semi-implicit-euler',
      seed: options?.seed ?? 1,
      timeScaleDefault: 1,
    },
    entities: [
      {
        id: 'floor',
        kind: 'rigid-body',
        name: 'Floor',
        position: [0, -0.25, 0],
        velocity: [0, 0, 0],
        params: {},
        appearance: { shape: 'box', size: [24, 0.5, 18], color: '#64748B', materialId: 'matte' },
        orientation: [0, 0, 0, 1],
        angularVelocity: [0, 0, 0],
        bodyType: 'fixed',
        material: { density: 700, friction: 0.7, restitution: 0.05 },
        linearDamping: 0,
        angularDamping: 0,
        ccd: false,
        toolId: 'mech.wall',
      },
    ],
    constraints: [],
    probes: [],
    camera: { target: [0, 1.5, 0], distance: 15, azimuth: 0.62, polar: 1.04 },
    lab: 'sandbox',
    groups: [],
    logic: [],
    wires: [],
    meta: { tags: [] },
  };
  return doc;
}

export function ensureSandboxDocument(doc: SceneDocument): SceneDocument {
  const next = cloneScene(doc);
  const cast = next as SceneDocument & { schemaVersion: 1 | 2 };
  void cast;
  const upgraded: SceneDocument = {
    ...next,
    schemaVersion: 2,
    groups: next.groups ?? [],
    logic: next.logic ?? [],
    wires: next.wires ?? [],
    meta: next.meta ?? { tags: [] },
  };
  next.groups = next.groups ?? [];
  next.logic = next.logic ?? [];
  next.wires = next.wires ?? [];
  next.meta = next.meta ?? { tags: [] };
  for (const entity of next.entities) {
    if (entity.toolId && !isKnownToolId(entity.toolId)) {
      entity.options = { ...(entity.options ?? {}), placeholder: true };
    }
  }
  void cast;
  return {
    ...upgraded,
    entities: next.entities,
    groups: next.groups,
    logic: next.logic,
    wires: next.wires,
    meta: next.meta,
  };
}

export function updateEntity(
  doc: SceneDocument,
  id: string,
  updater: (entity: EntityIR) => EntityIR,
): SceneDocument {
  const next = cloneScene(doc);
  next.entities = next.entities.map((entity) => (entity.id === id ? updater(entity) : entity));
  return next;
}

export function updateEntityOptions(
  doc: SceneDocument,
  id: string,
  patch: Record<string, number | string | boolean>,
): SceneDocument {
  const next = cloneScene(doc);
  const entity = next.entities.find((item) => item.id === id);
  if (!entity) return next;
  entity.options = { ...(entity.options ?? {}), ...patch };
  const tool = getTool(entity.toolId);
  for (const schema of tool?.params ?? []) {
    if (!(schema.key in patch)) continue;
    const value = patch[schema.key];
    if (schema.target === 'param' && typeof value === 'number') {
      entity.params = { ...entity.params, [schema.key]: value };
    } else if (schema.target === 'surfaceVelocity' && typeof value === 'number') {
      const dir = Number(entity.options.direction ?? 1) >= 0 ? 1 : -1;
      entity.surfaceVelocity = value * dir;
    } else if (schema.target === 'constraint') {
      next.constraints = next.constraints.map((constraint) => {
        const linked = constraint.a === id || constraint.b === id || constraint.c === id;
        if (!linked) return constraint;
        if (schema.key === 'stiffness' && typeof value === 'number')
          return { ...constraint, stiffness: value };
        if (schema.key === 'damping' && typeof value === 'number')
          return { ...constraint, damping: value };
        if (schema.key === 'restLength' && typeof value === 'number')
          return { ...constraint, restLength: value };
        if (schema.key === 'maxLength' && typeof value === 'number')
          return { ...constraint, maxLength: value };
        if (schema.key === 'breakForce' && typeof value === 'number' && value > 0)
          return { ...constraint, breakForce: value };
        if (
          (schema.key === 'motorSpeed' || schema.key === 'speed') &&
          typeof value === 'number' &&
          constraint.motor
        ) {
          return { ...constraint, motor: { ...constraint.motor, speed: value } };
        }
        if (schema.key === 'maxTorque' && typeof value === 'number' && constraint.motor) {
          return { ...constraint, motor: { ...constraint.motor, maxTorque: value } };
        }
        return constraint;
      });
    }
  }
  if (patch.direction !== undefined && tool?.toolId === 'mech.conveyor') {
    const speed = Number(entity.options.speed ?? 0);
    entity.surfaceVelocity = (String(patch.direction) === '-1' ? -1 : 1) * speed;
  }
  if (patch.speed !== undefined && tool?.toolId === 'mech.conveyor') {
    entity.surfaceVelocity =
      (String(entity.options.direction ?? '1') === '-1' ? -1 : 1) * Number(patch.speed ?? 0);
  }
  if (patch.static !== undefined && tool?.toolId === 'mech.wall') {
    entity.bodyType = patch.static ? 'fixed' : 'dynamic';
  }
  if (tool?.toolId === 'mech.ramp') {
    const length = Number(entity.options.length ?? 2.6);
    const angleDeg = Number(entity.options.angleDeg ?? 25);
    const width = Number(entity.options.width ?? 1.5);
    const angle = (angleDeg * Math.PI) / 180;
    entity.appearance = { ...entity.appearance, size: [length, 0.16, width] };
    entity.orientation = [0, 0, Math.sin(-angle / 2), Math.cos(-angle / 2)];
    entity.position = [
      entity.position[0],
      (length / 2) * Math.sin(angle) + 0.08 * Math.cos(angle) + 0.02,
      entity.position[2],
    ];
  }
  return next;
}

export function resizeEntity(doc: SceneDocument, id: string, size: Vec3): SceneDocument {
  const next = cloneScene(doc);
  const entity = next.entities.find((item) => item.id === id);
  if (!entity) return next;
  const old = entity.appearance.size;
  const ratios: Vec3 = [size[0] / old[0], size[1] / old[1], size[2] / old[2]];
  entity.appearance = { ...entity.appearance, size: [...size] as Vec3 };
  if (entity.colliders) {
    entity.colliders = entity.colliders.map((collider) => ({
      ...collider,
      size: [
        collider.size[0] * ratios[0],
        collider.size[1] * ratios[1],
        collider.size[2] * ratios[2],
      ] as Vec3,
      ...(collider.offset
        ? {
            offset: [
              collider.offset[0] * ratios[0],
              collider.offset[1] * ratios[1],
              collider.offset[2] * ratios[2],
            ] as Vec3,
          }
        : {}),
      ...(collider.rotation
        ? { rotation: [...collider.rotation] as [number, number, number, number] }
        : {}),
      ...(collider.points
        ? { points: collider.points.map((v, i) => v * (ratios[i % 3] ?? 1)) }
        : {}),
    }));
  }
  return next;
}

export function setEntityTransform(
  doc: SceneDocument,
  id: string,
  transform: { readonly position?: Vec3; readonly rotationDeg?: number; readonly size?: Vec3 },
): SceneDocument {
  let next = cloneScene(doc);
  const entity = next.entities.find((item) => item.id === id);
  if (!entity) return next;
  if (transform.position) entity.position = [...transform.position] as Vec3;
  if (transform.rotationDeg !== undefined) {
    const a = (transform.rotationDeg * Math.PI) / 180;
    entity.orientation = [0, 0, Math.sin(a / 2), Math.cos(a / 2)];
  }
  if (transform.size) next = resizeEntity(next, id, transform.size);
  return next;
}

export function appendSpawnResult(doc: SceneDocument, result: SpawnResult): SceneDocument {
  const next = cloneScene(doc);
  next.entities.push(
    ...cloneScene({ ...doc, entities: [...result.entities], constraints: [] }).entities,
  );
  next.constraints.push(
    ...cloneScene({ ...doc, entities: [], constraints: [...result.constraints] }).constraints,
  );
  return next;
}

export function deleteEntities(doc: SceneDocument, ids: readonly string[]): SceneDocument {
  const drop = new Set(ids);
  const next = cloneScene(doc);
  next.entities = next.entities.filter((entity) => !drop.has(entity.id));
  next.constraints = next.constraints.filter(
    (constraint) =>
      !drop.has(constraint.a) &&
      !drop.has(constraint.b) &&
      !(constraint.c && drop.has(constraint.c)),
  );
  next.probes = next.probes.filter((probe) => !drop.has(probe.entityId));
  next.groups = (next.groups ?? []).map((group) => ({
    ...group,
    memberIds: group.memberIds.filter((id) => !drop.has(id)),
  }));
  return next;
}

export function duplicateSelection(
  doc: SceneDocument,
  ids: readonly string[],
  offset: number = SANDBOX_CONFIG.selection.duplicateOffsetM,
): {
  readonly doc: SceneDocument;
  readonly newIds: readonly string[];
} {
  const selected = doc.entities.filter((entity) => ids.includes(entity.id));
  if (selected.length === 0) return { doc, newIds: [] };
  const next = cloneScene(doc);
  const idMap = new Map<string, string>();
  const used = new Set(next.entities.map((e) => e.id));
  let counter = 1;
  for (const entity of selected) {
    let id = `${entity.id}-copy`;
    while (used.has(id)) id = `${entity.id}-copy-${counter++}`;
    used.add(id);
    idMap.set(entity.id, id);
  }
  const newIds: string[] = [];
  for (const entity of selected) {
    const id = idMap.get(entity.id) as string;
    newIds.push(id);
    next.entities.push({
      ...(cloneScene({ ...doc, entities: [entity], constraints: [], probes: [] })
        .entities[0] as EntityIR),
      id,
      name: `${entity.name} copy`,
      position: [entity.position[0] + offset, entity.position[1], entity.position[2]],
    });
  }
  for (const constraint of doc.constraints) {
    const a = idMap.get(constraint.a);
    const b = idMap.get(constraint.b);
    if (a && b) {
      next.constraints.push({
        ...constraint,
        id: `${constraint.id}-copy-${counter++}`,
        a,
        b,
        ...(constraint.c && idMap.get(constraint.c)
          ? { c: idMap.get(constraint.c) as string }
          : {}),
      });
    }
  }
  for (const group of doc.groups ?? []) {
    if (group.memberIds.some((id) => ids.includes(id))) {
      const members = group.memberIds
        .map((id) => idMap.get(id))
        .filter((id): id is string => Boolean(id));
      if (members.length > 0) {
        next.groups = next.groups ?? [];
        next.groups.push({
          id: `${group.id}-copy-${counter++}`,
          name: `${group.name} copy`,
          memberIds: members,
        });
      }
    }
  }
  return { doc: next, newIds };
}

export function groupSelection(
  doc: SceneDocument,
  ids: readonly string[],
  name: string,
): SceneDocument {
  if (ids.length === 0) return doc;
  const next = cloneScene(doc);
  next.groups = next.groups ?? [];
  const existingIds = new Set(next.groups.flatMap((g) => g.memberIds));
  const members = ids.filter((id) => !existingIds.has(id));
  if (members.length === 0) return doc;
  let groupId = `group-${next.groups.length + 1}`;
  while (next.groups.some((g) => g.id === groupId)) groupId = `${groupId}-x`;
  const group: GroupIR = { id: groupId, name, memberIds: members };
  next.groups.push(group);
  for (const entity of next.entities) {
    if (members.includes(entity.id)) entity.groupId = groupId;
  }
  return next;
}

export function ungroupSelection(doc: SceneDocument, ids: readonly string[]): SceneDocument {
  const next = cloneScene(doc);
  const drop = new Set(ids);
  next.groups = (next.groups ?? []).filter((group) => !group.memberIds.some((id) => drop.has(id)));
  for (const entity of next.entities) {
    if (drop.has(entity.id)) delete entity.groupId;
  }
  return next;
}

export function alignSelection(
  doc: SceneDocument,
  ids: readonly string[],
  mode: 'x-min' | 'x-center' | 'y-center' | 'y-max' | 'z-center',
): SceneDocument {
  const selected = doc.entities.filter((e) => ids.includes(e.id));
  if (selected.length < 2) return doc;
  const xs = selected.map((e) => e.position[0]);
  const ys = selected.map((e) => e.position[1]);
  const zs = selected.map((e) => e.position[2]);
  const targetX =
    mode === 'x-min'
      ? Math.min(...xs)
      : mode === 'x-center'
        ? (Math.min(...xs) + Math.max(...xs)) / 2
        : null;
  const targetY =
    mode === 'y-center'
      ? (Math.min(...ys) + Math.max(...ys)) / 2
      : mode === 'y-max'
        ? Math.max(...ys)
        : null;
  const targetZ = mode === 'z-center' ? (Math.min(...zs) + Math.max(...zs)) / 2 : null;
  const next = cloneScene(doc);
  for (const entity of next.entities) {
    if (!ids.includes(entity.id)) continue;
    entity.position = [
      targetX !== null ? targetX : entity.position[0],
      targetY !== null ? targetY : entity.position[1],
      targetZ !== null ? targetZ : entity.position[2],
    ];
  }
  return next;
}

export function distributeSelection(
  doc: SceneDocument,
  ids: readonly string[],
  axis: 0 | 1 | 2,
): SceneDocument {
  const selected = doc.entities
    .filter((e) => ids.includes(e.id))
    .sort((a, b) => a.position[axis] - b.position[axis]);
  if (selected.length < 3) return doc;
  const first = selected[0] as EntityIR;
  const last = selected[selected.length - 1] as EntityIR;
  const start = first.position[axis];
  const end = last.position[axis];
  const step = (end - start) / (selected.length - 1);
  const next = cloneScene(doc);
  selected.forEach((item, index) => {
    const target = next.entities.find((e) => e.id === item.id);
    if (target) {
      const p = [...target.position] as Vec3;
      p[axis] = start + step * index;
      target.position = p;
    }
  });
  return next;
}

export function mirrorSelection(
  doc: SceneDocument,
  ids: readonly string[],
  axis: 0 | 1 | 2,
  pivot?: number,
): SceneDocument {
  const selected = doc.entities.filter((e) => ids.includes(e.id));
  if (selected.length === 0) return doc;
  const center = pivot ?? selected.reduce((sum, e) => sum + e.position[axis], 0) / selected.length;
  const next = cloneScene(doc);
  for (const entity of next.entities) {
    if (!ids.includes(entity.id)) continue;
    const p = [...entity.position] as Vec3;
    p[axis] = 2 * center - p[axis];
    entity.position = p;
  }
  return next;
}

export function copySelection(doc: SceneDocument, ids: readonly string[]): ClipboardPayload {
  const selectedIds = new Set(ids);
  const entities = doc.entities.filter((e) => selectedIds.has(e.id));
  const constraints = doc.constraints.filter(
    (c) => selectedIds.has(c.a) && selectedIds.has(c.b) && (!c.c || selectedIds.has(c.c)),
  );
  const logic = (doc.logic ?? []).filter(
    (node) => node.boundObjectId !== undefined && selectedIds.has(node.boundObjectId),
  );
  const logicIds = new Set(logic.map((node) => node.id));
  const wires = (doc.wires ?? []).filter(
    (w) => logicIds.has(w.from.nodeId) && logicIds.has(w.to.nodeId),
  );
  return JSON.parse(JSON.stringify({ entities, constraints, logic, wires })) as ClipboardPayload;
}

export function pasteClipboard(
  doc: SceneDocument,
  payload: ClipboardPayload,
  offset: number = SANDBOX_CONFIG.selection.duplicateOffsetM,
): {
  readonly doc: SceneDocument;
  readonly newIds: readonly string[];
  readonly droppedExternalWires: number;
} {
  const next = cloneScene(doc);
  const idMap = new Map<string, string>();
  const used = new Set(next.entities.map((e) => e.id));
  let n = 1;
  for (const entity of payload.entities) {
    let id = `${entity.id}-paste`;
    while (used.has(id)) id = `${entity.id}-paste-${n++}`;
    used.add(id);
    idMap.set(entity.id, id);
  }
  const nodeMap = new Map<string, string>();
  const usedNodes = new Set((next.logic ?? []).map((node) => node.id));
  let m = 1;
  for (const node of payload.logic) {
    let id = `${node.id}-paste`;
    while (usedNodes.has(id)) id = `${node.id}-paste-${m++}`;
    usedNodes.add(id);
    nodeMap.set(node.id, id);
  }
  const newIds: string[] = [];
  for (const entity of payload.entities) {
    const id = idMap.get(entity.id) as string;
    newIds.push(id);
    next.entities.push({
      ...(JSON.parse(JSON.stringify(entity)) as EntityIR),
      id,
      position: [entity.position[0] + offset, entity.position[1], entity.position[2]],
    });
  }
  for (const constraint of payload.constraints) {
    next.constraints.push({
      ...(JSON.parse(JSON.stringify(constraint)) as ConstraintIR),
      id: `${constraint.id}-paste-${m++}`,
      a: idMap.get(constraint.a) ?? constraint.a,
      b: idMap.get(constraint.b) ?? constraint.b,
      ...(constraint.c ? { c: idMap.get(constraint.c) ?? constraint.c } : {}),
    });
  }
  for (const node of payload.logic) {
    next.logic = next.logic ?? [];
    next.logic.push({
      ...(JSON.parse(JSON.stringify(node)) as LogicNodeIR),
      id: nodeMap.get(node.id) as string,
      ...(node.boundObjectId
        ? { boundObjectId: idMap.get(node.boundObjectId) ?? node.boundObjectId }
        : {}),
    });
  }
  for (const wire of payload.wires) {
    next.wires = next.wires ?? [];
    next.wires.push({
      ...wire,
      id: `${wire.id}-paste-${m++}`,
      from: { ...wire.from, nodeId: nodeMap.get(wire.from.nodeId) ?? wire.from.nodeId },
      to: { ...wire.to, nodeId: nodeMap.get(wire.to.nodeId) ?? wire.to.nodeId },
    });
  }
  return { doc: next, newIds, droppedExternalWires: 0 };
}

export function addLogicNode(doc: SceneDocument, node: LogicNodeIR): SceneDocument {
  const next = cloneScene(doc);
  next.logic = [...(next.logic ?? []), node];
  return next;
}

export function removeLogicNode(doc: SceneDocument, nodeId: string): SceneDocument {
  const next = cloneScene(doc);
  next.logic = (next.logic ?? []).filter((node) => node.id !== nodeId);
  next.wires = (next.wires ?? []).filter(
    (wire) => wire.from.nodeId !== nodeId && wire.to.nodeId !== nodeId,
  );
  return next;
}

export function addWire(
  doc: SceneDocument,
  wire: WireIR,
): {
  readonly ok: boolean;
  readonly doc: SceneDocument;
  readonly issues: readonly LogicValidationIssue[];
} {
  const next = cloneScene(doc);
  next.wires = [...(next.wires ?? []), wire];
  const validation = validateLogic(next);
  return { ok: validation.valid, doc: validation.valid ? next : doc, issues: validation.issues };
}

export function removeWire(doc: SceneDocument, wireId: string): SceneDocument {
  const next = cloneScene(doc);
  next.wires = (next.wires ?? []).filter((wire) => wire.id !== wireId);
  return next;
}

export function danglingLogicNodeIds(doc: SceneDocument): readonly string[] {
  const ids = new Set(doc.entities.map((e) => e.id));
  return (doc.logic ?? [])
    .filter((node) => node.boundObjectId !== undefined && !ids.has(node.boundObjectId))
    .map((node) => node.id);
}

export function toolParamDefaults(entity: EntityIR): Record<string, number | boolean | string> {
  const tool: SandboxToolDef | null = getTool(entity.toolId);
  const out: Record<string, number | boolean | string> = {};
  for (const schema of tool?.params ?? []) {
    const existing = entity.options?.[schema.key];
    if (existing !== undefined) out[schema.key] = existing;
    else if (schema.target === 'param')
      out[schema.key] = entity.params[schema.key] ?? schema.defaultValue;
    else if (schema.target === 'surfaceVelocity')
      out[schema.key] = entity.surfaceVelocity ?? schema.defaultValue;
    else out[schema.key] = schema.defaultValue;
  }
  return out;
}

export const UNKNOWN_TOOL_PLACEHOLDER_NOTE =
  'Unknown tool: kept as inert placeholder and preserved on save.';
