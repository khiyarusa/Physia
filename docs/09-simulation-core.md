# Simulation core and determinism

## Goal
Fixed-timestep simulation, snapshots, time travel, and measurement as first-class systems.

## Scope and detailed requirements
- Fixed dt (configurable 60/120/240 Hz) with accumulator + render interpolation; slow-motion and fast-forward.
- Timeline scrubber: snapshot ring buffer, rewind/replay, branch from any point (time-travel debugging for users).
- Measurements: probes for position/velocity/acceleration/energy; live graphs with exportable CSV.

## User experience (lively, tidy, beginner-first)
- Time controls are one floating cluster: play, pause, step, speed, rewind.

## Graphics and visual quality
- Motion trails and ghosting show history without clutter; toggleable per body.

## Physics correctness (honest science, no fake claims)
- Numerical integration method per solver is documented with error behavior.

## Performance on weak systems
- 60 fps target on integrated graphics at Medium; 30 fps floor on Potato; frame budget 16.6 ms with per-system sub-budgets in CI.
- Simulation runs on a fixed timestep with interpolation, decoupled from render rate; heavy solvers in a Web Worker.
- Object pooling everywhere; zero garbage in hot loops; memory ceiling documented per tier and asserted in perf tests.
- Heavy builds, installers, and screenshot suites run on GitHub Actions, never required on the user's weak server.

## Edge cases and probable bugs (must be handled and tested)
- Rewind across a save/load boundary restores exact state (hash-checked in tests).

## Acceptance criteria (evidence required, agent claim is not enough)
- Unit tests for the physics/math, integration tests for the flow, and a CI screenshot for every visual change.
- Performance budget test passes on the CI runner; regressions fail the build.
- A stage is done only with a pushed commit, green CI, and PROGRESS.md evidence (tests run, screenshots, budgets).
- No stubs, no placeholder screens, no inflated numbers, no auto-generated filler content presented as hand-authored depth.
- Every number that affects simulation or quality is configurable in one typed config, never a magic constant buried in UI code.
