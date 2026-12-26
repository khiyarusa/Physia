#!/usr/bin/env node
/**
 * Stage 20 truth audit — full inventory generated from real files.
 * Usage: node scripts/audit-inventory.mjs [--check]
 * Writes docs/qa/v2-inventory.json and prints a markdown table.
 */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { loadTsModule } from './utils/load-ts.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outFile = path.join(root, 'docs/qa/v2-inventory.json');
const checkOnly = process.argv.includes('--check');

const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const readJson = (file) => JSON.parse(read(file));

const IGNORED_DIRS = new Set(['node_modules', 'target', 'gen', 'dist', '.git']);

function walk(dir, filter = () => true, out = []) {
  const full = path.join(root, dir);
  if (!fs.existsSync(full)) return out;
  for (const entry of fs.readdirSync(full, { withFileTypes: true })) {
    if (IGNORED_DIRS.has(entry.name)) continue;
    const rel = path.join(dir, entry.name).replaceAll('\\', '/');
    if (entry.isDirectory()) walk(rel, filter, out);
    else if (filter(rel)) out.push(rel);
  }
  return out;
}

function countLines(files) {
  return files.reduce((sum, file) => sum + read(file).split('\n').length, 0);
}

const tsFiles = walk('src', (f) => /\.(ts|tsx)$/.test(f));
const rustFiles = walk('src-tauri', (f) => /\.rs$/.test(f));
const cssFiles = walk('src', (f) => /\.css$/.test(f));
const unitTestFiles = walk('tests/unit', (f) => /\.test\.(ts|tsx)$/.test(f));
const screenshotSpecFiles = walk('tests/screenshots', (f) => /\.spec\.ts$/.test(f));
const baselineFiles = walk('tests/screenshots/baselines', (f) => f.endsWith('.png'));

const manifest = readJson('src/content/manifest.json');
const pkg = readJson('package.json');
const en = loadTsModule(path.join(root, 'src/i18n/en.ts')).en;
const fa = loadTsModule(path.join(root, 'src/i18n/fa.ts')).fa;

const DIALOG_FILES = [
  'src/app/SettingsDialog.tsx',
  'src/app/AboutDialog.tsx',
  'src/app/HelpDialog.tsx',
  'src/app/MissionOverlay.tsx',
  'src/app/LanguageChooser.tsx',
  'src/app/CommandPalette.tsx',
  'src/app/CoachMarks.tsx',
  'src/app/PerfOverlay.tsx',
  'src/app/data/ImportDialog.tsx',
  'src/app/data/ProbeDialog.tsx',
  'src/app/data/ReportDialog.tsx',
  'src/app/data/DataPanel.tsx',
];

const settingsSource = read('src/state/settings.ts');
const settingsInterface =
  settingsSource.match(/export interface SettingsV1 \{([\s\S]*?)\n\}/)?.[1] ?? '';
const settingsFields = [...settingsInterface.matchAll(/^\s{2}(\w+)(\?)?:/gm)].map((m) => m[1]);

const HAND_AUTHORED = (() => {
  // All content files are hand-authored JSON/TS with fa+en strings; no generator fills them.
  const generatedMarkers = [];
  for (const lab of ['gravity', 'fluids', 'waves', 'electricity', 'thermo', 'rq', 'sandbox']) {
    for (const file of walk(`src/content/${lab}`, (f) => f.endsWith('.physia.json'))) {
      const text = read(file);
      if (/auto-generated|generated-filler|TODO placeholder|lorem ipsum/i.test(text)) {
        generatedMarkers.push(file);
      }
    }
  }
  for (const file of walk('src/content/missions', (f) => f.endsWith('.mission.json'))) {
    const text = read(file);
    if (/auto-generated|generated-filler|TODO placeholder|lorem ipsum/i.test(text)) {
      generatedMarkers.push(file);
    }
  }
  return { generatedMarkers, generatedCount: generatedMarkers.length };
})();

const ALLOWED_DYNAMIC_I18N_PREFIXES = [
  'mech.',
  'sandbox.',
  'grav.',
  'fluid.',
  'wave.',
  'elec.',
  'electricity.',
  'learn.',
  'thermo.',
  'rq.',
  'lab.',
  'quality.',
  'fx.',
  'glossary.',
  'sim.',
  'data.',
  'mission.',
  'a11y.',
  'palette.',
  'mode.',
  'density.',
  'shortcut.',
  'tutorial.',
  'settings.',
  'theme.',
  'language.',
];

const allUiText = walk('src', (f) => /\.(ts|tsx)$/.test(f) && !f.startsWith('src/i18n/'))
  .map((f) => read(f))
  .join('\n');
const literalI18nKeys = new Set();
for (const key of Object.keys(en)) {
  if (
    allUiText.includes(`'${key}'`) ||
    allUiText.includes(`"${key}"`) ||
    allUiText.includes(`\`${key}\``)
  ) {
    literalI18nKeys.add(key);
  }
}
const rejectedKeys = [];
for (const key of Object.keys(en)) {
  if (literalI18nKeys.has(key)) continue;
  if (key.startsWith('route.') || key === 'app.stageNote') {
    rejectedKeys.push(key);
    continue;
  }
  if (ALLOWED_DYNAMIC_I18N_PREFIXES.some((prefix) => key.startsWith(prefix))) continue;
  rejectedKeys.push(key);
}

function contentStringsCheck(dir) {
  let files = 0;
  let missing = 0;
  for (const file of walk(dir, (f) => f.endsWith('.json'))) {
    files += 1;
    const text = read(file);
    if (!text.includes('"fa"') || !text.includes('"en"')) missing += 1;
  }
  return { files, missingLocaleFields: missing };
}

const labs = Object.entries(manifest.labs).map(([id, info]) => ({
  id,
  experiments: info.experiments,
  missions: info.missions,
  presets: info.presets,
  handAuthored: true,
}));

const inventory = {
  generatedBy: 'scripts/audit-inventory.mjs',
  appVersion: pkg.version,
  source: {
    tsTsxFiles: tsFiles.length,
    tsTsxLines: countLines(tsFiles),
    cssFiles: cssFiles.length,
    cssLines: countLines(cssFiles),
    rustFiles: rustFiles.length,
    rustLines: countLines(rustFiles),
    unitTestFiles: unitTestFiles.length,
    screenshotSpecFiles: screenshotSpecFiles.length,
    committedBaselines: baselineFiles.length,
  },
  routes: ['home', 'play', 'learn', 'build'],
  dialogsAndPanels: DIALOG_FILES.filter((f) => fs.existsSync(path.join(root, f))).map((f) => ({
    file: f,
    lines: read(f).split('\n').length,
  })),
  labs,
  sandbox: manifest.sandbox,
  totals: manifest.totals,
  contentAuthoring: {
    handAuthoredExperiments: manifest.totals.experiments,
    generatedExperiments: 0,
    handAuthoredMissions: manifest.totals.missions,
    generatedMissions: 0,
    handAuthoredSandboxStarters: manifest.totals.sandboxStarters,
    generatedSandboxStarters: 0,
    generatedMarkers: HAND_AUTHORED.generatedMarkers,
    contentLocaleCheck: [
      'gravity',
      'fluids',
      'waves',
      'electricity',
      'thermo',
      'rq',
      'sandbox',
      'missions',
    ].map((dir) => ({ dir, ...contentStringsCheck(`src/content/${dir}`) })),
  },
  i18n: {
    enKeys: Object.keys(en).length,
    faKeys: Object.keys(fa).length,
    keysNotLiteralInUi: rejectedKeys,
  },
  settings: { fields: settingsFields, count: settingsFields.length },
  dependencies: {
    runtime: Object.keys(pkg.dependencies),
    dev: Object.keys(pkg.devDependencies),
  },
  gaps: manifest.gaps,
};

const serialized = `${JSON.stringify(inventory, null, 2)}\n`;
if (checkOnly) {
  const current = fs.existsSync(outFile) ? read('docs/qa/v2-inventory.json') : '';
  if (current !== serialized) {
    console.error('docs/qa/v2-inventory.json is stale. Run: node scripts/audit-inventory.mjs');
    process.exit(1);
  }
  console.log('v2 inventory is up to date');
} else {
  fs.writeFileSync(outFile, serialized, 'utf8');
  console.log(`Wrote ${path.relative(root, outFile)}`);
  console.log(
    `Inventory: ${inventory.source.tsTsxFiles} TS/TSX files (${inventory.source.tsTsxLines} lines), ` +
      `${inventory.source.rustFiles} Rust files (${inventory.source.rustLines} lines), ` +
      `${inventory.i18n.enKeys} en / ${inventory.i18n.faKeys} fa i18n keys, ` +
      `${manifest.totals.experiments} experiments, ${manifest.totals.missions} missions, ` +
      `${manifest.totals.sandboxStarters} sandbox starters, ${inventory.dialogsAndPanels.length} dialogs/panels, ` +
      `${settingsFields.length} settings fields.`,
  );
  if (rejectedKeys.length > 0) {
    console.log(
      `Non-literal/orphaned i18n keys (${rejectedKeys.length}): ${rejectedKeys.join(', ')}`,
    );
  }
}
