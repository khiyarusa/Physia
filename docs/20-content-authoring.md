# Content authoring

## Goal
How experiments, missions, and scenes are authored as data, reviewed, and kept hand-made and honest.

## Scope and detailed requirements
- Content is versioned JSON + markdown text (fa/en) with schema validation in CI; no content hard-coded in components.
- Authoring checklist: goal, setup, expected observation, law, limits, hints, solution, screenshot.
- Counts in README come from a script over real content files; inflated numbers are a build failure.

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
- Physics review: each experiment's numbers checked against analytic values in tests.

## Performance on weak systems
- 60 fps target on integrated graphics at Medium; 30 fps floor on Potato; frame budget 16.6 ms with per-system sub-budgets in CI.
- Simulation runs on a fixed timestep with interpolation, decoupled from render rate; heavy solvers in a Web Worker.
- Object pooling everywhere; zero garbage in hot loops; memory ceiling documented per tier and asserted in perf tests.
- Heavy builds, installers, and screenshot suites run on GitHub Actions, never required on the user's weak server.

## Edge cases and probable bugs (must be handled and tested)
- Broken content file fails CI with file/line, never ships silently.

## Acceptance criteria (evidence required, agent claim is not enough)
- Unit tests for the physics/math, integration tests for the flow, and a CI screenshot for every visual change.
- Performance budget test passes on the CI runner; regressions fail the build.
- A stage is done only with a pushed commit, green CI, and PROGRESS.md evidence (tests run, screenshots, budgets).
- No stubs, no placeholder screens, no inflated numbers, no auto-generated filler content presented as hand-authored depth.
- Every number that affects simulation or quality is configurable in one typed config, never a magic constant buried in UI code.


## v2 Stage-26 authoring guardrails (enforced in CI)

- Catalog truth: every `MEC/GRV/FLU/WAV/ELM/THM/REL/QNT` row listed in
  `docs/deep/11-experiment-catalog.md` must appear in `docs/qa/catalog-coverage.json`
  either as `shipped` (lab + experiment file that exists on disk) or `cut` with a
  bilingual reason from `src/config/catalog.ts`. Run `pnpm generate:catalog` after
  editing `src/config/catalog.ts`; `pnpm check:catalog` and unit tests fail on stale
  or inflated counts.
- Experiment files stay hand-authored, schema-validated JSON (`*.physia.json`) with
  complete `meta.preset.notesEn/notesFa`, a model card entry (`src/content/model-cards.ts`
  for waves/electricity/thermo; `rqContent.modelCard` for relativity/quantum), and a
  `validationRef` into `docs/deep/12-formulas-units-reference.md`. No script-generated
  filler is counted as an experiment.
- Missions: `*.mission.json` require bilingual title/hook/step goal text, exactly 3
  escalating hints per step, a machine-checkable goal, a `modelCardRef` resolving to
  an existing experiment, difficulty 1–5, 2–5 steps, and reference-solution replay in
  `tests/unit/missions-content.test.ts`. Progress storage is versioned with migration
  tests (legacy mechanics key + v1/v2 progress shapes).
- Sandbox starters live in `src/content/sandbox/*.physia.json`, validate under the
  scene schema, carry no executable code (data only), and must simulate 60 s stably
  in CI plus round-trip canonical export/import byte-stably.
- New strings ship fa + en in the same commit (`pnpm check:i18n`); no raw colors,
  spacing or timings outside tokens (`check:tokens`, `check:css-tokens`); numbers
  that affect simulation/quality live in typed config.
