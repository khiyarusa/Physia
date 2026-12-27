#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const manifestPath = path.join(root, 'src/content/manifest.json');
const coveragePath = path.join(root, 'docs/qa/catalog-coverage.json');

const LABS = ['mechanics', 'gravity', 'fluids', 'waves', 'electricity', 'thermo', 'rq'];
const FLOORS = {
  experiments: 10,
  missions: 8,
  presets: 4,
  sandboxStarters: 12,
  sandboxChallenges: 8,
  catalogExperiments: 128,
};

const CONTENT_DIRS = {
  gravity: 'gravity',
  fluids: 'fluids',
  waves: 'waves',
  electricity: 'electricity',
  thermo: 'thermo',
  rq: 'rq',
};

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function listPhysiaFiles(dir) {
  const full = path.join(root, 'src/content', dir);
  if (!fs.existsSync(full)) return [];
  return fs
    .readdirSync(full)
    .filter((name) => name.endsWith('.physia.json'))
    .sort();
}

function mechanicsExperimentIds() {
  const source = fs.readFileSync(path.join(root, 'src/labs/mechanics/experiments.ts'), 'utf8');
  return [...source.matchAll(/^const \w+Experiment: ExperimentDef = \{\n\s+id: '([^']+)'/gm)].map(
    (match) => match[1],
  );
}

function missionStats() {
  const dir = path.join(root, 'src/content/missions');
  const files = fs
    .readdirSync(dir)
    .filter((name) => name.endsWith('.mission.json'))
    .sort();
  const byLab = Object.fromEntries(LABS.map((lab) => [lab, 0]));
  let withPredict = 0;
  for (const file of files) {
    const doc = readJson(path.join(dir, file));
    if (typeof doc.lab === 'string' && doc.lab in byLab) byLab[doc.lab] += 1;
    if (Array.isArray(doc.predict) && doc.predict.length > 0) withPredict += 1;
  }
  return { files, byLab, withPredict };
}

function glossaryTerms() {
  const source = fs.readFileSync(path.join(root, 'src/content/glossary.ts'), 'utf8');
  return (source.match(/^\s+termEn:/gm) ?? []).length;
}

function buildManifest() {
  const mechIds = mechanicsExperimentIds();
  const missions = missionStats();
  const sandboxFiles = listPhysiaFiles('sandbox');
  const glossary = glossaryTerms();
  const labs = {};
  const gaps = [];
  const totals = { experiments: 0, missions: 0, presets: 0 };

  for (const lab of LABS) {
    const experimentFiles = lab === 'mechanics' ? mechIds : listPhysiaFiles(CONTENT_DIRS[lab]);
    const labsWith = {
      experiments: experimentFiles.length,
      missions: missions.byLab[lab] ?? 0,
      presets: experimentFiles.length,
      locales: ['fa', 'en'],
    };
    labs[lab] = labsWith;
    totals.experiments += labsWith.experiments;
    totals.missions += labsWith.missions;
    totals.presets += labsWith.presets;
    if (labsWith.experiments < FLOORS.experiments) {
      gaps.push(`${lab}.experiments: ${labsWith.experiments}/${FLOORS.experiments}`);
    }
    if (labsWith.missions < FLOORS.missions) {
      gaps.push(`${lab}.missions: ${labsWith.missions}/${FLOORS.missions}`);
    }
    if (labsWith.presets < FLOORS.presets) {
      gaps.push(`${lab}.presets: ${labsWith.presets}/${FLOORS.presets}`);
    }
  }

  const sandbox = {
    starters: sandboxFiles.length,
    challenges: 0,
    starterFiles: sandboxFiles,
  };
  if (sandbox.starters < FLOORS.sandboxStarters) {
    gaps.push(`sandbox.starters: ${sandbox.starters}/${FLOORS.sandboxStarters}`);
  }
  if (sandbox.challenges < FLOORS.sandboxChallenges) {
    gaps.push(`sandbox.challenges: ${sandbox.challenges}/${FLOORS.sandboxChallenges}`);
  }
  const coverage = fs.existsSync(coveragePath) ? readJson(coveragePath) : null;
  const catalogShipped = coverage?.totals?.shipped ?? 0;
  const catalogListed = coverage?.totals?.listed ?? FLOORS.catalogExperiments;
  if (catalogShipped < FLOORS.catalogExperiments) {
    gaps.push(`catalog.experiments: ${catalogShipped}/${catalogListed}`);
  }

  return {
    schemaVersion: 1,
    generatedFrom: [
      'src/labs/mechanics/experiments.ts',
      'src/content/{gravity,fluids,waves,electricity,thermo,rq,sandbox}/*.physia.json',
      'src/content/missions/*.mission.json',
      'src/content/glossary.ts',
      'docs/qa/catalog-coverage.json',
    ],
    labs,
    sandbox,
    totals: {
      ...totals,
      sandboxStarters: sandbox.starters,
      sandboxChallenges: sandbox.challenges,
      glossaryTerms: glossary,
      missionsWithPredict: missions.withPredict,
      catalogExperimentsShipped: catalogShipped,
      catalogExperimentsTotal: catalogListed,
      catalogExperimentsCut: coverage?.totals?.cut ?? 0,
    },
    targets: {
      perLab: {
        experiments: FLOORS.experiments,
        missions: FLOORS.missions,
        presets: FLOORS.presets,
      },
      sandbox: {
        starters: FLOORS.sandboxStarters,
        challenges: FLOORS.sandboxChallenges,
      },
      catalogExperiments: FLOORS.catalogExperiments,
      catalogCoverageShipped: catalogShipped,
      catalogCoverageCut: coverage?.totals?.cut ?? 0,
    },
    meetsStage18Floors: gaps.length === 0,
    gaps,
  };
}

function manifestText(manifest) {
  return `${JSON.stringify(manifest, null, 2)}\n`;
}

function faDigits(value) {
  const map = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];
  return String(value).replace(/\d/g, (digit) => map[Number(digit)]);
}

function readmeBlocks(manifest) {
  const t = manifest.totals;
  const missionFloor = manifest.targets.perLab.missions * LABS.length;
  const challengesFloor = manifest.targets.sandbox.challenges;
  const en =
    `<!-- content-manifest:start -->\n` +
    `- Content manifest (generated): **${t.experiments}** lab experiments, **${t.missions}** missions ` +
    `(floor ${missionFloor}), **${t.sandboxStarters}** sandbox starters (floor ${manifest.targets.sandbox.starters}), ` +
    `**${t.sandboxChallenges}** sandbox challenges (floor ${challengesFloor}), **${t.glossaryTerms}** glossary terms; ` +
    `**${t.catalogExperimentsShipped} / ${t.catalogExperimentsTotal}** deep/11 catalog entries shipped across labs (${t.catalogExperimentsCut} cut with reasons); ` +
    `meets stage-18 floors: **${manifest.meetsStage18Floors}** (honest gaps: ${manifest.gaps.join(', ')}).\n` +
    `<!-- content-manifest:end -->`;
  const fa =
    `<!-- content-manifest:start -->\n` +
    `- فهرست تولیدشدهٔ محتوا: **${faDigits(t.experiments)}** آزمایش آزمایشگاهی، **${faDigits(t.missions)}** ماموریت ` +
    `(کف ${faDigits(missionFloor)})، **${faDigits(t.sandboxStarters)}** شروع‌کنندهٔ سندباکس (کف ${faDigits(manifest.targets.sandbox.starters)})، ` +
    `**${faDigits(t.sandboxChallenges)}** چالش سندباکس (کف ${faDigits(challengesFloor)})، **${faDigits(t.glossaryTerms)}** اصطلاح واژه‌نامه؛ ` +
    `**${faDigits(t.catalogExperimentsShipped)} / ${faDigits(t.catalogExperimentsTotal)}** ورودی کاتالوگ deep/11 در آزمایشگاه‌ها ساخته شده (${faDigits(t.catalogExperimentsCut)} با دلیل حذف شده)؛ ` +
    `رسیدن به کف‌های گام ۱۸: **${manifest.meetsStage18Floors ? 'بله' : 'نه'}** (شکاف‌های صادقانه در src/content/manifest.json و PROGRESS).\n` +
    `<!-- content-manifest:end -->`;
  return { en, fa };
}

function replaceBlock(text, block) {
  const pattern = /<!-- content-manifest:start -->[\s\S]*?<!-- content-manifest:end -->/;
  if (!pattern.test(text)) {
    return null;
  }
  return text.replace(pattern, block);
}

const check = process.argv.includes('--check');
const manifest = buildManifest();
const serialized = manifestText(manifest);

if (!check) {
  fs.writeFileSync(manifestPath, serialized);
  for (const [file, key] of [
    ['README.md', 'en'],
    ['README.fa.md', 'fa'],
  ]) {
    const full = path.join(root, file);
    const existing = fs.readFileSync(full, 'utf8');
    const block = readmeBlocks(manifest)[key];
    const updated = replaceBlock(existing, block);
    if (updated === null) {
      console.error(`Missing content-manifest markers in ${file}`);
      process.exit(1);
    }
    fs.writeFileSync(full, updated);
  }
  console.log(
    `content manifest written: ${manifest.totals.experiments} experiments, ` +
      `${manifest.totals.missions} missions, ${manifest.totals.sandboxStarters} sandbox starters, ` +
      `${manifest.gaps.length} gaps`,
  );
  process.exit(0);
}

const errors = [];
if (!fs.existsSync(manifestPath)) {
  errors.push('src/content/manifest.json is missing; run `pnpm generate:content`');
} else if (fs.readFileSync(manifestPath, 'utf8') !== serialized) {
  errors.push('src/content/manifest.json is stale; run `pnpm generate:content`');
}
for (const [file, key] of [
  ['README.md', 'en'],
  ['README.fa.md', 'fa'],
]) {
  const full = path.join(root, file);
  const existing = fs.readFileSync(full, 'utf8');
  const expected = readmeBlocks(manifest)[key];
  const actual = existing.match(
    /<!-- content-manifest:start -->[\s\S]*?<!-- content-manifest:end -->/,
  )?.[0];
  if (!actual) {
    errors.push(`${file} is missing content-manifest markers`);
  } else if (actual !== expected) {
    errors.push(`${file} content-manifest block is stale; run \`pnpm generate:content\``);
  }
}

if (errors.length > 0) {
  console.error(`content manifest check failed (${errors.length}):`);
  for (const error of errors) console.error(`  - ${error}`);
  process.exit(1);
}
console.log(
  `content manifest check passed: ${manifest.totals.experiments} experiments, ` +
    `${manifest.totals.missions} missions, ${manifest.totals.sandboxStarters} starters, ` +
    `${manifest.totals.glossaryTerms} glossary terms, stage-18 floors met: ${manifest.meetsStage18Floors}`,
);
