# Lab: Gravity and orbits

## Goal
N-body gravity, orbital mechanics, and spacetime visualization from apples to galaxies.

## Scope and detailed requirements
- N-body simulator (direct + Barnes-Hut for many bodies), preset systems: Earth-Moon, solar system (scaled, labeled), binary stars, galaxy collision.
- Orbit editor: place a body, drag velocity vector, see predicted trajectory live; Kepler elements readout.
- Spacetime curvature grid, gravitational lensing visual (labeled as visual model), tidal forces demo.

## User experience (lively, tidy, beginner-first)
- Home screen shows at most 3 big choices (Play / Learn / Build); everything advanced is hidden until needed.
- 3D canvas owns at least 80% of the screen; controls are floating glass panels over it, collapsible, never a wall of sidebars.
- Plain Persian and English, full RTL, no jargon without a one-line human explanation next to it.
- First success in under 5 minutes: guided first experiment with animated hints, skippable, resumable.
- Spring-physics micro-animations, animated transitions, living background; reduced-motion mode respected.
- Every control explains itself on hover/long-press in one short sentence; errors are human sentences with a fix-it button.

## Graphics and visual quality
- WebGL2 renderer (Three.js) with WebGPU progressive enhancement where available; identical scene graph for both paths.
- Physically based materials, HDR environment lighting, soft shadows, bloom, SSAO, tone mapping, antialiasing (MSAA/FXAA by tier).
- GPU instancing for repeated bodies/particles; merged geometry for static scenes; texture atlases; no per-frame allocations in the render loop.
- Adaptive quality tiers (Potato/Low/Medium/High/Ultra) auto-selected by measured frame time, user-overridable, persisted.
- Deterministic screenshot mode for CI visual regression at fixed camera, seed, and quality tier.

## Physics correctness (honest science, no fake claims)
- Scale and time compression are always labeled; real values shown in inspector.

## Performance on weak systems
- GPU compute / worker Barnes-Hut keeps 10k+ bodies interactive on Medium.

## Edge cases and probable bugs (must be handled and tested)
- Close-approach singularities use softening parameter, documented and configurable.

## Acceptance criteria (evidence required, agent claim is not enough)
- Unit tests for the physics/math, integration tests for the flow, and a CI screenshot for every visual change.
- Performance budget test passes on the CI runner; regressions fail the build.
- A stage is done only with a pushed commit, green CI, and PROGRESS.md evidence (tests run, screenshots, budgets).
- No stubs, no placeholder screens, no inflated numbers, no auto-generated filler content presented as hand-authored depth.
- Every number that affects simulation or quality is configurable in one typed config, never a magic constant buried in UI code.
