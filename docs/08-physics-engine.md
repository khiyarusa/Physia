# Physics engine integration

## Goal
Rapier rigid-body dynamics plus custom solvers where Rapier does not reach (fluids, fields, orbits).

## Scope and detailed requirements
- Rigid bodies: boxes, spheres, cylinders, capsules, convex hulls, compounds; joints (hinge, slider, spring, rope, fixed).
- Materials: friction, restitution, density presets (wood, steel, ice, rubber...) with editable values.
- Continuous collision detection for fast bodies; sleeping bodies; islands; deterministic stepping.

## User experience (lively, tidy, beginner-first)
- Grab/drag bodies with the mouse with realistic spring constraint; throw with velocity.

## Graphics and visual quality
- Collision sparks, dust, deformation hints scale with impact energy.

## Physics correctness (honest science, no fake claims)
- Energy/momentum readouts expose solver behavior honestly; tunneling is detected and reported in dev mode.

## Performance on weak systems
- 60 fps target on integrated graphics at Medium; 30 fps floor on Potato; frame budget 16.6 ms with per-system sub-budgets in CI.
- Simulation runs on a fixed timestep with interpolation, decoupled from render rate; heavy solvers in a Web Worker.
- Object pooling everywhere; zero garbage in hot loops; memory ceiling documented per tier and asserted in perf tests.
- Heavy builds, installers, and screenshot suites run on GitHub Actions, never required on the user's weak server.

## Edge cases and probable bugs (must be handled and tested)
- Stacked-body jitter and joint explosion cases have regression tests with saved scenes.

## Acceptance criteria (evidence required, agent claim is not enough)
- Unit tests for the physics/math, integration tests for the flow, and a CI screenshot for every visual change.
- Performance budget test passes on the CI runner; regressions fail the build.
- A stage is done only with a pushed commit, green CI, and PROGRESS.md evidence (tests run, screenshots, budgets).
- No stubs, no placeholder screens, no inflated numbers, no auto-generated filler content presented as hand-authored depth.
- Every number that affects simulation or quality is configurable in one typed config, never a magic constant buried in UI code.
