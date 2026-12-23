#!/usr/bin/env node
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { loadTsModule } from './utils/load-ts.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const en = loadTsModule(path.join(root, 'src/i18n/en.ts')).en;
const fa = loadTsModule(path.join(root, 'src/i18n/fa.ts')).fa;

const allowlistValues = new Set(['Physia', 'Amin', 'Telegram', 'Rubika']);
const properNounPattern =
  /^[@\s.,:—–/()-]*(Physia|Amin|Telegram|Rubika|mozrd|angosht0|فارسی|English)[@\s.,:—–/()-]*$/u;

const errors = [];
const enKeys = Object.keys(en);
const faKeys = Object.keys(fa);

for (const key of enKeys) {
  const enValue = en[key];
  if (typeof enValue !== 'string' || enValue.trim().length === 0) {
    errors.push(`en.${key} is empty or not a string`);
    continue;
  }
  if (!(key in fa)) {
    errors.push(`fa.${key} is missing`);
    continue;
  }
  const faValue = fa[key];
  if (typeof faValue !== 'string' || faValue.trim().length === 0) {
    errors.push(`fa.${key} is empty or not a string`);
    continue;
  }
  if (faValue === enValue) {
    const properNounsOnly = allowlistValues.has(enValue) || properNounPattern.test(enValue);
    if (!properNounsOnly) {
      errors.push(
        `fa.${key} is identical to en (${JSON.stringify(enValue)}) and is not in the proper-noun allowlist`,
      );
    }
  }
}

for (const key of faKeys) {
  if (!(key in en)) {
    errors.push(`en.${key} is missing (present in fa)`);
  }
}

const enPlaceholders = new Map();
for (const [key, value] of Object.entries(en)) {
  const matches = [...String(value).matchAll(/\{([a-zA-Z0-9_]+)\}/g)].map((m) => m[1]).sort();
  enPlaceholders.set(key, matches.join(','));
}
for (const [key, value] of Object.entries(fa)) {
  const matches = [...String(value).matchAll(/\{([a-zA-Z0-9_]+)\}/g)].map((m) => m[1]).sort();
  const expected = enPlaceholders.get(key) ?? '';
  if (matches.join(',') !== expected) {
    errors.push(`i18n placeholder mismatch for ${key}: en=[${expected}] fa=[${matches.join(',')}]`);
  }
}

if (errors.length > 0) {
  console.error(`i18n check failed (${errors.length}):`);
  for (const error of errors) {
    console.error(`  - ${error}`);
  }
  process.exit(1);
}

console.log(
  `i18n check passed: ${enKeys.length} keys in en + fa, 0 empty, 0 untranslated outside allowlist`,
);
