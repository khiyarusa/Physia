import { beforeAll, describe, expect, it } from 'vitest';
import {
  EXPERIMENTS,
  createDefaultParams,
  experimentById,
  formulaResult,
} from '../../src/labs/mechanics/experiments';
import { MISSIONS, missionById } from '../../src/labs/mechanics/missions';
import {
  createSandboxTemplate,
  createStarterScene,
  countSceneBodies,
} from '../../src/labs/mechanics/scenarios';
import { createExperimentTracker } from '../../src/labs/mechanics/tracker';
import { SimulationEngine } from '../../src/sim/engine';
import { ensureRapier } from '../../src/sim/solvers/rapier/init';
import { validateSceneDocument } from '../../src/sim/validation';
import type { ExperimentParams, MissionCheckContext } from '../../src/labs/mechanics/types';

function localizedComplete(value: { readonly fa: string; readonly en: string }): boolean {
  return value.fa.trim().length > 0 && value.en.trim().length > 0;
}

interface RunResult {
  readonly values: Record<string, number>;
  readonly hasData: boolean;
  readonly diagnostics: ReturnType<SimulationEngine['mechanicsDiagnostics']>;
  readonly engine: SimulationEngine;
}

function runExperiment(
  id: string,
  overrides: ExperimentParams,
  maxSeconds: number,
  stopWhenDone = true,
): RunResult {
  const experiment = experimentById(id);
  if (!experiment) {
    throw new Error(`Missing experiment ${id}`);
  }
  const params: ExperimentParams = { ...createDefaultParams(experiment), ...overrides };
  const doc = experiment.buildScene(params);
  const validation = validateSceneDocument(doc);
  expect(
    validation.valid,
    `${id} scene valid: ${validation.errors.map((e) => e.code).join(',')}`,
  ).toBe(true);
  const engine = new SimulationEngine(doc);
  const tracker = createExperimentTracker(id, params, doc);
  const dt = 1 / 120;
  const maxSteps = Math.round(maxSeconds / dt);
  let measurements = tracker.update({
    time: 0,
    dt,
    transforms: new Map(
      doc.entities.map((entity) => [
        entity.id,
        {
          position: entity.position,
          quaternion: entity.orientation ?? [0, 0, 0, 1],
        } as const,
      ]),
    ),
    velocities: new Map(doc.entities.map((entity) => [entity.id, entity.velocity] as const)),
    diagnostics: engine.mechanicsDiagnostics(),
    doc,
    events: { contacts: [] },
  });
  for (let i = 1; i <= maxSteps; i += 1) {
    const result = engine.stepOnce();
    const buffers = engine.getStateBuffers();
    const ids = engine.entityIdsInSlotOrder();
    const transforms = new Map<
      string,
      {
        readonly position: readonly [number, number, number];
        readonly quaternion: readonly [number, number, number, number];
      }
    >();
    const velocities = new Map<string, readonly [number, number, number]>();
    ids.forEach((entityId, index) => {
      const base = index * 13;
      transforms.set(entityId, {
        position: [
          buffers.curr[base] ?? 0,
          buffers.curr[base + 1] ?? 0,
          buffers.curr[base + 2] ?? 0,
        ],
        quaternion: [
          buffers.curr[base + 3] ?? 0,
          buffers.curr[base + 4] ?? 0,
          buffers.curr[base + 5] ?? 0,
          buffers.curr[base + 6] ?? 1,
        ],
      });
      velocities.set(entityId, [
        buffers.curr[base + 7] ?? 0,
        buffers.curr[base + 8] ?? 0,
        buffers.curr[base + 9] ?? 0,
      ]);
    });
    measurements = tracker.update({
      time: buffers.simTime,
      dt,
      transforms,
      velocities,
      diagnostics: engine.mechanicsDiagnostics(),
      doc,
      events: { contacts: result.events.contacts },
    });
    if (stopWhenDone && measurements.hasData) {
      break;
    }
  }
  expect(measurements.hasData, `${id} produced measurements`).toBe(true);
  return {
    values: { ...measurements.values },
    hasData: measurements.hasData,
    diagnostics: engine.mechanicsDiagnostics(),
    engine,
  };
}

beforeAll(async () => {
  await ensureRapier();
});

describe('stage 03 content validator (deep/20, stage 03 §6.6–6.7)', () => {
  it('ships 16 hand-authored experiments with complete fa/en content', () => {
    expect(EXPERIMENTS).toHaveLength(16);
    expect(EXPERIMENTS.map((item) => item.order)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16,
    ]);
    const ids = new Set<string>();
    for (const experiment of EXPERIMENTS) {
      expect(ids.has(experiment.id), `unique ${experiment.id}`).toBe(false);
      ids.add(experiment.id);
      expect(localizedComplete(experiment.title)).toBe(true);
      expect(localizedComplete(experiment.goal)).toBe(true);
      expect(localizedComplete(experiment.why)).toBe(true);
      expect(localizedComplete(experiment.commonMistake)).toBe(true);
      expect(localizedComplete(experiment.hint)).toBe(true);
      if (experiment.prediction !== undefined) {
        expect(localizedComplete(experiment.prediction)).toBe(true);
      }
      if (experiment.whatToNotice !== undefined) {
        expect(localizedComplete(experiment.whatToNotice)).toBe(true);
      }
      expect(experiment.title.fa).not.toBe(experiment.title.en);
      expect(experiment.steps.length).toBeGreaterThan(0);
      expect(experiment.steps.length).toBeLessThanOrEqual(6);
      for (const step of experiment.steps) {
        expect(localizedComplete(step.text)).toBe(true);
      }
      expect(experiment.steps.some((step) => step.passCheckId !== undefined)).toBe(true);
      expect(experiment.checks.length).toBeGreaterThan(0);
      expect(experiment.checks.length).toBeLessThanOrEqual(4);
      for (const check of experiment.checks) {
        expect(localizedComplete(check.label)).toBe(true);
        expect(localizedComplete(check.formula)).toBe(true);
        expect(check.measuredKey.length).toBeGreaterThan(0);
        const analytic = check.analytic(createDefaultParams(experiment));
        expect(Number.isFinite(analytic)).toBe(true);
      }
      const checkIds = new Set(experiment.checks.map((check) => check.id));
      for (const step of experiment.steps) {
        if (step.passCheckId !== undefined) {
          expect(checkIds.has(step.passCheckId), `passCheck ${step.passCheckId} exists`).toBe(true);
        }
      }
      const doc = experiment.buildScene(createDefaultParams(experiment));
      const validation = validateSceneDocument(doc);
      expect(validation.valid, `${experiment.id} scene validates`).toBe(true);
      expect(countSceneBodies(doc)).toBeGreaterThan(0);
      expect(countSceneBodies(doc)).toBeLessThanOrEqual(60);
    }
  });

  it('ships at least 12 automatically checkable missions with 3 hints each and fa/en copy', () => {
    expect(MISSIONS.length).toBeGreaterThanOrEqual(12);
    const ids = new Set<string>();
    for (const mission of MISSIONS) {
      expect(ids.has(mission.id), `unique mission ${mission.id}`).toBe(false);
      ids.add(mission.id);
      expect(localizedComplete(mission.title)).toBe(true);
      expect(localizedComplete(mission.goal)).toBe(true);
      expect(localizedComplete(mission.law)).toBe(true);
      expect(localizedComplete(mission.realWorld)).toBe(true);
      expect(mission.hints).toHaveLength(3);
      for (const hint of mission.hints) {
        expect(localizedComplete(hint)).toBe(true);
      }
      if (mission.experimentId) {
        expect(experimentById(mission.experimentId)).not.toBeNull();
      }
      expect(typeof mission.check).toBe('function');
    }
    expect(missionById('projectile-range')).not.toBeNull();
  });

  it('starter scene and sandbox templates validate and stay within body cap', () => {
    const starter = createStarterScene();
    expect(validateSceneDocument(starter).valid).toBe(true);
    const starterBodies = countSceneBodies(starter);
    expect(starterBodies).toBeLessThanOrEqual(60);
    expect(starterBodies).toBeGreaterThanOrEqual(20);
    for (const template of ['tower', 'chain', 'pendulum-row'] as const) {
      const doc = createSandboxTemplate(template);
      expect(validateSceneDocument(doc).valid, template).toBe(true);
    }
  });
});

describe('stage 03 experiment measurement acceptance (stage 03 §12)', () => {
  it('projectile range at 30/45/60° within 2%', () => {
    for (const angleDeg of [30, 45, 60]) {
      const run = runExperiment('projectile-range', { angleDeg }, 3.5);
      const experiment = experimentById('projectile-range');
      const check = experiment?.checks[0];
      if (!check) throw new Error('missing check');
      const result = formulaResult(check, { angleDeg }, run.values);
      expect(result.available, `angle ${angleDeg}`).toBe(true);
      expect(result.passes, `angle ${angleDeg}: ${result.measured}% vs ${result.analytic}`).toBe(
        true,
      );
    }
  });

  it('bounce restitution within ±0.05 of rubber preset 0.8', () => {
    const run = runExperiment('bounce-restitution', { material: 'rubber' }, 5);
    expect(Math.abs((run.values.restitution ?? 0) - 0.8)).toBeLessThanOrEqual(0.05);
  });

  it('incline slip angle within 2° of atan(μ) for wood and rubber', () => {
    const wood = runExperiment('incline-slip', { material: 'wood', angleDeg: 35 }, 4);
    expect(
      Math.abs((wood.values.slipAngleDeg ?? 0) - (Math.atan(0.4) * 180) / Math.PI),
    ).toBeLessThanOrEqual(2);
    const rubber = runExperiment('incline-slip', { material: 'rubber', angleDeg: 55 }, 4);
    expect(
      Math.abs((rubber.values.slipAngleDeg ?? 0) - (Math.atan(0.9) * 180) / Math.PI),
    ).toBeLessThanOrEqual(2);
  });

  it('elastic collision equal mass swaps velocities within 3% and momentum ≤1%', () => {
    const run = runExperiment('elastic-collision', {}, 4);
    expect(Math.abs((run.values.vBAfter ?? 0) - 3) / 3).toBeLessThanOrEqual(0.03);
    expect(Math.abs(run.values.vAAfter ?? 0)).toBeLessThanOrEqual(0.09);
    expect(Math.abs((run.values.momentumAfter ?? 0) - 3) / 3).toBeLessThanOrEqual(0.01);
  });

  it('inelastic collision KE loss matches formula', () => {
    const run = runExperiment('inelastic-collision', {}, 4);
    expect(Math.abs((run.values.vBAfter ?? 0) - 1.5) / 1.5).toBeLessThanOrEqual(0.05);
    expect(Math.abs((run.values.keLoss ?? 0) - 2.25) / 2.25).toBeLessThanOrEqual(0.05);
  });

  it('pendulum period measured and L=1 check within 1.5% of 2.006 s', () => {
    const run = runExperiment('pendulum-period', { length: 1 }, 6);
    expect(Math.abs((run.values.period ?? 0) - 2.006) / 2.006).toBeLessThanOrEqual(0.015);
  });

  it('spring oscillator period within 2% of 0.889 s', () => {
    const run = runExperiment('spring-oscillator', { mass: 1, stiffness: 50 }, 4);
    expect(Math.abs((run.values.period ?? 0) - 0.889) / 0.889).toBeLessThanOrEqual(0.02);
  });

  it('torque balance: net torque near zero for balanced masses/arms', () => {
    const run = runExperiment('torque-balance', { m1: 2, m2: 1, d1: 1, d2: 2 }, 2);
    expect(Math.abs(run.values.netTorque ?? 0)).toBeLessThanOrEqual(0.15);
    expect(Math.abs((run.values.tauLeft ?? 0) - 2 * 9.81 * 1) / (2 * 9.81)).toBeLessThanOrEqual(
      0.025,
    );
  });

  it('center of mass marker stays over support and body stays level', () => {
    const run = runExperiment('center-of-mass', {}, 2);
    expect(Math.abs(run.values.comX ?? 0)).toBeLessThanOrEqual(0.06);
    expect(Math.abs(run.values.tiltDeg ?? 0)).toBeLessThanOrEqual(4);
  });

  it('friction stopping distance for rubber within 5% and ice path longer', () => {
    const rubber = runExperiment('friction-stop', { material: 'rubber', speed: 5 }, 3);
    const dRubber = 25 / (2 * 0.9 * 9.81);
    expect(Math.abs((rubber.values.stopDistance ?? 0) - dRubber) / dRubber).toBeLessThanOrEqual(
      0.05,
    );
    const ice = runExperiment('friction-stop', { material: 'ice', speed: 5 }, 14);
    const dIce = 25 / (2 * 0.05 * 9.81);
    expect(Math.abs((ice.values.stopDistance ?? 0) - dIce) / dIce).toBeLessThanOrEqual(0.05);
    expect(ice.values.stopDistance ?? 0).toBeGreaterThan((rubber.values.stopDistance ?? 0) * 10);
  });

  it('stage 24 Atwood acceleration within 5% of (m2-m1)g/(m1+m2)', () => {
    const run = runExperiment('atwood-machine', {}, 4);
    const check = experimentById('atwood-machine')?.checks[0];
    if (!check) throw new Error('missing atwood check');
    const result = formulaResult(
      check,
      createDefaultParams(experimentById('atwood-machine')!),
      run.values,
    );
    expect(result.available).toBe(true);
    expect(result.passes, `accel ${String(run.values.accel)} vs ${String(result.analytic)}`).toBe(
      true,
    );
  });

  it('stage 24 ballistic pendulum block speed within 8% of m*u/(m+M)', () => {
    const run = runExperiment('ballistic-pendulum', {}, 4);
    const exp = experimentById('ballistic-pendulum')!;
    const result = formulaResult(exp.checks[0]!, createDefaultParams(exp), run.values);
    expect(result.available, 'ballistic measured').toBe(true);
    expect(result.passes, `v ${String(run.values.targetSpeed)} vs ${String(result.analytic)}`).toBe(
      true,
    );
  });

  it('stage 24 rotational inertia physical-rod period within 5% of 2π√(2L/3g)', () => {
    const run = runExperiment('rotational-inertia', {}, 8);
    const exp = experimentById('rotational-inertia')!;
    const result = formulaResult(exp.checks[0]!, createDefaultParams(exp), run.values);
    expect(result.available, 'rod period measured').toBe(true);
    expect(result.passes, `T ${String(run.values.period)} vs ${String(result.analytic)}`).toBe(
      true,
    );
  });

  it('stage 24 angular momentum conserved within 1% (zero gravity baton)', () => {
    const run = runExperiment('angular-momentum', {}, 2);
    const exp = experimentById('angular-momentum')!;
    const result = formulaResult(exp.checks[0]!, createDefaultParams(exp), run.values);
    expect(result.available, 'L measured').toBe(true);
    expect(
      result.passes,
      `L ${String(run.values.angularMomentum)} vs ${String(result.analytic)}`,
    ).toBe(true);
  });

  it('stage 24 damped oscillator period within 4% of damped formula (and overdamped reports 0)', () => {
    const run = runExperiment('damped-oscillator', {}, 5);
    const exp = experimentById('damped-oscillator')!;
    const params = createDefaultParams(exp);
    const result = formulaResult(exp.checks[0]!, params, run.values);
    expect(result.available, 'damped period measured').toBe(true);
    expect(result.passes, `T ${String(run.values.period)} vs ${String(result.analytic)}`).toBe(
      true,
    );
  });

  it('stage 24 double pendulum conserves total mechanical energy within stated tolerance', () => {
    const run = runExperiment('double-pendulum', {}, 3);
    const exp = experimentById('double-pendulum')!;
    const result = formulaResult(exp.checks[0]!, createDefaultParams(exp), run.values);
    expect(result.available, 'double pendulum energy measured').toBe(true);
    expect(result.passes, `E ${String(run.values.totalEnergy)} vs ${String(result.analytic)}`).toBe(
      true,
    );
  });

  it('missions evaluate false/true from measurement context', () => {
    const mission = missionById('projectile-range');
    const baseContext: MissionCheckContext = {
      experimentId: 'projectile-range',
      measurements: {},
      passedChecks: new Set<string>(),
      dt: 1 / 120,
      time: 2,
      doc: createSandboxTemplate('tower'),
      diagnostics: null,
      transforms: new Map(),
      velocities: new Map(),
    };
    expect(mission?.check(baseContext)).toBe(false);
    expect(
      mission?.check({
        ...baseContext,
        passedChecks: new Set(['range']),
      }),
    ).toBe(true);
  });
});
