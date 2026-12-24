import { beforeAll, describe, expect, it } from 'vitest';
import {
  buildGravityProbeCsv,
  measuredPeriodFromSamples,
  type GravityProbeRow,
} from '../../src/app/gravity/csv';
import { makeFormatters } from '../../src/app/gravity/format';
import {
  buildEditorScene,
  buildGuidedStarOnlyScene,
  buildTransformsMap,
  gravityEnv,
  makeCircularVelocity,
  makeEscapeVelocity,
  pickBodyByRay,
  relativeToPrimary,
  scaleFactorOf,
  suggestNewBody,
  type FrameState,
} from '../../src/app/gravity/helpers';
import { GRAVITY_CONFIG } from '../../src/config/gravity';
import { en } from '../../src/i18n/en';
import { fa } from '../../src/i18n/fa';
import { appendSpawnResult, createSandboxDocument } from '../../src/labs/sandbox/editor';
import { getTool, SANDBOX_TOOLS } from '../../src/labs/sandbox/registry';
import { SimulationEngine } from '../../src/sim/engine';
import { GravitySystem } from '../../src/sim/gravity/core';
import { gravityBodyFromEntity, gravityOptionsFromDoc } from '../../src/sim/gravity/solver';
import { ensureRapier } from '../../src/sim/solvers/rapier/init';
import { validateSceneDocument } from '../../src/sim/validation';
import type { GravityBodyState } from '../../src/sim/gravity/core';
import type { SceneDocument, Vec3 } from '../../src/sim/ir';

beforeAll(async () => {
  await ensureRapier();
});

const t = (key: string) => en[key as keyof typeof en] ?? key;

describe('stage 05 gravity lab helpers', () => {
  it('formatters use view-only display units for time, distance, speed and mass', () => {
    const f = makeFormatters(
      (v, o) => String(Number(v.toFixed(o?.maximumFractionDigits ?? 3))),
      t as never,
      'en',
    );
    expect(f.time(92.4 * 60)).toContain('h');
    expect(f.time(2 * 86_400)).toContain('d');
    expect(f.time(365.25 * 86_400)).toContain('yr');
    expect(f.distance(6_771_000)).toContain('km');
    expect(f.distance(149_597_870_700)).toContain('AU');
    expect(f.speed(11_190)).toBe('11.19 km/s');
    expect(f.mass(1.98847e30)).toContain('M☉');
    expect(f.mass(5.9722e24)).toContain('M⊕');
    expect(f.energy(-4.4e8)).toContain('J/kg');
  });

  it('orbit editor starter and guided scene carry honest scales and Kepler check', () => {
    const editor = buildEditorScene();
    expect(editor.gravity?.G).toBe(GRAVITY_CONFIG.G);
    const env = gravityEnv(editor);
    expect(env.G).toBe(GRAVITY_CONFIG.G);
    expect(scaleFactorOf(editor)).toBeGreaterThan(1e9);
    expect(editor.meta?.preset?.source).toMatch(/frozen primary|Newtonian/i);
    expect(editor.meta?.preset?.notesFa?.length).toBeGreaterThan(10);
    expect(editor.meta?.preset?.notesEn?.length).toBeGreaterThan(10);
    const guided = buildGuidedStarOnlyScene();
    expect(guided.entities).toHaveLength(1);
    expect(guided.entities[0]?.id).toBe('editor-star');
    expect(guided.meta?.preset?.id).toBe('guided');
    // state-vector elements for the starter planet are circular at 1 AU
    const bodyStates: GravityBodyState[] = editor.entities
      .filter((e) => e.kind === 'grav-body')
      .map((e) => ({
        id: e.id,
        position: e.position,
        velocity: e.velocity,
        massKg: e.params.massKg ?? 0,
        alive: true,
        fixed: e.bodyType === 'fixed',
        displayRadiusM: e.params.displayRadiusM ?? 1,
        physicalRadiusM: e.params.physicalRadiusM ?? 0,
        color: e.appearance.color,
        trail: true,
        kind: (e.options?.bodyKind as string) ?? 'body',
      }));
    const rel = relativeToPrimary('editor-planet', bodyStates, GRAVITY_CONFIG.G);
    expect(rel).not.toBeNull();
    expect(rel?.elements.bound).toBe(true);
    expect(rel?.elements.e ?? 1).toBeLessThan(1e-4);
    const au = GRAVITY_CONFIG.constants.auM;
    expect(Math.abs((rel?.elements.a ?? 0) - au) / au).toBeLessThan(1e-3);
    expect(rel?.elements.period ?? 0).toBeGreaterThan(31_000_000);
  });

  it('make circular / make escape set velocity from formulas; energy sign flips as expected', () => {
    const editor = buildEditorScene();
    const states: GravityBodyState[] = editor.entities.map((e) => ({
      id: e.id,
      position: e.position,
      velocity: e.velocity,
      massKg: e.params.massKg ?? 0,
      alive: true,
      fixed: e.bodyType === 'fixed',
      displayRadiusM: e.params.displayRadiusM ?? 1,
      physicalRadiusM: e.params.physicalRadiusM ?? 0,
      color: e.appearance.color,
      trail: true,
      kind: (e.options?.bodyKind as string) ?? 'body',
    }));
    const rel = relativeToPrimary('editor-planet', states, GRAVITY_CONFIG.G)!;
    const pv = rel.primary!.velocity;
    const circ = makeCircularVelocity(rel, pv);
    const e =
      0.5 * Math.hypot(circ[0] - pv[0], circ[1] - pv[1], circ[2] - pv[2]) ** 2 -
      rel.mu / Math.hypot(...rel.relPosition);
    expect(e).toBeLessThan(0);
    states[1] = { ...states[1]!, velocity: circ };
    const rel2 = relativeToPrimary('editor-planet', states, GRAVITY_CONFIG.G)!;
    expect(rel2.elements.e).toBeLessThan(1e-6);
    const esc = makeEscapeVelocity(rel2, pv, 1.01);
    states[1] = { ...states[1]!, velocity: esc };
    const rel3 = relativeToPrimary('editor-planet', states, GRAVITY_CONFIG.G)!;
    expect(rel3.elements.specificEnergy).toBeGreaterThan(0);
    expect(rel3.elements.escaping).toBe(true);
  });

  it('suggested body adapts to scaled vs SI presets and ray picking finds projected bodies', () => {
    const editor = buildEditorScene();
    const normal = suggestNewBody(editor, [1e11, 0, 0], 'body-9');
    expect(normal.params.massKg ?? 0).toBeGreaterThan(1e20);
    const scaledDoc: SceneDocument = {
      ...editor,
      gravity: { ...gravityEnv(editor), G: 1 },
      meta: {
        ...editor.meta,
        tags: editor.meta?.tags ?? [],
        preset: { ...editor.meta!.preset!, scaleFactor: 1 },
      },
    };
    const scaled = suggestNewBody(scaledDoc, [4, 0, 0], 'body-10');
    expect(scaled.params.massKg).toBe(1);
    expect(scaleFactorOf(scaledDoc)).toBe(1);
    const states = new Map<string, GravityBodyState>(
      editor.entities
        .filter((e) => e.kind === 'grav-body')
        .map((e) => [
          e.id,
          {
            id: e.id,
            position: e.position,
            velocity: e.velocity,
            massKg: e.params.massKg ?? 0,
            alive: true,
            fixed: e.bodyType === 'fixed',
            displayRadiusM: e.params.displayRadiusM ?? 1,
            physicalRadiusM: 0,
            color: e.appearance.color,
            trail: true,
            kind: 'planet',
          },
        ]),
    );
    const sf = scaleFactorOf(editor);
    const pScene = editor.entities.find((e) => e.id === 'editor-planet')!.position[0] / sf;
    const picked = pickBodyByRay(states, [pScene + 0.1, 0, 0], [-1, 0, 0], sf);
    expect(picked).toBe('editor-planet');
    const frame: FrameState = {
      frame: 'inertial',
      followPosition: null,
      rotatingAngle: 0,
      rotatingCenter: [0, 0, 0],
    };
    const transforms = buildTransformsMap(editor, states, frame, scaleFactorOf(editor));
    expect(transforms.get('editor-planet')?.position[0]).toBeCloseTo(10, 5);
  });

  it('probe CSV has metadata header and rows; measured period finds radial minima for eccentric orbit', () => {
    const samples: GravityProbeRow[] = Array.from({ length: 30 }, (_, i) => {
      const tSec = i * 100;
      const distanceM = 2 - Math.cos((i / 10) * 2 * Math.PI) * 0.5;
      return {
        timeSec: tSec,
        distanceM,
        speedMps: 1 + i * 0.01,
        specificEnergy: -0.5,
        angularMomentum: 1.2,
        periodSec: 1000,
      };
    });
    const csv = buildGravityProbeCsv(samples, {
      sceneId: 'scene-1',
      sceneName: 'Test scene',
      bodyId: 'planet',
      primary: 'star',
      G: GRAVITY_CONFIG.G,
      softeningM: 0,
      integrator: 'leapfrog',
      dtSeconds: 0.01,
    });
    const lines = csv.trim().split('\n');
    expect(lines[0]).toContain('# Physia gravity probe');
    expect(lines[1]).toContain('G=6.6743e-11');
    expect(lines[2]).toBe(
      't_s,distance_m,speed_mps,specific_energy_j_per_kg,angular_momentum_m2_per_s,kepler_period_s',
    );
    expect(lines).toHaveLength(33);
    expect(lines[3]).toContain('0.00000000000');
    const period = measuredPeriodFromSamples(samples);
    expect(period).toBeCloseTo(1000, -1);
    const circular = samples.map((s) => ({ ...s, distanceM: 2 }));
    expect(measuredPeriodFromSamples(circular)).toBeNull();
  });

  it('i18n glossary strings exist in both languages for Kepler/tidal/visual-model terms', () => {
    for (const key of [
      'grav.inspector.periapsis',
      'grav.inspector.apoapsis',
      'grav.frame.barycentre',
      'grav.chip.softening',
      'grav.overlay.gridLabel',
      'grav.overlay.lensingLabel',
      'grav.lagrange.rotating',
      'sandbox.model.gravAttractor',
    ] as const) {
      expect(en[key].length).toBeGreaterThan(4);
      expect(fa[key].length).toBeGreaterThan(2);
      expect(fa[key]).not.toBe(en[key]);
    }
  });
});

describe('stage 05 sandbox gravity palette and mixed-scene limitation', () => {
  it('registers 9 grav.* tools, spawns valid documents, and preserves uniform-gravity sandbox scenes', () => {
    const gravTools = SANDBOX_TOOLS.filter((tool) => tool.toolId.startsWith('grav.'));
    expect(gravTools.map((tool) => tool.toolId)).toEqual([
      'grav.star',
      'grav.planet',
      'grav.moon',
      'grav.asteroid',
      'grav.blackhole',
      'grav.comet',
      'grav.testParticle',
      'grav.burnMarker',
      'grav.lagrangeMarker',
    ]);
    let doc = createSandboxDocument({ name: 'mixed', seed: 41 });
    for (const id of ['grav.star', 'grav.planet', 'grav.testParticle', 'grav.burnMarker']) {
      const tool = getTool(id)!;
      const result = tool.spawn({ id, position: [2, 1, 0], rotationDeg: 0, doc });
      doc = appendSpawnResult(doc, result);
      expect(validateSceneDocument(doc).valid, id).toBe(true);
    }
    const mixedNote = en['sandbox.model.gravAttractor'];
    expect(mixedNote).toMatch(/Tidal torque.*NOT modelled/i);
    // Pure uniform-gravity sandbox document has no grav.* entities and stays Rapier/unchanged
    const plain = createSandboxDocument({ name: 'plain', seed: 42 });
    expect(plain.entities.every((e) => !(e.toolId ?? '').startsWith('grav.'))).toBe(true);
    expect(plain.environment.gravity).toEqual([0, -9.81, 0]);
  });

  it('mixed scene: rigid body feels summed point-mass gravity from a grav.star attractor at its COM', () => {
    const base = createSandboxDocument({ name: 'attract', seed: 43 });
    // Remove floor so the only motion is attraction; place star far left and dynamic box right
    const toolStar = getTool('grav.star')!;
    const toolParticle = getTool('grav.testParticle')!;
    const spawnedStar = toolStar.spawn({
      id: 'star',
      position: [-5, 5, 0],
      rotationDeg: 0,
      doc: base,
    });
    let doc = appendSpawnResult(base, spawnedStar);
    // reduce star mass to a reasonable test mass and remove floor
    doc.entities = doc.entities
      .filter((e) => e.id !== 'floor')
      .map((e) =>
        e.id === spawnedStar.mainId
          ? { ...e, params: { ...e.params, massKg: 1e12 }, position: [-5, 5, 0] as Vec3 }
          : e,
      );
    const spawnedParticle = toolParticle.spawn({
      id: 'test',
      position: [5, 5, 0],
      rotationDeg: 0,
      doc,
    });
    doc = appendSpawnResult(doc, spawnedParticle);
    doc.entities = doc.entities.map((e) =>
      e.id === spawnedParticle.mainId
        ? {
            ...e,
            position: [5, 5, 0] as Vec3,
            velocity: [0, 0, 0] as Vec3,
            params: { ...e.params, mass: 1 },
          }
        : e,
    );
    const validation = validateSceneDocument(doc);
    expect(validation.valid).toBe(true);
    const engine = new SimulationEngine(doc);
    for (let i = 0; i < 120; i += 1) engine.stepOnce();
    const buffers = engine.getStateBuffers();
    const ids = engine.entityIdsInSlotOrder();
    const idx = ids.indexOf(spawnedParticle.mainId);
    const x = buffers.curr[idx * 13] ?? 0;
    const vx = buffers.curr[idx * 13 + 7] ?? 0;
    expect(x).toBeLessThan(5);
    expect(vx).toBeLessThan(0);
    expect(Number.isFinite(x + vx)).toBe(true);
  });

  it('gravity doc validation rejects out-of-range gravity env and accepts presets solver options', () => {
    const editor = buildEditorScene();
    expect(validateSceneDocument(editor).valid).toBe(true);
    const bad: SceneDocument = { ...editor, gravity: { ...gravityEnv(editor), dtSeconds: 0 } };
    const res = validateSceneDocument(bad);
    expect(res.valid).toBe(false);
    expect(res.errors.some((e) => e.path === 'gravity.dtSeconds')).toBe(true);
    const opts = gravityOptionsFromDoc(editor);
    expect(opts.integrator).toBe('leapfrog');
    expect(opts.theta).toBe(0.7);
    const sys = new GravitySystem(editor.entities.map(gravityBodyFromEntity), opts);
    const d = sys.step();
    expect(d.nonFinite).toBe(false);
    expect(d.method).toBe('direct');
  });
});
