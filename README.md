# Physia

A jaw-dropping 3D physics laboratory you can touch: mechanics, gravity and orbits, fluids, waves and optics, electricity and magnetism, thermodynamics, relativity and quantum visuals, and a free sandbox builder. Real physics, honest models, cinematic WebGL graphics, optimized for weak computers, in Persian and English.

## Status

**Release 2.0.0 (v2 mega update) — stages 20–29 complete.** Physia 2 takes the v1
laboratory and makes it tidier, cleaner, lighter, faster and more advanced:

- **Rust/WASM simulation core** (`crates/physia-core`, zero runtime dependencies,
  55.20 KB raw / 19.96 KB gzip): deterministic core, analytic solvers, N-body
  gravity hot paths, WCSPH fluid kernels and scalar 2D wave tank, with a typed
  TypeScript boundary, exact hash-parity property tests and TS fallback.
- **Honest physics depth II:** one-click model cards for 41 waves/electricity/thermo
  experiments plus per-experiment RQ cards, formula/variable links, Malus
  polarization calculator, advanced van der Waals toggle and damping control, and
  measured validation vectors in CI.
- **Content:** 95 hand-authored lab experiments, 27 bilingual missions across 3
  curriculum paths + 7 per-lab paths, 8 sandbox starters (incl. orbit-system and
  ripple-tank templates), gallery remix/search/sort, legacy/v1/v2 progress
  migration, and generated deep/11 catalog coverage (82/128 entries shipped across
  labs; 46 explicitly cut with bilingual reasons in `docs/qa/catalog-coverage.json`).
- **Design, graphics & performance:** canvas-first shell (≤12 visible controls per
  lab, canvas ≥75% with panels open), motion system, PBR/HDRI/shadows/post tiers,
  living gravity showcase, photo mode 2× export, battery-saver 30 fps cap, lab-tour
  heap soak 0 MB growth / 12.89 MB peak, zero long tasks, startup FCP 240 ms /
  interactive 306 ms at 4× CPU throttle, initial JS 196.96 KB gzip (≤200), CSS
  23.05 KB (≤30), wasm 19.96 KB gzip.
- **fa/en, RTL & accessibility:** full dictionary parity, logical CSS only,
  keyboard-only zero-knowledge beginner flow in English and Persian RTL, contrast
  tests, color-blind palettes, forced colors, UI scale 80–150%, reduced motion and
  photosensitivity guards; automated vs owner-manual checklist in
  `docs/qa/stage-28-accessibility-checklist.md`.

**Release 1.0.0** remains a historical milestone; its notes live in
`docs/release-notes/1.0.0.md` and `CHANGELOG.md`.

<!-- content-manifest:start -->
- Content manifest (generated): **95** lab experiments, **27** missions (floor 56), **8** sandbox starters (floor 12), **0** sandbox challenges (floor 8), **22** glossary terms; **82 / 128** deep/11 catalog entries shipped across labs (46 cut with reasons); meets stage-18 floors: **false** (honest gaps: mechanics.missions: 4/8, gravity.missions: 3/8, fluids.missions: 2/8, waves.missions: 3/8, electricity.missions: 6/8, thermo.missions: 4/8, rq.missions: 5/8, sandbox.starters: 8/12, sandbox.challenges: 0/8, catalog.experiments: 82/128).
<!-- content-manifest:end -->

- Automated gates: `pnpm test:unit`, `pnpm test:screenshots`, audit matrix, data/render/
  UI/perf benches, i18n/content/catalog/version/token/wasm/bundle budgets — current
  counts and CI links are recorded in `PROGRESS.md` (never hand-copied here).
- Creator corner: **Amin** — Telegram `@mozrd` — Rubika `@angosht0`.

## Download & install (2.0.0)

Physia **2.0.0** ships from GitHub Releases for Windows, macOS, Linux and the web.
**Installers are unsigned** (no code-signing or notarization certificates are
provisioned): Windows SmartScreen and macOS Gatekeeper may warn on first launch.
Download only from the official Release page, verify `SHA256SUMS`, and follow the
steps below. In the app, **About → Check releases** opens the official Releases page
(manual download; in-app auto-update is not enabled without owner signing keys).

- **Windows:** `Physia-2.0.0-windows-x64-setup.exe` (NSIS, per-user) or
  `Physia-2.0.0-windows-x64.msi` (per-machine MSI).
- **macOS:** `Physia-2.0.0-macos-x64.dmg` (Intel) and
  `Physia-2.0.0-macos-arm64.dmg` (Apple Silicon, built by the release matrix when the
  arm64 runner is available).
- **Linux:** `Physia-2.0.0-linux-x64.AppImage` (`chmod +x`) or
  `Physia-2.0.0-linux-x64.deb` (`sudo apt install ./Physia-2.0.0-linux-x64.deb`).
- **Web:** `Physia-2.0.0-web.tar.gz` — serve `dist/` over any static server
  (WebGL 2 required, fully offline after load).

### Verify the checksum (fa below)

- Windows PowerShell: `Get-FileHash .\Physia-2.0.0-windows-x64-setup.exe -Algorithm SHA256`
  and compare with `SHA256SUMS`.
- macOS: `shasum -a 256 Physia-2.0.0-macos-x64.dmg` (or `-macos-arm64.dmg`).
- Linux: `sha256sum -c SHA256SUMS` or `sha256sum Physia-2.0.0-linux-x64.AppImage`.
- Match = safe to install; mismatch = delete and re-download, then report via the
  creator corner. Full steps: `docs/release/2.0.0-runbook.md`.

### Requirements & known issues

- WebGL 2 GPU/driver (desktop uses the system webview; WebView2 on Windows).
- Window minimum 960×600 (1280×720 recommended); tuned for weak systems
  (integrated graphics / 4 GB RAM) at Low–Medium.
- Honest content state: 95 lab experiments, 27 missions (floor 56), 8 sandbox
  starters (floor 12), 0 challenges (floor 8), 82/128 deep/11 catalog entries
  shipped across labs (46 cut with reasons) — remaining waves are v3 backlog.
- Sandbox has no circuit-authoring palette (circuits live in Electricity lab);
  gallery thumbnails are deterministic local SVG previews.
- Owner items not claimed passed: code signing/notarization, signed auto-update,
  clean-VM install matrix per OS, macOS arm64 clean-machine install, real weak-laptop
  FPS, manual NVDA/VoiceOver passes. See `PROGRESS.md` and
  `docs/qa/stage-28-accessibility-checklist.md`.
- **Creator corner:** Amin — Telegram `@mozrd`, Rubika `@angosht0`. License MIT;
  third-party notices in `THIRD_PARTY_NOTICES.md`.

### بررسی چک‌سام (فارسی)

۱. نصب‌کننده و `SHA256SUMS` را از صفحهٔ رسمی GitHub Release v2.0.0 بارگیری کنید.
۲. در ویندوز PowerShell را در پوشهٔ بارگیری باز کنید و
`Get-FileHash .\Physia-2.0.0-windows-x64-setup.exe -Algorithm SHA256` را اجرا و با
`SHA256SUMS` مقایسه کنید.
۳. در مک `shasum -a 256 Physia-2.0.0-macos-x64.dmg` (یا `-macos-arm64.dmg`) و در
لینوکس `sha256sum -c SHA256SUMS`.
۴. تطابق یعنی نصب امن؛ عدم تطابق یعنی فایل را پاک و دوباره بارگیری کنید و از گوشهٔ
سازنده اطلاع دهید. نصب‌کننده‌ها امضای دیجیتال ندارند؛ ممکن است SmartScreen یا
Gatekeeper هشدار دهد. جزئیات در `docs/release/2.0.0-runbook.md`.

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
