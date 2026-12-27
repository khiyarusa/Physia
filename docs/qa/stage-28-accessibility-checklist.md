# Stage 28 — Accessibility, i18n/RTL and beginner-proof checklist

Honest split between what CI verifies automatically and what still requires a human
or owner hardware. Nothing in the manual section is claimed as passed.

## Automated (CI gates, run on every push)

| Area | Check | Evidence |
|---|---|---|
| i18n parity | `pnpm check:i18n` — 2999 keys en+fa, 0 empty, 0 untranslated outside allowlist, placeholder parity | quality job |
| Logical CSS / RTL | `pnpm lint` logical CSS gate (no physical left/right properties) | quality job |
| Contrast | `tests/unit/a11y.test.ts` — semantic pairs ≥4.5:1 text / ≥3:1 large, every lab accent ≥4.5:1 on surface in both themes | unit tests |
| Bidi | `isolate` / `bdiHtml` balanced isolate tests; report/CSV fields use `<bdi>` | `a11y.test.ts`, `data-core.test.ts` |
| Reduced motion & photosensitivity | `html[data-reduced-motion]` collapses animations/transitions; flash cap ≤3/s; test verifies coach animation duration collapses | `a11y.test.ts`, `a11y.spec.ts` |
| UI scale | fa 960×600 at 150% scale has no horizontal overflow or clipped top bar; screenshot baseline committed | `shell.spec.ts`, `a11y-home-scale150-compact-960x600-fa-light.png` |
| Keyboard | home → Learn → school path → mission → predict → hint → complete with keyboard only in **en** and **fa-RTL**; palette/help/settings focus trap + Escape; sandbox keyboard placement/arrow-nudge; lab Space/step shortcuts | `missions.spec.ts`, `a11y.spec.ts`, `sandbox.spec.ts` |
| Screen reader semantics | landmarks (banner/main/skip link), accessible names on interactive controls, polite live regions on lab readouts/chips, dialog labels/focus trap, canvas `aria-hidden` with real DOM readouts as fallback | `a11y.spec.ts` audit |
| Forced colors | forced-colors home screenshot baseline + no info by color alone (labels/icons paired) | `a11y-forced-colors-home-en-light.png` |
| Gallery alt text | built-in starter and saved-scene thumbnails carry visible-title alt text | `SandboxLab.tsx` |
| Bug ledger | zero open Critical/Major; every Major closed with evidence or explicit stage-26 honest cut | `docs/qa/v2-bug-ledger.md`, `stage28.test.ts` |
| Robustness | corrupt/future scene import, settings corruption recovery, context loss/restore, rapid lab switch + resize storm, double lab-tour heap soak, lab-tour long tasks | `robustness.spec.ts`, `render.spec.ts`, `perf.spec.ts` |
| Creator corner | Amin, Telegram `@mozrd`, Rubika `@angosht0` present in en/fa About + home footer | `stage28.test.ts`, About screenshot baselines |
| fa RTL matrix | fa/dark + fa/light screenshots for home, labs, learn, sandbox, dialogs, gallery, settings, palette (CI baselines) | `tests/screenshots/baselines/*fa*` |

## Owner / manual (not run headlessly — must not be claimed as passed)

- [ ] **NVDA** (Windows) screen-reader walkthrough: home choices, palette, Learn mission
      goal/predict/hint/completion live regions, lab readout chips, dialog focus traps.
- [ ] **VoiceOver** (macOS) walkthrough of the same surfaces, including RTL fa.
- [ ] VoiceOver/NVDA check of canvas fallback: confirm DOM readouts/chips describe the
      scene state and no canvas-only information is required to complete a mission.
- [ ] Real low-end laptop (integrated GPU, 4 GB RAM) manual frame-time feel at Low/Medium
      and battery-saver behaviour (30 fps cap + toast/undo) on a discharging battery.
- [ ] Clean-VM install smoke per OS (Windows NSIS/MSI, macOS DMG, Linux AppImage/deb),
      signing/notarization checks (certificates are owner items).
- [ ] Visual review of the fa RTL baseline matrix by a Persian reader for copy/tone
      beyond automated parity.

## Known honest deltas

- Legacy pre-stage-13 compact controls below the 40 px comfortable target remain a
  non-blocking minor item (V2-20-009); dialog and primary controls pass the target audit.
- WebGPU probe is progressive-only; shipped renderer is WebGL2 (V2-20-012).
- Screen-reader fallback is real DOM readouts/chips with `aria-hidden` canvases; a
  dedicated prose-only scene transcription per lab was not added in v2 (v3 candidate).
- Manual screen-reader passes and clean-VM installs are owner items recorded in
  PROGRESS.md; automated checks above are the only ones claimed green.
