# Stage 20 truth audit (v1 verified state → v2 foundation)

> Generated/measured 2026-12-26 from repository files, local headless runs and CI
> artifacts. Counts come from `scripts/audit-inventory.mjs` →
> `docs/qa/v2-inventory.json` (CI `pnpm check:inventory`), not from README prose.
> Baselines are frozen in `src/config/budgets.ts` (`V2_BUDGETS`) and referenced by
> `scripts/check-v2-budgets.mjs`.

## 1. Full inventory (real counts)

Source: `docs/qa/v2-inventory.json` (regenerate with `pnpm audit:inventory`).

| Area | Count (generated) |
|---|---|
| App version | `1.0.0` (single-sourced from `package.json` → Vite `__APP_VERSION__`) |
| Routes | 4 (`home`, `play`, `learn`, `build`) |
| TS/TSX files · lines | 225 · 104,632 |
| CSS files · lines | 7 · 6,636 |
| Rust files · lines (v1) | 3 · 35 (`src-tauri` shell only — no simulation core in Rust yet) |
| Unit test files | 45 |
| Playwright spec files | 18 (+1 stage-20 audit spec) |
| Committed screenshot baselines | 190 (+ stage-20 audit matrix captured in CI, contact sheets in `docs/qa/`) |
| i18n keys (en / fa) | 2,831 / 2,831 (parity enforced by `check:i18n`) |
| Settings fields | 16 (`SettingsV1`) |
| Dialogs/panels audited | 12 (Settings, About, Help, Mission overlay, Language chooser, Command palette, Coach marks, Perf overlay, Import, Probe, Report, Data panel) |
| Labs | 8 (mechanics, gravity, fluids, waves/optics, electricity, thermodynamics, relativity/quantum, sandbox) |
| Lab experiments/presets | 85 (mechanics 10, gravity 10, fluids 10, waves 10, electricity 19, thermo 12, rq 14) |
| Missions | 27 (mechanics 4, gravity 3, fluids 2, waves 3, electricity 6, thermo 4, rq 5), all with `predict` fields |
| Sandbox starters / challenges | 5 / 0 |
| Glossary terms | 22 |
| Mechanics catalog shipped | 10 / 128 |

### Gaps between v1 claims and actual (honest)

- v1 README already states the content gaps: missions 27/56 floor, sandbox starters 5/12,
  challenges 0/8, catalog 10/128. Confirmed by generated manifest — not inflated.
- The v1 release baselines displayed `0.1.0` in the dock because all 190 baselines were
  captured before the 1.0.0 bump. Code was already 1.0.0; the baseline text was stale.
  Fixed in stage 20 by making `APP_VERSION` single-sourced from `package.json` and
  regenerating baselines in CI (bug ledger V2-20-001).
- The gravity graphics showcase looks like floating mockup primitives on a flat
  grid (owner directive). Audited in §8 and assigned to stage 23 (V2-20-002).
- All 8 labs exceed the 12-visible-control target (baseline in §3). Stage 22 owns
  the declutter plan execution.

## 2. Screenshot matrix (stage 20)

- Spec: `tests/audit/matrix.spec.ts` + `playwright.audit.config.ts`; CI job
  `audit-matrix` (separate from the baseline comparison job so runtime stays bounded).
- 14 screens (`home`, `mechanics`, `learn`, `sandbox`, `gravity`, `fluids`, `waves`,
  `electricity`, `thermo`, `rq`, `settings`, `about`, `palette`, `help`) ×
  `1280x800` / `1920x1080` × `fa` / `en` × `light` / `dark` = **112 screenshots**
  written to `test-results/audit-matrix/` and uploaded as a CI artifact.
- Contact sheets built by `scripts/make-contact-sheet.mjs` from the CI artifact:
  `docs/qa/stage-20-contact-sheet-1280x800-light.png`,
  `docs/qa/stage-20-contact-sheet-1280x800-dark.png`,
  `docs/qa/stage-20-contact-sheet-1920x1080-light.png`,
  `docs/qa/stage-20-contact-sheet-1920x1080-dark.png`.
- Every matrix screen asserts the rendered page never contains the stale `0.1.x` version
  prefix; the dock/about version is asserted against `package.json` in Playwright shell tests.

## 3. Clutter audit (visible interactive controls outside the canvas, 1280×800, en, light)

Raw data: `docs/qa/v2-clutter-baseline.json` (produced by the audit spec).
"Outside the canvas" = every visible interactive control overlaid on the 3D/2D lab
canvas (top bar chrome included). Target from the v2 plan: **≤ 12 per lab**.

| Screen | Visible interactive | Status | Declutter plan (stage 22) |
|---|---:|---|---|
| home | 13 | OK (3 primary choices + top bar + creator links) | Keep 3 choices; creator links stay in footer/About. |
| learn | 11 | OK | Keep path cards; advanced progress tools collapse behind "Progress". |
| mechanics | 37 | Over | Merge undo/redo into a compact history menu; collapse energy readout into a chip that expands; move Save/Open/Missions into one Menu; hide the tool dock behind a single "Tools" edge tab (beginner shows 4 primary tools); inspector advanced fields already behind mode toggle, keep beginner fields to 3. Top bar in lab collapses to brand + overflow menu. |
| sandbox | 53 | Over | Close the 24-item parts palette by default (edge tab opens it on demand); dock tools collapse into 3 groups behind one "Build" launcher with search; inspector collapses to selection chip until a body is selected; top bar collapses in lab. |
| gravity | 51 | Over | Body list moves into a collapsible drawer (default closed); preset picker into one "Scenes" button; frame/field/toggle cluster into an "Overlays" popover; guided dock collapses to a progress chip; top bar collapses in lab. |
| fluids | 40 | Over | Material chips move into the "Drop body" dialog (6 choices behind one control); visual-mode radios into an "Appearance" popover; predict buttons appear only when the guided step asks; top bar collapses. |
| waves | 25 | Over | Probe slider + colour radios into a "Display" popover; rewind/step/speed merge into the time cluster; guided dock collapses to a chip; top bar collapses. |
| electricity | 33 | Over | Component palette rows move into the "Add component" sheet (only 4 primary shown, rest in search); advanced toggle already gates tools; inspector opens only on selection; top bar collapses. |
| thermo | 32 | Over | Mode tabs (5) move into one segmented dropdown; species radios into the gas inspector; time controls merge; top bar collapses. |
| rq | 33 | Over | Topic list (14) moves into a "Topics" drawer (default closed with current topic + prev/next); beta field stays on canvas; advanced toggle gates the rest; top bar collapses. |

Stage 22 will reduce every lab to ≤ 12 visible controls and add a DOM-count assertion
using the same audit logic. Until then the frozen budget remains 12 (not waived).

## 4. Dead-code and dead-asset sweep

Deleted (no comments left behind; verified with full typecheck/lint/unit suite and
route grep before/after):

- `src/app/RouteShell.tsx` — unreachable since v1 stage 03 replaced route shells with
  real labs/learn/sandbox; no import remained.
- `src/i18n/keys.ts` — unused re-export shim.
- `src/labs/registry.ts` — empty `LABS = []` placeholder from stage 00; `LabId` moved to
  `src/labs/types.ts` (only renderer type import).
- 22 orphaned i18n keys: `route.play.*`, `route.learn.*`, `route.build.*`,
  `route.capabilitiesTitle`, `route.webgl2`, `route.webgpu`, `route.maxTexture`,
  `route.cores`, `route.memory*`, `route.pixelValue`, `route.suggestedQuality`,
  `app.stageNote`, `common.loading`, `common.backToHome` (kept `route.yes/no` which
  SandboxLab still uses). Dictionary is now 2,831 keys × fa/en.

Bundle diff (local build of merge d4b7126 vs stage-20 commit, same toolchain):

| Asset | Before (CI `web-dist` artifact 51926227582) | After (local build) | Delta |
|---|---:|---:|---:|
| Initial JS gzip | 192.73 KB | 192.23 KB (CI run 51935630800) | **−0.50 KB** |
| Initial CSS gzip | 17.62 KB | 17.81 KB | +0.19 KB (new layout tokens) |
| Fonts raw | 126.17 KB | 126.17 KB | 0 |
| Renderer chunk gzip (lazy) | 134.72 KB | 134.72 KB | 0 |
| Rapier solver chunk gzip (lazy) | 1,645.15 KB | 1,645.15 KB | 0 |

No unused fonts/images found (`public/` = favicon only; 3 woff2 fonts all referenced).
Dynamic imports (`mechanics`, `gravity`, `fluids`, `waves`, `electricity`, `thermo`,
`rq`, `sandbox`, `learn`, `data`, `renderer`) were grep-checked and kept.

## 5. Dependency audit (every entry justified)

Runtime:

| Package | Version | Justification |
|---|---|---|
| `react`, `react-dom` | 18.3.1 | UI framework + DOM renderer (strict-mode compatible). |
| `zustand` | 5.1.1 | Minimal external store for settings/progress/missions; no Redux-scale weight. |
| `three` | 0.180.0 | WebGL2 3D renderer baseline (lazy chunk 134.7 KB gzip). |
| `@dimforge/rapier3d-compat` | 0.21.0 | Rust/WASM rigid-body solver (lazy chunk; 1,645 KB gzip — tracked for stage 27). |
| `@tauri-apps/api` + plugins (`dialog`, `opener`, `store`) | pinned 2.x | Desktop shell IPC; lazy-loaded only in Tauri, behind `src/platform/`. |

Dev: TypeScript 5.8.3, Vite 6.3.5, Vitest 3.2.3, Playwright 1.53.0, ESLint 9 +
typescript-eslint + react/import plugins, Prettier 3.5.3, Testing Library 16.3,
jsdom 26.1, `@vitejs/plugin-react` 4.5.2, Tauri CLI 2.13.1, `@types/*`.
No duplicate-function libraries (no lodash/moment/date-fns; `Intl` handles numbers/dates).
No dependency removals needed; lockfile unchanged (frozen in CI).

## 6. Physics truth audit

Every lab's solver, integrator, timestep, units (SI internally, display view-only),
documented limits, and the measured validation errors from unit tests that run in CI:

| Lab | Solver / integrator | Timestep | Documented limits / honesty label | Validation vectors (measured, CI tests) |
|---|---|---|---|---|
| Mechanics | Rapier impulse solver (Rust/WASM) + Physia explicit distance springs (not Rapier native spring) | 120 Hz default (60/120/240), substeps 1 (2 at 60 Hz) | Single μ per material (no μs/μk split), convex hull rendered as box, sleep thresholds internal, CCD auto rule | Free fall ≤1%; projectile 30/45/60° ≤0.27%; pendulum 0.113%; spring 0.59%; elastic/inelastic 0%; friction stop 0.37%/0.02%; torque/COM within tol; tower stable; CCD blocks 100 m/s; determinism replay + rewind hash equal. |
| Gravity | Direct O(N²) / Barnes–Hut θ=0.7; leapfrog (symplectic) or Yoshida 4th order; merging heat audit | 120 Hz base + adaptive substepping (deterministic mode disables adaptive) | Visual display radius vs physical radius; `r_display = 8·√(r/AU)`; softening + capped taps | Kepler III a=1/4/9 within ±0.5%; circular velocity formula; energy drift bounded (symplectic, documented); barycentre drift; 10,000-body galaxy hash deterministic. |
| Fluids | 4 reduced models: WCSPH particles, heightfield shallow water, Venturi 1-D, Poiseuille pipe; symplectic float spring-damper | 120 Hz solver tick; CFL guard | Pure-JS WCSPH expensive (~800 ms per 30k-particle substep local — documented regression guard, not met target); vena contracta noted; visual model labelled for realistic shading | Hydrostatic <0.01√(g d); Archimedes ≤5%; Torricelli core jet ≤10%; heightfield celerity ≤5%; Venturi Δp ≤15%; Poiseuille ≤15%; deterministic replay/snapshot; 10k-step finite fuzz. |
| Waves & optics | Finite-difference wave tank (CFL ≤ dx/(c√2)), damped string/membrane modal, 2-D geometric optics (Snell, Fresnel, thin lens, Cauchy prism), sound (beats/Doppler/resonance) | 120 Hz + CFL substeps | Ripple tank is 2-D grid visual model; diffraction only at grid resolution; ray optics paraxial for lens formula | Fringe spacing ≤1%; Snell ≤0.1°; Fresnel ≈4.0%; lens d_i=15 cm ±2%; wave speed ±2%; string harmonics ±1%; beats/Doppler; deterministic replay/fuzz. |
| Electricity & magnetism | Modified nodal analysis (MNA) trapezoidal transients, AC substeps ≤ period/100, LED piecewise + lamp thermal, fuse I²t, DC machine/transformer, analytic fields E/V (softened+capped), Boris Lorentz pusher, RK4 field lines | Substeps to keep AC/cyclotron resolved (32 cyclotron substeps) | Single-coefficient friction not relevant; Hall effect is a sketch; LED piecewise; dipole flux approximation; fields capped near charges with visible flag | Series/parallel/divider exact <1e-9 KVL/KCL; RC τ within 0.5%; RL, LED, fuse, short circuit; 50 random networks KCL/KVL <1e-9; 1/r² and dipole far-field ≤1%; cyclotron r/T ≤0.5%, drift <0.1%; Boris speed preserved; transformer/motor energy residual <1%. |
| Thermodynamics | Ideal gas kinetic box (seeded particles, thermostat, wall impulse), quasi-static cycles (Carnot/Otto/Diesel/Stirling/fridge), FTCS conduction, Stefan–Boltzmann + Newton cooling, phase-change calorimetry | 120 Hz + substeps | Gas box is 2-D/3-D visual particles with measured pressure sampled; radiation false-colour labelled; phase model piecewise plateaus | pV=nRT 1e5 Pa; MB moments 483/445/395 m/s; measured T ≤1%; pressure ≤2%; adiabatic/isochoric/exponential exact; Carnot 50% never exceeded; Otto/Diesel/Stirling bounds; conduction stability; Wien peak. |
| Relativity & quantum | Exact SR formulas (γ, dilation, contraction, velocity addition, twin proper time, Doppler, mass-energy) + visual models; quantum exact formulas (box levels, double-slit fringe, photoelectric, Balmer, tunneling exact/approx) + seeded visual sampling (orbital clouds, slit hits) | Exact formulas evaluated per step; sampling seeded per step | **Visual models only** — never claims to simulate QM/GR; orbital cloud sampling and slit accumulation are labelled visual models; tunneling shown both exact and WKB approximation | γ grid/beta clamp; time dilation/contraction/interval exact; twin proper time; Doppler; box energies exact; photoelectric; Balmer; uncertainty product; deterministic seeded sampling. |
| Analytic core (SimLab/projectile/spring) | RK4 projectile (quadratic drag) + semi-implicit Euler/RK4 spring-mass | 120 Hz fixed step, accumulator clamp 250 ms | No floor contact in toy analytic lab (documented) | Projectile vs analytic ≤1e-6 m; range/apex/time ≤0.01%; spring period ≤0.1%; symplectic drift ≤0.5%/60 s; 10,000-step determinism hash ×3 contexts. |

**No experiment numbers contradict their own documentation.** The known honest limits above are
already labelled in the UI (model cards/notes), and no mismatch was found in stage 20.
Content gaps and visual limits (not physics mismatches) are tracked in the bug ledger.

## 7. Content truth audit

| Kind | Shipped | Hand-authored | Generated filler |
|---|---:|---:|---:|
| Lab experiment/preset files | 85 | 85 | 0 |
| Missions | 27 | 27 (all with initial `predict` questions, 3 hints per step, fa/en) | 0 |
| Sandbox starters | 5 | 5 | 0 |
| Sandbox challenges | 0 | 0 | 0 |
| Glossary terms | 22 | 22 | 0 |
| Mechanics catalog entries | 10 / 128 | 10 | 0 |

- Mechanics experiments are hand-authored TypeScript definitions (`src/labs/mechanics/experiments.ts`)
  with bilingual goal/steps/hints/checks; other labs' experiment files are hand-authored scene
  JSON (`*.physia.json`) paired with hand-authored bilingual UI copy/config (keys checked by
  `check:i18n`). No auto-generated filler markers exist in any content file.
- README/README.fa/About content counts are generated from `src/content/manifest.json` by
  `scripts/content-manifest.mjs`; `check:content` fails on drift. No inflated counts found.
- Gaps (missions 27/56, starters 5/12, challenges 0/8, catalog 10/128) remain and are assigned to
  stage 26.

## 8. Gravity showcase visual audit (owner finding)

Reviewed baselines `graphics-showcase-gravity-high-fa-dark.png` and
`graphics-showcase-gravity-potato-fa-dark.png`, plus `grav-solar-high-fa-dark.png`.

Findings (all real, reproduced from committed baselines):

1. **Mockup look.** The "gravity" showcase is the generic hero scene (40 primitive props —
   spheres/boxes/cylinders/capsules, two spring tubes) with a purple sky and a flat grid floor.
   It reads as floating toy shapes, not a gravity lab: no orbiting bodies, no orbital
   trails/rings, no central mass, no orbital plane depth, no starfield, no scale reference.
2. **High-tier bloom artefact.** Large bright lavender blobs cover the floor in the High
   baseline (bloom/floor reflection picking up props), making the floor look blotchy and
   cheap; Potato has no blobs but is a flat purple grid with the same floating props.
3. **No lab-life.** No live orbital motion, trail ribbons, lensing ring, scale ticks, or
   measurement overlay in the showcase. UI badge is honest ("scripted visual demo — not a
   physics simulation") but the visuals do not sell gravity.
4. **Gravity lab itself at 1280×800 fa/dark** is over-cluttered: top badges overlap the top
   bar, labels and readouts collide over the orbit view, and the info panels crowd the
   canvas (see §3, 51 visible controls; declutter plan owned by stage 22).

Assigned: **stage 23** (3D graphics detail overhaul — replace the gravity showcase with a
real orbital scene: glowing central star with emissive corona, orbiting planets with PBR
materials and trail ribbons, starfield parallax, subtle orbital-plane rings/ticks, contact
shadows/soft floor, tier-safe bloom; make the lab scene alive and detailed, never mockup
primitives on a flat background). Stage 21/22 add living motion and layout breathing room;
stage 23 owns the visual rebuild, and baselines must be re-reviewed in fa/en light/dark.

## 9. Performance baseline (CI weak profile)

| Metric | Baseline | Budget (frozen V2_BUDGETS) | Source |
|---|---:|---:|---|
| Cold start / CI FCP / interactive (4× CPU) | 204 ms / 319 ms (last CI) | 3,000 / 1,500 / 1,500 ms | CI screenshot/startup suite |
| Hero Medium draw calls / tris / body calls | 35 / 10,386 / 14 | ≤80 / — / — | `tests/render-baseline.json` |
| Instancing bench (2,500 bodies) | 8 calls / 342,315 tris / 2 body calls | ≤6 body calls | render gate |
| Heap soak peak / longest task | 120 MB fixture / 0 ms (local soak 14.26 MB, 0 long tasks) | ≤600 MB / ≤50 ms | `tests/perf-baseline.json` + perf gate |
| Initial JS / CSS / fonts / three / Rapier gzip | 192.23 / 17.81 / 126.17 raw / 134.72 / 1,645.15 KB | ≤200 / ≤30 / ≤300 / ≤450 / ≤1,800 KB | stage-20 build |
| Tauri installers (Release 1.0) | Win setup 8.94, MSI 10.10, macOS 11.73, AppImage 89.71, deb 11.60 MB | ≤25 / ≤25 / ≤25 / ≤120 / ≤25 MB | GitHub Release 1.0 |
| Committed baselines | 190 refreshed fresh in CI run `51935630800` (V2-20-001) + 112 audit matrix captures | diff ≤0.1% | screenshots job |

Weak-profile FPS floors frozen per tier in `V2_BUDGETS.fps` (hero 30/40/50/60/60;
heaviest lab 30/35/40/50/60). Real-GPU weak-laptop FPS remains an owner hardware item
(CI headless uses SwiftShader; CPU submit p95 is the CI proxy).

## 10. Decisions and stage-20 foundations

- **Budgets frozen:** `V2_BUDGETS` in `src/config/budgets.ts`, enforced by
  `scripts/check-v2-budgets.mjs` in CI (`quality` + `build-web`). Tests pin monotonic tiers
  and no-loosening vs v1.
- **Spacious layout tokens v2:** `tokens.layout` (gutters 12/16/24/32/48, comfortable/compact
  density, panel safe areas, canvas min ratio 75% / home 80%, visible-controls 12, home
  choices 3) generated into `src/styles/tokens.css`; contrast pairs extended to 4 new
  `*Text on surfaceMuted` combinations (21 pairs × 2 themes, all pass AA).
- **Version single-source:** `package.json` → Vite `define.__APP_VERSION__` →
  `APP_VERSION`; `check:version` asserts the wiring and all manifests; tests/fixtures
  updated from `0.1.0` to `1.0.0`.
- **Rust/WASM migration plan:** see `docs/qa/rust-wasm-migration-plan.md` (owner directive
  override of the v2 stack guardrail; earliest sensible stages 21 → 24 → 25 → 27).
- **Bug ledger:** `docs/qa/v2-bug-ledger.md`.
