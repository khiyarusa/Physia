# Physia v2 — Mega Update Plan (stages 20-29)

> Owner instruction (Amin): every project becomes **tidier, cleaner, lighter,
> optimized, stronger, and more advanced**, with a **very lively UI, many active
> graphic animations, spacious uncluttered layout, and beautiful professional
> polish**. The building agent codes; Muse writes documentation and supervises.
> Thinking level High (`tokenrouter-free/deepseek-v4.1-flash-1214-free#high`).
> Heavy builds run on GitHub Actions. A stage is done only with a pushed commit,
> green CI on that commit, and `PROGRESS.md` evidence.

## 0. Where v1 stands (verify, do not trust this paragraph)

Physia v1 (stages 00-19) is a Tauri 2 + React + TypeScript + Three.js WebGL2
3D physics laboratory: eight labs (Mechanics, Gravity & Orbits, Fluids,
Waves & Optics, Electricity & Magnetism, Thermodynamics, Relativity & Quantum
visuals, Sandbox builder), missions, guided experiments, live graphs, gallery,
fa/en with RTL, offline, no account, no connected AI in the finished tool,
creator corner crediting Amin (Telegram `@mozrd`, Rubika `@angosht0`).
Stage 20 re-verifies every v1 claim against code, content, screenshots, and CI
before any v2 work builds on it. If this plan and the repo disagree, the repo
plus stage-20 evidence wins and the disagreement is recorded in `PROGRESS.md`.

## 1. The v2 promise, in one screen

- **Tidier / cleaner:** fewer visible controls, one design system, no dead code,
  no duplicate screens, honest counts, plain language fa/en.
- **Lighter / optimized:** smaller bundle, faster start, lower memory, weak-laptop
  FPS floors, adaptive quality, battery-saver, budgets enforced in CI.
- **Stronger / more advanced:** deeper honest physics, validated solvers, richer
  experiments/missions/sandbox/instruments, model cards, determinism, recovery.
- **Very lively:** motion system everywhere it means something — springs, shared
  elements, particles, trails, living home scene, animated readouts and graphs —
  calm under reduced motion, zero idle rAF cost.
- **Spacious / uncluttered:** canvas >= 75% of the lab viewport, floating
  collapsible panels, home with at most 3 primary choices, progressive disclosure.
- **Beautiful / professional:** glossy PBR materials, real light/shadow/depth,
  post-processing tiers, premium components, screenshot-reviewed every lab.

## 2. Stage map

| Stage | Title | One-line outcome |
|---|---|---|
| 20 | Truth audit, declutter baseline, and v2 foundations | Know exactly what v1 really is before touching it, remove clutter and dead weight, and freeze measurable baselines (visual, perf, physics, content) that every later v2 stage must beat or match. |
| 21 | Design system 2.0 and motion/animation everywhere | One coherent, premium, lively visual language: tokens, components, and a motion system where every state change is animated with meaning — springy, glossy, physical — while staying calm, spacious, and fully reduced-motion safe. |
| 22 | Spacious shell, home, and navigation — canvas-first, uncluttered | Rebuild the shell so the lab owns the screen: at most 3 primary choices on home, floating collapsible panels, one obvious path for a beginner, and every advanced feature one deliberate step away — never in the face. |
| 23 | 3D graphics detail overhaul — premium lab look, adaptive quality | Make every lab look expensive: glossy PBR materials, real light and shadow, depth, particles, trails, and post-processing — tiered so a weak laptop still flies and Ultra genuinely dazzles. |
| 24 | Honest physics depth I — mechanics, gravity & orbits, fluids | Deepen the three simulation-heavy labs with real solvers, validated numbers, and experiments that teach true physics — every claim checked against analytic solutions in CI. |
| 25 | Honest physics depth II — waves & optics, electricity & magnetism, thermodynamics, relativity & quantum | The four concept-heavy labs get real models where real models exist, and clearly-labelled honest visuals where they do not — depth without fake claims. |
| 26 | Experiments, missions, sandbox, graphs, and instruments — content depth | Content is the product: hand-authored experiments and missions with real teaching arcs, a sandbox that feels like play-dough, and instruments/graphs a student can actually do science with. |
| 27 | Performance, lightness, and weak-system hardening | Lighter and faster than v1 while looking richer: startup, bundle, memory, battery, and frame-time budgets enforced in CI on a weak-device profile, with adaptive quality doing the graceful degradation. |
| 28 | Persian/English depth, accessibility, bug sweep, and beginner proof | Full fa/en parity with beautiful RTL, complete keyboard/screen-reader access, a ruthless bug sweep, and recorded proof that a zero-knowledge beginner succeeds unaided. |
| 29 | Release 2.0 — installers, screenshots, perf evidence, launch | Ship Physia 2. |

Order is mandatory: 20 -> 29, one stage at a time, never skip/merge/reorder,
never start a later stage "while waiting" for CI. Fix red CI inside its stage.

## 3. Design principles (Physia-specific)

### 3.1 The lab is the product
The first screen is a living lab, not a menu wall. Chrome floats over the 3D
canvas, collapses to edges, fades during direct manipulation, and returns with
hysteresis. If a pixel does not help the user touch physics, it is a candidate
for deletion. Visible interactive elements outside the canvas: <= 12 per lab,
asserted by test. Home primary choices: <= 3, asserted by screenshot review.

### 3.2 Animation with meaning
Every animation answers "what just changed?" — spawn pop, snap ripple, camera
fly-to, panel spring, number ticker, graph draw-on, mission particle burst,
selection halo, drag trail, measurement line drawing itself. Decorative-only
motion is rationed (aurora, parallax, light sweep) and dies first under
reduced-motion, battery-saver, and low quality tiers. UI motion uses
transform/opacity only; input is never delayed by animation; idle UI runs
zero rAF loops.

### 3.3 Graphics detail, tiered honestly
PBR materials, environment lighting, soft shadows, contact shadows, particles,
trails, caustics/refraction fakes (labelled visual), bloom/tonemapping/post by
tier, instancing and pooling throughout. Four quality tiers (Low / Balanced /
High / Ultra) with a typed sacrifice ladder: resolution scale, shadow size,
particle count, post chain, glass blur, dressing density. Physics accuracy is
never on the sacrifice ladder for measurement experiments.

### 3.4 Honest physics depth
Real solvers where they exist (Rapier mechanics, symplectic N-body, wave
equation, nodal circuit analysis, ideal-gas kinetics, Snell/lens/Malus/Planck
math), documented visual models where they do not (relativity, quantum,
volumetrics, caustics). Every experiment carries a model card: model, assumptions,
limits, validation. Validation vectors with measured error run in CI. Marketing
copy never claims more than the model card. No inflated counts: catalog numbers
are generated from shipped hand-authored content by script.

### 3.5 Beginner-first, expert-deep
Zero-knowledge beginner completes the first guided experiment unaided within
5 minutes, fa or en. Experts get advanced drawers: solver settings, non-ideal
corrections, fit tools, CSV export, determinism seeds. Depth hides until wanted;
simplicity is the default view, not a separate "easy mode" fork.

### 3.6 fa/en and accessibility as first-class
Hand-authored Persian and English, strict i18n checks, logical CSS, RTL
screenshot matrix, Persian digits, glossary-consistent terminology. Keyboard
path for everything, screen-reader labels/live regions/canvas fallback text,
AA contrast computed in tests, color-blind palettes, UI scale, reduced motion.

### 3.7 Weak systems are the reference machine
Budgets are set and measured on a weak profile (integrated GPU class, throttled
CPU in CI), not on the build box and not on fast runners alone. Cold start to
interactive < 3 s, Balanced-tier FPS floors in the heaviest lab, bundle and
memory ceilings, installer size budgets — all CI-enforced, all compared against
stage-20 baselines, regressions > 5% block until fixed or justified in writing.

## 4. Architecture guardrails

- Keep the v1 stack (Tauri 2, React, TypeScript strict, Vite, Zustand, Three.js
  WebGL2 WebGPU-ready, Rapier) unless stage 20 evidence proves a piece must change;
  any stack change needs a written decision record in PROGRESS.md before code.
- Platform imports (`@tauri-apps/*`) stay behind `src/platform/`; web build never
  loads Tauri modules. External links stay allowlisted.
- Simulation core stays UI-free and deterministic: fixed timestep accumulator,
  seeded RNG, snapshot/restore, versioned scene schema with migrations.
- Typed config is the single home for simulation/quality/budget numbers.
- Content (experiments, missions, gallery scenes) is schema-validated data,
  hand-authored, fa/en complete, CI-checked; scenes are data only, never code.
- Heavy work (installers, screenshot matrix, perf benches, bundle analysis)
  runs on GitHub Actions. The moz2 box runs targeted tests and the agent only.
- Never change moz2/papaya `autoPauseMin` (30) or `pauseAt`.

## 5. Quality gates (every stage)

1. TypeScript strict + lint + format checks green.
2. Unit tests green, counts recorded; new logic ships with tests in same commit.
3. Playwright paths green fa/en where they differ; beginner scenario green from
   stage 22 onward.
4. Screenshot matrix green; baseline changes carry written reasons.
5. `check:i18n`, `check:tokens`, logical-CSS, contrast checks green.
6. Bundle/perf/memory budgets green on weak profile (stages touching those areas).
7. PROGRESS.md evidence: hashes, CI links, counts, screenshots, perf, decisions.
8. Pushed + CI green on final commit. No exceptions, no "should work".

## 6. Risks and mitigations

- **Scope creep:** stage map is closed; discoveries go to the owning stage or a
  v3 list, never silently into the current stage.
- **Graphics richness vs weak systems:** tier ladder + budgets + weak-profile CI;
  Ultra is headroom, Balanced is the promise.
- **Animation vs clarity:** motion inventory, reduced-motion completeness,
  input-never-delayed rule, visible-control budget.
- **Physics depth vs honesty:** model cards, validation vectors, label review.
- **Content quantity vs quality:** generated counts, hand-authored bar, cut
  honestly rather than pad.
- **CI flakiness (runners, screenshots):** pinned runners, deterministic fixture,
  baselines captured in CI only — the v1 lessons, kept.
- **Agent stalls:** High thinking, small steps, watchdog supervision checks the
  server session itself, anti-overthinking restart prompt, red-CI intervention
  in the same watch run.

## 7. Acceptance for v2 as a whole

- Stages 20-29 each done by the pushed + CI-green + PROGRESS rule.
- Public Release 2.0.0 with installers, checksums, fa/en changelog, evidence pack.
- Beginner scenario passes fa and en; visible-control and canvas-area budgets hold.
- Weak-profile budgets met and better than stage-20 baselines (or justified).
- Honest counts everywhere; model cards on 100% of experiments.
- Owner-only items (signing secrets etc.) listed plainly, not hidden.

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

## 8. Per-stage files

- `docs/stages/stage-20.md` — Truth audit, declutter baseline, and v2 foundations
- `docs/stages/stage-21.md` — Design system 2.0 and motion/animation everywhere
- `docs/stages/stage-22.md` — Spacious shell, home, and navigation — canvas-first, uncluttered
- `docs/stages/stage-23.md` — 3D graphics detail overhaul — premium lab look, adaptive quality
- `docs/stages/stage-24.md` — Honest physics depth I — mechanics, gravity & orbits, fluids
- `docs/stages/stage-25.md` — Honest physics depth II — waves & optics, electricity & magnetism, thermodynamics, relativity & quantum
- `docs/stages/stage-26.md` — Experiments, missions, sandbox, graphs, and instruments — content depth
- `docs/stages/stage-27.md` — Performance, lightness, and weak-system hardening
- `docs/stages/stage-28.md` — Persian/English depth, accessibility, bug sweep, and beginner proof
- `docs/stages/stage-29.md` — Release 2.0 — installers, screenshots, perf evidence, launch
- `docs/111-auto-continue-v2.md` — autonomous continuation protocol.
- `prompts/master-prompt-v2.md` — the short pointer prompt for the building agent.

## Appendix A — Animation catalog (stage 21 owns, all stages use)

Every item: named motion token, transform/opacity only, reduced-motion
collapse, idle cost zero, input never delayed, screenshot/Playwright where visible.

1. **Home hero simulation living background** — spring/duration token recorded in motion inventory; fa RTL direction mirrored where direction means something; weak-tier and battery-saver behaviour defined.
2. **Aurora gradient drift behind glass** — spring/duration token recorded in motion inventory; fa RTL direction mirrored where direction means something; weak-tier and battery-saver behaviour defined.
3. **Card hover lift + light sweep** — spring/duration token recorded in motion inventory; fa RTL direction mirrored where direction means something; weak-tier and battery-saver behaviour defined.
4. **Card press spring squash** — spring/duration token recorded in motion inventory; fa RTL direction mirrored where direction means something; weak-tier and battery-saver behaviour defined.
5. **Shared-element home->lab transition** — spring/duration token recorded in motion inventory; fa RTL direction mirrored where direction means something; weak-tier and battery-saver behaviour defined.
6. **Panel slide/spring settle** — spring/duration token recorded in motion inventory; fa RTL direction mirrored where direction means something; weak-tier and battery-saver behaviour defined.
7. **Panel auto-hide fade during drag** — spring/duration token recorded in motion inventory; fa RTL direction mirrored where direction means something; weak-tier and battery-saver behaviour defined.
8. **Edge-tab peek on hover** — spring/duration token recorded in motion inventory; fa RTL direction mirrored where direction means something; weak-tier and battery-saver behaviour defined.
9. **Dialog scale/fade with backdrop blur** — spring/duration token recorded in motion inventory; fa RTL direction mirrored where direction means something; weak-tier and battery-saver behaviour defined.
10. **Toast slide-in + progress drain** — spring/duration token recorded in motion inventory; fa RTL direction mirrored where direction means something; weak-tier and battery-saver behaviour defined.
11. **Command palette stagger-in** — spring/duration token recorded in motion inventory; fa RTL direction mirrored where direction means something; weak-tier and battery-saver behaviour defined.
12. **Search results stagger + highlight** — spring/duration token recorded in motion inventory; fa RTL direction mirrored where direction means something; weak-tier and battery-saver behaviour defined.
13. **Tab underline glide** — spring/duration token recorded in motion inventory; fa RTL direction mirrored where direction means something; weak-tier and battery-saver behaviour defined.
14. **Segmented control thumb glide** — spring/duration token recorded in motion inventory; fa RTL direction mirrored where direction means something; weak-tier and battery-saver behaviour defined.
15. **Toggle spring + icon morph** — spring/duration token recorded in motion inventory; fa RTL direction mirrored where direction means something; weak-tier and battery-saver behaviour defined.
16. **Slider thumb grow + value bubble** — spring/duration token recorded in motion inventory; fa RTL direction mirrored where direction means something; weak-tier and battery-saver behaviour defined.
17. **Numeric readout ticker (visual only)** — spring/duration token recorded in motion inventory; fa RTL direction mirrored where direction means something; weak-tier and battery-saver behaviour defined.
18. **Graph draw-on + live trace glow** — spring/duration token recorded in motion inventory; fa RTL direction mirrored where direction means something; weak-tier and battery-saver behaviour defined.
19. **Play/pause icon morph** — spring/duration token recorded in motion inventory; fa RTL direction mirrored where direction means something; weak-tier and battery-saver behaviour defined.
20. **Reset rewind animation** — spring/duration token recorded in motion inventory; fa RTL direction mirrored where direction means something; weak-tier and battery-saver behaviour defined.
21. **Object spawn pop-in overshoot** — spring/duration token recorded in motion inventory; fa RTL direction mirrored where direction means something; weak-tier and battery-saver behaviour defined.
22. **Object delete shrink + particles** — spring/duration token recorded in motion inventory; fa RTL direction mirrored where direction means something; weak-tier and battery-saver behaviour defined.
23. **Selection halo breathing** — spring/duration token recorded in motion inventory; fa RTL direction mirrored where direction means something; weak-tier and battery-saver behaviour defined.
24. **Drag ghost + motion trail** — spring/duration token recorded in motion inventory; fa RTL direction mirrored where direction means something; weak-tier and battery-saver behaviour defined.
25. **Snap guide fade + magnetic tick** — spring/duration token recorded in motion inventory; fa RTL direction mirrored where direction means something; weak-tier and battery-saver behaviour defined.
26. **Joint connect snap ripple** — spring/duration token recorded in motion inventory; fa RTL direction mirrored where direction means something; weak-tier and battery-saver behaviour defined.
27. **Collision flash + ring** — spring/duration token recorded in motion inventory; fa RTL direction mirrored where direction means something; weak-tier and battery-saver behaviour defined.
28. **Break/joint-fail crack flash** — spring/duration token recorded in motion inventory; fa RTL direction mirrored where direction means something; weak-tier and battery-saver behaviour defined.
29. **Mission complete particle burst** — spring/duration token recorded in motion inventory; fa RTL direction mirrored where direction means something; weak-tier and battery-saver behaviour defined.
30. **Star award sequential pop** — spring/duration token recorded in motion inventory; fa RTL direction mirrored where direction means something; weak-tier and battery-saver behaviour defined.
31. **Hint escalation card flip** — spring/duration token recorded in motion inventory; fa RTL direction mirrored where direction means something; weak-tier and battery-saver behaviour defined.
32. **Prediction vs result reveal** — spring/duration token recorded in motion inventory; fa RTL direction mirrored where direction means something; weak-tier and battery-saver behaviour defined.
33. **Camera fly-to preset easing** — spring/duration token recorded in motion inventory; fa RTL direction mirrored where direction means something; weak-tier and battery-saver behaviour defined.
34. **Orbit auto-rotate resume ease** — spring/duration token recorded in motion inventory; fa RTL direction mirrored where direction means something; weak-tier and battery-saver behaviour defined.
35. **Zoom focus pull (photo mode)** — spring/duration token recorded in motion inventory; fa RTL direction mirrored where direction means something; weak-tier and battery-saver behaviour defined.
36. **Vector arrow grow-in** — spring/duration token recorded in motion inventory; fa RTL direction mirrored where direction means something; weak-tier and battery-saver behaviour defined.
37. **Label leader-line draw** — spring/duration token recorded in motion inventory; fa RTL direction mirrored where direction means something; weak-tier and battery-saver behaviour defined.
38. **Measurement line draw + ticks** — spring/duration token recorded in motion inventory; fa RTL direction mirrored where direction means something; weak-tier and battery-saver behaviour defined.
39. **Field-line flow dashes** — spring/duration token recorded in motion inventory; fa RTL direction mirrored where direction means something; weak-tier and battery-saver behaviour defined.
40. **Streamline particle flow** — spring/duration token recorded in motion inventory; fa RTL direction mirrored where direction means something; weak-tier and battery-saver behaviour defined.
41. **Wave ripple tank surface** — spring/duration token recorded in motion inventory; fa RTL direction mirrored where direction means something; weak-tier and battery-saver behaviour defined.
42. **Circuit current flow dots** — spring/duration token recorded in motion inventory; fa RTL direction mirrored where direction means something; weak-tier and battery-saver behaviour defined.
43. **LED glow ramp** — spring/duration token recorded in motion inventory; fa RTL direction mirrored where direction means something; weak-tier and battery-saver behaviour defined.
44. **Capacitor charge bar fill** — spring/duration token recorded in motion inventory; fa RTL direction mirrored where direction means something; weak-tier and battery-saver behaviour defined.
45. **Heat shimmer / steam particles** — spring/duration token recorded in motion inventory; fa RTL direction mirrored where direction means something; weak-tier and battery-saver behaviour defined.
46. **Bubble rise in fluids** — spring/duration token recorded in motion inventory; fa RTL direction mirrored where direction means something; weak-tier and battery-saver behaviour defined.
47. **Caustics shimmer (visual)** — spring/duration token recorded in motion inventory; fa RTL direction mirrored where direction means something; weak-tier and battery-saver behaviour defined.
48. **Light shaft sweep in optics** — spring/duration token recorded in motion inventory; fa RTL direction mirrored where direction means something; weak-tier and battery-saver behaviour defined.
49. **Prism spectrum fan-out** — spring/duration token recorded in motion inventory; fa RTL direction mirrored where direction means something; weak-tier and battery-saver behaviour defined.
50. **Orbit trail ribbon fade** — spring/duration token recorded in motion inventory; fa RTL direction mirrored where direction means something; weak-tier and battery-saver behaviour defined.
51. **Slingshot trajectory preview draw** — spring/duration token recorded in motion inventory; fa RTL direction mirrored where direction means something; weak-tier and battery-saver behaviour defined.
52. **Loading skeleton shimmer** — spring/duration token recorded in motion inventory; fa RTL direction mirrored where direction means something; weak-tier and battery-saver behaviour defined.
53. **Progress ring for long loads** — spring/duration token recorded in motion inventory; fa RTL direction mirrored where direction means something; weak-tier and battery-saver behaviour defined.
54. **Error shake (gentle, once)** — spring/duration token recorded in motion inventory; fa RTL direction mirrored where direction means something; weak-tier and battery-saver behaviour defined.
55. **Success check draw-on** — spring/duration token recorded in motion inventory; fa RTL direction mirrored where direction means something; weak-tier and battery-saver behaviour defined.
56. **Language switch crossfade + RTL flip** — spring/duration token recorded in motion inventory; fa RTL direction mirrored where direction means something; weak-tier and battery-saver behaviour defined.
57. **Theme switch radial reveal** — spring/duration token recorded in motion inventory; fa RTL direction mirrored where direction means something; weak-tier and battery-saver behaviour defined.
58. **Quality tier change invisible fade** — spring/duration token recorded in motion inventory; fa RTL direction mirrored where direction means something; weak-tier and battery-saver behaviour defined.
59. **Battery-saver badge pulse once** — spring/duration token recorded in motion inventory; fa RTL direction mirrored where direction means something; weak-tier and battery-saver behaviour defined.
60. **Gallery thumbnail hover zoom** — spring/duration token recorded in motion inventory; fa RTL direction mirrored where direction means something; weak-tier and battery-saver behaviour defined.
61. **Template card preview play on hover** — spring/duration token recorded in motion inventory; fa RTL direction mirrored where direction means something; weak-tier and battery-saver behaviour defined.
62. **Undo/redo object ghost replay** — spring/duration token recorded in motion inventory; fa RTL direction mirrored where direction means something; weak-tier and battery-saver behaviour defined.
63. **First-run tour spotlight glide** — spring/duration token recorded in motion inventory; fa RTL direction mirrored where direction means something; weak-tier and battery-saver behaviour defined.

## Appendix B — Graphics detail checklist (stage 23 owns)

1. **PBR glass with env reflection** — tier behaviour (Low/Balanced/High/Ultra) defined in typed config; screenshot evidence at Balanced + Ultra; weak-profile FPS impact measured.
2. **Brushed metal anisotropy** — tier behaviour (Low/Balanced/High/Ultra) defined in typed config; screenshot evidence at Balanced + Ultra; weak-profile FPS impact measured.
3. **Matte plastic soft specular** — tier behaviour (Low/Balanced/High/Ultra) defined in typed config; screenshot evidence at Balanced + Ultra; weak-profile FPS impact measured.
4. **Rubber high roughness** — tier behaviour (Low/Balanced/High/Ultra) defined in typed config; screenshot evidence at Balanced + Ultra; weak-profile FPS impact measured.
5. **Liquid transmission fake** — tier behaviour (Low/Balanced/High/Ultra) defined in typed config; screenshot evidence at Balanced + Ultra; weak-profile FPS impact measured.
6. **Emissive elements + bloom** — tier behaviour (Low/Balanced/High/Ultra) defined in typed config; screenshot evidence at Balanced + Ultra; weak-profile FPS impact measured.
7. **Clearcoat hero objects** — tier behaviour (Low/Balanced/High/Ultra) defined in typed config; screenshot evidence at Balanced + Ultra; weak-profile FPS impact measured.
8. **Studio HDRI environment (PMREM)** — tier behaviour (Low/Balanced/High/Ultra) defined in typed config; screenshot evidence at Balanced + Ultra; weak-profile FPS impact measured.
9. **Key/fill/rim light rigs per lab** — tier behaviour (Low/Balanced/High/Ultra) defined in typed config; screenshot evidence at Balanced + Ultra; weak-profile FPS impact measured.
10. **Soft shadows PCF/VSM by tier** — tier behaviour (Low/Balanced/High/Ultra) defined in typed config; screenshot evidence at Balanced + Ultra; weak-profile FPS impact measured.
11. **Contact shadows** — tier behaviour (Low/Balanced/High/Ultra) defined in typed config; screenshot evidence at Balanced + Ultra; weak-profile FPS impact measured.
12. **ACES tone mapping** — tier behaviour (Low/Balanced/High/Ultra) defined in typed config; screenshot evidence at Balanced + Ultra; weak-profile FPS impact measured.
13. **Threshold bloom** — tier behaviour (Low/Balanced/High/Ultra) defined in typed config; screenshot evidence at Balanced + Ultra; weak-profile FPS impact measured.
14. **Vignette (subtle)** — tier behaviour (Low/Balanced/High/Ultra) defined in typed config; screenshot evidence at Balanced + Ultra; weak-profile FPS impact measured.
15. **MSAA/FXAA/SMAA by tier** — tier behaviour (Low/Balanced/High/Ultra) defined in typed config; screenshot evidence at Balanced + Ultra; weak-profile FPS impact measured.
16. **Depth of field photo mode only** — tier behaviour (Low/Balanced/High/Ultra) defined in typed config; screenshot evidence at Balanced + Ultra; weak-profile FPS impact measured.
17. **Instanced bodies/particles** — tier behaviour (Low/Balanced/High/Ultra) defined in typed config; screenshot evidence at Balanced + Ultra; weak-profile FPS impact measured.
18. **Merged static geometry** — tier behaviour (Low/Balanced/High/Ultra) defined in typed config; screenshot evidence at Balanced + Ultra; weak-profile FPS impact measured.
19. **Texture atlases + KTX2** — tier behaviour (Low/Balanced/High/Ultra) defined in typed config; screenshot evidence at Balanced + Ultra; weak-profile FPS impact measured.
20. **Shader warm-up, no first-frame hitch** — tier behaviour (Low/Balanced/High/Ultra) defined in typed config; screenshot evidence at Balanced + Ultra; weak-profile FPS impact measured.
21. **GPU particle points** — tier behaviour (Low/Balanced/High/Ultra) defined in typed config; screenshot evidence at Balanced + Ultra; weak-profile FPS impact measured.
22. **Motion trail ribbons** — tier behaviour (Low/Balanced/High/Ultra) defined in typed config; screenshot evidence at Balanced + Ultra; weak-profile FPS impact measured.
23. **Collision flash/ring** — tier behaviour (Low/Balanced/High/Ultra) defined in typed config; screenshot evidence at Balanced + Ultra; weak-profile FPS impact measured.
24. **Steam/heat particles** — tier behaviour (Low/Balanced/High/Ultra) defined in typed config; screenshot evidence at Balanced + Ultra; weak-profile FPS impact measured.
25. **Bubbles in fluids** — tier behaviour (Low/Balanced/High/Ultra) defined in typed config; screenshot evidence at Balanced + Ultra; weak-profile FPS impact measured.
26. **Caustics approximation (labelled)** — tier behaviour (Low/Balanced/High/Ultra) defined in typed config; screenshot evidence at Balanced + Ultra; weak-profile FPS impact measured.
27. **Volumetric light-shaft fakes (labelled)** — tier behaviour (Low/Balanced/High/Ultra) defined in typed config; screenshot evidence at Balanced + Ultra; weak-profile FPS impact measured.
28. **Refraction tank glass fake** — tier behaviour (Low/Balanced/High/Ultra) defined in typed config; screenshot evidence at Balanced + Ultra; weak-profile FPS impact measured.
29. **Starfield parallax** — tier behaviour (Low/Balanced/High/Ultra) defined in typed config; screenshot evidence at Balanced + Ultra; weak-profile FPS impact measured.
30. **Fog depth cueing** — tier behaviour (Low/Balanced/High/Ultra) defined in typed config; screenshot evidence at Balanced + Ultra; weak-profile FPS impact measured.
31. **Soft-reflection lab floor** — tier behaviour (Low/Balanced/High/Ultra) defined in typed config; screenshot evidence at Balanced + Ultra; weak-profile FPS impact measured.
32. **Glossy vector arrows** — tier behaviour (Low/Balanced/High/Ultra) defined in typed config; screenshot evidence at Balanced + Ultra; weak-profile FPS impact measured.
33. **SDF/HTML crisp labels** — tier behaviour (Low/Balanced/High/Ultra) defined in typed config; screenshot evidence at Balanced + Ultra; weak-profile FPS impact measured.
34. **Color-blind vector palette** — tier behaviour (Low/Balanced/High/Ultra) defined in typed config; screenshot evidence at Balanced + Ultra; weak-profile FPS impact measured.
35. **Adaptive resolution scale** — tier behaviour (Low/Balanced/High/Ultra) defined in typed config; screenshot evidence at Balanced + Ultra; weak-profile FPS impact measured.
36. **Shadow-size ladder** — tier behaviour (Low/Balanced/High/Ultra) defined in typed config; screenshot evidence at Balanced + Ultra; weak-profile FPS impact measured.
37. **Particle-count ladder** — tier behaviour (Low/Balanced/High/Ultra) defined in typed config; screenshot evidence at Balanced + Ultra; weak-profile FPS impact measured.
38. **Post-chain ladder** — tier behaviour (Low/Balanced/High/Ultra) defined in typed config; screenshot evidence at Balanced + Ultra; weak-profile FPS impact measured.
39. **Glass-blur ladder + opaque fallback** — tier behaviour (Low/Balanced/High/Ultra) defined in typed config; screenshot evidence at Balanced + Ultra; weak-profile FPS impact measured.
40. **Photo mode 2x PNG export** — tier behaviour (Low/Balanced/High/Ultra) defined in typed config; screenshot evidence at Balanced + Ultra; weak-profile FPS impact measured.
41. **GPU dispose/leak audit** — tier behaviour (Low/Balanced/High/Ultra) defined in typed config; screenshot evidence at Balanced + Ultra; weak-profile FPS impact measured.

## Appendix C — Physics validation vectors (stages 24-25 own)

| Vector | Reference | Tolerance | CI test | Model card |
|---|---|---|---|---|
| Projectile range/height | analytic | <0.5% | required, measured error in PROGRESS.md | required fa/en |
| Pendulum period small angle | analytic | <1% | required, measured error in PROGRESS.md | required fa/en |
| Elastic collision momentum/energy | conservation | <0.1% | required, measured error in PROGRESS.md | required fa/en |
| Inclined plane acceleration | analytic | <1% | required, measured error in PROGRESS.md | required fa/en |
| Atwood machine | analytic | <1% | required, measured error in PROGRESS.md | required fa/en |
| Kepler third law | analytic | <0.5% | required, measured error in PROGRESS.md | required fa/en |
| Circular orbit velocity | analytic | <0.5% | required, measured error in PROGRESS.md | required fa/en |
| Energy drift N-body 100 orbits | symplectic bound | documented | required, measured error in PROGRESS.md | required fa/en |
| Buoyancy displaced volume | Archimedes | <1% | required, measured error in PROGRESS.md | required fa/en |
| Hydrostatic pressure vs depth | analytic | <0.5% | required, measured error in PROGRESS.md | required fa/en |
| Continuity/Bernoulli tube | analytic | <2% | required, measured error in PROGRESS.md | required fa/en |
| String wave speed sqrt(T/mu) | analytic | <1% | required, measured error in PROGRESS.md | required fa/en |
| Double-slit fringe spacing | analytic | <1% | required, measured error in PROGRESS.md | required fa/en |
| Snell refraction angle | analytic | <0.1 deg | required, measured error in PROGRESS.md | required fa/en |
| Thin-lens image position | analytic | <0.5% | required, measured error in PROGRESS.md | required fa/en |
| Malus law intensity | analytic | <1% | required, measured error in PROGRESS.md | required fa/en |
| Ohm/Kirchhoff circuit solve | nodal analysis | <0.1% | required, measured error in PROGRESS.md | required fa/en |
| RC time constant | analytic | <1% | required, measured error in PROGRESS.md | required fa/en |
| Lorentz circular motion radius | analytic | <1% | required, measured error in PROGRESS.md | required fa/en |
| Ideal gas pV=nRT measured | kinetic theory | <2% | required, measured error in PROGRESS.md | required fa/en |
| Maxwell-Boltzmann mean speed | distribution | <3% | required, measured error in PROGRESS.md | required fa/en |
| Carnot efficiency bound | theory | never exceeds | required, measured error in PROGRESS.md | required fa/en |
| Wien displacement peak | Planck law | <1% | required, measured error in PROGRESS.md | required fa/en |
| Time dilation gamma | Lorentz | exact formula | required, measured error in PROGRESS.md | required fa/en |
| Particle-in-box levels | analytic | exact formula | required, measured error in PROGRESS.md | required fa/en |

## Appendix D — Budgets (stage 20 freezes exact numbers, stage 27 enforces)

| Budget | Weak profile | Enforcement |
|---|---|---|
| Cold start to interactive | < 3 s | perf CI job fails build |
| Hero scene FPS Balanced | >= 50 | perf CI, p95 frame time recorded |
| Heaviest lab FPS Balanced | >= 40 | perf CI |
| Long main-thread task in interaction | none > 50 ms | perf harness |
| Initial JS bundle | stage-20 ceiling, then tighten | bundle report CI |
| Per-lab lazy chunk | stage-20 ceiling per lab | bundle report CI |
| Heap after full lab tour | stage-20 ceiling | leak test, tour twice |
| Installer size per OS | stage-20 ceiling | release job |
| Canvas area per lab 1280x800 | >= 75% | DOM/layout test |
| Visible controls outside canvas | <= 12 per lab | DOM-count test |
| Home primary choices | <= 3 | screenshot review |
| Idle UI rAF | 0 calls | automated test |
| Contrast | WCAG AA all token pairs | computed test |

## Appendix E — Screenshot matrix (CI, deterministic fixture)

Every lab hero + heaviest scene; home; settings; palette; dialogs; gallery;
missions; sandbox; report view. Dimensions: fa RTL / en LTR x light / dark x
1280x800 / 1920x1080, quality Balanced (Ultra for hero set). Baselines captured
in CI only; changes need written reasons; contact sheet in evidence pack.

## Appendix F — Glossary discipline (fa/en)

One concept, one term per language, table owned by stage 28: force, velocity,
acceleration, momentum, energy, torque, orbit, buoyancy, viscosity, wavelength,
frequency, refraction, diffraction, polarization, voltage, current, resistance,
capacitance, inductance, flux, entropy, temperature, pressure, relativity,
quantum, model card, sandbox, mission, experiment, probe, graph, fit.
Banned-variant grep test keeps terminology from drifting.
