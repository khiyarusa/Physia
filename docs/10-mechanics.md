# Lab: Mechanics

## Goal
Newton's laws you can touch: forces, friction, collisions, rotation, springs, pendulums, projectiles.

## Scope and detailed requirements
- Experiments: projectile range, inclined plane friction, elastic/inelastic collisions, pendulum period, spring oscillator, torque and balance, center of mass.
- Force/velocity/acceleration vector overlays, free-body diagram mode, energy bars (kinetic/potential/total).
- Sandbox palette: ramps, walls, springs, ropes, pulleys, motors, conveyors, explosives (impulse) with safety limits.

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
- Analytic comparison: measured values vs textbook formulas shown side by side with error %.

## Performance on weak systems
- 60 fps target on integrated graphics at Medium; 30 fps floor on Potato; frame budget 16.6 ms with per-system sub-budgets in CI.
- Simulation runs on a fixed timestep with interpolation, decoupled from render rate; heavy solvers in a Web Worker.
- Object pooling everywhere; zero garbage in hot loops; memory ceiling documented per tier and asserted in perf tests.
- Heavy builds, installers, and screenshot suites run on GitHub Actions, never required on the user's weak server.

## Edge cases and probable bugs (must be handled and tested)
- Tab hidden / window resized / GPU context lost: pause cleanly, restore state, never NaN the scene.
- Extreme parameters (zero mass, infinite friction, huge velocities) are clamped with a human explanation, never a crash or explosion to NaN.
- Save files are versioned and migrated; corrupt saves fall back to last good backup with a clear message.
- Rapid clicking, double-submit, and undo/redo spam are debounced and transactional.

## Acceptance criteria (evidence required, agent claim is not enough)
- Unit tests for the physics/math, integration tests for the flow, and a CI screenshot for every visual change.
- Performance budget test passes on the CI runner; regressions fail the build.
- A stage is done only with a pushed commit, green CI, and PROGRESS.md evidence (tests run, screenshots, budgets).
- No stubs, no placeholder screens, no inflated numbers, no auto-generated filler content presented as hand-authored depth.
- Every number that affects simulation or quality is configurable in one typed config, never a magic constant buried in UI code.
