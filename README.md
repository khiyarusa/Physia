# Physia

A jaw-dropping 3D physics laboratory you can touch: mechanics, gravity and orbits, fluids, waves and optics, electricity and magnetism, thermodynamics, relativity and quantum visuals, and a free sandbox builder. Real physics, honest models, cinematic WebGL graphics, optimized for weak computers, in Persian and English.

## Status

**Stage 12 (data, graphs, measurement instruments, and reports) built.** Adds a probe bus and 43-quantity registry (pure extractors across bodies, orbits, circuits, fluids, waves/optics, thermodynamics, relativity/quantum; SI units, dimension vectors, formula explanations fa/en); worker-side fixed-rate recorder on simulation time (sample periods 1/240–1 s clamped to whole solver steps, preallocated `Float64Array` ring columns, transferable chunk protocol, gap/null samples never zeroed, target-gone/threshold/flag markers, honest dropped-sample counter and sample-cap stop); floating glass graph panel (dock floating/bottom/side, collapse) with Canvas-2D time/XY plots, min/max bucket decimation with cached raster layer, nice ticks/prefix units, log scales with clipped-point count, dual-axis opt-in, error bars, gaps, markers, crosshair/pinned readout, keyboard cursor, region statistics, data-table alternative and auto text summary; analysis/fits (linear, quadratic, exponential, power, sine with parameter uncertainties, R²/RMSE/n, plain-language verdict, residuals strip and dashed extrapolation; derivative, integral, smoothing as labeled derived series); instruments (sim-time stopwatch with laps, probe-bound gauge, vector readout, energy/momentum meters, 3D-projected ruler/protractor with body pick or y=0 grid snap); CSV export/import (v1 header metadata, UTF-8/LF, gaps empty, delimiter sniffing, Persian digit/decimal normalization, column mapping with units to SI, row errors by line number), PNG graph or scene+graph export at 1×/2×/3× with background choice, printable bilingual report (title/author/date/scene summary/question/method/graph/table/fits/limits/human conclusion/creator footer, print-to-PDF via browser, no bundled PDF engine), scene v2→v3 migration with fixture, probes/graph layout persisted per lab and exported in scene files, optional recording embed with size confirmation. Honest limits labelled (fit is inline in Analysis tab rather than a modal; cold software-canvas redraw slower than GPU budget while warm redraw is within budget; sample cap uses the safe 120k default across tiers; ring-overwrite/duration auto-stop, weighted fits, peak finder, Tauri native dialogs — see `PROGRESS.md`).

Previous — **Stage 11 (missions and curriculum) built.** Adds a teacher layer over the real labs: declarative CheckExpr mission engine (parser/evaluator with units, ranges, events, counts, holds sustain timers, all/any/not; frozen grammar + quantity registry), 27 hand-authored bilingual mission files across all 7 labs (mechanics, gravity, fluids, waves/optics, electricity, thermodynamics, relativity/quantum) each with hook, law + real-world example, 2–5 steps, 3 authored hints per step, goal/observation text, reference solution stages replayed headlessly in CI, predict-then-run questions with distractor feedback and locked prediction input; 3 curriculum paths (School, University Intro, Curious Adult) with prerequisite graph validation and winding path map; local progress with stars (hint/elegance logic), attempts, best metrics, predictions, export/import merge and typed-confirmation reset, mid-mission save/resume of scene IR + step + hints; floating goal card with live progress, hint drawer, stuck-hint offer once per step, solution reference panel with apply/restore, completion stars/confetti and "what you learned" card. Honest limits labelled (reference solution applies setup rather than a translucent ghost animation, 2D/DOM path map, localStorage rather than IndexedDB/Tauri fs, 24 UI-state screenshots rather than per-mission images — see `PROGRESS.md`).

Previous — **Stage 10 (relativity & quantum visuals) built.** Adds the Relativity & Quantum lab (see `PROGRESS.md` for full stage 10 evidence and limits).

Previous — **Stage 09 (thermodynamics) built.** Adds the Thermodynamics lab (see `PROGRESS.md` for full stage 09 evidence and limits).

Previous — **Stage 08 (electricity & magnetism) built.** Adds an Electricity & Magnetism lab: modified nodal analysis circuit bench (battery/AC source, resistor, capacitor, inductor, switch, LED piecewise model, lamp thermal lag, fuse I²t blow + replace, motor/generator, ground, voltmeter, ammeter, wire resistance) with trapezoidal transients, AC substeps, floating-node gmin guard, KCL/KVL/power/energy readouts, graphs and CSV export; analytic field lab (point charges, dipoles, parallel plates, probe E/V/force, RK4 field lines, marching-squares equipotentials, vectors); Lorentz lab (Boris pusher, cyclotron/velocity selector/helix presets, measured vs analytic radius, energy drift, time-warp label, Hall sketch); induction/transformer lab (moving magnet dipole flux with analytic EMF, Lenz force, ideal/lossy transformer, DC primary zero-secondary); DC motor/generator lab (energy audit); 19 hand-authored electricity experiment files on disk + guided first light; all fa/en with RTL and 2D canvas renderer for all five modes. Honest limits labelled (2D canvas not 3D PBR, dipole flux approximation, Hall sketch, simplified LED/piecewise diode, perf budgets over target — see `PROGRESS.md`).

Previous — **Stage 07 (waves & optics) built.** Adds a Waves & Optics lab: CPU scalar 2D wave tank with absorbing sponge boundaries, barriers/slits, phase-locked or random-phase coherent sources, lock-in time-averaged intensity probe line and fringe-spacing measurement vs λL/d; 1D string solver (fixed/fixed–fixed/free, harmonics, zero-crossing frequency measurement) and eigenmode membrane nodal view; deterministic geometric-optics ray bench (analytic Snell, reflection, TIR, Fresnel split rays, Cauchy dispersion prism fan, thin-lens plane model, screen irradiance, protractor/normals, focal markers, drag-to-move lens); sound corner (Doppler pass-by with Mach guard + optional WebAudio oscillator after gesture, volume guard/mute persistence, beats, closed-tube λ/4 resonance, waveform/spectrum graph); 10 hand-authored wave/optics experiment files on disk (two pebbles, double-slit tank, single-slit barrier, standing string, lens bench, prism rainbow, total internal reflection, Doppler pass-by, beats/resonance, laser maze logic), measured-vs-analytic panels with error %, CSV export, guided first interference (≤5 steps), and 17 `wave.*`/`optics.*`/`sound.*` sandbox tools with logic hooks (`sensor.lightScreen`, `action.source`, `action.laser`, `action.shutter`). Models and limits are labelled honestly (scalar wave, geometric rays, scaled c, no Maxwell FDTD, no quantum build-up).

- Catalog experiments shipped: **10 / 128** (mechanics catalog entries); Stage 06 adds **10 hand-authored fluid lab experiment files**, Stage 07 adds **10 hand-authored wave/optics experiment files**, Stage 08 adds **19 hand-authored electricity experiment files**, Stage 09 adds **12 hand-authored thermodynamics experiment files** Stage 10 adds **14 hand-authored relativity & quantum experiment files** and Stage 11 adds **27 hand-authored mission files** on disk mapped to deep/11 FLU/WAV/ELE/THERMO/REL/QNT entries and stage scene lists (not counted as full catalog mission completion; deferred entries are listed in `PROGRESS.md`).
- Build stages complete: **13 / 20** (stages 00–12; stages 13–19 pending).
- Unit tests: **539** across 36 files; Playwright tests: **221** (166 committed screenshot baselines); **43** probe quantities; 27 hand-authored missions across 3 curriculum paths; sandbox palette **61 parts** (23 mechanics + 9 gravity + 12 fluid + 17 wave/optics/sound tools).
- Full plan: `docs/` (26 documents), stages 00–19 in `docs/stages/`, deep specs in `docs/deep/`, skills in `.opencode/skills/`.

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
