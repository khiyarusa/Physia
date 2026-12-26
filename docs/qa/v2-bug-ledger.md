# Physia v2 bug ledger

Severity: **Critical** = crash/data loss/wrong physics presented as right/security/
unrecoverable soft-lock. **Major** = blocked flow with workaround, misleading readout,
save/load failure, or a prominent owner-flagged visual defect. **Minor** = cosmetic,
wording, non-blocking glitch. A stage cannot close with open Critical/Major assigned to it.

Opened at stage 20 (2026-12-26) from the truth audit, `docs/qa/defects.md`,
release honest deltas and owner directives. Every v1 bug and every new finding has an
owner stage in 20-29 or an explicit wontfix reason.

| ID | Severity | Screen / area | Summary | Owner stage | Status |
|---|---|---|---|---|---|
| V2-20-001 | Major | all screens / release | Screenshot baselines still rendered dock text `0.1.0` after the 1.0.0 release (owner-flagged); code/config were already 1.0.0 | 20 | Fixing: version single-sourced from `package.json` via Vite define; baselines regenerated in CI; audit asserts stale version never appears |
| V2-20-002 | Major | gravity graphics showcase + gravity lab visuals | Showcase is floating mockup primitives on a flat purple grid with High-tier bloom blobs; no orbits/trails/starfield/scale; gravity lab also visually flat | 23 | Open — visual audit §8 in stage-20-audit.md |
| V2-20-003 | Major | gravity lab fa/dark 1280×800 | Top badges overlap the top bar; labels/readouts collide over the orbit view; panels crowd the canvas | 22 | Open (legibility + layout) |
| V2-20-004 | Major | 8 labs | Visible interactive controls exceed the 12 budget: mechanics 37, sandbox 53, gravity 51, fluids 40, waves 25, electricity 33, thermo 32, rq 33 (home 10, learn 11 are OK) | 22 | Baseline recorded (`docs/qa/v2-clutter-baseline.json`); declutter plans written in stage-20-audit.md §3 |
| V2-20-005 | Minor | routes / i18n / lab registry | Dead `RouteShell.tsx`, unused `i18n/keys.ts`, empty `labs/registry.ts`, 22 orphaned i18n keys | 20 | Fixed in stage 20 (dictionary 2,831 keys × fa/en; bundle −0.57 KB gzip) |
| V2-20-006 | Minor | bundle / solver lazy chunk | Rapier lazy chunk 1,645 KB gzip (with lab 1,690 KB) exceeds the stage-03 1.2 MB lazy budget; home shell unaffected | 27 | Open — honest delta documented; v2 solver ceiling frozen at 1,800 KB; stage 27 tracks/optimizes alongside Rust/WASM core |
| V2-20-007 | Major | content depth | Gaps from stage 18: missions 27/56 floor, sandbox starters 5/12, challenges 0/8, mechanics catalog 10/128 | 26 | Open — content truth audit §7 |
| V2-20-008 | Minor | lab accents / contrast | Three lab accent tokens (mechanics/electricity light, quantum dark) are below 3:1 as decorative fill/glow (always paired with labels) | 21 | Open — token rebalance with baseline review |
| V2-20-009 | Minor | legacy labs | Some pre-stage-13 compact controls below 40 px comfortable target | 22/28 | Open — declutter/restyle pass then target audit |
| V2-20-010 | Minor | snapshots (mechanics) | Full Rapier snapshot ≈1.8 KB/body; capture 2.7–3.9 ms vs 0.5 ms target; 16 MB ring holds 4.4 s / 1.8 s history at 0.1 s for 200/500 bodies | 27 | Open — compression/keyframe delta plan |
| V2-20-011 | Minor | docs/help | `grav.presetDesc.*` keys were fixed in stage 16; Help dialog content grows with glossary (covered by i18n/glossary tests) | 28 | Monitoring — glossary 22 terms, parity green |
| V2-20-012 | Minor | WebGPU | Capability probe reports WebGPU but shipped renderer is WebGL2 only | 23 | Open — progressive enhancement when CI adapter exists; identical scene graph |
| V2-20-013 | Minor | fluid SPH perf | Pure-JS WCSPH ~800 ms per 30k-particle substep on local 2-core (documented regression guard, not met target) | 24/27 | Open — Rust/WASM port target |
| V2-20-014 | Minor | physics model honesty | Several labs use 2-D canvas/reduced models labelled in UI (fluids heightfield/SPH visual shading, waves 2-D tank, gravity display-radius scaling, RQ visual models) | 24/25 | Open — deepen models where real solvers exist; keep labels honest |
| V2-20-015 | Minor | owner hardware | Clean-VM install matrix, macOS arm64 DMG, signing/notarization, real weak-laptop FPS, NVDA/VoiceOver passes unrun headless | 29 / owner | Open owner items (documented, never claimed passed) |
| V2-20-016 | Minor | installer size | Linux AppImage 89.7 MB due to WebKitGTK bundling | 27/29 | Open — ceiling frozen at 120 MB; reduce if bundling allows |
| D-01…D-14 (v1 log) | — | v1 sweep | All Critical/Major in `docs/qa/defects.md` fixed with regressions; remaining Minor D-10/11/12 map to V2-20-008/009/007 | — | Carried forward |
