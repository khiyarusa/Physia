import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { SANDBOX_CONFIG } from '../../src/config/sandbox';
import {
  alignSelection,
  appendSpawnResult,
  copySelection,
  createSandboxDocument,
  danglingLogicNodeIds,
  deleteEntities,
  distributeSelection,
  duplicateSelection,
  ensureSandboxDocument,
  groupSelection,
  mirrorSelection,
  pasteClipboard,
  updateEntityOptions,
  addLogicNode,
  addWire,
} from '../../src/labs/sandbox/editor';
import { SpatialPickIndex } from '../../src/labs/sandbox/picking';
import { SANDBOX_TOOLS, getTool, isKnownToolId } from '../../src/labs/sandbox/registry';
import { canonicalJson } from '../../src/sim/canonical';
import { SimulationEngine } from '../../src/sim/engine';
import { HistoryTree } from '../../src/sim/history';
import {
  createConstraint,
  createDefaultSceneDocument,
  createRigidBodyEntity,
  type ConstraintIR,
  type EntityIR,
  type LogicNodeIR,
  type SceneDocument,
  type Vec3,
} from '../../src/sim/ir';
import {
  LogicRuntime,
  LOGIC_KINDS,
  portsForKind,
  topologicalOrder,
  validateLogic,
  createLogicNode,
} from '../../src/sim/logic';
import { migrateSceneDocument } from '../../src/sim/migrations';
import { exportSceneJson, importSceneJson } from '../../src/sim/persistence';
import { ensureRapier } from '../../src/sim/solvers/rapier/init';
import { validateSceneDocument } from '../../src/sim/validation';
import {
  clearGallery,
  documentHash,
  listGallery,
  saveToGallery,
  thumbnailForDoc,
  updateGalleryItem,
  deleteGalleryItem,
  duplicateGalleryItem,
} from '../../src/state/gallery';

function rigidDoc(
  entities: EntityIR[],
  constraints: ConstraintIR[] = [],
  gravity: Vec3 = [0, -9.81, 0],
): SceneDocument {
  const base = createDefaultSceneDocument({
    name: 'sandbox test',
    seed: 4,
    nowIso: '2026-01-01T00:00:00.000Z',
    lab: 'sandbox',
  });
  return {
    ...base,
    environment: { ...base.environment, gravity: [...gravity] },
    entities,
    constraints,
  };
}

function box(
  id: string,
  pos: Vec3,
  size: Vec3,
  opts: Partial<Parameters<typeof createRigidBodyEntity>[0]> = {},
): EntityIR {
  return createRigidBodyEntity({
    id,
    shape: 'box',
    size,
    position: pos,
    material: 'wood',
    ...opts,
  });
}

function state(engine: SimulationEngine, id: string): Float64Array {
  const b = engine.getStateBuffers();
  const idx = engine.entityIdsInSlotOrder().indexOf(id);
  return b.curr.slice(idx * 13, idx * 13 + 13);
}
function pos(engine: SimulationEngine, id: string): Vec3 {
  const s = state(engine, id);
  return [s[0] ?? 0, s[1] ?? 0, s[2] ?? 0];
}
function vel(engine: SimulationEngine, id: string): Vec3 {
  const s = state(engine, id);
  return [s[7] ?? 0, s[8] ?? 0, s[9] ?? 0];
}
function rotate(origin: Vec3, local: Vec3, angleRad: number): Vec3 {
  const c = Math.cos(-angleRad),
    s = Math.sin(-angleRad);
  return [
    origin[0] + local[0] * c - local[1] * s,
    origin[1] + local[0] * s + local[1] * c,
    origin[2] + local[2],
  ];
}

beforeAll(async () => {
  await ensureRapier();
});

describe('stage 04 IR v2, migration and starter files', () => {
  it('migrates v1 fixture to v2 idempotently and validates v2 fields', () => {
    const v1 = {
      schemaVersion: 1,
      id: 'legacy-1',
      name: 'Legacy',
      createdAt: '2026-01-01T00:00:00.000Z',
      modifiedAt: '2026-01-01T00:00:00.000Z',
      environment: {
        gravity: [0, -9.81, 0],
        airDensity: 1.225,
        dtHz: 120,
        integrator: 'semi-implicit-euler',
        seed: 2,
        timeScaleDefault: 1,
      },
      entities: [box('floor', [0, -0.25, 0], [10, 0.5, 10], { bodyType: 'fixed' })],
      constraints: [],
      probes: [],
      camera: { target: [0, 1, 0], distance: 12, azimuth: 0.5, polar: 1.1 },
      lab: 'mechanics',
    };
    const migrated = migrateSceneDocument(v1) as SceneDocument;
    expect(migrated.schemaVersion).toBe(3);
    expect(migrated.groups).toEqual([]);
    expect(migrated.logic).toEqual([]);
    expect(migrated.wires).toEqual([]);
    expect(migrated.meta).toEqual({ tags: [] });
    expect(migrated.entities[0]?.toolId).toMatch(/^mech\./);
    expect(migrateSceneDocument(migrated)).toEqual(migrated);
    expect(validateSceneDocument(migrated).valid).toBe(true);
  });

  it('ships hand-authored starter scenes on disk that validate and export/import byte-stably', () => {
    const dir = path.resolve('src/content/sandbox');
    const files = fs
      .readdirSync(dir)
      .filter((name) => name.endsWith('.physia.json'))
      .sort();
    expect(files).toEqual([...SANDBOX_CONFIG.starters.files].sort());
    expect(files).toHaveLength(8);
    for (const file of files) {
      const raw = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')) as SceneDocument;
      expect(raw.schemaVersion).toBe(2);
      const validation = validateSceneDocument(raw);
      expect(validation.valid, `${file}: ${validation.errors.map((e) => e.code).join(',')}`).toBe(
        true,
      );
      expect((raw.entities ?? []).length).toBeGreaterThan(2);
      expect(validateLogic(raw).valid, `${file} logic`).toBe(true);
      const exported = exportSceneJson(validation.doc!);
      const imported = importSceneJson(exported);
      expect(imported.ok, `${file} import`).toBe(true);
      const canonical = exportSceneJson(imported.doc!);
      const again = importSceneJson(canonical);
      expect(again.ok, `${file} re-import`).toBe(true);
      expect(exportSceneJson(again.doc!)).toBe(canonical);
      expect(canonicalJson(ensureSandboxDocument(validation.doc!))).toBe(
        canonicalJson(validation.doc!),
      );
    }
  });

  it('simulates every starter scene for 60 s stably with finite diagnostics', async () => {
    await ensureRapier();
    const dir = path.resolve('src/content/sandbox');
    for (const file of SANDBOX_CONFIG.starters.files) {
      const raw = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')) as SceneDocument;
      const validation = validateSceneDocument(raw);
      expect(validation.valid, file).toBe(true);
      const doc = validation.doc!;
      const engine = new SimulationEngine(doc);
      const dtHz = doc.environment.dtHz ?? 120;
      const steps = Math.round(60 * dtHz);
      for (let i = 0; i < steps; i += 1) engine.stepOnce();
      expect(engine.stepIndex(), file).toBe(steps);
      const hash = engine.hash();
      expect(hash, file).toMatch(/^[0-9a-f]+$/);
      const buffers = engine.getStateBuffers();
      for (const value of buffers.curr) {
        expect(Number.isFinite(value), file).toBe(true);
      }
      if (file.includes('ripple')) {
        const diag = engine.waveDiagnostics();
        expect(diag?.nonFinite, file).toBe(false);
        expect(Number.isFinite(diag?.tank?.maxEta ?? 0), file).toBe(true);
      }
      engine.dispose();
    }
  }, 120_000);

  it('preserves unknown toolId as inert placeholder and excludes it from solver bodies', () => {
    const doc = createSandboxDocument({ name: 'unknown', seed: 5 });
    const unknown: EntityIR = {
      ...box('mystery', [0, 1, 0], [0.5, 0.5, 0.5]),
      toolId: 'future.warpDrive',
      options: { foo: 'bar' },
    };
    const withUnknown = ensureSandboxDocument({ ...doc, entities: [...doc.entities, unknown] });
    expect(withUnknown.entities.find((e) => e.id === 'mystery')?.options?.placeholder).toBe(true);
    expect(withUnknown.entities.find((e) => e.id === 'mystery')?.toolId).toBe('future.warpDrive');
    expect(validateSceneDocument(withUnknown).valid).toBe(true);
    const engine = new SimulationEngine(withUnknown);
    for (let i = 0; i < 20; i += 1) engine.stepOnce();
    expect(pos(engine, 'mystery').every(Number.isFinite)).toBe(true);
    expect(engine.mechanicsDiagnostics()?.bodies.some((b) => b.entityId === 'mystery')).toBe(false);
    const roundTrip = JSON.parse(canonicalJson(withUnknown)) as SceneDocument;
    expect(roundTrip.entities.find((e) => e.id === 'mystery')?.toolId).toBe('future.warpDrive');
  });
});

describe('stage 04 palette registry and schema-generated edits', () => {
  it('registers all §8.1/§8.2 tools with unique ids, fa/en keys, spawn, solver binding and params', () => {
    const ids = new Set<string>();
    for (const tool of SANDBOX_TOOLS) {
      expect(ids.has(tool.toolId)).toBe(false);
      ids.add(tool.toolId);
      expect(tool.nameKey.startsWith('sandbox.tool.')).toBe(true);
      expect(isKnownToolId(tool.toolId)).toBe(true);
      expect(tool.params.every((p) => p.labelKey.startsWith('sandbox.param.'))).toBe(true);
      const doc = createSandboxDocument({ name: 'spawn', seed: 9 });
      const sp = tool.spawn({ id: tool.toolId, position: [1, 1, 0], rotationDeg: 0, doc });
      expect(sp.entities.length).toBeGreaterThan(0);
      expect(
        sp.entities.every((e) =>
          tool.toolId.startsWith('fluid.')
            ? e.kind === 'fluid-tool' || e.kind === 'fluid-body'
            : tool.toolId.startsWith('wave.') ||
                tool.toolId.startsWith('optics.') ||
                tool.toolId.startsWith('sound.')
              ? e.kind === 'wave-tool' || e.kind === 'wave-body'
              : e.kind === 'rigid-body',
        ),
      ).toBe(true);
      expect(sp.mainId.length).toBeGreaterThan(0);
      const next = appendSpawnResult(doc, sp);
      expect(validateSceneDocument(next).valid, tool.toolId).toBe(true);
      expect(validateLogic(next).valid, tool.toolId).toBe(true);
      expect(isKnownToolId(next.entities.find((e) => e.id === sp.mainId)?.toolId)).toBe(true);
      expect(
        tool.modelNoteKey.startsWith('sandbox.model.') ||
          tool.modelNoteKey === 'sandbox.model.rigid',
      ).toBe(true);
    }
    const expected = [
      'mech.box',
      'mech.sphere',
      'mech.cylinder',
      'mech.capsule',
      'mech.ramp',
      'mech.wall',
      'mech.plank',
      'mech.cone',
      'mech.compound',
      'mech.container',
      'mech.spring',
      'mech.rope',
      'mech.hinge',
      'mech.slider',
      'mech.fixedJoint',
      'mech.pulley',
      'mech.motor',
      'mech.conveyor',
      'mech.impulse',
      'mech.magnet',
      'mech.fan',
      'mech.gravityZone',
      'mech.launcher',
      'grav.star',
      'grav.planet',
      'grav.moon',
      'grav.asteroid',
      'grav.blackhole',
      'grav.comet',
      'grav.testParticle',
      'grav.burnMarker',
      'grav.lagrangeMarker',
      'fluid.tank',
      'fluid.emitter',
      'fluid.drain',
      'fluid.pump',
      'fluid.stirrer',
      'fluid.rain',
      'fluid.waveMaker',
      'fluid.dye',
      'fluid.pool',
      'fluid.pipe',
      'fluid.venturi',
      'fluid.float',
      'wave.pointSource',
      'wave.lineSource',
      'wave.barrier',
      'wave.string',
      'wave.membrane',
      'optics.laser',
      'optics.source',
      'optics.lensConvex',
      'optics.lensConcave',
      'optics.mirrorPlane',
      'optics.mirrorCurved',
      'optics.prism',
      'optics.slab',
      'optics.aperture',
      'optics.screen',
      'sound.speaker',
      'sound.tube',
    ];
    for (const id of expected) expect(ids.has(id), id).toBe(true);
    expect(ids.size).toBe(61);
  });

  it('schema edits update entity options, surface velocity, wall static type and constraint params', () => {
    const doc = createSandboxDocument({ name: 'edit', seed: 10 });
    const conv = getTool('mech.conveyor')!.spawn({
      id: 'c',
      position: [0, 0, 0],
      rotationDeg: 0,
      doc,
    });
    let next = appendSpawnResult(doc, conv);
    const cid = conv.mainId;
    expect(next.entities.find((e) => e.id === cid)?.surfaceVelocity).toBe(1.5);
    next = updateEntityOptions(next, cid, { speed: 3, direction: '-1' });
    expect(next.entities.find((e) => e.id === cid)?.surfaceVelocity).toBe(-3);
    const spring = getTool('mech.spring')!.spawn({
      id: 's',
      position: [0, 0, 0],
      rotationDeg: 0,
      doc: next,
    });
    next = appendSpawnResult(next, spring);
    next = updateEntityOptions(next, spring.mainId, {
      stiffness: 123,
      damping: 1.2,
      restLength: 1.5,
    });
    const sc = next.constraints.find((c) => c.a.endsWith('-anchor'));
    expect(sc?.stiffness).toBe(123);
    expect(sc?.damping).toBe(1.2);
    expect(sc?.restLength).toBe(1.5);
    const wall = getTool('mech.wall')!.spawn({
      id: 'w',
      position: [0, 1, 0],
      rotationDeg: 0,
      doc: next,
    });
    next = appendSpawnResult(next, wall);
    next = updateEntityOptions(next, wall.mainId, { static: false });
    expect(next.entities.find((e) => e.id === wall.mainId)?.bodyType).toBe('dynamic');
  });
});

describe('stage 04 history tree, multi-select edits and clipboard', () => {
  it('undo/redo/branching/checkpoint and coalescing preserve exact hashes', () => {
    const root = createSandboxDocument({ name: 'history', seed: 11 });
    const tree = new HistoryTree(root, { maxNodes: 500 });
    const docA = updateEntityOptions(root, 'floor', { note: 'a' });
    const idA = tree.commit({ fa: 'آ', en: 'A' }, docA, { nowMs: 100 });
    const docB = updateEntityOptions(tree.document(), 'floor', { note: 'b' });
    const idB = tree.commit({ fa: 'ب', en: 'B' }, docB, { nowMs: 200 });
    expect(tree.currentNodeId()).toBe(idB);
    const afterUndo = tree.undo();
    expect(afterUndo && canonicalJson(afterUndo)).toBe(canonicalJson(docA));
    // branch from A
    const docC = updateEntityOptions(tree.document(), 'floor', { note: 'c' });
    const idC = tree.commit({ fa: 'ج', en: 'C' }, docC, { nowMs: 300 });
    expect(tree.childIds(idA)).toEqual([idB, idC]);
    expect(tree.currentNodeId()).toBe(idC);
    const cp = tree.checkpoint('save1', { nowMs: 400 });
    expect(tree.currentNode()?.checkpoint).toBe('save1');
    expect(tree.goto(idB) && canonicalJson(tree.document())).toBe(canonicalJson(docB));
    expect(tree.goto(cp) && canonicalJson(tree.document())).toBe(canonicalJson(docC));
    // coalescing within 300 ms merges same-key edits
    const tree2 = new HistoryTree(root, { maxNodes: 500 });
    const d1 = updateEntityOptions(root, 'floor', { note: 'x' });
    tree2.commit({ fa: 'کش', en: 'Drag' }, d1, { coalesceKey: 'drag-floor', nowMs: 1000 });
    const d2 = updateEntityOptions(tree2.document(), 'floor', { note: 'y' });
    tree2.commit({ fa: 'کش', en: 'Drag' }, d2, { coalesceKey: 'drag-floor', nowMs: 1100 });
    expect(tree2.allNodes().length).toBe(2);
    expect(canonicalJson(tree2.document())).toBe(canonicalJson(d2));
    expect(canonicalJson(tree2.undo() as SceneDocument)).toBe(canonicalJson(root));
  });

  it('prunes beyond maxNodes without dropping the current path and survives 100-op spam', () => {
    const root = createSandboxDocument({ name: 'prune', seed: 12 });
    const tree = new HistoryTree(root, { maxNodes: 10 });
    let doc = root;
    for (let i = 0; i < 4; i += 1) {
      doc = updateEntityOptions(doc, 'floor', { step: i });
      tree.commit({ fa: `قدم ${i}`, en: `Step ${i}` }, doc, { nowMs: i * 10 });
    }
    // Create several branches from an older node; pruning drops old leaves but keeps current path.
    for (let i = 0; i < 20; i += 1) {
      const baseId = tree.pathTo()[1]?.id ?? 'root';
      const baseDoc = tree.goto(baseId) as SceneDocument;
      const branch = updateEntityOptions(baseDoc, 'floor', { branch: i });
      tree.commit({ fa: `شاخه ${i}`, en: `Branch ${i}` }, branch, { nowMs: 100 + i });
      const path = tree.pathTo();
      expect(path[path.length - 1]?.id).toBe(tree.currentNodeId());
      expect(path[0]?.id).toBe('root');
    }
    expect(tree.allNodes().length).toBeLessThanOrEqual(10);
    expect(tree.pathTo().length).toBeLessThanOrEqual(10);
    doc = tree.document();
    // 100 ops/s spam stays consistent
    for (let i = 0; i < 100; i += 1) {
      doc = updateEntityOptions(tree.document(), 'floor', { spam: i });
      tree.commit({ fa: 'اسپم', en: 'Spam' }, doc, { nowMs: 1000 + i, coalesceKey: 'spam' });
    }
    expect(
      (JSON.parse(canonicalJson(tree.document())) as SceneDocument).entities.find(
        (e) => e.id === 'floor',
      )?.options?.spam,
    ).toBe(99);
  });

  it('multi-select edits: duplicate, group, align, distribute, mirror, copy/paste remap and delete', () => {
    let doc = createSandboxDocument({ name: 'multi', seed: 13 });
    const boxA = getTool('mech.box')!.spawn({
      id: 'a',
      position: [-3, 0.3, 0],
      rotationDeg: 0,
      doc,
    });
    doc = appendSpawnResult(doc, boxA);
    const boxB = getTool('mech.box')!.spawn({
      id: 'b',
      position: [0, 0.5, 0],
      rotationDeg: 0,
      doc,
    });
    doc = appendSpawnResult(doc, boxB);
    const boxC = getTool('mech.box')!.spawn({
      id: 'c',
      position: [3, 0.7, 0],
      rotationDeg: 0,
      doc,
    });
    doc = appendSpawnResult(doc, boxC);
    const ids = [boxA.mainId, boxB.mainId, boxC.mainId];
    const dup = duplicateSelection(doc, ids);
    expect(dup.newIds).toHaveLength(3);
    expect(dup.doc.entities.find((e) => e.id === dup.newIds[0])?.position[0]).toBeCloseTo(
      -3 + 0.4,
      5,
    );
    const grouped = groupSelection(doc, ids, 'Row');
    expect(grouped.groups?.[0]?.memberIds).toHaveLength(3);
    const aligned = alignSelection(doc, ids, 'y-center');
    const ys = aligned.entities.filter((e) => ids.includes(e.id)).map((e) => e.position[1]);
    expect(Math.max(...ys) - Math.min(...ys)).toBeLessThan(1e-6);
    const distributed = distributeSelection(doc, ids, 0);
    const xs = distributed.entities
      .filter((e) => ids.includes(e.id))
      .sort((a, b) => a.position[0] - b.position[0])
      .map((e) => e.position[0]);
    expect(xs[1]).toBeCloseTo(0, 5);
    const mirrored = mirrorSelection(doc, [ids[0] as string], 0, 0);
    expect(mirrored.entities.find((e) => e.id === ids[0])?.position[0]).toBeCloseTo(3, 5);
    const clip = copySelection(doc, ids);
    const pasted = pasteClipboard(doc, clip, 1);
    expect(pasted.newIds).toHaveLength(3);
    expect(pasted.doc.entities.filter((e) => pasted.newIds.includes(e.id))).toHaveLength(3);
    const deleted = deleteEntities(doc, [ids[1] as string]);
    expect(deleted.entities.some((e) => e.id === ids[1])).toBe(false);
  });
});

describe('stage 04 logic nodes, types, cycles and deterministic timing', () => {
  it('all logic kinds expose typed ports and wire type checks reject mismatches', () => {
    for (const kind of LOGIC_KINDS) {
      const ports = portsForKind(kind);
      expect(ports).not.toBeNull();
      expect((ports?.inputs.length ?? 0) + (ports?.outputs.length ?? 0)).toBeGreaterThan(0);
    }
    const doc = createSandboxDocument({ name: 'logic', seed: 14 });
    let withNodes = addLogicNode(
      doc,
      createLogicNode('timer1', 'timer', { params: { periodSec: 0.5 } }),
    );
    withNodes = addLogicNode(
      withNodes,
      createLogicNode('count1', 'counter', { params: { target: 3 } }),
    );
    const ok = addWire(withNodes, {
      id: 'w-ok',
      from: { nodeId: 'timer1', port: 'out' },
      to: { nodeId: 'count1', port: 'in' },
    });
    expect(ok.ok).toBe(true);
    let withSpeed = addLogicNode(
      withNodes,
      createLogicNode('speed1', 'sensor.speed', { boundObjectId: 'floor' }),
    );
    withSpeed = addLogicNode(withSpeed, createLogicNode('action1', 'action.spawn'));
    const bad = addWire(withSpeed, {
      id: 'w-bad',
      from: { nodeId: 'speed1', port: 'speed' },
      to: { nodeId: 'action1', port: 'in' },
    });
    expect(bad.ok).toBe(false);
    expect(bad.issues.some((i) => i.code === 'type-mismatch')).toBe(true);
  });

  it('rejects cycles without delay/timer with loop members and allows delay feedback', () => {
    const base = createSandboxDocument({ name: 'cycle', seed: 15 });
    let doc = addLogicNode(base, createLogicNode('not1', 'gate.not'));
    doc = addLogicNode(doc, createLogicNode('and1', 'gate.and'));
    doc = {
      ...doc,
      wires: [
        { id: 'w1', from: { nodeId: 'not1', port: 'out' }, to: { nodeId: 'and1', port: 'a' } },
        { id: 'w2', from: { nodeId: 'and1', port: 'out' }, to: { nodeId: 'not1', port: 'a' } },
      ],
    };
    const v = validateLogic(doc);
    expect(v.valid).toBe(false);
    expect(
      v.issues.some(
        (i) => i.code === 'cycle' && i.nodeIds.includes('not1') && i.nodeIds.includes('and1'),
      ),
    ).toBe(true);
    expect(topologicalOrder(doc.logic ?? [], doc.wires ?? []).cycle).not.toBeNull();
    doc = addLogicNode(doc, createLogicNode('delay1', 'delay'));
    doc = {
      ...doc,
      wires: [
        { id: 'w1', from: { nodeId: 'delay1', port: 'out' }, to: { nodeId: 'and1', port: 'a' } },
        { id: 'w2', from: { nodeId: 'and1', port: 'out' }, to: { nodeId: 'not1', port: 'a' } },
        { id: 'w3', from: { nodeId: 'not1', port: 'out' }, to: { nodeId: 'delay1', port: 'in' } },
        { id: 'w4', from: { nodeId: 'and1', port: 'out' }, to: { nodeId: 'delay1', port: 'in' } },
      ],
    };
    // Duplicate wire into delay input still valid; cycle includes delay so legal.
    expect(validateLogic(doc).valid).toBe(true);
    expect(topologicalOrder(doc.logic ?? [], doc.wires ?? []).cycle).toBeNull();
  });

  it('timer 0.5 s at 120 Hz pulses exactly at ticks 60, 120, ... and counter fires at target', () => {
    const doc = createSandboxDocument({ name: 'timer', seed: 16 });
    let d = addLogicNode(doc, createLogicNode('t', 'timer', { params: { periodSec: 0.5 } }));
    d = addLogicNode(d, createLogicNode('c', 'counter', { params: { target: 3 } }));
    d = addLogicNode(d, createLogicNode('a', 'action.spawn', { params: { x: 1, y: 2, z: 0 } }));
    d = {
      ...d,
      wires: [
        { id: 'wt', from: { nodeId: 't', port: 'out' }, to: { nodeId: 'c', port: 'in' } },
        { id: 'wc', from: { nodeId: 'c', port: 'out' }, to: { nodeId: 'a', port: 'in' } },
      ],
    };
    const runtime = new LogicRuntime(d);
    const spawnTicks: number[] = [];
    const pulseTicks: number[] = [];
    for (let tick = 1; tick <= 240; tick += 1) {
      const res = runtime.step({
        tick,
        time: tick / 120,
        dt: 1 / 120,
        bodies: new Map(),
        touched: new Set(),
      });
      if (res.actions.some((a) => a.type === 'spawn')) spawnTicks.push(tick);
      if (res.pulses.includes('wt')) pulseTicks.push(tick);
    }
    expect(pulseTicks).toEqual([60, 120, 180, 240]);
    expect(spawnTicks).toEqual([180]);
  });

  it('sensor speed, compare hysteresis, gates and delay evaluate in deterministic order', () => {
    const doc = createSandboxDocument({ name: 'logic-eval', seed: 17 });
    let d = addLogicNode(
      doc,
      createLogicNode('spd', 'sensor.speed', {
        boundObjectId: 'floor',
        params: { threshold: 2, hysteresis: 0.1 },
      }),
    );
    d = addLogicNode(
      d,
      createLogicNode('cmp', 'compare', { params: { op: '>', aValue: 3, bValue: 2 } }),
    );
    d = addLogicNode(d, createLogicNode('and', 'gate.and'));
    d = addLogicNode(d, createLogicNode('delay', 'delay'));
    d = addLogicNode(d, createLogicNode('act', 'action.sound'));
    d = {
      ...d,
      wires: [
        { id: 'w1', from: { nodeId: 'cmp', port: 'out' }, to: { nodeId: 'and', port: 'a' } },
        { id: 'w2', from: { nodeId: 'spd', port: 'over' }, to: { nodeId: 'and', port: 'b' } },
        { id: 'w3', from: { nodeId: 'and', port: 'out' }, to: { nodeId: 'delay', port: 'in' } },
        { id: 'w4', from: { nodeId: 'delay', port: 'out' }, to: { nodeId: 'act', port: 'in' } },
      ],
    };
    expect(validateLogic(d).valid).toBe(true);
    const rt = new LogicRuntime(d);
    const floor = { position: [0, 0, 0] as Vec3, velocity: [3, 0, 0] as Vec3, speed: 3 };
    const r1 = rt.step({
      tick: 1,
      time: 1 / 120,
      dt: 1 / 120,
      bodies: new Map([['floor', floor]]),
      touched: new Set(),
    });
    const r2 = rt.step({
      tick: 2,
      time: 2 / 120,
      dt: 1 / 120,
      bodies: new Map([['floor', floor]]),
      touched: new Set(),
    });
    expect(r2.actions.some((a) => a.type === 'sound')).toBe(true);
    expect(r1.actions.length).toBe(0);
  });
});

describe('stage 04 physics acceptance table', () => {
  it('incline 30°, μ_k=0.20: a≈3.21 m/s² and x≈6.41 m over 2 s (±2%)', () => {
    const angle = (30 * Math.PI) / 180;
    const rampCenter: Vec3 = [0, 5 * Math.sin(angle) + 0.1 * Math.cos(angle), 0];
    const ramp = createRigidBodyEntity({
      id: 'ramp',
      shape: 'box',
      size: [10, 0.2, 2],
      position: rampCenter,
      orientation: [0, 0, Math.sin(-angle / 2), Math.cos(-angle / 2)],
      bodyType: 'fixed',
      material: { density: 700, friction: 0.2, restitution: 0.1 },
    });
    const block = createRigidBodyEntity({
      id: 'block',
      shape: 'box',
      size: [0.6, 0.3, 0.6],
      position: rotate(rampCenter, [-4.5, 0.1 + 0.15 + 0.005, 0], angle),
      orientation: [0, 0, Math.sin(-angle / 2), Math.cos(-angle / 2)],
      material: { density: 700, friction: 0.2, restitution: 0.1 },
      mass: 1,
    });
    const doc = rigidDoc([ramp, block]);
    const engine = new SimulationEngine(doc);
    const dt = 1 / 120;
    const start = pos(engine, 'block');
    for (let i = 0; i < 240; i += 1) engine.stepOnce();
    const end = pos(engine, 'block');
    const slope: Vec3 = [Math.cos(angle), -Math.sin(angle), 0];
    const dx = end[0] - start[0],
      dy = end[1] - start[1];
    const along = dx * slope[0] + dy * slope[1];
    const a = (2 * along) / (2 * 2);
    const expectedA = 9.81 * (Math.sin(angle) - 0.2 * Math.cos(angle));
    expect(Math.abs(a - expectedA) / expectedA).toBeLessThanOrEqual(0.02);
    expect(Math.abs(along - 0.5 * expectedA * 4) / (0.5 * expectedA * 4)).toBeLessThanOrEqual(0.02);
    expect(
      Math.abs(
        vel(engine, 'block')[0] * slope[0] + vel(engine, 'block')[1] * slope[1] - expectedA * 2,
      ) /
        (expectedA * 2),
    ).toBeLessThanOrEqual(0.02);
    void dt;
  });

  it('elastic collision 2 kg @3 m/s with 1 kg @0, e=1 → 1.0 / 4.0 m/s, p & KE kept (±1%)', () => {
    const doc = rigidDoc(
      [
        createRigidBodyEntity({
          id: 'a',
          shape: 'sphere',
          size: [0.2, 0.2, 0.2],
          position: [-2, 1, 0],
          velocity: [3, 0, 0],
          material: { density: 1000, friction: 0, restitution: 1 },
          mass: 2,
        }),
        createRigidBodyEntity({
          id: 'b',
          shape: 'sphere',
          size: [0.2, 0.2, 0.2],
          position: [2, 1, 0],
          velocity: [0, 0, 0],
          material: { density: 1000, friction: 0, restitution: 1 },
          mass: 1,
        }),
      ],
      [],
      [0, 0, 0],
    );
    const engine = new SimulationEngine(doc);
    for (let i = 0; i < 240; i += 1) {
      engine.stepOnce();
      if (vel(engine, 'a')[0] < 2) break;
    }
    for (let i = 0; i < 30; i += 1) engine.stepOnce();
    const va = vel(engine, 'a')[0];
    const vb = vel(engine, 'b')[0];
    expect(Math.abs(va - 1) / 1).toBeLessThanOrEqual(0.01);
    expect(Math.abs(vb - 4) / 4).toBeLessThanOrEqual(0.01);
    expect(Math.abs(2 * va + 1 * vb - 6) / 6).toBeLessThanOrEqual(0.01);
    const keAfter = 0.5 * 2 * va * va + 0.5 * 1 * vb * vb;
    expect(Math.abs(keAfter - 9) / 9).toBeLessThanOrEqual(0.01);
  });

  it('spring energy k=200, x=0.10 m: max KE≈1.0 J (±2%)', () => {
    const doc = rigidDoc(
      [
        box('anchor', [0, 1, 0], [0.2, 0.2, 0.2], { bodyType: 'fixed', material: 'steel' }),
        box('mass', [1.1, 1, 0], [0.4, 0.4, 0.4], {
          mass: 1,
          material: { density: 700, friction: 0.2, restitution: 0 },
        }),
      ],
      [
        createConstraint({
          id: 's',
          type: 'spring',
          a: 'anchor',
          b: 'mass',
          restLength: 1,
          stiffness: 200,
          damping: 0,
        }),
      ],
      [0, 0, 0],
    );
    const engine = new SimulationEngine(doc);
    let maxKe = 0;
    for (let i = 0; i < 240; i += 1) {
      engine.stepOnce();
      const v = vel(engine, 'mass');
      maxKe = Math.max(maxKe, 0.5 * 1 * (v[0] ** 2 + v[1] ** 2 + v[2] ** 2));
    }
    expect(Math.abs(maxKe - 1) / 1).toBeLessThanOrEqual(0.02);
  });

  it('Atwood ideal pulley 3 kg / 2 kg: a=1.962 m/s² (±1%), equal opposite rope motion', () => {
    const doc = rigidDoc(
      [
        box('wheel', [0, 3.5, 0], [0.5, 0.2, 0.5], { bodyType: 'fixed', material: 'steel' }),
        box('m1', [-0.6, 2.5, 0], [0.4, 0.4, 0.4], { mass: 3, material: 'steel' }),
        box('m2', [0.6, 2.5, 0], [0.4, 0.4, 0.4], { mass: 2, material: 'steel' }),
      ],
      [
        createConstraint({
          id: 'rope',
          type: 'pulley',
          a: 'wheel',
          b: 'm1',
          c: 'm2',
          maxLength: 2,
        }),
      ],
    );
    const engine = new SimulationEngine(doc);
    for (let i = 0; i < 120; i += 1) engine.stepOnce();
    const v1 = vel(engine, 'm1');
    const v2 = vel(engine, 'm2');
    const expectedA = (9.81 * (3 - 2)) / (3 + 2);
    expect(Math.abs(v1[1] + expectedA) / expectedA).toBeLessThanOrEqual(0.01);
    expect(Math.abs(v2[1] - expectedA) / expectedA).toBeLessThanOrEqual(0.01);
  });

  it('terminal velocity with quadratic drag: 32.9 m/s (±3%)', () => {
    const dragK = 0.5 * 1.225 * 0.47 * 0.0063;
    const doc = rigidDoc([
      {
        ...createRigidBodyEntity({
          id: 'ball',
          shape: 'sphere',
          size: [0.2, 0.2, 0.2],
          position: [0, 30, 0],
          material: { density: 1000, friction: 0, restitution: 0 },
          mass: 0.2,
        }),
        params: { mass: 0.2, dragK },
      },
    ]);
    const engine = new SimulationEngine(doc);
    for (let i = 0; i < 120 * 14; i += 1) engine.stepOnce();
    const speed = Math.hypot(...vel(engine, 'ball'));
    const expected = Math.sqrt((0.2 * 9.81) / dragK);
    expect(Math.abs(speed - expected) / expected).toBeLessThanOrEqual(0.03);
  });

  it('breakable joint breaks at force threshold 50 N (±5%) and emits event', () => {
    const doc = rigidDoc(
      [
        box('anchor', [0, 2, 0], [0.2, 0.2, 0.2], { bodyType: 'fixed', material: 'steel' }),
        box('mass', [1.51, 2, 0], [0.3, 0.3, 0.3], { mass: 1, material: 'steel' }),
      ],
      [
        createConstraint({
          id: 's',
          type: 'spring',
          a: 'anchor',
          b: 'mass',
          restLength: 1,
          stiffness: 100,
          damping: 0,
          breakForce: 50,
        }),
      ],
      [0, 0, 0],
    );
    const engine = new SimulationEngine(doc);
    let breakForce = 0;
    for (let i = 0; i < 5; i += 1) {
      const r = engine.stepOnce();
      if (r.events.jointBreaks.length > 0) breakForce = r.events.jointBreaks[0]?.force ?? 0;
    }
    expect(breakForce).toBeGreaterThan(0);
    expect(Math.abs(breakForce - 50) / 50).toBeLessThanOrEqual(0.05);
  });

  it('frictionless pendulum energy drift over 60 s stays <0.5%', () => {
    const theta = (5 * Math.PI) / 180;
    const L = 1;
    const doc = rigidDoc(
      [
        box('pivot', [0, 3, 0], [0.2, 0.2, 0.2], { bodyType: 'fixed', material: 'steel' }),
        createRigidBodyEntity({
          id: 'bob',
          shape: 'sphere',
          size: [0.12, 0.12, 0.12],
          position: [Math.sin(theta) * L, 3 - Math.cos(theta) * L, 0],
          material: { density: 1000, friction: 0.1, restitution: 0 },
          mass: 0.5,
        }),
      ],
      [createConstraint({ id: 'rope', type: 'rope', a: 'pivot', b: 'bob', maxLength: L })],
    );
    const engine = new SimulationEngine(doc);
    const dt = 1 / 120;
    const energy = (): number => {
      const p = pos(engine, 'bob');
      const v = vel(engine, 'bob');
      return 0.5 * 0.5 * (v[0] ** 2 + v[1] ** 2 + v[2] ** 2) + 0.5 * 9.81 * p[1];
    };
    const start = energy();
    for (let i = 0; i < 7200; i += 1) engine.stepOnce();
    const end = energy();
    expect(Math.abs(end - start) / Math.abs(start)).toBeLessThanOrEqual(0.005);
    void dt;
  });

  it('logic timer/counter runs inside engine deterministically with spawn action cap', () => {
    const doc = rigidDoc([box('floor', [0, -0.25, 0], [20, 0.5, 20], { bodyType: 'fixed' })]);
    doc.logic = [
      createLogicNode('t', 'timer', { params: { periodSec: 0.5 } }),
      createLogicNode('c', 'counter', { params: { target: 1 } }),
      createLogicNode('spawn', 'action.spawn', { params: { x: 0, y: 2, z: 0 } }),
    ];
    doc.wires = [
      { id: 'w1', from: { nodeId: 't', port: 'out' }, to: { nodeId: 'c', port: 'in' } },
      { id: 'w2', from: { nodeId: 'c', port: 'out' }, to: { nodeId: 'spawn', port: 'in' } },
    ];
    const engine = new SimulationEngine(doc);
    let pulses = 0;
    for (let i = 0; i < 70; i += 1) {
      const r = engine.stepOnce();
      pulses += r.events.logicPulses?.length ?? 0;
    }
    expect(pulses).toBeGreaterThanOrEqual(1);
    expect(engine.entityIdsInSlotOrder().some((id) => id.startsWith('spawn-'))).toBe(true);
  });

  it('starter scene 3 domino run deterministic replay 10 s hash identical', () => {
    const raw = JSON.parse(
      fs.readFileSync(path.resolve('src/content/sandbox/03-domino-run.physia.json'), 'utf8'),
    ) as SceneDocument;
    const e1 = new SimulationEngine(raw);
    const e2 = new SimulationEngine(raw);
    for (let i = 0; i < 1200; i += 1) e1.stepOnce();
    for (let i = 0; i < 1200; i += 1) e2.stepOnce();
    expect(e1.hash()).toBe(e2.hash());
  });
});

describe('stage 04 query budgets and extra numeric table rows', () => {
  it('picking 1,000-object editing scene stays under the medium budget and logic handles 1,000 nodes/tick', () => {
    const base = createSandboxDocument({ name: 'bench', seed: 30 });
    const entities: EntityIR[] = [...base.entities];
    for (let i = 0; i < 1000; i += 1) {
      entities.push(
        createRigidBodyEntity({
          id: `o-${i}`,
          shape: 'box',
          size: [0.5, 0.5, 0.5],
          position: [
            (i % 40) * 0.8 - 16,
            0.5 + Math.floor(i / 160) * 0.8,
            (Math.floor(i / 40) % 25) * 0.8 - 10,
          ],
          material: 'wood',
        }),
      );
    }
    const doc: SceneDocument = { ...base, entities };
    const index = new SpatialPickIndex(doc);
    const t0 = performance.now();
    let hits = 0;
    for (let i = 0; i < 60; i += 1) {
      if (index.pick([-20, 3 + (i % 5) * 0.3, -12], [1, -0.02, 0.6], 60)) hits += 1;
    }
    const avgMs = (performance.now() - t0) / 60;
    expect(hits).toBeGreaterThan(0);
    expect(avgMs).toBeLessThanOrEqual(SANDBOX_CONFIG.benchmarks.pickingBudgetMsByTier.medium);
    let logicDoc = createSandboxDocument({ name: 'logic-bench', seed: 31 });
    const nodes: LogicNodeIR[] = [];
    const wires: {
      id: string;
      from: { nodeId: string; port: string };
      to: { nodeId: string; port: string };
    }[] = [];
    for (let i = 0; i < 1000; i += 1) {
      nodes.push(
        createLogicNode(`gate-${i}`, 'gate.and', { params: { aValue: true, bValue: true } }),
      );
      if (i > 0)
        wires.push({
          id: `w-${i}`,
          from: { nodeId: `gate-${i - 1}`, port: 'out' },
          to: { nodeId: `gate-${i}`, port: 'a' },
        });
    }
    logicDoc = { ...logicDoc, logic: nodes, wires };
    const runtime = new LogicRuntime(logicDoc);
    const batches: number[] = [];
    for (let b = 0; b < 5; b += 1) {
      const start = performance.now();
      for (let i = 0; i < 20; i += 1)
        runtime.step({
          tick: i + 1 + b * 20,
          time: (i + 1 + b * 20) / 120,
          dt: 1 / 120,
          bodies: new Map(),
          touched: new Set(),
        });
      batches.push((performance.now() - start) / 20);
    }
    batches.sort((a, b) => a - b);
    const perTick = batches[2]!;
    expect(perTick).toBeLessThanOrEqual(20);
  });

  it('projectile v0=20 m/s 45° and pendulum small-angle 0.5% table rows', () => {
    const base = createSandboxDocument({ name: 'rows', seed: 32 });
    const ball = createRigidBodyEntity({
      id: 'ball',
      shape: 'sphere',
      size: [0.2, 0.2, 0.2],
      position: [0, 0.1, 0],
      velocity: [20 * Math.cos(Math.PI / 4), 20 * Math.sin(Math.PI / 4), 0],
      material: { density: 1000, friction: 0.1, restitution: 0 },
      mass: 1,
      ccd: true,
    });
    const floor = createRigidBodyEntity({
      id: 'floor',
      shape: 'box',
      size: [100, 0.5, 10],
      position: [30, -0.25, 0],
      bodyType: 'fixed',
      material: { density: 700, friction: 0.1, restitution: 0 },
    });
    const engine = new SimulationEngine({ ...base, entities: [floor, ball] });
    let flight = 0;
    let range = 0;
    for (let i = 0; i < 600; i += 1) {
      engine.stepOnce();
      const p = pos(engine, 'ball');
      if (i > 2 && p[1] <= 0.105) {
        flight = (i + 1) / 120;
        range = p[0];
        break;
      }
    }
    expect(Math.abs(range - 40.77) / 40.77).toBeLessThanOrEqual(0.01);
    expect(Math.abs(flight - 2.88) / 2.88).toBeLessThanOrEqual(0.01);
    const theta = (10 * Math.PI) / 180;
    const pendulumDoc = rigidDoc(
      [
        box('pivot', [0, 3, 0], [0.2, 0.2, 0.2], { bodyType: 'fixed', material: 'steel' }),
        createRigidBodyEntity({
          id: 'bob',
          shape: 'sphere',
          size: [0.12, 0.12, 0.12],
          position: [Math.sin(theta), 3 - Math.cos(theta), 0],
          material: { density: 1000, friction: 0.1, restitution: 0 },
          mass: 0.5,
        }),
      ],
      [createConstraint({ id: 'rope', type: 'rope', a: 'pivot', b: 'bob', maxLength: 1 })],
    );
    const pe = new SimulationEngine(pendulumDoc);
    const crossings: number[] = [];
    let prev = Math.sin(theta);
    for (let i = 1; i <= 720; i += 1) {
      pe.stepOnce();
      const x = pos(pe, 'bob')[0];
      if (prev > 0 && x <= 0) crossings.push(i / 120);
      prev = x;
    }
    const period = (crossings[1] ?? 0) - (crossings[0] ?? 0);
    expect(Math.abs(period - 2.006) / 2.006).toBeLessThanOrEqual(0.005);
  });
});

describe('stage 04 gallery, thumbnails and dangling logic', () => {
  it('thumbnail is deterministic and cached by hash; gallery round-trips save/rename/duplicate/delete', () => {
    const doc = createSandboxDocument({ name: 'gallery', seed: 21 });
    const t1 = thumbnailForDoc(doc);
    const t2 = thumbnailForDoc(doc);
    expect(t1).toBe(t2);
    expect(t1.startsWith('data:image/svg+xml')).toBe(true);
    expect(documentHash(doc)).toBe(
      documentHash(createSandboxDocument({ name: 'gallery', seed: 21 })),
    );
    clearGallery();
    const saved = saveToGallery(doc, 'Saved', '2026-01-02T00:00:00.000Z');
    expect(listGallery()).toHaveLength(1);
    expect(listGallery()[0]?.name).toBe('Saved');
    updateGalleryItem(saved.id, { name: 'Renamed' }, '2026-01-03T00:00:00.000Z');
    expect(listGallery()[0]?.name).toBe('Renamed');
    duplicateGalleryItem(saved.id);
    expect(listGallery()).toHaveLength(2);
    deleteGalleryItem(saved.id);
    expect(listGallery()).toHaveLength(1);
    clearGallery();
  });

  it('deleting a logic-bound body keeps a dangling node id for the needs-attention chip', () => {
    let doc = createSandboxDocument({ name: 'dangling', seed: 22 });
    const tool = getTool('mech.box')!;
    const res = tool.spawn({ id: 'b', position: [0, 0.5, 0], rotationDeg: 0, doc });
    doc = appendSpawnResult(doc, res);
    doc = addLogicNode(
      doc,
      createLogicNode('touch', 'sensor.touch', { boundObjectId: res.mainId }),
    );
    doc = deleteEntities(doc, [res.mainId]);
    expect(danglingLogicNodeIds(doc)).toContain('touch');
    const validation = validateSceneDocument(doc);
    expect(validation.valid).toBe(true);
    expect(validation.warnings.some((w) => w.code === 'dangling-logic')).toBe(true);
  });
});
