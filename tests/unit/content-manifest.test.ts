import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import manifest from '../../src/content/manifest.json';

const LABS = ['mechanics', 'gravity', 'fluids', 'waves', 'electricity', 'thermo', 'rq'] as const;

function listPhysia(lab: string): string[] {
  if (lab === 'mechanics') return [];
  const dir = path.resolve('src/content', lab);
  return fs
    .readdirSync(dir)
    .filter((name) => name.endsWith('.physia.json'))
    .sort();
}

describe('stage 18 generated content manifest', () => {
  it('matches the real content files and reports honest stage-18 gaps', () => {
    const mechSource = fs.readFileSync(path.resolve('src/labs/mechanics/experiments.ts'), 'utf8');
    const mechIds = [
      ...mechSource.matchAll(/^const \w+Experiment: ExperimentDef = \{\n\s+id: '([^']+)'/gm),
    ].map((match) => match[1]);
    expect(mechIds).toHaveLength(16);

    const missionDir = path.resolve('src/content/missions');
    const missionFiles = fs
      .readdirSync(missionDir)
      .filter((name) => name.endsWith('.mission.json'))
      .sort();
    const missionCounts: Record<string, number> = Object.fromEntries(LABS.map((lab) => [lab, 0]));
    for (const file of missionFiles) {
      const doc = JSON.parse(fs.readFileSync(path.join(missionDir, file), 'utf8')) as {
        lab?: string;
        title?: { en?: string; fa?: string };
        steps?: Array<{
          goalText?: { en?: string; fa?: string };
          hints?: Array<{ en?: string; fa?: string }>;
        }>;
      };
      expect(doc.title?.en?.trim().length, `${file} title.en`).toBeGreaterThan(0);
      expect(doc.title?.fa?.trim().length, `${file} title.fa`).toBeGreaterThan(0);
      expect((doc.steps?.length ?? 0) >= 2, `${file} steps`).toBe(true);
      for (const [index, step] of (doc.steps ?? []).entries()) {
        expect(step.goalText?.en?.trim().length, `${file} step ${index} goal.en`).toBeGreaterThan(
          0,
        );
        expect(step.goalText?.fa?.trim().length, `${file} step ${index} goal.fa`).toBeGreaterThan(
          0,
        );
        expect(step.hints?.length, `${file} step ${index} hints`).toBe(3);
        for (const hint of step.hints ?? []) {
          expect(hint.en?.trim().length, `${file} step ${index} hint.en`).toBeGreaterThan(6);
          expect(hint.fa?.trim().length, `${file} step ${index} hint.fa`).toBeGreaterThan(6);
        }
      }
      if (doc.lab && doc.lab in missionCounts) {
        missionCounts[doc.lab] = (missionCounts[doc.lab] ?? 0) + 1;
      }
    }
    expect(missionFiles).toHaveLength(manifest.totals.missions);

    let experimentTotal = 0;
    for (const lab of LABS) {
      const actualExperiments = lab === 'mechanics' ? mechIds.length : listPhysia(lab).length;
      experimentTotal += actualExperiments;
      expect(manifest.labs[lab].experiments, `${lab} experiments`).toBe(actualExperiments);
      expect(manifest.labs[lab].missions, `${lab} missions`).toBe(missionCounts[lab]);
      expect(manifest.labs[lab].presets, `${lab} presets`).toBe(actualExperiments);
      expect(manifest.labs[lab].locales).toEqual(['fa', 'en']);
    }
    expect(experimentTotal).toBe(manifest.totals.experiments);
    expect(manifest.totals.experiments).toBe(95);
    expect(manifest.totals.missions).toBe(27);
    expect(manifest.totals.sandboxStarters).toBe(8);
    expect(manifest.totals.glossaryTerms).toBe(22);
    expect(manifest.totals.catalogExperimentsShipped).toBeGreaterThanOrEqual(70);
    expect(manifest.totals.catalogExperimentsTotal).toBe(128);
    expect(manifest.totals.catalogExperimentsCut).toBe(
      manifest.totals.catalogExperimentsTotal - manifest.totals.catalogExperimentsShipped,
    );
    expect(manifest.meetsStage18Floors).toBe(false);
    expect(manifest.gaps.length).toBeGreaterThan(0);
    for (const lab of LABS) {
      expect(manifest.gaps).toContain(`${lab}.missions: ${missionCounts[lab]}/8`);
    }
    expect(manifest.gaps).toContain('sandbox.starters: 8/12');
    expect(manifest.gaps).toContain('sandbox.challenges: 0/8');

    const sandboxFiles = fs
      .readdirSync(path.resolve('src/content/sandbox'))
      .filter((name) => name.endsWith('.physia.json'))
      .sort();
    expect(sandboxFiles).toEqual(manifest.sandbox.starterFiles);
  });

  it('keeps README manifest blocks equal to the generated counts', () => {
    const en = fs.readFileSync(path.resolve('README.md'), 'utf8');
    const fa = fs.readFileSync(path.resolve('README.fa.md'), 'utf8');
    for (const text of [en, fa]) {
      expect(text).toContain('<!-- content-manifest:start -->');
      expect(text).toContain('<!-- content-manifest:end -->');
    }
    expect(en).toContain(`**${manifest.totals.experiments}** lab experiments`);
    expect(en).toContain(`**${manifest.totals.missions}** missions`);
    expect(en).toContain(`**${manifest.totals.sandboxStarters}** sandbox starters`);
    expect(en).toContain(
      `**${manifest.totals.catalogExperimentsShipped} / ${manifest.totals.catalogExperimentsTotal}** deep/11 catalog entries shipped`,
    );
    expect(en).toContain(`meets stage-18 floors: **${manifest.meetsStage18Floors}**`);
    expect(fa).toContain('فهرست تولیدشدهٔ محتوا');
  });
});
