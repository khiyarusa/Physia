import { SIM_CONFIG } from '../config/sim';
import type { IntegratorId } from '../config/sim';

export type Vec3 = [number, number, number];
export type ShapeId = string;

export type EntityKind = 'projectile' | 'spring-mass' | string;

export interface EntityAppearance {
  shape: ShapeId;
  size: Vec3;
  color: string;
  materialId: string;
}

export interface EntityIR {
  readonly id: string;
  readonly kind: EntityKind;
  name: string;
  position: Vec3;
  velocity: Vec3;
  params: Record<string, number>;
  appearance: EntityAppearance;
}

export interface ConstraintIR {
  readonly id: string;
  readonly type: string;
  readonly a: string;
  readonly b: string;
  params: Record<string, number>;
}

export interface ProbeIR {
  readonly id: string;
  readonly entityId: string;
  quantities: string[];
}

export interface EnvironmentIR {
  gravity: Vec3;
  airDensity: number;
  dtHz: 60 | 120 | 240;
  integrator: IntegratorId;
  seed: number;
  timeScaleDefault: number;
}

export interface CameraIR {
  target: Vec3;
  distance: number;
  azimuth: number;
  polar: number;
}

export interface SceneDocument {
  readonly schemaVersion: 1;
  readonly id: string;
  name: string;
  readonly createdAt: string;
  modifiedAt: string;
  environment: EnvironmentIR;
  entities: EntityIR[];
  constraints: ConstraintIR[];
  probes: ProbeIR[];
  camera: CameraIR;
  lab: string;
}

export interface ValidationIssue {
  readonly path: string;
  readonly code: string;
  readonly messageKey: string;
}

export interface ValidationResult {
  readonly valid: boolean;
  readonly errors: ValidationIssue[];
  readonly warnings: ValidationIssue[];
  readonly doc: SceneDocument | null;
  readonly inertEntityIds: readonly string[];
}

const defaultGravity = (): Vec3 => [...SIM_CONFIG.defaults.gravity] as Vec3;

export function createDefaultSceneDocument(options?: {
  readonly name?: string;
  readonly seed?: number;
  readonly lab?: string;
  readonly nowIso?: string;
  readonly idSequence?: number;
}): SceneDocument {
  const seed = options?.seed ?? SIM_CONFIG.defaults.seed;
  const now = options?.nowIso ?? '1970-01-01T00:00:00.000Z';
  return {
    schemaVersion: 1,
    id: `scene-${seed}-${options?.idSequence ?? 0}`,
    name: options?.name ?? 'Untitled scene',
    createdAt: now,
    modifiedAt: now,
    environment: {
      gravity: defaultGravity(),
      airDensity: SIM_CONFIG.defaults.airDensity,
      dtHz: SIM_CONFIG.defaults.dtHz,
      integrator: SIM_CONFIG.defaults.integrator,
      seed,
      timeScaleDefault: SIM_CONFIG.defaults.timeScale,
    },
    entities: [],
    constraints: [],
    probes: [],
    camera: { target: [0, 1.5, 0], distance: 15, azimuth: 0.62, polar: 1.04 },
    lab: options?.lab ?? 'mechanics',
  };
}

export function createProjectileEntity(
  id: string,
  options?: {
    readonly name?: string;
    readonly position?: Vec3;
    readonly velocity?: Vec3;
    readonly mass?: number;
    readonly dragK?: number;
    readonly color?: string;
  },
): EntityIR {
  return {
    id,
    kind: 'projectile',
    name: options?.name ?? 'Projectile',
    position: options?.position ?? [0, 1, 0],
    velocity: options?.velocity ?? [10, 10, 0],
    params: {
      mass: options?.mass ?? 1,
      dragK: options?.dragK ?? 0,
    },
    appearance: {
      shape: 'sphere',
      size: [0.35, 0.35, 0.35],
      color: options?.color ?? '#F97316',
      materialId: 'glossy',
    },
  };
}

export function createSpringMassEntity(
  id: string,
  options?: {
    readonly name?: string;
    readonly position?: Vec3;
    readonly velocity?: Vec3;
    readonly mass?: number;
    readonly springK?: number;
    readonly damping?: number;
    readonly restX?: number;
    readonly color?: string;
  },
): EntityIR {
  return {
    id,
    kind: 'spring-mass',
    name: options?.name ?? 'Spring mass',
    position: options?.position ?? [1, 1, 0],
    velocity: options?.velocity ?? [0, 0, 0],
    params: {
      mass: options?.mass ?? 0.5,
      springK: options?.springK ?? 50,
      damping: options?.damping ?? 0,
      restX: options?.restX ?? 0,
    },
    appearance: {
      shape: 'box',
      size: [0.5, 0.5, 0.5],
      color: options?.color ?? '#22C55E',
      materialId: 'glossy',
    },
  };
}

export function isFiniteVec3(value: unknown): value is Vec3 {
  return (
    Array.isArray(value) &&
    value.length === 3 &&
    value.every((item) => typeof item === 'number' && Number.isFinite(item))
  );
}
