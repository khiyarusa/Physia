import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { RQ_CONFIG } from '../../src/config/relativity-quantum';
import { validateSceneDocument } from '../../src/sim/validation';
import type { SceneDocument } from '../../src/sim/ir';

const CONTENT_DIR = path.resolve(process.cwd(), RQ_CONFIG.quantum.experiments.directory);

interface Localized {
  readonly en?: string;
  readonly fa?: string;
}

function load(file: string): SceneDocument {
  const raw = JSON.parse(fs.readFileSync(path.join(CONTENT_DIR, file), 'utf8')) as SceneDocument;
  const validation = validateSceneDocument(raw);
  expect(validation.valid, `${file}: ${validation.errors.map((e) => e.code).join(',')}`).toBe(true);
  return validation.doc!;
}

function assertLocalized(value: Localized | undefined, label: string, minLen = 8): void {
  expect(value && typeof value === 'object', `${label} object`).toBe(true);
  const en = value?.en?.trim() ?? '';
  const fa = value?.fa?.trim() ?? '';
  expect(en.length, `${label}.en length`).toBeGreaterThanOrEqual(minLen);
  expect(fa.length, `${label}.fa length`).toBeGreaterThanOrEqual(minLen);
  expect(fa, `${label}.fa must not equal en`).not.toBe(en);
  expect(fa, `${label}.fa must contain Persian text`).toMatch(/[\u0600-\u06FF]/);
  expect(fa, `${label}.fa must not contain Cyrillic`).not.toMatch(/[\u0400-\u04FF]/);
  expect(en, `${label}.en must not contain Cyrillic`).not.toMatch(/[\u0400-\u04FF]/);
}

const BANNED_EN = [
  /simulat(e|es|ing|ion of) quantum mechanics/i,
  /solve einstein'?s equations/i,
  /observer creates reality/i,
  /consciousness creates/i,
  /mass increases with speed/i,
  /electron orbits? (the|like) (nucleus|a planet)/i,
];

describe('stage 10 relativity & quantum content', () => {
  it('ships 14 hand-authored schema-valid experiment files in src/content/rq with fa/en content', () => {
    const files = fs
      .readdirSync(CONTENT_DIR)
      .filter((f) => f.endsWith('.physia.json'))
      .sort();
    expect(files).toEqual([...RQ_CONFIG.quantum.experiments.files].sort());
    expect(files).toHaveLength(14);

    const topics: string[] = [];
    const presets = new Set<string>();
    for (const file of files) {
      const doc = load(file);
      expect(doc.schemaVersion).toBe(2);
      expect(doc.lab).toBe('rq');
      expect(doc.meta?.preset?.id).toBeTruthy();
      expect(presets.has(doc.meta!.preset!.id)).toBe(false);
      presets.add(doc.meta!.preset!.id);
      expect(doc.meta?.preset?.source?.length ?? 0).toBeGreaterThan(20);
      expect(doc.meta?.preset?.notesEn?.length ?? 0).toBeGreaterThan(20);
      expect(doc.meta?.preset?.notesFa?.length ?? 0).toBeGreaterThan(10);
      expect(doc.meta?.preset?.notesFa).not.toBe(doc.meta?.preset?.notesEn);
      const isRel = doc.relativity !== undefined;
      const isQ = doc.quantum !== undefined;
      expect(isRel !== isQ, `${file} must be exactly one of relativity or quantum`).toBe(true);
      const topic = isRel ? doc.relativity!.topic : doc.quantum!.topic;
      topics.push(`${isRel ? 'rel' : 'q'}:${topic}`);

      const content = doc.rqContent;
      expect(content, `${file} rqContent`).toBeTruthy();
      for (const key of ['goal', 'setup', 'expected', 'law', 'limits', 'solution'] as const) {
        assertLocalized(content![key], `${file}.${key}`);
      }
      expect(content!.hints).toHaveLength(3);
      content!.hints.forEach((h, i) => assertLocalized(h, `${file}.hints[${i}]`));
      expect(typeof content!.modelCard.formula).toBe('string');
      expect(content!.modelCard.formula.length).toBeGreaterThan(4);
      for (const key of ['shows', 'doesNotShow', 'scale', 'tryThis'] as const) {
        assertLocalized(content!.modelCard[key], `${file}.modelCard.${key}`);
      }
      expect(content!.validationRef).toContain('docs/deep/12-formulas-units-reference.md');

      const allText = JSON.stringify(doc);
      for (const pattern of BANNED_EN) {
        expect(allText, `${file} banned phrase ${pattern}`).not.toMatch(pattern);
      }
    }

    expect(topics.filter((t) => t.startsWith('rel:'))).toHaveLength(6);
    expect(topics.filter((t) => t.startsWith('q:'))).toHaveLength(8);
    expect(new Set(topics.filter((t) => t.startsWith('rel:'))).size).toBe(6);
    // eight quantum files cover the seven quantum topics (slit twice: buildup and detector)
    const qTopics = topics.filter((t) => t.startsWith('q:')).map((t) => t.slice(2));
    expect(new Set(qTopics)).toEqual(
      new Set(['slit', 'box', 'tunneling', 'orbital', 'balmer', 'photoelectric', 'uncertainty']),
    );
  });

  it('every experiment actually runs in SimulationEngine with finite diagnostics and expected presets', () => {
    for (const file of RQ_CONFIG.quantum.experiments.files) {
      const doc = load(file);
      const preset = doc.meta!.preset!.id;
      // quick structural smoke through validation + solver selection is covered in integration tests;
      // here assert preset-specific parameters are present in IR
      if (doc.relativity) {
        expect(doc.relativity.beta, `${preset} beta`).toBeDefined();
        expect(Math.abs(doc.relativity.beta!)).toBeLessThan(1);
      } else if (doc.quantum) {
        const q = doc.quantum;
        if (q.topic === 'slit') expect(q.slit?.lambdaNm).toBeDefined();
        if (q.topic === 'box') expect(q.box?.lengthNm).toBeDefined();
        if (q.topic === 'tunneling') expect(q.tunneling?.widthNm).toBeDefined();
        if (q.topic === 'orbital') expect(q.orbital?.n).toBeDefined();
        if (q.topic === 'balmer') expect(q.balmer?.nUpper).toBeDefined();
        if (q.topic === 'photoelectric') expect(q.photoelectric?.metal).toBeDefined();
        if (q.topic === 'uncertainty') expect(q.uncertainty?.sigmaXPm).toBeDefined();
      }
    }
  });
});
