import { SIM_CONFIG } from '../config/sim';
import {
  isFiniteVec3,
  type CameraIR,
  type ConstraintIR,
  type EnvironmentIR,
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
  } else {
    warnings.push(issue(path, 'unknown-kind', 'sim.warning.unknownEntityKind'));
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
  if (raw.schemaVersion !== 1) {
    errors.push(issue('schemaVersion', 'unsupported-version', 'sim.error.unsupportedVersion'));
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
        SIM_CONFIG.ranges.speed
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
      if (typeof entity.kind === 'string') {
        validateParams(`${path}`, entity.kind, entity.params, errors, warnings);
        if (entity.kind !== 'projectile' && entity.kind !== 'spring-mass') {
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
      if (!entityIds.has(constraint.a) || !entityIds.has(constraint.b)) {
        errors.push(issue(path, 'missing-endpoint', 'sim.error.constraintEndpoint'));
        return;
      }
      if (!isRecord(constraint.params)) {
        errors.push(issue(`${path}.params`, 'invalid-object', 'sim.error.invalidParams'));
        return;
      }
      constraints.push(constraint as unknown as ConstraintIR);
    });
  }

  const probes: ProbeIR[] = [];
  if (!Array.isArray(raw.probes)) {
    errors.push(issue('probes', 'invalid-array', 'sim.error.invalidProbes'));
  } else {
    raw.probes.forEach((probe, index) => {
      const path = `probes[${index}]`;
      if (!isRecord(probe) || typeof probe.id !== 'string' || typeof probe.entityId !== 'string') {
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

  if (errors.length > 0 || !environment || !camera) {
    return { valid: false, errors, warnings, doc: null, inertEntityIds };
  }

  const doc = raw as unknown as SceneDocument;
  return { valid: true, errors, warnings, doc, inertEntityIds };
}
