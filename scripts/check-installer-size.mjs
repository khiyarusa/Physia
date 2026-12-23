#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { loadTsModule } from './utils/load-ts.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { BUDGETS } = loadTsModule(path.join(root, 'src/config/budgets.ts'));
const file = process.argv[2];
if (!file) {
  console.error('Usage: node scripts/check-installer-size.mjs <installer-path>');
  process.exit(1);
}
if (!fs.existsSync(file)) {
  console.error(`Installer not found: ${file}`);
  process.exit(1);
}
const sizeMb = fs.statSync(file).size / (1024 * 1024);
const limit = BUDGETS.desktop.windowsInstallerMbMax;
console.log(`${path.basename(file)}: ${sizeMb.toFixed(2)} MB (budget ${limit} MB)`);
if (sizeMb > limit) {
  console.error(`Windows installer exceeds budget: ${sizeMb.toFixed(2)} MB > ${limit} MB`);
  process.exit(1);
}
console.log('Installer size budget passed');
