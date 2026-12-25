import {
  ELECTRICITY_CONFIG,
  ELECTRICITY_MODES,
  CIRCUIT_COMPONENT_KINDS,
  type CircuitComponentKind,
} from '../config/electricity';
import { FLUIDS_CONFIG } from '../config/fluids';
import { GRAVITY_CONFIG } from '../config/gravity';
import { MECHANICS_CONFIG, MATERIAL_PRESET_IDS } from '../config/mechanics';
import { RQ_METALS, RQ_QUANTUM_TOPICS, RQ_REL_TOPICS } from '../config/relativity-quantum';
import { SIM_CONFIG } from '../config/sim';
import { CYCLE_KINDS, GAS_SPECIES_IDS, MATERIAL_IDS, THERMO_MODES } from '../config/thermo';
import {
  isFiniteVec3,
  isFiniteVec4,
  type CameraIR,
  type ColliderIR,
  type ConstraintIR,
  type EnvironmentIR,
  type MaterialRef,
  type ProbeIR,
  type SceneDocument,
  type ValidationIssue,
  type ValidationResult,
} from './ir';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function issue(path: string, code: string, messageKey: string): ValidationIssue {
  return { path, code, messageKey };
}

function finiteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function inRange(value: number, [min, max]: readonly [number, number]): boolean {
  return value >= min && value <= max;
}

export function validateEnvironment(raw: unknown, errors: ValidationIssue[]): EnvironmentIR | null {
  if (!isRecord(raw)) {
    errors.push(issue('environment', 'missing', 'sim.error.missingEnvironment'));
    return null;
  }
  if (!isFiniteVec3(raw.gravity)) {
    errors.push(issue('environment.gravity', 'invalid-vector', 'sim.error.invalidGravity'));
  } else {
    const [gx, gy, gz] = raw.gravity;
    if (Math.hypot(gx, gy, gz) > SIM_CONFIG.ranges.gravityMax) {
      errors.push(issue('environment.gravity', 'out-of-range', 'sim.error.gravityRange'));
    }
  }
  if (!finiteNumber(raw.airDensity) || !inRange(raw.airDensity, SIM_CONFIG.ranges.airDensity)) {
    errors.push(issue('environment.airDensity', 'out-of-range', 'sim.error.airDensityRange'));
  }
  if (raw.dtHz !== 60 && raw.dtHz !== 120 && raw.dtHz !== 240) {
    errors.push(issue('environment.dtHz', 'invalid-dt', 'sim.error.dtHz'));
  }
  if (
    typeof raw.integrator !== 'string' ||
    !(SIM_CONFIG.integrators as readonly string[]).includes(raw.integrator)
  ) {
    errors.push(issue('environment.integrator', 'invalid-integrator', 'sim.error.integrator'));
  }
  if (!finiteNumber(raw.seed) || !Number.isInteger(raw.seed)) {
    errors.push(issue('environment.seed', 'invalid-seed', 'sim.error.seed'));
  }
  if (
    !finiteNumber(raw.timeScaleDefault) ||
    raw.timeScaleDefault < SIM_CONFIG.limits.minTimeScale ||
    raw.timeScaleDefault > SIM_CONFIG.limits.maxTimeScale
  ) {
    errors.push(issue('environment.timeScaleDefault', 'out-of-range', 'sim.error.timeScale'));
  }
  if (errors.length > 0) {
    return null;
  }
  return {
    gravity: [...(raw.gravity as [number, number, number])] as [number, number, number],
    airDensity: raw.airDensity as number,
    dtHz: raw.dtHz as 60 | 120 | 240,
    integrator: raw.integrator as EnvironmentIR['integrator'],
    seed: raw.seed as number,
    timeScaleDefault: raw.timeScaleDefault as number,
  };
}

export function validateCamera(raw: unknown, errors: ValidationIssue[]): CameraIR | null {
  if (!isRecord(raw)) {
    errors.push(issue('camera', 'missing', 'sim.error.missingCamera'));
    return null;
  }
  if (!isFiniteVec3(raw.target)) {
    errors.push(issue('camera.target', 'invalid-vector', 'sim.error.invalidCamera'));
  }
  for (const key of ['distance', 'azimuth', 'polar'] as const) {
    if (!finiteNumber(raw[key])) {
      errors.push(issue(`camera.${key}`, 'invalid-number', 'sim.error.invalidCamera'));
    }
  }
  if (errors.length > 0) {
    return null;
  }
  return {
    target: [...(raw.target as [number, number, number])] as [number, number, number],
    distance: raw.distance as number,
    azimuth: raw.azimuth as number,
    polar: raw.polar as number,
  };
}

function validateParams(
  path: string,
  kind: string,
  params: unknown,
  errors: ValidationIssue[],
  warnings: ValidationIssue[],
): void {
  if (!isRecord(params)) {
    errors.push(issue(`${path}.params`, 'invalid-object', 'sim.error.invalidParams'));
    return;
  }
  for (const [key, value] of Object.entries(params)) {
    if (!finiteNumber(value)) {
      errors.push(issue(`${path}.params.${key}`, 'non-finite', 'sim.error.nonFiniteParam'));
    }
  }
  if (kind === 'projectile') {
    const mass = params.mass;
    if (mass !== undefined && finiteNumber(mass) && !inRange(mass, SIM_CONFIG.ranges.mass)) {
      errors.push(issue(`${path}.params.mass`, 'out-of-range', 'sim.error.massRange'));
    }
    const dragK = params.dragK;
    if (dragK !== undefined && finiteNumber(dragK) && !inRange(dragK, SIM_CONFIG.ranges.dragK)) {
      errors.push(issue(`${path}.params.dragK`, 'out-of-range', 'sim.error.dragRange'));
    }
  } else if (kind === 'spring-mass') {
    const mass = params.mass;
    if (mass !== undefined && finiteNumber(mass) && !inRange(mass, SIM_CONFIG.ranges.mass)) {
      errors.push(issue(`${path}.params.mass`, 'out-of-range', 'sim.error.massRange'));
    }
    const springK = params.springK;
    if (
      springK !== undefined &&
      finiteNumber(springK) &&
      !inRange(springK, SIM_CONFIG.ranges.springK)
    ) {
      errors.push(issue(`${path}.params.springK`, 'out-of-range', 'sim.error.springKRange'));
    }
    const damping = params.damping;
    if (
      damping !== undefined &&
      finiteNumber(damping) &&
      !inRange(damping, SIM_CONFIG.ranges.damping)
    ) {
      errors.push(issue(`${path}.params.damping`, 'out-of-range', 'sim.error.dampingRange'));
    }
  } else if (kind === 'rigid-body') {
    const limits = MECHANICS_CONFIG.solver.bodyLimits;
    const mass = params.mass;
    if (
      mass !== undefined &&
      finiteNumber(mass) &&
      !inRange(mass, [limits.massMin, limits.massMax])
    ) {
      errors.push(issue(`${path}.params.mass`, 'out-of-range', 'mech.error.massRange'));
    }
    const density = params.density;
    if (
      density !== undefined &&
      finiteNumber(density) &&
      !inRange(density, [limits.densityMin, limits.densityMax])
    ) {
      errors.push(issue(`${path}.params.density`, 'out-of-range', 'mech.error.densityRange'));
    }
    const friction = params.friction;
    if (
      friction !== undefined &&
      finiteNumber(friction) &&
      !inRange(friction, [limits.frictionMin, limits.frictionMax])
    ) {
      errors.push(issue(`${path}.params.friction`, 'out-of-range', 'mech.error.frictionRange'));
    }
    const restitution = params.restitution;
    if (
      restitution !== undefined &&
      finiteNumber(restitution) &&
      !inRange(restitution, [limits.restitutionMin, limits.restitutionMax])
    ) {
      errors.push(
        issue(`${path}.params.restitution`, 'out-of-range', 'mech.error.restitutionRange'),
      );
    }
    const linearDamping = params.linearDamping;
    if (
      linearDamping !== undefined &&
      finiteNumber(linearDamping) &&
      !inRange(linearDamping, [limits.dampingMin, limits.dampingMax])
    ) {
      errors.push(issue(`${path}.params.linearDamping`, 'out-of-range', 'mech.error.dampingRange'));
    }
    const angularDamping = params.angularDamping;
    if (
      angularDamping !== undefined &&
      finiteNumber(angularDamping) &&
      !inRange(angularDamping, [limits.dampingMin, limits.dampingMax])
    ) {
      errors.push(
        issue(`${path}.params.angularDamping`, 'out-of-range', 'mech.error.dampingRange'),
      );
    }
  } else if (kind === 'grav-body') {
    const massKg = params.massKg;
    if (
      massKg !== undefined &&
      finiteNumber(massKg) &&
      (massKg < 0 || massKg > GRAVITY_CONFIG.limits.maxMassKg)
    ) {
      errors.push(issue(`${path}.params.massKg`, 'out-of-range', 'sim.error.massRange'));
    }
    const displayRadiusM = params.displayRadiusM;
    if (displayRadiusM !== undefined && finiteNumber(displayRadiusM) && displayRadiusM < 0) {
      errors.push(
        issue(`${path}.params.displayRadiusM`, 'out-of-range', 'sim.error.invalidDocument'),
      );
    }
    const physicalRadiusM = params.physicalRadiusM;
    if (physicalRadiusM !== undefined && finiteNumber(physicalRadiusM) && physicalRadiusM < 0) {
      errors.push(
        issue(`${path}.params.physicalRadiusM`, 'out-of-range', 'sim.error.invalidDocument'),
      );
    }
  } else if (kind === 'grav-marker') {
    // marker entities carry no physics params
  } else if (
    kind === 'fluid-tool' ||
    kind === 'fluid-body' ||
    kind === 'wave-tool' ||
    kind === 'wave-body'
  ) {
    // fluid/wave tool / body params are numeric and checked generically above
  } else {
    warnings.push(issue(path, 'unknown-kind', 'sim.warning.unknownEntityKind'));
  }
}

function validateMaterialRef(
  path: string,
  material: unknown,
  errors: ValidationIssue[],
): MaterialRef | undefined {
  if (material === undefined) {
    return undefined;
  }
  const limits = MECHANICS_CONFIG.solver.bodyLimits;
  if (typeof material === 'string') {
    if (!(MATERIAL_PRESET_IDS as readonly string[]).includes(material)) {
      errors.push(issue(`${path}.material`, 'unknown-material', 'mech.error.material'));
      return undefined;
    }
    return material;
  }
  if (typeof material !== 'object' || material === null || Array.isArray(material)) {
    errors.push(issue(`${path}.material`, 'invalid-material', 'mech.error.material'));
    return undefined;
  }
  const record = material as Record<string, unknown>;
  if (
    !finiteNumber(record.density) ||
    !inRange(record.density, [limits.densityMin, limits.densityMax]) ||
    !finiteNumber(record.friction) ||
    !inRange(record.friction, [limits.frictionMin, limits.frictionMax]) ||
    !finiteNumber(record.restitution) ||
    !inRange(record.restitution, [limits.restitutionMin, limits.restitutionMax])
  ) {
    errors.push(issue(`${path}.material`, 'out-of-range', 'mech.error.materialRange'));
    return undefined;
  }
  return {
    density: record.density,
    friction: record.friction,
    restitution: record.restitution,
  };
}

function validateColliders(
  path: string,
  entity: Record<string, unknown>,
  errors: ValidationIssue[],
): ColliderIR[] | undefined {
  const raw = entity.colliders;
  if (raw === undefined) {
    return undefined;
  }
  if (!Array.isArray(raw)) {
    errors.push(issue(`${path}.colliders`, 'invalid-array', 'mech.error.collider'));
    return undefined;
  }
  const knownShapes = [
    'sphere',
    'box',
    'cylinder',
    'capsule',
    'convex-hull',
    'cone',
    'compound',
  ] as const;
  if (raw.length === 0) {
    errors.push(issue(`${path}.colliders`, 'empty', 'mech.error.colliderEmpty'));
    return undefined;
  }
  if (raw.length > 16) {
    errors.push(issue(`${path}.colliders`, 'too-many', 'mech.error.colliderCount'));
  }
  const colliders: ColliderIR[] = [];
  raw.forEach((item, index) => {
    const itemPath = `${path}.colliders[${index}]`;
    if (!isRecord(item)) {
      errors.push(issue(itemPath, 'invalid-object', 'mech.error.collider'));
      return;
    }
    if (
      typeof item.shape !== 'string' ||
      !(knownShapes as readonly string[]).includes(item.shape)
    ) {
      errors.push(issue(`${itemPath}.shape`, 'invalid-shape', 'mech.error.colliderShape'));
      return;
    }
    if (!isFiniteVec3(item.size) || item.size.some((value) => value <= 0)) {
      errors.push(issue(`${itemPath}.size`, 'invalid-size', 'mech.error.colliderSize'));
      return;
    }
    if (item.offset !== undefined && !isFiniteVec3(item.offset)) {
      errors.push(issue(`${itemPath}.offset`, 'invalid-vector', 'mech.error.colliderOffset'));
      return;
    }
    if (item.rotation !== undefined && !isFiniteVec4(item.rotation)) {
      errors.push(issue(`${itemPath}.rotation`, 'invalid-vector', 'mech.error.colliderRotation'));
      return;
    }
    if (item.points !== undefined) {
      if (
        !Array.isArray(item.points) ||
        item.points.length < 12 ||
        item.points.length % 3 !== 0 ||
        !item.points.every((value) => finiteNumber(value))
      ) {
        errors.push(issue(`${itemPath}.points`, 'invalid-points', 'mech.error.colliderPoints'));
        return;
      }
    }
    colliders.push({
      ...(typeof item.id === 'string' ? { id: item.id } : {}),
      shape: item.shape as ColliderIR['shape'],
      size: [...(item.size as [number, number, number])] as [number, number, number],
      ...(item.offset
        ? { offset: [...(item.offset as [number, number, number])] as [number, number, number] }
        : {}),
      ...(item.rotation
        ? {
            rotation: [...(item.rotation as [number, number, number, number])] as [
              number,
              number,
              number,
              number,
            ],
          }
        : {}),
      ...(Array.isArray(item.points) ? { points: [...(item.points as number[])] } : {}),
    });
  });
  return colliders;
}

function validateBodyFields(
  path: string,
  entity: Record<string, unknown>,
  errors: ValidationIssue[],
): void {
  if (entity.kind !== 'rigid-body') {
    return;
  }
  const limits = MECHANICS_CONFIG.solver.bodyLimits;
  if (
    entity.bodyType !== undefined &&
    entity.bodyType !== 'dynamic' &&
    entity.bodyType !== 'kinematic' &&
    entity.bodyType !== 'fixed'
  ) {
    errors.push(issue(`${path}.bodyType`, 'invalid-body-type', 'mech.error.bodyType'));
  }
  if (entity.orientation !== undefined && !isFiniteVec4(entity.orientation)) {
    errors.push(issue(`${path}.orientation`, 'invalid-quaternion', 'mech.error.orientation'));
  }
  if (entity.angularVelocity !== undefined) {
    if (!isFiniteVec3(entity.angularVelocity)) {
      errors.push(issue(`${path}.angularVelocity`, 'invalid-vector', 'sim.error.invalidVelocity'));
    } else if (
      Math.hypot(entity.angularVelocity[0], entity.angularVelocity[1], entity.angularVelocity[2]) >
      limits.angularSpeedMax
    ) {
      errors.push(issue(`${path}.angularVelocity`, 'out-of-range', 'sim.error.speedRange'));
    }
  }
  validateMaterialRef(path, entity.material, errors);
  for (const key of ['linearDamping', 'angularDamping'] as const) {
    const value = entity[key];
    if (
      value !== undefined &&
      (!finiteNumber(value) || !inRange(value, [limits.dampingMin, limits.dampingMax]))
    ) {
      errors.push(issue(`${path}.${key}`, 'out-of-range', 'mech.error.dampingRange'));
    }
  }
  if (entity.ccd !== undefined && typeof entity.ccd !== 'boolean' && entity.ccd !== 'auto') {
    errors.push(issue(`${path}.ccd`, 'invalid-ccd', 'mech.error.ccd'));
  }
  if (
    entity.surfaceVelocity !== undefined &&
    (!finiteNumber(entity.surfaceVelocity) ||
      Math.abs(entity.surfaceVelocity) > SIM_CONFIG.ranges.speed)
  ) {
    errors.push(issue(`${path}.surfaceVelocity`, 'out-of-range', 'sim.error.speedRange'));
  }
  validateColliders(path, entity, errors);
  if (entity.convexPoints !== undefined) {
    if (
      !Array.isArray(entity.convexPoints) ||
      entity.convexPoints.length < 12 ||
      entity.convexPoints.length % 3 !== 0 ||
      !entity.convexPoints.every((value) => finiteNumber(value))
    ) {
      errors.push(issue(`${path}.convexPoints`, 'invalid-points', 'mech.error.colliderPoints'));
    }
  }
}

function validateConstraintFields(
  path: string,
  constraint: Record<string, unknown>,
  errors: ValidationIssue[],
): void {
  for (const key of ['anchorA', 'anchorB', 'axis'] as const) {
    const value = constraint[key];
    if (value !== undefined && !isFiniteVec3(value)) {
      errors.push(issue(`${path}.${key}`, 'invalid-vector', 'sim.error.invalidConstraint'));
    }
  }
  for (const key of ['limitsDeg', 'limits'] as const) {
    const value = constraint[key];
    if (
      value !== undefined &&
      (!Array.isArray(value) ||
        value.length !== 2 ||
        !value.every((item) => finiteNumber(item)) ||
        (value[0] as number) > (value[1] as number))
    ) {
      errors.push(issue(`${path}.${key}`, 'invalid-limits', 'sim.error.invalidConstraint'));
    }
  }
  for (const key of ['restLength', 'stiffness', 'damping', 'maxLength', 'breakForce'] as const) {
    const value = constraint[key];
    if (value !== undefined && (!finiteNumber(value) || value < 0)) {
      errors.push(issue(`${path}.${key}`, 'out-of-range', 'sim.error.invalidConstraint'));
    }
  }
  if (constraint.motor !== undefined) {
    const motor = constraint.motor as Record<string, unknown> | null;
    if (
      !motor ||
      typeof motor !== 'object' ||
      !finiteNumber(motor.speed) ||
      !finiteNumber(motor.maxTorque) ||
      (motor.maxTorque as number) < 0
    ) {
      errors.push(issue(`${path}.motor`, 'invalid-motor', 'sim.error.invalidConstraint'));
    }
  }
}

export function validateSceneDocument(raw: unknown): ValidationResult {
  const errors: ValidationIssue[] = [];
  const warnings: ValidationIssue[] = [];
  const inertEntityIds: string[] = [];

  if (!isRecord(raw)) {
    errors.push(issue('', 'invalid-document', 'sim.error.invalidDocument'));
    return { valid: false, errors, warnings, doc: null, inertEntityIds };
  }
  if (raw.schemaVersion !== 1 && raw.schemaVersion !== 2 && raw.schemaVersion !== 3) {
    errors.push(issue('schemaVersion', 'unsupported-version', 'sim.error.unsupportedVersion'));
  }
  if (raw.schemaVersion === 2 || raw.schemaVersion === 3) {
    if (!Array.isArray(raw.groups))
      errors.push(issue('groups', 'invalid-array', 'sim.error.invalidEntities'));
    if (!Array.isArray(raw.logic))
      errors.push(issue('logic', 'invalid-array', 'sim.error.invalidEntities'));
    if (!Array.isArray(raw.wires))
      errors.push(issue('wires', 'invalid-array', 'sim.error.invalidEntities'));
    if (!isRecord(raw.meta) || !Array.isArray(raw.meta.tags)) {
      errors.push(issue('meta', 'invalid-object', 'sim.error.invalidDocument'));
    }
  }
  if (typeof raw.id !== 'string' || raw.id.trim() === '') {
    errors.push(issue('id', 'invalid-id', 'sim.error.invalidId'));
  }
  if (typeof raw.name !== 'string') {
    errors.push(issue('name', 'invalid-name', 'sim.error.invalidName'));
  }
  if (typeof raw.createdAt !== 'string' || typeof raw.modifiedAt !== 'string') {
    errors.push(issue('createdAt', 'invalid-timestamp', 'sim.error.invalidTimestamp'));
  }
  if (typeof raw.lab !== 'string') {
    errors.push(issue('lab', 'invalid-lab', 'sim.error.invalidLab'));
  }

  const environment = validateEnvironment(raw.environment, errors);
  const camera = validateCamera(raw.camera, errors);

  const entityIds = new Set<string>();
  if (!Array.isArray(raw.entities)) {
    errors.push(issue('entities', 'invalid-array', 'sim.error.invalidEntities'));
  } else {
    raw.entities.forEach((entity, index) => {
      const path = `entities[${index}]`;
      if (!isRecord(entity)) {
        errors.push(issue(path, 'invalid-entity', 'sim.error.invalidEntity'));
        return;
      }
      if (typeof entity.id !== 'string' || entity.id.trim() === '') {
        errors.push(issue(`${path}.id`, 'invalid-id', 'sim.error.invalidId'));
        return;
      }
      if (entityIds.has(entity.id)) {
        errors.push(issue(`${path}.id`, 'duplicate-id', 'sim.error.duplicateId'));
        return;
      }
      entityIds.add(entity.id);
      if (typeof entity.kind !== 'string' || entity.kind.trim() === '') {
        errors.push(issue(`${path}.kind`, 'invalid-kind', 'sim.error.invalidKind'));
      }
      if (typeof entity.name !== 'string') {
        errors.push(issue(`${path}.name`, 'invalid-name', 'sim.error.invalidName'));
      }
      if (!isFiniteVec3(entity.position)) {
        errors.push(issue(`${path}.position`, 'invalid-vector', 'sim.error.invalidPosition'));
      }
      if (!isFiniteVec3(entity.velocity)) {
        errors.push(issue(`${path}.velocity`, 'invalid-vector', 'sim.error.invalidVelocity'));
      } else if (
        Math.hypot(entity.velocity[0], entity.velocity[1], entity.velocity[2]) >
        (entity.kind === 'grav-body' ? GRAVITY_CONFIG.limits.maxSpeedMps : SIM_CONFIG.ranges.speed)
      ) {
        errors.push(issue(`${path}.velocity`, 'out-of-range', 'sim.error.speedRange'));
      }
      if (!isRecord(entity.appearance)) {
        errors.push(issue(`${path}.appearance`, 'invalid-object', 'sim.error.invalidAppearance'));
      } else {
        const appearance = entity.appearance;
        if (typeof appearance.shape !== 'string') {
          errors.push(
            issue(`${path}.appearance.shape`, 'invalid-name', 'sim.error.invalidAppearance'),
          );
        }
        if (!isFiniteVec3(appearance.size) || appearance.size.some((v) => v <= 0)) {
          errors.push(
            issue(`${path}.appearance.size`, 'invalid-size', 'sim.error.invalidAppearance'),
          );
        }
        if (typeof appearance.color !== 'string' || typeof appearance.materialId !== 'string') {
          errors.push(
            issue(`${path}.appearance.color`, 'invalid-value', 'sim.error.invalidAppearance'),
          );
        }
      }
      if (entity.toolId !== undefined && typeof entity.toolId !== 'string') {
        errors.push(issue(`${path}.toolId`, 'invalid-value', 'sim.error.invalidName'));
      }
      if (entity.groupId !== undefined && typeof entity.groupId !== 'string') {
        errors.push(issue(`${path}.groupId`, 'invalid-value', 'sim.error.invalidName'));
      }
      if (entity.locked !== undefined && typeof entity.locked !== 'boolean') {
        errors.push(issue(`${path}.locked`, 'invalid-value', 'sim.error.invalidDocument'));
      }
      if (entity.visible !== undefined && typeof entity.visible !== 'boolean') {
        errors.push(issue(`${path}.visible`, 'invalid-value', 'sim.error.invalidDocument'));
      }
      if (entity.options !== undefined) {
        if (!isRecord(entity.options)) {
          errors.push(issue(`${path}.options`, 'invalid-object', 'sim.error.invalidParams'));
        } else {
          for (const [key, value] of Object.entries(entity.options)) {
            if (
              typeof value !== 'string' &&
              typeof value !== 'number' &&
              typeof value !== 'boolean'
            ) {
              errors.push(
                issue(`${path}.options.${key}`, 'invalid-value', 'sim.error.nonFiniteParam'),
              );
            }
          }
        }
      }
      if (typeof entity.kind === 'string') {
        validateParams(`${path}`, entity.kind, entity.params, errors, warnings);
        validateBodyFields(path, entity, errors);
        if (
          entity.kind !== 'projectile' &&
          entity.kind !== 'spring-mass' &&
          entity.kind !== 'rigid-body' &&
          entity.kind !== 'grav-body' &&
          entity.kind !== 'grav-marker' &&
          entity.kind !== 'fluid-tool' &&
          entity.kind !== 'fluid-body' &&
          entity.kind !== 'wave-tool' &&
          entity.kind !== 'wave-body'
        ) {
          inertEntityIds.push(entity.id);
        }
      }
    });
  }

  const constraints: ConstraintIR[] = [];
  if (!Array.isArray(raw.constraints)) {
    errors.push(issue('constraints', 'invalid-array', 'sim.error.invalidConstraints'));
  } else {
    raw.constraints.forEach((constraint, index) => {
      const path = `constraints[${index}]`;
      if (!isRecord(constraint)) {
        errors.push(issue(path, 'invalid-constraint', 'sim.error.invalidConstraint'));
        return;
      }
      if (
        typeof constraint.id !== 'string' ||
        typeof constraint.type !== 'string' ||
        typeof constraint.a !== 'string' ||
        typeof constraint.b !== 'string'
      ) {
        errors.push(issue(path, 'invalid-constraint', 'sim.error.invalidConstraint'));
        return;
      }
      if (
        !entityIds.has(constraint.a) ||
        !entityIds.has(constraint.b) ||
        (constraint.c !== undefined &&
          (typeof constraint.c !== 'string' || !entityIds.has(constraint.c)))
      ) {
        errors.push(issue(path, 'missing-endpoint', 'sim.error.constraintEndpoint'));
        return;
      }
      if (!isRecord(constraint.params)) {
        errors.push(issue(`${path}.params`, 'invalid-object', 'sim.error.invalidParams'));
        return;
      }
      validateConstraintFields(path, constraint, errors);
      constraints.push(constraint as unknown as ConstraintIR);
    });
  }

  const probes: ProbeIR[] = [];
  if (!Array.isArray(raw.probes)) {
    errors.push(issue('probes', 'invalid-array', 'sim.error.invalidProbes'));
  } else {
    raw.probes.forEach((probe, index) => {
      const path = `probes[${index}]`;
      if (!isRecord(probe) || typeof probe.id !== 'string') {
        errors.push(issue(path, 'invalid-probe', 'sim.error.invalidProbe'));
        return;
      }
      // Stage 12 data-bus probe form: {id, targetId, quantity, ...}
      if (typeof probe.quantity === 'string' && typeof probe.targetId === 'string') {
        if (!probe.quantity) {
          errors.push(issue(`${path}.quantity`, 'invalid-quantity', 'sim.error.probeQuantity'));
          return;
        }
        if (
          probe.uncertainty !== undefined &&
          (!finiteNumber(probe.uncertainty) || (probe.uncertainty as number) < 0)
        ) {
          errors.push(issue(`${path}.uncertainty`, 'out-of-range', 'sim.error.invalidProbe'));
          return;
        }
        probes.push({
          id: probe.id,
          entityId: typeof probe.entityId === 'string' ? probe.entityId : probe.targetId,
          quantities: Array.isArray(probe.quantities)
            ? (probe.quantities.filter((q) => typeof q === 'string') as string[])
            : [],
          targetId: probe.targetId,
          quantity: probe.quantity,
          ...(typeof probe.label === 'string' ? { label: probe.label } : {}),
          ...(typeof probe.colorToken === 'string' ? { colorToken: probe.colorToken } : {}),
          ...(typeof probe.uncertainty === 'number' ? { uncertainty: probe.uncertainty } : {}),
        });
        return;
      }
      if (typeof probe.entityId !== 'string') {
        errors.push(issue(path, 'invalid-probe', 'sim.error.invalidProbe'));
        return;
      }
      if (!entityIds.has(probe.entityId)) {
        errors.push(issue(path, 'missing-entity', 'sim.error.probeEntity'));
        return;
      }
      if (
        !Array.isArray(probe.quantities) ||
        !probe.quantities.every(
          (quantity) =>
            typeof quantity === 'string' &&
            (SIM_CONFIG.probes.quantities as readonly string[]).includes(quantity),
        )
      ) {
        errors.push(issue(`${path}.quantities`, 'invalid-quantity', 'sim.error.probeQuantity'));
        return;
      }
      probes.push(probe as unknown as ProbeIR);
    });
  }

  if (raw.dataGraph !== undefined) {
    if (
      !isRecord(raw.dataGraph) ||
      (raw.dataGraph.dock !== 'floating' &&
        raw.dataGraph.dock !== 'bottom' &&
        raw.dataGraph.dock !== 'side') ||
      typeof raw.dataGraph.collapsed !== 'boolean' ||
      (raw.dataGraph.xMode !== 'time' && raw.dataGraph.xMode !== 'xy')
    ) {
      errors.push(issue('dataGraph', 'invalid-object', 'sim.error.invalidDocument'));
    }
  }
  if (raw.dataRecordings !== undefined) {
    if (!Array.isArray(raw.dataRecordings)) {
      errors.push(issue('dataRecordings', 'invalid-array', 'sim.error.invalidDocument'));
    } else if (raw.dataRecordings.length > 64) {
      errors.push(issue('dataRecordings', 'out-of-range', 'sim.error.invalidDocument'));
    }
  }

  if (raw.gravity !== undefined) {
    if (!isRecord(raw.gravity)) {
      errors.push(issue('gravity', 'invalid-object', 'sim.error.invalidDocument'));
    } else {
      const g = raw.gravity;
      const numFields = ['G', 'softeningM', 'theta', 'dtSeconds', 'timeScale'];
      for (const field of numFields) {
        if (typeof g[field] !== 'number' || !Number.isFinite(g[field])) {
          errors.push(issue(`gravity.${field}`, 'invalid-value', 'sim.error.invalidDocument'));
        }
      }
      if (typeof g.dtSeconds === 'number' && g.dtSeconds <= 0) {
        errors.push(issue('gravity.dtSeconds', 'out-of-range', 'sim.error.invalidDocument'));
      }
      if (typeof g.G === 'number' && g.G <= 0) {
        errors.push(issue('gravity.G', 'out-of-range', 'sim.error.invalidDocument'));
      }
      if (!['auto', 'direct', 'barnes-hut'].includes(String(g.method))) {
        errors.push(issue('gravity.method', 'invalid-value', 'sim.error.invalidDocument'));
      }
      if (!['leapfrog', 'yoshida4'].includes(String(g.integrator))) {
        errors.push(issue('gravity.integrator', 'invalid-value', 'sim.error.invalidDocument'));
      }
      if (!['merge', 'bounce', 'pass'].includes(String(g.collisions))) {
        errors.push(issue('gravity.collisions', 'invalid-value', 'sim.error.invalidDocument'));
      }
      if (!['inertial', 'follow', 'rotating'].includes(String(g.frame))) {
        errors.push(issue('gravity.frame', 'invalid-value', 'sim.error.invalidDocument'));
      }
    }
  }

  if (raw.fluid !== undefined) {
    if (!isRecord(raw.fluid)) {
      errors.push(issue('fluid', 'invalid-object', 'sim.error.invalidDocument'));
    } else {
      const f = raw.fluid;
      if (!['sph', 'heightfield', 'venturi', 'pipe'].includes(String(f.mode))) {
        errors.push(issue('fluid.mode', 'invalid-value', 'sim.error.invalidDocument'));
      }
      if (f.tank !== undefined) {
        if (!isRecord(f.tank)) {
          errors.push(issue('fluid.tank', 'invalid-object', 'sim.error.invalidDocument'));
        } else {
          for (const key of ['widthM', 'heightM', 'initialFillM'] as const) {
            if (!finiteNumber(f.tank[key]) || (f.tank[key] as number) < 0) {
              errors.push(issue(`fluid.tank.${key}`, 'out-of-range', 'sim.error.invalidDocument'));
            }
          }
          if (finiteNumber(f.tank.widthM) && (f.tank.widthM as number) > 20) {
            errors.push(issue('fluid.tank.widthM', 'out-of-range', 'sim.error.invalidDocument'));
          }
          if (finiteNumber(f.tank.heightM) && (f.tank.heightM as number) > 20) {
            errors.push(issue('fluid.tank.heightM', 'out-of-range', 'sim.error.invalidDocument'));
          }
          if (
            finiteNumber(f.tank.spacingM) &&
            ((f.tank.spacingM as number) < 0.005 || (f.tank.spacingM as number) > 0.5)
          ) {
            errors.push(issue('fluid.tank.spacingM', 'out-of-range', 'sim.error.invalidDocument'));
          }
          if (
            finiteNumber(f.tank.c0) &&
            ((f.tank.c0 as number) < 1 || (f.tank.c0 as number) > 200)
          ) {
            errors.push(issue('fluid.tank.c0', 'out-of-range', 'sim.error.invalidDocument'));
          }
          if (f.tank.outlet !== undefined) {
            if (
              !isRecord(f.tank.outlet) ||
              !['left', 'right'].includes(String(f.tank.outlet.side))
            ) {
              errors.push(issue('fluid.tank.outlet', 'invalid-value', 'sim.error.invalidDocument'));
            } else if (
              !finiteNumber(f.tank.outlet.yMinM) ||
              !finiteNumber(f.tank.outlet.yMaxM) ||
              (f.tank.outlet.yMinM as number) < 0 ||
              (f.tank.outlet.yMaxM as number) <= (f.tank.outlet.yMinM as number)
            ) {
              errors.push(issue('fluid.tank.outlet', 'out-of-range', 'sim.error.invalidDocument'));
            }
          }
        }
      }
      if (f.heightfield !== undefined) {
        if (!isRecord(f.heightfield)) {
          errors.push(issue('fluid.heightfield', 'invalid-object', 'sim.error.invalidDocument'));
        } else {
          const hf = f.heightfield;
          if (!finiteNumber(hf.sizeM) || (hf.sizeM as number) <= 0) {
            errors.push(
              issue('fluid.heightfield.sizeM', 'out-of-range', 'sim.error.invalidDocument'),
            );
          }
          if (!finiteNumber(hf.depthM) || (hf.depthM as number) <= 0) {
            errors.push(
              issue('fluid.heightfield.depthM', 'out-of-range', 'sim.error.invalidDocument'),
            );
          }
          if (![128, 256, 512].includes(hf.gridSize as number)) {
            errors.push(
              issue('fluid.heightfield.gridSize', 'invalid-value', 'sim.error.invalidDocument'),
            );
          }
        }
      }
      if (f.venturi !== undefined) {
        if (!isRecord(f.venturi)) {
          errors.push(issue('fluid.venturi', 'invalid-object', 'sim.error.invalidDocument'));
        } else {
          for (const key of [
            'inletAreaM2',
            'throatAreaM2',
            'inletVelocityMps',
            'lengthM',
          ] as const) {
            if (!finiteNumber(f.venturi[key]) || (f.venturi[key] as number) <= 0) {
              errors.push(
                issue(`fluid.venturi.${key}`, 'out-of-range', 'sim.error.invalidDocument'),
              );
            }
          }
        }
      }
      if (f.pipe !== undefined) {
        if (!isRecord(f.pipe)) {
          errors.push(issue('fluid.pipe', 'invalid-object', 'sim.error.invalidDocument'));
        } else {
          for (const key of ['radiusM', 'lengthM', 'deltaPressurePa', 'viscosityPaS'] as const) {
            if (!finiteNumber(f.pipe[key]) || (f.pipe[key] as number) <= 0) {
              errors.push(issue(`fluid.pipe.${key}`, 'out-of-range', 'sim.error.invalidDocument'));
            }
          }
        }
      }
      for (const key of [
        'bodies',
        'emitters',
        'drains',
        'pumps',
        'stirrers',
        'rain',
        'dyes',
      ] as const) {
        if (f[key] !== undefined && !Array.isArray(f[key])) {
          errors.push(issue(`fluid.${key}`, 'invalid-array', 'sim.error.invalidDocument'));
        }
      }
      void FLUIDS_CONFIG;
    }
  }

  if (raw.wave !== undefined) {
    if (!isRecord(raw.wave)) {
      errors.push(issue('wave', 'invalid-object', 'sim.error.invalidDocument'));
    } else {
      const w = raw.wave;
      if (!['ripple', 'string', 'membrane', 'optics', 'sound'].includes(String(w.mode))) {
        errors.push(issue('wave.mode', 'invalid-value', 'sim.error.invalidDocument'));
      }
      if (w.tank !== undefined) {
        if (!isRecord(w.tank)) {
          errors.push(issue('wave.tank', 'invalid-object', 'sim.error.invalidDocument'));
        } else {
          const t = w.tank;
          if (!finiteNumber(t.sizeM) || (t.sizeM as number) <= 0 || (t.sizeM as number) > 50) {
            errors.push(issue('wave.tank.sizeM', 'out-of-range', 'sim.error.invalidDocument'));
          }
          if (!finiteNumber(t.waveSpeedMps) || (t.waveSpeedMps as number) <= 0) {
            errors.push(
              issue('wave.tank.waveSpeedMps', 'out-of-range', 'sim.error.invalidDocument'),
            );
          }
          if (
            t.gridSize !== undefined &&
            (!Number.isInteger(t.gridSize) ||
              (t.gridSize as number) < 32 ||
              (t.gridSize as number) > 512)
          ) {
            errors.push(issue('wave.tank.gridSize', 'out-of-range', 'sim.error.invalidDocument'));
          }
          if (t.sources !== undefined) {
            if (!Array.isArray(t.sources)) {
              errors.push(issue('wave.tank.sources', 'invalid-array', 'sim.error.invalidDocument'));
            } else {
              t.sources.forEach((src, i) => {
                if (
                  !isRecord(src) ||
                  typeof src.id !== 'string' ||
                  !['point', 'line'].includes(String(src.kind)) ||
                  !finiteNumber(src.xM) ||
                  !finiteNumber(src.yM) ||
                  !finiteNumber(src.frequencyHz) ||
                  (src.frequencyHz as number) <= 0 ||
                  !finiteNumber(src.amplitude) ||
                  !finiteNumber(src.phaseRad)
                ) {
                  errors.push(
                    issue(`wave.tank.sources[${i}]`, 'invalid-value', 'sim.error.invalidDocument'),
                  );
                }
              });
            }
          }
          if (t.barrier !== undefined && t.barrier !== null) {
            if (!isRecord(t.barrier)) {
              errors.push(
                issue('wave.tank.barrier', 'invalid-object', 'sim.error.invalidDocument'),
              );
            } else {
              const b = t.barrier;
              if (
                !finiteNumber(b.xM) ||
                !finiteNumber(b.slitWidthM) ||
                (b.slitWidthM as number) <= 0 ||
                !finiteNumber(b.slitSpacingM) ||
                !Number.isInteger(b.slitCount) ||
                (b.slitCount as number) < 1
              ) {
                errors.push(
                  issue('wave.tank.barrier', 'invalid-value', 'sim.error.invalidDocument'),
                );
              }
            }
          }
        }
      }
      if (w.string !== undefined) {
        if (!isRecord(w.string)) {
          errors.push(issue('wave.string', 'invalid-object', 'sim.error.invalidDocument'));
        } else {
          for (const key of ['lengthM', 'tensionN', 'densityKgM'] as const) {
            if (!finiteNumber(w.string[key]) || (w.string[key] as number) <= 0) {
              errors.push(issue(`wave.string.${key}`, 'out-of-range', 'sim.error.invalidDocument'));
            }
          }
          if (
            w.string.endMode !== undefined &&
            !['fixed-fixed', 'fixed-free'].includes(String(w.string.endMode))
          ) {
            errors.push(issue('wave.string.endMode', 'invalid-value', 'sim.error.invalidDocument'));
          }
        }
      }
      if (w.membrane !== undefined) {
        if (!isRecord(w.membrane)) {
          errors.push(issue('wave.membrane', 'invalid-object', 'sim.error.invalidDocument'));
        } else {
          for (const key of ['sizeM', 'waveSpeedMps', 'modeM', 'modeN'] as const) {
            if (!finiteNumber(w.membrane[key]) || (w.membrane[key] as number) <= 0) {
              errors.push(
                issue(`wave.membrane.${key}`, 'out-of-range', 'sim.error.invalidDocument'),
              );
            }
          }
        }
      }
      if (w.optics !== undefined) {
        if (!isRecord(w.optics) || !Array.isArray(w.optics.components)) {
          errors.push(issue('wave.optics', 'invalid-object', 'sim.error.invalidDocument'));
        } else {
          const validKinds = [
            'laser',
            'source',
            'lens-convex',
            'lens-concave',
            'mirror-plane',
            'mirror-concave',
            'mirror-convex',
            'prism',
            'slab',
            'aperture',
            'screen',
            'shutter',
            'sensor',
          ];
          w.optics.components.forEach((comp, i) => {
            if (
              !isRecord(comp) ||
              typeof comp.id !== 'string' ||
              !validKinds.includes(String(comp.kind)) ||
              !finiteNumber(comp.xM) ||
              !finiteNumber(comp.yM) ||
              !finiteNumber(comp.angleDeg)
            ) {
              errors.push(
                issue(`wave.optics.components[${i}]`, 'invalid-value', 'sim.error.invalidDocument'),
              );
            }
          });
        }
      }
      if (w.sound !== undefined) {
        if (!isRecord(w.sound)) {
          errors.push(issue('wave.sound', 'invalid-object', 'sim.error.invalidDocument'));
        } else {
          if (
            !['doppler', 'beats', 'resonance'].includes(String(w.sound.mode)) ||
            !finiteNumber(w.sound.frequencyHz) ||
            (w.sound.frequencyHz as number) <= 0
          ) {
            errors.push(issue('wave.sound', 'invalid-value', 'sim.error.invalidDocument'));
          }
          if (
            w.sound.waveform !== undefined &&
            !['sine', 'square', 'sawtooth'].includes(String(w.sound.waveform))
          ) {
            errors.push(issue('wave.sound.waveform', 'invalid-value', 'sim.error.invalidDocument'));
          }
        }
      }
    }
  }

  const validateSources = (sources: unknown, path: string): void => {
    if (!Array.isArray(sources)) {
      errors.push(issue(path, 'invalid-array', 'sim.error.invalidDocument'));
      return;
    }
    const seen = new Set<string>();
    sources.forEach((src, i) => {
      const sp = `${path}[${i}]`;
      if (!isRecord(src) || typeof src.id !== 'string' || typeof src.kind !== 'string') {
        errors.push(issue(sp, 'invalid-object', 'sim.error.invalidDocument'));
        return;
      }
      if (seen.has(src.id)) errors.push(issue(`${sp}.id`, 'duplicate-id', 'sim.error.duplicateId'));
      seen.add(src.id);
      if (
        !['pointCharge', 'dipole', 'plates', 'barMagnet', 'solenoid', 'wireCurrent'].includes(
          src.kind,
        )
      ) {
        errors.push(issue(`${sp}.kind`, 'invalid-value', 'sim.error.invalidDocument'));
      }
      if (!isRecord(src.params) || !Object.values(src.params).every((v) => finiteNumber(v))) {
        errors.push(issue(`${sp}.params`, 'non-finite', 'sim.error.nonFiniteParam'));
      }
      if (!isFiniteVec3(src.position)) {
        errors.push(issue(`${sp}.position`, 'invalid-vector', 'sim.error.invalidPosition'));
      }
      if (!isFiniteVec4(src.orientation)) {
        errors.push(issue(`${sp}.orientation`, 'invalid-vector', 'sim.error.invalidPosition'));
      }
    });
  };

  if (raw.electricity !== undefined) {
    if (!isRecord(raw.electricity)) {
      errors.push(issue('electricity', 'invalid-object', 'sim.error.invalidDocument'));
    } else {
      const e = raw.electricity;
      if (!ELECTRICITY_MODES.includes(e.mode as never)) {
        errors.push(issue('electricity.mode', 'invalid-value', 'sim.error.invalidDocument'));
      }
      if (e.circuit !== undefined) {
        if (!isRecord(e.circuit)) {
          errors.push(issue('electricity.circuit', 'invalid-object', 'sim.error.invalidDocument'));
        } else {
          const c = e.circuit;
          if (!Array.isArray(c.components)) {
            errors.push(
              issue('electricity.circuit.components', 'invalid-array', 'sim.error.invalidDocument'),
            );
          } else {
            if (c.components.length > ELECTRICITY_CONFIG.solver.maxComponents) {
              errors.push(
                issue('electricity.circuit.components', 'too-many', 'sim.error.invalidDocument'),
              );
            }
            const compIds = new Map<string, string>();
            c.components.forEach((comp, i) => {
              const cp = `electricity.circuit.components[${i}]`;
              if (
                !isRecord(comp) ||
                typeof comp.id !== 'string' ||
                typeof comp.kind !== 'string' ||
                !isRecord(comp.params) ||
                !isFiniteVec3(comp.position) ||
                !finiteNumber(comp.rotationY)
              ) {
                errors.push(issue(cp, 'invalid-object', 'sim.error.invalidDocument'));
                return;
              }
              if (compIds.has(comp.id)) {
                errors.push(issue(`${cp}.id`, 'duplicate-id', 'sim.error.duplicateId'));
              }
              compIds.set(comp.id, comp.kind);
              if (!(CIRCUIT_COMPONENT_KINDS as readonly string[]).includes(comp.kind)) {
                errors.push(issue(`${cp}.kind`, 'invalid-value', 'sim.error.invalidDocument'));
              }
              for (const [key, value] of Object.entries(comp.params)) {
                if (!finiteNumber(value)) {
                  errors.push(
                    issue(`${cp}.params.${key}`, 'non-finite', 'sim.error.nonFiniteParam'),
                  );
                }
              }
              void (null as unknown as CircuitComponentKind);
            });
            if (Array.isArray(c.wires)) {
              c.wires.forEach((wire, i) => {
                const wp = `electricity.circuit.wires[${i}]`;
                if (
                  !isRecord(wire) ||
                  typeof wire.id !== 'string' ||
                  typeof wire.from !== 'string' ||
                  typeof wire.to !== 'string' ||
                  (wire.waypoints !== undefined &&
                    (!Array.isArray(wire.waypoints) ||
                      !wire.waypoints.every((p) => isFiniteVec3(p))))
                ) {
                  errors.push(issue(wp, 'invalid-object', 'sim.error.invalidDocument'));
                  return;
                }
                for (const end of [wire.from, wire.to]) {
                  const [cid, term] = end.split(':');
                  const kind = compIds.get(cid ?? '');
                  if (!kind) {
                    errors.push(issue(wp, 'missing-endpoint', 'sim.error.missingEntity'));
                    continue;
                  }
                  const validTerm =
                    kind === 'ground'
                      ? term === 'gnd'
                      : kind === 'battery' || kind === 'acSource'
                        ? term === 'pos' || term === 'neg'
                        : term === 'a' || term === 'b';
                  if (!validTerm) {
                    errors.push(issue(wp, 'invalid-value', 'sim.error.invalidDocument'));
                  }
                }
              });
            } else {
              errors.push(
                issue('electricity.circuit.wires', 'invalid-array', 'sim.error.invalidDocument'),
              );
            }
          }
        }
      }
      if (e.fields !== undefined) {
        if (!isRecord(e.fields)) {
          errors.push(issue('electricity.fields', 'invalid-object', 'sim.error.invalidDocument'));
        } else {
          validateSources(e.fields.sources, 'electricity.fields.sources');
          if (e.fields.probe !== undefined) {
            if (
              !isRecord(e.fields.probe) ||
              !finiteNumber(e.fields.probe.xM) ||
              !finiteNumber(e.fields.probe.yM)
            ) {
              errors.push(
                issue('electricity.fields.probe', 'invalid-object', 'sim.error.invalidDocument'),
              );
            }
          }
          if (e.fields.testChargeC !== undefined && !finiteNumber(e.fields.testChargeC)) {
            errors.push(
              issue('electricity.fields.testChargeC', 'non-finite', 'sim.error.nonFiniteParam'),
            );
          }
        }
      }
      if (e.magnet !== undefined) {
        if (!isRecord(e.magnet)) {
          errors.push(issue('electricity.magnet', 'invalid-object', 'sim.error.invalidDocument'));
        } else {
          if (e.magnet.sources !== undefined) {
            validateSources(e.magnet.sources, 'electricity.magnet.sources');
          }
          if (e.magnet.lorentz !== undefined) {
            const l = e.magnet.lorentz;
            if (
              !isRecord(l) ||
              (l.particle !== 'proton' && l.particle !== 'electron') ||
              !finiteNumber(l.speedMps) ||
              l.speedMps <= 0 ||
              (l.angleDeg !== undefined && !finiteNumber(l.angleDeg)) ||
              (l.electricField !== undefined && !isFiniteVec3(l.electricField)) ||
              (l.magneticField !== undefined && !isFiniteVec3(l.magneticField))
            ) {
              errors.push(
                issue('electricity.magnet.lorentz', 'invalid-value', 'sim.error.invalidDocument'),
              );
            }
          }
          if (e.magnet.hall !== undefined) {
            const h = e.magnet.hall;
            if (
              !isRecord(h) ||
              !finiteNumber(h.currentA) ||
              !finiteNumber(h.magneticFieldT) ||
              !finiteNumber(h.density) ||
              h.density <= 0 ||
              !finiteNumber(h.thicknessM) ||
              h.thicknessM <= 0 ||
              (h.carrierSign !== undefined &&
                h.carrierSign !== 'negative' &&
                h.carrierSign !== 'positive')
            ) {
              errors.push(
                issue('electricity.magnet.hall', 'invalid-value', 'sim.error.invalidDocument'),
              );
            }
          }
        }
      }
      if (e.induction !== undefined) {
        const ind = e.induction;
        if (
          !isRecord(ind) ||
          (ind.kind !== 'coil' && ind.kind !== 'transformer') ||
          (ind.sourceType !== undefined && ind.sourceType !== 'ac' && ind.sourceType !== 'dc') ||
          (ind.circuitOpen !== undefined && typeof ind.circuitOpen !== 'boolean') ||
          (ind.lossy !== undefined && typeof ind.lossy !== 'boolean')
        ) {
          errors.push(issue('electricity.induction', 'invalid-value', 'sim.error.invalidDocument'));
        } else {
          for (const key of [
            'turns',
            'areaM2',
            'magnetMomentAm2',
            'speedMps',
            'magnetOffsetM',
            'loadOhm',
            'primaryTurns',
            'secondaryTurns',
            'primaryVoltageV',
            'primaryResistanceOhm',
            'secondaryResistanceOhm',
            'coreLossW',
            'frequencyHz',
          ] as const) {
            const v = ind[key];
            if (v !== undefined && (!finiteNumber(v) || (v as number) < 0)) {
              errors.push(
                issue(`electricity.induction.${key}`, 'out-of-range', 'sim.error.invalidDocument'),
              );
            }
          }
        }
      }
      if (e.machine !== undefined) {
        const m = e.machine;
        if (!isRecord(m) || (m.kind !== 'motor' && m.kind !== 'generator')) {
          errors.push(issue('electricity.machine', 'invalid-value', 'sim.error.invalidDocument'));
        } else {
          for (const key of [
            'voltageV',
            'driveSpeed',
            'loadTorque',
            'loadResistanceOhm',
            'ke',
            'kt',
            'armatureResistance',
            'inertiaKgM2',
            'damping',
          ] as const) {
            const v = m[key];
            if (
              v !== undefined &&
              (!finiteNumber(v) ||
                ((key === 'armatureResistance' || key === 'inertiaKgM2') && (v as number) <= 0))
            ) {
              errors.push(
                issue(`electricity.machine.${key}`, 'out-of-range', 'sim.error.invalidDocument'),
              );
            }
          }
        }
      }
    }
  }

  if (raw.thermo !== undefined) {
    if (!isRecord(raw.thermo)) {
      errors.push(issue('thermo', 'invalid-object', 'sim.error.invalidDocument'));
    } else {
      const th = raw.thermo;
      if (!THERMO_MODES.includes(th.mode as never)) {
        errors.push(issue('thermo.mode', 'invalid-value', 'sim.error.invalidDocument'));
      }
      if (th.gas !== undefined) {
        if (!isRecord(th.gas)) {
          errors.push(issue('thermo.gas', 'invalid-object', 'sim.error.invalidDocument'));
        } else {
          const g = th.gas;
          if (g.species !== undefined && !GAS_SPECIES_IDS.includes(g.species as never)) {
            errors.push(issue('thermo.gas.species', 'invalid-value', 'sim.error.invalidDocument'));
          }
          for (const key of ['temperatureK', 'targetTemperatureK'] as const) {
            if (g[key] !== undefined && (!finiteNumber(g[key]) || (g[key] as number) <= 0)) {
              errors.push(issue(`thermo.gas.${key}`, 'out-of-range', 'sim.error.invalidDocument'));
            }
          }
          for (const key of ['particleCount', 'moles', 'volumeM3'] as const) {
            if (g[key] !== undefined && (!finiteNumber(g[key]) || (g[key] as number) <= 0)) {
              errors.push(issue(`thermo.gas.${key}`, 'out-of-range', 'sim.error.invalidDocument'));
            }
          }
          if (
            g.pistonMode !== undefined &&
            !['locked', 'free', 'driven'].includes(String(g.pistonMode))
          ) {
            errors.push(
              issue('thermo.gas.pistonMode', 'invalid-value', 'sim.error.invalidDocument'),
            );
          }
          if (
            g.wallMode !== undefined &&
            !['adiabatic', 'isothermal', 'heated'].includes(String(g.wallMode))
          ) {
            errors.push(issue('thermo.gas.wallMode', 'invalid-value', 'sim.error.invalidDocument'));
          }
        }
      }
      if (th.cycle !== undefined) {
        if (!isRecord(th.cycle) || !CYCLE_KINDS.includes(th.cycle.kind as never)) {
          errors.push(issue('thermo.cycle', 'invalid-value', 'sim.error.invalidDocument'));
        } else {
          for (const [k, v] of Object.entries(th.cycle)) {
            if (k !== 'kind' && v !== undefined && !finiteNumber(v)) {
              errors.push(issue(`thermo.cycle.${k}`, 'non-finite', 'sim.error.nonFiniteParam'));
            }
          }
        }
      }
      if (th.conduction !== undefined) {
        if (!isRecord(th.conduction)) {
          errors.push(issue('thermo.conduction', 'invalid-object', 'sim.error.invalidDocument'));
        } else if (
          th.conduction.material !== undefined &&
          !MATERIAL_IDS.includes(th.conduction.material as never)
        ) {
          errors.push(
            issue('thermo.conduction.material', 'invalid-value', 'sim.error.invalidDocument'),
          );
        }
      }
      if (th.radiation !== undefined && !isRecord(th.radiation)) {
        errors.push(issue('thermo.radiation', 'invalid-object', 'sim.error.invalidDocument'));
      }
      if (th.phase !== undefined && !isRecord(th.phase)) {
        errors.push(issue('thermo.phase', 'invalid-object', 'sim.error.invalidDocument'));
      }
    }
  }

  if (raw.relativity !== undefined) {
    if (!isRecord(raw.relativity)) {
      errors.push(issue('relativity', 'invalid-object', 'sim.error.invalidDocument'));
    } else {
      const rel = raw.relativity;
      if (!RQ_REL_TOPICS.includes(rel.topic as never)) {
        errors.push(issue('relativity.topic', 'invalid-value', 'sim.error.invalidDocument'));
      }
      for (const key of ['beta', 'probeBeta'] as const) {
        if (rel[key] !== undefined) {
          const v = rel[key];
          if (!finiteNumber(v) || Math.abs(v as number) >= 1) {
            errors.push(issue(`relativity.${key}`, 'out-of-range', 'sim.error.betaOutOfRange'));
          }
        }
      }
      for (const key of ['distanceLy', 'massKg', 'phase'] as const) {
        if (rel[key] !== undefined && (!finiteNumber(rel[key]) || (rel[key] as number) < 0)) {
          errors.push(issue(`relativity.${key}`, 'out-of-range', 'sim.error.invalidDocument'));
        }
      }
    }
  }

  if (raw.quantum !== undefined) {
    if (!isRecord(raw.quantum)) {
      errors.push(issue('quantum', 'invalid-object', 'sim.error.invalidDocument'));
    } else {
      const q = raw.quantum;
      if (!RQ_QUANTUM_TOPICS.includes(q.topic as never)) {
        errors.push(issue('quantum.topic', 'invalid-value', 'sim.error.invalidDocument'));
      }
      for (const key of [
        'slit',
        'box',
        'tunneling',
        'orbital',
        'balmer',
        'photoelectric',
        'uncertainty',
      ] as const) {
        if (q[key] !== undefined && !isRecord(q[key])) {
          errors.push(issue(`quantum.${key}`, 'invalid-object', 'sim.error.invalidDocument'));
        }
      }
      if (isRecord(q.photoelectric)) {
        const p = q.photoelectric;
        if (p.metal !== undefined && !RQ_METALS.includes(p.metal as never)) {
          errors.push(
            issue('quantum.photoelectric.metal', 'invalid-value', 'sim.error.invalidDocument'),
          );
        }
        if (
          p.lambdaNm !== undefined &&
          (!finiteNumber(p.lambdaNm) || (p.lambdaNm as number) <= 0)
        ) {
          errors.push(
            issue('quantum.photoelectric.lambdaNm', 'out-of-range', 'sim.error.invalidDocument'),
          );
        }
      }
      if (isRecord(q.orbital)) {
        const o = q.orbital;
        if (
          o.n !== undefined &&
          (!finiteNumber(o.n) || (o.n as number) < 1 || (o.n as number) > 2)
        ) {
          // allow 1..3 only; allow rule below
        }
        const n = typeof o.n === 'number' ? o.n : 2;
        const l = typeof o.l === 'number' ? o.l : 1;
        const m = typeof o.m === 'number' ? o.m : 0;
        if (
          !Number.isInteger(n) ||
          !Number.isInteger(l) ||
          !Number.isInteger(m) ||
          n < 1 ||
          n > 3 ||
          l < 0 ||
          l >= n ||
          Math.abs(m) > l ||
          l > 2
        ) {
          errors.push(issue('quantum.orbital', 'out-of-range', 'sim.error.invalidDocument'));
        }
      }
      if (isRecord(q.box)) {
        const b = q.box;
        if (
          b.lengthNm !== undefined &&
          (!finiteNumber(b.lengthNm) || (b.lengthNm as number) <= 0)
        ) {
          errors.push(issue('quantum.box.lengthNm', 'out-of-range', 'sim.error.invalidDocument'));
        }
        if (
          b.n !== undefined &&
          (!finiteNumber(b.n) || (b.n as number) < 1 || (b.n as number) > 8)
        ) {
          errors.push(issue('quantum.box.n', 'out-of-range', 'sim.error.invalidDocument'));
        }
      }
      if (isRecord(q.tunneling)) {
        const t = q.tunneling;
        for (const key of ['energyEv', 'barrierEv', 'widthNm'] as const) {
          if (t[key] !== undefined && (!finiteNumber(t[key]) || (t[key] as number) <= 0)) {
            errors.push(
              issue(`quantum.tunneling.${key}`, 'out-of-range', 'sim.error.invalidDocument'),
            );
          }
        }
      }
      if (isRecord(q.slit)) {
        const s = q.slit;
        for (const key of ['lambdaNm', 'dMm', 'Lm', 'slitWidthUm', 'speedHz'] as const) {
          if (s[key] !== undefined && (!finiteNumber(s[key]) || (s[key] as number) <= 0)) {
            errors.push(issue(`quantum.slit.${key}`, 'out-of-range', 'sim.error.invalidDocument'));
          }
        }
        if (
          s.visibility !== undefined &&
          (!finiteNumber(s.visibility) ||
            (s.visibility as number) < 0 ||
            (s.visibility as number) > 1)
        ) {
          errors.push(
            issue('quantum.slit.visibility', 'out-of-range', 'sim.error.invalidDocument'),
          );
        }
      }
      if (isRecord(q.uncertainty)) {
        const u = q.uncertainty;
        if (
          u.sigmaXPm !== undefined &&
          (!finiteNumber(u.sigmaXPm) || (u.sigmaXPm as number) <= 0)
        ) {
          errors.push(
            issue('quantum.uncertainty.sigmaXPm', 'out-of-range', 'sim.error.invalidDocument'),
          );
        }
      }
      if (isRecord(q.balmer)) {
        const b = q.balmer;
        const nu = typeof b.nUpper === 'number' ? b.nUpper : null;
        const nl = typeof b.nLower === 'number' ? b.nLower : null;
        if (nu !== null && (!Number.isInteger(nu) || nu < 2 || nu > 12)) {
          errors.push(issue('quantum.balmer.nUpper', 'out-of-range', 'sim.error.invalidDocument'));
        }
        if (nl !== null && (!Number.isInteger(nl) || nl < 1 || nl > 10)) {
          errors.push(issue('quantum.balmer.nLower', 'out-of-range', 'sim.error.invalidDocument'));
        }
      }
    }
  }

  if (raw.rqContent !== undefined) {
    if (!isRecord(raw.rqContent)) {
      errors.push(issue('rqContent', 'invalid-object', 'sim.error.invalidDocument'));
    } else {
      for (const key of ['goal', 'setup', 'expected', 'law', 'limits', 'solution'] as const) {
        if (!isRecord(raw.rqContent[key])) {
          errors.push(issue(`rqContent.${key}`, 'invalid-object', 'sim.error.invalidDocument'));
        }
      }
      if (!Array.isArray(raw.rqContent.hints) || raw.rqContent.hints.length !== 3) {
        errors.push(issue('rqContent.hints', 'invalid-value', 'sim.error.invalidDocument'));
      }
      if (!isRecord(raw.rqContent.modelCard)) {
        errors.push(issue('rqContent.modelCard', 'invalid-object', 'sim.error.invalidDocument'));
      }
    }
  }

  if (Array.isArray(raw.groups)) {
    raw.groups.forEach((group, index) => {
      const path = `groups[${index}]`;
      if (
        !isRecord(group) ||
        typeof group.id !== 'string' ||
        typeof group.name !== 'string' ||
        !Array.isArray(group.memberIds)
      ) {
        errors.push(issue(path, 'invalid-object', 'sim.error.invalidDocument'));
        return;
      }
      for (const memberId of group.memberIds) {
        if (typeof memberId !== 'string' || !entityIds.has(memberId)) {
          errors.push(issue(`${path}.memberIds`, 'missing-entity', 'sim.error.missingEntity'));
        }
      }
    });
  }
  if (Array.isArray(raw.logic)) {
    // Wave sources and optics components are logic-bindable targets too.
    if (isRecord(raw.wave)) {
      const tank = raw.wave.tank;
      if (isRecord(tank) && Array.isArray(tank.sources)) {
        for (const src of tank.sources) {
          if (isRecord(src) && typeof src.id === 'string') entityIds.add(src.id);
        }
      }
      const optics = raw.wave.optics;
      if (isRecord(optics) && Array.isArray(optics.components)) {
        for (const comp of optics.components) {
          if (isRecord(comp) && typeof comp.id === 'string') entityIds.add(comp.id);
        }
      }
    }
    const nodeIds = new Set<string>();
    raw.logic.forEach((node, index) => {
      const path = `logic[${index}]`;
      if (
        !isRecord(node) ||
        typeof node.id !== 'string' ||
        typeof node.kind !== 'string' ||
        !isRecord(node.params) ||
        !Array.isArray(node.position) ||
        node.position.length !== 2 ||
        !node.position.every((value) => finiteNumber(value))
      ) {
        errors.push(issue(path, 'invalid-object', 'sim.error.invalidDocument'));
        return;
      }
      if (nodeIds.has(node.id))
        errors.push(issue(`${path}.id`, 'duplicate-id', 'sim.error.duplicateId'));
      nodeIds.add(node.id);
      if (node.boundObjectId !== undefined) {
        if (typeof node.boundObjectId !== 'string') {
          errors.push(issue(`${path}.boundObjectId`, 'invalid-value', 'sim.error.invalidDocument'));
        } else if (!entityIds.has(node.boundObjectId)) {
          warnings.push(
            issue(`${path}.boundObjectId`, 'dangling-logic', 'sandbox.warning.danglingLogic'),
          );
        }
      }
    });
    if (Array.isArray(raw.wires)) {
      raw.wires.forEach((wire, index) => {
        const path = `wires[${index}]`;
        if (
          !isRecord(wire) ||
          typeof wire.id !== 'string' ||
          !isRecord(wire.from) ||
          !isRecord(wire.to)
        ) {
          errors.push(issue(path, 'invalid-object', 'sim.error.invalidDocument'));
          return;
        }
        const from = wire.from as Record<string, unknown>;
        const to = wire.to as Record<string, unknown>;
        if (
          typeof from.nodeId !== 'string' ||
          typeof to.nodeId !== 'string' ||
          !nodeIds.has(from.nodeId) ||
          !nodeIds.has(to.nodeId)
        ) {
          errors.push(issue(path, 'missing-endpoint', 'sim.error.missingEntity'));
        }
      });
    }
  }

  if (errors.length > 0 || !environment || !camera) {
    return { valid: false, errors, warnings, doc: null, inertEntityIds };
  }

  const doc = raw as unknown as SceneDocument;
  return { valid: true, errors, warnings, doc, inertEntityIds };
}
