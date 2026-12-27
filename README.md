# Physia

A jaw-dropping 3D physics laboratory you can touch: mechanics, gravity and orbits, fluids, waves and optics, electricity and magnetism, thermodynamics, relativity and quantum visuals, and a free sandbox builder. Real physics, honest models, cinematic WebGL graphics, optimized for weak computers, in Persian and English.

## Status

**Stage 19 (Release 1.0) built.** Bumps version to **1.0.0** everywhere (verified by `pnpm check:version` in CI and release preflight), adds `CHANGELOG.md` and bilingual `docs/release-notes/1.0.0.md`, a tag-triggered GitHub Actions release pipeline (preflight web build + bundle budgets, Windows NSIS+MSI / macOS DMG / Linux AppImage+deb matrix, normalized `Physia-1.0.0-…` assets, `SHA256SUMS` verified twice, draft-first GitHub Release), `THIRD_PARTY_NOTICES.md`, release runbook with owner decision log/unrun clean-VM cells/rollback plan, and explicit updater design (`docs/release/updater.md` — auto-update not enabled in 1.0, manual download only). Honest state: installers are **unsigned** (no signing certificates/notarization or updater keypair provisioned; SmartScreen/Gatekeeper warnings documented fa/en with checksum verification steps); Apple Silicon and clean-VM installs remain owner items; content gaps from stage 18 (27/56 missions, 5/12 sandbox starters, 0/8 challenges, 10/128 catalog entries) are listed as known issues.

**Previous — Stage 18 (content completion — manifest & honesty gates) built.** Adds generated content manifest (`src/content/manifest.json`) computed by `scripts/content-manifest.mjs` from real files (85 lab experiments across 7 labs, 27 missions, 5 sandbox starters, 0 challenges, 22 glossary terms, mechanics catalog entries 10/128); `pnpm check:content` CI gate fails on stale manifest or README counts; README/README.fa manifest blocks generated from the script; About dialog shows manifest-true content counts and expanded library/font license attribution (React, Three.js MIT; Rapier Apache-2.0; Vazirmatn/Inter OFL); 2 new content-manifest tests + About summary test. Honest gaps recorded, not hidden: 27/56 mission floor, 5/12 sandbox starters, 0/8 challenges, 10/128 catalog entries; **no new experiment/mission content authored this pass** — remaining content waves are deferred to 1.1 and listed as known issues (see `PROGRESS.md`).

**Previous — Stage 17 (bug sweep & usability hardening) built.** Adds `docs/qa/defects.md` severity-scaled defect log (13 tracked findings, 0 open Critical/Major, 3 deferred Minors D-10–D-12); deterministic 250-case malformed-document fuzz + 80 corrupt-string fuzz + undo/redo spam + autosave rotation/corrupt recovery/newer-version tests in `tests/unit/robustness.test.ts` (6 tests); v2→v3 migration defaults missing groups/logic/wires/meta; added missing `sim.error.betaOutOfRange` fa/en key (2,846 keys parity); Playwright robustness flows for corrupt scene upload (human error, scene intact) and newer-version warning. Honest limits labelled (nightly 10/60-min importer fuzzers, logic-graph fuzzer, 30-min/8-hour soaks, forced context-loss/worker-kill chaos and manual OS/GPU matrix remain owner follow-ups — see `PROGRESS.md`).

**Previous — Stage 16 (accessibility & i18n deep) built.** Adds typed accessibility thresholds (`src/config/a11y.ts`: contrast, targets, flash cap, scale steps, announcement throttle, bidi isolates); FSI/PDI `isolate()` + `<bdi>`/`bdiHtml()` helpers with `<bdi>` wrapping of report title/author/date/scene names; `Intl.PluralRules` plural categories and localized dates with optional Jalali calendar; missing-key fallback to English/key with once-only dev warning; persistent polite toast live region; expanded hand-authored bilingual glossary from 14 to 22 terms; settings segmented/switch targets raised to 2.5 rem; forced-colors fallback CSS; 4 new accessibility baselines (fa-RTL, 150% compact, forced-colors) and regenerated settings baselines; 7 accessibility unit tests + 6 Playwright keyboard/semantics/target audits; baseline audit in `docs/qa/stage-16-baseline.md`. Honest limits labelled (manual NVDA/VoiceOver/Orca passes, legacy lab compact-control and three decorative accent-contrast reviews, pseudo-locale gate and full per-lab locale/scale/motion matrix remain owner/follow-up items — see `PROGRESS.md`).

**Previous — Stage 15 (performance hardening and weak-device QA) built.** Adds a unified typed performance budget table (frame p95/p99, solver/render/UI/recorder, draw calls, triangles, heap, particle caps, leak slope, long tasks, startup, per-lab chunk, 10% regression rule) reconciled with quality tier caps; opt-in localized performance meter overlay (fps/p95/draws/tris/tier/recorder/heap, reduced-motion aware); CI perf soak + interaction trace gate (palette open/query/close + data panel open/close under PerformanceObserver, 15 GC-forced CDP heap samples: heap peak ≤600 MB, leak slope ≤0.5 MB/min, longest long task ≤50 ms); fixed the 54 ms first-palette long task by deferring lazy mission catalog load; unit soak tests (12 probes × 36,000 samples/10 simulated minutes constant memory, 0 drops; adaptive controller oscillation/override; monotonic budget table; leak-slope R² helper). Honest limits labelled (CI GPU traces are SwiftShader software approximations; real weak-laptop checklist, 30-min nightly soak, worker-kill chaos and real-GPU effect cost traces remain owner items — see `PROGRESS.md`).

Previous — **Stage 14 (graphics overhaul) built.** Adds per-lab visual identity presets (8 labs: accent, procedural HDR environment/sky/ground/fog colors, key light color/intensity, exposure, floor tint/roughness/reflection mood, caustic/shaft tint) applied through an overhaul scene path; screen-space volumetric light shafts pass (High+, fallback material), procedural animated caustics visual model under the floor (Medium+, labeled visual-only), pooled exact-position motion trails (fixed pool, additive ribbons, cleared on scene reset), effect registry with min tier/cost class/ladder order/honesty notes and user override API, Ultra keeps 4096 shadow maps/MSAA4/DOF/full post/150k particle budget, WebGPU capability probe with WebGL2 baseline, and a deterministic `graphics-showcase` scene + 10 baselines covering all 8 lab identities at High plus Potato/High comparisons with draw-call/triangle tier assertions. Honest limits labelled (overhaul visuals opt-in via showcase/`graphics=overhaul` so earlier 176 lab baselines remain valid; WebGPU backend, TAA, PCSS-radius shadows, 3D field-line/particle pools and per-effect Settings UI not shipped in this pass — see `PROGRESS.md`).

Previous — **Stage 13 (UI polish, liveliness, motion design, and modes) built.** Adds a pure semi-implicit Euler spring motion system (gentle/snappy/playful presets with substeps, reversal continuity, reduced-motion cut and `useSpring`), lazy fa/en command palette with normalization/transliteration fuzzy search (`اصطکاک`, `friction`, `estekak`), grouped results, recent commands, shortcuts from a single registry, IME-safe Enter, Ctrl+Enter help and a live command index across labs, settings, quantities, glossary, scenes and lazy-loaded missions; searchable Help & glossary dialog (hand-authored 14-term bilingual glossary, shortcuts, quantity formula explanations) openable with `?`/F1; non-blocking persisted coach marks (Next/Skip/Dismiss, resumable from Help, never re-nag); Beginner/Advanced mode store with per-lab overrides, disclosure matrix config + wiring in labs/data panel (basic linear/quadratic fits and instruments in Beginner; full models, CSV import, advanced inspector/tools in Advanced), `M` shortcut with scene-preserving toast; attract-mode guards (dialogs, recording, missions, reduced-motion/photosensitivity/user setting), tier-gated living background, configured 45 s attract delay; extended prefs (mode, per-lab modes, density, attract, photosensitivity, onboarding) with backward-compatible parsing; compact density CSS, photosensitivity guard, token audit CI gate, UI benchmark traces (palette open/query, panel open) and 10 new baselines. Honest limits labelled (topbar stays unchanged so earlier baselines stay valid — mode lives in Settings/palette/`M`; per-lab disclosure wired for key labs rather than all controls; WebGPU parity, full effect volumetrics/caustics/Ultra and perf traces for every lab remain later stages — see `PROGRESS.md`).

Previous — **Stage 12 (data, graphs, measurement instruments, and reports) built.** Adds a probe bus and 43-quantity registry (pure extractors across bodies, orbits, circuits, fluids, waves/optics, thermodynamics, relativity/quantum; SI units, dimension vectors, formula explanations fa/en); worker-side fixed-rate recorder on simulation time (sample periods 1/240–1 s clamped to whole solver steps, preallocated `Float64Array` ring columns, transferable chunk protocol, gap/null samples never zeroed, target-gone/threshold/flag markers, honest dropped-sample counter and sample-cap stop); floating glass graph panel (dock floating/bottom/side, collapse) with Canvas-2D time/XY plots, min/max bucket decimation with cached raster layer, nice ticks/prefix units, log scales with clipped-point count, dual-axis opt-in, error bars, gaps, markers, crosshair/pinned readout, keyboard cursor, region statistics, data-table alternative and auto text summary; analysis/fits (linear, quadratic, exponential, power, sine with parameter uncertainties, R²/RMSE/n, plain-language verdict, residuals strip and dashed extrapolation; derivative, integral, smoothing as labeled derived series); instruments (sim-time stopwatch with laps, probe-bound gauge, vector readout, energy/momentum meters, 3D-projected ruler/protractor with body pick or y=0 grid snap); CSV export/import (v1 header metadata, UTF-8/LF, gaps empty, delimiter sniffing, Persian digit/decimal normalization, column mapping with units to SI, row errors by line number), PNG graph or scene+graph export at 1×/2×/3× with background choice, printable bilingual report (title/author/date/scene summary/question/method/graph/table/fits/limits/human conclusion/creator footer, print-to-PDF via browser, no bundled PDF engine), scene v2→v3 migration with fixture, probes/graph layout persisted per lab and exported in scene files, optional recording embed with size confirmation. Honest limits labelled (fit is inline in Analysis tab rather than a modal; cold software-canvas redraw slower than GPU budget while warm redraw is within budget; sample cap uses the safe 120k default across tiers; ring-overwrite/duration auto-stop, weighted fits, peak finder, Tauri native dialogs — see `PROGRESS.md`).

Previous — **Stage 11 (missions and curriculum) built.** Adds a teacher layer over the real labs: declarative CheckExpr mission engine (parser/evaluator with units, ranges, events, counts, holds sustain timers, all/any/not; frozen grammar + quantity registry), 27 hand-authored bilingual mission files across all 7 labs (mechanics, gravity, fluids, waves/optics, electricity, thermodynamics, relativity/quantum) each with hook, law + real-world example, 2–5 steps, 3 authored hints per step, goal/observation text, reference solution stages replayed headlessly in CI, predict-then-run questions with distractor feedback and locked prediction input; 3 curriculum paths (School, University Intro, Curious Adult) with prerequisite graph validation and winding path map; local progress with stars (hint/elegance logic), attempts, best metrics, predictions, export/import merge and typed-confirmation reset, mid-mission save/resume of scene IR + step + hints; floating goal card with live progress, hint drawer, stuck-hint offer once per step, solution reference panel with apply/restore, completion stars/confetti and "what you learned" card. Honest limits labelled (reference solution applies setup rather than a translucent ghost animation, 2D/DOM path map, localStorage rather than IndexedDB/Tauri fs, 24 UI-state screenshots rather than per-mission images — see `PROGRESS.md`).

Previous — **Stage 10 (relativity & quantum visuals) built.** Adds the Relativity & Quantum lab (see `PROGRESS.md` for full stage 10 evidence and limits).

Previous — **Stage 09 (thermodynamics) built.** Adds the Thermodynamics lab (see `PROGRESS.md` for full stage 09 evidence and limits).

Previous — **Stage 08 (electricity & magnetism) built.** Adds an Electricity & Magnetism lab: modified nodal analysis circuit bench (battery/AC source, resistor, capacitor, inductor, switch, LED piecewise model, lamp thermal lag, fuse I²t blow + replace, motor/generator, ground, voltmeter, ammeter, wire resistance) with trapezoidal transients, AC substeps, floating-node gmin guard, KCL/KVL/power/energy readouts, graphs and CSV export; analytic field lab (point charges, dipoles, parallel plates, probe E/V/force, RK4 field lines, marching-squares equipotentials, vectors); Lorentz lab (Boris pusher, cyclotron/velocity selector/helix presets, measured vs analytic radius, energy drift, time-warp label, Hall sketch); induction/transformer lab (moving magnet dipole flux with analytic EMF, Lenz force, ideal/lossy transformer, DC primary zero-secondary); DC motor/generator lab (energy audit); 19 hand-authored electricity experiment files on disk + guided first light; all fa/en with RTL and 2D canvas renderer for all five modes. Honest limits labelled (2D canvas not 3D PBR, dipole flux approximation, Hall sketch, simplified LED/piecewise diode, perf budgets over target — see `PROGRESS.md`).

Previous — **Stage 07 (waves & optics) built.** Adds a Waves & Optics lab: CPU scalar 2D wave tank with absorbing sponge boundaries, barriers/slits, phase-locked or random-phase coherent sources, lock-in time-averaged intensity probe line and fringe-spacing measurement vs λL/d; 1D string solver (fixed/fixed–fixed/free, harmonics, zero-crossing frequency measurement) and eigenmode membrane nodal view; deterministic geometric-optics ray bench (analytic Snell, reflection, TIR, Fresnel split rays, Cauchy dispersion prism fan, thin-lens plane model, screen irradiance, protractor/normals, focal markers, drag-to-move lens); sound corner (Doppler pass-by with Mach guard + optional WebAudio oscillator after gesture, volume guard/mute persistence, beats, closed-tube λ/4 resonance, waveform/spectrum graph); 10 hand-authored wave/optics experiment files on disk (two pebbles, double-slit tank, single-slit barrier, standing string, lens bench, prism rainbow, total internal reflection, Doppler pass-by, beats/resonance, laser maze logic), measured-vs-analytic panels with error %, CSV export, guided first interference (≤5 steps), and 17 `wave.*`/`optics.*`/`sound.*` sandbox tools with logic hooks (`sensor.lightScreen`, `action.source`, `action.laser`, `action.shutter`). Models and limits are labelled honestly (scalar wave, geometric rays, scaled c, no Maxwell FDTD, no quantum build-up).

- Catalog experiments shipped: **10 / 128** (mechanics catalog entries); Stage 06 adds **10 hand-authored fluid lab experiment files**, Stage 07 adds **10 hand-authored wave/optics experiment files**, Stage 08 adds **19 hand-authored electricity experiment files**, Stage 09 adds **12 hand-authored thermodynamics experiment files** Stage 10 adds **14 hand-authored relativity & quantum experiment files** and Stage 11 adds **27 hand-authored mission files** on disk mapped to deep/11 FLU/WAV/ELE/THERMO/REL/QNT entries and stage scene lists (not counted as full catalog mission completion; deferred entries are listed in `PROGRESS.md`).
- Build stages complete: **20 / 20** (stages 00–19; Release 1.0.0).
<!-- content-manifest:start -->
- Content manifest (generated): **95** lab experiments, **27** missions (floor 56), **8** sandbox starters (floor 12), **0** sandbox challenges (floor 8), **22** glossary terms; **82 / 128** deep/11 catalog entries shipped across labs (46 cut with reasons); meets stage-18 floors: **false** (honest gaps: mechanics.missions: 4/8, gravity.missions: 3/8, fluids.missions: 2/8, waves.missions: 3/8, electricity.missions: 6/8, thermo.missions: 4/8, rq.missions: 5/8, sandbox.starters: 8/12, sandbox.challenges: 0/8, catalog.experiments: 82/128).
<!-- content-manifest:end -->
- Unit tests: **580** across 44 files; Playwright tests: **254** (190 committed screenshot baselines); **43** probe quantities; **22** glossary terms; **13** shortcuts; 27 hand-authored missions across 3 curriculum paths; sandbox palette **61 parts** (23 mechanics + 9 gravity + 12 fluid + 17 wave/optics/sound tools).
- Full plan: `docs/` (26 documents), stages 00–19 in `docs/stages/`, deep specs in `docs/deep/`, skills in `.opencode/skills/`.

## Download & install (1.0.0)

Physia **1.0.0** ships from GitHub Releases for Windows, macOS, Linux and the web.
**Installers are unsigned** (no code-signing or notarization certificates are
provisioned): Windows SmartScreen and macOS Gatekeeper may warn on first launch.
Download only from the official Release page, verify `SHA256SUMS`, and follow the
steps below.

- **Windows:** download `Physia-1.0.0-windows-x64-setup.exe` (NSIS, per-user)
  or `Physia-1.0.0-windows-x64.msi` (per-machine MSI).
  If SmartScreen warns, choose "More info" → "Run anyway" only after the checksum
  matches.
- **macOS:** download `Physia-1.0.0-macos-x64.dmg` (Intel build in 1.0). If
  Gatekeeper blocks it, right-click the app → Open, or allow it in System Settings
  after verifying the checksum.
- **Linux:** download `Physia-1.0.0-linux-x64.AppImage` (mark executable:
  `chmod +x Physia-1.0.0-linux-x64.AppImage`) or
  `Physia-1.0.0-linux-x64.deb` (`sudo apt install ./Physia-1.0.0-linux-x64.deb`).
- **Web:** download `Physia-1.0.0-web.tar.gz` and serve `dist/` over a static
  server; a WebGL 2 capable browser is required.

### Verify the checksum (fa below)

- Windows PowerShell: `Get-FileHash .\Physia-1.0.0-windows-x64-setup.exe -Algorithm SHA256`
  (or the `.msi` file) and compare with the matching line in `SHA256SUMS`.
- macOS: `shasum -a 256 Physia-1.0.0-macos-x64.dmg`.
- Linux: `sha256sum -c SHA256SUMS` or `sha256sum Physia-1.0.0-linux-x64.AppImage`.
- Match = safe to install; mismatch = delete and re-download, then report via the
  creator corner. Full steps: `docs/release/1.0.0-runbook.md`.

### Requirements & known issues

- WebGL 2 GPU/driver (desktop uses the system webview; WebView2 on Windows).
- Window minimum 960×600 (1280×720 recommended). Exact minimum OS versions below
  Windows 10 / macOS 13 / Ubuntu 22.04 are untested and stated honestly.
- Known issues: content is **85** lab experiments, **27** missions (floor 56),
  **5** sandbox starters (floor 12), **0** challenges (floor 8), **10 / 128**
  catalog mechanics entries — remaining content waves are planned for 1.1. Three
  decorative accent colours and some legacy compact controls remain below target
  contrast/size (documented in `docs/qa/defects.md`). Apple Silicon
  build, code signing and in-app auto-update (manual download only) are not shipped
  in 1.0. Manual NVDA/VoiceOver/Orca passes and clean-VM install cells are owner
  items listed in `PROGRESS.md`.
- **Creator corner:** Amin — Telegram `@mozrd`, Rubika `@angosht0`. License MIT;
  third-party notices in `THIRD_PARTY_NOTICES.md`.

### بررسی چک‌سام (فارسی)

۱. فایل نصب و `SHA256SUMS` را از صفحهٔ رسمی GitHub Releases بارگیری کنید.
۲. در ویندوز PowerShell را در پوشهٔ بارگیری باز کنید و
`Get-FileHash .\Physia-1.0.0-windows-x64-setup.exe -Algorithm SHA256` را اجرا و با
سطر `SHA256SUMS` مقایسه کنید.
۳. در مک `shasum -a 256 Physia-1.0.0-macos-x64.dmg` و در لینوکس
`sha256sum -c SHA256SUMS`.
۴. تطابق یعنی نصب امن؛ عدم تطابق یعنی فایل را پاک کنید، دوباره بارگیری کنید و از
گوشهٔ سازنده اطلاع دهید. نصب‌کننده‌ها **امضای دیجیتال ندارند**؛ ممکن است ویندوز
(SmartScreen) یا مک (Gatekeeper) هشدار دهند. جزئیات در
`docs/release/1.0.0-runbook.md`.

## Development

Prerequisites: Node 20 LTS+, pnpm 9.15 (pinned via `packageManager`), Rust stable for the desktop shell.

```sh
pnpm install --frozen-lockfile
pnpm dev                 # web dev server
pnpm build               # typecheck + production web build (dist/)
pnpm check:budgets       # bundle + font budgets against src/config/budgets.ts
pnpm test:unit           # Vitest unit tests (headless)
pnpm exec playwright install chromium
pnpm test:screenshots    # Playwright screenshots + shell invariants (needs pnpm build)
pnpm lint                # ESLint + logical-CSS check
pnpm check:i18n          # fa/en completeness
pnpm check:tokens        # generated tokens.css freshness
pnpm tauri build         # desktop bundles (Windows/macOS/Linux)
```

Heavy builds, installers, and screenshot suites run on GitHub Actions (`.github/workflows/ci.yml`), never on the owner's weak server.

### Windows notes

Physia's Tauri shell uses Microsoft Edge WebView2. Windows 10/11 normally ship it; if launch fails on an old machine, install the latest [WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/) and reopen Physia. The NSIS installer bootstraps WebView2 when needed.

### Offline and privacy

Physia is offline-first: no account, no telemetry, no connected AI, and no remote scripts or fonts. Vazirmatn and Inter are self-hosted under `src/assets/fonts/` with their SIL OFL 1.1 license files.

License: MIT (see `LICENSE`). Bundled fonts: SIL Open Font License 1.1.

Creator: Amin — Telegram @mozrd — Rubika @angosht0
