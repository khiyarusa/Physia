# Stage 25 — Honest physics depth II — waves & optics, electricity & magnetism, thermodynamics, relativity & quantum

> Physia v2 mega update. Read `docs/110-v2-mega-plan.md` first, then this file,
> then the v1 docs this stage touches. Thinking level: High. Small steps.

## Goal

The four concept-heavy labs get real models where real models exist, and clearly-labelled honest visuals where they do not — depth without fake claims.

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

1. Waves & optics: wave equation solver (1D string, 2D ripple tank) with boundary conditions, interference/diffraction with real path-difference math, Snell refraction, thin-lens ray tracing with focal calculations, prism dispersion, polarization filters (Malus law), Doppler with moving source, standing waves/resonance. Ray diagrams drawn from the same math that computes answers.
2. Electricity & magnetism: circuit solver (modified nodal analysis) for DC/AC basics, component library (battery, resistor, capacitor, inductor, LED with I-V curve, switch, meter with internal resistance), Kirchhoff validation tests, field lines from charge configurations (computed, not drawn), Lorentz force particle in B-field, induction demo with flux graph. Short-circuit protection behaviour modelled and explained.
3. Thermodynamics: ideal-gas particle sim with Maxwell-Boltzmann speed distribution measured live, p-V diagrams, isothermal/adiabatic/isobaric/isochoric processes with work/heat accounting, Carnot cycle efficiency vs theory, heat conduction rod, phase-change visual with latent heat numbers. Temperature/pressure in real units with conversion toggle.
4. Relativity & quantum (honest visuals): time dilation/length contraction calculators with Lorentz transforms shown, twin paradox diagram, spacetime interval visual, double-slit probability pattern from wavefunction math, particle-in-a-box energy levels, tunneling probability curve, blackbody spectrum vs Planck law. Every screen labelled 'visual model — what it shows / what it does not claim' in fa/en.
5. Cross-lab honesty system: each experiment carries a model card (solver/model, assumptions, limits, validation) reachable in one click, consistent iconography, no marketing copy anywhere claiming more than the model card.
6. Formula reference integration: deep/12 formulas linked from each experiment, variables tappable to highlight in scene, units checked dimensionally in content tests.
7. Advanced parameters unlocked progressively: damping, internal resistance, non-ideal gas correction toggle (van der Waals) with explanation — power without beginner clutter.
8. Graphing depth: dual-axis, log scale where physics demands it (blackbody, RC decay), fit-line tools (linear/exponential) with R-squared, export graph PNG/CSV.

## Out of scope for this stage

- Work belonging to later v2 stages (see plan stage map); note discoveries in
  `PROGRESS.md` under the owning stage instead of building them now.
- New labs, new platforms, accounts, cloud sync, telemetry, or connected AI inside
  the finished tool. Physia stays offline, account-free, and self-contained.
- Changing moz2/papaya `autoPauseMin` (30) or `pauseAt`. Ever.

## Edge cases and probable bugs (handle and test each)

- Ray tracing visuals disagreeing with lens formula readouts — single source of math, test asserts ray intersection matches formula.
- Circuit solver singular matrix on floating nodes crashing the lab — detection with plain-language hint highlighting the unconnected component.
- Gas particle count changes altering measured temperature statistics — temperature derived from mean KE, count-independent, tested.
- Relativity visuals implying FTL or paradox 'solutions' beyond SR — model card review checklist signed in PROGRESS.md.
- Log-scale graphs with zero/negative data producing NaN paths — domain guards and empty-state rendering tested.
- LED/capacitor polarity mistakes silently doing nothing — components show state (glow, charge bar, warning) so cause and effect are visible.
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

- Validation tests green: Snell, lens, Malus, Kirchhoff, RC time constant, Carnot bound, Planck peak (Wien) within stated tolerances.
- Model cards present for 100% of experiments in these labs, fa/en; honesty label screenshots in evidence.
- Beginner path per lab completable; advanced toggles hidden by default (visible-control budget holds).
- Pushed commit + green CI + PROGRESS.md evidence. Without all three, this stage
  is not done, whatever the agent believes.

## Detailed task breakdown

For each scope item above: implement, test, and evidence it separately.
Do not batch ten items into one unreviewable commit.

### 25.1 Waves & optics

- **Intent:** Waves & optics: wave equation solver (1D string, 2D ripple tank) with boundary conditions, interference/diffraction with real path-difference math, Snell refraction, thin-lens ray tracing with focal calculations, prism dispersion, polarization filters (Malus law), Doppler with moving source, standing waves/resonance. Ray diagrams drawn from the same math that computes answers.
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
  PROGRESS.md under stage 25; decisions and deferrals written, not remembered.
- **Done when:** the item works for a beginner unaided, looks premium in both
  themes and both languages, holds budgets, and CI is green on the pushed commit.

### 25.2 Electricity & magnetism

- **Intent:** Electricity & magnetism: circuit solver (modified nodal analysis) for DC/AC basics, component library (battery, resistor, capacitor, inductor, LED with I-V curve, switch, meter with internal resistance), Kirchhoff validation tests, field lines from charge configurations (computed, not drawn), Lorentz force particle in B-field, induction demo with flux graph. Short-circuit protection behaviour modelled and explained.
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
  PROGRESS.md under stage 25; decisions and deferrals written, not remembered.
- **Done when:** the item works for a beginner unaided, looks premium in both
  themes and both languages, holds budgets, and CI is green on the pushed commit.

### 25.3 Thermodynamics

- **Intent:** Thermodynamics: ideal-gas particle sim with Maxwell-Boltzmann speed distribution measured live, p-V diagrams, isothermal/adiabatic/isobaric/isochoric processes with work/heat accounting, Carnot cycle efficiency vs theory, heat conduction rod, phase-change visual with latent heat numbers. Temperature/pressure in real units with conversion toggle.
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
  PROGRESS.md under stage 25; decisions and deferrals written, not remembered.
- **Done when:** the item works for a beginner unaided, looks premium in both
  themes and both languages, holds budgets, and CI is green on the pushed commit.

### 25.4 Relativity & quantum (honest visuals)

- **Intent:** Relativity & quantum (honest visuals): time dilation/length contraction calculators with Lorentz transforms shown, twin paradox diagram, spacetime interval visual, double-slit probability pattern from wavefunction math, particle-in-a-box energy levels, tunneling probability curve, blackbody spectrum vs Planck law. Every screen labelled 'visual model — what it shows / what it does not claim' in fa/en.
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
  PROGRESS.md under stage 25; decisions and deferrals written, not remembered.
- **Done when:** the item works for a beginner unaided, looks premium in both
  themes and both languages, holds budgets, and CI is green on the pushed commit.

### 25.5 Cross-lab honesty system

- **Intent:** Cross-lab honesty system: each experiment carries a model card (solver/model, assumptions, limits, validation) reachable in one click, consistent iconography, no marketing copy anywhere claiming more than the model card.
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
  PROGRESS.md under stage 25; decisions and deferrals written, not remembered.
- **Done when:** the item works for a beginner unaided, looks premium in both
  themes and both languages, holds budgets, and CI is green on the pushed commit.

### 25.6 Formula reference integration

- **Intent:** Formula reference integration: deep/12 formulas linked from each experiment, variables tappable to highlight in scene, units checked dimensionally in content tests.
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
  PROGRESS.md under stage 25; decisions and deferrals written, not remembered.
- **Done when:** the item works for a beginner unaided, looks premium in both
  themes and both languages, holds budgets, and CI is green on the pushed commit.

### 25.7 Advanced parameters unlocked progressively

- **Intent:** Advanced parameters unlocked progressively: damping, internal resistance, non-ideal gas correction toggle (van der Waals) with explanation — power without beginner clutter.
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
  PROGRESS.md under stage 25; decisions and deferrals written, not remembered.
- **Done when:** the item works for a beginner unaided, looks premium in both
  themes and both languages, holds budgets, and CI is green on the pushed commit.

### 25.8 Graphing depth

- **Intent:** Graphing depth: dual-axis, log scale where physics demands it (blackbody, RC decay), fit-line tools (linear/exponential) with R-squared, export graph PNG/CSV.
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
  PROGRESS.md under stage 25; decisions and deferrals written, not remembered.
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

