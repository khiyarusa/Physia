# Stage 23 — 3D graphics detail overhaul — premium lab look, adaptive quality

> Physia v2 mega update. Read `docs/110-v2-mega-plan.md` first, then this file,
> then the v1 docs this stage touches. Thinking level: High. Small steps.

## Goal

Make every lab look expensive: glossy PBR materials, real light and shadow, depth, particles, trails, and post-processing — tiered so a weak laptop still flies and Ultra genuinely dazzles.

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

1. Renderer: Three.js WebGL2 core kept WebGPU-ready; instancing for repeated bodies/particles; merged static geometry; texture atlases; KTX2/basis compression where assets exist; shader compile warm-up during loading so first interaction never hitches.
2. Materials: PBR metalness/roughness per material family (glass, brushed metal, matte plastic, rubber, liquid, emissive), environment lighting (PMREM from a generated studio HDRI), clearcoat on hero objects, anisotropic highlights where supported.
3. Lighting & shadow: key/fill/rim rig per lab mood, soft shadows (PCF soft / VSM per tier), contact shadows under resting bodies, shadow map size and cascade count in the quality ladder, no shadow acne (bias tuned per lab, screenshot-verified).
4. Post-processing per tier: ACES tone mapping, bloom (threshold-controlled, never washing UI), vignette, FXAA/MSAA/SMAA by tier, depth of field only in cinematic/photo mode, chromatic aberration off by default. Post chain bypassed entirely on lowest tier.
5. Particles & effects: GPU points for sparks, dust, bubbles, field lines, streamlines; motion trails with fading ribbons; collision flash + ring; heat shimmer/steam in thermodynamics; caustics approximation in fluids/optics; volumetric-ish light shafts in optics (fake geometry, honest label).
6. Scene dressing: lab bench/environment per domain (optics bench, orbit starfield with parallax, fluid tank glass with refraction fake), grid/floor with soft reflections, skybox/gradient environments per lab, fog for depth. Dressing never occludes the experiment.
7. Vectors & overlays: force/velocity/field arrows with glossy heads, labels with leader lines, measurement overlays, graph-in-3D where it teaches better; all overlay text crisp (SDF or HTML projected with occlusion fade), color-blind palette switchable live.
8. Adaptive quality engine: frame-time EMA drives tier steps (resolution scale, shadow size, particle count, post chain, blur) with hysteresis; manual override per setting; quality changes are invisible (no pop) or announced once via toast; tier table in typed config.
9. Photo/cinematic mode: hide UI, orbit presets, depth of field, export PNG at 2x; gallery thumbnails rendered from the same pipeline.
10. Screenshot matrix expanded: every lab hero + heaviest scene, 3 quality tiers, light/dark; visual diffs reviewed, baselines only regenerated with written reason.

## Out of scope for this stage

- Work belonging to later v2 stages (see plan stage map); note discoveries in
  `PROGRESS.md` under the owning stage instead of building them now.
- New labs, new platforms, accounts, cloud sync, telemetry, or connected AI inside
  the finished tool. Physia stays offline, account-free, and self-contained.
- Changing moz2/papaya `autoPauseMin` (30) or `pauseAt`. Ever.

## Edge cases and probable bugs (handle and test each)

- Bloom + glass UI + bright scene = unreadable text — UI is DOM above canvas, bloom threshold tested against brightest lab scene.
- Shadow map resizing mid-scene causing visible pop — resize only on tier change with fade, or pre-allocate max and scale viewport.
- Particle systems leaking GPU buffers on lab switch — dispose audit: renderer.info geometries/textures return to baseline after lab tour test.
- Refraction/caustics fakes presented as real optics — honesty labels in experiment docs; visual only.
- Ultra tier settings silently persisting to a weak machine via synced settings — quality is per-device, clamped by capability probe on launch.
- Shader compile jank on first entering each lab — warm-up compiles during idle/loading with progress, never blocking input > 100ms.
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

- Screenshot matrix green; hero scenes reviewed against 'premium, not crude' bar with before/after pairs in PROGRESS.md.
- Weak-profile FPS floors met at Balanced tier in heaviest lab; Ultra numbers recorded; adaptive tier transitions demonstrated in perf test.
- GPU resource leak test green across full lab tour; bundle budgets still met.
- Pushed commit + green CI + PROGRESS.md evidence. Without all three, this stage
  is not done, whatever the agent believes.

## Detailed task breakdown

For each scope item above: implement, test, and evidence it separately.
Do not batch ten items into one unreviewable commit.

### 23.1 Renderer

- **Intent:** Renderer: Three.js WebGL2 core kept WebGPU-ready; instancing for repeated bodies/particles; merged static geometry; texture atlases; KTX2/basis compression where assets exist; shader compile warm-up during loading so first interaction never hitches.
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
  PROGRESS.md under stage 23; decisions and deferrals written, not remembered.
- **Done when:** the item works for a beginner unaided, looks premium in both
  themes and both languages, holds budgets, and CI is green on the pushed commit.

### 23.2 Materials

- **Intent:** Materials: PBR metalness/roughness per material family (glass, brushed metal, matte plastic, rubber, liquid, emissive), environment lighting (PMREM from a generated studio HDRI), clearcoat on hero objects, anisotropic highlights where supported.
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
  PROGRESS.md under stage 23; decisions and deferrals written, not remembered.
- **Done when:** the item works for a beginner unaided, looks premium in both
  themes and both languages, holds budgets, and CI is green on the pushed commit.

### 23.3 Lighting & shadow

- **Intent:** Lighting & shadow: key/fill/rim rig per lab mood, soft shadows (PCF soft / VSM per tier), contact shadows under resting bodies, shadow map size and cascade count in the quality ladder, no shadow acne (bias tuned per lab, screenshot-verified).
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
  PROGRESS.md under stage 23; decisions and deferrals written, not remembered.
- **Done when:** the item works for a beginner unaided, looks premium in both
  themes and both languages, holds budgets, and CI is green on the pushed commit.

### 23.4 Post-processing per tier

- **Intent:** Post-processing per tier: ACES tone mapping, bloom (threshold-controlled, never washing UI), vignette, FXAA/MSAA/SMAA by tier, depth of field only in cinematic/photo mode, chromatic aberration off by default. Post chain bypassed entirely on lowest tier.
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
  PROGRESS.md under stage 23; decisions and deferrals written, not remembered.
- **Done when:** the item works for a beginner unaided, looks premium in both
  themes and both languages, holds budgets, and CI is green on the pushed commit.

### 23.5 Particles & effects

- **Intent:** Particles & effects: GPU points for sparks, dust, bubbles, field lines, streamlines; motion trails with fading ribbons; collision flash + ring; heat shimmer/steam in thermodynamics; caustics approximation in fluids/optics; volumetric-ish light shafts in optics (fake geometry, honest label).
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
  PROGRESS.md under stage 23; decisions and deferrals written, not remembered.
- **Done when:** the item works for a beginner unaided, looks premium in both
  themes and both languages, holds budgets, and CI is green on the pushed commit.

### 23.6 Scene dressing

- **Intent:** Scene dressing: lab bench/environment per domain (optics bench, orbit starfield with parallax, fluid tank glass with refraction fake), grid/floor with soft reflections, skybox/gradient environments per lab, fog for depth. Dressing never occludes the experiment.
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
  PROGRESS.md under stage 23; decisions and deferrals written, not remembered.
- **Done when:** the item works for a beginner unaided, looks premium in both
  themes and both languages, holds budgets, and CI is green on the pushed commit.

### 23.7 Vectors & overlays

- **Intent:** Vectors & overlays: force/velocity/field arrows with glossy heads, labels with leader lines, measurement overlays, graph-in-3D where it teaches better; all overlay text crisp (SDF or HTML projected with occlusion fade), color-blind palette switchable live.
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
  PROGRESS.md under stage 23; decisions and deferrals written, not remembered.
- **Done when:** the item works for a beginner unaided, looks premium in both
  themes and both languages, holds budgets, and CI is green on the pushed commit.

### 23.8 Adaptive quality engine

- **Intent:** Adaptive quality engine: frame-time EMA drives tier steps (resolution scale, shadow size, particle count, post chain, blur) with hysteresis; manual override per setting; quality changes are invisible (no pop) or announced once via toast; tier table in typed config.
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
  PROGRESS.md under stage 23; decisions and deferrals written, not remembered.
- **Done when:** the item works for a beginner unaided, looks premium in both
  themes and both languages, holds budgets, and CI is green on the pushed commit.

### 23.9 Photo/cinematic mode

- **Intent:** Photo/cinematic mode: hide UI, orbit presets, depth of field, export PNG at 2x; gallery thumbnails rendered from the same pipeline.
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
  PROGRESS.md under stage 23; decisions and deferrals written, not remembered.
- **Done when:** the item works for a beginner unaided, looks premium in both
  themes and both languages, holds budgets, and CI is green on the pushed commit.

### 23.10 Screenshot matrix expanded

- **Intent:** Screenshot matrix expanded: every lab hero + heaviest scene, 3 quality tiers, light/dark; visual diffs reviewed, baselines only regenerated with written reason.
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
  PROGRESS.md under stage 23; decisions and deferrals written, not remembered.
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

