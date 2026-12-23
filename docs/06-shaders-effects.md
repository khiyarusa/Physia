# Shaders and effects

## Goal
Custom GLSL/WGSL effects that make physics visible: fields, waves, heat, charge, spacetime curvature.

## Scope and detailed requirements
- Field visualization: vector-field arrows (instanced), field lines (streamline integration), equipotential surfaces.
- Wave/optics shaders: interference patterns, refraction, dispersion, laser beams with volumetric glow.
- Thermal shader: temperature heat-map on bodies and fluids; charge glow and spark particles for electricity.
- Spacetime grid deformation mesh for gravity; particle trails with fading ribbons; collision flash and shockwave rings.

## User experience (lively, tidy, beginner-first)
- Effects have intensity sliders and a calm mode; never strobe/flash hazards (photosensitivity guard).

## Graphics and visual quality
- WebGL2 renderer (Three.js) with WebGPU progressive enhancement where available; identical scene graph for both paths.
- Physically based materials, HDR environment lighting, soft shadows, bloom, SSAO, tone mapping, antialiasing (MSAA/FXAA by tier).
- GPU instancing for repeated bodies/particles; merged geometry for static scenes; texture atlases; no per-frame allocations in the render loop.
- Adaptive quality tiers (Potato/Low/Medium/High/Ultra) auto-selected by measured frame time, user-overridable, persisted.
- Deterministic screenshot mode for CI visual regression at fixed camera, seed, and quality tier.

## Physics correctness (honest science, no fake claims)
- Every shader effect is labeled with what it represents and its model limits.

## Performance on weak systems
- Effects degrade by tier: fewer particles, cheaper shaders, then off; simulation accuracy never degrades for looks.

## Edge cases and probable bugs (must be handled and tested)
- Shader compile failure falls back to a basic material and logs, never a black scene.

## Acceptance criteria (evidence required, agent claim is not enough)
- Unit tests for the physics/math, integration tests for the flow, and a CI screenshot for every visual change.
- Performance budget test passes on the CI runner; regressions fail the build.
- A stage is done only with a pushed commit, green CI, and PROGRESS.md evidence (tests run, screenshots, budgets).
- No stubs, no placeholder screens, no inflated numbers, no auto-generated filler content presented as hand-authored depth.
- Every number that affects simulation or quality is configurable in one typed config, never a magic constant buried in UI code.
