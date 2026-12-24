# Physia

A jaw-dropping 3D physics laboratory you can touch: mechanics, gravity and orbits, fluids, waves and optics, electricity and magnetism, thermodynamics, relativity and quantum visuals, and a free sandbox builder. Real physics, honest models, cinematic WebGL graphics, optimized for weak computers, in Persian and English.

## Status

**Stage 06 (fluids) built.** Adds a Fluids lab with two honest solvers and reduced 1D benchmarks: a worker WCSPH vertical-slice solver (Wendland C2 density summation, Tait EOS, artificial/Morris viscosity, XSPH numerical smoothing, gradient correction, static boundary particles + two-way coupled rigid boxes with impulse clamp, CFL substepping, seeded emitters/drains/pumps/stirrers/rain/dye/wave-maker, recycling and snapshot determinism), a heightfield shallow-water/wave pool (5-point explicit update, sponge/reflective boundaries, wave paddle, rain, spring-damper Archimedean floats), and labelled 1D Venturi + radial laminar-pipe (Poiseuille/Re) reduced models; 10 hand-authored fluid experiment files on disk (float-or-sink prediction flow, pressure vs depth, Archimedes overflow, Bernoulli Venturi, Torricelli jet, communicating vessels, wave pool, laminar vs turbulent, dam break, sandbox sensor+pump logic), switchable realistic/particles/pressure/velocity/dye views with labelled colour scales and colour-blind map, draggable kernel pressure probe, flow section, pinned probes, graphs and CSV, model-vs-real inspector, guided first pour (≤5 steps), and 12 `fluid.*` sandbox tools with logic actions (`sensor.fluidLevel`, `action.pump`, `action.drain`, `action.emitter`).

- Catalog experiments shipped: **10 / 128** (mechanics catalog entries); Stage 06 adds **10 hand-authored fluid lab experiment files** on disk mapped to deep/11 FLU-01/03/05/06/10/15 and Stage 06 §8.2 (not counted as 16/16 FLU catalog missions; deferred FLU entries listed in `PROGRESS.md`).
- Build stages complete: **7 / 20** (stages 00–06; stages 07–19 pending).
- Unit tests: **357**; Playwright tests: **96** (72 committed screenshot baselines); sandbox palette now **44 parts** (23 mechanics + 9 gravity + 12 fluid tools).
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
