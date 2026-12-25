# Physia

A jaw-dropping 3D physics laboratory you can touch: mechanics, gravity and orbits, fluids, waves and optics, electricity and magnetism, thermodynamics, relativity and quantum visuals, and a free sandbox builder. Real physics, honest models, cinematic WebGL graphics, optimized for weak computers, in Persian and English.

## Status

**Stage 10 (relativity & quantum visuals) built.** Adds a Relativity & Quantum lab with 14 hand-authored bilingual experiments: light clock / time dilation, length in both frames, velocity addition (light stays c), twin journey with analytic Minkowski diagram and simultaneity sweep, Doppler spectrum strip, energy cost of speed (KE curve, 1 g = mc² bookkeeping), double-slit single-particle buildup sampled from the computed intensity, which-path detector toggle (V² + D² ≤ 1), particle-in-a-box levels/nodes/two-state sloshing, rectangular-barrier tunneling with exact + thick-barrier transmission and STM sensitivity, hydrogen orbital clouds (rejection-sampled |ψ|², radial P(r) with peak/mean markers, analytic slice heatmap, Advanced phase color), Balmer lines, photoelectric threshold, and Gaussian uncertainty squeeze. Every screen carries Computed / Sampled / Schematic labels, a model card (shows / does not show / formula / scale / try this), exact formulas and fa/en RTL UI with numeric+slider controls, Minkowski canvas + SVG readout, CSV export and 3 hints per experiment. Honest limits labelled (2D canvas renderer not 3D PBR, orbital cloud max 30k sampled points, 90% surface mesh not built — see `PROGRESS.md`).

Previous — **Stage 09 (thermodynamics) built.** Adds the Thermodynamics lab (see `PROGRESS.md` for full stage 09 evidence and limits).

Previous — **Stage 08 (electricity & magnetism) built.** Adds an Electricity & Magnetism lab: modified nodal analysis circuit bench (battery/AC source, resistor, capacitor, inductor, switch, LED piecewise model, lamp thermal lag, fuse I²t blow + replace, motor/generator, ground, voltmeter, ammeter, wire resistance) with trapezoidal transients, AC substeps, floating-node gmin guard, KCL/KVL/power/energy readouts, graphs and CSV export; analytic field lab (point charges, dipoles, parallel plates, probe E/V/force, RK4 field lines, marching-squares equipotentials, vectors); Lorentz lab (Boris pusher, cyclotron/velocity selector/helix presets, measured vs analytic radius, energy drift, time-warp label, Hall sketch); induction/transformer lab (moving magnet dipole flux with analytic EMF, Lenz force, ideal/lossy transformer, DC primary zero-secondary); DC motor/generator lab (energy audit); 19 hand-authored electricity experiment files on disk + guided first light; all fa/en with RTL and 2D canvas renderer for all five modes. Honest limits labelled (2D canvas not 3D PBR, dipole flux approximation, Hall sketch, simplified LED/piecewise diode, perf budgets over target — see `PROGRESS.md`).

Previous — **Stage 07 (waves & optics) built.** Adds a Waves & Optics lab: CPU scalar 2D wave tank with absorbing sponge boundaries, barriers/slits, phase-locked or random-phase coherent sources, lock-in time-averaged intensity probe line and fringe-spacing measurement vs λL/d; 1D string solver (fixed/fixed–fixed/free, harmonics, zero-crossing frequency measurement) and eigenmode membrane nodal view; deterministic geometric-optics ray bench (analytic Snell, reflection, TIR, Fresnel split rays, Cauchy dispersion prism fan, thin-lens plane model, screen irradiance, protractor/normals, focal markers, drag-to-move lens); sound corner (Doppler pass-by with Mach guard + optional WebAudio oscillator after gesture, volume guard/mute persistence, beats, closed-tube λ/4 resonance, waveform/spectrum graph); 10 hand-authored wave/optics experiment files on disk (two pebbles, double-slit tank, single-slit barrier, standing string, lens bench, prism rainbow, total internal reflection, Doppler pass-by, beats/resonance, laser maze logic), measured-vs-analytic panels with error %, CSV export, guided first interference (≤5 steps), and 17 `wave.*`/`optics.*`/`sound.*` sandbox tools with logic hooks (`sensor.lightScreen`, `action.source`, `action.laser`, `action.shutter`). Models and limits are labelled honestly (scalar wave, geometric rays, scaled c, no Maxwell FDTD, no quantum build-up).

- Catalog experiments shipped: **10 / 128** (mechanics catalog entries); Stage 06 adds **10 hand-authored fluid lab experiment files**, Stage 07 adds **10 hand-authored wave/optics experiment files**, Stage 08 adds **19 hand-authored electricity experiment files**, Stage 09 adds **12 hand-authored thermodynamics experiment files** and Stage 10 adds **14 hand-authored relativity & quantum experiment files** on disk mapped to deep/11 FLU/WAV/ELE/THERMO/REL/QNT entries and stage scene lists (not counted as full catalog mission completion; deferred entries are listed in `PROGRESS.md`).
- Build stages complete: **11 / 20** (stages 00–10; stages 11–19 pending).
- Unit tests: **500**; Playwright tests: **173** (128 committed screenshot baselines); sandbox palette **61 parts** (23 mechanics + 9 gravity + 12 fluid + 17 wave/optics/sound tools).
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
