# Vision and product definition

## Goal
Physia is a jaw-dropping 3D physics laboratory: real physics you can touch, drag, break, and rebuild, beautiful enough to stare at and simple enough for a child, deep enough for a physics student.

## Scope and detailed requirements
- Eight labs: Mechanics, Gravity & Orbits, Fluids, Waves & Optics, Electricity & Magnetism, Thermodynamics, Relativity & Quantum (visual, honest), and a free Sandbox builder.
- Missions, guided experiments, live graphs, and a gallery of shareable scenes; every scene is a file the user owns.
- Works offline after install; no account, no connected AI required inside the finished tool, no telemetry by default.
- Creator corner credits Amin, Telegram @mozrd, Rubika @angosht0, in About and footer.

## User experience (lively, tidy, beginner-first)
- The first screen is the lab itself, alive and moving, not a menu wall.

## Graphics and visual quality
- Hero scene must look premium: glossy materials, depth, light, motion; never crude circles on a flat background.

## Physics correctness (honest science, no fake claims)
- Marketing copy never claims quantum/relativity simulation beyond the documented visual models.

## Performance on weak systems
- Cold start to interactive lab under 3 seconds on a weak laptop.

## Edge cases and probable bugs (must be handled and tested)
- First launch on a machine without WebGL2 shows a friendly capability message and a 2D fallback explanation.

## Acceptance criteria (evidence required, agent claim is not enough)
- A zero-knowledge beginner completes the first guided experiment unaided (recorded usability scenario in tests).
- A stage is done only with a pushed commit, green CI, and PROGRESS.md evidence (tests run, screenshots, budgets).
- No stubs, no placeholder screens, no inflated numbers, no auto-generated filler content presented as hand-authored depth.
- Every number that affects simulation or quality is configurable in one typed config, never a magic constant buried in UI code.
