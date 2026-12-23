# Stage 00 — Project scaffold, CI, design tokens, i18n skeleton

> Read first: `AGENTS.md`, `docs/00-vision.md`, `01-product-requirements.md`,
> `02-ux-ui.md`, `03-design-system.md`, `04-architecture.md`, `07-performance.md`,
> `21-i18n-accessibility.md`, `22-testing-qa.md`, `23-ci-release.md`.
> This stage only. No renderer scene, no physics, no lab content yet — but
> everything built here is load-bearing for stages 01–19, so shortcuts here
> become rewrites later. Thinking level: High. Small steps.

## 1. Goal

A runnable, testable, CI-green skeleton of Physia on Windows/macOS/Linux plus
a web build from the same codebase: Tauri 2 shell, React + TypeScript strict,
typed design tokens, fa/en i18n with real RTL, typed quality-tier and
performance-budget config, lint/typecheck/unit/screenshot CI, and a home
screen that already obeys the product rules (max 3 choices, canvas-first,
creator corner). A beginner opening this build sees a calm, premium,
bilingual shell — not a Vite template.

## 2. User value

- The user (Amin) can install/launch a real app and see identity, language
  switching, and layout quality before any physics exists.
- Every later stage inherits enforced guardrails (budgets, i18n completeness,
  screenshot regression) instead of retrofitting them under deadline.
- Weak-PC promise starts here: bundle and startup budgets are measured from
  commit one, so bloat is caught when it is one dependency, not fifty.

## 3. Scope

In scope:

- Monorepo-free single app repo layout (section 6), package manager pinned.
- Tauri 2 app (Windows 10/11, macOS 12+, Linux x64) + static web build.
- React 18+, TypeScript `strict` + extra flags (section 7), Vite build.
- Design-token system (color, spacing, radius, elevation, type, motion),
  light + dark themes, per-lab accent slots, vector semantic colors.
- i18n: fa (RTL) + en (LTR), externalized strings, locale number formatting,
  missing-key CI failure, Vazirmatn (fa) + Inter (en) self-hosted fonts.
- Typed config: quality tiers Potato/Low/Medium/High/Ultra, perf budgets,
  physics constants placeholder typed module (values used from stage 02).
- App shell: full-screen canvas placeholder region (≥80% viewport area),
  floating glass top bar + bottom dock skeleton, home with exactly 3 big
  choices (Play / Learn / Build), About with creator corner.
- Settings persistence (language, theme, quality override, reduced motion,
  UI scale 80–150%) via Tauri store on desktop, `localStorage` on web.
- CI: typecheck, lint, format check, unit tests, i18n completeness, bundle
  budget, screenshot suite (home fa/en × light/dark), Tauri build matrix.
- Error boundary + human error screen (fa/en) with copy-diagnostics button.
- Capability probe stub: WebGL2 presence check with friendly message
  (full renderer arrives stage 01; probe result typed and stored).

## 4. Non-goals

- No Three.js scene, no Rapier, no simulation loop (stages 01–03).
- No lab content, missions, save files, accounts, telemetry, auto-update
  signing (owner secrets later; design only in `docs/23`).
- No component-library sprawl: only components the shell needs now
  (Button, IconButton, SegmentedControl, Tooltip, Toast, Dialog, Slider
  shell). No Storybook unless it costs <30 min; screenshots are the gallery.
- No Electron, no SSR, no backend, no connected AI inside the app.

## 5. Prerequisites

- Node 20 LTS+, Rust stable (for Tauri), pnpm pinned via `packageManager`.
- GitHub repo with Actions enabled; heavy builds run there, never required
  on the user's weak server.
- Fonts: Vazirmatn + Inter, OFL-licensed, subsetted, committed under
  `src/assets/fonts/` with license files. No Google Fonts CDN (offline rule).
- No secrets needed this stage. If a step seems to need one, stop and report.

## 6. Repository layout (create exactly, justify deviations in PROGRESS.md)

```text
physia/
  src/
    app/            # shell, routing (hash-based for Tauri file protocol)
      App.tsx  routes.ts  ErrorBoundary.tsx  CapabilityGate.tsx
    design/         # tokens.ts, themes.ts, motion.ts, components/
    i18n/           # index.ts, fa.ts, en.ts, format.ts, keys.ts (generated type)
    config/         # quality.ts, budgets.ts, physics-constants.ts, app.ts
    state/          # settings store (Zustand), persistence adapter
    platform/       # tauri.ts, web.ts, capabilities.ts (single interface)
    labs/           # empty registry + types only (labs land stage 03+)
    assets/fonts/   # woff2 subsets + LICENSE files
    styles/         # reset.css, tokens.css (generated), utilities.css
  src-tauri/        # Tauri 2: Cargo.toml, tauri.conf.json, src/main.rs, icons/
  tests/
    unit/           # vitest
    screenshots/    # playwright specs + baselines/
  scripts/          # check-i18n.mjs, check-budgets.mjs, gen-tokens.mjs
  docs/  prompts/  AGENTS.md  PROGRESS.md  README.md  README.fa.md
  .github/workflows/ci.yml  release-dry-run.yml
```

Rules: `src/platform/` is the only place importing `@tauri-apps/*`; the rest
of the app calls the platform interface, so the web build never breaks.
`src/config/` is the only place numeric product constants may live.

## 7. Detailed task checklist

### 7.1 Toolchain

- [ ] `pnpm` workspace single package; `packageManager` + `engines` pinned;
      lockfile committed; `pnpm install --frozen-lockfile` works clean.
- [ ] TypeScript: `strict`, `noUncheckedIndexedAccess`,
      `exactOptionalPropertyTypes`, `noImplicitOverride`,
      `verbatimModuleSyntax`, `forceConsistentCasingInFileNames`.
- [ ] ESLint flat config + Prettier; rules: no `any` (use `unknown`),
      no magic numbers outside `src/config/` and tests (allow -1,0,1,2),
      import order, no default exports except route components.
- [ ] Vite: manual chunks (`react`, `three` placeholder split reserved),
      sourcemaps in CI artifacts only, `base: './'` for Tauri.
- [ ] Vitest + Testing Library; Playwright for screenshots (Chromium only
      in CI this stage; WebKit/Firefox added when renderer lands).

### 7.2 Tauri shell

- [ ] Tauri 2, window 1280×800 default, min 960×600, resizable, title
      "Physia", icons generated from one source PNG (512×512) via Tauri CLI.
- [ ] CSP locked: `default-src 'self'`; no remote scripts/fonts/images;
      document any exception inline in `tauri.conf.json` review note.
- [ ] Capabilities/permissions minimal: fs app-data dir only, dialog open/
      save (used later), no shell, no http. List each permission + reason
      in `docs/24-security-privacy.md` follow-up note in PROGRESS.md.
- [ ] Single-instance plugin; second launch focuses existing window.
- [ ] Rust side stays thin: no business logic in Rust this stage.

### 7.3 Design tokens (single source, generated CSS variables)

- [ ] `src/design/tokens.ts` typed `as const`; `scripts/gen-tokens.mjs`
      emits `src/styles/tokens.css`; CI fails if generated file is stale.
- [ ] Color: neutral ramp (12 steps × light/dark), lab accents for 8 labs
      (mechanics, gravity, fluids, waves, em, thermo, quantum, sandbox),
      semantic vector colors: force `#E5484D`, velocity `#30A46C`,
      acceleration `#3E63DD`, energy `#F76B15` — checked color-blind-safe
      variant palette defined alongside (Okabe–Ito based).
- [ ] Spacing scale 4-pt: 4,8,12,16,24,32,48,64. Radius: 8/12/16/24/full.
      Elevation: 3 shadow levels + glass recipe (blur 16px, saturate 140%,
      1px border at 12% alpha). Glass fallback when `backdrop-filter`
      unsupported: 92% opaque surface (weak GPU / old WebView).
- [ ] Type scale: 12/14/16/20/28/40, line-heights 1.5 fa / 1.45 en;
      Vazirmatn for fa, Inter for en, tabular numerals for readouts
      (`font-variant-numeric: tabular-nums` class `.num`).
- [ ] Motion: durations 120/200/320 ms, spring curves as cubic-beziers,
      `prefers-reduced-motion` + in-app toggle zeroes non-essential motion.
- [ ] Contrast: every text/background token pair ≥4.5:1 (≥3:1 large text),
      asserted by a unit test computing WCAG relative luminance — not eyeballed.

### 7.4 i18n + RTL

- [ ] Keys typed: `en.ts` is source of truth, `fa.ts: Record<keyof typeof en,
      string>` so a missing Persian string is a compile error, plus
      `scripts/check-i18n.mjs` catches empty/identical-to-English strings
      (allowlist for proper nouns: Physia, Amin, Telegram, Rubika).
- [ ] `dir`/`lang` on `<html>` switch live without reload; layout uses
      logical CSS properties only (`margin-inline-start`, `inset-inline-end`);
      lint rule bans physical `left/right` in component CSS.
- [ ] Numbers: `Intl.NumberFormat('fa-IR' | 'en-US')`; Persian digits are a
      user setting (default on for fa UI chrome, off for scientific readouts
      until stage 02 decides with data); decimal separator per locale.
- [ ] Pluralization via `Intl.PluralRules`; no string concatenation for
      sentences — template functions with named slots.
- [ ] Home, settings, About, error screen fully translated both ways;
      zero hard-coded UI strings (ESLint `react/jsx-no-literals` or equiv.).

### 7.5 Typed config: quality tiers + budgets

Define in `src/config/quality.ts` (consumed stage 01+, defined now so CI
and UI settings share one truth). Indicative values — tune only with
evidence recorded in PROGRESS.md:

| Tier   | DPR cap | Shadow map | Post chain            | Particles | Draw-call budget | Tri budget |
|--------|---------|------------|-----------------------|-----------|------------------|------------|
| Potato | 1.0     | off        | none                  | 2k        | 60               | 150k       |
| Low    | 1.0     | 1024       | FXAA                  | 8k        | 90               | 400k       |
| Medium | 1.5     | 2048       | FXAA + bloom          | 25k       | 150              | 1.0M       |
| High   | 2.0     | 2048       | MSAA4 + bloom + SSAO  | 60k       | 220              | 2.5M       |
| Ultra  | 2.0     | 4096       | MSAA4 + bloom+SSAO+DOF| 150k      | 320              | 5.0M       |

- [ ] `QualityTier` union type, `TIER_CONFIG: Record<QualityTier, TierConfig>`
      frozen; adaptive controller thresholds also here (stage 01 consumes).
- [ ] `src/config/budgets.ts`: startup, bundle, frame, memory budgets as
      numbers CI scripts import — one definition, no copies in YAML.

### 7.6 App shell UI

- [ ] Canvas region fills viewport; floating glass top bar (logo, lab
      switcher disabled-with-tooltip "coming in stage 03" is **not**
      acceptable copy — instead show only Play/Learn/Build + settings +
      language; disabled future features are hidden, per tidy rule).
- [ ] Home: exactly 3 large choices (Play / Learn / Build), each one line
      of plain fa/en explanation; choosing one shows an honest "first lab
      arrives next" panel only if unavoidable — prefer routing to a living
      placeholder-free shell state (animated gradient + capability summary).
      No fake lab cards, no stub screens presented as features.
- [ ] About dialog: creator corner — Amin, Telegram @mozrd, Rubika
      @angosht0 — plus version, license, offline/no-telemetry statement.
- [ ] Settings popover: language fa/en, theme light/dark/system, quality
      Auto/Potato…Ultra, reduced motion, UI scale slider 80–150% step 10%.
- [ ] Keyboard: Tab order logical in both directions, visible focus ring
      (2px accent, offset 2px), Esc closes dialogs, Ctrl+K palette shell
      listing only real actions that exist this stage.
- [ ] Toast system (max 3 stacked, auto-dismiss 4s, pause on hover).

### 7.7 Persistence + platform adapter

- [ ] `SettingsStore` (Zustand) with versioned schema `settings.v1`;
      unknown fields ignored, corrupt JSON → defaults + toast, never crash.
- [ ] Desktop: Tauri store/fs in app-data; Web: `localStorage` key
      `physia.settings.v1`. Same interface, tested with fake adapter.
- [ ] First-run language guess from OS locale (`fa*` → fa, else en),
      stored only after user confirms or changes it.

### 7.8 CI (GitHub Actions)

- [ ] `ci.yml` on push/PR: install (cache pnpm), typecheck, lint, format
      check, unit tests, i18n check, token freshness, bundle budget,
      Playwright screenshots, upload artifacts (screenshots, bundle report).
- [ ] Tauri build matrix: windows-latest, macos-latest, ubuntu-22.04;
      artifacts uploaded, not released; build time recorded in PROGRESS.md.
- [ ] Concurrency cancel-in-progress per branch; CI wall time target <12 min
      (screenshot + build jobs parallel, not serial).
- [ ] Branch protection note for owner (required checks list) in PROGRESS.md;
      agent does not change repo settings without owner approval.

## 8. Architecture / data models / interfaces

```ts
// src/config/quality.ts
export type QualityTier = 'potato' | 'low' | 'medium' | 'high' | 'ultra';
export interface TierConfig {
  readonly dprCap: number;
  readonly shadowMapSize: 0 | 1024 | 2048 | 4096;
  readonly antialias: 'none' | 'fxaa' | 'msaa2' | 'msaa4';
  readonly bloom: boolean; readonly ssao: boolean; readonly dof: boolean;
  readonly maxParticles: number; readonly maxDrawCalls: number;
  readonly maxTriangles: number; readonly anisotropy: 1 | 2 | 4 | 8 | 16;
}

// src/state/settings.ts
export interface SettingsV1 {
  readonly schema: 1;
  language: 'fa' | 'en';
  theme: 'light' | 'dark' | 'system';
  quality: 'auto' | QualityTier;
  reducedMotion: boolean;
  uiScale: 0.8 | 0.9 | 1 | 1.1 | 1.25 | 1.5;
  persianDigits: boolean;
  colorBlindPalette: boolean;
}

// src/platform/index.ts — only module that may import @tauri-apps/*
export interface Platform {
  readonly kind: 'tauri' | 'web';
  readSettings(): Promise<string | null>;
  writeSettings(json: string): Promise<void>;
  appVersion(): Promise<string>;
  openExternal(url: string): Promise<void>; // allowlist: t.me, rubika.ir
}

// src/platform/capabilities.ts
export interface Capabilities {
  webgl2: boolean; webgpu: boolean;
  maxTextureSize: number; deviceMemoryGb: number | null;
  hardwareConcurrency: number; prefersReducedMotion: boolean;
}
```

State rule from day one: React components read stores; stores never import
components; config never imports anything from `src/` except types.

## 9. Algorithms / formulas

- Contrast ratio: `L = 0.2126R + 0.7152G + 0.0722B` on linearized sRGB
  (`c_lin = c<=0.03928 ? c/12.92 : ((c+0.055)/1.055)^2.4`);
  ratio `(L1+0.05)/(L2+0.05)`. Unit test iterates all token pairs.
- Initial tier guess (used until stage 01 measurement): WebGL2 absent →
  capability screen; `deviceMemoryGb <= 2` or cores <= 2 → Low;
  integrated-GPU renderer string match (Intel UHD/Iris, Mali, Adreno 6xx)
  → Medium cap; else High. Never auto-start Ultra.
- Bundle budget math: gzip sizes summed per chunk from Vite manifest;
  fail if initial JS > 350 KB gzip (shell stage; re-baselined stage 01
  with three.js split out and lazy-loaded).

## 10. UI/UX specifics

- Canvas/shell region ≥80% of viewport area at 1280×800 and 960×600;
  asserted in Playwright by bounding-box measurement, both locales.
- Home 3 choices: cards ≥160×120 px, icon + title + one plain sentence;
  hover lift 2px + accent glow; focus state identical to hover.
- All copy plain language, no jargon; every control has tooltip sentence
  in fa and en. Errors are human sentences + one fix-it action.
- RTL: top bar mirrors, dock mirrors, icons that imply direction flip
  (back/forward), icons that don't (play triangle) do not flip.
- Lively but calm: animated aurora gradient behind home (CSS, GPU-cheap,
  paused under reduced motion / hidden tab), spring panel entrances.

## 11. Graphics specifics (this stage)

- No WebGL scene yet; the capability probe creates a throwaway WebGL2
  context, reads `MAX_TEXTURE_SIZE`, renderer string via
  `WEBGL_debug_renderer_info` (may be masked — handle null), then loses
  the context explicitly (`WEBGL_lose_context`) to avoid context limits.
- Home background is CSS/canvas-2D only, ≤2% CPU idle, no rAF when hidden.
- Favicon/app icon: one master artwork, all sizes generated, checked in.

## 12. Edge cases / failure modes

- WebView2 missing on old Windows: Tauri bootstrapper config documented;
  error text fa/en in README, not a silent failure.
- Corrupt/oversized settings JSON (>64 KB): reset to defaults + toast.
- Font load failure: system font fallback stack keeps layout (test by
  blocking font route in Playwright; no invisible-text FOIT >100 ms —
  use `font-display: swap`).
- Locale `fa` with LTR numbers inside sentences: bidi isolation
  (`<bdi>` / `unicode-bidi: isolate`) on interpolated values.
- Window at min size + UI scale 150% + fa: no clipped top bar (screenshot).
- Rapid language/theme toggling ×20: no state corruption, no listener leak
  (assert via store subscription count in unit test).
- Offline launch: zero network requests (Playwright request interception
  asserts no external URLs on home load).

## 13. Tests + numeric acceptance criteria

| Check | Criterion |
|---|---|
| Typecheck/lint/format | 0 errors, 0 warnings-as-errors bypassed |
| Unit tests | ≥25 tests: tokens contrast, i18n keys, settings migrate/corrupt, tier guess, number formatting fa/en |
| i18n completeness | 100% keys in fa+en, 0 empty, 0 untranslated outside allowlist |
| Contrast | all text pairs ≥4.5:1, large ≥3:1 |
| Bundle | initial JS ≤350 KB gzip, CSS ≤60 KB gzip, fonts ≤300 KB total |
| Startup (CI web build) | first contentful paint ≤1.5 s throttled 4× CPU; interactive ≤2.5 s |
| Screenshots | home fa/en × light/dark × 1280×800 + fa 960×600 @150% scale; diff threshold 0.1% pixels |
| Canvas area | ≥80% viewport at both test sizes, both locales |
| Tauri builds | 3 OS artifacts produced; Windows installer ≤25 MB this stage |
| Network | 0 external requests on load |

Screenshot baselines are committed; updating a baseline requires the diff
image attached to the stage PR/commit description — never blind `--update`.

## 14. Performance budgets

- Cold start to interactive home <3 s on weak laptop (2-core, integrated
  GPU, HDD-class storage emulated in CI by 4× CPU throttle + slow-4G off —
  local files, so storage/CPU only).
- Idle home: ≤2% CPU, 0 rAF loops when tab/window hidden, RAM ≤250 MB
  desktop shell. Measured and recorded, even if CI numbers are proxies.
- CI wall time <12 min; cache hit rate reported.

## 15. Accessibility / i18n

- WCAG 2.2 AA for shell: focus visible, target size ≥24×24 px (aim 40),
  labels on all icon buttons in active language, dialog focus trap + return.
- Screen-reader pass script in PROGRESS.md (NVDA/VoiceOver steps + result);
  canvas region has `role="img"` + localized description until stage 01
  gives it real controls.
- UI scale 150% + fa + min window screenshot is a release gate, not a nicety.

## 16. Risks

- Tauri/WebView differences (WebKitGTK vs WebView2 vs WKWebView) breaking
  glass blur or RTL: mitigate with opaque fallback + screenshot per OS in
  build matrix smoke test where feasible; document known diffs.
- Token/config over-engineering delaying stage 01: timebox — tokens cover
  shell needs + named slots for labs/vectors, nothing speculative beyond.
- Font subsetting dropping Persian glyphs (e.g. ZWNJ forms): subset must
  include Arabic block U+0600–06FF + presentation forms used; visual check
  string with ZWNJ, گچپژ, and Persian digits in screenshot fixture.

## 17. Definition of done + evidence required

Done only when **all** hold, recorded in `PROGRESS.md` with links/numbers:

1. Pushed commit(s) on the stage branch/main per repo convention; commit
   hash(es) listed. Agent claim alone is never evidence.
2. Green CI run URL: typecheck, lint, unit, i18n, budgets, screenshots,
   3-OS Tauri builds — all jobs green, none skipped silently.
3. Test counts (unit/screenshot), bundle sizes, startup measurement,
   installer sizes pasted as numbers, not adjectives.
4. Screenshots: home fa/en × light/dark attached/committed as baselines.
5. Manual smoke note: launched desktop build, switched fa↔en (RTL mirrors),
   theme, quality setting persists after restart.
6. Deviations from this spec listed explicitly with reasons; open owner
   items (signing secrets, branch protection) named, not faked.
