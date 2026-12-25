import { GRAVITY_CONFIG } from '../config/gravity';
import { orbitalElements } from '../sim/gravity/kepler';
import type { ElectricityDiagnostics } from '../sim/electricity/solver';
import type { FluidDiagnostics } from '../sim/fluids/solver';
import type { GravityDiagnostics } from '../sim/gravity/core';
import type { SceneDocument } from '../sim/ir';
import type { RqDiagnostics } from '../sim/quantum/solver';
import type { MechanicsDiagnostics } from '../sim/solvers';
import type { ThermoDiagnostics } from '../sim/thermo/solver';
import type { WaveDiagnostics } from '../sim/waves/solver';

export type Dimension = readonly [number, number, number, number, number];

export const DIMENSIONS = {
  dimensionless: [0, 0, 0, 0, 0] as Dimension,
  length: [1, 0, 0, 0, 0] as Dimension,
  time: [0, 1, 0, 0, 0] as Dimension,
  mass: [0, 0, 1, 0, 0] as Dimension,
  temperature: [0, 0, 0, 1, 0] as Dimension,
  current: [0, 0, 0, 0, 1] as Dimension,
  velocity: [1, -1, 0, 0, 0] as Dimension,
  acceleration: [1, -2, 0, 0, 0] as Dimension,
  force: [1, -2, 1, 0, 0] as Dimension,
  energy: [2, -2, 1, 0, 0] as Dimension,
  power: [2, -3, 1, 0, 0] as Dimension,
  pressure: [-1, -2, 1, 0, 0] as Dimension,
  momentum: [1, -1, 1, 0, 0] as Dimension,
  charge: [0, 1, 0, 0, 1] as Dimension,
  voltage: [2, -3, 1, 0, -1] as Dimension,
  angularVelocity: [0, -1, 0, 0, 0] as Dimension,
  frequency: [0, -1, 0, 0, 0] as Dimension,
  torque: [2, -2, 1, 0, 0] as Dimension,
} as const;

export interface ProbeContext {
  readonly doc: SceneDocument;
  readonly time: number;
  readonly dt: number;
  readonly stepIndex: number;
  readonly state: Float64Array;
  readonly prevState: Float64Array;
  readonly mechanics: MechanicsDiagnostics | null;
  readonly gravity: GravityDiagnostics | null;
  readonly fluid: FluidDiagnostics | null;
  readonly wave: WaveDiagnostics | null;
  readonly electricity: ElectricityDiagnostics | null;
  readonly thermo: ThermoDiagnostics | null;
  readonly rq: RqDiagnostics | null;
}

export type TargetKind = 'body' | 'orbit-body' | 'circuit' | 'system' | 'field' | 'fluid' | 'wave';

export interface QuantityDef {
  readonly id: string;
  readonly labelKey: string;
  readonly unit: string;
  readonly symbol: string;
  readonly dimension: Dimension;
  readonly targets: readonly TargetKind[];
  readonly rangeHint: readonly [number, number];
  readonly precision: number;
  readonly formulaKey: string;
  readonly extractor: (ctx: ProbeContext, targetId: string) => number | null;
}

function sortedEntities(doc: SceneDocument) {
  return [...doc.entities].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

function bodyBase(
  ctx: ProbeContext,
  targetId: string,
): { base: number; entity: SceneDocument['entities'][number] } | null {
  const entities = sortedEntities(ctx.doc);
  const idx = entities.findIndex((e) => e.id === targetId);
  if (idx < 0) return null;
  return { base: idx * 13, entity: entities[idx]! };
}

function bodyMass(ctx: ProbeContext, targetId: string, fallback = 1): number {
  const found = ctx.mechanics?.bodies.find((b) => b.entityId === targetId);
  if (found && Number.isFinite(found.mass)) return found.mass;
  const b = bodyBase(ctx, targetId);
  const mass = b?.entity.params.mass;
  return typeof mass === 'number' && Number.isFinite(mass) && mass > 0 ? mass : fallback;
}

function velAt(state: Float64Array, base: number): [number, number, number] {
  return [state[base + 7] ?? 0, state[base + 8] ?? 0, state[base + 9] ?? 0];
}

function posAt(state: Float64Array, base: number): [number, number, number] {
  return [state[base] ?? 0, state[base + 1] ?? 0, state[base + 2] ?? 0];
}

function quatAt(state: Float64Array, base: number): [number, number, number, number] {
  return [state[base + 3] ?? 0, state[base + 4] ?? 0, state[base + 5] ?? 0, state[base + 6] ?? 1];
}

function quatAngularSpeed(
  prev: Float64Array,
  curr: Float64Array,
  base: number,
  dt: number,
): number | null {
  const q0 = quatAt(prev, base);
  const q1 = quatAt(curr, base);
  const dot = Math.abs(q0[0] * q1[0] + q0[1] * q1[1] + q0[2] * q1[2] + q0[3] * q1[3]);
  const angle = 2 * Math.acos(Math.max(-1, Math.min(1, dot)));
  if (!(dt > 1e-9) || !Number.isFinite(angle)) return null;
  return angle / dt;
}

function accelMag(ctx: ProbeContext, targetId: string): number | null {
  const b = bodyBase(ctx, targetId);
  if (!b) return null;
  const v1 = velAt(ctx.state, b.base);
  const v0 = velAt(ctx.prevState, b.base);
  if (!(ctx.dt > 1e-9)) return 0;
  return Math.hypot(v1[0] - v0[0], v1[1] - v0[1], v1[2] - v0[2]) / ctx.dt;
}

function bodyQuantity(
  id: string,
  labelKey: string,
  unit: string,
  symbol: string,
  dimension: Dimension,
  rangeHint: readonly [number, number],
  precision: number,
  formulaKey: string,
  fn: (
    ctx: ProbeContext,
    base: number,
    entity: SceneDocument['entities'][number],
    targetId: string,
  ) => number | null,
  targets: readonly TargetKind[] = ['body', 'orbit-body'],
): QuantityDef {
  return {
    id,
    labelKey,
    unit,
    symbol,
    dimension,
    targets,
    rangeHint,
    precision,
    formulaKey,
    extractor: (ctx, targetId) => {
      const b = bodyBase(ctx, targetId);
      if (!b) return null;
      try {
        const v = fn(ctx, b.base, b.entity, targetId);
        return v !== null && Number.isFinite(v) ? v : null;
      } catch {
        return null;
      }
    },
  };
}

function circuitReading(ctx: ProbeContext, targetId: string) {
  return ctx.electricity?.circuit?.readings[targetId] ?? null;
}

function primaryRadius(
  ctx: ProbeContext,
  targetId: string,
): { r: number; v: number; mu: number } | null {
  const diag = ctx.gravity;
  if (!diag) return null;
  const body = diag.bodies.find((b) => b.id === targetId && b.alive);
  if (!body) return null;
  const others = diag.bodies.filter((b) => b.alive && b.id !== targetId);
  if (!others.length) return null;
  const primary = others.reduce((a, b) => (b.massKg > a.massKg ? b : a));
  const rx = body.position[0] - primary.position[0];
  const ry = body.position[1] - primary.position[1];
  const rz = body.position[2] - primary.position[2];
  const vx = body.velocity[0] - primary.velocity[0];
  const vy = body.velocity[1] - primary.velocity[1];
  const vz = body.velocity[2] - primary.velocity[2];
  const G = ctx.doc.gravity?.G ?? GRAVITY_CONFIG.G;
  return {
    r: Math.hypot(rx, ry, rz),
    v: Math.hypot(vx, vy, vz),
    mu: G * (primary.massKg + body.massKg),
  };
}

const bodyDimensions = DIMENSIONS;

export const QUANTITIES: readonly QuantityDef[] = [
  bodyQuantity(
    'body.x',
    'data.q.bodyX',
    'm',
    'x',
    bodyDimensions.length,
    [-100, 100],
    4,
    'data.f.bodyXYZ',
    (ctx, base) => posAt(ctx.state, base)[0],
  ),
  bodyQuantity(
    'body.y',
    'data.q.bodyY',
    'm',
    'y',
    bodyDimensions.length,
    [-100, 100],
    4,
    'data.f.bodyXYZ',
    (ctx, base) => posAt(ctx.state, base)[1],
  ),
  bodyQuantity(
    'body.z',
    'data.q.bodyZ',
    'm',
    'z',
    bodyDimensions.length,
    [-100, 100],
    4,
    'data.f.bodyXYZ',
    (ctx, base) => posAt(ctx.state, base)[2],
  ),
  bodyQuantity(
    'body.speed',
    'data.q.bodySpeed',
    'm/s',
    'v',
    DIMENSIONS.velocity,
    [0, 100],
    4,
    'data.f.bodySpeed',
    (ctx, base) => {
      const v = velAt(ctx.state, base);
      return Math.hypot(v[0], v[1], v[2]);
    },
  ),
  bodyQuantity(
    'body.vx',
    'data.q.bodyVx',
    'm/s',
    'vx',
    DIMENSIONS.velocity,
    [-100, 100],
    4,
    'data.f.bodyXYZ',
    (ctx, base) => velAt(ctx.state, base)[0],
  ),
  bodyQuantity(
    'body.vy',
    'data.q.bodyVy',
    'm/s',
    'vy',
    DIMENSIONS.velocity,
    [-100, 100],
    4,
    'data.f.bodyXYZ',
    (ctx, base) => velAt(ctx.state, base)[1],
  ),
  bodyQuantity(
    'body.vz',
    'data.q.bodyVz',
    'm/s',
    'vz',
    DIMENSIONS.velocity,
    [-100, 100],
    4,
    'data.f.bodyXYZ',
    (ctx, base) => velAt(ctx.state, base)[2],
  ),
  bodyQuantity(
    'body.accel',
    'data.q.bodyAccel',
    'm/s2',
    'a',
    DIMENSIONS.acceleration,
    [0, 100],
    4,
    'data.f.bodyAccel',
    (ctx, _base, _e, target) => accelMag(ctx, target),
  ),
  bodyQuantity(
    'body.ke',
    'data.q.bodyKe',
    'J',
    'KE',
    DIMENSIONS.energy,
    [0, 10000],
    4,
    'data.f.bodyKe',
    (ctx, base, _e, target) => {
      const v = velAt(ctx.state, base);
      const m = bodyMass(ctx, target);
      return 0.5 * m * (v[0] * v[0] + v[1] * v[1] + v[2] * v[2]);
    },
  ),
  bodyQuantity(
    'body.pe',
    'data.q.bodyPe',
    'J',
    'PE',
    DIMENSIONS.energy,
    [-10000, 10000],
    4,
    'data.f.bodyPe',
    (ctx, _base, entity) => {
      const g = ctx.doc.environment.gravity;
      const pos = posAt(ctx.state, _base);
      const m = bodyMass(ctx, entity.id);
      if (entity.kind === 'spring-mass') {
        const restX = entity.params.restX ?? 0;
        const k = entity.params.springK ?? 0;
        const dx = pos[0] - restX;
        return 0.5 * k * dx * dx;
      }
      return -m * (g[0] * pos[0] + g[1] * pos[1] + g[2] * pos[2]);
    },
  ),
  bodyQuantity(
    'body.total_energy',
    'data.q.bodyEnergy',
    'J',
    'E',
    DIMENSIONS.energy,
    [-10000, 10000],
    4,
    'data.f.bodyTotal',
    (ctx, base, entity, target) => {
      const v = velAt(ctx.state, base);
      const m = bodyMass(ctx, target);
      const ke = 0.5 * m * (v[0] * v[0] + v[1] * v[1] + v[2] * v[2]);
      const g = ctx.doc.environment.gravity;
      const pos = posAt(ctx.state, base);
      if (entity.kind === 'spring-mass') {
        const dx = pos[0] - (entity.params.restX ?? 0);
        const k = entity.params.springK ?? 0;
        return ke + 0.5 * k * dx * dx;
      }
      return ke - m * (g[0] * pos[0] + g[1] * pos[1] + g[2] * pos[2]);
    },
  ),
  bodyQuantity(
    'body.px',
    'data.q.bodyPx',
    'kg*m/s',
    'p_x',
    DIMENSIONS.momentum,
    [-1000, 1000],
    4,
    'data.f.bodyMomentum',
    (ctx, base, _e, target) => bodyMass(ctx, target) * velAt(ctx.state, base)[0],
  ),
  bodyQuantity(
    'body.py',
    'data.q.bodyPy',
    'kg*m/s',
    'p_y',
    DIMENSIONS.momentum,
    [-1000, 1000],
    4,
    'data.f.bodyMomentum',
    (ctx, base, _e, target) => bodyMass(ctx, target) * velAt(ctx.state, base)[1],
  ),
  bodyQuantity(
    'body.pz',
    'data.q.bodyPz',
    'kg*m/s',
    'p_z',
    DIMENSIONS.momentum,
    [-1000, 1000],
    4,
    'data.f.bodyMomentum',
    (ctx, base, _e, target) => bodyMass(ctx, target) * velAt(ctx.state, base)[2],
  ),
  bodyQuantity(
    'body.omega',
    'data.q.bodyOmega',
    'rad/s',
    'ω',
    DIMENSIONS.angularVelocity,
    [0, 100],
    4,
    'data.f.bodyOmega',
    (ctx, base) => quatAngularSpeed(ctx.prevState, ctx.state, base, ctx.dt),
  ),
  bodyQuantity(
    'body.force_mag',
    'data.q.bodyForce',
    'N',
    'F',
    DIMENSIONS.force,
    [0, 10000],
    4,
    'data.f.bodyForce',
    (ctx, _base, _e, target) => {
      const a = accelMag(ctx, target);
      return a === null ? null : bodyMass(ctx, target) * a;
    },
  ),
  bodyQuantity(
    'body.gravity_torque',
    'data.q.bodyTorque',
    'N*m',
    'τ',
    DIMENSIONS.torque,
    [0, 10000],
    4,
    'data.f.bodyTorque',
    (ctx, base, _e, target) => {
      const pos = posAt(ctx.state, base);
      const g = ctx.doc.environment.gravity;
      const m = bodyMass(ctx, target);
      const fx = m * g[0];
      const fy = m * g[1];
      const fz = m * g[2];
      const tx = pos[1] * fz - pos[2] * fy;
      const ty = pos[2] * fx - pos[0] * fz;
      const tz = pos[0] * fy - pos[1] * fx;
      return Math.hypot(tx, ty, tz);
    },
  ),

  // Orbital / gravity
  {
    id: 'orbit.radius',
    labelKey: 'data.q.orbitRadius',
    unit: 'm',
    symbol: 'r',
    dimension: DIMENSIONS.length,
    targets: ['orbit-body'],
    rangeHint: [0, 1e12],
    precision: 4,
    formulaKey: 'data.f.orbitRadius',
    extractor: (ctx, target) => primaryRadius(ctx, target)?.r ?? null,
  },
  {
    id: 'orbit.period',
    labelKey: 'data.q.orbitPeriod',
    unit: 's',
    symbol: 'T',
    dimension: DIMENSIONS.time,
    targets: ['orbit-body'],
    rangeHint: [0, 1e10],
    precision: 4,
    formulaKey: 'data.f.orbitPeriod',
    extractor: (ctx, target) => {
      const p = primaryRadius(ctx, target);
      const body = ctx.gravity?.bodies.find((b) => b.id === target && b.alive);
      const primary = ctx.gravity?.bodies
        .filter((b) => b.alive && b.id !== target)
        .reduce<typeof body | null>((a, b) => (!a || b.massKg > a.massKg ? b : a), null);
      if (!p || !body || !primary) return null;
      const el = orbitalElements(
        {
          position: [
            body.position[0] - primary.position[0],
            body.position[1] - primary.position[1],
            body.position[2] - primary.position[2],
          ],
          velocity: [
            body.velocity[0] - primary.velocity[0],
            body.velocity[1] - primary.velocity[1],
            body.velocity[2] - primary.velocity[2],
          ],
        },
        p.mu,
      );
      return el.period !== null && Number.isFinite(el.period) ? el.period : null;
    },
  },
  {
    id: 'orbit.speed',
    labelKey: 'data.q.orbitSpeed',
    unit: 'm/s',
    symbol: 'v',
    dimension: DIMENSIONS.velocity,
    targets: ['orbit-body'],
    rangeHint: [0, 1e7],
    precision: 4,
    formulaKey: 'data.f.orbitSpeed',
    extractor: (ctx, target) => primaryRadius(ctx, target)?.v ?? null,
  },
  {
    id: 'orbit.accel',
    labelKey: 'data.q.orbitAccel',
    unit: 'm/s2',
    symbol: 'g',
    dimension: DIMENSIONS.acceleration,
    targets: ['orbit-body', 'field'],
    rangeHint: [0, 100],
    precision: 4,
    formulaKey: 'data.f.orbitAccel',
    extractor: (ctx, target) => {
      const p = primaryRadius(ctx, target);
      if (!p || p.r <= 0) return null;
      return p.mu / (p.r * p.r);
    },
  },
  {
    id: 'field.g_mag',
    labelKey: 'data.q.fieldG',
    unit: 'm/s2',
    symbol: 'g',
    dimension: DIMENSIONS.acceleration,
    targets: ['system', 'field', 'orbit-body'],
    rangeHint: [0, 1000],
    precision: 4,
    formulaKey: 'data.f.fieldG',
    extractor: (ctx, target) => {
      const g = ctx.doc.environment.gravity;
      const envG = Math.hypot(g[0], g[1], g[2]);
      if (envG > 0) return envG;
      const p = primaryRadius(ctx, target);
      return p && p.r > 0 ? p.mu / (p.r * p.r) : null;
    },
  },
  {
    id: 'field.e_mag',
    labelKey: 'data.q.fieldE',
    unit: 'V/m',
    symbol: 'E',
    dimension: [1, -3, 1, 0, -1],
    targets: ['field', 'system'],
    rangeHint: [0, 1e8],
    precision: 4,
    formulaKey: 'data.f.fieldE',
    extractor: (ctx) => ctx.electricity?.fields?.probe.magnitudeE ?? null,
  },
  {
    id: 'field.b_mag',
    labelKey: 'data.q.fieldB',
    unit: 'T',
    symbol: 'B',
    dimension: [0, -2, 1, 0, -1],
    targets: ['field', 'system'],
    rangeHint: [0, 10],
    precision: 5,
    formulaKey: 'data.f.fieldB',
    extractor: (ctx) => {
      const fields = ctx.electricity?.magnet?.lorentz?.fields;
      if (!fields) return null;
      const f = fields as unknown as Record<string, number | undefined>;
      const bx = f.bx ?? f.bX ?? 0;
      const by = f.by ?? f.bY ?? 0;
      const bz = f.bz ?? f.bZ ?? 0;
      const mag = Math.hypot(bx, by, bz);
      return Number.isFinite(mag) ? mag : null;
    },
  },

  // Electricity / circuits
  {
    id: 'circuit.current',
    labelKey: 'data.q.current',
    unit: 'A',
    symbol: 'I',
    dimension: DIMENSIONS.current,
    targets: ['circuit'],
    rangeHint: [-10, 10],
    precision: 5,
    formulaKey: 'data.f.circuitCurrent',
    extractor: (ctx, target) => circuitReading(ctx, target)?.currentA ?? null,
  },
  {
    id: 'circuit.voltage',
    labelKey: 'data.q.voltage',
    unit: 'V',
    symbol: 'V',
    dimension: DIMENSIONS.voltage,
    targets: ['circuit'],
    rangeHint: [-100, 100],
    precision: 4,
    formulaKey: 'data.f.circuitVoltage',
    extractor: (ctx, target) => circuitReading(ctx, target)?.voltageV ?? null,
  },
  {
    id: 'circuit.power',
    labelKey: 'data.q.power',
    unit: 'W',
    symbol: 'P',
    dimension: DIMENSIONS.power,
    targets: ['circuit'],
    rangeHint: [-100, 100],
    precision: 4,
    formulaKey: 'data.f.circuitPower',
    extractor: (ctx, target) => circuitReading(ctx, target)?.powerW ?? null,
  },
  {
    id: 'circuit.charge',
    labelKey: 'data.q.charge',
    unit: 'C',
    symbol: 'Q',
    dimension: DIMENSIONS.charge,
    targets: ['circuit'],
    rangeHint: [-1, 1],
    precision: 6,
    formulaKey: 'data.f.circuitCharge',
    extractor: (ctx, target) => {
      const reading = circuitReading(ctx, target);
      const comp = ctx.doc.electricity?.circuit?.components.find((c) => c.id === target);
      if (!reading || !comp || comp.kind !== 'capacitor') return null;
      const cap = comp.params.capacitance ?? 0;
      return cap * reading.voltageV;
    },
  },

  // Thermo
  {
    id: 'thermo.temperature',
    labelKey: 'data.q.temperature',
    unit: 'K',
    symbol: 'T',
    dimension: DIMENSIONS.temperature,
    targets: ['system'],
    rangeHint: [0, 2000],
    precision: 2,
    formulaKey: 'data.f.thermoTemp',
    extractor: (ctx) =>
      ctx.thermo?.gas
        ? ctx.thermo.gas.temperatureK
        : ctx.thermo?.phase
          ? ctx.thermo.phase.tempC + 273.15
          : ctx.thermo?.conduction
            ? (ctx.thermo.conduction.profile[Math.floor(ctx.thermo.conduction.nodes / 2)] ?? null)
            : ctx.thermo?.radiation
              ? ctx.thermo.radiation.tempK
              : null,
  },
  {
    id: 'thermo.pressure',
    labelKey: 'data.q.pressure',
    unit: 'Pa',
    symbol: 'p',
    dimension: DIMENSIONS.pressure,
    targets: ['system'],
    rangeHint: [0, 1e7],
    precision: 2,
    formulaKey: 'data.f.thermoPressure',
    extractor: (ctx) => ctx.thermo?.gas?.pressureMeasuredPa ?? null,
  },
  {
    id: 'thermo.volume',
    labelKey: 'data.q.volume',
    unit: 'm3',
    symbol: 'V',
    dimension: [3, 0, 0, 0, 0],
    targets: ['system'],
    rangeHint: [0, 10],
    precision: 5,
    formulaKey: 'data.f.thermoVolume',
    extractor: (ctx) => ctx.thermo?.gas?.volumeM3 ?? null,
  },
  {
    id: 'thermo.cycle_efficiency',
    labelKey: 'data.q.cycleEfficiency',
    unit: '1',
    symbol: 'η',
    dimension: DIMENSIONS.dimensionless,
    targets: ['system'],
    rangeHint: [0, 1],
    precision: 4,
    formulaKey: 'data.f.cycleEff',
    extractor: (ctx) => ctx.thermo?.cycle?.efficiency ?? null,
  },
  {
    id: 'thermo.conduction_rate',
    labelKey: 'data.q.conductionRate',
    unit: 'W',
    symbol: 'Q/t',
    dimension: DIMENSIONS.power,
    targets: ['system'],
    rangeHint: [0, 1e5],
    precision: 4,
    formulaKey: 'data.f.conductionRate',
    extractor: (ctx) => ctx.thermo?.conduction?.heatRateW ?? null,
  },
  {
    id: 'thermo.radiation_power',
    labelKey: 'data.q.radiationPower',
    unit: 'W',
    symbol: 'P',
    dimension: DIMENSIONS.power,
    targets: ['system'],
    rangeHint: [0, 1e6],
    precision: 3,
    formulaKey: 'data.f.radiationPower',
    extractor: (ctx) => ctx.thermo?.radiation?.powerW ?? null,
  },
  {
    id: 'thermo.phase_energy',
    labelKey: 'data.q.phaseEnergy',
    unit: 'J',
    symbol: 'Q',
    dimension: DIMENSIONS.energy,
    targets: ['system'],
    rangeHint: [0, 1e7],
    precision: 2,
    formulaKey: 'data.f.phaseEnergy',
    extractor: (ctx) => ctx.thermo?.phase?.energyJ ?? null,
  },

  // Waves & fluids
  {
    id: 'wave.amplitude',
    labelKey: 'data.q.waveAmplitude',
    unit: 'm',
    symbol: 'A',
    dimension: DIMENSIONS.length,
    targets: ['wave', 'system'],
    rangeHint: [0, 100],
    precision: 5,
    formulaKey: 'data.f.waveAmplitude',
    extractor: (ctx) => {
      if (ctx.wave?.tank) return ctx.wave.tank.maxAbsEta;
      if (ctx.wave?.string) return ctx.wave.string.maxAbsDisplacement;
      return null;
    },
  },
  {
    id: 'wave.frequency',
    labelKey: 'data.q.waveFrequency',
    unit: 'Hz',
    symbol: 'f',
    dimension: DIMENSIONS.frequency,
    targets: ['wave', 'system'],
    rangeHint: [0, 20000],
    precision: 3,
    formulaKey: 'data.f.waveFrequency',
    extractor: (ctx) => {
      if (ctx.wave?.string) {
        return ctx.wave.string.measuredFrequencyHz ?? ctx.wave.string.fixedFrequencyHz ?? null;
      }
      if (ctx.wave?.sound) return ctx.wave.sound.observedHz;
      return null;
    },
  },
  {
    id: 'wave.tank_energy',
    labelKey: 'data.q.waveEnergy',
    unit: 'J',
    symbol: 'E',
    dimension: DIMENSIONS.energy,
    targets: ['wave', 'system'],
    rangeHint: [0, 1000],
    precision: 4,
    formulaKey: 'data.f.waveEnergy',
    extractor: (ctx) => ctx.wave?.tank?.energy ?? null,
  },
  {
    id: 'fluid.speed',
    labelKey: 'data.q.fluidSpeed',
    unit: 'm/s',
    symbol: 'v',
    dimension: DIMENSIONS.velocity,
    targets: ['fluid', 'system'],
    rangeHint: [0, 50],
    precision: 4,
    formulaKey: 'data.f.fluidSpeed',
    extractor: (ctx) => {
      if (ctx.fluid?.venturi) return ctx.fluid.venturi.inletVelocityMps;
      if (ctx.fluid?.sph) return ctx.fluid.sph.maxSpeed;
      if (ctx.fluid?.pipe) return ctx.fluid.pipe.meanVelocityMps;
      return null;
    },
  },
  {
    id: 'fluid.pressure',
    labelKey: 'data.q.fluidPressure',
    unit: 'Pa',
    symbol: 'p',
    dimension: DIMENSIONS.pressure,
    targets: ['fluid', 'system'],
    rangeHint: [0, 1e6],
    precision: 2,
    formulaKey: 'data.f.fluidPressure',
    extractor: (ctx) => {
      if (ctx.fluid?.venturi) return ctx.fluid.venturi.pressureDropPa;
      if (ctx.fluid) return 1000 * 9.81 * Math.max(0, ctx.fluid.levelM);
      return null;
    },
  },
  {
    id: 'fluid.level',
    labelKey: 'data.q.fluidLevel',
    unit: 'm',
    symbol: 'h',
    dimension: DIMENSIONS.length,
    targets: ['fluid', 'system'],
    rangeHint: [0, 10],
    precision: 4,
    formulaKey: 'data.f.fluidLevel',
    extractor: (ctx) => ctx.fluid?.levelM ?? null,
  },

  // Relativity / quantum (readable where diagnostics expose them)
  {
    id: 'rq.beta',
    labelKey: 'data.q.rqBeta',
    unit: '1',
    symbol: 'β',
    dimension: DIMENSIONS.dimensionless,
    targets: ['system'],
    rangeHint: [0, 1],
    precision: 4,
    formulaKey: 'data.f.rqBeta',
    extractor: (ctx) => ctx.rq?.rel?.beta ?? null,
  },
  {
    id: 'rq.gamma',
    labelKey: 'data.q.rqGamma',
    unit: '1',
    symbol: 'γ',
    dimension: DIMENSIONS.dimensionless,
    targets: ['system'],
    rangeHint: [1, 50],
    precision: 4,
    formulaKey: 'data.f.rqGamma',
    extractor: (ctx) => ctx.rq?.rel?.gamma ?? null,
  },
];

const BY_ID = new Map(QUANTITIES.map((q) => [q.id, q]));

export function getQuantity(id: string): QuantityDef | null {
  return BY_ID.get(id) ?? null;
}

export function extractQuantity(
  ctx: ProbeContext,
  quantityId: string,
  targetId: string,
): number | null {
  const def = BY_ID.get(quantityId);
  if (!def) return null;
  const v = def.extractor(ctx, targetId);
  if (v === null || !Number.isFinite(v)) return null;
  return v;
}

export function quantitiesForTargetKind(kind: TargetKind): readonly QuantityDef[] {
  return QUANTITIES.filter((q) => q.targets.includes(kind));
}

export function listSceneTargets(
  doc: SceneDocument,
): { id: string; label: string; kind: TargetKind }[] {
  const dynamic: { id: string; label: string; kind: TargetKind }[] = [];
  const fixed: { id: string; label: string; kind: TargetKind }[] = [];
  for (const e of doc.entities) {
    const bucket = e.options?.bodyType === 'fixed' ? fixed : dynamic;
    if (e.kind === 'grav-body') {
      bucket.push({ id: e.id, label: e.name || e.id, kind: 'orbit-body' });
      bucket.push({ id: e.id, label: e.name || e.id, kind: 'field' });
    } else {
      bucket.push({ id: e.id, label: e.name || e.id, kind: 'body' });
    }
  }
  const out: { id: string; label: string; kind: TargetKind }[] = [...dynamic, ...fixed];
  const comps = doc.electricity?.circuit?.components ?? [];
  for (const c of comps) out.push({ id: c.id, label: c.id, kind: 'circuit' });
  out.push({ id: 'system', label: 'system', kind: 'system' });
  if (doc.electricity?.fields) out.push({ id: 'field', label: 'field', kind: 'field' });
  if (doc.fluid) out.push({ id: 'fluid', label: 'fluid', kind: 'fluid' });
  if (doc.wave) out.push({ id: 'wave', label: 'wave', kind: 'wave' });
  return out;
}

/** Registry count for README/PROGRESS (never hand-typed). */
export const QUANTITY_COUNT = QUANTITIES.length;
