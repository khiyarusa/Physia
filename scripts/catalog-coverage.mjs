#!/usr/bin/env node
/**
 * Stage 26 catalog coverage generator/checker. Parses every experiment ID listed
 * in docs/deep/11-experiment-catalog.md and classifies it as shipped (mapped to
 * a real hand-authored experiment on disk) or explicitly cut with a bilingual
 * reason from src/config/catalog.ts. Writes docs/qa/catalog-coverage.json.
 */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { loadTsModule } from './utils/load-ts.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outFile = path.join(root, 'docs/qa/catalog-coverage.json');
const catalogFile = path.join(root, 'docs/deep/11-experiment-catalog.md');
const CATEGORY_ORDER = ['MEC', 'GRV', 'FLU', 'WAV', 'ELM', 'THM', 'REL', 'QNT'];

function mechanicsExperimentIds() {
  const source = fs.readFileSync(path.join(root, 'src/labs/mechanics/experiments.ts'), 'utf8');
  return new Set(
    [...source.matchAll(/^const \w+Experiment: ExperimentDef = \{\n\s+id: '([^']+)'/gm)].map(
      (m) => m[1],
    ),
  );
}

function physicsExperimentIds(lab) {
  const dir = path.join(root, 'src/content', lab);
  const ids = new Set();
  for (const name of fs.readdirSync(dir).filter((n) => n.endsWith('.physia.json'))) {
    const doc = JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'));
    const id = doc.meta?.preset?.id ?? (doc.id ?? '').replace(new RegExp(`^${lab}-`), '');
    ids.add(id);
    const stripped = name.replace(/^\d+-/, '').replace(/\.physia\.json$/, '');
    ids.add(stripped);
  }
  return ids;
}

export function buildCatalogCoverage() {
  const source = fs.readFileSync(catalogFile, 'utf8');
  const rows = new Map();
  for (const line of source.split('\n')) {
    const match = /^\| ((?:MEC|GRV|FLU|WAV|ELM|THM|REL|QNT)-\d{2}) \|/.exec(line);
    if (!match) continue;
    const cells = line.split('|').map((cell) => cell.trim());
    const id = cells[1];
    if (!id) continue;
    const title = cells[2] ?? '';
    const parsedDiff = Number(cells[cells.length - 3]);
    const difficulty =
      Number.isInteger(parsedDiff) && parsedDiff >= 1 && parsedDiff <= 5 ? parsedDiff : 0;
    if (!rows.has(id)) rows.set(id, { title, difficulty });
  }
  const config = loadTsModule(path.join(root, 'src/config/catalog.ts'));
  const shipped = config.CATALOG_SHIPPED;
  const cutReasons = config.CATALOG_CUT_REASONS;
  const errors = [];
  const mechIds = mechanicsExperimentIds();
  const labIds = {};
  for (const lab of ['gravity', 'fluids', 'waves', 'electricity', 'thermo', 'rq']) {
    labIds[lab] = physicsExperimentIds(lab);
  }
  const entries = [...rows.entries()]
    .map(([id, meta]) => ({ id, title: meta.title, difficulty: meta.difficulty }))
    .sort((a, b) => {
      const ca = CATEGORY_ORDER.indexOf(a.id.slice(0, 3));
      const cb = CATEGORY_ORDER.indexOf(b.id.slice(0, 3));
      return ca - cb || a.id.localeCompare(b.id);
    })
    .map(({ id, title, difficulty }) => {
      if (difficulty < 1 || difficulty > 5) {
        errors.push(`${id}: catalog difficulty ${difficulty} out of 1..5`);
      }
      const target = shipped[id];
      if (target) {
        const exists =
          target.lab === 'mechanics'
            ? mechIds.has(target.experiment)
            : (labIds[target.lab]?.has(target.experiment) ?? false);
        if (!exists) {
          errors.push(`${id}: shipped target ${target.lab}:${target.experiment} does not exist`);
        }
        return {
          id,
          title,
          difficulty,
          status: 'shipped',
          lab: target.lab,
          experiment: target.experiment,
        };
      }
      const reason = cutReasons[id.slice(0, 3)];
      if (!reason || !reason.en || !reason.fa) {
        errors.push(`${id}: missing bilingual cut reason`);
      }
      return {
        id,
        title,
        difficulty,
        status: 'cut',
        reason: reason ?? { en: '', fa: '' },
      };
    });
  for (const id of Object.keys(shipped)) {
    if (!rows.has(id)) errors.push(`${id}: mapped in catalog.ts but not listed in deep/11`);
  }
  if (entries.length !== 128) {
    errors.push(`deep/11 listed ${entries.length} unique catalog IDs (expected 128)`);
  }
  const byLab = {};
  for (const entry of entries) {
    if (entry.status === 'shipped' && entry.lab) {
      byLab[entry.lab] = (byLab[entry.lab] ?? 0) + 1;
    }
  }
  const shippedCount = entries.filter((entry) => entry.status === 'shipped').length;
  return {
    errors,
    coverage: {
      generatedBy: 'scripts/catalog-coverage.mjs',
      catalogSource: 'docs/deep/11-experiment-catalog.md',
      totals: {
        listed: entries.length,
        shipped: shippedCount,
        cut: entries.length - shippedCount,
        byLab,
      },
      entries,
    },
  };
}

export function serializeCoverage(coverage) {
  return `${JSON.stringify(coverage, null, 2)}\n`;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const check = process.argv.includes('--check');
  const { errors, coverage } = buildCatalogCoverage();
  const serialized = serializeCoverage(coverage);
  if (errors.length > 0) {
    for (const error of errors) console.error(error);
    process.exit(1);
  }
  if (!check) {
    fs.writeFileSync(outFile, serialized);
    console.log(
      `catalog coverage written: ${coverage.totals.shipped}/${coverage.totals.listed} shipped, ` +
        `${coverage.totals.cut} cut with reasons`,
    );
    process.exit(0);
  }
  if (!fs.existsSync(outFile)) {
    console.error('docs/qa/catalog-coverage.json missing; run `pnpm generate:catalog`');
    process.exit(1);
  }
  if (fs.readFileSync(outFile, 'utf8') !== serialized) {
    console.error('docs/qa/catalog-coverage.json is stale; run `pnpm generate:catalog`');
    process.exit(1);
  }
  console.log(
    `catalog coverage check passed: ${coverage.totals.shipped}/${coverage.totals.listed} shipped, ` +
      `${coverage.totals.cut} cut with reasons`,
  );
}
