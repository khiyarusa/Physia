# Lab: Electricity and magnetism

## Goal
Circuits you build by dragging wires, fields you can see, motors that spin.

## Scope and detailed requirements
- Circuit builder: battery, resistor, capacitor, inductor, LED, switch, motor, generator; wires snap to terminals; live current/voltage simulation (MNA solver).
- Field lab: point charges, dipoles, field lines, equipotentials, Lorentz force on moving charges, cyclotron motion.
- Electromagnetism: induction demo, transformer, DC motor/generator cutaway with rotating parts.

## User experience (lively, tidy, beginner-first)
- Home screen shows at most 3 big choices (Play / Learn / Build); everything advanced is hidden until needed.
- 3D canvas owns at least 80% of the screen; controls are floating glass panels over it, collapsible, never a wall of sidebars.
- Plain Persian and English, full RTL, no jargon without a one-line human explanation next to it.
- First success in under 5 minutes: guided first experiment with animated hints, skippable, resumable.
- Spring-physics micro-animations, animated transitions, living background; reduced-motion mode respected.
- Every control explains itself on hover/long-press in one short sentence; errors are human sentences with a fix-it button.

## Graphics and visual quality
- Glowing wires by current, spark particles on short circuit (with fuse blowing, safely).

## Physics correctness (honest science, no fake claims)
- Kirchhoff laws verified live in readouts; short circuits are simulated, not crashes.

## Performance on weak systems
- 60 fps target on integrated graphics at Medium; 30 fps floor on Potato; frame budget 16.6 ms with per-system sub-budgets in CI.
- Simulation runs on a fixed timestep with interpolation, decoupled from render rate; heavy solvers in a Web Worker.
- Object pooling everywhere; zero garbage in hot loops; memory ceiling documented per tier and asserted in perf tests.
- Heavy builds, installers, and screenshot suites run on GitHub Actions, never required on the user's weak server.

## Edge cases and probable bugs (must be handled and tested)
- Circuit solver handles floating nodes and singular matrices with human error messages.

## Acceptance criteria (evidence required, agent claim is not enough)
- Unit tests for the physics/math, integration tests for the flow, and a CI screenshot for every visual change.
- Performance budget test passes on the CI runner; regressions fail the build.
- A stage is done only with a pushed commit, green CI, and PROGRESS.md evidence (tests run, screenshots, budgets).
- No stubs, no placeholder screens, no inflated numbers, no auto-generated filler content presented as hand-authored depth.
- Every number that affects simulation or quality is configurable in one typed config, never a magic constant buried in UI code.
