# Graphics engine (WebGL/WebGPU)

## Goal
The wow factor: cinematic 3D that still runs on weak hardware through instancing, LOD, and adaptive quality.

## Scope and detailed requirements
- Renderer abstraction over Three.js: WebGL2 baseline, WebGPU when available, feature-detected per effect.
- InstancedMesh for bodies/particles/debris; LOD levels per asset class; frustum + occlusion culling; merged static geometry.
- Post-processing chain per tier: bloom, SSAO, depth of field (focus on selected body), vignette, film grain (subtle, toggleable).
- Environment: HDR sky/lighting presets per lab, reflective lab floor, soft contact shadows, god-ray style volumetrics on High+.

## User experience (lively, tidy, beginner-first)
- Camera: orbit/pan/zoom with inertia, focus-on-body, cinematic auto-orbit in idle/attract mode, preset views.

## Graphics and visual quality
- WebGL2 renderer (Three.js) with WebGPU progressive enhancement where available; identical scene graph for both paths.
- Physically based materials, HDR environment lighting, soft shadows, bloom, SSAO, tone mapping, antialiasing (MSAA/FXAA by tier).
- GPU instancing for repeated bodies/particles; merged geometry for static scenes; texture atlases; no per-frame allocations in the render loop.
- Adaptive quality tiers (Potato/Low/Medium/High/Ultra) auto-selected by measured frame time, user-overridable, persisted.
- Deterministic screenshot mode for CI visual regression at fixed camera, seed, and quality tier.

## Physics correctness (honest science, no fake claims)
- Visual scale aids (grid, ruler, trails) never distort the simulated scale; scale is labeled.

## Performance on weak systems
- 60 fps target on integrated graphics at Medium; 30 fps floor on Potato; frame budget 16.6 ms with per-system sub-budgets in CI.
- Simulation runs on a fixed timestep with interpolation, decoupled from render rate; heavy solvers in a Web Worker.
- Object pooling everywhere; zero garbage in hot loops; memory ceiling documented per tier and asserted in perf tests.
- Heavy builds, installers, and screenshot suites run on GitHub Actions, never required on the user's weak server.

## Edge cases and probable bugs (must be handled and tested)
- GPU context loss recovery rebuilds resources from IR without losing the experiment.

## Acceptance criteria (evidence required, agent claim is not enough)
- Screenshot suite covers every lab at Low and High tiers.
- A stage is done only with a pushed commit, green CI, and PROGRESS.md evidence (tests run, screenshots, budgets).
- No stubs, no placeholder screens, no inflated numbers, no auto-generated filler content presented as hand-authored depth.
- Every number that affects simulation or quality is configurable in one typed config, never a magic constant buried in UI code.
