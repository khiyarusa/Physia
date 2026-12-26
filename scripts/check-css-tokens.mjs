#!/usr/bin/env node
/**
 * Stage 21 CSS token gate: no raw color literals (hex/rgb/hsl) or raw px
 * spacing literals outside the generated tokens.css (media/supports query
 * breakpoints are allowed because CSS custom properties cannot be used there).
 */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const stylesDir = path.join(root, 'src/styles');
const colorPattern = /#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(/;
const pxPattern = /[0-9]px\b/;

const errors = [];
let scanned = 0;
for (const name of fs.readdirSync(stylesDir).sort()) {
  if (!name.endsWith('.css') || name === 'tokens.css') continue;
  scanned += 1;
  const file = path.join(stylesDir, name);
  const lines = fs.readFileSync(file, 'utf8').split('\n');
  lines.forEach((line, index) => {
    const trimmed = line.trim();
    if (
      trimmed.startsWith('*') ||
      trimmed.startsWith('/*') ||
      trimmed.startsWith('@media') ||
      trimmed.startsWith('@supports') ||
      trimmed.startsWith('@container') ||
      trimmed.startsWith('//')
    ) {
      return;
    }
    if (colorPattern.test(line)) {
      errors.push(`${name}:${index + 1}: raw color literal — use a token variable`);
    }
    if (pxPattern.test(line)) {
      errors.push(`${name}:${index + 1}: raw px literal — use rem or a component/layout token`);
    }
  });
}

if (errors.length > 0) {
  console.error(`CSS token gate failed (${errors.length}):`);
  for (const error of errors) console.error(`  - ${error}`);
  process.exit(1);
}
console.log(`CSS token gate passed: ${scanned} stylesheets free of raw color and px literals`);
