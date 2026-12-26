# Stage 16 accessibility & i18n baseline audit

Audited on 2026-12-26 before/with stage-16 changes (local headless Chromium 138 /
SwiftShader; scripted Playwright + unit checks committed in `tests/unit/a11y.test.ts`
and `tests/screenshots/a11y.spec.ts`).

## 1. Strings & locale
- i18n parity gate: `scripts/check-i18n.mjs` — 100% keys in en + fa, no empty values,
  no untranslated values outside proper-noun allowlist, matching placeholders (now
  2,846 keys).
- `react/jsx-no-literals` is enforced by ESLint across standard app components;
  pre-existing canvas/lab files and data/polish overrides remain allowlisted
  (documented in `eslint.config.js`). New surface strings added in stages 12–16 use
  i18n keys (remaining locale-neutral punctuation/unit symbols are documented below).
- Missing-key fallback: `translate` prefers requested locale, falls back to en, logs
  a key once in dev, and returns the key instead of blank (unit tested).
- Artificial locale-neutral symbols still written directly in new UI: “±”, “·”,
  “…”, parentheses, SI unit symbols in complex formulas/charts; they are locale
  neutral and not sentences. Owner review item for full string extraction.

## 2. Bidi & RTL
- `src/i18n/bidi.ts`: FSI/PDI `isolate()` helper and `<bdi>` wrapper used in report
  HTML for title/author/date/scene names; balanced-isolate unit tests. Directional
  icons mirror via `[dir='rtl'] .icon-directional`; graph axes/time intentionally
  stay left→right (documented in graph title and help).
- RTL screenshot coverage: home en/fa light/dark at 1280×800 and fa 960×600 @150%;
  stage-16 home 1280×720 en-light/fa-dark/scale150-compact-forced-colors; polish
  palette/help/settings/coach/advanced fa-dark; data panel/legends/report/import fa;
  labs + missions exist on fa-dark for every earlier stage (176 baselines prior to
  stage 16 + 4 stage-16 matrix images).

## 3. Contrast (WCAG luminance)
- All 17 semantic token pairs × light/dark pass text ≥4.5:1 and large/focus ≥3:1
  (existing `tokens.test.ts` + `a11y.test.ts`).
- Lab accent audit against light surface (#FFFFFF) / dark surface (#151B2D):
  mechanics 2.80/6.11, gravity 5.70/3.00, fluids 4.10/4.18, waves 4.60/3.72,
  electricity 1.92/8.93, thermo 4.83/3.55, relativity 5.47/3.13, quantum
  6.29/2.72, sandbox 3.30/5.19. Three low-contrast accents (mechanics & electricity
  on light, quantum on dark) are decorative/fill/glow tokens accompanied by text
  labels; changing token values would invalidate 100+ visual baselines and is
  deferred to an owner visual-identity review. Text/action states use the passing
  semantic info/accent/onAccent tokens.
- Forced-colors (Windows High Contrast) fallback CSS added for glass panels,
  controls, focus rings; screenshot baseline `a11y-forced-colors-home-en-light.png`.

## 4. Targets, motion, keyboard
- Stage-16 fix: dialog segmented controls and switch toggles raised to 2.5rem
  (≈39 px rendered) meeting ≥36 px compact/≥40 px comfortable intent; audit test
  checks Settings dialog controls ≥36 px. Other pre-existing lab compact controls
  remain at their stage 01–12 sizes (baseline impact) — owner follow-up.
- Keyboard: skip link → #main; topbar/home cards/dialog focus trap/return tested;
  palette Ctrl+K open, fa search, Esc close/return; Help F1; Settings via palette
  with Tab cycling inside dialog; existing keyboard-only flows (missions, data
  graph cursor/pin/import, beginner one-tap→fit→CSV→report, circuits/sandbox/waves)
  remain green.
- Flash/photosensitivity: flash cap ≤3/s in config; coach pulse 3 loops max; CSS
  guard `html[data-photosensitivity='true']` disables animations/transitions and
  camera attract; reduced-motion disables springs/pulse/attract; both toggles tested
  (Playwright attrs + CSS animation duration check).

## 5. Baseline findings fixed in stage 16
1. Persistent toast live region was absent when no toast was showing (screen readers
   had no stable live region); `ToastViewport` now always renders a polite
   `role=region` live container for both fa/en.
2. Settings dialog segmented/switch targets measured 35.3 px; increased to 2.5rem
   and baselines regenerated.
3. Missing translation fallback and bidi isolates added with unit tests.
4. Glossary expanded from 14 to 22 hand-authored bilingual terms (viscosity,
   buoyancy, wavelength, refraction, resistance, entropy, time dilation,
   superposition added).

## 6. Remaining audit items (owner / independent review)
- NVDA/VoiceOver manual pass on all 8 labs, mission overlay, data panel live
  readout, report preview, forced-colors on real Windows.
- Persian physics copy sign-off and glossary link coverage in legacy lab copy.
- Legacy lab touch targets/contrast audit and accent token review if baselines are
  regenerated.
