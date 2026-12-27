import { MATERIAL_PRESETS } from '../../config/mechanics';
import { MECHANICS_CONFIG } from '../../config/mechanics';
import type {
  ExperimentMeasurements,
  ExperimentParams,
  ExperimentTracker,
  MeasurementUpdateInput,
} from './types';
import type { SceneDocument } from '../../sim/ir';

type Vec3 = readonly [number, number, number];
type Quat = readonly [number, number, number, number];

function num(params: ExperimentParams, key: string, fallback: number): number {
  const value = params[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function str(params: ExperimentParams, key: string, fallback: string): string {
  const value = params[key];
  return typeof value === 'string' ? value : fallback;
}

function materialPreset(value: string) {
  if (
    value === 'ice' ||
    value === 'steel' ||
    value === 'rubber' ||
    value === 'glass' ||
    value === 'foam'
  ) {
    return MATERIAL_PRESETS[value];
  }
  return MATERIAL_PRESETS.wood;
}

function rotateLocal(offset: Vec3, q: Quat): Vec3 {
  const [vx, vy, vz] = offset;
  const [qx, qy, qz, qw] = q;
  const tx = 2 * (qy * vz - qz * vy);
  const ty = 2 * (qz * vx - qx * vz);
  const tz = 2 * (qx * vy - qy * vx);
  return [
    vx + qw * tx + (qy * tz - qz * ty),
    vy + qw * ty + (qz * tx - qx * tz),
    vz + qw * tz + (qx * ty - qy * tx),
  ];
}

function posOf(input: MeasurementUpdateInput, id: string): Vec3 {
  return input.transforms.get(id)?.position ?? [0, 0, 0];
}

function quatOf(input: MeasurementUpdateInput, id: string): Quat {
  return input.transforms.get(id)?.quaternion ?? [0, 0, 0, 1];
}

function velOf(input: MeasurementUpdateInput, id: string): Vec3 {
  return input.velocities.get(id) ?? [0, 0, 0];
}

function measureOf(
  values: Record<string, number>,
  hasData: boolean,
  progressNote?: ExperimentMeasurements['progressNote'],
): ExperimentMeasurements {
  return {
    values: { ...values },
    hasData,
    ...(progressNote ? { progressNote } : {}),
  };
}

export function createExperimentTracker(
  experimentId: string,
  params: ExperimentParams,
  doc: SceneDocument,
): ExperimentTracker {
  let current: ExperimentMeasurements = measureOf({}, false, 'settling');
  let time = 0;

  const reset = () => {
    time = 0;
    current = measureOf({}, false, 'settling');
  };

  const updateProjectile = (input: MeasurementUpdateInput) => {
    const ball = doc.entities.find((entity) => entity.id === 'ball');
    const startX = ball?.position[0] ?? 0;
    const startY = ball?.position[1] ?? 0.2;
    const radius = (ball?.appearance.size[0] ?? 0.4) / 2;
    const p = posOf(input, 'ball');
    const v = velOf(input, 'ball');
    const state = (current.values as Record<string, number>) ?? {};
    const apex = Math.max(state.apex ?? 0, p[1] - startY);
    const values: Record<string, number> = { ...state, apex };
    let hasData = current.hasData;
    if (input.time > 0.1 && p[1] <= radius + 0.025 && v[1] <= 0.2) {
      values.range = p[0] - startX;
      values.flightTime = input.time;
      hasData = true;
    }
    current = measureOf(values, hasData, hasData ? 'done' : 'measuring');
  };

  const updateBounce = (input: MeasurementUpdateInput) => {
    const entity = doc.entities.find((item) => item.id === 'ball');
    const radius = (entity?.appearance.size[0] ?? 0.4) / 2;
    const dropHeight = num(params, 'dropHeight', 2);
    const p = posOf(input, 'ball');
    const v = velOf(input, 'ball');
    const state = (current.values as Record<string, number>) ?? {};
    const values: Record<string, number> = { ...state };
    let bounced = (state.bounced ?? 0) === 1;
    let apexDone = (state.apexDone ?? 0) === 1;
    let postVy = state.postVy ?? 0;
    let maxBounce = state.bounceHeight ?? 0;
    const prevVy = state.prevVy ?? 0;
    if (!bounced && input.time > 0.05 && prevVy < -0.2 && v[1] > 0.2) {
      bounced = true;
      values.bounced = 1;
    }
    if (bounced && !apexDone) {
      maxBounce = Math.max(maxBounce, p[1] - radius);
      values.bounceHeight = maxBounce;
      if (postVy > 0.01 && v[1] <= 0 && maxBounce > 0.002) {
        apexDone = true;
        values.apexDone = 1;
        const restitution = Math.sqrt(maxBounce / Math.max(0.01, dropHeight));
        values.restitution = restitution;
      }
    }
    values.prevVy = v[1];
    if (bounced) {
      postVy = v[1];
      values.postVy = postVy;
    }
    current = measureOf(values, apexDone, apexDone ? 'done' : 'measuring');
  };

  const updateIncline = (input: MeasurementUpdateInput) => {
    const angleDeg = num(params, 'angleDeg', 40);
    const angle = (angleDeg * Math.PI) / 180;
    const preset = materialPreset(str(params, 'material', 'wood'));
    const v = velOf(input, 'block');
    const along = v[0] * Math.cos(angle) - v[1] * Math.sin(angle);
    const state = (current.values as Record<string, number>) ?? {};
    let startTime = state.startTime ?? 0;
    let startSpeed = state.startSpeed ?? 0;
    const values: Record<string, number> = { ...state };
    if (startTime === 0 && along > 0.35) {
      startTime = input.time;
      startSpeed = along;
      values.startTime = startTime;
      values.startSpeed = startSpeed;
    }
    if (
      startTime > 0 &&
      current.values.slipAngleDeg === undefined &&
      input.time - startTime >= 0.35
    ) {
      const accel = (along - startSpeed) / Math.max(0.001, input.time - startTime);
      const muEffective = Math.tan(angle) - accel / (9.81 * Math.cos(angle));
      const slipAngleDeg = (Math.atan(Math.max(0.001, muEffective)) * 180) / Math.PI;
      values.accel = accel;
      values.slipAngleDeg = slipAngleDeg;
      void preset;
    }
    const done = values.slipAngleDeg !== undefined;
    current = measureOf(values, done, done ? 'done' : 'measuring');
  };

  const updateCollision = (input: MeasurementUpdateInput) => {
    const pA = posOf(input, 'ball-a');
    const pB = posOf(input, 'ball-b');
    const vA = velOf(input, 'ball-a');
    const vB = velOf(input, 'ball-b');
    const state = (current.values as Record<string, number>) ?? {};
    const distance = Math.hypot(pA[0] - pB[0], pA[1] - pB[1], pA[2] - pB[2]);
    const values: Record<string, number> = { ...state };
    if (state.contactTime === undefined) {
      values.momentumBefore = state.momentumBefore ?? vA[0] + vB[0];
      values.keBefore = state.keBefore ?? 0.5 * (vA[0] * vA[0] + vB[0] * vB[0]);
      const touchedByEvent = input.events.contacts.some(
        (contact) =>
          (contact.a === 'ball-a' && contact.b === 'ball-b') ||
          (contact.a === 'ball-b' && contact.b === 'ball-a'),
      );
      if (distance <= 0.505 || touchedByEvent) {
        values.contactTime = input.time;
      }
    } else if (!current.hasData && input.time - (state.contactTime ?? 0) >= 0.35) {
      values.vAAfter = vA[0];
      values.vBAfter = vB[0];
      values.momentumAfter = vA[0] + vB[0];
      values.keAfter = 0.5 * (vA[0] * vA[0] + vB[0] * vB[0]);
      values.keLoss = Math.max(0, (values.keBefore ?? 0) - values.keAfter);
    }
    const done = values.vBAfter !== undefined;
    current = measureOf(values, done, done ? 'done' : 'measuring');
  };

  const updatePendulum = (input: MeasurementUpdateInput) => {
    const pivot = doc.entities.find((item) => item.id === 'pivot');
    const pivotX = pivot?.position[0] ?? 0;
    const p = posOf(input, 'bob');
    const relX = p[0] - pivotX;
    const state = (current.values as Record<string, number>) ?? {};
    const values: Record<string, number> = { ...state };
    const prevRelX = state.prevRelX ?? relX;
    const crossingCount = state.crossingCount ?? 0;
    let firstCross = state.firstCross ?? 0;
    let period = state.period;
    if (input.time > 0.05 && prevRelX > 0 && relX <= 0) {
      if (crossingCount === 0) {
        firstCross = input.time;
        values.firstCross = firstCross;
      } else if (period === undefined) {
        period = (input.time - firstCross) / crossingCount;
        values.period = period;
      }
      values.crossingCount = crossingCount + 1;
    }
    values.prevRelX = relX;
    current = measureOf(values, period !== undefined, period !== undefined ? 'done' : 'measuring');
  };

  const updateSpring = (input: MeasurementUpdateInput) => {
    const anchor = doc.entities.find((item) => item.id === 'anchor');
    const constraint = doc.constraints.find((item) => item.id === 'spring');
    const equilibriumX = (anchor?.position[0] ?? 0) + (constraint?.restLength ?? 1);
    const p = posOf(input, 'mass');
    const relX = p[0] - equilibriumX;
    const state = (current.values as Record<string, number>) ?? {};
    const values: Record<string, number> = { ...state };
    const prevRelX = state.prevRelX ?? relX;
    const crossingCount = state.crossingCount ?? 0;
    let firstCross = state.firstCross ?? 0;
    let period = state.period;
    if (input.time > 0.02 && prevRelX > 0 && relX <= 0) {
      if (crossingCount === 0) {
        firstCross = input.time;
        values.firstCross = firstCross;
      } else if (period === undefined) {
        period = (input.time - firstCross) / crossingCount;
        values.period = period;
      }
      values.crossingCount = crossingCount + 1;
    }
    values.prevRelX = relX;
    current = measureOf(values, period !== undefined, period !== undefined ? 'done' : 'measuring');
  };

  const updateTorque = (input: MeasurementUpdateInput) => {
    const massMap = new Map(
      (input.diagnostics?.bodies ?? []).map((body) => [body.entityId, body.mass]),
    );
    const pA = posOf(input, 'mass-a');
    const pB = posOf(input, 'mass-b');
    const pivot = doc.entities.find((item) => item.id === 'fulcrum');
    const pivotX = pivot?.position[0] ?? 0;
    const massA = massMap.get('mass-a') ?? num(params, 'm1', 2);
    const massB = massMap.get('mass-b') ?? num(params, 'm2', 1);
    const tauLeft = massA * 9.81 * Math.abs(pA[0] - pivotX);
    const tauRight = massB * 9.81 * Math.abs(pB[0] - pivotX);
    const values = {
      tauLeft,
      tauRight,
      netTorque: tauLeft - tauRight,
    };
    const hasData = input.time >= 0.35;
    current = measureOf(values, hasData, hasData ? 'done' : 'measuring');
  };

  const updateCom = (input: MeasurementUpdateInput) => {
    const compound = doc.entities.find((item) => item.id === 'compound');
    const bodyPos = posOf(input, 'compound');
    const q = quatOf(input, 'compound');
    const colliders = compound?.colliders ?? [];
    let totalVolume = 0;
    let x = 0;
    let y = 0;
    for (const collider of colliders) {
      const volume = collider.size[0] * collider.size[1] * collider.size[2];
      const worldOffset = rotateLocal(collider.offset ?? [0, 0, 0], q);
      totalVolume += volume;
      x += volume * (bodyPos[0] + worldOffset[0]);
      y += volume * (bodyPos[1] + worldOffset[1]);
    }
    if (totalVolume === 0) {
      totalVolume = 1;
    }
    const comX = x / totalVolume;
    const comY = y / totalVolume;
    const tiltRad = 2 * Math.atan2(q[2], q[3] ?? 1);
    const tiltDeg = Math.abs((tiltRad * 180) / Math.PI);
    const values = { comX, comY, tiltDeg };
    const hasData = input.time >= 0.4;
    current = measureOf(values, hasData, hasData ? 'done' : 'measuring');
  };

  const updateFriction = (input: MeasurementUpdateInput) => {
    const block = doc.entities.find((item) => item.id === 'block');
    const startX = block?.position[0] ?? 0;
    const p = posOf(input, 'block');
    const v = velOf(input, 'block');
    const speed = Math.hypot(v[0], v[1], v[2]);
    const state = (current.values as Record<string, number>) ?? {};
    let stopTimer = state.stopTimer ?? 0;
    const values: Record<string, number> = { ...state };
    if (!current.hasData) {
      if (speed < 0.025) {
        stopTimer += input.dt;
      } else {
        stopTimer = 0;
      }
      values.stopTimer = stopTimer;
      if (stopTimer >= 0.25) {
        values.stopDistance = p[0] - startX;
        values.stopTime = input.time;
      }
    }
    const done = values.stopDistance !== undefined;
    current = measureOf(values, done, done ? 'done' : 'measuring');
  };

  const updateAtwood = (input: MeasurementUpdateInput) => {
    const massB = doc.entities.find((item) => item.id === 'mass-b');
    const mass = massB?.params.mass ?? 2;
    const total = mass + (doc.entities.find((item) => item.id === 'mass-a')?.params.mass ?? 1);
    void total;
    const v = velOf(input, 'mass-b');
    const state = (current.values as Record<string, number>) ?? {};
    const values: Record<string, number> = { ...state };
    let startTime = state.startTime ?? 0;
    let startVy = state.startVy ?? 0;
    if (startTime === 0 && v[1] < -0.05) {
      startTime = input.time;
      startVy = v[1];
      values.startTime = startTime;
      values.startVy = startVy;
    }
    let hasData = current.hasData;
    if (startTime > 0 && input.time - startTime >= 0.5) {
      values.accel = -(v[1] - startVy) / (input.time - startTime);
      hasData = true;
    }
    current = measureOf(values, hasData, hasData ? 'done' : 'measuring');
  };

  const updateBallistic = (input: MeasurementUpdateInput) => {
    const pBullet = posOf(input, 'bullet');
    const pTarget = posOf(input, 'target');
    const vTarget = velOf(input, 'target');
    const state = (current.values as Record<string, number>) ?? {};
    const values: Record<string, number> = { ...state };
    const distance = Math.hypot(
      pBullet[0] - pTarget[0],
      pBullet[1] - pTarget[1],
      pBullet[2] - pTarget[2],
    );
    const touchedByEvent = input.events.contacts.some(
      (contact) =>
        (contact.a === 'bullet' && contact.b === 'target') ||
        (contact.a === 'target' && contact.b === 'bullet'),
    );
    let contactTime = state.contactTime ?? 0;
    if (contactTime === 0 && (distance <= 0.55 || touchedByEvent)) {
      contactTime = input.time;
      values.contactTime = contactTime;
    }
    let hasData = current.hasData;
    if (contactTime > 0 && input.time - contactTime <= 0.18) {
      const speed = Math.hypot(vTarget[0], vTarget[1], vTarget[2]);
      const peak = Math.max(state.peakTargetSpeed ?? 0, speed);
      values.peakTargetSpeed = peak;
      values.targetSpeed = peak;
      if (input.time - contactTime >= 0.08 && peak > 0.01) {
        hasData = true;
      }
    }
    current = measureOf(values, hasData, hasData ? 'done' : 'measuring');
  };

  const updateRotational = (input: MeasurementUpdateInput) => {
    const q = quatOf(input, 'bar');
    const axis = rotateLocal([1, 0, 0], q);
    const theta = Math.atan2(axis[0], -axis[1]);
    const state = (current.values as Record<string, number>) ?? {};
    const values: Record<string, number> = { ...state };
    const prevTheta = state.prevTheta ?? theta;
    const crossingCount = state.crossingCount ?? 0;
    let firstCross = state.firstCross ?? 0;
    let period = state.period;
    if (input.time > 0.05 && prevTheta > 0 && theta <= 0) {
      if (crossingCount === 0) {
        firstCross = input.time;
        values.firstCross = firstCross;
      } else if (period === undefined) {
        period = (input.time - firstCross) / crossingCount;
        values.period = period;
      }
      values.crossingCount = crossingCount + 1;
    }
    values.prevTheta = theta;
    current = measureOf(values, period !== undefined, period !== undefined ? 'done' : 'measuring');
  };

  const updateAngularMomentum = (input: MeasurementUpdateInput) => {
    const masses = new Map(doc.entities.map((entity) => [entity.id, entity.params.mass ?? 1]));
    let lz = 0;
    for (const id of ['ball-a', 'ball-b']) {
      const p = posOf(input, id);
      const v = velOf(input, id);
      const m = masses.get(id) ?? 1;
      lz += m * (p[0] * v[1] - p[1] * v[0]);
    }
    const values: Record<string, number> = { angularMomentum: lz };
    const hasData = input.time >= 0.6;
    current = measureOf(values, hasData, hasData ? 'done' : 'measuring');
  };

  const updateDamped = (input: MeasurementUpdateInput) => {
    const anchor = doc.entities.find((item) => item.id === 'anchor');
    const constraint = doc.constraints.find((item) => item.id === 'spring');
    const equilibriumX = (anchor?.position[0] ?? 0) + (constraint?.restLength ?? 1);
    const p = posOf(input, 'mass');
    const relX = p[0] - equilibriumX;
    const stiffness = num(params, 'stiffness', 60);
    const damping = num(params, 'damping', 4);
    const mass = num(params, 'mass', 1);
    const zeta = damping / (2 * Math.sqrt(Math.max(1e-9, mass * stiffness)));
    const state = (current.values as Record<string, number>) ?? {};
    const values: Record<string, number> = { ...state, zeta };
    const prevRelX = state.prevRelX ?? relX;
    const crossingCount = state.crossingCount ?? 0;
    let firstCross = state.firstCross ?? 0;
    let period = state.period;
    if (input.time > 0.02 && prevRelX > 0 && relX <= 0) {
      if (crossingCount === 0) {
        firstCross = input.time;
        values.firstCross = firstCross;
      } else if (period === undefined) {
        period = (input.time - firstCross) / crossingCount;
        values.period = period;
      }
      values.crossingCount = crossingCount + 1;
    }
    values.prevRelX = relX;
    let hasData = period !== undefined;
    if (period === undefined && zeta >= 1 && input.time >= 1.5 && Math.abs(relX) < 0.05) {
      values.period = 0;
      hasData = true;
    }
    current = measureOf(values, hasData, hasData ? 'done' : 'measuring');
  };

  const updateDoublePendulum = (input: MeasurementUpdateInput) => {
    const g = Math.abs(doc.environment.gravity[1]);
    const masses = new Map(doc.entities.map((entity) => [entity.id, entity.params.mass ?? 0.5]));
    let total = 0;
    for (const id of ['bob-a', 'bob-b']) {
      const p = posOf(input, id);
      const v = velOf(input, id);
      const m = masses.get(id) ?? 0.5;
      total += 0.5 * m * (v[0] * v[0] + v[1] * v[1] + v[2] * v[2]) + m * g * p[1];
    }
    const values: Record<string, number> = { totalEnergy: total };
    const hasData = input.time >= 1.2;
    current = measureOf(values, hasData, hasData ? 'done' : 'measuring');
  };

  const updaters: Record<string, (input: MeasurementUpdateInput) => void> = {
    'projectile-range': updateProjectile,
    'bounce-restitution': updateBounce,
    'incline-slip': updateIncline,
    'elastic-collision': updateCollision,
    'inelastic-collision': updateCollision,
    'pendulum-period': updatePendulum,
    'spring-oscillator': updateSpring,
    'torque-balance': updateTorque,
    'center-of-mass': updateCom,
    'friction-stop': updateFriction,
    'atwood-machine': updateAtwood,
    'ballistic-pendulum': updateBallistic,
    'rotational-inertia': updateRotational,
    'angular-momentum': updateAngularMomentum,
    'damped-oscillator': updateDamped,
    'double-pendulum': updateDoublePendulum,
  };

  return {
    reset,
    update(input: MeasurementUpdateInput) {
      time = input.time;
      void time;
      updaters[experimentId]?.(input);
      return current;
    },
  };
}

export const TRACKER_TOLERANCE_NOTE = MECHANICS_CONFIG.experiments.minStepCheckTolerance;
