# Stage 22 — Spacious shell, home, and navigation — canvas-first, uncluttered

> Physia v2 mega update. Read `docs/110-v2-mega-plan.md` first, then this file,
> then the v1 docs this stage touches. Thinking level: High. Small steps.

## Goal

Rebuild the shell so the lab owns the screen: at most 3 primary choices on home, floating collapsible panels, one obvious path for a beginner, and every advanced feature one deliberate step away — never in the face.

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

1. Home: living hero lab scene as background (real simulation, not a video), exactly 3 big glass choice cards (Play / Learn / Build or the v1-verified equivalent), creator corner in footer, language/settings/about as quiet icon buttons. First success reachable in under 5 minutes, guided.
2. Canvas-first lab layout: 3D canvas >= 75% of viewport area at 1280x800 in every lab with panels open; panels float, collapse to edge tabs, remember state per lab, and auto-hide during drag/orbit with a gentle fade back.
3. Progressive disclosure audit applied from stage 20: primary controls visible (play/pause, reset, the 3-5 parameters that matter), everything else in clearly labelled 'More' / advanced drawers. Visible-control count per lab <= 12 outside canvas, asserted by a DOM-count test.
4. Navigation: one top bar, breadcrumb-free lab switcher with animated previews, command palette (Ctrl+K) with real actions only, keyboard shortcuts overlay (?), recent experiments and continue-where-you-left-off on home (local only).
5. Onboarding: first-run language chooser, 60-second interactive tour inside a real experiment (not slides), skip always visible, never shown twice, restartable from settings.
6. Empty/loading/error states designed, not default: skeleton labs, friendly WebGL2-missing screen with 2D fallback explanation, error boundary with copy-diagnostics in fa/en.
7. Responsive behaviour: 1024x640 minimum window, ultrawide, and small laptop scaling; UI scale setting 90/100/110/125%; panels become bottom sheets below width threshold; canvas never squeezed below usable size.
8. Settings reorganised by intent (Language & reading / Graphics & performance / Motion & accessibility / Data), searchable, every setting with a one-line plain-language explanation in fa/en, reset-to-defaults per section.
9. Search across experiments/missions/labs with fa/en synonyms, keyboard-first, results grouped and animated; zero-result state suggests closest matches.
10. Delete or merge redundant screens found in stage 20; route count goes down or stays equal while capability goes up.

## Out of scope for this stage

- Work belonging to later v2 stages (see plan stage map); note discoveries in
  `PROGRESS.md` under the owning stage instead of building them now.
- New labs, new platforms, accounts, cloud sync, telemetry, or connected AI inside
  the finished tool. Physia stays offline, account-free, and self-contained.
- Changing moz2/papaya `autoPauseMin` (30) or `pauseAt`. Ever.

## Edge cases and probable bugs (handle and test each)

- Floating panels covering the exact object the user is dragging — panels fade/collapse during direct manipulation and never capture pointer events outside their bounds.
- Auto-hide that fights the user (panel reappears under cursor, flicker loop) — hysteresis timers and pointer-intent checks, tested.
- Home hero simulation eating battery/CPU while user reads settings — pause hero when tab/window hidden or dialog open; FPS cap on home.
- Continue-where-you-left-off restoring a corrupt/old-version scene — versioned scene schema with migration and graceful fallback to fresh lab + toast.
- Command palette actions drifting from real UI actions — palette entries generated from the same action registry as menus/shortcuts.
- Beginner path broken by a renamed label — beginner scenario test (stage 28) runs against this shell from now on in CI.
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

- Canvas-area and visible-control assertions green in CI for every lab at 1280x800.
- Home screenshots fa/en light/dark show <= 3 primary choices; tour completable and skippable in Playwright.
- Beginner first-success scenario passes unaided in automated test; settings search and palette covered by tests.
- Pushed commit + green CI + PROGRESS.md evidence. Without all three, this stage
  is not done, whatever the agent believes.

## Detailed task breakdown

For each scope item above: implement, test, and evidence it separately.
Do not batch ten items into one unreviewable commit.

### 22.1 Home

- **Intent:** Home: living hero lab scene as background (real simulation, not a video), exactly 3 big glass choice cards (Play / Learn / Build or the v1-verified equivalent), creator corner in footer, language/settings/about as quiet icon buttons. First success reachable in under 5 minutes, guided.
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
  PROGRESS.md under stage 22; decisions and deferrals written, not remembered.
- **Done when:** the item works for a beginner unaided, looks premium in both
  themes and both languages, holds budgets, and CI is green on the pushed commit.

### 22.2 Canvas-first lab layout

- **Intent:** Canvas-first lab layout: 3D canvas >= 75% of viewport area at 1280x800 in every lab with panels open; panels float, collapse to edge tabs, remember state per lab, and auto-hide during drag/orbit with a gentle fade back.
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
  PROGRESS.md under stage 22; decisions and deferrals written, not remembered.
- **Done when:** the item works for a beginner unaided, looks premium in both
  themes and both languages, holds budgets, and CI is green on the pushed commit.

### 22.3 Progressive disclosure audit applied from stage 20

- **Intent:** Progressive disclosure audit applied from stage 20: primary controls visible (play/pause, reset, the 3-5 parameters that matter), everything else in clearly labelled 'More' / advanced drawers. Visible-control count per lab <= 12 outside canvas, asserted by a DOM-count test.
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
  PROGRESS.md under stage 22; decisions and deferrals written, not remembered.
- **Done when:** the item works for a beginner unaided, looks premium in both
  themes and both languages, holds budgets, and CI is green on the pushed commit.

### 22.4 Navigation

- **Intent:** Navigation: one top bar, breadcrumb-free lab switcher with animated previews, command palette (Ctrl+K) with real actions only, keyboard shortcuts overlay (?), recent experiments and continue-where-you-left-off on home (local only).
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
  PROGRESS.md under stage 22; decisions and deferrals written, not remembered.
- **Done when:** the item works for a beginner unaided, looks premium in both
  themes and both languages, holds budgets, and CI is green on the pushed commit.

### 22.5 Onboarding

- **Intent:** Onboarding: first-run language chooser, 60-second interactive tour inside a real experiment (not slides), skip always visible, never shown twice, restartable from settings.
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
  PROGRESS.md under stage 22; decisions and deferrals written, not remembered.
- **Done when:** the item works for a beginner unaided, looks premium in both
  themes and both languages, holds budgets, and CI is green on the pushed commit.

### 22.6 Empty/loading/error states designed, not default

- **Intent:** Empty/loading/error states designed, not default: skeleton labs, friendly WebGL2-missing screen with 2D fallback explanation, error boundary with copy-diagnostics in fa/en.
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
  PROGRESS.md under stage 22; decisions and deferrals written, not remembered.
- **Done when:** the item works for a beginner unaided, looks premium in both
  themes and both languages, holds budgets, and CI is green on the pushed commit.

### 22.7 Responsive behaviour

- **Intent:** Responsive behaviour: 1024x640 minimum window, ultrawide, and small laptop scaling; UI scale setting 90/100/110/125%; panels become bottom sheets below width threshold; canvas never squeezed below usable size.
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
  PROGRESS.md under stage 22; decisions and deferrals written, not remembered.
- **Done when:** the item works for a beginner unaided, looks premium in both
  themes and both languages, holds budgets, and CI is green on the pushed commit.

### 22.8 Settings reorganised by intent (Language & reading / Graphics & performance / Motion & acc

- **Intent:** Settings reorganised by intent (Language & reading / Graphics & performance / Motion & accessibility / Data), searchable, every setting with a one-line plain-language explanation in fa/en, reset-to-defaults per section.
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
  PROGRESS.md under stage 22; decisions and deferrals written, not remembered.
- **Done when:** the item works for a beginner unaided, looks premium in both
  themes and both languages, holds budgets, and CI is green on the pushed commit.

### 22.9 Search across experiments/missions/labs with fa/en synonyms, keyboard-first, results group

- **Intent:** Search across experiments/missions/labs with fa/en synonyms, keyboard-first, results grouped and animated; zero-result state suggests closest matches.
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
  PROGRESS.md under stage 22; decisions and deferrals written, not remembered.
- **Done when:** the item works for a beginner unaided, looks premium in both
  themes and both languages, holds budgets, and CI is green on the pushed commit.

### 22.10 Delete or merge redundant screens found in stage 20; route count goes down or stays equal 

- **Intent:** Delete or merge redundant screens found in stage 20; route count goes down or stays equal while capability goes up.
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
  PROGRESS.md under stage 22; decisions and deferrals written, not remembered.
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

