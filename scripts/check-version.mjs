#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// Normalize CRLF so the same checks pass on Windows checkouts.
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n');

const packageJson = JSON.parse(read('package.json'));
const version = packageJson.version;
const errors = [];

function expectMatch(label, value) {
  if (value !== version) {
    errors.push(`${label} is ${JSON.stringify(value)}, expected ${version}`);
  }
}

if (
  !/export const APP_VERSION: string =\s*\n?\s*typeof __APP_VERSION__ === 'string' \? __APP_VERSION__ : '0\.0\.0-dev';/.test(
    read('src/config/app.ts'),
  )
) {
  errors.push('src/config/app.ts must derive APP_VERSION from package.json (__APP_VERSION__)');
}
if (!/__APP_VERSION__: JSON\.stringify\(packageVersion\)/.test(read('vite.config.ts'))) {
  errors.push('vite.config.ts must inject __APP_VERSION__ from package.json');
}
expectMatch(
  'src-tauri/tauri.conf.json version',
  JSON.parse(read('src-tauri/tauri.conf.json')).version,
);
expectMatch(
  'src-tauri/Cargo.toml package version',
  read('src-tauri/Cargo.toml').match(/^\[package\][\s\S]*?^version = "([^"]+)"/m)?.[1],
);
expectMatch(
  'src-tauri/Cargo.lock physia version',
  read('src-tauri/Cargo.lock').match(/name = "physia"\nversion = "([^"]+)"/)?.[1],
);
expectMatch(
  'CHANGELOG.md top release',
  read('CHANGELOG.md').match(/^## \[?([0-9]+\.[0-9]+\.[0-9]+)\]?/m)?.[1],
);
expectMatch(
  'docs/release-notes/' + version + '.md',
  fs.existsSync(path.join(root, 'docs/release-notes', `${version}.md`))
    ? version
    : 'missing release-notes file',
);
if (!read('README.md').includes(version) || !read('README.fa.md').includes(version)) {
  errors.push(`README.md and README.fa.md must mention version ${version}`);
}

const refName = process.env.GITHUB_REF_NAME;
if (refName && /^v\d+\.\d+\.\d+/.test(refName)) {
  if (refName !== `v${version}`) {
    errors.push(`tag ${refName} does not match package version v${version}`);
  }
}

if (errors.length > 0) {
  console.error(`version check failed (${errors.length}):`);
  for (const error of errors) console.error(`  - ${error}`);
  process.exit(1);
}
console.log(`version check passed: ${version} consistent across config, manifests and docs`);
