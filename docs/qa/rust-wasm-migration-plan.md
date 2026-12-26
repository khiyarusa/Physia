# Rust/WASM simulation core migration plan (Amin directive 2026-12-26)

> Owner directive (verbatim): «هسته شبیه‌سازی Physia رو توی v2 ببر Rust/WASM».
> v1 is ~104k lines of TypeScript with only 129 lines of Rust (the Tauri shell).
> This overrides the v2 guardrail in `docs/110-v2-mega-plan.md` §4 that keeps the
> simulation core in TypeScript. UI and rendering stay in TypeScript.

## Goal

Port the simulation core — deterministic core (seeded RNG, state hash, snapshot
encoding), fixed-step physics stepping, integrators, and solver hot paths — to a
Rust crate compiled to WebAssembly with a typed TypeScript boundary. Keep:

- UI/rendering/React/Three.js in TypeScript (unchanged).
- Offline-first, deterministic same-seed ⇒ same-hash, no wall-clock reads.
- Bundle budgets (`V2_BUDGETS.wasm.coreMaxGzipKb: 120`, raw ≤ 300 KB for our crate)
  and weak-system first behavior.
- Honest labels: Rapier remains the Rust/WASM rigid-body solver already shipped
  (`@dimforge/rapier3d-compat`, upstream crate); Physia's own core covers the
  rest of the solvers and deterministic infrastructure.

## Build approach (no network-dependent heavy tooling)

- Crate: `crates/physia-core` (`crate-type = ["cdylib"]`), Rust 2021, **zero runtime
  dependencies**, built with `cargo build --target wasm32-unknown-unknown --release`.
  The `wasm32-unknown-unknown` target is installed on this host.
- ABI: `#[no_mangle] extern "C"` exports + linear memory (`alloc`/`dealloc`), so no
  wasm-bindgen/wasm-pack dependency and a tiny (<40 KB) `.wasm`. Emit the module to
  `src/wasm/physia_core.wasm` (or generated base64/asset for Vite) via
  `scripts/build-wasm.mjs`; CI installs the wasm target and verifies freshness +
  size budget.
- TypeScript boundary: `src/sim/wasm/` with a typed façade (`PhysiaCore`), explicit
  Float64/Float32 buffer transfers, no `any` at the boundary, deterministic error codes mapped
  to existing fa/en messages, and a lazy-loaded module so home stays light.
- Fallback: the existing TypeScript solvers remain until parity is proven; a
  capability flag selects WASM when available and falls back to TS otherwise.
  After parity gates pass, TS solver code paths for ported systems are removed
  (dead-code rule) and the WASM path becomes the only path in the shipped build.

## Stage plan (earliest sensible stages, ordered)

| Stage | Deliverable | Proof / gate |
|---|---|---|
| **21** (foundation) | `crates/physia-core` with deterministic core + analytic solvers: mulberry32 RNG, FNV-1a 64-bit quantized state hash, snapshot encode/decode, fixed-step accumulator helper, `AnalyticSolver` projectile RK4 (quadratic drag) + spring-mass (semi-implicit Euler/RK4), stride-13 state layout. Typed TS boundary + lazy loader + build script + CI build/size check. | Property tests: seeded random docs, 10,000-step runs ×3 contexts give identical hash in WASM and match the old TS core (bit-identical for hash + ≤1e-12 max abs state diff); snapshot save/restore hash equality; adversarial NaN/∞ clamp parity; before/after microbenchmark (ms/step for 500 entities) recorded in PROGRESS; wasm size within `V2_BUDGETS.wasm`. |
| **24** (physics depth I) | Port gravity core (direct O(N²) + Barnes–Hut, leapfrog/Yoshida4, adaptive substepping, merge events, energy diagnostics) and fluid hot paths (WCSPH particle loop, heightfield, Venturi/Poiseuille) to Rust/WASM; fix V2-20-013 SPH performance. | Parity property tests vs old TS on seeded scenes (positions/energy/diagnostics within strict tolerance: leapfrog bit-equal where FMA-free, diagnostics ≤1e-9 relative); measured validation vectors from stage-20 audit re-pass; before/after step-time benchmark recorded; determinism hash equality across direct/worker/WASM contexts. |
| **25** (physics depth II) | Port waves/optics wave-tank + string + sound kernels, electricity MNA + Boris Lorentz + fields, thermodynamics gas box + cycles + conduction + radiation, RQ formula/sampling loops as sensible (exact formulas stay single-sourced). | Validation vectors from stage-20 audit unchanged/within tolerance; determinism/snapshot hash parity; before/after benchmark per kernel; objectives: no regression in accuracy, JS/WASM boundary zero per-step allocation. |
| **27** (performance/lightness) | Remove ported TS solver duplicates, tighten lazy chunk totals, measure weak-profile memory/CPU, track Rapier+core WASM size in bundle report, keep `V2_BUDGETS` gates green. | Bundle report before/after with core size; bench numbers (ms/step, startup, heap); all existing validation/determinism tests pass against the WASM path; fallback path tested. |

## Determinism & parity methodology

- Golden vectors: generated from the v1 TS core in tests, stored as JSON fixtures
  (`tests/unit/validation/wasm-parity.ts` cases) and replayed in both TS and WASM.
- Property tests: seeded random scenes (fixed seeds, float edge cases, extreme
  inputs) assert hash equality + tight numeric tolerance; same-seed reruns are
  byte-identical; no wall-clock/Date/random calls in Rust (checked by grep +
  unit test).
- Benchmarks: `cargo`/node harness measuring 10k steps on 500 entities, recorded
  before/after in PROGRESS.md (numbers only as measured; heavy multi-config benches
  run in GitHub Actions to keep the moz2 box light).
- Float determinism: WASM f64 arithmetic is IEEE-754; avoid `f64::mul_add`/FMA and
  transcendental functions in solvers where parity with the TS reference is
  asserted; where `sin/cos/sqrt` are needed, use Rust std libm (stable across
  supported engines) and document the tolerance in tests.
- Boundary zero-allocation rule: solvers operate directly on shared WASM linear
  memory views; `advance` writes into the existing Float64 state buffers that the
  worker already transfers.

## Budgets

- `src/config/budgets.ts` → `V2_BUDGETS.wasm = { coreMaxGzipKb: 120, coreMaxRawKb: 300,
  solverChunkMaxGzipKb: 1800 }` (frozen stage 20).
- `scripts/check-wasm.mjs` (added stage 21) checks built artifact size + freshness +
  no forbidden symbols; CI `quality`/`build-web` runs `pnpm check:wasm`.
- Existing initial JS ceiling (200 KB gzip) must hold; core loads lazily only on lab routes.

## Risks / mitigations

- **Parity drift on transcendentals:** tolerance-documented parity tests + golden fixtures;
  avoid FMA; keep TS reference until parity gate passes.
- **Bundle weight:** zero-dependency crate; target <40 KB raw stage 21, <120 KB gzip
  ceiling across all stages; lazy load.
- **Two sources of truth during migration:** explicit parity phase per solver, then delete
  the superseded TS implementation in the same or next commit (no dead code).
- **Weak CI machines:** wasm build is a quick `cargo build` (no npm/bindgen), cached
  Rust toolchain; heavy benches run in CI not on moz2.
