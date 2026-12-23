#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const scanDirs = ['src'];
const extensions = new Set(['.css', '.tsx', '.ts']);

const physicalProperty =
  /(?:^|[;{\s])(?:margin|padding|border)-(?:left|right)(?:-[a-z]+)?\s*:|\b(?:left|right)\s*:\s*(?!\s*['"]?(?:auto|inherit|unset|initial))/gm;
const physicalAlignment = /text-align\s*:\s*(?:left|right)\b/gm;

function walk(dir, files = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full, files);
    } else if (extensions.has(path.extname(entry.name))) {
      files.push(full);
    }
  }
  return files;
}

const errors = [];
for (const dir of scanDirs) {
  for (const file of walk(path.join(root, dir))) {
    if (file.endsWith('tokens.css')) {
      continue;
    }
    const text = fs.readFileSync(file, 'utf8');
    const lines = text.split('\n');
    lines.forEach((line, index) => {
      if (line.trim().startsWith('*') || line.trim().startsWith('//')) {
        return;
      }
      if (physicalProperty.test(line) || physicalAlignment.test(line)) {
        errors.push(
          `${path.relative(root, file)}:${index + 1}: physical left/right CSS is banned; use logical properties (inline-start/inline-end)`,
        );
      }
      physicalProperty.lastIndex = 0;
      physicalAlignment.lastIndex = 0;
    });
  }
}

if (errors.length > 0) {
  console.error('Logical CSS check failed:');
  for (const error of errors) {
    console.error(`  - ${error}`);
  }
  process.exit(1);
}
console.log('Logical CSS check passed: no physical left/right properties in src/');
