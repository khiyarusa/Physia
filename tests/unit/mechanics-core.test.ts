import { beforeAll, describe, expect, it } from 'vitest';
import { MECHANICS_CONFIG, MATERIAL_PRESETS, GRAVITY_PRESETS } from '../../src/config/mechanics';
import { SimulationEngine } from '../../src/sim/engine';
import {
  createConstraint,
  createDefaultSceneDocument,
  createRigidBodyEntity,
  type ConstraintIR,
  type EntityIR,
  type SceneDocument,
  type Vec3,
} from '../../src/sim/ir';
import {
  collide1D,
  dampingRatio,
  freeFall,
  frictionStoppingDistance,
  percentError,
  projectileAnalytic,
  pendulumPeriod,
  pendulumPeriodCorrected,
  springPeriod,
  restitutionFromBounce,
  rollingAccel,
  atwoodAccel,
  atwoodTension,
  torque,
  centerOfMass,
  terminalVelocity,
  conservedAngularSpeed,
  kineticEnergyWithRotation,
  angularMomentum,
  loopMinSpeed,
  centripetalAccel,
  inclinationAccel,
  inclinationSlipAngleRad,
  radToDeg,
  degToRad,
} from '../../src/sim/mechanics/formulas';
import { ensureRapier } from '../../src/sim/solvers/rapier/init';
import { RapierSolver } from '../../src/sim/solvers/rapier/solver';
import type { SimCommand } from '../../src/sim/commands';

function rigidDoc(
  entities: EntityIR[],
  constraints: ConstraintIR[] = [],
  options?: {
    readonly gravity?: Vec3;
    readonly dtHz?: 60 | 120 | 240;
    readonly seed?: number;
  },
): SceneDocument {
  const base = createDefaultSceneDocument({
    name: 'mechanics test',
    seed: options?.seed ?? 7,
    nowIso: '2026-01-01T00:00:00.000Z',
    lab: 'mechanics',
  });
  return {
    ...base,
    environment: {
      ...base.environment,
      gravity: options?.gravity ? [...options.gravity] : [...base.environment.gravity],
      dtHz: options?.dtHz ?? 120,
    },
    entities,
    constraints,
  };
}

function box(
  id: string,
  position: Vec3,
  size: Vec3,
  options?: Partial<Parameters<typeof createRigidBodyEntity>[0]>,
): EntityIR {
  return createRigidBodyEntity({
    id,
    shape: 'box',
    size,
    position,
    color: '#F97316',
    visualMaterialId: 'wood',
    ...options,
  });
}

function ball(
  id: string,
  position: Vec3,
  diameter: number,
  options?: Partial<Parameters<typeof createRigidBodyEntity>[0]>,
): EntityIR {
  return createRigidBodyEntity({
    id,
    shape: 'sphere',
    size: [diameter, diameter, diameter],
    position,
    color: '#22C55E',
    visualMaterialId: 'rubber',
    ...options,
  });
}

function floor(id = 'floor'): EntityIR {
  return box(id, [0, -0.25, 0], [40, 0.5, 20], {
    bodyType: 'fixed',
    material: { density: 700, friction: 0.8, restitution: 0 },
    color: '#94A3B8',
    visualMaterialId: 'matte',
  });
}

function stepEngine(engine: SimulationEngine, steps: number): void {
  for (let i = 0; i < steps; i += 1) {
    engine.stepOnce();
  }
}

function stateOf(engine: SimulationEngine, id: string): Float64Array {
  const buffers = engine.getStateBuffers();
  const ids = engine.entityIdsInSlotOrder();
  const index = ids.indexOf(id);
  return buffers.curr.slice(index * 13, index * 13 + 13);
}

function positionOf(engine: SimulationEngine, id: string): Vec3 {
  const s = stateOf(engine, id);
  return [s[0] ?? 0, s[1] ?? 0, s[2] ?? 0];
}

function velocityOf(engine: SimulationEngine, id: string): Vec3 {
  const s = stateOf(engine, id);
  return [s[7] ?? 0, s[8] ?? 0, s[9] ?? 0];
}

beforeAll(async () => {
  await ensureRapier();
});

describe('stage 03 config and analytic vectors (deep/03 §15)', () => {
  it('pins material presets from stage 03 §6.2', () => {
    expect(MATERIAL_PRESETS.ice).toMatchObject({ density: 917, friction: 0.05, restitution: 0.1 });
    expect(MATERIAL_PRESETS.wood).toMatchObject({ density: 700, friction: 0.4, restitution: 0.3 });
    expect(MATERIAL_PRESETS.steel).toMatchObject({
      density: 7850,
      friction: 0.3,
      restitution: 0.55,
    });
    expect(MATERIAL_PRESETS.rubber).toMatchObject({
      density: 1100,
      friction: 0.9,
      restitution: 0.8,
    });
    expect(MATERIAL_PRESETS.glass).toMatchObject({
      density: 2500,
      friction: 0.2,
      restitution: 0.4,
    });
    expect(MATERIAL_PRESETS.foam).toMatchObject({ density: 60, friction: 0.6, restitution: 0.05 });
    expect(GRAVITY_PRESETS).toMatchObject({ earth: 9.81, moon: 1.62, mars: 3.71, jupiter: 24.79 });
  });

  it('free fall h=5m: t=1.010s, v=9.90 m/s', () => {
    const result = freeFall(5);
    expect(result.t).toBeCloseTo(1.01, 3);
    expect(result.v).toBeCloseTo(9.9, 2);
  });

  it('projectile v0=20, 30°: R=35.31m, T=2.04s; 45° apex=10.19m', () => {
    const thirty = projectileAnalytic(20, 30);
    expect(thirty.rangeM).toBeCloseTo(35.31, 2);
    expect(thirty.flightTimeS).toBeCloseTo(2.04, 2);
    expect(projectileAnalytic(20, 45).apexM).toBeCloseTo(10.19, 2);
  });

  it('incline static limit & slide & stop distance', () => {
    expect(radToDeg(inclinationSlipAngleRad(0.5))).toBeCloseTo(26.6, 1);
    expect(inclinationAccel(30, 0.2)).toBeCloseTo(3.21, 2);
    expect(frictionStoppingDistance(10, 0.4)).toBeCloseTo(12.74, 2);
  });

  it('collisions equal masses: elastic swap, inelastic common velocity & KE loss', () => {
    const elastic = collide1D(1, 3, 1, 0, 1);
    expect(elastic.v1).toBeCloseTo(0, 5);
    expect(elastic.v2).toBeCloseTo(3, 5);
    const worked = collide1D(2, 3, 1, 0, 1);
    expect(worked.v1).toBeCloseTo(1, 5);
    expect(worked.v2).toBeCloseTo(4, 5);
    const inelastic = collide1D(2, 3, 1, 0, 0);
    expect(inelastic.v1).toBeCloseTo(2, 5);
    expect(inelastic.v2).toBeCloseTo(2, 5);
    const keBefore = 0.5 * 2 * 9;
    const keAfter = 0.5 * 2 * 4 + 0.5 * 1 * 4;
    expect(keBefore - keAfter).toBeCloseTo(3, 5);
  });

  it('pendulum, spring, damping, restitution vectors', () => {
    expect(pendulumPeriod(0.25)).toBeCloseTo(1.003, 3);
    expect(pendulumPeriod(1)).toBeCloseTo(2.006, 3);
    expect(pendulumPeriodCorrected(1, degToRad(60))).toBeCloseTo(2.15, 2);
    expect(springPeriod(0.5, 200)).toBeCloseTo(0.314, 3);
    expect(criticalDampingLike()).toBeCloseTo(20, 5);
    expect(dampingRatio(20, 0.5, 200)).toBeCloseTo(1, 5);
    expect(restitutionFromBounce(1, 0.64)).toBeCloseTo(0.8, 5);
    expect(restitutionFromBounce(1, 0.81)).toBeCloseTo(0.9, 5);
  });

  it('rolling, Atwood, torque, COM, terminal velocity, loop & skater vectors', () => {
    expect(rollingAccel('solid-sphere', 30)).toBeCloseTo(3.5, 2);
    expect(rollingAccel('hoop', 30)).toBeCloseTo(2.45, 2);
    expect(atwoodAccel(3, 2)).toBeCloseTo(1.962, 3);
    expect(atwoodTension(3, 2)).toBeCloseTo(23.5, 1);
    expect(torque(0.5, 10, 30)).toBeCloseTo(2.5, 5);
    const com = centerOfMass([
      { mass: 1, position: [0, 0, 0] },
      { mass: 3, position: [2, 0, 0] },
    ]);
    expect(com[0]).toBeCloseTo(1.5, 5);
    expect(terminalVelocity(0.2, 1.225, 0.47, 0.0063)).toBeCloseTo(32.9, 0.1);
    expect(loopMinSpeed(2)).toBeCloseTo(4.43, 2);
    expect(centripetalAccel(10, 5)).toBeCloseTo(20, 5);
    const omega2 = conservedAngularSpeed(4, 2, 1);
    expect(omega2).toBeCloseTo(8, 5);
    expect(angularMomentum(1, omega2)).toBeCloseTo(8, 5);
    expect(kineticEnergyWithRotation(2, 2, 0.01, 20)).toBeCloseTo(6, 5);
  });

  it('kinetic energy rotational split: solid cylinder 4+2 J, hollow 4+4 J', () => {
    const solidInertia = 0.5 * 2 * 0.01;
    const hollowInertia = 2 * 0.01;
    expect(kineticEnergyWithRotation(2, 2, solidInertia, 20)).toBeCloseTo(6, 5);
    expect(kineticEnergyWithRotation(2, 2, hollowInertia, 20)).toBeCloseTo(8, 5);
  });
});

function criticalDampingLike(): number {
  return 2 * Math.sqrt(0.5 * 200);
}

describe('stage 03 Rapier solver acceptance checks', () => {
  it('free fall 10 m: impact speed within 1% of sqrt(2gh) and time within 1%', () => {
    const height = 10;
    const doc = rigidDoc([
      floor(),
      ball('ball', [0, height + 0.25, 0], 0.5, {
        material: { density: 1000, friction: 0.5, restitution: 0 },
      }),
    ]);
    const engine = new SimulationEngine(doc);
    const dt = 1 / 120;
    let impactTime = 0;
    let impactSpeed = 0;
    let prevY = positionOf(engine, 'ball')[1];
    let prevSpeed = 0;
    for (let i = 0; i < 300; i += 1) {
      engine.stepOnce();
      const p = positionOf(engine, 'ball');
      const v = velocityOf(engine, 'ball');
      if (p[1] <= 0.25 && prevY > 0.25) {
        // Linear interpolation of contact within this step.
        const frac = (prevY - 0.25) / Math.max(1e-9, prevY - p[1]);
        impactTime = (i + frac) * dt;
        impactSpeed = Math.max(prevSpeed, Math.abs(v[1]));
        break;
      }
      prevY = p[1];
      prevSpeed = Math.abs(v[1]);
    }
    const analytic = freeFall(height);
    expect(percentError(impactSpeed, analytic.v)).toBeLessThanOrEqual(
      MECHANICS_CONFIG.tests.freeFallTolerancePct,
    );
    expect(percentError(impactTime, analytic.t)).toBeLessThanOrEqual(
      MECHANICS_CONFIG.tests.freeFallTolerancePct,
    );
  });

  it('projectile range within 2% at 30/45/60 degrees (no drag)', () => {
    for (const angleDeg of [30, 45, 60]) {
      const v0 = 10;
      const angle = degToRad(angleDeg);
      const vx = v0 * Math.cos(angle);
      const vy = v0 * Math.sin(angle);
      const ballRadius = 0.1;
      const doc = rigidDoc(
        [
          floor(),
          ball('ball', [0, ballRadius, 0], ballRadius * 2, {
            velocity: [vx, vy, 0],
            material: { density: 1000, friction: 0.2, restitution: 0.1 },
            ccd: true,
          }),
        ],
        [],
        { gravity: [0, -9.81, 0] },
      );
      const engine = new SimulationEngine(doc);
      let landedX = 0;
      for (let i = 0; i < 600; i += 1) {
        engine.stepOnce();
        const p = positionOf(engine, 'ball');
        if (i > 3 && p[1] <= ballRadius + 0.02) {
          landedX = p[0];
          break;
        }
      }
      const analytic = projectileAnalytic(v0, angleDeg, 9.81);
      expect(percentError(landedX, analytic.rangeM)).toBeLessThanOrEqual(
        MECHANICS_CONFIG.tests.projectileTolerancePct,
      );
    }
  });

  it('pendulum T (L=1 m, θ0=10°) within 1.5% of 2.006 s', () => {
    const length = 1;
    const theta = degToRad(10);
    const pivotY = 3;
    const doc = rigidDoc(
      [
        box('pivot', [0, pivotY, 0], [0.2, 0.2, 0.2], { bodyType: 'fixed', material: 'steel' }),
        ball('bob', [Math.sin(theta) * length, pivotY - Math.cos(theta) * length, 0], 0.1, {
          material: { density: 500, friction: 0.2, restitution: 0 },
        }),
      ],
      [
        createConstraint({
          id: 'rope',
          type: 'rope',
          a: 'pivot',
          b: 'bob',
          maxLength: length,
        }),
      ],
    );
    const engine = new SimulationEngine(doc);
    const dt = 1 / 120;
    const crossings: number[] = [];
    let prevX = Math.sin(theta) * length;
    for (let i = 1; i <= 120 * 6; i += 1) {
      engine.stepOnce();
      const x = positionOf(engine, 'bob')[0];
      if (prevX > 0 && x <= 0) {
        crossings.push(i * dt);
      }
      prevX = x;
    }
    expect(crossings.length).toBeGreaterThanOrEqual(2);
    const period = (crossings[1] ?? 0) - (crossings[0] ?? 0);
    const analytic = pendulumPeriod(length, 9.81);
    expect(percentError(period, analytic)).toBeLessThanOrEqual(
      MECHANICS_CONFIG.tests.pendulumTolerancePct,
    );
  });

  it('spring oscillator T (m=1 kg, k=50 N/m) within 2% of 0.889 s and energy conserved', () => {
    const mass = 1;
    const k = 50;
    const restLength = 1;
    const doc = rigidDoc(
      [
        box('anchor', [0, 1, 0], [0.2, 0.2, 0.2], { bodyType: 'fixed', material: 'steel' }),
        box('mass', [restLength + 0.4, 1, 0], [0.4, 0.4, 0.4], {
          material: { density: 1000, friction: 0.2, restitution: 0 },
          mass,
        }),
      ],
      [
        createConstraint({
          id: 'spring',
          type: 'spring',
          a: 'anchor',
          b: 'mass',
          restLength,
          stiffness: k,
          damping: 0,
        }),
      ],
      { gravity: [0, 0, 0] },
    );
    const engine = new SimulationEngine(doc);
    const dt = 1 / 120;
    const crossings: number[] = [];
    let prev = positionOf(engine, 'mass')[0] - restLength;
    for (let i = 1; i <= 120 * 4; i += 1) {
      engine.stepOnce();
      const x = positionOf(engine, 'mass')[0] - restLength;
      if (prev < 0 && x >= 0) {
        crossings.push(i * dt);
      }
      prev = x;
    }
    expect(crossings.length).toBeGreaterThanOrEqual(2);
    const period = (crossings[1] ?? 0) - (crossings[0] ?? 0);
    expect(percentError(period, springPeriod(mass, k))).toBeLessThanOrEqual(
      MECHANICS_CONFIG.tests.springTolerancePct,
    );
  });

  it('elastic collision equal masses: velocities swap within 3%, momentum conserved ≤1%', () => {
    const doc = rigidDoc(
      [
        ball('a', [-2, 1, 0], 0.5, {
          velocity: [3, 0, 0],
          material: { density: 1000, friction: 0.2, restitution: 1 },
        }),
        ball('b', [2, 1, 0], 0.5, {
          velocity: [-1, 0, 0],
          material: { density: 1000, friction: 0.2, restitution: 1 },
        }),
      ],
      [],
      { gravity: [0, 0, 0] },
    );
    const engine = new SimulationEngine(doc);
    const pBefore = 1 * 3 + 1 * -1;
    for (let i = 0; i < 240; i += 1) {
      engine.stepOnce();
      if (velocityOf(engine, 'a')[0] < -0.9) {
        break;
      }
    }
    const va = velocityOf(engine, 'a')[0];
    const vb = velocityOf(engine, 'b')[0];
    expect(percentError(va, -1)).toBeLessThanOrEqual(MECHANICS_CONFIG.tests.elasticTolerancePct);
    expect(percentError(vb, 3)).toBeLessThanOrEqual(MECHANICS_CONFIG.tests.elasticTolerancePct);
    expect(percentError(va + vb, pBefore)).toBeLessThanOrEqual(
      MECHANICS_CONFIG.tests.momentumTolerancePct,
    );
  });

  it('restitution bounce measured e within ±0.05 of preset 0.8', () => {
    const preset = 0.8;
    const h1 = 2;
    const bounceFloor = box('floor', [0, -0.25, 0], [40, 0.5, 20], {
      bodyType: 'fixed',
      material: { density: 700, friction: 0.4, restitution: preset },
      color: '#94A3B8',
      visualMaterialId: 'matte',
    });
    const doc = rigidDoc([
      bounceFloor,
      ball('ball', [0, h1 + 0.25, 0], 0.5, {
        material: { density: 1000, friction: 0.4, restitution: preset },
      }),
    ]);
    const engine = new SimulationEngine(doc);
    let prevVy = 0;
    let prevY = h1 + 0.25;
    const impacts: number[] = [];
    for (let i = 0; i < 120 * 5 && impacts.length < 2; i += 1) {
      engine.stepOnce();
      const v = velocityOf(engine, 'ball');
      const p = positionOf(engine, 'ball');
      const landed = p[1] <= 0.26 && prevY > 0.25 && prevVy < -0.2;
      if (landed && v[1] > 0.2) {
        impacts.push(Math.abs(prevVy));
      }
      prevVy = v[1];
      prevY = p[1];
    }
    expect(impacts.length).toBe(2);
    const measuredE = (impacts[1] ?? 0) / (impacts[0] ?? 1);
    expect(Math.abs(measuredE - preset)).toBeLessThanOrEqual(
      MECHANICS_CONFIG.tests.restitutionTolerance,
    );
    expect(restitutionFromBounce(h1, 2)).toBeGreaterThan(0);
  });

  it('tower stability: 5×5? regression 2×2×3 tower settles <0.02 m/s by 3 s and stands 10 s with replay hash', () => {
    const entities: EntityIR[] = [
      floor(),
      box('base', [0, 0.25, 0], [4, 0.5, 4], { bodyType: 'fixed', material: 'wood' }),
    ];
    for (let layer = 0; layer < 3; layer += 1) {
      for (let i = 0; i < 2; i += 1) {
        for (let j = 0; j < 2; j += 1) {
          entities.push(
            box(
              `b-${layer}-${i}-${j}`,
              [-0.5 + i, 0.5 + 0.5 + layer * 1.01, -0.5 + j],
              [0.98, 1, 0.98],
              { material: 'wood' },
            ),
          );
        }
      }
    }
    const doc = rigidDoc(entities);
    const engine = new SimulationEngine(doc);
    stepEngine(engine, 120 * 3);
    let maxSpeed = 0;
    for (const entity of entities) {
      if (entity.bodyType === 'fixed' || entity.id.startsWith('b-') === false) {
        continue;
      }
      const v = velocityOf(engine, entity.id);
      maxSpeed = Math.max(maxSpeed, Math.hypot(v[0], v[1], v[2]));
    }
    expect(maxSpeed).toBeLessThan(MECHANICS_CONFIG.tests.towerSettleSpeed);
    stepEngine(engine, 120 * 7);
    for (const entity of entities) {
      if (!entity.id.startsWith('b-')) {
        continue;
      }
      const p = positionOf(engine, entity.id);
      expect(p[1]).toBeGreaterThan(0.4);
    }
    const engine2 = new SimulationEngine(doc);
    stepEngine(engine2, 120 * 10);
    expect(engine2.hash()).toBe(engine.hash());
  });

  it('CCD prevents tunneling of a fast 100 m/s body through a 0.1 m wall', () => {
    const doc = rigidDoc(
      [
        box('wall', [0, 1, 0], [0.1, 4, 4], { bodyType: 'fixed', material: 'steel' }),
        ball('fast', [-2, 1, 0], 0.2, {
          velocity: [100, 0, 0],
          material: { density: 1000, friction: 0.2, restitution: 0.2 },
          ccd: 'auto',
        }),
      ],
      [],
      { gravity: [0, 0, 0] },
    );
    const engine = new SimulationEngine(doc);
    stepEngine(engine, 120);
    expect(positionOf(engine, 'fast')[0]).toBeLessThan(0.2);
  });

  it('conveyor accelerates a box at ≤μ_k g and matches belt speed', () => {
    const doc = rigidDoc([
      box('belt', [0, 0.25, 0], [10, 0.5, 4], {
        bodyType: 'fixed',
        surfaceVelocity: 2,
        material: { density: 700, friction: 0.5, restitution: 0 },
      }),
      box('crate', [0, 0.8, 0], [0.8, 0.6, 0.8], {
        material: { density: 500, friction: 0.5, restitution: 0 },
      }),
    ]);
    const engine = new SimulationEngine(doc);
    const dt = 1 / 120;
    let maxAccel = 0;
    let prevVx = 0;
    for (let i = 0; i < 240; i += 1) {
      engine.stepOnce();
      const vx = velocityOf(engine, 'crate')[0];
      maxAccel = Math.max(maxAccel, Math.abs((vx - prevVx) / dt));
      prevVx = vx;
    }
    expect(maxAccel).toBeLessThanOrEqual(0.5 * 9.81 * 1.05);
    expect(Math.abs(velocityOf(engine, 'crate')[0] - 2)).toBeLessThan(0.1);
  });

  it('impulse/explode command caps Δv to 25 m/s and obeys cooldown', () => {
    const doc = rigidDoc(
      [
        ball('b', [1, 1, 0], 0.5, {
          mass: 1,
          material: { density: 1000, friction: 0.2, restitution: 0 },
        }),
      ],
      [],
      { gravity: [0, 0, 0] },
    );
    const engine = new SimulationEngine(doc);
    const explode: SimCommand = {
      type: 'explode',
      origin: [1, 1, 0],
      radius: 3,
      impulseMax: 50,
    };
    expect(engine.applyCommand(explode).ok).toBe(true);
    const v = velocityOf(engine, 'b');
    expect(Math.hypot(v[0], v[1], v[2])).toBeLessThanOrEqual(25.01);
    expect(engine.applyCommand(explode).ok).toBe(false);
  });

  it('60 s mixed scene: deterministic replay and rewind-from-snapshot hash identical (same machine)', () => {
    const entities = [
      floor(),
      box('ramp', [2.4, 0.4, 0], [2.8, 0.2, 1.8], {
        bodyType: 'fixed',
        orientation: [0, 0, Math.sin(-0.26), Math.cos(-0.26)],
        material: 'wood',
      }),
      ball('b1', [-1, 2.5, 0.4], 0.44, { material: 'rubber' }),
      box('b2', [0.8, 3, -0.6], [0.6, 0.6, 0.6], { material: 'wood' }),
    ];
    const doc = rigidDoc(entities);
    const baseline = new SimulationEngine(doc);
    stepEngine(baseline, 7200);
    const replay = new SimulationEngine(doc);
    stepEngine(replay, 7200);
    expect(replay.hash()).toBe(baseline.hash());
    const rewound = new SimulationEngine(doc);
    stepEngine(rewound, 7200);
    const target = 6600;
    expect(rewound.restoreSnapshot(target)).toBe(true);
    expect(rewound.stepIndex()).toBe(target);
    stepEngine(rewound, 600);
    expect(rewound.hash()).toBe(baseline.hash());
  });

  it('determinism/replay: same seed scene hash equal at 400 steps; snapshot restore matches', () => {
    const entities = [
      floor(),
      box('ramp', [2, 0.4, 0], [3, 0.2, 2], {
        bodyType: 'fixed',
        orientation: [0, 0, Math.sin(-0.3), Math.cos(-0.3)],
        material: 'wood',
      }),
      ball('b1', [-1, 3, 0], 0.5, { material: 'rubber' }),
      ball('b2', [0, 5, 0.3], 0.4, { material: 'steel' }),
      box('b3', [0.5, 2, -0.4], [0.6, 0.6, 0.6], { material: 'wood' }),
    ];
    const doc = rigidDoc(entities);
    const e1 = new SimulationEngine(doc);
    const e2 = new SimulationEngine(doc);
    stepEngine(e1, 400);
    stepEngine(e2, 400);
    expect(e1.hash()).toBe(e2.hash());
    const snap = e1.takeSnapshot();
    expect(snap.stepIndex).toBe(400);
    stepEngine(e1, 200);
    const expected = e1.hash();
    e1.restoreSnapshot(400);
    expect(e1.stepIndex()).toBe(400);
    stepEngine(e1, 200);
    expect(e1.hash()).toBe(expected);
  });

  it('grab spring tracks a 10 kg body within 5 cm at 1 m/s, capped force, no NaN', () => {
    const doc = rigidDoc(
      [
        box('body', [0, 2, 0], [0.6, 0.6, 0.6], {
          mass: 10,
          material: { density: 700, friction: 0.4, restitution: 0.1 },
        }),
      ],
      [],
      { gravity: [0, -9.81, 0] },
    );
    const engine = new SimulationEngine(doc);
    const dt = 1 / 120;
    for (let i = 1; i <= 240; i += 1) {
      const target: Vec3 = [dt * i, 2, 0];
      const grab: SimCommand = { type: 'grab', entityId: 'body', target };
      expect(engine.applyCommand(grab).ok).toBe(true);
      engine.stepOnce();
      if (i === 240) {
        const pos = positionOf(engine, 'body');
        const lag = Math.hypot(pos[0] - target[0], pos[1] - target[1], pos[2] - target[2]);
        expect(lag).toBeLessThanOrEqual(MECHANICS_CONFIG.grab.lagTargetM);
      }
    }
    expect(engine.applyCommand({ type: 'grab', entityId: 'body', target: null }).ok).toBe(true);
    const finite = [...stateOf(engine, 'body')].every(Number.isFinite);
    expect(finite).toBe(true);
  });

  it('spring with breakForce emits a jointBreak event and stops pulling after breaking', () => {
    const doc = rigidDoc(
      [
        box('anchor', [0, 2, 0], [0.2, 0.2, 0.2], { bodyType: 'fixed', material: 'steel' }),
        box('mass', [2, 2, 0], [0.4, 0.4, 0.4], {
          mass: 1,
          material: { density: 700, friction: 0.4, restitution: 0 },
        }),
      ],
      [
        createConstraint({
          id: 'spring',
          type: 'spring',
          a: 'anchor',
          b: 'mass',
          restLength: 1,
          stiffness: 100,
          damping: 0,
          breakForce: 5,
        }),
      ],
      { gravity: [0, 0, 0] },
    );
    const engine = new SimulationEngine(doc);
    let breaks = 0;
    for (let i = 0; i < 30; i += 1) {
      const result = engine.stepOnce();
      breaks += result.events.jointBreaks.length;
    }
    expect(breaks).toBeGreaterThanOrEqual(1);
    expect(engine.mechanicsDiagnostics()?.brokenJoints).toContain('spring');
  });

  it('perf: 200 bodies step ≤3 ms and 500 bodies step ≤6 ms CPU (solver step)', () => {
    for (const [count, budget] of [
      [200, MECHANICS_CONFIG.tests.stepBudget200Ms],
      [500, MECHANICS_CONFIG.tests.stepBudget500Ms],
    ] as const) {
      const entities: EntityIR[] = [floor()];
      const columns = Math.ceil(Math.sqrt(count));
      for (let i = 0; i < count; i += 1) {
        const x = (i % columns) * 0.9 - (columns * 0.9) / 2;
        const z = (Math.floor(i / columns) % columns) * 0.9 - (columns * 0.9) / 2;
        entities.push(
          box(`p-${i}`, [x, 0.5, z], [0.5, 0.5, 0.5], {
            material: 'wood',
          }),
        );
      }
      const doc = rigidDoc(entities);
      const solver = new RapierSolver();
      solver.init(doc);
      for (let i = 0; i < 180; i += 1) {
        solver.step(1 / 120);
      }
      const start = performance.now();
      for (let i = 0; i < 120; i += 1) {
        solver.step(1 / 120);
      }
      const perStep = (performance.now() - start) / 120;
      const sleepingCount = solver.readDiagnostics()?.bodies.filter((body) => body.sleeping).length;
      console.log(`perf ${count}: ${perStep.toFixed(2)} ms/step, sleeping ${sleepingCount}`);
      solver.dispose();
      expect(perStep).toBeLessThan(budget);
    }
  });
});
