# Physia

A jaw-dropping 3D physics laboratory you can touch: mechanics, gravity and orbits, fluids, waves and optics, electricity and magnetism, thermodynamics, relativity and quantum visuals, and a free sandbox builder. Real physics, honest models, cinematic WebGL graphics, optimized for weak computers, in Persian and English.

## Status

**Stage 05 (gravity & orbits) built.** Adds a real Newtonian N-body gravity lab: direct O(N²) and Barnes–Hut θ=0.7 octree (auto-switch at N=512, quadrupole accuracy term), leapfrog KDK and Yoshida-4 integrators, adaptive close-approach substepping with visible accuracy chip, merges/bounces conserving mass and momentum with ΔKE heat readout, live orbit editor with integrated prediction and Kepler readouts, 10 sourced gravity preset files on disk (Earth–Moon, inner/full solar, binary stars, figure-8, 2×5,000-star galaxy collision, Hohmann LEO→GEO mission, Lagrange playground, escape velocity, apple drop), spacetime grid + lensing visual models (labelled, not GR), trails/barycentre/reference frames, probes + CSV, guided first orbit, and 9 `grav.*` tools registered into the sandbox palette with documented mixed-scene limits.

- Catalog experiments shipped: **10 / 128** (mechanics experiments; later labs arrive in stages 06–19).
- Build stages complete: **6 / 20** (stages 00–05; stages 06–19 pending).
- Unit tests: **332**; Playwright tests: **81** (60 committed screenshot baselines); sandbox palette now **32 parts** (23 mechanics + 9 gravity tools).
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
