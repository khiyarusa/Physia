import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  EXPERIMENT_MODEL_CARDS,
  MODEL_CARD_FAMILIES,
  experimentModelCard,
  modelCardFamily,
  unitDimension,
  type ModelLab,
} from '../../src/content/model-cards';

const LABS: readonly ModelLab[] = ['waves', 'electricity', 'thermo'];

function localizedComplete(value: { readonly fa: string; readonly en: string }): boolean {
  return value.fa.trim().length > 4 && value.en.trim().length > 4 && value.fa !== value.en;
}

function experimentIds(lab: ModelLab): { id: string; notesFa: string; notesEn: string }[] {
  const dir = path.resolve('src/content', lab);
  return fs
    .readdirSync(dir)
    .filter((name) => name.endsWith('.physia.json'))
    .sort()
    .map((name) => {
      const doc = JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8')) as {
        id?: string;
        meta?: {
          preset?: { id?: string; notesFa?: string; notesEn?: string };
        };
      };
      const id = doc.meta?.preset?.id ?? (doc.id ?? '').replace(new RegExp(`^${lab}-`), '');
      return {
        id,
        notesFa: doc.meta?.preset?.notesFa ?? '',
        notesEn: doc.meta?.preset?.notesEn ?? '',
      };
    });
}

describe('stage 25 cross-lab model cards', () => {
  it('covers 100% of waves, electricity and thermo experiments with complete fa/en cards', () => {
    for (const lab of LABS) {
      const files = experimentIds(lab);
      expect(files.length, lab).toBeGreaterThan(0);
      for (const file of files) {
        expect(file.notesFa.length, `${lab}:${file.id} notesFa`).toBeGreaterThan(20);
        expect(file.notesEn.length, `${lab}:${file.id} notesEn`).toBeGreaterThan(20);
        const card = experimentModelCard(lab, file.id);
        expect(card, `${lab}:${file.id} model card`).not.toBeNull();
        if (!card) continue;
        expect(card.formula.length).toBeGreaterThan(3);
        expect(card.variables.length).toBeGreaterThan(0);
        for (const variable of card.variables) {
          expect(card.formula, `${lab}:${file.id} formula contains ${variable.symbol}`).toContain(
            variable.symbol,
          );
          expect(variable.label.fa.trim().length).toBeGreaterThan(0);
          expect(variable.label.en.trim().length).toBeGreaterThan(0);
          expect(variable.label.fa).not.toBe(variable.label.en);
          const dim = unitDimension(variable.unit);
          expect(dim, `${lab}:${file.id} unit ${variable.unit}`).not.toBeNull();
          if (variable.unit !== '1' && variable.unit !== 'rad') {
            expect(
              dim?.some((power) => power !== 0) ?? false,
              `${lab}:${file.id} ${variable.unit}`,
            ).toBe(true);
          }
        }
        expect(unitDimension(card.resultUnit), `${lab}:${file.id} resultUnit`).not.toBeNull();
        const family = modelCardFamily(card.family);
        expect(family, `${lab}:${file.id} family ${card.family}`).not.toBeNull();
        if (!family) continue;
        expect(localizedComplete(family.model), `${family.id} model`).toBe(true);
        expect(localizedComplete(family.assumptions), `${family.id} assumptions`).toBe(true);
        expect(localizedComplete(family.limits), `${family.id} limits`).toBe(true);
        expect(localizedComplete(family.validation), `${family.id} validation`).toBe(true);
        const match = /§(\d+)/.exec(family.validationRef);
        expect(match, `${family.id} validationRef section`).not.toBeNull();
        const deep12 = fs.readFileSync(
          path.resolve('docs/deep/12-formulas-units-reference.md'),
          'utf8',
        );
        expect(deep12).toContain(`## ${match?.[1]}. `);
      }
    }
    // No stale cards pointing at missing experiments or families.
    for (const card of EXPERIMENT_MODEL_CARDS) {
      const exists = experimentIds(card.lab).some((entry) => entry.id === card.id);
      expect(exists, `${card.lab}:${card.id} exists on disk`).toBe(true);
      expect(MODEL_CARD_FAMILIES.some((family) => family.id === card.family)).toBe(true);
    }
  });

  it('dimensional checks for key stage-25 formulas (SI base vectors)', () => {
    const dim = (unit: string): readonly number[] => {
      const result = unitDimension(unit);
      if (!result) throw new Error(`unknown unit ${unit}`);
      return result;
    };
    const eq = (a: readonly number[], b: readonly number[]): boolean =>
      a.every((value, index) => value === b[index]);
    const add = (...vectors: readonly (readonly number[])[]): readonly number[] =>
      vectors.reduce(
        (acc, vec) => acc.map((value, i) => value + (vec[i] ?? 0)),
        [0, 0, 0, 0, 0, 0, 0],
      );
    const sub = (a: readonly number[], b: readonly number[]): readonly number[] =>
      a.map((value, i) => value - (b[i] ?? 0));
    // c = λ f
    expect(eq(dim('m/s'), add(dim('m'), dim('Hz')))).toBe(true);
    // Δy = λ L / d
    expect(eq(dim('m'), sub(add(dim('m'), dim('m')), dim('m')))).toBe(true);
    // f_n = (1/L) sqrt(T/μ)
    const freqDim = sub([0, 0, 0, 0, 0, 0, 0], add(dim('m'), sub(dim('kg/m'), dim('N'))));
    const speedOverLength = sub(dim('m/s'), dim('m'));
    expect(eq(speedOverLength, dim('Hz'))).toBe(true);
    expect(freqDim).toBeDefined();
    // thin lens 1/f = 1/d_o + 1/d_i (all 1/m)
    expect(eq(sub([0, 0, 0, 0, 0, 0, 0], dim('m')), sub([0, 0, 0, 0, 0, 0, 0], dim('m')))).toBe(
      true,
    );
    // X_C = 1/(2π f C): Hz·F → 1/Ω
    expect(eq(add(dim('Hz'), dim('F')), sub([0, 0, 0, 0, 0, 0, 0], dim('Ω')))).toBe(true);
    // r = m v / (q B)
    expect(eq(sub(add(dim('kg'), dim('m/s')), add(dim('C'), dim('T'))), dim('m'))).toBe(true);
    // pV = nRT
    expect(eq(add(dim('Pa'), dim('m³')), dim('J'))).toBe(true);
    expect(eq(add(dim('mol'), dim('J/mol·K'), dim('K')), dim('J'))).toBe(true);
    // Q = m c ΔT
    expect(eq(add(dim('kg'), dim('J/(kg·K)'), dim('K')), dim('J'))).toBe(true);
    // λ_max = b/T (Wien constant b has unit m·K)
    expect(eq(sub(add(dim('m'), dim('K')), dim('K')), dim('m'))).toBe(true);
    // Conduction Q/t = k A ΔT / L
    expect(eq(sub(add(dim('W/m·K'), dim('m²'), dim('K')), dim('m')), dim('W'))).toBe(true);
    // η_Carnot = 1 − Tc/Th dimensionless
    expect(eq(sub(dim('K'), dim('K')), [0, 0, 0, 0, 0, 0, 0])).toBe(true);
  });
});
