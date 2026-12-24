import { GRAVITY_CONFIG } from '../../config/gravity';
import { tokens } from '../../design/tokens';
import { barycentre, orbitalElements, type KeplerElements } from '../../sim/gravity/kepler';
import type { BodyShape, MaterialId, SceneDescriptor, Transform } from '../../render/types';
import type { GravityBodyState, GravityDiagnostics } from '../../sim/gravity/core';
import type { EntityIR, GravityEnvIR, SceneDocument, Vec3 } from '../../sim/ir';

export const GRAV_ACCENT = tokens.color.labs.gravity;

export interface FrameState {
  readonly frame: 'inertial' | 'follow' | 'rotating';
  readonly followPosition: Vec3 | null;
  readonly rotatingAngle: number;
  readonly rotatingCenter: Vec3;
  readonly warpSqrtUnits?: number;
}

export const DEFAULT_GRAVITY_ENV: GravityEnvIR = {
  G: GRAVITY_CONFIG.G,
  softeningM: 0,
  method: 'auto',
  theta: GRAVITY_CONFIG.thetaDefault,
  integrator: 'leapfrog',
  dtSeconds: 1 / 120,
  collisions: 'merge',
  timeScale: 1,
  frame: 'inertial',
  adaptive: true,
};

export function gravityEnv(doc: SceneDocument): GravityEnvIR {
  return { ...DEFAULT_GRAVITY_ENV, ...(doc.gravity ?? {}) };
}

export function scaleFactorOf(doc: SceneDocument): number {
  const sf = doc.meta?.preset?.scaleFactor;
  if (typeof sf === 'number' && sf > 0) return sf;
  const env = gravityEnv(doc);
  if (Math.abs(env.G - GRAVITY_CONFIG.G) > 1e-9) return 1;
  let max = 1;
  for (const e of doc.entities) {
    if (e.kind !== 'grav-body') continue;
    for (const v of e.position) max = Math.max(max, Math.abs(v));
  }
  return Math.max(1, max / 6);
}

export function timeFactorOf(doc: SceneDocument): number {
  const tf = doc.meta?.preset?.timeFactor;
  return typeof tf === 'number' && tf > 0 ? tf : 1;
}

export function massFactorOf(doc: SceneDocument): number {
  const mf = doc.meta?.preset?.massFactor;
  return typeof mf === 'number' && mf > 0 ? mf : 1;
}

export function presetIdOf(doc: SceneDocument): string {
  return doc.meta?.preset?.id ?? 'editor';
}

export function toScenePosition(pos: Vec3, scaleFactor: number): Vec3 {
  return [pos[0] / scaleFactor, pos[1] / scaleFactor, pos[2] / scaleFactor];
}

function rotateY(point: Vec3, angle: number): Vec3 {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return [point[0] * c + point[2] * s, point[1], -point[0] * s + point[2] * c];
}

export function applyFramePosition(pos: Vec3, frame: FrameState, scaleFactor: number): Vec3 {
  let p: Vec3 = [pos[0], pos[1], pos[2]];
  if (frame.frame === 'rotating') {
    const rel: Vec3 = [
      p[0] - frame.rotatingCenter[0],
      p[1] - frame.rotatingCenter[1],
      p[2] - frame.rotatingCenter[2],
    ];
    const rotated = rotateY(rel, frame.rotatingAngle);
    p = [
      rotated[0] + frame.rotatingCenter[0],
      rotated[1] + frame.rotatingCenter[1],
      rotated[2] + frame.rotatingCenter[2],
    ];
  }
  if (frame.frame === 'follow' && frame.followPosition) {
    p = [
      p[0] - frame.followPosition[0],
      p[1] - frame.followPosition[1],
      p[2] - frame.followPosition[2],
    ];
  }
  if (frame.warpSqrtUnits && frame.warpSqrtUnits > 0) {
    const r = Math.hypot(p[0], p[1], p[2]);
    if (r > 0) {
      const rAU = r / 149_597_870_700;
      const target = frame.warpSqrtUnits * Math.sqrt(rAU);
      const k = target / r;
      return [p[0] * k, p[1] * k, p[2] * k];
    }
    return [0, 0, 0];
  }
  return [p[0] / scaleFactor, p[1] / scaleFactor, p[2] / scaleFactor];
}

export function scenePointFromScreenRay(
  origin: readonly [number, number, number],
  direction: readonly [number, number, number],
  planeY: number,
): Vec3 | null {
  if (Math.abs(direction[1]) < 1e-6) return null;
  const t = (planeY - origin[1]) / direction[1];
  if (!(t > 0)) return null;
  return [origin[0] + direction[0] * t, planeY, origin[2] + direction[2] * t];
}

export function orbitPlanePointFromRay(
  origin: readonly [number, number, number],
  direction: readonly [number, number, number],
  center: Vec3,
  up: Vec3 = [0, 1, 0],
): Vec3 | null {
  const denom = direction[0] * up[0] + direction[1] * up[1] + direction[2] * up[2];
  if (Math.abs(denom) < 1e-6) return null;
  const t =
    ((center[0] - origin[0]) * up[0] +
      (center[1] - origin[1]) * up[1] +
      (center[2] - origin[2]) * up[2]) /
    denom;
  if (!(t > 0)) return null;
  return [origin[0] + direction[0] * t, origin[1] + direction[1] * t, origin[2] + direction[2] * t];
}

export function bodyStatesMap(diag: GravityDiagnostics | null): Map<string, GravityBodyState> {
  const map = new Map<string, GravityBodyState>();
  for (const b of diag?.bodies ?? []) map.set(b.id, b);
  return map;
}

export function entityBodyKind(entity: EntityIR): string {
  const opt = entity.options?.bodyKind;
  if (typeof opt === 'string') return opt;
  if (entity.toolId) return entity.toolId.replace('grav.', '');
  return 'body';
}

export function isHiddenEntity(entity: EntityIR): boolean {
  return entity.options?.hidden === true || entity.kind === 'grav-marker';
}

export function buildSceneDescriptor(
  doc: SceneDocument,
  theme: 'light' | 'dark',
  scaleFactor: number,
  aliveIds: ReadonlySet<string> | null,
): SceneDescriptor {
  const bodies = doc.entities
    .filter((entity) => entity.kind === 'grav-body' && !isHiddenEntity(entity))
    .filter((entity) => aliveIds === null || aliveIds.has(entity.id))
    .map((entity) => {
      const displayRadiusM = entity.params.displayRadiusM ?? entity.appearance.size[0] / 2;
      const rScene = Math.max(0.004, (displayRadiusM * 2) / scaleFactor);
      const kind = entityBodyKind(entity);
      const glowing =
        kind === 'star' || entity.toolId === 'grav.star' || entity.toolId === 'grav.blackhole';
      const shape: BodyShape = 'sphere';
      const materialId: MaterialId = glowing
        ? 'emissive'
        : kind === 'planet'
          ? 'glossy'
          : kind === 'asteroid'
            ? 'matte'
            : 'matte';
      return {
        id: entity.id,
        shape,
        size: [rScene, rScene, rScene] as readonly [number, number, number],
        materialId,
        color: entity.appearance.color,
        castShadow: !glowing && doc.entities.length <= 40,
        receiveShadow: !glowing && doc.entities.length <= 40,
      };
    });
  return {
    id: `gravity-${doc.id}`,
    lab: 'gravity',
    accentHex: GRAV_ACCENT,
    theme,
    floor: false,
    grid: false,
    ...(doc.camera
      ? {
          camera: {
            azimuthRad: doc.camera.azimuth,
            polarRad: doc.camera.polar,
            distanceM: doc.camera.distance,
            target: [...doc.camera.target] as [number, number, number],
          },
        }
      : {}),
    bodies,
  };
}

export function buildTransformsMap(
  doc: SceneDocument,
  state: ReadonlyMap<string, GravityBodyState>,
  frame: FrameState,
  scaleFactor: number,
): Map<string, Transform> {
  const map = new Map<string, Transform>();
  for (const entity of doc.entities) {
    const body = state.get(entity.id);
    if (body && !body.alive) continue;
    const pos = body?.position ?? entity.position;
    const scenePos = applyFramePosition(pos, frame, scaleFactor);
    map.set(entity.id, { position: scenePos, quaternion: [0, 0, 0, 1] });
  }
  return map;
}

export interface PrimaryRelative {
  readonly primary: GravityBodyState | null;
  readonly relPosition: Vec3;
  readonly relVelocity: Vec3;
  readonly mu: number;
  readonly elements: KeplerElements;
}

export function relativeToPrimary(
  selectedId: string | null,
  bodies: readonly GravityBodyState[],
  G: number,
): PrimaryRelative | null {
  const selected = bodies.find((b) => b.id === selectedId && b.alive);
  if (!selected) return null;
  let primary: GravityBodyState | null = null;
  for (const b of bodies) {
    if (!b.alive || b.id === selectedId) continue;
    if (!primary || b.massKg > primary.massKg) primary = b;
  }
  const basePos = primary?.position ?? [0, 0, 0];
  const baseVel = primary?.velocity ?? [0, 0, 0];
  const relPosition: Vec3 = [
    selected.position[0] - basePos[0],
    selected.position[1] - basePos[1],
    selected.position[2] - basePos[2],
  ];
  const relVelocity: Vec3 = [
    selected.velocity[0] - baseVel[0],
    selected.velocity[1] - baseVel[1],
    selected.velocity[2] - baseVel[2],
  ];
  const mu = G * ((primary?.massKg ?? 0) + selected.massKg);
  const elements = orbitalElements({ position: relPosition, velocity: relVelocity }, mu);
  return { primary, relPosition, relVelocity, mu, elements };
}

export function pickBodyByRay(
  bodies: ReadonlyMap<string, GravityBodyState>,
  origin: readonly [number, number, number],
  direction: readonly [number, number, number],
  scaleFactor: number,
): string | null {
  const len = Math.hypot(direction[0], direction[1], direction[2]) || 1;
  const dx = direction[0] / len;
  const dy = direction[1] / len;
  const dz = direction[2] / len;
  let best: { id: string; score: number } | null = null;
  for (const body of bodies.values()) {
    if (!body.alive) continue;
    const p = toScenePosition(body.position, scaleFactor);
    const ox = p[0] - origin[0];
    const oy = p[1] - origin[1];
    const oz = p[2] - origin[2];
    const t = ox * dx + oy * dy + oz * dz;
    if (t <= 0) continue;
    const qx = ox - dx * t;
    const qy = oy - dy * t;
    const qz = oz - dz * t;
    const perp = Math.hypot(qx, qy, qz);
    const radius = Math.max(0.02, (body.displayRadiusM / scaleFactor) * 1.35, t * 0.012);
    const score = perp / radius + Math.min(0.5, t * 0.002);
    if (score <= 1.4 && (!best || score < best.score)) best = { id: body.id, score };
  }
  return best?.id ?? null;
}

export function makeCircularVelocity(rel: PrimaryRelative, primaryVelocity: Vec3): Vec3 {
  const r = rel.relPosition;
  const rMag = Math.hypot(r[0], r[1], r[2]);
  if (!(rMag > 0) || !(rel.mu > 0)) return [...primaryVelocity] as Vec3;
  const v = rel.relVelocity;
  const h: Vec3 = [r[1] * v[2] - r[2] * v[1], r[2] * v[0] - r[0] * v[2], r[0] * v[1] - r[1] * v[0]];
  let hMag = Math.hypot(h[0], h[1], h[2]);
  let tangent: Vec3;
  if (hMag > 1e-12) {
    // prograde tangent = h × r / |h × r| ... point toward current motion
    tangent = [h[1] * r[2] - h[2] * r[1], h[2] * r[0] - h[0] * r[2], h[0] * r[1] - h[1] * r[0]];
    const tMag = Math.hypot(tangent[0], tangent[1], tangent[2]) || 1;
    tangent = [tangent[0] / tMag, tangent[1] / tMag, tangent[2] / tMag];
  } else {
    tangent = [0, 0, 1];
    hMag = 0;
  }
  const speed = Math.sqrt(rel.mu / rMag);
  return [
    primaryVelocity[0] + tangent[0] * speed,
    primaryVelocity[1] + tangent[1] * speed,
    primaryVelocity[2] + tangent[2] * speed,
  ];
}

export function makeEscapeVelocity(
  rel: PrimaryRelative,
  primaryVelocity: Vec3,
  factor = 1.01,
): Vec3 {
  const r = rel.relPosition;
  const rMag = Math.hypot(r[0], r[1], r[2]);
  if (!(rMag > 0) || !(rel.mu > 0)) return [...primaryVelocity] as Vec3;
  const dirR: Vec3 = [r[0] / rMag, r[1] / rMag, r[2] / rMag];
  const speed = Math.sqrt((2 * rel.mu) / rMag) * factor;
  return [
    primaryVelocity[0] + dirR[0] * speed,
    primaryVelocity[1] + dirR[1] * speed,
    primaryVelocity[2] + dirR[2] * speed,
  ];
}

export function suggestNewBody(doc: SceneDocument, position: Vec3, id: string): EntityIR {
  const env = gravityEnv(doc);
  const scaled = Math.abs(env.G - GRAVITY_CONFIG.G) > 1e-9;
  const massKg = scaled ? 1 : GRAVITY_CONFIG.constants.earthMassKg * 0.0005;
  const scaleFactor = scaleFactorOf(doc);
  const charLen = (doc.camera?.distance ?? 10) * scaleFactor * 0.08;
  const displayRadiusM = Math.max(charLen * 0.12, scaled ? 0.05 : 5e5);
  return {
    id,
    kind: 'grav-body',
    name: `Body ${id.replace(/^\D+/, '') || '1'}`,
    position: [position[0], position[1], position[2]],
    velocity: [0, 0, 0],
    params: {
      massKg,
      displayRadiusM,
      physicalRadiusM: 0,
    },
    appearance: {
      shape: 'sphere',
      size: [displayRadiusM * 2, displayRadiusM * 2, displayRadiusM * 2],
      color: '#22D3EE',
      materialId: 'glossy',
    },
    orientation: [0, 0, 0, 1],
    angularVelocity: [0, 0, 0],
    bodyType: 'dynamic',
    toolId: 'grav.planet',
    locked: false,
    visible: true,
    options: { bodyKind: 'planet', trail: true },
  };
}

export function cloneDoc(doc: SceneDocument): SceneDocument {
  return JSON.parse(JSON.stringify(doc)) as SceneDocument;
}

export function withEntity(doc: SceneDocument, entity: EntityIR): SceneDocument {
  return { ...cloneDoc(doc), entities: [...doc.entities, entity] };
}

export function updateEntityVelocity(
  doc: SceneDocument,
  id: string,
  velocity: Vec3,
): SceneDocument {
  const next = cloneDoc(doc);
  const entity = next.entities.find((e) => e.id === id);
  if (entity) entity.velocity = [velocity[0], velocity[1], velocity[2]];
  return next;
}

export function updateEntityPositionVelocity(
  doc: SceneDocument,
  id: string,
  position: Vec3,
  velocity: Vec3,
): SceneDocument {
  const next = cloneDoc(doc);
  const entity = next.entities.find((e) => e.id === id);
  if (entity) {
    entity.position = [position[0], position[1], position[2]];
    entity.velocity = [velocity[0], velocity[1], velocity[2]];
  }
  return next;
}

export function updateEntityMass(doc: SceneDocument, id: string, massKg: number): SceneDocument {
  const next = cloneDoc(doc);
  const entity = next.entities.find((e) => e.id === id);
  if (entity) {
    entity.params = { ...entity.params, massKg };
    entity.appearance = {
      ...entity.appearance,
      size: [entity.appearance.size[0], entity.appearance.size[1], entity.appearance.size[2]],
    };
  }
  return next;
}

export function buildEditorScene(): SceneDocument {
  const G = GRAVITY_CONFIG.G;
  const sunMass = GRAVITY_CONFIG.constants.solarMassKg;
  const mu = G * sunMass;
  const r = GRAVITY_CONFIG.constants.auM;
  const scaleFactor = r / 10;
  const v = Math.sqrt(mu / r);
  const sunDisplay = r * 0.06;
  const planetDisplay = r * 0.025;
  return {
    schemaVersion: 2,
    id: 'gravity-orbit-editor',
    name: 'Orbit editor',
    createdAt: '2026-01-01T00:00:00.000Z',
    modifiedAt: '2026-01-01T00:00:00.000Z',
    lab: 'gravity',
    environment: {
      gravity: [0, 0, 0],
      airDensity: 0,
      dtHz: 120,
      integrator: 'semi-implicit-euler',
      seed: 211,
      timeScaleDefault: 1,
    },
    gravity: {
      G,
      softeningM: 0,
      method: 'auto',
      theta: GRAVITY_CONFIG.thetaDefault,
      integrator: 'leapfrog',
      dtSeconds: 131_490,
      collisions: 'pass',
      timeScale: 1e6,
      frame: 'inertial',
      adaptive: false,
    },
    entities: [
      {
        id: 'editor-star',
        kind: 'grav-body',
        name: 'Star',
        position: [0, 0, 0],
        velocity: [0, 0, 0],
        params: {
          massKg: sunMass,
          displayRadiusM: sunDisplay,
          physicalRadiusM: GRAVITY_CONFIG.constants.sunRadiusM,
        },
        appearance: {
          shape: 'sphere',
          size: [sunDisplay * 2, sunDisplay * 2, sunDisplay * 2],
          color: '#F59E0B',
          materialId: 'emissive',
        },
        orientation: [0, 0, 0, 1],
        angularVelocity: [0, 0, 0],
        bodyType: 'fixed',
        toolId: 'grav.star',
        locked: true,
        visible: true,
        options: { bodyKind: 'star', trail: false },
      },
      {
        id: 'editor-planet',
        kind: 'grav-body',
        name: 'Planet',
        position: [r, 0, 0],
        velocity: [0, 0, -v],
        params: { massKg: 5.9722e24, displayRadiusM: planetDisplay, physicalRadiusM: 6.371e6 },
        appearance: {
          shape: 'sphere',
          size: [planetDisplay * 2, planetDisplay * 2, planetDisplay * 2],
          color: '#38BDF8',
          materialId: 'glossy',
        },
        orientation: [0, 0, 0, 1],
        angularVelocity: [0, 0, 0],
        bodyType: 'dynamic',
        toolId: 'grav.planet',
        locked: false,
        visible: true,
        options: { bodyKind: 'planet', trail: true },
      },
    ],
    constraints: [],
    probes: [],
    camera: { target: [0, 0, 0], distance: 46, azimuth: 0.55, polar: 1.12 },
    groups: [],
    logic: [],
    wires: [],
    meta: {
      description: 'Interactive Newtonian two-body orbit editor',
      tags: ['gravity', 'editor'],
      preset: {
        id: 'editor',
        source:
          'Editor starter: Sun-like fixed point mass 1.98847e30 kg, test planet at 1 AU with circular speed sqrt(GM/r); Newtonian two-body approximation with frozen primary.',
        epoch: 'idealised',
        lengthScale: '1 unit = 14,959,787 km (0.1 AU)',
        timeScale: '1 s = 11.57 days at 1e6× (1e6 s/s)',
        massScale: 'kg; Sun mass in M☉',
        scaleFactor,
        timeFactor: 1,
        massFactor: sunMass,
        notesFa:
          'ویرایشگر مدار: ستاره ثابت (تقریب جرم بی‌نهایت، برچسب‌خورده) و سیارهٔ آزمایشی. مسیر پیش‌بینی‌شده با همان انتگرال‌گیر و نرم‌سازی شبیه‌سازی زنده محاسبه می‌شود.',
        notesEn:
          'Orbit editor: the star is pinned (labelled infinite-mass approximation) and the planet is a test body. The predicted path uses the same integrator and softening as the live simulation.',
      },
    },
  };
}

export function buildGuidedStarOnlyScene(): SceneDocument {
  const doc = buildEditorScene();
  return {
    ...doc,
    id: 'gravity-guided-orbit',
    name: 'Guided first orbit',
    entities: doc.entities.filter((e) => e.id === 'editor-star'),
    meta: {
      ...doc.meta,
      description:
        'Guided first orbit: place a planet, set a circular velocity, press play and check Kepler period.',
      tags: doc.meta?.tags ?? ['gravity', 'guided'],
      preset: {
        ...(doc.meta?.preset ?? { id: 'editor', source: 'editor' }),
        id: 'guided',
      },
    },
  };
}

export function planetName(doc: SceneDocument, id: string | undefined): string {
  if (!id) return '—';
  return doc.entities.find((e) => e.id === id)?.name ?? id;
}

export function searchableBodies(doc: SceneDocument, query: string): EntityIR[] {
  const q = query.trim().toLowerCase();
  const list = doc.entities.filter((e) => e.kind === 'grav-body' && !isHiddenEntity(e));
  if (!q) return list;
  return list.filter((e) => `${e.name} ${e.id}`.toLowerCase().includes(q));
}

export { barycentre };
