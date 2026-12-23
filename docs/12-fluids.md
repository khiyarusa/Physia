# Lab: Fluids

## Goal
Water, buoyancy, pressure, flow: SPH particles and heightfield surfaces that look gorgeous.

## Scope and detailed requirements
- SPH particle fluid (worker/GPU) with viscosity, surface tension approximation, buoyancy for floating bodies.
- Heightfield ocean/pool mode for large surfaces; wave maker, rain, drain, pump tools.
- Pressure/depth visualization, Archimedes experiments, Bernoulli tube, laminar vs turbulent coloring.

## User experience (lively, tidy, beginner-first)
- Home screen shows at most 3 big choices (Play / Learn / Build); everything advanced is hidden until needed.
- 3D canvas owns at least 80% of the screen; controls are floating glass panels over it, collapsible, never a wall of sidebars.
- Plain Persian and English, full RTL, no jargon without a one-line human explanation next to it.
- First success in under 5 minutes: guided first experiment with animated hints, skippable, resumable.
- Spring-physics micro-animations, animated transitions, living background; reduced-motion mode respected.
- Every control explains itself on hover/long-press in one short sentence; errors are human sentences with a fix-it button.

## Graphics and visual quality
- Refraction, caustics approximation, foam at contacts; particle rendering as metaball-ish sprites by tier.

## Physics correctness (honest science, no fake claims)
- Model limits stated: SPH parameters vs real water values shown in inspector.

## Performance on weak systems
- Particle count by tier (2k Potato to 100k Ultra) with graceful degradation.

## Edge cases and probable bugs (must be handled and tested)
- Fluid escaping the tank is recycled, never leaks memory or NaNs.

## Acceptance criteria (evidence required, agent claim is not enough)
- Unit tests for the physics/math, integration tests for the flow, and a CI screenshot for every visual change.
- Performance budget test passes on the CI runner; regressions fail the build.
- A stage is done only with a pushed commit, green CI, and PROGRESS.md evidence (tests run, screenshots, budgets).
- No stubs, no placeholder screens, no inflated numbers, no auto-generated filler content presented as hand-authored depth.
- Every number that affects simulation or quality is configurable in one typed config, never a magic constant buried in UI code.
