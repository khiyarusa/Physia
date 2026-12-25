import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { snapshotFromState } from '../../src/app/mechanics/helpers';
import { MISSIONS_CONFIG } from '../../src/config/missions';
import { parseCheckExpr } from '../../src/missions/check-expr';
import { MissionRunner } from '../../src/missions/engine';
import { validateMissionGraph } from '../../src/missions/graph';
import {
  mapElectricity,
  mapFluids,
  mapGravity,
  mapMechanics,
  mapRq,
  mapThermo,
  mapWaves,
} from '../../src/missions/lab-mappers';
import { parseMission } from '../../src/missions/model';
import { SimulationEngine } from '../../src/sim/engine';
import { ensureRapier } from '../../src/sim/solvers/rapier/init';
import { validateSceneDocument } from '../../src/sim/validation';
import type { MissionDef, MissionSnapshot } from '../../src/missions/types';
import type { SceneDocument } from '../../src/sim/ir';

const DIR = path.resolve(process.cwd(), MISSIONS_CONFIG.content.directory);

function loadAll(): MissionDef[] {
  const files = fs
    .readdirSync(DIR)
    .filter((f) => f.endsWith('.mission.json'))
    .sort();
  const out: MissionDef[] = [];
  for (const file of files) {
    const raw = JSON.parse(fs.readFileSync(path.join(DIR, file), 'utf8')) as unknown;
    const parsed = parseMission(raw);
    if (!parsed.ok || !parsed.mission) {
      throw new Error(`${file}: ${parsed.errors.map((e) => `${e.path}: ${e.message}`).join('; ')}`);
    }
    out.push(parsed.mission);
  }
  return out;
}

const MISSIONS = loadAll();

function resolveModelCardRef(ref: string): boolean {
  const [lab, target] = ref.split(':');
  if (!lab || !target) return false;
  if (lab === 'mechanics') {
    const src = fs.readFileSync(
      path.resolve(process.cwd(), 'src/labs/mechanics/experiments.ts'),
      'utf8',
    );
    return src.includes(`id: '${target}'`);
  }
  return fs.existsSync(path.resolve(process.cwd(), 'src/content', lab, target));
}

function snapshotFor(
  engine: SimulationEngine,
  doc: SceneDocument,
  mission: MissionDef,
  stage?: { extras?: { probeX?: number; probeY?: number } },
): MissionSnapshot {
  doc = engine.document();
  const buffers = engine.getStateBuffers();
  const simTime = buffers.simTime;
  if (mission.lab === 'mechanics') {
    const snapshot = snapshotFromState(doc, buffers.curr);
    const diag = engine.mechanicsDiagnostics();
    const masses = new Map<string, number>();
    if (diag) for (const b of diag.bodies) masses.set(b.entityId, b.mass);
    return mapMechanics(doc, snapshot.transforms, snapshot.velocities, masses, diag, simTime);
  }
  if (mission.lab === 'gravity') {
    const diag = engine.gravityDiagnostics();
    if (!diag) throw new Error('gravity diag missing');
    return mapGravity(doc, diag);
  }
  if (mission.lab === 'fluids') {
    const diag = engine.fluidDiagnostics();
    if (!diag) throw new Error('fluid diag missing');
    return mapFluids(doc, diag, stage?.extras ?? {});
  }
  if (mission.lab === 'waves') {
    const diag = engine.waveDiagnostics();
    if (!diag) throw new Error('wave diag missing');
    return mapWaves(
      doc,
      diag,
      stage?.extras?.probeX !== undefined ? { probeX: stage.extras.probeX } : {},
    );
  }
  if (mission.lab === 'electricity') {
    const diag = engine.electricityDiagnostics();
    if (!diag) throw new Error('electricity diag missing');
    return mapElectricity(doc, diag, { simTime });
  }
  if (mission.lab === 'thermo') {
    const diag = engine.thermoDiagnostics();
    if (!diag) throw new Error('thermo diag missing');
    return mapThermo(doc, diag, { simTime });
  }
  const diag = engine.rqDiagnostics();
  if (!diag) throw new Error('rq diag missing');
  return mapRq(doc, diag, { simTime });
}

function autoPredict(runner: MissionRunner): void {
  let guard = 0;
  while (guard < 10) {
    const pending = runner.pendingPrediction();
    if (!pending) break;
    const correct = pending.options.find((o) => o.correct === true);
    if (!correct) throw new Error(`no correct option in ${pending.id}`);
    runner.answerPrediction(pending.id, correct.id, 'en');
    guard += 1;
  }
}

beforeAll(async () => {
  await ensureRapier();
});

describe('stage 11 mission content', () => {
  it('ships 27 hand-authored missions covering all 7 labs with valid schema, fa+en, hints and predicts', () => {
    expect(MISSIONS).toHaveLength(27);
    const ids = new Set(MISSIONS.map((m) => m.id));
    expect(ids.size).toBe(27);
    const labs = new Set(MISSIONS.map((m) => m.lab));
    expect([...labs].sort()).toEqual([...MISSIONS_CONFIG.labs].sort());
    let withPredict = 0;
    for (const m of MISSIONS) {
      expect(m.steps.length).toBeGreaterThanOrEqual(2);
      expect(m.steps.length).toBeLessThanOrEqual(5);
      expect(m.predict.length).toBeGreaterThanOrEqual(1);
      withPredict += m.predict.length > 0 ? 1 : 0;
      expect(resolveModelCardRef(m.modelCardRef), `${m.id} modelCardRef`).toBe(true);
      for (const s of m.steps) {
        expect(s.hints).toHaveLength(3);
        const parsed = parseCheckExpr(s.check);
        expect(parsed.ok, `${m.id}/${s.id}: ${parsed.ok ? '' : parsed.error}`).toBe(true);
      }
      for (const q of m.predict) {
        expect(q.options.filter((o) => o.correct === true)).toHaveLength(1);
        for (const o of q.options) {
          if (o.correct !== true) {
            expect(o.feedback, `${m.id}/${q.id}/${o.id} feedback`).toBeTruthy();
            expect(o.feedback?.fa.length ?? 0).toBeGreaterThan(6);
          }
        }
      }
      const validation = validateSceneDocument(m.setup);
      expect(validation.valid, `${m.id} setup invalid`).toBe(true);
    }
    expect(withPredict / MISSIONS.length).toBeGreaterThanOrEqual(
      MISSIONS_CONFIG.content.minPredictShare,
    );
  });

  it('validates the curriculum graph, prerequisites, difficulty ordering and path coverage', () => {
    const result = validateMissionGraph(MISSIONS);
    expect(result.errors).toEqual([]);
    expect(result.ok).toBe(true);
  });

  it('replays every reference solution headlessly and proves all steps pass with at least 2-star elegance', () => {
    for (const mission of MISSIONS) {
      const runner = new MissionRunner(mission);
      runner.resetAttempt();
      let doc = JSON.parse(JSON.stringify(mission.setup)) as SceneDocument;
      let engine = new SimulationEngine(doc);
      const initialSnapshot = snapshotFor(engine, doc, mission);
      autoPredict(runner);
      const initialEvents = runner.update(initialSnapshot);
      expect(runner.isDone, `${mission.id} must not start completed`).toBe(false);
      expect(
        initialEvents.stepCompleted.length,
        `${mission.id} must not auto-complete step 0 from setup`,
      ).toBe(0);
      let completedSteps = 0;
      for (let si = 0; si < mission.steps.length; si += 1) {
        const stage = mission.reference.stages[si] ?? mission.reference.stages.at(-1);
        expect(stage, `${mission.id} missing reference stage ${si}`).toBeTruthy();
        if (!stage) break;
        if (stage.doc) {
          const v = validateSceneDocument(stage.doc);
          expect(v.valid, `${mission.id} stage ${si} doc invalid`).toBe(true);
          doc = v.doc!;
          engine = new SimulationEngine(doc);
        }
        for (const cmd of stage.commands ?? []) {
          const res = engine.applyCommand(cmd);
          expect(res.ok, `${mission.id} stage ${si} command ${cmd.type} failed`).toBe(true);
        }
        const evalNow = () => {
          autoPredict(runner);
          const snap = snapshotFor(engine, doc, mission, stage as never);
          const events = runner.update(snap);
          completedSteps += events.stepCompleted.length;
          return events;
        };
        evalNow();
        const steps = stage.advanceSteps ?? 0;
        for (let k = 0; k < steps; k += 1) {
          if (runner.index > si) break;
          engine.stepOnce();
          evalNow();
        }
        expect(
          runner.index > si,
          `${mission.id} step ${si} (${mission.steps[si]?.id}) did not complete after reference stage ${si}; diag=${JSON.stringify(snapshotFor(engine, doc, mission, stage as never).quantities)}`,
        ).toBe(true);
      }
      expect(runner.isDone, `${mission.id} not complete`).toBe(true);
      expect(
        runner.starsNow,
        `${mission.id} stars (hints=${runner.hintsUsed}, done=${runner.isDone})`,
      ).toBeGreaterThanOrEqual(2);
      expect(
        completedSteps,
        `${mission.id} completedSteps events=${completedSteps}/${mission.steps.length}`,
      ).toBe(mission.steps.length);
    }
  }, 120_000);
});
