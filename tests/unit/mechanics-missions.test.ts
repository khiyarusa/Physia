import { describe, expect, it } from 'vitest';
import { createDefaultParams, experimentById } from '../../src/labs/mechanics/experiments';
import { MissionEvaluator } from '../../src/labs/mechanics/mission-checker';
import { MISSIONS } from '../../src/labs/mechanics/missions';
import { createSandboxTemplate } from '../../src/labs/mechanics/scenarios';
import { exportMissionProgressJson, importMissionProgressJson } from '../../src/state/missions';
import type { MissionCheckContext } from '../../src/labs/mechanics/types';

function ctx(overrides: Partial<MissionCheckContext> = {}): MissionCheckContext {
  return {
    experimentId: null,
    measurements: {},
    passedChecks: new Set(),
    dt: 0.5,
    time: 1,
    doc: createSandboxTemplate('tower'),
    diagnostics: null,
    transforms: new Map(),
    velocities: new Map(),
    ...overrides,
  };
}

describe('stage 03 missions and progress', () => {
  it('MissionEvaluator completes point goals immediately and hold goals after the configured hold time', () => {
    const evaluator = new MissionEvaluator();
    const doc = createSandboxTemplate('tower');
    const transforms = new Map<
      string,
      {
        position: readonly [number, number, number];
        quaternion: readonly [number, number, number, number];
      }
    >();
    const velocities = new Map<string, readonly [number, number, number]>();
    for (const entity of doc.entities) {
      if (!entity.id.startsWith('tower-box')) continue;
      transforms.set(entity.id, { position: entity.position, quaternion: [0, 0, 0, 1] });
      velocities.set(entity.id, [0, 0, 0]);
    }
    const base = ctx({ doc, transforms, velocities });
    // Point goal (experiment passed check) completes in one evaluation.
    const point = evaluator.evaluate(
      {
        ...base,
        experimentId: 'projectile-range',
        passedChecks: new Set(['range']),
      },
      new Set(),
    );
    expect(point.transitions.map((item) => item.mission.id)).toContain('projectile-range');
    // Tower hold requires 5 continuous seconds.
    // The first evaluate above already contributed 0.5 s of hold; 8 more (<5 s) must not complete.
    for (let i = 0; i < 8; i += 1) {
      const step = evaluator.evaluate(base, new Set());
      expect(step.transitions.map((item) => item.mission.id)).not.toContain('sandbox-tower');
    }
    let completed = false;
    for (let i = 0; i < 4; i += 1) {
      const step = evaluator.evaluate(base, new Set());
      if (step.transitions.some((item) => item.mission.id === 'sandbox-tower')) completed = true;
    }
    expect(completed).toBe(true);
  });

  it('Mission progress JSON export/import round-trips and rejects malformed payloads', () => {
    const progress = {
      'projectile-range': {
        id: 'projectile-range',
        completed: true,
        completedAt: '2026-01-01T00:00:00.000Z',
        attempts: 2,
        hintsUnlocked: 3,
      },
    };
    const json = exportMissionProgressJson(progress);
    const parsed = importMissionProgressJson(json);
    expect(parsed.ok).toBe(true);
    expect(parsed.progress['projectile-range']).toEqual(progress['projectile-range']);
    expect(importMissionProgressJson('not json').ok).toBe(false);
    expect(importMissionProgressJson('{"schema":99,"progress":[]}').ok).toBe(false);
  });

  it('missions cover all 10 experiments and include real-world law citations', () => {
    expect(MISSIONS.length).toBeGreaterThanOrEqual(12);
    const covered = new Set(MISSIONS.map((mission) => mission.experimentId).filter(Boolean));
    for (const id of [
      'projectile-range',
      'bounce-restitution',
      'incline-slip',
      'elastic-collision',
      'inelastic-collision',
      'pendulum-period',
      'spring-oscillator',
      'torque-balance',
      'center-of-mass',
      'friction-stop',
    ]) {
      expect(covered.has(id), id).toBe(true);
      expect(experimentById(id)).not.toBeNull();
    }
    for (const mission of MISSIONS) {
      expect(mission.hints).toHaveLength(3);
      expect(mission.law.fa.length).toBeGreaterThan(4);
      expect(mission.realWorld.en.length).toBeGreaterThan(4);
    }
    expect(createDefaultParams(experimentById('projectile-range')!)).toEqual({ angleDeg: 45 });
  });
});
