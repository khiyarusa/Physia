# Physia

A jaw-dropping 3D physics laboratory you can touch: mechanics, gravity and orbits, fluids, waves and optics, electricity and magnetism, thermodynamics, relativity and quantum visuals, and a free sandbox builder. Real physics, honest models, cinematic WebGL graphics, optimized for weak computers, in Persian and English.

## Status

**Stage 02 (simulation core) built.** Stages 00–01 shell + Three.js WebGL2 renderer, plus a deterministic pure-TypeScript simulation core: versioned Scene IR with validator/canonical serialization/migrations, Web Worker with main-thread fallback, fixed timestep accumulator + interpolation, snapshot ring with rewind/branch, command stack with undo/redo, probes + canvas graph + CSV export, autosave backup rotation, and analytic projectile/spring demo labs proving the pipeline.

- Catalog experiments shipped: **0 / 128** (labs arrive from stage 03).
- Build stages complete: **3 / 20** (stages 00–02; stages 03–19 pending).
- Unit tests: **198**; Playwright tests: **27** (14 committed screenshot baselines).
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
