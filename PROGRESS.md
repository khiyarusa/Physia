# PROGRESS

- Specification: docs 00-25, stages 00-19, 15 skills, master prompt written and pushed.
- Build: stage 00 complete and CI-green; stages 01-19 not started yet.
- Catalog experiments shipped: **0 / 128** (successor stages 01-19 pending).

## Stage 00 — Project scaffold, CI, design tokens, i18n skeleton

**Status: DONE** — pushed commits, green CI on the implementation commit, evidence below.

### Commits and CI

- Implementation / fix commits on `main`:
  - `d642166` — stage 00 scaffold (app shell, tokens, i18n, settings, platform, Tauri shell, CI, tests, baselines).
  - `d109aa7` — CI screenshots runner pinned to `ubuntu-24.04`, Node 22 in CI (`ubuntu-latest` moved to 26.04, unsupported by Playwright 1.53).
  - `a897aa4` — Vite preview bound to `127.0.0.1` for Playwright `webServer`.
  - `2688c84` — deterministic screenshot capability fixture (`?screenshot=1`) + test (158 unit tests).
  - `8aba0a7` — regenerated all 5 baselines under the deterministic fixture.
  - `7d032e9` — stage 00 PROGRESS evidence + narrowed Tauri artifact upload globs.
  - `4c5f580` — pin macOS Tauri runner to `macos-15` after `macos-latest` (`macos-26-arm64`) sat queued past GitHub's 15-minute limit.
  - `dffb8c1` — pin macOS runner to `macos-15-intel` (x64): arm64 hosted runners stayed queued/cancelled; x64 runner started immediately and built the DMG.
- Green CI run on implementation head `dffb8c1`:
  https://github.com/khiyarusa/Physia/actions/runs/51412290733 (run ID `51412290733`) — all jobs
  success: `docs`, `quality`, `build-web`, `screenshots`, `tauri (ubuntu-22.04)`,
  `tauri (macos-15-intel)`, `tauri (windows-latest)`.
- Earlier full green run on `8aba0a7`: https://github.com/khiyarusa/Physia/actions/runs/51398651034
  (run ID `51398651034`) — source of the measurements table below.
- This PROGRESS update is the evidence commit pushed after `dffb8c1`; CI on the branch head
  must be green as well (check Actions on `main`).

### What was built

- **Stack:** Tauri 2 shell + React 18.3.1 + TypeScript 5.8.3 (`strict`,
  `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noImplicitOverride`,
  `verbatimModuleSyntax`, `forceConsistentCasingInFileNames`), Vite 6.3.5, pnpm 9.15.0 pinned
  (`packageManager` + `engines`), lockfile committed, Zustand 5.1.1, Vitest 3.2.3, Playwright
  1.53.0 (Chromium 138.0.7204.15).
- **Tauri versions:** `@tauri-apps/api` 2.13.0, CLI 2.13.1, plugin-store 2.5.1, plugin-dialog
  2.9.0, plugin-opener 2.7.3; Rust `tauri` 2.13.1, `tauri-build` 2.8.1, `tauri-plugin-store`
  2.5.1, `tauri-plugin-single-instance` 2.5.5; `src-tauri/Cargo.lock` committed.
- **Design tokens:** `src/design/tokens.ts` single source → generated `src/styles/tokens.css`;
  CI `check:tokens` enforces freshness. 12-step light/dark neutrals, 9 lab accents, semantic
  vector palette + Okabe–Ito color-blind variant, 4-pt spacing, radius, 3 elevation levels +
  glass recipe (16 px blur, 140% saturate, 12% border, 72% surface / 92% opaque fallback),
  type scale 12/14/16/20/28/40, motion durations 120/200/320 ms + deep/13 spring curves.
  Contrast unit test computes WCAG luminance for all 17 token pairs × 2 themes; lowest ratio
  measured 4.53:1 (`textMuted` on `surfaceMuted` light) — all pass AA (≥4.5, large ≥3).
- **i18n + RTL:** `en.ts` source of truth (128 keys) + `fa.ts` typed `Record<TranslationKey,
  string>`, hand-authored Persian; `check:i18n` verifies 100% keys, no empty, no
  untranslated outside proper-noun allowlist, matching `{placeholder}` slots. Live `lang`/`dir`
  switching; logical CSS only enforced by `scripts/check-css-logical.mjs` (bans physical
  `left/right`); `Intl.NumberFormat` / `Intl.PluralRules`; Persian digits toggle; first-run
  language guess from OS locale; `<bdi dir="ltr">` on handles/numerics.
- **Config:** `src/config/quality.ts` exact stage-00 tier table frozen + adaptive thresholds
  and sacrifice ladder; `src/config/budgets.ts` imported by CI scripts; `src/config/app.ts`
  numeric product constants; `src/config/physics-constants.ts` all 24 deep/12 §2 constants with
  literal-assertion tests (one test per constant); V01/V02 projectile validation vectors run
  headlessly (`src/physics/projectile.ts`, 6 tests).
- **Shell UI:** full-viewport living aurora canvas region (CSS only, zero rAF; measured 0
  rAF calls over 600 ms idle), floating glass top bar (brand, Play/Learn/Build, palette
  search, language, settings, about), home with exactly 3 big glass choice cards
  (≥160×120, hover lift/focus parity, RTL mirrored arrows), honest living route shells with
  capability summary (no fake lab cards), bottom status dock, creator corner in home footer +
  About dialog (Amin, Telegram @mozrd, Rubika @angosht0), settings dialog (language, theme,
  quality, reduced motion, UI scale, Persian digits, color-blind palette), first-run language
  chooser, Ctrl+K command palette with 8 real actions only, toast stack (max 3, 4 s auto
  dismiss, pause on hover), ErrorBoundary + human error screen fa/en with copy-diagnostics
  (tested), capability gate with WebGL2 probe (throwaway context, `MAX_TEXTURE_SIZE`,
  renderer string via `WEBGL_debug_renderer_info`, explicit `WEBGL_lose_context`).
- **Persistence / platform:** `Platform` interface in `src/platform/` (only place importing
  `@tauri-apps/*`, enforced by ESLint `no-restricted-imports`; Tauri modules lazy-imported so
  web build never loads them). Versioned `settings.v1`; unknown fields ignored; corrupt JSON /
  wrong schema → defaults + toast; >64 KB → defaults + toast; write failures keep in-memory
  state + toast; first-run guess applied in memory and stored only on confirm/change. Web uses
  `localStorage` key `physia.settings.v1`; desktop uses Tauri plugin-store `settings.json` in
  app-data through the same interface. External links allowlisted to `https://t.me` and
  `https://rubika.ir` in both JS and Tauri capability scope.
- **Fonts:** self-hosted Vazirmatn (Arabic 46,308 B + Latin 34,524 B) + Inter Latin 48,368 B,
  OFL 1.1 license files committed, `font-display: swap`; font-route blocking test keeps text
  visible.
- **Tauri shell:** window 1280×800 default, min 960×600, resizable, title "Physia"; icons from
  one master art (`src-tauri/icons/source.png` 512×512, generated via Tauri CLI); single-instance
  plugin focuses existing window; thin Rust (`main.rs` + `lib.rs` + plugins only).
- **CI:** `.github/workflows/ci.yml` (docs, quality, build-web, screenshots, Tauri matrix
  ubuntu-22.04/macos-latest/windows-latest) + `release-dry-run.yml` (manual web build dry run,
  no publish); concurrency cancel-in-progress per ref; pnpm + Rust caches; artifacts uploaded
  for web build, screenshots, installers.

### Evidence — tests, budgets, performance

| Check | Measured in green run `51398651034` |
|---|---|
| Typecheck / ESLint / logical CSS / Prettier | 0 errors, 0 warnings |
| i18n completeness | 128 keys × fa+en, 0 empty, 0 untranslated outside allowlist |
| Token freshness | `tokens.css is up to date` |
| Unit tests | **158 passed / 158** across 9 files |
| Playwright screenshot + shell tests | **15 passed / 15**; 5 baselines at `maxDiffPixelRatio 0.001` (0.1%) |
| Initial JS gzip | **61.24 KB** (budget 350 KB); lazy Tauri split 1.57 KB not initial |
| Initial CSS gzip | **6.96 KB** (budget 60 KB) |
| Fonts | **126.17 KB raw** / 126.24 KB gzip (budget 300 KB) |
| FCP (4× CPU throttle, CI web build) | **308 ms** (budget 1500 ms); local 2-core run 784–828 ms |
| Interactive (4× CPU throttle, CI) | **431.1 ms** (budget 2500 ms); local 2-core run 1017–1234 ms |
| Idle rAF loops | **0** over 600 ms (test wraps `requestAnimationFrame`) |
| Canvas area | 100% of viewport at 1280×800 and 960×600, fa + en (gate ≥80%) |
| External network requests on home load | **0** (Playwright request interception) |
| Screenshot fa 960×600 @150% | no clipped top bar, no horizontal overflow, all home content above dock |

Performance notes: idle CPU ≤2% and 250 MB desktop RAM are documented budgets; headless CI
has no reliable CPU% / RAM measurement (software-rendered Chromium), so they were **not**
claimed as measured — manual weak-laptop run remains an owner item.

### Screenshots (committed baselines, reviewed)

- `tests/screenshots/baselines/home-en-light.png`
- `tests/screenshots/baselines/home-en-dark.png`
- `tests/screenshots/baselines/home-fa-light.png`
- `tests/screenshots/baselines/home-fa-dark.png`
- `tests/screenshots/baselines/home-fa-light-960x600-scale150.png`

Human review note: all five viewed after final regeneration. Light and dark aurora visible;
glass cards with accent glows; fa RTL fully mirrored (brand/nav/actions, cards, arrows,
footer); 960×600 @150% shows every home element above the dock with no top-bar clipping.

### Desktop artifacts (run `51412290733`, final head)

- Windows NSIS: `Physia_0.1.0_x64-setup.exe` — **2,533,692 bytes (2.42 MiB)** (run `51398651034`; budget ≤25 MB).
- macOS DMG: `Physia_0.1.0_x64.dmg` — **5,323,686 bytes (5.08 MiB)** (run `51412290733`; an
  earlier arm64 build `Physia_0.1.0_aarch64.dmg` = 5,233,825 bytes exists in run `51398651034`).
- Linux AppImage: `Physia_0.1.0_amd64.AppImage` — **83,307,000 bytes (79.4 MiB)**.
- Linux deb: `Physia_0.1.0_amd64.deb` — **5,199,110 bytes (4.96 MiB)**.
- Tauri job durations: Windows 2m46s; Linux 5m56s (run `51398651034`); final run `51412290733`
  Windows ~3m03s / Linux ~2m58s / macOS x64 cold build 13m03s. Hosted arm64 macOS runners
  (`macos-latest`/`macos-15`) were starved >15 min and auto-cancelled, so the macOS matrix entry
  is pinned to `macos-15-intel` (x64 DMG still runs on macOS 12+ and Apple Silicon via Rosetta);
  Rust cache is keyed per OS so later runs reuse the x64 build cache. The run `51398651034` was
  11m23s first-to-last (target <12 min); the cold x64 macOS build run was 13m04s (honest delta,
  expected to drop on warm cache). Artifact glob cleanup from `7d032e9` is active in the final
  run (Linux artifact no longer contains `linuxdeploy` helpers).
- Local `cargo check` on this headless 2-core server could not start (missing system
  `glib-2.0.pc` / GTK/WebKit dev libraries, no sudo); the three OS CI jobs compiled and bundled
  green with `cargo --locked` in CI.

### Security / capability review notes

- CSP in `src-tauri/tauri.conf.json`: `default-src 'self'; script-src 'self'; style-src 'self'
  'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self' ipc:
  http://ipc.localhost`. Exception justification: `'unsafe-inline'` for styles only because
  the shell writes the runtime `--ui-scale` CSS variable and inline SVG attributes; no remote
  scripts, fonts, images or styles; Tauri IPC needs `ipc: http://ipc.localhost`.
- Capability permissions (`src-tauri/capabilities/default.json`) and reasons:
  - `core:default` — main window lifecycle/event basics.
  - `store:default` — versioned settings store in app-data (`settings.json`).
  - `dialog:allow-open`, `dialog:allow-save` — reserved for user-owned scene files in later
    stages; not called in stage 00 and no fs plugin permission granted.
  - `opener:allow-open-url` scoped only to `https://t.me/*` and `https://rubika.ir/*` —
    creator links, also allowlisted in JS (`src/platform/external.ts`).
  - No shell, no HTTP client, no broad fs scope, no telemetry.

### Doc conflicts resolved / deviations (for supervisor review)

1. **Vector palette:** stage 00 §7.3 lists force `#E5484D`, velocity `#30A46C`, accel `#3E63DD`,
   energy `#F76B15`; deep/13 §7 lists force `#EF4444`, velocity `#22C55E`, accel `#F59E0B`,
   momentum/E/B colors. Deep/13 is the normative visual contract, so its values are used and
   `energy: #F76B15` was added from stage 00; Okabe–Ito color-blind palette defined alongside.
   Proposed correction: update stage 00 §7.3 to deep/13 values.
2. **Line heights:** stage 00 §7.3 says 1.5 fa / 1.45 en; deep/13 §8 says 1.9 fa / 1.5 en.
   Followed deep/13 (fa 1.9, en 1.5); proposed correction to stage 00 text.
3. **UI scale stops:** stage 00 §8 interface union is `0.8|0.9|1|1.1|1.25|1.5` while §7.6
   says slider 80–150% step 10%. Implemented the exact §8 union as 6 discrete slider stops
   labelled 80/90/100/110/125/150%; proposed clarify docs (adding 1.2/1.3/1.4 would extend the
   type union).
4. **Constants location:** stage 00 layout puts constants at `src/config/physics-constants.ts`;
   deep/12 §0 says `src/physics/constants.ts`. Followed stage 00 layout; deep/12 could be
   updated or a re-export added in stage 02.
5. **Extra files vs tree:** added `src/physics/projectile.ts` (master prompt requires V01
   headless validation), `src/platform/{index,types,external}.ts`, component files under
   `src/design/components/`, `LICENSE` (MIT), `tests/unit/setup.ts`, `.prettier*`,
   `eslint.config.js`. No product-scope change.
6. **Screenshot determinism:** `?screenshot=1` returns a fixed capability fixture so the
   suggested-quality readout in the dock is host-independent (local 2-core vs CI). Stage 01's
   fuller deterministic screenshot mode will reuse this convention.
7. **CI runner pins:** screenshot job on `ubuntu-24.04` (Playwright 1.53 does not install on
   GitHub's new `ubuntu-latest` 26.04); CI Node 22 (engines still ≥20); macOS Tauri job pinned to
   `macos-15-intel` because hosted arm64 `macos-latest`/`macos-15` runners were queue-starved
   past GitHub's 15-minute limit (job name differs from the literal `macos-latest` in stage 00;
   artifact is still a macOS x64 DMG). CI on Node 20 deprecation warnings from upstream actions
   (checkout/setup-node/upload-artifact/pnpm setup) is informational only.
8. **Master icon:** source master is `src-tauri/icons/source.svg` rendered to `source.png`
   (512×512), then Tauri CLI generated all platform icons; mobile/extra Windows tiles removed.

### Open owner items / honest deltas

- **Branch protection:** not changed (agent must not change repo settings). Suggested required
  checks: `docs`, `quality`, `build-web`, `screenshots`, `tauri (ubuntu-22.04)`,
  `tauri (macos-15-intel)`, `tauri (windows-latest)`.
- **Manual desktop smoke:** not run on this headless Linux server (no display/WebKitGTK dev
  libs). Web build smoke (fa↔en live RTL, light/dark theme, persistence across reload) is
  automated in Playwright; desktop installers were built in CI. Owner checklist: install
  artifact per OS, launch, switch fa↔en (RTL mirrors), switch theme, set quality, quit, reopen
  and confirm settings persisted. Unsigned dev builds noted; signing/update secrets are owner
  items for later stages.
- **Screen-reader pass:** NVDA/VoiceOver cannot run headless here. Automated checks cover
  semantic landmarks/labels, focus trap/return, Esc, keyboard slider/segmented control,
  aria-live toasts, skip link, localized canvas description, 40 px targets, visible focus ring.
  Owner script: Windows NVDA — Tab from top bar through cards, settings, About, palette;
  expect labels in active language and focus return after Esc. macOS VoiceOver — VO+Right
  through same; verify creator links announce as links/buttons. Result pending owner/AT run.
- **Old-Windows WebView2 bootstrapper** configuration (NSIS bootstrapper) is in the installer
  build; real WebView2-missing machine verification pending Windows hardware.
- **Idle CPU/RAM budgets** measured only indirectly (0 rAF loops); weak-laptop manual run pending.

## Stages 01-19

Not started. Awaiting stage 00 acceptance; next is stage 01 (renderer core) with the
deterministic screenshot convention and budgets already wired in CI.

## Stage 01 — Renderer core (Three.js WebGL2, hero demo, adaptive quality)

**Status: DONE** — pushed commits, green CI on `cdd8131` (run `51454699103`), evidence below.

- Implementation commits on `main`: `a9623dd` (stage 01 renderer core), `cdd8131` (bench gate
  field fix + README counts).
- Green CI run on `cdd8131`: https://github.com/khiyarusa/Physia/actions/runs/51454699103 —
  all jobs success: `docs`, `quality`, `build-web`, `screenshots`, `tauri (ubuntu-22.04)`,
  `tauri (windows-latest)`, `tauri (macos-15-intel)`. Run `51453276861` produced the 27-test
  numbers cited below (same commit `cdd8131` tree; its only failure was the post-test script
  field, fixed before the final run).

### What was built

- **Renderer (`src/render/`)**: Three.js 0.180.0 (pinned exact, `@types/three` 0.180.0) WebGL2
  core with `createRenderer` handle, descriptor-driven `BodyManager` diffed by id
  (add/remove/update transforms/colors), instanced LOD buckets with capacity doubling from 64,
  swap-remove slot reuse, per-instance colors, computed bounding spheres, frustum culling,
  shared geometry LOD catalog (48×32/24×16/12×8 spheres; box 3/1/1; cylinder 32/16/10; capsule
  8×16/4×8/3×5), transparent render ordering.
- **Materials / light / world**: 8 PBR material ids (`glossy/matte/metal/glass/emissive/rubber/
  wood/ice`), `MeshPhysicalMaterial` (clearcoat/transmission) on Medium+/High+, `MeshStandard`
  fallback Low/Potato, procedural 512² wood texture; procedural PMREM room (gradient dome +
  3 emissive cards + floor bounce); key directional (PCFSoftShadow, tier map sizes, bias/
  normalBias, fitted bounds), hemisphere fill, High+ accent rim light; gradient backdrop shader
  + exponential fog; per-tier floor (cheap `floor-lite` gradient+grid shader Low/Potato with
  Low shadow catcher, PBR+grid Medium, planar `Reflector` + shadow catcher + grid High/Ultra);
  Potato blob shadows; static-scene shadow update skipping + Low/sacrifice 2-frame throttle.
- **Post chain (`post.ts`)**: Potato direct ACES; Low FXAA; Medium FXAA+half-res bloom; High
  MSAA4+bloom+SSAO; Ultra adds DOF (Bokeh); OutputPass (ACES+sRGB once) + composite pass
  (vignette 0.18, grain 0.015 off in screenshot/reduced motion) + FXAA when MSAA absent;
  render targets HalfFloat Medium+ / UnsignedByte Low, disposed on every tier/sacrifice rebuild.
- **Shaders & fallback (`shader-registry.ts`)**: registry entries with tier floor/fallback;
  grid-floor, floor-lite, backdrop, composite; `WebGLRenderer.debug.onShaderError` matches
  failed source, swaps fallback material (or disables post chain), logs, calls callback; fault-
  injection test keeps scene non-black.
- **Camera rig (`camera-rig.ts`)**: pure state machine with spherical orbit, pan, exponential
  zoom (×1.12), distance 2–60 m, polar 0.05–1.52, target ±25 m, τ=90 ms frame-rate-independent
  damping (`1−e^(−dt/τ)`), 600 ms ease-in-out focus tween (150 ms reduced motion), presets
  iso/front/top, 20 s idle attract 0.05 rad/s (off reduced motion/screenshot), input cancels
  tween; pointer drag/orbit, right/shift pan, wheel/pinch zoom, keyboard arrows/+/−/1/2/3/F in
  `PlayLab`.
- **Adaptive quality (`adaptive-quality.ts`)**: pure controller with EMA α=0.05, 120-frame ring,
  p95 evaluation every 2 s after 3 s warm-up, spike ignore >250 ms, step-down after 2
  consecutive evals p95>19 ms, step-up after 5 evals p95<11 ms + 30 s cooldown, sacrifice ladder
  DPR−0.25 (floor 1.0) → SSAO off → bloom half→quarter → shadow throttle → tier down,
  one change/eval, decision ring 50, battery discharging <20% caps Auto at Low, manual override
  wins, Auto resumes current tier, never auto climbs above High.
- **Hero + benches (`scenes.ts`)**: hero demo 40 bodies (1 center + 8 + 10 + 11 + 10 rings)
  across all 8 materials, colors from lab accents, 2 spring prop tubes, deterministic scripted
  bob/spin/orbit motion explicitly labeled “Scripted visual demo — not a physics simulation”;
  2,500-body instancing bench (2,000 spheres + 500 boxes, one sphere/box pool).
- **Lab shell (`PlayLab.tsx`, lazy route)**: Three.js chunk lazy-loaded only on Play route;
  full-viewport canvas (≥80% rule), canvas aria-label + keyboard camera, drag hint fades after
  first interaction, perf pill (F + Settings toggle, fps/tier expanded p95/calls/tris),
  context-loss overlay + restore callback, quality-adjust toast with Undo (pins previous tier),
  battery polling, localized loading/error cards, shader-fallback toast.
- **Deterministic screenshot mode**: `?screenshot=hero|bench-instancing&tier=<t>&locale=<fa|en>
  &theme=<light|dark>&t=1.25&fault=shader`; fixed DPR 1, fixed camera/transforms/t, adaptive
  off, attract off, grain off, 2 warm-up frames + final frame, fonts awaited, capability
  fixture; `window.__physiaLab` test bridge exposed only in screenshot/debug/dev.
- **Diagnostics**: pure renderer diagnostics registry exposed to ErrorBoundary copy-diagnostics
  and About dialog copy button (backend, GPU string, tier/ladder, DPR, canvas size, calls/tris/
  programs/textures/geometries, p50/p95, context losses, last 10 controller decisions).
- **Tooling/CI**: `scripts/check-budgets.mjs` now enforces lazy renderer chunk ≤450 KB gzip;
  `tests/screenshots/render.spec.ts` writes bench reports; `scripts/check-render-bench.mjs`
  enforces budgets + >10% regression on deterministic drawCalls/triangles/bodyDrawCalls (CPU
  p95 gated by absolute ≤6 ms); CI screenshot job runs 27 Playwright tests + gate, timeout 20m,
  workers 1 to isolate CPU proxy.
- **New i18n keys**: 149 keys fa+en (settings perf meter, render strings, about copy-tooltip).

### Numbers (CI runs `51453276861` / final green `51454699103`)

| Check | Measured |
|---|---|
| Unit tests / files | **198 / 198** in 10 files |
| Playwright tests | **27 / 27** (15 home + 12 stage-01 render) in 1.9 min on CI |
| Home FCP / interactive (4× CPU) | 204 ms / 319 ms |
| Hero Low | 22 draw calls, 10,373 tris, 14 body calls, 13 programs, 5 textures, 12 geometries, mem est 7.86 MB |
| Hero Medium | 35 draw calls, 10,386 tris, 14 body calls, 21 programs, 16 textures, 12 geometries, mem est 25.44 MB (≤256 MB budget) |
| Hero High | 161 draw calls (≤220), 78,226 tris (≤2.5M), 14 body calls, 25 programs, 9 textures, 13 geometries, mem est 27.88 MB |
| Hero CPU p95 (SwiftShader CI) | **Low 1.7 ms** (budget ≤6), Medium 3.0 ms (<6), local contended host Low 2.5–3.5 / Medium 8.7–11.5 |
| Instancing bench | 2,500 bodies, **2 body draw calls** (≤6), 8 total calls (≤60), 342,315 tris (≤400k Low), CPU p95 **1.2 ms** (≤6) |
| Context-loss restore | **462 ms** CI (budget ≤2,000 ms); restored screenshot matches baseline; local 1.42 s quiet / up to 3.1 s under external host load |
| Leak test (20 tier switches + 5 scene rebuilds) | tier growth **−0.05%**, scene growth **−0.09%** (≤5% gate); memory estimate 25.44 → 25.41 MB |
| Bundle | initial JS 66.06 KB gzip (≤350), CSS 7.34 KB gzip (≤60), fonts 126.17 KB raw (≤300), lazy three chunk **133.94 KB gzip / 540 KB raw** (≤450 gzip, lazy=true), PlayLab chunk 20.02 KB gzip |
| Fault injection shader | fallback material used; sampled pixels non-black `[[105,32,20],[137,47,16],[88,28,18]]`; no page errors |
| Hero screenshot baselines | `hero-{low,high}-{en,fa}-{light,dark}.png` + `bench-instancing-low-en-dark.png` (9 new, 14 total with home) |

### Screenshot review note

Viewed Low/High × light/dark (en/fa spot-checked + 960×600 home untouched). Initial High light
screenshot was washed out because the light backdrop/floor exceeded bloom threshold 0.85; fixed
by darkening non-emissive light backdrop/floor colors below threshold (bloom now only on
emissive/High speculars) and regenerated light baselines. Low vs High reads as “same lab,
softer”: identical composition/colors/lighting direction; High adds clearcoat/transmission,
planar floor reflection, MSAA4, bloom, SSAO; Low retains PBR Standard shading, environment,
PCFSoft shadows, grid, colour identity. Bench baseline shows 2,500 instanced bodies with
instancing badge. Baselines generated with Playwright 1.53 headless shell (Chromium 138),
matching CI.

### Decisions / deviations

1. **Context restore path**: instead of disposing/recreating every JS material/geometry (slow on
   SwiftShader), restore lets Three re-init its GL context/property/program caches (CPU-backed
   buffers/textures/programs re-upload lazily from the same descriptors), regenerates only the
   GPU-only PMREM environment render target, resets shadow dirty flag, renders and preserves
   camera/adaptive state. Verified by restored screenshot equality + 462 ms CI restore.
2. **CPU p95 gate**: absolute ≤6 ms enforced on Hero Low CPU (1.7 ms CI) and recorded for Medium
   (3.0 ms CI) and instancing (1.2 ms CI); Medium CPU submit is ~3 ms CI, and local contended
   2-core runs can show 8–11 ms due host noise. The relative >10% regression gate runs on
   deterministic counters (drawCalls/triangles/bodyDrawCalls); CPU relative baseline is deferred
   until a stable CI baseline exists (absolute budget still gates CPU). Proposed follow-up:
   median-of-3 CPU samples in CI.
3. **Box LOD2 segments**: deep/01 lists “0” bevel segments for LOD2; Three's BoxGeometry requires
   ≥1 segment, so config uses `[3,1,1]` (LOD2 = 12-tri plain box as intended).
4. **WebGPU**: capability probe reports `navigator.gpu`; shipping renderer is WebGL2 baseline.
   Three WebGPURenderer deferred because CI SwiftShader has no WebGPU adapter and no parity
   screenshot suite could be run as evidence; identical scene graph/descriptor interface keeps
   this a backend-only future switch.
5. **Tone-mapping chain**: renderer uses ACES via OutputPass in post tiers (single pass) and
   renderer tone mapping in Potato direct path; light backdrop/floor kept under bloom threshold
   so white/glossy non-emissive surfaces do not bloom (High light fixture reviewed).
6. **Screenshot determinism/glass**: software renderer/screenshot mode uses deep/13 glass opaque
   fallback (92% surface, no backdrop-filter) to avoid SwiftShader compositing cost; real GPUs
   keep blur. Static-scene shadow pass is skipped when nothing moved (shadow map persists).
7. **Stage 00 home baselines unchanged**; render screenshots add 8 hero + bench. `?screenshot=`
   now accepts scene names as well as `1`.
8. **Screenshot runner**: Playwright `expect.timeout` 30 s, test timeouts 180–300 s, workers 1
   in CI to keep SwiftShader CPU proxy measurements isolated (CI run 1.9 min total).

### Open owner items (stage 01)

- Manual weak-laptop run with named machine specs (Auto tier chosen, sustained fps 60 s, GPU
  context-loss recovery on real GPU); CI SwiftShader numbers recorded above but do not replace it.
- Real-GPU Low vs High spot review (CI baselines reviewed on SwiftShader; pending real GPU/laptop).
- Desktop installer manual launch smoke (same as stage 00).
