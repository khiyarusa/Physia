# Technical architecture

## Goal
Tauri 2 desktop app (Windows/macOS/Linux) with a web build from the same codebase; Rust core only where it earns its place.

## Scope and detailed requirements
- Frontend: React + TypeScript strict, Zustand-style store with a single scene document as source of truth (versioned IR).
- Simulation core is pure TypeScript in a worker (deterministic, testable headlessly); Rapier (WASM) for rigid-body dynamics.
- Renderer: Three.js scene graph driven from the IR; rendering never mutates simulation state.
- Persistence: local files via Tauri FS, autosave with backup rotation; web build uses IndexedDB with export/import.

## User experience (lively, tidy, beginner-first)
- App shell loads instantly; labs lazy-load so first paint is never blocked.

## Graphics and visual quality
- WebGL2 renderer (Three.js) with WebGPU progressive enhancement where available; identical scene graph for both paths.
- Physically based materials, HDR environment lighting, soft shadows, bloom, SSAO, tone mapping, antialiasing (MSAA/FXAA by tier).
- GPU instancing for repeated bodies/particles; merged geometry for static scenes; texture atlases; no per-frame allocations in the render loop.
- Adaptive quality tiers (Potato/Low/Medium/High/Ultra) auto-selected by measured frame time, user-overridable, persisted.
- Deterministic screenshot mode for CI visual regression at fixed camera, seed, and quality tier.

## Physics correctness (honest science, no fake claims)
- Deterministic mode: same seed + same inputs = same result, asserted in tests.

## Performance on weak systems
- 60 fps target on integrated graphics at Medium; 30 fps floor on Potato; frame budget 16.6 ms with per-system sub-budgets in CI.
- Simulation runs on a fixed timestep with interpolation, decoupled from render rate; heavy solvers in a Web Worker.
- Object pooling everywhere; zero garbage in hot loops; memory ceiling documented per tier and asserted in perf tests.
- Heavy builds, installers, and screenshot suites run on GitHub Actions, never required on the user's weak server.

## Edge cases and probable bugs (must be handled and tested)
- Worker crash restarts simulation from last snapshot with a toast, not a white screen.

## Acceptance criteria (evidence required, agent claim is not enough)
- Unit tests for the physics/math, integration tests for the flow, and a CI screenshot for every visual change.
- Performance budget test passes on the CI runner; regressions fail the build.
- A stage is done only with a pushed commit, green CI, and PROGRESS.md evidence (tests run, screenshots, budgets).
- No stubs, no placeholder screens, no inflated numbers, no auto-generated filler content presented as hand-authored depth.
- Every number that affects simulation or quality is configurable in one typed config, never a magic constant buried in UI code.
