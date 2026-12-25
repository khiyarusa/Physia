#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
/**
 * Legacy files that still hold canvas/3D material literals or tuned inline geometry
 * from stages 00–12. New UI (stage 13+) must consume tokens/config instead.
 */
const ALLOWLIST = new Set([
  'src/app/FluidsLab.tsx',
  'src/app/GravityLab.tsx',
  'src/app/MechanicsLab.tsx',
  'src/app/SandboxLab.tsx',
  'src/app/SimLab.tsx',
  'src/app/ThermoLab.tsx',
  'src/app/electricity/helpers.ts',
  'src/app/electricity/panels.tsx',
  'src/app/electricity/render.ts',
  'src/app/fluids/render.ts',
  'src/app/gravity/Overlay.tsx',
  'src/app/gravity/helpers.ts',
  'src/app/mechanics/Overlays.tsx',
  'src/app/mechanics/helpers.ts',
  'src/app/rq/helpers.ts',
  'src/app/rq/render.ts',
  'src/app/thermo/render.ts',
  'src/app/waves/render.ts',
  'src/state/gallery.ts',
]);

const hexPattern = /#[0-9a-fA-F]{3,8}\b/;
const unitPattern = /[0-9](px|ms)\b/;

function walk(dir, files = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, files);
    else if (/\.(ts|tsx)$/.test(entry.name)) files.push(full);
  }
  return files;
}

const errors = [];
for (const dir of ['src/app', 'src/design/components', 'src/ui', 'src/state']) {
  for (const file of walk(path.join(root, dir))) {
    const rel = path.relative(root, file).replaceAll('\\', '/');
    if (ALLOWLIST.has(rel)) continue;
    const lines = fs.readFileSync(file, 'utf8').split('\n');
    lines.forEach((line, index) => {
      const trimmed = line.trim();
      if (trimmed.startsWith('*') || trimmed.startsWith('//')) return;
      if (hexPattern.test(line) || unitPattern.test(line)) {
        errors.push(
          `${rel}:${index + 1}: raw hex/px/ms literal; use tokens or typed config (allowlist: scripts/check-token-audit.mjs)`,
        );
      }
    });
  }
}

if (errors.length > 0) {
  console.error(`Token audit failed (${errors.length}):`);
  for (const error of errors) console.error(`  - ${error}`);
  process.exit(1);
}
console.log(
  `Token audit passed: no raw hex/px/ms literals outside ${ALLOWLIST.size} documented legacy files`,
);
