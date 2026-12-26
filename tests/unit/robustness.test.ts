import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { en } from '../../src/i18n/en';
import { fa } from '../../src/i18n/fa';
import { mulberry32 } from '../../src/render/random';
import { CommandStack } from '../../src/sim/commands';
import { SimulationEngine } from '../../src/sim/engine';
import {
  createDefaultSceneDocument,
  createProjectileEntity,
  type SceneDocument,
} from '../../src/sim/ir';
import { migrateSceneDocument } from '../../src/sim/migrations';
import { importSceneJson, AutosaveStore, type AutosaveAdapter } from '../../src/sim/persistence';
import { validateSceneDocument } from '../../src/sim/validation';

function validDoc(): SceneDocument {
  const doc = createDefaultSceneDocument({ name: 'robust', seed: 7, lab: 'mechanics' });
  doc.entities = [
    createProjectileEntity('ball', { position: [0, 2, 0], velocity: [1, 0, 0], mass: 1 }),
  ];
  return doc;
}

describe('stage 17 robustness sweep: malformed inputs and fuzzing', () => {
  it('never throws on 250 deterministic malformed scene documents and reports structured issues', () => {
    const rng = mulberry32(9173);
    const base = validDoc() as unknown as Record<string, unknown>;
    const keys = Object.keys(base);
    for (let i = 0; i < 250; i += 1) {
      const mode = i % 5;
      let raw: unknown;
      if (mode === 0) {
        raw = null;
      } else if (mode === 1) {
        raw = { ...base, schemaVersion: rng.range(3, 999) };
      } else if (mode === 2) {
        const copy = { ...base };
        const key = keys[Math.floor(rng.range(0, keys.length))]!;
        (copy as Record<string, unknown>)[key] = rng.range(-1e9, 1e9);
        raw = copy;
      } else if (mode === 3) {
        raw = {
          ...base,
          entities: [
            { ...((base.entities as unknown[])[0] as object), position: [Number.NaN, 0, 0] },
          ],
        };
      } else {
        const s = JSON.stringify(base);
        const cut = Math.floor(rng.range(0, s.length));
        raw = s.slice(0, cut);
      }
      const text = typeof raw === 'string' ? raw : JSON.stringify(raw);
      expect(() => validateSceneDocument(raw)).not.toThrow();
      expect(() => migrateSceneDocument(raw)).not.toThrow();
      expect(() => importSceneJson(text)).not.toThrow();
    }
  });

  it('every validation message key exists in both fa and en dictionaries', () => {
    const source = fs.readFileSync(path.resolve('src/sim/validation.ts'), 'utf8');
    const keys = new Set<string>();
    for (const match of source.matchAll(/'(sim\.[A-Za-z0-9_.]+)'/g)) keys.add(match[1]!);
    for (const match of source.matchAll(/`(sim\.[A-Za-z0-9_.]+)`/g)) keys.add(match[1]!);
    expect(keys.size).toBeGreaterThan(15);
    for (const key of keys) {
      expect(en[key as keyof typeof en], key).toBeTypeOf('string');
      expect(fa[key as keyof typeof fa], key).toBeTypeOf('string');
    }
  });

  it('rejects extreme invalid parameters with human keys and clamps time scale instead of exploding', () => {
    const base = validDoc();
    const cases: SceneDocument[] = [
      {
        ...base,
        entities: [{ ...base.entities[0]!, params: { mass: 0, dragK: 0 } }],
      },
      {
        ...base,
        entities: [{ ...base.entities[0]!, velocity: [1e6, 0, 0] }],
      },
      {
        ...base,
        environment: { ...base.environment, gravity: [0, -9999, 0] },
      },
    ];
    for (const doc of cases) {
      const result = validateSceneDocument(doc);
      expect(result.valid).toBe(false);
      expect(result.errors.length).toBeGreaterThan(0);
      for (const error of result.errors) {
        expect(en[error.messageKey as keyof typeof en]).toBeTypeOf('string');
      }
    }
    const engine = new SimulationEngine(base);
    engine.setTimeScale(-100);
    expect(engine.timeScale()).toBeGreaterThanOrEqual(0.1);
    engine.setTimeScale(1e6);
    expect(engine.timeScale()).toBeLessThanOrEqual(4);
    for (let i = 0; i < 5000; i += 1) {
      engine.advance(16.6, i % 2 === 0 ? 4 : 0.1);
      engine.stepOnce();
      if (i % 100 === 0) engine.setPaused(i % 200 === 0);
    }
    const buffers = engine.getStateBuffers();
    expect(Array.from(buffers.curr).every((value) => Number.isFinite(value))).toBe(true);
    expect(Number.isFinite(Number.parseInt(buffers.hash, 16))).toBe(true);
  });

  it('command stack survives undo/redo spam and redo branch truncation cleanly', () => {
    const doc = validDoc();
    const stack = new CommandStack(doc);
    const ids = ['a', 'b', 'c', 'd', 'e'];
    for (const id of ids) {
      const outcome = stack.execute({
        type: 'addEntity',
        entity: createProjectileEntity(id, { position: [0, 1, 0] }),
      });
      expect(outcome.ok).toBe(true);
    }
    for (let i = 0; i < 60; i += 1) {
      stack.undo();
      stack.undo();
      stack.redo();
      if (i % 7 === 0) stack.undo();
    }
    expect(validateSceneDocument(stack.document()).valid).toBe(true);
    stack.execute({
      type: 'addEntity',
      entity: createProjectileEntity('f', { position: [0, 1, 0] }),
    });
    expect(stack.canRedo()).toBe(false);
    expect(stack.document().entities.map((e) => e.id)).toContain('f');
    while (stack.canUndo()) stack.undo();
    expect(stack.document().entities.map((e) => e.id)).toEqual(['ball']);
  });

  it('recovers from corrupt autosave slots, rotates three backups, and kinds newer-version files', () => {
    const memory = new Map<string, string>();
    const adapter: AutosaveAdapter = {
      read: (key) => memory.get(key) ?? null,
      write: (key, value) => {
        memory.set(key, value);
      },
      remove: (key) => {
        memory.delete(key);
      },
    };
    const store = new AutosaveStore(adapter);
    for (let i = 0; i < 5; i += 1) {
      const doc = validDoc();
      doc.name = `autosave-${i}`;
      store.save(doc);
    }
    expect(memory.size).toBe(3);
    memory.set('autosave.1', '{corrupt');
    const recovered = store.load();
    expect(recovered?.recoveredFrom).toBe('autosave.2');
    expect(recovered?.doc.name).toBe('autosave-3');
    for (const key of ['autosave.1', 'autosave.2', 'autosave.3']) memory.set(key, '[1,2');
    expect(store.load()).toBeNull();
    store.clear();
    expect(memory.size).toBe(0);

    const newer = { ...validDoc(), schemaVersion: 9 } as unknown as Record<string, unknown>;
    const imported = importSceneJson(JSON.stringify(newer));
    expect(imported.ok).toBe(true);
    expect(imported.newerVersion).toBe(true);
    expect(imported.doc?.schemaVersion).toBe(3);
    expect(imported.warnings.some((w) => w.code === 'newer-version')).toBe(true);
  });

  it('imports random corrupt JSON strings without throwing and migrates legacy fixtures', () => {
    const rng = mulberry32(441);
    for (let i = 0; i < 80; i += 1) {
      const junk = Array.from({ length: Math.floor(rng.range(0, 80)) }, () =>
        String.fromCharCode(Math.floor(rng.range(0, 255))),
      ).join('');
      const result = importSceneJson(junk);
      expect(result.ok).toBe(false);
      expect(result.errors.length).toBeGreaterThan(0);
    }
    for (const version of [0, 1, 2]) {
      const legacy = {
        ...(version === 0 ? { seed: 5, gravity: [0, -3.7, 0] } : {}),
        schemaVersion: version,
        id: `legacy-${version}`,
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
        entities: [],
        constraints: [],
        probes: [],
        camera: { target: [0, 1.5, 0], distance: 15, azimuth: 0.62, polar: 1.04 },
        lab: 'mechanics',
      };
      const imported = importSceneJson(JSON.stringify(legacy));
      expect(imported.ok, `v${version}`).toBe(true);
      expect(imported.doc?.schemaVersion).toBe(3);
      expect(imported.migrated).toBe(true);
    }
  });
});
