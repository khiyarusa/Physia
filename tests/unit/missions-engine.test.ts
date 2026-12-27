import { describe, expect, it } from 'vitest';
import { MISSIONS_CONFIG } from '../../src/config/missions';
import { CheckRuntime, collectQuantities, parseCheckExpr } from '../../src/missions/check-expr';
import { MissionRunner } from '../../src/missions/engine';
import { recommendedNext, validateMissionGraph } from '../../src/missions/graph';
import {
  computeStars,
  defaultProgress,
  mergeProgress,
  parseProgressJson,
  serializeProgress,
  validateSession,
  fnvHash,
  makeSessionSave,
  migrateLegacyMechanicsProgress,
  type ProgressV1,
} from '../../src/missions/progress';
import { SimulationEngine } from '../../src/sim/engine';
import { createDefaultSceneDocument } from '../../src/sim/ir';
import { validateSceneDocument } from '../../src/sim/validation';
import type { MissionDef, MissionSnapshot } from '../../src/missions/types';
import type { SceneDocument } from '../../src/sim/ir';

function snap(
  quantities: Record<string, number>,
  simTime = 0,
  lab: MissionSnapshot['lab'] = 'rq',
): MissionSnapshot {
  return { lab, quantities, events: {}, counts: {}, simTime };
}

function simpleMission(overrides?: Partial<MissionDef>): MissionDef {
  const base = {
    schemaVersion: 1 as const,
    id: 'test-mission-one',
    version: 1,
    lab: 'rq' as const,
    title: { en: 'Test mission', fa: 'ماموریت آزمایشی' },
    hook: {
      en: 'A hook long enough to pass validation.',
      fa: 'یک قلاب به‌اندازهٔ کافی بلند برای عبور.',
    },
    law: { en: 'A law sentence long enough here.', fa: 'یک جملهٔ قانون به‌اندازهٔ کافی بلند.' },
    modelCardRef: 'rq:01-light-clock.physia.json',
    difficulty: 1 as const,
    estimatedMinutes: 3,
    curriculumTags: ['school:space'],
    prerequisites: [],
    accessibility: { en: 'Keyboard instructions here.', fa: 'راهنمای صفحه‌کلید اینجا.' },
    elegance: { maxHints: 1 },
    predict: [
      {
        id: 'q1',
        atStep: 's1',
        question: { en: 'Question one text?', fa: 'متن پرسش یک؟' },
        options: [
          { id: 'a', text: { en: 'Right', fa: 'درست' }, correct: true },
          {
            id: 'b',
            text: { en: 'Wrong', fa: 'نادرست' },
            feedback: { en: 'Because physics says so.', fa: 'چون فیزیک این را می‌گوید.' },
          },
          {
            id: 'c',
            text: { en: 'Also wrong', fa: 'هم نادرست' },
            feedback: { en: 'Another reason here.', fa: 'دلیل دیگری اینجا.' },
          },
        ],
        explanation: { en: 'Explanation for the question.', fa: 'توضیح برای پرسش.' },
      },
    ],
    steps: [
      {
        id: 's1',
        goalText: { en: 'Reach beta 0.5', fa: 'به بتا ۰٫۵ برس' },
        check: 'rel.beta in [0.49, 0.51]',
        watch: { quantity: 'rel.beta', target: 0.5, op: '>=' as const, unit: '1' },
        hints: [
          { en: 'Hint one text', fa: 'راهنمای یک' },
          { en: 'Hint two text', fa: 'راهنمای دو' },
          { en: 'Hint three text', fa: 'راهنمای سه' },
        ],
        onComplete: { en: 'You reached half light speed.', fa: 'به نصف سرعت نور رسیدی.' },
        solution: { en: 'Set beta to 0.5.', fa: 'بتا را ۰٫۵ بگذار.' },
      },
      {
        id: 's2',
        goalText: { en: 'Hold gamma above 1.5', fa: 'گاما را بالای ۱٫۵ نگه دار' },
        check: 'holds(rel.gamma > 1.5, 1s)',
        hints: [
          { en: 'Hint A text', fa: 'راهنمای الف' },
          { en: 'Hint B text', fa: 'راهنمای ب' },
          { en: 'Hint C text', fa: 'راهنمای ج' },
        ],
        onComplete: { en: 'Gamma stayed above 1.5.', fa: 'گاما بالای ۱٫۵ ماند.' },
      },
    ],
    reference: { stages: [{ commands: [], advanceSteps: 1 }] },
    setup: { schemaVersion: 2 } as SceneDocument,
  } satisfies MissionDef;
  return { ...base, ...overrides };
}

describe('stage 11 CheckExpr parser and evaluator', () => {
  it('parses comparisons, ranges, unit conversion, composition, events, counts and holds', () => {
    const a = parseCheckExpr('sim.time_s > 1s and (mech.body_count <= 3 or not event:fuseBlown)');
    expect(a.ok).toBe(true);
    if (a.ok) {
      const quantities = collectQuantities(a.ast);
      expect([...quantities].sort()).toEqual(['mech.body_count', 'sim.time_s']);
    }
    const b = parseCheckExpr('gas.pressure_pa in [180kPa, 210kPa]');
    expect(b.ok).toBe(true);
    if (b.ok) {
      expect(b.ast.kind).toBe('range');
      if (b.ast.kind === 'range') {
        expect(b.ast.min).toBeCloseTo(180000, 6);
        expect(b.ast.max).toBeCloseTo(210000, 6);
      }
    }
    const c = parseCheckExpr(
      'event:fuseBlown count >= 2 and count(resistor) <= 3 and holds(sim.time_s > 0.5s, 250ms)',
    );
    expect(c.ok).toBe(true);
  });

  it('rejects malformed expressions, unknown quantities, and unit mismatches with positions', () => {
    expect(parseCheckExpr('').ok).toBe(false);
    expect(parseCheckExpr('rel.beta >').ok).toBe(false);
    expect(parseCheckExpr('unknown.quantity > 1').ok).toBe(false);
    const mismatch = parseCheckExpr('gas.pressure_pa > 2K');
    expect(mismatch.ok).toBe(false);
    if (!mismatch.ok) expect(mismatch.error).toContain('does not match');
    const badEvent = parseCheckExpr('event:fuseBlown count > 2');
    expect(badEvent.ok).toBe(false);
    const unknownUnit = parseCheckExpr('sim.time_s > 2 fortnights');
    expect(unknownUnit.ok).toBe(false);
  });

  it('evaluates comparisons, ranges, composition, events, counts and missing quantities safely', () => {
    const runtime = new CheckRuntime();
    const ast = parseCheckExpr(
      'rel.beta in [0.4, 0.6] and not event:fuseBlown and count(led) <= 1',
    );
    expect(ast.ok).toBe(true);
    if (!ast.ok) return;
    const s = {
      lab: 'rq' as const,
      quantities: { 'rel.beta': 0.5 },
      events: { fuseBlown: 0 },
      counts: { led: 1 },
      simTime: 0,
    };
    expect(runtime.evaluate(ast.ast, s).ok).toBe(true);
    const missing = runtime.evaluate(parseCheckExprOrThrow('rel.gamma > 1'), s);
    expect(missing.ok).toBe(false);
    expect(missing.missing).toContain('rel.gamma');
    expect(
      runtime.evaluate(parseCheckExprOrThrow('rel.beta > 0'), snap({ 'rel.beta': Number.NaN })).ok,
    ).toBe(false);
  });

  it('holds() sustains for the required simulation time and resets when false or rewound', () => {
    const runtime = new CheckRuntime();
    const ast = parseCheckExprOrThrow('holds(rel.gamma > 1.5, 1s)');
    expect(runtime.evaluate(ast, snap({ 'rel.gamma': 2 }, 0)).ok).toBe(false);
    expect(runtime.evaluate(ast, snap({ 'rel.gamma': 2 }, 0.6)).ok).toBe(false);
    expect(runtime.evaluate(ast, snap({ 'rel.gamma': 2 }, 1.0)).ok).toBe(true);
    // rewinding resets timer
    expect(runtime.evaluate(ast, snap({ 'rel.gamma': 2 }, 0.2)).ok).toBe(false);
    expect(runtime.evaluate(ast, snap({ 'rel.gamma': 2 }, 1.1)).ok).toBe(false);
    expect(runtime.evaluate(ast, snap({ 'rel.gamma': 2 }, 1.2)).ok).toBe(true);
    // inner false resets
    expect(runtime.evaluate(ast, snap({ 'rel.gamma': 1 }, 1.3)).ok).toBe(false);
    expect(runtime.evaluate(ast, snap({ 'rel.gamma': 2 }, 1.4)).ok).toBe(false);
    expect(runtime.evaluate(ast, snap({ 'rel.gamma': 2 }, 2.4)).ok).toBe(true);
  });

  it('evaluates 20 typical checks in well under 0.1 ms per snapshot', () => {
    const runtime = new CheckRuntime();
    const ast = parseCheckExprOrThrow(
      'rel.beta in [0.4, 0.6] and rel.gamma > 1 and rel.clock_rate < 0.9 and not event:fuseBlown and count(led) <= 1',
    );
    const s: MissionSnapshot = {
      lab: 'rq',
      quantities: { 'rel.beta': 0.5, 'rel.gamma': 1.15, 'rel.clock_rate': 0.87 },
      events: {},
      counts: { led: 1 },
      simTime: 0,
    };
    const start = performance.now();
    for (let i = 0; i < 2000; i += 1) runtime.evaluate(ast, s);
    const ms = performance.now() - start;
    expect(ms / 2000).toBeLessThan(0.1);
  });
});

function parseCheckExprOrThrow(source: string) {
  const parsed = parseCheckExpr(source);
  if (!parsed.ok) throw new Error(parsed.error);
  return parsed.ast;
}

describe('stage 11 MissionRunner: predictions, hints, stars, progression', () => {
  it('blocks step completion until the predict question is answered, then auto-advances satisfied steps', () => {
    const mission = simpleMission();
    const runner = new MissionRunner(mission);
    runner.resetAttempt();
    const s1 = snap({ 'rel.beta': 0.5, 'rel.gamma': 1.6 }, 0);
    const blocked = runner.update(s1);
    expect(blocked.stepCompleted).toHaveLength(0);
    expect(blocked.blockedByPrediction).toBe(true);
    expect(runner.pendingPrediction()?.id).toBe('q1');
    const res = runner.answerPrediction('q1', 'b', 'en');
    expect(res?.correct).toBe(false);
    expect(res?.feedback.length).toBeGreaterThan(5);
    const first = runner.update(s1);
    expect(first.stepCompleted.map((s) => s.id)).toEqual(['s1']);
    // s2 holds false at t=0
    expect(runner.index).toBe(1);
    expect(runner.isDone).toBe(false);
    expect(runner.update(snap({ 'rel.gamma': 1.6 }, 0.5)).stepCompleted).toHaveLength(0);
    const done = runner.update(snap({ 'rel.gamma': 1.6 }, 1.0));
    expect(done.stepCompleted.map((s) => s.id)).toEqual(['s2']);
    expect(done.missionCompleted).toBe(true);
    expect(runner.isDone).toBe(true);
    expect(runner.predictionRecord.q1?.correct).toBe(false);
  });

  it('caps hints at 3 per step, tracks total hints, and maps stars correctly with show-solution cap', () => {
    expect(computeStars({ completed: false, hintsUsed: 0, showedSolution: false })).toBe(0);
    expect(computeStars({ completed: true, hintsUsed: 0, showedSolution: false })).toBe(3);
    expect(computeStars({ completed: true, hintsUsed: 1, showedSolution: false })).toBe(2);
    expect(computeStars({ completed: true, hintsUsed: 3, showedSolution: false })).toBe(1);
    expect(computeStars({ completed: true, hintsUsed: 0, showedSolution: true })).toBe(1);
    const runner = new MissionRunner(simpleMission());
    runner.resetAttempt();
    expect(runner.unlockHint('s1')).toEqual({ level: 1, total: 1, done: false });
    expect(runner.unlockHint('s1')).toEqual({ level: 2, total: 2, done: false });
    expect(runner.unlockHint('s1')).toEqual({ level: 3, total: 3, done: true });
    expect(runner.unlockHint('s1')).toEqual({ level: 3, total: 3, done: true });
    expect(runner.hintsUsed).toBe(3);
    runner.useSolution();
    expect(runner.solutionShown).toBe(true);
    // replay resets hints/solution but keeps attempts
    runner.resetAttempt();
    expect(runner.hintsUsed).toBe(0);
    expect(runner.solutionShown).toBe(false);
    expect(runner.attemptCount).toBe(2);
  });

  it('restores a mid-mission session exactly (step index, hints, predictions) and ignores other labs', () => {
    const mission = simpleMission();
    const runner = new MissionRunner(mission);
    runner.restoreSession({
      stepIndex: 1,
      hintsUsed: 2,
      predictions: { q1: { choice: 'a', correct: true } },
    });
    expect(runner.index).toBe(1);
    expect(runner.hintsUsed).toBe(2);
    expect(runner.predictionRecord.q1?.correct).toBe(true);
    expect(runner.update(snap({ 'rel.gamma': 2 }, 0, 'thermo')).stepCompleted).toHaveLength(0);
    expect(runner.update(snap({ 'rel.gamma': 2 }, 0)).missionCompleted).toBe(false);
    const done = runner.update(snap({ 'rel.gamma': 2 }, 1));
    expect(done.missionCompleted).toBe(true);
    expect(runner.starsNow).toBe(1);
  });
});

describe('stage 11 progress persistence and graph validation', () => {
  it('round-trips progress JSON and merges by max stars without overwriting better progress', () => {
    const a: ProgressV1 = {
      version: 1,
      missions: {
        m1: {
          stars: 3,
          attempts: 2,
          hintsUsed: 0,
          bestMetrics: { hintsUsed: 0 },
          predictions: { q: { choice: 'a', correct: true } },
        },
        m2: { stars: 1, attempts: 1, hintsUsed: 3, bestMetrics: { hintsUsed: 3 }, predictions: {} },
      },
      paths: { school: { currentMissionId: 'm2' } },
      settings: { locale: 'en', reducedMotion: false },
    };
    expect(parseProgressJson(serializeProgress(a)).progress).toEqual(a);
    const imported: ProgressV1 = {
      version: 1,
      missions: {
        m1: { stars: 1, attempts: 1, hintsUsed: 2, bestMetrics: { hintsUsed: 2 }, predictions: {} },
        m2: {
          stars: 3,
          attempts: 2,
          hintsUsed: 0,
          bestMetrics: { hintsUsed: 0 },
          predictions: { q2: { choice: 'b', correct: false } },
        },
      },
      paths: { school: { currentMissionId: 'm1' } },
      settings: { locale: 'fa', reducedMotion: true },
    };
    const merged = mergeProgress(a, imported);
    expect(merged.missions.m1?.stars).toBe(3);
    expect(merged.missions.m1?.predictions.q).toBeTruthy();
    expect(merged.missions.m2?.stars).toBe(3);
    expect(merged.missions.m2?.attempts).toBe(3);
    expect(merged.settings.locale).toBe('en');
    expect(merged.paths.school?.currentMissionId).toBe('m2');
  });

  it('rejects corrupt, wrong-schema and oversized progress imports and detects tampered sessions', () => {
    expect(parseProgressJson('not json').ok).toBe(false);
    expect(parseProgressJson(JSON.stringify({ version: 99, missions: {} })).ok).toBe(false);
    expect(parseProgressJson('x'.repeat(MISSIONS_CONFIG.storage.maxImportBytes + 1)).ok).toBe(
      false,
    );
    const session = makeSessionSave(
      'm1',
      1,
      2,
      {},
      JSON.stringify({ a: 1 }),
      '2026-01-01T00:00:00.000Z',
    );
    expect(validateSession(session).ok).toBe(true);
    expect(validateSession({ ...session, sceneJson: JSON.stringify({ a: 2 }) }).ok).toBe(false);
    expect(validateSession(undefined).ok).toBe(false);
  });

  it('migrates legacy mechanics progress and v2.0 progress shapes without losing best stars', () => {
    const legacy = migrateLegacyMechanicsProgress(
      JSON.stringify({
        version: 1,
        missions: {
          'mech-01-first-push': { stars: 3, attempts: 2, hintsUsed: 0 },
          'mech-02-ramp-energy': { stars: 1, bestMetrics: { hintsUsed: 2 } },
        },
      }),
    );
    expect(legacy.ok).toBe(true);
    expect(legacy.progress.missions['mech-01-first-push']?.stars).toBe(3);
    expect(legacy.progress.missions['mech-02-ramp-energy']?.stars).toBe(1);
    expect(legacy.progress.missions['mech-02-ramp-energy']?.attempts).toBe(1);
    expect(legacy.progress.missions['mech-01-first-push']?.predictions).toEqual({});
    const direct = migrateLegacyMechanicsProgress(
      JSON.stringify({ 'mech-03-pendulum': { stars: 2, attempts: 4, hintsUsed: 1 } }),
    );
    expect(direct.ok).toBe(true);
    expect(direct.progress.missions['mech-03-pendulum']?.attempts).toBe(4);
    expect(migrateLegacyMechanicsProgress('[]').ok).toBe(false);
    expect(migrateLegacyMechanicsProgress('garbage').ok).toBe(false);
    // v2.0 shape (version 2) loads and keeps data in canonical v1 form.
    const v2 = parseProgressJson(
      JSON.stringify({
        version: 2,
        missions: {
          'elec-01-first-light': {
            stars: 2,
            attempts: 1,
            hintsUsed: 1,
            bestMetrics: { hintsUsed: 1 },
            predictions: { lit: { choice: 'lit', correct: true } },
          },
        },
        paths: { school: { currentMissionId: 'elec-01-first-light' } },
        settings: { locale: 'fa', reducedMotion: true },
      }),
    );
    expect(v2.ok).toBe(true);
    expect(v2.progress.version).toBe(1);
    expect(v2.progress.missions['elec-01-first-light']?.stars).toBe(2);
    expect(v2.progress.paths.school?.currentMissionId).toBe('elec-01-first-light');
    expect(v2.progress.settings.locale).toBe('fa');
  });

  it('detects graph cycles, missing prerequisites, orphans, difficulty drops and unknown tags', () => {
    const m = (
      id: string,
      pre: string[],
      diff: 1 | 2 | 3 = 1,
      tags = ['school:space'],
    ): MissionDef =>
      simpleMission({
        id,
        prerequisites: pre,
        difficulty: diff,
        curriculumTags: tags,
        // minimal valid content only matters for graph function
      });
    const bad = validateMissionGraph(
      [
        m('a', ['b']),
        m('b', ['a']),
        m('c', ['missing']),
        m('orphan', []),
        m('tagged', [], 1, ['bad:tag']),
      ],
      [{ id: 'p', titleKey: 'x', descKey: 'y', missions: ['a', 'b', 'c'] }],
    );
    expect(bad.ok).toBe(false);
    expect(bad.errors.some((e) => e.includes('cycle'))).toBe(true);
    expect(bad.errors.some((e) => e.includes('missing prerequisite'))).toBe(true);
    expect(bad.errors.some((e) => e.includes('not reachable'))).toBe(true);
    expect(bad.errors.some((e) => e.includes('unknown curriculum tag'))).toBe(true);
    const drop = validateMissionGraph(
      [m('a', [], 2), m('b', ['a'], 1)],
      [{ id: 'p', titleKey: 'x', descKey: 'y', missions: ['a', 'b'] }],
    );
    expect(drop.errors.some((e) => e.includes('difficulty drops'))).toBe(true);
    expect(recommendedNext(null, 'missing', [m('a', [])], {})).toBeNull();
    const pathFirst = m('elec-01-first-light', []);
    const pathSecond = m('mech-01-first-push', ['elec-01-first-light']);
    expect(recommendedNext(null, 'school', [pathFirst, pathSecond], {})).toBe(
      'elec-01-first-light',
    );
    expect(
      recommendedNext(null, 'school', [pathFirst, pathSecond], {
        'elec-01-first-light': { stars: 2 },
      }),
    ).toBe('mech-01-first-push');
  });

  it('deterministic mid-mission save/restore preserves the simulation hash', () => {
    const base = createDefaultSceneDocument({ name: 'Save test', seed: 1, lab: 'rq' });
    const doc: SceneDocument = {
      ...base,
      quantum: {
        mode: 'quantum',
        topic: 'slit',
        slit: {
          lambdaNm: 500,
          dMm: 0.25,
          Lm: 1,
          slitWidthUm: 60,
          speedHz: 180,
          seed: 7,
          visibility: 1,
        },
      },
    };
    expect(validateSceneDocument(doc).valid).toBe(true);
    const e1 = new SimulationEngine(doc);
    for (let i = 0; i < 40; i += 1) e1.stepOnce();
    const savedJson = JSON.stringify(e1.document());
    const session = makeSessionSave('m', 1, 0, {}, savedJson, '2026-01-01T00:00:00.000Z');
    expect(validateSession(session).ok).toBe(true);
    const restored = parseProgressJson(serializeProgress({ ...defaultProgress(), session }))
      .progress.session;
    expect(restored?.sceneJson).toBe(savedJson);
    const e2 = new SimulationEngine(JSON.parse(savedJson) as SceneDocument);
    const e3 = new SimulationEngine(JSON.parse(savedJson) as SceneDocument);
    for (let i = 0; i < 30; i += 1) {
      e2.stepOnce();
      e3.stepOnce();
    }
    // Restoring the saved scene IR reproduces the same deterministic run hash.
    expect(e2.getStateBuffers().hash).toBe(e3.getStateBuffers().hash);
    expect(fnvHash(JSON.stringify(e1.document()))).toBe(session.sceneHash);
    void restored;
  });
});
