# Stage 24 — Honest physics depth I — mechanics, gravity & orbits, fluids

> Physia v2 mega update. Read `docs/110-v2-mega-plan.md` first, then this file,
> then the v1 docs this stage touches. Thinking level: High. Small steps.

## Goal

Deepen the three simulation-heavy labs with real solvers, validated numbers, and experiments that teach true physics — every claim checked against analytic solutions in CI.

## Non-negotiable rules (apply to every v2 stage)

1. **Building agent codes, Muse supervises.** You (the building agent) write all code,
   tests, and content. Muse writes documentation and gives orders. Never ask Muse to code.
2. **High thinking, small steps.** Model `tokenrouter-free/deepseek-v4.1-flash-1214-free#high`.
   One coherent change, test it, commit-sized step, continue. If you are planning for a
   long time without running anything, stop planning and run the smallest next step.
3. **Stage done = pushed commit + green CI on that commit + `PROGRESS.md` evidence**
   (commit hash, CI run link/ID, test counts run/passed, screenshot paths for visual
   work, perf numbers for perf work). Your own claim is never evidence.
4. **Red CI = stage not done.** Fix forward inside the same stage. Never weaken a test,
   tolerance, budget, or screenshot threshold just to go green; loosening requires a
   written justification in the commit message AND a `PROGRESS.md` note.
5. **Heavy work on GitHub Actions.** Installers, screenshot matrices, perf benches,
   bundle analysis, and multi-OS builds run in CI, not on the moz2 box. The box is
   weak; keep local runs to targeted unit tests and type checks.
6. **Honest physics, honest numbers.** Real solvers, documented models and limits.
   No quantum/relativity claims beyond the documented visual models. No stubs, no
   placeholder screens, no inflated counts, no auto-generated filler presented as
   hand-authored depth. Every number that affects simulation or quality lives in one
   typed config, never a magic constant buried in UI code.
7. **Tidier, cleaner, lighter, optimized, stronger, more advanced** — all six, every
   stage. A stage that adds power but adds clutter, weight, or confusion has failed.
8. **Spacious and uncluttered.** The 3D lab canvas is the product. Chrome floats over
   it, collapses, and gets out of the way. Home shows at most 3 primary choices.
   Advanced controls stay hidden until the user needs them (progressive disclosure).
9. **Very lively UI, animation everywhere it means something.** Motion explains state:
   things spring, snap, ripple, glow, trail, and settle. Decorative motion never
   blocks input, never delays a click, and fully respects `prefers-reduced-motion`
   plus the in-app reduced-motion setting.
10. **Beautiful and professional.** Premium glossy materials, real light and depth,
    consistent design tokens, no crude circles on flat backgrounds, no default-looking
    controls, no lorem ipsum, no untranslated strings.
11. **Weak systems first.** Adaptive quality with a documented sacrifice ladder.
    A weak laptop (integrated GPU, 4 GB RAM) must stay interactive; Ultra is opt-in
    headroom, never the baseline requirement.
12. **fa/en parity, RTL correct.** Every user-visible string exists in Persian and
    English, hand-authored, checked by `check:i18n`. Logical CSS only. Persian digits
    toggle respected. Numerics and handles wrapped in `<bdi dir="ltr">` where needed.
13. **Accessibility is a feature, not a patch.** Keyboard path for every action,
    visible focus, screen-reader labels and live regions, AA contrast in both themes,
    color-blind-safe vector palette, target sizes >= 40 px for primary controls.
14. **Stop only on** a real blocker you cannot resolve, a needed secret/account only
    the owner has, an irreversible product choice, or full completion. Decide obvious
    things logically, document the decision in `PROGRESS.md`, and continue.
15. **Never change the moz2/papaya auto-pause setting** (`autoPauseMin` stays 30) or
    `pauseAt`. That is an owner instruction, not a performance knob.
16. **Creator corner stays:** Amin, Telegram `@mozrd`, Rubika `@angosht0`, in About
    and home footer, in both languages.

## Scope — do all of this

1. Mechanics: Rapier rigid bodies with documented solver settings (iterations, CCD where needed), joints (hinge, slider, spring, rope/chain), friction/restitution per material pair, sleeping bodies, stacking stability test, projectile/pendulum/collision validation vectors vs analytic with error bounds in tests.
2. Mechanics experiments hand-authored upgrade: inclined plane, Atwood, ballistic pendulum, rotational inertia, angular momentum, harmonic oscillator damping regimes, chaotic double pendulum (honest chaos note), bridge/truss load sandbox preset. Each: goal, prediction prompt, variables, graph, 'what to notice', fa/en.
3. Gravity & orbits: N-body with symplectic integrator (leapfrog/Yoshida) and documented energy drift, Kepler validation (period, eccentricity), Lagrange points visual, slingshot/gravity-assist mission, Roche limit visual, binary star, exoplanet transit light curve mini-lab. Time-warp with substepping so orbits never explode from big dt.
4. Fluids: documented model choice per experiment (SPH particles vs grid/stable-fluids vs analytic Bernoulli/continuity), buoyancy with real displaced volume, drag regimes, viscosity slider with honest units, surface tension visual, vortex/streamlines, pressure-depth probes. State clearly where the model is approximate.
5. Units & constants: SI everywhere internally, display-unit toggle, constants from physics-constants config with literal tests, significant-figure formatting rules fa/en, Persian digit rendering in readouts/graphs.
6. Probes & measurement: click any body for live position/velocity/energy/momentum; graph any probe over time; export CSV; compare predicted vs measured overlay for validation experiments.
7. Determinism: fixed timestep with accumulator, seeded RNG, snapshot/restore exactness test, scene files versioned and shareable; same scene + same seed = same trajectory within documented tolerance across OSes (CI matrix).
8. Failure honesty: solver blow-up detection (NaN, energy explosion) pauses sim, explains in plain fa/en, offers reset/undo — never a frozen or silently wrong scene.
9. Performance: body-count ceilings per tier with graceful degradation (sleep, LOD, particle reduction), broadphase tuning, worker offload evaluated and adopted only if measured faster on weak profile.

## Out of scope for this stage

- Work belonging to later v2 stages (see plan stage map); note discoveries in
  `PROGRESS.md` under the owning stage instead of building them now.
- New labs, new platforms, accounts, cloud sync, telemetry, or connected AI inside
  the finished tool. Physia stays offline, account-free, and self-contained.
- Changing moz2/papaya `autoPauseMin` (30) or `pauseAt`. Ever.

## Edge cases and probable bugs (handle and test each)

- Variable frame dt leaking into physics, making results machine-dependent — fixed-step accumulator only, tested by simulated frame jitter.
- Energy gain in orbits from Euler integration presented as physics — symplectic integrator + drift readout in advanced panel.
- Rapier version bump changing trajectories and breaking validation tolerances — pin version, changelog review gate, tolerance changes need justification.
- Fluid particle count scaled by quality tier changing measured buoyancy answers — measurement experiments lock particle count; quality scales visuals only.
- CSV export with locale decimal commas breaking parsers — export always dot-decimal, UTF-8 BOM for Excel fa/en headers.
- Undo history storing full snapshots every frame and eating RAM — ring buffer with delta/keyframe policy and memory ceiling test.
- Rapid repeated clicks / double-submit on primary actions must be idempotent.
- Window resize during animation, drag, or simulation must not corrupt layout or state.
- Corrupt or old-version local data (settings, progress, scenes) recovers to a safe
  default with a plain-language toast in fa/en, never a white screen.
- GPU context loss mid-experiment recovers with scene and simulation state restored.
- Every new string ships fa + en in the same commit; `check:i18n` green before push.
- Every new number affecting simulation/quality goes in typed config, not UI code.

## Tests required

- Unit tests for every new pure function, solver change, config value, and migration.
- Playwright coverage for every new user path, fa and en where text/layout differs.
- Screenshot updates only with written reason; baselines captured in CI fixture only.
- Perf/budget checks updated if this stage touches rendering, bundle, or startup.
- Full suite green locally for targeted areas; full matrix green in GitHub Actions.

## Evidence required in PROGRESS.md

- Commit hash(es), CI run link/ID on the final commit, test counts run/passed.
- Screenshot paths for visual work; perf numbers for perf-relevant work.
- Decisions made, bugs found/fixed, anything deferred with owning stage and reason.
- Honest counts only, generated by script where a count is claimed.

## Acceptance criteria

- Validation vectors green in CI with measured errors recorded in PROGRESS.md per lab.
- Each upgraded experiment completable in Playwright beginner path; fa/en text complete (check:i18n).
- Determinism and blow-up-recovery tests green; weak-profile FPS floors held at stated body counts.
- Pushed commit + green CI + PROGRESS.md evidence. Without all three, this stage
  is not done, whatever the agent believes.

## Detailed task breakdown

For each scope item above: implement, test, and evidence it separately.
Do not batch ten items into one unreviewable commit.

### 24.1 Mechanics

- **Intent:** Mechanics: Rapier rigid bodies with documented solver settings (iterations, CCD where needed), joints (hinge, slider, spring, rope/chain), friction/restitution per material pair, sleeping bodies, stacking stability test, projectile/pendulum/collision validation vectors vs analytic with error bounds in tests.
- **Implementation notes:** smallest coherent change first; reuse existing
  modules/tokens/config before adding new ones; new numbers go in typed config;
  new strings ship fa+en together; no raw color/spacing literals outside tokens;
  canvas stays >=75% and visible controls <=12 outside it in every lab touched.
- **Animation/liveliness:** any state this item changes must animate with a named
  motion token (micro 120ms / standard 200ms / expressive 320ms / spring),
  transform/opacity only, input never delayed, reduced-motion collapses it.
- **Weak-system check:** measure or reason explicitly about frame time, bundle,
  and memory impact on the weak profile; adaptive ladder absorbs visual cost,
  never physics accuracy for measurement experiments.
- **Tests:** unit test for new logic; Playwright path fa+en if user-visible;
  screenshot if visual; budget check if perf-relevant; regression test for any
  bug fixed here, named after the bug.
- **Evidence:** commit hash, CI link, test counts, screenshot/perf paths in
  PROGRESS.md under stage 24; decisions and deferrals written, not remembered.
- **Done when:** the item works for a beginner unaided, looks premium in both
  themes and both languages, holds budgets, and CI is green on the pushed commit.

### 24.2 Mechanics experiments hand-authored upgrade

- **Intent:** Mechanics experiments hand-authored upgrade: inclined plane, Atwood, ballistic pendulum, rotational inertia, angular momentum, harmonic oscillator damping regimes, chaotic double pendulum (honest chaos note), bridge/truss load sandbox preset. Each: goal, prediction prompt, variables, graph, 'what to notice', fa/en.
- **Implementation notes:** smallest coherent change first; reuse existing
  modules/tokens/config before adding new ones; new numbers go in typed config;
  new strings ship fa+en together; no raw color/spacing literals outside tokens;
  canvas stays >=75% and visible controls <=12 outside it in every lab touched.
- **Animation/liveliness:** any state this item changes must animate with a named
  motion token (micro 120ms / standard 200ms / expressive 320ms / spring),
  transform/opacity only, input never delayed, reduced-motion collapses it.
- **Weak-system check:** measure or reason explicitly about frame time, bundle,
  and memory impact on the weak profile; adaptive ladder absorbs visual cost,
  never physics accuracy for measurement experiments.
- **Tests:** unit test for new logic; Playwright path fa+en if user-visible;
  screenshot if visual; budget check if perf-relevant; regression test for any
  bug fixed here, named after the bug.
- **Evidence:** commit hash, CI link, test counts, screenshot/perf paths in
  PROGRESS.md under stage 24; decisions and deferrals written, not remembered.
- **Done when:** the item works for a beginner unaided, looks premium in both
  themes and both languages, holds budgets, and CI is green on the pushed commit.

### 24.3 Gravity & orbits

- **Intent:** Gravity & orbits: N-body with symplectic integrator (leapfrog/Yoshida) and documented energy drift, Kepler validation (period, eccentricity), Lagrange points visual, slingshot/gravity-assist mission, Roche limit visual, binary star, exoplanet transit light curve mini-lab. Time-warp with substepping so orbits never explode from big dt.
- **Implementation notes:** smallest coherent change first; reuse existing
  modules/tokens/config before adding new ones; new numbers go in typed config;
  new strings ship fa+en together; no raw color/spacing literals outside tokens;
  canvas stays >=75% and visible controls <=12 outside it in every lab touched.
- **Animation/liveliness:** any state this item changes must animate with a named
  motion token (micro 120ms / standard 200ms / expressive 320ms / spring),
  transform/opacity only, input never delayed, reduced-motion collapses it.
- **Weak-system check:** measure or reason explicitly about frame time, bundle,
  and memory impact on the weak profile; adaptive ladder absorbs visual cost,
  never physics accuracy for measurement experiments.
- **Tests:** unit test for new logic; Playwright path fa+en if user-visible;
  screenshot if visual; budget check if perf-relevant; regression test for any
  bug fixed here, named after the bug.
- **Evidence:** commit hash, CI link, test counts, screenshot/perf paths in
  PROGRESS.md under stage 24; decisions and deferrals written, not remembered.
- **Done when:** the item works for a beginner unaided, looks premium in both
  themes and both languages, holds budgets, and CI is green on the pushed commit.

### 24.4 Fluids

- **Intent:** Fluids: documented model choice per experiment (SPH particles vs grid/stable-fluids vs analytic Bernoulli/continuity), buoyancy with real displaced volume, drag regimes, viscosity slider with honest units, surface tension visual, vortex/streamlines, pressure-depth probes. State clearly where the model is approximate.
- **Implementation notes:** smallest coherent change first; reuse existing
  modules/tokens/config before adding new ones; new numbers go in typed config;
  new strings ship fa+en together; no raw color/spacing literals outside tokens;
  canvas stays >=75% and visible controls <=12 outside it in every lab touched.
- **Animation/liveliness:** any state this item changes must animate with a named
  motion token (micro 120ms / standard 200ms / expressive 320ms / spring),
  transform/opacity only, input never delayed, reduced-motion collapses it.
- **Weak-system check:** measure or reason explicitly about frame time, bundle,
  and memory impact on the weak profile; adaptive ladder absorbs visual cost,
  never physics accuracy for measurement experiments.
- **Tests:** unit test for new logic; Playwright path fa+en if user-visible;
  screenshot if visual; budget check if perf-relevant; regression test for any
  bug fixed here, named after the bug.
- **Evidence:** commit hash, CI link, test counts, screenshot/perf paths in
  PROGRESS.md under stage 24; decisions and deferrals written, not remembered.
- **Done when:** the item works for a beginner unaided, looks premium in both
  themes and both languages, holds budgets, and CI is green on the pushed commit.

### 24.5 Units & constants

- **Intent:** Units & constants: SI everywhere internally, display-unit toggle, constants from physics-constants config with literal tests, significant-figure formatting rules fa/en, Persian digit rendering in readouts/graphs.
- **Implementation notes:** smallest coherent change first; reuse existing
  modules/tokens/config before adding new ones; new numbers go in typed config;
  new strings ship fa+en together; no raw color/spacing literals outside tokens;
  canvas stays >=75% and visible controls <=12 outside it in every lab touched.
- **Animation/liveliness:** any state this item changes must animate with a named
  motion token (micro 120ms / standard 200ms / expressive 320ms / spring),
  transform/opacity only, input never delayed, reduced-motion collapses it.
- **Weak-system check:** measure or reason explicitly about frame time, bundle,
  and memory impact on the weak profile; adaptive ladder absorbs visual cost,
  never physics accuracy for measurement experiments.
- **Tests:** unit test for new logic; Playwright path fa+en if user-visible;
  screenshot if visual; budget check if perf-relevant; regression test for any
  bug fixed here, named after the bug.
- **Evidence:** commit hash, CI link, test counts, screenshot/perf paths in
  PROGRESS.md under stage 24; decisions and deferrals written, not remembered.
- **Done when:** the item works for a beginner unaided, looks premium in both
  themes and both languages, holds budgets, and CI is green on the pushed commit.

### 24.6 Probes & measurement

- **Intent:** Probes & measurement: click any body for live position/velocity/energy/momentum; graph any probe over time; export CSV; compare predicted vs measured overlay for validation experiments.
- **Implementation notes:** smallest coherent change first; reuse existing
  modules/tokens/config before adding new ones; new numbers go in typed config;
  new strings ship fa+en together; no raw color/spacing literals outside tokens;
  canvas stays >=75% and visible controls <=12 outside it in every lab touched.
- **Animation/liveliness:** any state this item changes must animate with a named
  motion token (micro 120ms / standard 200ms / expressive 320ms / spring),
  transform/opacity only, input never delayed, reduced-motion collapses it.
- **Weak-system check:** measure or reason explicitly about frame time, bundle,
  and memory impact on the weak profile; adaptive ladder absorbs visual cost,
  never physics accuracy for measurement experiments.
- **Tests:** unit test for new logic; Playwright path fa+en if user-visible;
  screenshot if visual; budget check if perf-relevant; regression test for any
  bug fixed here, named after the bug.
- **Evidence:** commit hash, CI link, test counts, screenshot/perf paths in
  PROGRESS.md under stage 24; decisions and deferrals written, not remembered.
- **Done when:** the item works for a beginner unaided, looks premium in both
  themes and both languages, holds budgets, and CI is green on the pushed commit.

### 24.7 Determinism

- **Intent:** Determinism: fixed timestep with accumulator, seeded RNG, snapshot/restore exactness test, scene files versioned and shareable; same scene + same seed = same trajectory within documented tolerance across OSes (CI matrix).
- **Implementation notes:** smallest coherent change first; reuse existing
  modules/tokens/config before adding new ones; new numbers go in typed config;
  new strings ship fa+en together; no raw color/spacing literals outside tokens;
  canvas stays >=75% and visible controls <=12 outside it in every lab touched.
- **Animation/liveliness:** any state this item changes must animate with a named
  motion token (micro 120ms / standard 200ms / expressive 320ms / spring),
  transform/opacity only, input never delayed, reduced-motion collapses it.
- **Weak-system check:** measure or reason explicitly about frame time, bundle,
  and memory impact on the weak profile; adaptive ladder absorbs visual cost,
  never physics accuracy for measurement experiments.
- **Tests:** unit test for new logic; Playwright path fa+en if user-visible;
  screenshot if visual; budget check if perf-relevant; regression test for any
  bug fixed here, named after the bug.
- **Evidence:** commit hash, CI link, test counts, screenshot/perf paths in
  PROGRESS.md under stage 24; decisions and deferrals written, not remembered.
- **Done when:** the item works for a beginner unaided, looks premium in both
  themes and both languages, holds budgets, and CI is green on the pushed commit.

### 24.8 Failure honesty

- **Intent:** Failure honesty: solver blow-up detection (NaN, energy explosion) pauses sim, explains in plain fa/en, offers reset/undo — never a frozen or silently wrong scene.
- **Implementation notes:** smallest coherent change first; reuse existing
  modules/tokens/config before adding new ones; new numbers go in typed config;
  new strings ship fa+en together; no raw color/spacing literals outside tokens;
  canvas stays >=75% and visible controls <=12 outside it in every lab touched.
- **Animation/liveliness:** any state this item changes must animate with a named
  motion token (micro 120ms / standard 200ms / expressive 320ms / spring),
  transform/opacity only, input never delayed, reduced-motion collapses it.
- **Weak-system check:** measure or reason explicitly about frame time, bundle,
  and memory impact on the weak profile; adaptive ladder absorbs visual cost,
  never physics accuracy for measurement experiments.
- **Tests:** unit test for new logic; Playwright path fa+en if user-visible;
  screenshot if visual; budget check if perf-relevant; regression test for any
  bug fixed here, named after the bug.
- **Evidence:** commit hash, CI link, test counts, screenshot/perf paths in
  PROGRESS.md under stage 24; decisions and deferrals written, not remembered.
- **Done when:** the item works for a beginner unaided, looks premium in both
  themes and both languages, holds budgets, and CI is green on the pushed commit.

### 24.9 Performance

- **Intent:** Performance: body-count ceilings per tier with graceful degradation (sleep, LOD, particle reduction), broadphase tuning, worker offload evaluated and adopted only if measured faster on weak profile.
- **Implementation notes:** smallest coherent change first; reuse existing
  modules/tokens/config before adding new ones; new numbers go in typed config;
  new strings ship fa+en together; no raw color/spacing literals outside tokens;
  canvas stays >=75% and visible controls <=12 outside it in every lab touched.
- **Animation/liveliness:** any state this item changes must animate with a named
  motion token (micro 120ms / standard 200ms / expressive 320ms / spring),
  transform/opacity only, input never delayed, reduced-motion collapses it.
- **Weak-system check:** measure or reason explicitly about frame time, bundle,
  and memory impact on the weak profile; adaptive ladder absorbs visual cost,
  never physics accuracy for measurement experiments.
- **Tests:** unit test for new logic; Playwright path fa+en if user-visible;
  screenshot if visual; budget check if perf-relevant; regression test for any
  bug fixed here, named after the bug.
- **Evidence:** commit hash, CI link, test counts, screenshot/perf paths in
  PROGRESS.md under stage 24; decisions and deferrals written, not remembered.
- **Done when:** the item works for a beginner unaided, looks premium in both
  themes and both languages, holds budgets, and CI is green on the pushed commit.

## Stage test matrix (all rows green before stage closes)

| Area | Check | fa | en | Light | Dark | Weak profile |
|---|---|---|---|---|---|---|
| Unit | new logic + regressions | n/a | n/a | n/a | n/a | n/a |
| Playwright | main user path | yes | yes | yes | yes | throttled |
| Screenshots | every touched screen | RTL | LTR | yes | yes | tier Balanced |
| i18n | check:i18n strict | 100% | 100% | n/a | n/a | n/a |
| A11y | keyboard + focus + labels | yes | yes | contrast | contrast | n/a |
| Motion | reduced-motion collapse | yes | yes | n/a | n/a | idle rAF = 0 |
| Perf | bundle/startup/FPS budgets | n/a | n/a | n/a | n/a | mandatory |
| Physics | validation vectors touched | units fa | units en | n/a | n/a | solver locked |

