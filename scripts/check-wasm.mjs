#!/usr/bin/env node
/**
 * Stage 21 wasm gate: verifies the committed `src/wasm/physia_core.wasm` is
 * fresh (byte-identical to a clean cargo build), within the frozen
 * V2_BUDGETS.wasm ceilings, imports nothing, exports the typed ABI, and that
 * the Rust source stays deterministic (no wall clock / randomness / threads).
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { loadTsModule } from './utils/load-ts.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const committedFile = path.join(root, 'src/wasm/physia_core.wasm');
const builtFile = path.join(
  root,
  'crates/physia-core/target/wasm32-unknown-unknown/release/physia_core.wasm',
);
const { V2_BUDGETS } = loadTsModule(path.join(root, 'src/config/budgets.ts'));
const failures = [];

const REQUIRED_EXPORTS = [
  'memory',
  'physia_alloc',
  'physia_dealloc',
  'physia_abi_version',
  'physia_rng_next',
  'physia_hash_state',
  'physia_hash_utf16',
  'physia_analytic_new',
  'physia_analytic_free',
  'physia_analytic_init',
  'physia_analytic_set_params',
  'physia_analytic_set_clock',
  'physia_analytic_step',
  'physia_analytic_nonfinite_at',
  'physia_analytic_set_frozen',
  'physia_analytic_is_frozen',
  'physia_analytic_read_state',
  'physia_analytic_read_previous',
  'physia_analytic_write_state',
  'physia_analytic_step_index',
  'physia_analytic_rng_state',
  'physia_analytic_hash',
  'physia_analytic_snapshot',
  'physia_analytic_snapshot_bytes',
  'physia_analytic_restore',
  'physia_accumulate_fixed',
  'physia_gravity_new',
  'physia_gravity_free',
  'physia_gravity_init',
  'physia_gravity_step',
  'physia_gravity_read_state',
  'physia_gravity_write_state',
  'physia_gravity_step_index',
  'physia_gravity_time',
  'physia_gravity_alive_count',
  'physia_gravity_read_mass',
  'physia_gravity_hash',
  'physia_sph_new',
  'physia_sph_free',
  'physia_sph_forces',
  'physia_wave_new',
  'physia_wave_free',
  'physia_wave_init_static',
  'physia_wave_write_state',
  'physia_wave_read_state',
  'physia_wave_step',
  'physia_wave_reset_avg',
];

if (!fs.existsSync(committedFile)) {
  failures.push('src/wasm/physia_core.wasm is missing (run pnpm build:wasm)');
} else {
  try {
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
      { cwd: root, stdio: 'pipe' },
    );
  } catch (error) {
    failures.push(
      `cargo wasm build failed (install rust + wasm32-unknown-unknown): ${error instanceof Error ? error.message : String(error)}`,
    );
  }

  if (fs.existsSync(builtFile)) {
    const committed = fs.readFileSync(committedFile);
    const built = fs.readFileSync(builtFile);
    if (!committed.equals(built)) {
      failures.push(
        'src/wasm/physia_core.wasm is stale vs crates/physia-core source (run pnpm build:wasm)',
      );
    }
  }

  const bytes = fs.readFileSync(committedFile);
  const rawKb = bytes.byteLength / 1024;
  const gzipKb = gzipSync(bytes, { level: 9 }).byteLength / 1024;
  if (rawKb > V2_BUDGETS.wasm.coreMaxRawKb) {
    failures.push(
      `wasm raw size ${rawKb.toFixed(2)} KB exceeds ${V2_BUDGETS.wasm.coreMaxRawKb} KB`,
    );
  }
  if (gzipKb > V2_BUDGETS.wasm.coreMaxGzipKb) {
    failures.push(
      `wasm gzip size ${gzipKb.toFixed(2)} KB exceeds ${V2_BUDGETS.wasm.coreMaxGzipKb} KB`,
    );
  }

  try {
    const module = new WebAssembly.Module(bytes);
    const imports = WebAssembly.Module.imports(module);
    if (imports.length > 0) {
      failures.push(
        `wasm must be import-free, found: ${imports.map((i) => i.module + '.' + i.name).join(', ')}`,
      );
    }
    const exports = new Set(WebAssembly.Module.exports(module).map((entry) => entry.name));
    for (const name of REQUIRED_EXPORTS) {
      if (!exports.has(name)) {
        failures.push(`wasm missing export ${name}`);
      }
    }
  } catch (error) {
    failures.push(
      `wasm is not a valid module: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

const rustDir = path.join(root, 'crates/physia-core/src');
const forbidden =
  /std::time|SystemTime|Instant::now|std::thread|rand::|unsafe\s*\{\s*transmute|mul_add/;
for (const file of fs.readdirSync(rustDir)) {
  if (!file.endsWith('.rs')) continue;
  const source = fs.readFileSync(path.join(rustDir, file), 'utf8');
  if (forbidden.test(source)) {
    failures.push(`crates/physia-core/src/${file} contains a forbidden nondeterminism/FMA pattern`);
  }
}

if (failures.length > 0) {
  console.error(`wasm check failed (${failures.length}):`);
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}
const bytes = fs.readFileSync(committedFile);
console.log(
  `wasm check passed: ${(bytes.byteLength / 1024).toFixed(2)} KB raw / ${gzipSync(bytes, { level: 9 }).byteLength / 1024} KB gzip, import-free, fresh, deterministic`,
);
