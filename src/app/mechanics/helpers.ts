import { MATERIAL_PRESETS, MECHANICS_CONFIG, type MaterialPresetId } from '../../config/mechanics';
import { tokens } from '../../design/tokens';
import { interpolateTransforms } from '../../sim/interpolation';
import type { BodyShape, MaterialId, SceneDescriptor, Transform } from '../../render/types';
import type { RendererHandle } from '../../render/types';
import type { ColliderIR, EntityIR, SceneDocument, Vec3, Vec4 } from '../../sim/ir';

export const SHAPE_IDS: readonly BodyShape[] = ['sphere', 'box', 'cylinder', 'capsule', 'cone'];
export const MATERIAL_IDS: readonly MaterialId[] = [
  'glossy',
  'matte',
  'metal',
  'glass',
  'emissive',
  'rubber',
  'wood',
  'ice',
];

export const MECH_ACCENT = tokens.color.labs.mechanics;

export function sortedEntityIds(doc: SceneDocument): string[] {
  return [...doc.entities]
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .map((e) => e.id);
}

export function toSceneDescriptor(
  doc: SceneDocument,
  theme: 'light' | 'dark',
  includeCamera: boolean,
): SceneDescriptor {
  return {
    id: `mechanics-${doc.id}`,
    lab: 'mechanics',
    accentHex: MECH_ACCENT,
    theme,
    floor: true,
    grid: true,
    ...(includeCamera
      ? {
          camera: {
            azimuthRad: doc.camera.azimuth,
            polarRad: doc.camera.polar,
            distanceM: doc.camera.distance,
            target: [...doc.camera.target] as [number, number, number],
          },
        }
      : {}),
    bodies: doc.entities.map((entity) => ({
      id: entity.id,
      shape: (SHAPE_IDS as readonly string[]).includes(entity.appearance.shape)
        ? (entity.appearance.shape as BodyShape)
        : 'box',
      size: [...entity.appearance.size] as [number, number, number],
      materialId: (MATERIAL_IDS as readonly string[]).includes(entity.appearance.materialId)
        ? (entity.appearance.materialId as MaterialId)
        : 'matte',
      color: entity.appearance.color,
      castShadow: true,
      receiveShadow: true,
    })),
  };
}

export function initialTransforms(doc: SceneDocument): Map<string, Transform> {
  const map = new Map<string, Transform>();
  for (const entity of doc.entities) {
    map.set(entity.id, {
      position: [...entity.position] as [number, number, number],
      quaternion: entity.orientation
        ? ([...entity.orientation] as [number, number, number, number])
        : [0, 0, 0, 1],
    });
  }
  return map;
}

export interface UiSnapshot {
  readonly transforms: Map<
    string,
    {
      readonly position: readonly [number, number, number];
      readonly quaternion: readonly [number, number, number, number];
    }
  >;
  readonly velocities: Map<string, readonly [number, number, number]>;
  readonly matter: Map<string, readonly [number, number, number]>;
}

export function snapshotFromState(
  doc: SceneDocument,
  state: Float64Array,
): {
  readonly transforms: Map<
    string,
    {
      readonly position: readonly [number, number, number];
      readonly quaternion: readonly [number, number, number, number];
    }
  >;
  readonly velocities: Map<string, readonly [number, number, number]>;
} {
  const ids = sortedEntityIds(doc);
  const transforms = new Map<
    string,
    {
      readonly position: readonly [number, number, number];
      readonly quaternion: readonly [number, number, number, number];
    }
  >();
  const velocities = new Map<string, readonly [number, number, number]>();
  for (let i = 0; i < ids.length; i += 1) {
    const id = ids[i];
    if (!id) {
      continue;
    }
    const base = i * 13;
    transforms.set(id, {
      position: [state[base] ?? 0, state[base + 1] ?? 0, state[base + 2] ?? 0],
      quaternion: [
        state[base + 3] ?? 0,
        state[base + 4] ?? 0,
        state[base + 5] ?? 0,
        state[base + 6] ?? 1,
      ],
    });
    velocities.set(id, [state[base + 7] ?? 0, state[base + 8] ?? 0, state[base + 9] ?? 0]);
  }
  return { transforms, velocities };
}

export function interpolatedMap(
  doc: SceneDocument,
  prev: Float64Array,
  curr: Float64Array,
  alpha: number,
): ReadonlyMap<string, Transform> {
  return interpolateTransforms(prev, curr, alpha, sortedEntityIds(doc), false) as Map<
    string,
    Transform
  >;
}

export function projectedScreenPick(
  doc: SceneDocument,
  transforms: ReadonlyMap<
    string,
    {
      readonly position: readonly [number, number, number];
      readonly quaternion: readonly [number, number, number, number];
    }
  >,
  handle: RendererHandle,
  clientX: number,
  clientY: number,
): { readonly entityId: string; readonly distancePx: number } | null {
  let best: { entityId: string; distancePx: number } | null = null;
  for (const entity of doc.entities) {
    const transform = transforms.get(entity.id);
    if (!transform) {
      continue;
    }
    const center = handle.projectToScreen(transform.position);
    if (!center || !center.visible) {
      continue;
    }
    const radiusWorld = Math.max(...entity.appearance.size) / 2;
    const fixed = (entity.bodyType ?? 'dynamic') === 'fixed';
    if (fixed && radiusWorld > 2.5) {
      continue;
    }
    const edge = handle.projectToScreen([
      transform.position[0] + radiusWorld,
      transform.position[1],
      transform.position[2],
    ]);
    const radiusPx = edge ? Math.hypot(edge.x - center.x, edge.y - center.y) : 24;
    const distance = Math.hypot(center.x - clientX, center.y - clientY);
    const threshold = Math.min(96, Math.max(26, radiusPx * 1.15));
    if (distance <= threshold && (!best || distance < best.distancePx)) {
      best = { entityId: entity.id, distancePx: distance };
    }
  }
  return best;
}

export function rayPlanePoint(
  origin: readonly [number, number, number],
  direction: readonly [number, number, number],
  planePoint: readonly [number, number, number],
  planeNormal: readonly [number, number, number],
): Vec3 | null {
  const denom =
    direction[0] * planeNormal[0] + direction[1] * planeNormal[1] + direction[2] * planeNormal[2];
  if (Math.abs(denom) < 1e-5) {
    return null;
  }
  const dx = planePoint[0] - origin[0];
  const dy = planePoint[1] - origin[1];
  const dz = planePoint[2] - origin[2];
  const t = (dx * planeNormal[0] + dy * planeNormal[1] + dz * planeNormal[2]) / denom;
  if (t < 0) {
    return null;
  }
  return [origin[0] + direction[0] * t, origin[1] + direction[1] * t, origin[2] + direction[2] * t];
}

export function rayAtHeight(
  origin: readonly [number, number, number],
  direction: readonly [number, number, number],
  height: number,
): Vec3 | null {
  if (Math.abs(direction[1]) < 1e-5) {
    return null;
  }
  const t = (height - origin[1]) / direction[1];
  if (t < 0) {
    return null;
  }
  return [origin[0] + direction[0] * t, height, origin[2] + direction[2] * t];
}

export function snapValue(value: number, step: number): number {
  return Math.round(value / step) * step;
}

export function quatZ(angleRad: number): Vec4 {
  return [0, 0, Math.sin(angleRad / 2), Math.cos(angleRad / 2)];
}

export function multiplyQuatZ(
  current: readonly [number, number, number, number] | undefined,
  angleRad: number,
): Vec4 {
  const [ax, ay, az, aw] = current ?? [0, 0, 0, 1];
  const bx = 0;
  const by = 0;
  const bz = Math.sin(angleRad / 2);
  const bw = Math.cos(angleRad / 2);
  return [
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
    aw * bw - ax * bx - ay * by - az * bz,
  ];
}

export function dominantRotationZ(q: readonly [number, number, number, number]): number {
  return (2 * Math.atan2(q[2] ?? 0, q[3] ?? 1) * 180) / Math.PI;
}

export function nextEntityId(prefix: string, doc: SceneDocument): string {
  const existing = new Set(doc.entities.map((entity) => entity.id));
  let n = doc.entities.length + 1;
  while (existing.has(`${prefix}-${n}`)) {
    n += 1;
  }
  return `${prefix}-${n}`;
}

export function nextConstraintId(prefix: string, doc: SceneDocument): string {
  const existing = new Set(doc.constraints.map((item) => item.id));
  let n = doc.constraints.length + 1;
  while (existing.has(`${prefix}-${n}`)) {
    n += 1;
  }
  return `${prefix}-${n}`;
}

export function materialVisual(presetId: string): {
  readonly materialId: string;
  readonly color: string;
} {
  if (presetId in MATERIAL_PRESETS) {
    const preset = MATERIAL_PRESETS[presetId as MaterialPresetId];
    return { materialId: preset.visual, color: preset.color };
  }
  return { materialId: 'matte', color: '#B45309' };
}

export function overlapsExisting(candidate: EntityIR, doc: SceneDocument): boolean {
  const aMin = candidate.position.map((v, axis) => v - (candidate.appearance.size[axis] ?? 1) / 2);
  const aMax = candidate.position.map((v, axis) => v + (candidate.appearance.size[axis] ?? 1) / 2);
  for (const other of doc.entities) {
    if (other.id === candidate.id) {
      continue;
    }
    const bMin = other.position.map((v, axis) => v - (other.appearance.size[axis] ?? 1) / 2);
    const bMax = other.position.map((v, axis) => v + (other.appearance.size[axis] ?? 1) / 2);
    let overlapAll = true;
    for (let axis = 0; axis < 3; axis += 1) {
      if (
        (aMax[axis] ?? 0) <= (bMin[axis] ?? 0) + 0.001 ||
        (aMin[axis] ?? 0) >= (bMax[axis] ?? 0) - 0.001
      ) {
        overlapAll = false;
        break;
      }
    }
    if (overlapAll) {
      return true;
    }
  }
  return false;
}

const HULL_POINTS: readonly number[] = [
  0.45, 0, 0, -0.45, 0, 0, 0, 0.5, 0, 0, -0.5, 0, 0, 0, 0.45, 0, 0, -0.45, 0.3, 0.22, 0.28, -0.28,
  0.2, 0.26, 0.24, -0.24, 0.25, -0.3, -0.2, -0.25,
];

export type PlacementTool = 'ball' | 'box' | 'ramp' | 'conveyor' | 'hull';

export interface PlacementCandidate {
  readonly entity: EntityIR;
  readonly ghostShape: 'sphere' | 'box';
  readonly ghostSize: Vec3;
  readonly groundHeight: number;
}

export function buildPlacementCandidate(
  tool: PlacementTool,
  point: Vec3,
  rotationDeg: number,
  doc: SceneDocument,
  snap: boolean,
): PlacementCandidate {
  const snapM = MECHANICS_CONFIG.sandbox.snapPositionM;
  const snapRot = MECHANICS_CONFIG.sandbox.snapRotationDeg;
  const snappedRot = snap ? snapValue(rotationDeg, snapRot) : rotationDeg;
  const room = MECHANICS_CONFIG.sandbox.roomSize;
  const clampX = (x: number) => Math.max(-room[0] / 2 + 1, Math.min(room[0] / 2 - 1, x));
  const clampZ = (z: number) => Math.max(-room[2] / 2 + 1, Math.min(room[2] / 2 - 1, z));
  const x = clampX(snap ? snapValue(point[0], snapM) : point[0]);
  const z = clampZ(snap ? snapValue(point[2], snapM) : point[2]);
  const rot = (snappedRot * Math.PI) / 180;
  if (tool === 'ball') {
    const size: Vec3 = [0.6, 0.6, 0.6];
    const id = nextEntityId('ball', doc);
    const entity: EntityIR = {
      id,
      kind: 'rigid-body',
      name: `Ball ${doc.entities.length + 1}`,
      position: [x, 0.3, z],
      velocity: [0, 0, 0],
      params: {},
      appearance: { shape: 'sphere', size, color: '#F97316', materialId: 'glossy' },
      orientation: [0, 0, 0, 1],
      angularVelocity: [0, 0, 0],
      bodyType: 'dynamic',
      material: 'rubber',
      linearDamping: 0,
      angularDamping: 0,
      ccd: 'auto',
    };
    return { entity, ghostShape: 'sphere', ghostSize: size, groundHeight: 0.3 };
  }
  if (tool === 'box') {
    const size: Vec3 = [0.7, 0.7, 0.7];
    const id = nextEntityId('box', doc);
    const entity: EntityIR = {
      id,
      kind: 'rigid-body',
      name: `Box ${doc.entities.length + 1}`,
      position: [x, 0.35, z],
      velocity: [0, 0, 0],
      params: {},
      appearance: { shape: 'box', size, color: '#B45309', materialId: 'wood' },
      orientation: quatZ(rot),
      angularVelocity: [0, 0, 0],
      bodyType: 'dynamic',
      material: 'wood',
      linearDamping: 0,
      angularDamping: 0,
      ccd: 'auto',
    };
    return { entity, ghostShape: 'box', ghostSize: size, groundHeight: 0.35 };
  }
  if (tool === 'ramp') {
    const angleDeg = 20 + snappedRot;
    const angle = (angleDeg * Math.PI) / 180;
    const size: Vec3 = [2.6, 0.18, 1.5];
    const height =
      (size[0] / 2) * Math.abs(Math.sin(angle)) + (size[1] / 2) * Math.cos(angle) + 0.01;
    const id = nextEntityId('ramp', doc);
    const entity: EntityIR = {
      id,
      kind: 'rigid-body',
      name: `Ramp ${doc.entities.length + 1}`,
      position: [x, height, z],
      velocity: [0, 0, 0],
      params: {},
      appearance: { shape: 'box', size, color: '#475569', materialId: 'matte' },
      orientation: quatZ(-angle),
      angularVelocity: [0, 0, 0],
      bodyType: 'fixed',
      material: 'wood',
      linearDamping: 0,
      angularDamping: 0,
      ccd: false,
    };
    return { entity, ghostShape: 'box', ghostSize: size, groundHeight: height };
  }
  if (tool === 'conveyor') {
    const size: Vec3 = [3, 0.22, 1.5];
    const id = nextEntityId('conveyor', doc);
    const entity: EntityIR = {
      id,
      kind: 'rigid-body',
      name: `Conveyor ${doc.entities.length + 1}`,
      position: [x, 0.11, z],
      velocity: [0, 0, 0],
      params: {},
      appearance: { shape: 'box', size, color: '#334155', materialId: 'rubber' },
      orientation: [0, 0, 0, 1],
      angularVelocity: [0, 0, 0],
      bodyType: 'fixed',
      material: { density: 700, friction: 0.8, restitution: 0 },
      linearDamping: 0,
      angularDamping: 0,
      ccd: false,
      surfaceVelocity: 1.5,
    };
    return { entity, ghostShape: 'box', ghostSize: size, groundHeight: 0.11 };
  }
  const size: Vec3 = [0.9, 0.9, 0.9];
  const id = nextEntityId('hull', doc);
  const collider: ColliderIR = {
    id: 'hull',
    shape: 'convex-hull',
    size,
    points: [...HULL_POINTS],
  };
  const entity: EntityIR = {
    id,
    kind: 'rigid-body',
    name: `Convex hull ${doc.entities.length + 1}`,
    position: [x, 0.45, z],
    velocity: [0, 0, 0],
    params: {},
    appearance: { shape: 'box', size, color: '#06B6D4', materialId: 'metal' },
    orientation: quatZ(rot),
    angularVelocity: [0, 0, 0],
    bodyType: 'dynamic',
    material: 'steel',
    colliders: [collider],
    linearDamping: 0,
    angularDamping: 0,
    ccd: 'auto',
    convexPoints: [...HULL_POINTS],
  };
  return { entity, ghostShape: 'box', ghostSize: size, groundHeight: 0.45 };
}

export function duplicateEntity(entity: EntityIR, doc: SceneDocument): EntityIR {
  const copy = JSON.parse(JSON.stringify(entity)) as EntityIR;
  const offset = MECHANICS_CONFIG.sandbox.duplicateOffsetM;
  return {
    ...copy,
    id: nextEntityId(`${entity.id.split('-')[0] ?? 'copy'}-copy`, doc),
    name: `${entity.name} copy`,
    position: [entity.position[0] + offset, entity.position[1], entity.position[2]],
  };
}

export const SPRING_DEFAULTS = Object.freeze({
  stiffness: 50,
  damping: 0.5,
  ropeSlack: 1,
  motorSpeed: 4,
  motorTorque: 20,
  pulleyRadius: 0.18,
  pulleyRopeLength: 1.2,
  conveyorSpeed: 1.5,
});
