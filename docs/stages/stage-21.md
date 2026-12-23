# Stage 21 — Design system 2.0 and motion/animation everywhere

> Physia v2 mega update. Read `docs/110-v2-mega-plan.md` first, then this file,
> then the v1 docs this stage touches. Thinking level: High. Small steps.

## Goal

One coherent, premium, lively visual language: tokens, components, and a motion system where every state change is animated with meaning — springy, glossy, physical — while staying calm, spacious, and fully reduced-motion safe.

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

1. Token v2: refined 12-step neutrals, 9 lab accents rebalanced for dark/light, semantic vector palette + Okabe-Ito variant, elevation/glass recipes, radius scale, type scale with fa/en optical sizing, spacing/density scale from stage 20. Single source in src/design/tokens.ts, generated CSS, check:tokens in CI.
2. Component refresh: buttons (primary/glass/ghost/danger), sliders with live value bubbles, toggles, segmented controls, tabs, cards, dialogs, toasts, tooltips, menus, command palette, numeric inputs with units, vector/color pickers. Every component: hover, focus-visible, active, disabled, loading, error states; focus parity with hover; RTL mirroring verified.
3. Motion system: named spring curves and duration tokens (micro 120ms, standard 200ms, expressive 320ms, scene transitions), shared-element transitions between home and labs, panel slide/scale/fade with spring settle, list stagger, number tickers for readouts, skeleton shimmer that matches final layout.
4. Liveliness layer: animated aurora/gradient environment behind glass, subtle parallax on home cards, hover lift + light sweep, magnetic snap feedback in sandbox, ripple on drop, glow pulse on mission complete, confetti-free celebration (physics particles instead), animated icons (play/pause morph, orbit spinner), live graph drawing animation.
5. Canvas-adjacent animation: camera fly-to presets with easing, object spawn pop-in with overshoot, selection halo breathing, drag ghost with trail, snap guides fading in/out, measurement lines drawing themselves.
6. Reduced motion: prefers-reduced-motion and in-app setting collapse all decorative motion to instant/opacity-only; simulation itself never slows; a CI test asserts no transform animation runs under reduced motion.
7. Animation performance rules: transform/opacity only for UI motion, no layout thrash, will-change budgeted and removed after settle, rAF loops shared through one scheduler, idle UI does zero rAF work (asserted by test like v1 aurora).
8. Sound-free feedback: haptics where Tauri/platform supports it are optional and off by default; never required to understand state.
9. Storybook-style component gallery route (dev/CI only, not shipped in release nav) rendering every component in both themes, both languages, both directions for screenshot coverage.
10. Delete v1 one-off styles that bypass tokens; stylelint/ESLint rule bans raw color/spacing literals outside token files.

## Out of scope for this stage

- Work belonging to later v2 stages (see plan stage map); note discoveries in
  `PROGRESS.md` under the owning stage instead of building them now.
- New labs, new platforms, accounts, cloud sync, telemetry, or connected AI inside
  the finished tool. Physia stays offline, account-free, and self-contained.
- Changing moz2/papaya `autoPauseMin` (30) or `pauseAt`. Ever.

## Edge cases and probable bugs (handle and test each)

- Animating width/height/top/left causing jank on weak GPUs — transform/opacity only, enforced by lint where feasible and by perf test.
- Springs that overshoot into neighbouring controls and steal clicks mid-animation — pointer-events rules during transitions tested.
- Motion that delays input: a button must respond on pointerdown even while its press animation plays.
- RTL: slide-in directions, arrow icons, and progress fills must mirror; screenshot matrix includes fa RTL for every component.
- Glass blur over a busy 3D canvas tanking FPS on integrated GPUs — blur radius is part of the adaptive quality ladder, with opaque fallback tier.
- Number tickers animating through wrong intermediate physics values and being screenshotted/read as real — readouts show true value immediately, ticker is visual only and aria-hidden with live value in sr text.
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

- Component gallery screenshots green in CI for light/dark x fa/en; contrast AA holds for all token pairs.
- Motion inventory in PROGRESS.md: every animated interaction listed with token used; reduced-motion test green; idle rAF = 0 asserted.
- No raw color/spacing literals outside tokens (lint green); bundle and FPS budgets from stage 20 still met.
- Pushed commit + green CI + PROGRESS.md evidence. Without all three, this stage
  is not done, whatever the agent believes.

## Detailed task breakdown

For each scope item above: implement, test, and evidence it separately.
Do not batch ten items into one unreviewable commit.

### 21.1 Token v2

- **Intent:** Token v2: refined 12-step neutrals, 9 lab accents rebalanced for dark/light, semantic vector palette + Okabe-Ito variant, elevation/glass recipes, radius scale, type scale with fa/en optical sizing, spacing/density scale from stage 20. Single source in src/design/tokens.ts, generated CSS, check:tokens in CI.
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
  PROGRESS.md under stage 21; decisions and deferrals written, not remembered.
- **Done when:** the item works for a beginner unaided, looks premium in both
  themes and both languages, holds budgets, and CI is green on the pushed commit.

### 21.2 Component refresh

- **Intent:** Component refresh: buttons (primary/glass/ghost/danger), sliders with live value bubbles, toggles, segmented controls, tabs, cards, dialogs, toasts, tooltips, menus, command palette, numeric inputs with units, vector/color pickers. Every component: hover, focus-visible, active, disabled, loading, error states; focus parity with hover; RTL mirroring verified.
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
  PROGRESS.md under stage 21; decisions and deferrals written, not remembered.
- **Done when:** the item works for a beginner unaided, looks premium in both
  themes and both languages, holds budgets, and CI is green on the pushed commit.

### 21.3 Motion system

- **Intent:** Motion system: named spring curves and duration tokens (micro 120ms, standard 200ms, expressive 320ms, scene transitions), shared-element transitions between home and labs, panel slide/scale/fade with spring settle, list stagger, number tickers for readouts, skeleton shimmer that matches final layout.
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
  PROGRESS.md under stage 21; decisions and deferrals written, not remembered.
- **Done when:** the item works for a beginner unaided, looks premium in both
  themes and both languages, holds budgets, and CI is green on the pushed commit.

### 21.4 Liveliness layer

- **Intent:** Liveliness layer: animated aurora/gradient environment behind glass, subtle parallax on home cards, hover lift + light sweep, magnetic snap feedback in sandbox, ripple on drop, glow pulse on mission complete, confetti-free celebration (physics particles instead), animated icons (play/pause morph, orbit spinner), live graph drawing animation.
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
  PROGRESS.md under stage 21; decisions and deferrals written, not remembered.
- **Done when:** the item works for a beginner unaided, looks premium in both
  themes and both languages, holds budgets, and CI is green on the pushed commit.

### 21.5 Canvas-adjacent animation

- **Intent:** Canvas-adjacent animation: camera fly-to presets with easing, object spawn pop-in with overshoot, selection halo breathing, drag ghost with trail, snap guides fading in/out, measurement lines drawing themselves.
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
  PROGRESS.md under stage 21; decisions and deferrals written, not remembered.
- **Done when:** the item works for a beginner unaided, looks premium in both
  themes and both languages, holds budgets, and CI is green on the pushed commit.

### 21.6 Reduced motion

- **Intent:** Reduced motion: prefers-reduced-motion and in-app setting collapse all decorative motion to instant/opacity-only; simulation itself never slows; a CI test asserts no transform animation runs under reduced motion.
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
  PROGRESS.md under stage 21; decisions and deferrals written, not remembered.
- **Done when:** the item works for a beginner unaided, looks premium in both
  themes and both languages, holds budgets, and CI is green on the pushed commit.

### 21.7 Animation performance rules

- **Intent:** Animation performance rules: transform/opacity only for UI motion, no layout thrash, will-change budgeted and removed after settle, rAF loops shared through one scheduler, idle UI does zero rAF work (asserted by test like v1 aurora).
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
  PROGRESS.md under stage 21; decisions and deferrals written, not remembered.
- **Done when:** the item works for a beginner unaided, looks premium in both
  themes and both languages, holds budgets, and CI is green on the pushed commit.

### 21.8 Sound-free feedback

- **Intent:** Sound-free feedback: haptics where Tauri/platform supports it are optional and off by default; never required to understand state.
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
  PROGRESS.md under stage 21; decisions and deferrals written, not remembered.
- **Done when:** the item works for a beginner unaided, looks premium in both
  themes and both languages, holds budgets, and CI is green on the pushed commit.

### 21.9 Storybook-style component gallery route (dev/CI only, not shipped in release nav) renderin

- **Intent:** Storybook-style component gallery route (dev/CI only, not shipped in release nav) rendering every component in both themes, both languages, both directions for screenshot coverage.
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
  PROGRESS.md under stage 21; decisions and deferrals written, not remembered.
- **Done when:** the item works for a beginner unaided, looks premium in both
  themes and both languages, holds budgets, and CI is green on the pushed commit.

### 21.10 Delete v1 one-off styles that bypass tokens; stylelint/ESLint rule bans raw color/spacing 

- **Intent:** Delete v1 one-off styles that bypass tokens; stylelint/ESLint rule bans raw color/spacing literals outside token files.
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
  PROGRESS.md under stage 21; decisions and deferrals written, not remembered.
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

