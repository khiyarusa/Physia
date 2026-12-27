import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

interface CoverageEntry {
  readonly id: string;
  readonly title: string;
  readonly difficulty: number;
  readonly status: 'shipped' | 'cut';
  readonly lab?: string;
  readonly experiment?: string;
  readonly reason?: { readonly en: string; readonly fa: string };
}

interface CoverageFile {
  readonly totals: {
    readonly listed: number;
    readonly shipped: number;
    readonly cut: number;
    readonly byLab: Readonly<Record<string, number>>;
  };
  readonly entries: readonly CoverageEntry[];
}

const COVERAGE = JSON.parse(
  fs.readFileSync(path.resolve('docs/qa/catalog-coverage.json'), 'utf8'),
) as CoverageFile;

function targetExists(lab: string, experiment: string): boolean {
  if (lab === 'mechanics') {
    const source = fs.readFileSync(path.resolve('src/labs/mechanics/experiments.ts'), 'utf8');
    return source.includes(`id: '${experiment}'`);
  }
  const dir = path.resolve('src/content', lab);
  return fs
    .readdirSync(dir)
    .filter((name) => name.endsWith('.physia.json'))
    .some((name) => {
      const doc = JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8')) as {
        id?: string;
        meta?: { preset?: { id?: string } };
      };
      const id = doc.meta?.preset?.id ?? (doc.id ?? '').replace(new RegExp(`^${lab}-`), '');
      const stripped = name.replace(/^\d+-/, '').replace(/\.physia\.json$/, '');
      return id === experiment || stripped === experiment;
    });
}

describe('stage 26 deep/11 experiment catalog coverage', () => {
  it('accounts for every listed catalog ID as shipped (real file) or cut with bilingual reason', () => {
    expect(COVERAGE.entries).toHaveLength(128);
    expect(COVERAGE.totals.listed).toBe(128);
    expect(COVERAGE.totals.shipped + COVERAGE.totals.cut).toBe(128);
    const ids = new Set<string>();
    let shipped = 0;
    let cut = 0;
    for (const entry of COVERAGE.entries) {
      expect(ids.has(entry.id), `duplicate ${entry.id}`).toBe(false);
      ids.add(entry.id);
      expect(entry.title.length).toBeGreaterThan(2);
      expect(entry.difficulty, `${entry.id} difficulty`).toBeGreaterThanOrEqual(1);
      expect(entry.difficulty, `${entry.id} difficulty`).toBeLessThanOrEqual(5);
      if (entry.status === 'shipped') {
        shipped += 1;
        expect(entry.lab, `${entry.id} lab`).toBeTruthy();
        expect(entry.experiment, `${entry.id} experiment`).toBeTruthy();
        expect(targetExists(entry.lab ?? '', entry.experiment ?? ''), entry.id).toBe(true);
      } else {
        cut += 1;
        expect(entry.reason?.en.trim().length, `${entry.id} en reason`).toBeGreaterThan(20);
        expect(entry.reason?.fa.trim().length, `${entry.id} fa reason`).toBeGreaterThan(20);
        expect(entry.reason?.en).not.toBe(entry.reason?.fa);
      }
    }
    expect(shipped).toBe(COVERAGE.totals.shipped);
    expect(cut).toBe(COVERAGE.totals.cut);
    expect(shipped).toBeGreaterThanOrEqual(70);
  });
});
