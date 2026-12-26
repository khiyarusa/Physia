#!/usr/bin/env node
/**
 * Build the zero-dependency `crates/physia-core` crate to wasm32-unknown-unknown
 * and emit `src/wasm/physia_core.wasm` (committed so Vite/web builds never need
 * a Rust toolchain; CI checks freshness + size budget with check-wasm.mjs).
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outFile = path.join(root, 'src/wasm/physia_core.wasm');
const targetDir = path.join(root, 'crates/physia-core/target');
const builtFile = path.join(
  targetDir,
  'wasm32-unknown-unknown/release/physia_core.wasm',
);

export function buildWasm({ quiet = false } = {}) {
  execFileSync(
    'cargo',
    [
      'build',
      '--manifest-path',
      path.join(root, 'crates/physia-core/Cargo.toml'),
      '--target',
      'wasm32-unknown-unknown',
      '--release',
    ],
    { cwd: root, stdio: quiet ? 'pipe' : 'inherit' },
  );
  const bytes = fs.readFileSync(builtFile);
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, bytes);
  return {
    bytes,
    rawKb: bytes.byteLength / 1024,
    gzipKb: gzipSync(bytes, { level: 9 }).byteLength / 1024,
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = buildWasm();
  console.log(
    `physia_core.wasm built: ${result.rawKb.toFixed(2)} KB raw / ${result.gzipKb.toFixed(2)} KB gzip -> src/wasm/physia_core.wasm`,
  );
}
