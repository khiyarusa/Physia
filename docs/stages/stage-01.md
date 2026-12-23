# Stage 01 — Renderer core (Three.js WebGL2, WebGPU-ready)

> Read first: `AGENTS.md`, `docs/04-architecture.md`, `05-graphics-engine.md`,
> `06-shaders-effects.md`, `07-performance.md`, `02-ux-ui.md`,
> `docs/deep/01-graphics-renderer.md` (normative detail for this stage).
> Depends on stage 00 (tokens, tier config, shell, CI screenshots).
> This stage only: no physics solver, no lab content. A beautiful, fast,
> measurable empty lab that later stages fill.

## 1. Goal

A production renderer core: Three.js WebGL2 scene driven by a typed scene
description, cinematic PBR lighting, reflective lab floor, instancing,
LOD, post-processing per quality tier, adaptive quality controller,
camera rig with inertia, deterministic screenshot mode for CI, GPU
context-loss recovery, and a hero demo scene proving "stunning on a weak
PC" with numbers — draw calls, triangles, frame time — not adjectives.

## 2. User value

- First sight of Physia must wow: glossy bodies, soft shadows, depth,
  light — while a weak laptop still holds 30+ fps on Potato/Low.
- Every lab (03+) inherits one renderer; no lab reinvents materials,
  camera, or quality scaling, so the whole app feels like one product.
- Adaptive quality means the user never opens a graphics settings maze;
  Auto just works, manual override always wins.

## 3. Scope

In scope:

- Renderer abstraction `src/render/` over Three.js: WebGL2 baseline;
  WebGPU feature-detected and reported, used only behind a flag if the
  Three.js WebGPU path passes the same screenshot suite (else deferred
  with evidence — identical scene graph either way, no forked content).
- Scene graph built from typed descriptors (not hand-wired per lab):
  bodies (sphere/box/cylinder/capsule), floor, grid, lights, environment.
- PBR materials (`MeshPhysicalMaterial` where it earns cost, else
  `MeshStandardMaterial`), HDR environment lighting (procedural PMREM
  from a generated gradient/room env — no multi-MB HDR downloads),
  ACES filmic tone mapping, sRGB output, physically correct light units.
- Soft shadows (PCFSoft), contact-shadow blob fallback on Potato,
  reflective floor (planar reflector High+, env-map gloss below).
- Instancing: `InstancedMesh` pools for repeated bodies/particles/arrows;
  merged static geometry; texture atlas for labels/icons in 3D.
- LOD: 3 levels per asset class by screen-space size with hysteresis.
- Post chain per tier: FXAA / MSAA, bloom (UnrealBloom, half-res),
  SSAO (High+), DOF focus-on-selected (Ultra, toggleable), vignette,
  subtle film grain (toggleable, off by default under reduced motion).
- Camera rig: orbit/pan/zoom inertia, focus-on-body tween, preset views
  (front/top/iso), min/max distance + polar clamp, touch pinch/drag.
- Adaptive quality controller: rolling frame-time, hysteresis, toast on
  change, persisted override, thermal/battery hint handling.
- Hero demo scene (attract mode): ~40 glossy bodies, springs visual,
  slow cinematic auto-orbit until first interaction; doubles as perf
  benchmark scene `bench/hero` and screenshot fixture.
- Deterministic screenshot mode: fixed camera/seed/tier/time, animations
  frozen at t, `?screenshot=hero&locale=fa&tier=low` URL/CLI driven.
- Perf overlay (toggle, dev + user FPS meter): fps, frame ms p50/p95,
  draw calls, triangles, programs, textures, tier, DPR.
- Context-loss + resize + visibility handling; resource disposal audit.

## 4. Non-goals

- No Rapier/physics stepping (stage 03), no simulation worker (stage 02).
  Demo motion is scripted/kinematic and labeled as such in code — never
  presented as simulated physics.
- No fluid/field/wave shaders (their labs own them; only the shader
  registration + fallback mechanism lands here).
- No model importing (glTF) until a lab needs it; primitives + procedural
  geometry only, so bundle and loading stay lean.
- No ray tracing, no WebGPU-only effects that would split visual identity.

## 5. Prerequisites

- Stage 00 merged green: tier config (`src/config/quality.ts`), tokens,
  settings store, screenshot CI harness.
- three pinned exact version; `@types/three` matched; record version and
  bundle delta in PROGRESS.md. Lazy-load renderer chunk: home shell must
  not pay three.js cost before a lab/demo opens.
- CI GPU reality: GitHub runners are software-rendered (SwiftShader);
  screenshot + draw-call/triangle assertions run there, fps claims do not.
  Frame-time budgets are validated by CPU-side instrumentation + a
  documented weak-laptop manual run, never faked from CI fps.

## 6. Detailed task checklist

### 6.1 Renderer bootstrap

- [ ] `createRenderer(canvas, opts)` returns typed handle; antialias from
      tier (MSAA via render-target samples on WebGL2, FXAA pass otherwise);
      `powerPreference: 'high-performance'` only on High/Ultra, else
      `'default'` (battery); `failIfMajorPerformanceCaveat: false` with
      Potato fallback instead of refusal.
- [ ] Color management: `renderer.outputColorSpace = SRGBColorSpace`,
      `toneMapping = ACESFilmicToneMapping`, exposure per lab preset
      (default 1.0, hero 1.1), textures flagged sRGB vs linear correctly.
- [ ] Resize via `ResizeObserver`, DPR = min(devicePixelRatio, tier cap),
      resize debounced 100 ms, render targets resized once per settle.
- [ ] Visibility: hidden tab/window → stop rAF, cancel post passes;
      visible → resume without a dt spike (clock clamped, see 9).
- [ ] Context loss: `webglcontextlost` → preventDefault, show calm
      localized "restoring graphics…" overlay; `webglcontextrestored` →
      rebuild all GPU resources from descriptors, ≤2 s, scene state kept.
      Test by forcing loss via `WEBGL_lose_context` in Playwright.

### 6.2 Scene description → scene graph

- [ ] `SceneDescriptor` (section 8) is the input; renderer diffs by id:
      add/remove/update transform/material without rebuilding the world.
- [ ] Rendering never mutates simulation/descriptor state; interpolation
      alpha is an input, transforms are written to Object3D only.
- [ ] Unit convention: 1 world unit = 1 metre; grid 1 m major / 0.1 m
      minor (fades by distance), axis colors muted, scale label in UI.
- [ ] Static merge: floor/walls/props merged per material; dynamic bodies
      individual or instanced by (geometry, material) key.

### 6.3 Materials + lighting + environment

- [ ] Material library: `glossy`, `matte`, `metal`, `glass`
      (transmission only High+, else transparent phong-approx fallback),
      `emissive`, `rubber`, `wood` (procedural canvas texture, 512²,
      generated once, shared). Each maps to PBR params in config.
- [ ] Environment: PMREM from procedural room (gradient + area-light
      cards) per lab accent; env intensity 0.55–0.9 by theme; dark theme
      env is dimmer + cooler, not just CSS-dark around a bright scene.
- [ ] Lights: 1 directional key (shadow-casting), 1 hemisphere fill,
      optional rim point (High+). No per-body lights, ever.
- [ ] Shadow camera fitted to scene bounds, texel-snapped to stop
      shimmer; bias/normalBias tuned per tier, recorded in config with
      comments; shadow updates throttled when nothing moves (autoUpdate
      off + needsUpdate on change) on Low/Potato.

### 6.4 Instancing, LOD, culling

- [ ] `InstancePool<T>`: capacity growth ×2, free-list, per-instance
      color, matrix updates batched, `instanceMatrix.needsUpdate` once
      per frame max; zero allocation in the update loop (scratch objects).
- [ ] Demo/bench: 2,000 instanced spheres in ≤4 draw calls total for
      bodies; assert via `renderer.info.render.calls`.
- [ ] LOD by projected size: >220 px full (sphere 48×32), 60–220 px mid
      (24×16), <60 px low (12×8); hysteresis band 15% to prevent popping
      oscillation; LOD switch counts exposed in perf overlay.
- [ ] Frustum culling on (default), instanced pools get computed bounding
      sphere; off-screen pools skipped whole. Occlusion culling: not in
      v1 (cost/benefit on integrated GPU) — document decision.

### 6.5 Post-processing chain

- [ ] EffectComposer with passes built per tier; rebuilding chain on tier
      change disposes old targets (GPU memory asserted stable over
      20 tier switches in test — no leak growth >5%).
- [ ] Bloom: threshold 0.85, strength 0.35 Medium / 0.5 High, radius 0.6,
      half resolution; emissive materials are the intended bloom source,
      UI never blooms (UI is DOM, outside canvas).
- [ ] SSAO High+: radius 0.4 m world-scaled, intensity 0.6, half-res;
      auto-disabled if frame p95 exceeds budget even after tier drop.
- [ ] DOF Ultra only, focus distance = selected body distance, max blur
      capped; off in screenshot mode unless fixture requests it.
- [ ] Final pass: vignette 0.18, grain 0.015 (toggle), FXAA when no MSAA.
- [ ] Shader compile failure → pass disabled + logged + toast in dev,
      basic material fallback; never a black scene (fault-injection test).

### 6.6 Camera rig

- [ ] Orbit target + spherical coords; damping factor 0.08; pan in
      screen plane (right-drag / two-finger), zoom exponential
      (×1.12 per wheel notch), distance clamp 2–60 m, polar 0.05–1.52 rad
      (never under floor), target clamp to lab bounds ±25 m.
- [ ] Focus tween 600 ms easeInOutCubic to body + framing distance from
      bounding sphere; user input cancels tween instantly.
- [ ] Presets: Iso (45°/35°), Front, Top; keys 1/2/3; attract auto-orbit
      0.05 rad/s after 20 s idle on home/demo, stops on any input,
      disabled under reduced motion.
- [ ] RTL: camera controls are spatial, not mirrored; preset labels and
      tooltips localized; drag direction identical in fa/en (tested).

### 6.7 Adaptive quality controller

- [ ] Inputs: EMA frame time (α=0.05) + p95 over rolling 120 frames;
      evaluate every 2 s, never during first 3 s (shader compile warmup)
      or during screenshot mode.
- [ ] Step down if p95 > 19 ms sustained 2 evaluations; step up only if
      p95 < 11 ms sustained 5 evaluations and ≥30 s since last change
      (hysteresis prevents oscillation); one tier per change.
- [ ] Order of sacrifice inside a tier before dropping tier: DPR −0.25
      steps → shadow update throttle → bloom resolution; document ladder.
- [ ] User override (settings) disables controller entirely; Auto resumes
      from current tier, not from a guess. Change → one calm toast fa/en:
      "Quality adjusted to keep things smooth" + Undo (pins previous tier).
- [ ] `navigator.getBattery` discharging + level <20% → cap at Low in
      Auto (where API exists; absence is fine, no error).

### 6.8 Hero demo + benchmark scenes

- [ ] `hero`: reflective floor, 40 PBR bodies (mixed materials/accents),
      soft shadows, env lighting, scripted gentle motion; used on home
      Play entry and as screenshot fixture at Low + High, fa + en.
- [ ] `bench/instancing`: 2,000 spheres + 500 boxes instanced;
      `bench/post`: hero at each tier. Bench harness reports draw calls,
      triangles, CPU frame ms (update + submit), GPU ms where
      `EXT_disjoint_timer_query_webgl2` exists (else "n/a", not invented).

## 7. Architecture / data models / interfaces

```ts
// src/render/types.ts
export interface BodyDescriptor {
  readonly id: string;
  readonly shape: 'sphere' | 'box' | 'cylinder' | 'capsule';
  readonly size: readonly [number, number, number]; // metres
  readonly materialId: MaterialId;
  readonly color: string; // sRGB hex, converted once
  readonly castShadow: boolean; readonly receiveShadow: boolean;
}
export interface Transform { // interpolated by caller (stage 02+)
  readonly position: readonly [number, number, number];
  readonly quaternion: readonly [number, number, number, number];
}
export interface RendererHandle {
  setScene(d: SceneDescriptor): void;
  setTransforms(t: ReadonlyMap<string, Transform>): void;
  setTier(t: QualityTier): void;
  focusOn(id: string): void;
  screenshot(opts: ScreenshotOpts): Promise<Blob>; // PNG, deterministic
  stats(): RenderStats; // calls, tris, programs, textures, frameMsP95
  dispose(): void;
}
export interface RenderStats {
  drawCalls: number; triangles: number; programs: number;
  textures: number; geometries: number; dpr: number;
  frameMsP50: number; frameMsP95: number; tier: QualityTier;
}
```

Ownership: descriptors are immutable inputs; pools/geometries/materials
are renderer-owned and disposed by id refcount; React never touches
Three.js objects directly — only through `RendererHandle`.

## 8. Algorithms / formulas

- Frame EMA: `ema += 0.05 * (frameMs - ema)`; p95 from ring buffer sort
  every evaluation (120 elements, trivial cost, no per-frame sort).
- LOD projected size: `px = (radius * viewportHeightPx) /
  (2 * dist * tan(fov/2))`; thresholds in 6.4 with 15% hysteresis.
- Camera damping: `current += (target - current) * (1 - exp(-dt / τ))`,
  τ = 90 ms — frame-rate independent (unlike fixed lerp factor).
- Shadow texel snap: shadow camera origin snapped to texel grid
  `texel = frustumWidth / mapSize` in light space.
- Screenshot determinism: fixed seed RNG (mulberry32), fixed clock
  t = 1.25 s, animations sampled analytically, DPR forced 1, tier forced,
  font loading awaited (`document.fonts.ready`), 2 warmup frames rendered
  before capture so PMREM/shader compile never races the shot.

## 9. UI/UX specifics

- Canvas ≥80% viewport; floating glass panels from stage 00 now overlay a
  living scene; panels never resize the canvas (overlay, not layout).
- Perf/FPS meter: small glass pill, bottom-inline-end, toggle in settings
  + key `F`; shows fps + tier; expanded view shows p95/calls/tris.
- Quality toast + settings segmented control share one store; changing
  quality mid-scene never resets camera or scene (asserted in test).
- First-interaction hint ("Drag to look around / بکش تا بچرخی") fades after
  first successful orbit; never blocks input; localized.

## 10. Graphics specifics

- Hero scene must pass a human bar: screenshots at Low and High reviewed
  side by side; Low may lose bloom/SSAO/reflection but must keep PBR
  shading, shadows-or-contact-blobs, env light, and color identity —
  "same lab, softer", never "different, crude lab".
- Floor: subtle radial gradient + grid fade + reflection; grid lines
  anti-aliased via shader `fwidth`, no moiré at grazing angles.
- Trails/arrows groundwork: instanced arrow pool + ribbon trail class
  with fixed max points (256/body) — built and unit-tested here, used
  by mechanics stage 03. Colors from stage-00 vector tokens.

## 11. Edge cases / failure modes

- No WebGL2 → capability screen (stage 00) with fa/en explanation +
  what to try (update driver/browser); no crash, no blank canvas.
- GPU context loss mid-demo → overlay + rebuild ≤2 s, camera preserved.
- Window resized to 320 px wide / DPR changes moving across monitors →
  renderer resizes, UI collapses panels, no NaN aspect.
- Tier switch spam (10× in 2 s) → debounced, final tier applied, GPU
  memory stable, no orphaned render targets.
- Extremely long frame (tab switch, debugger pause): dt clamped to
  100 ms for camera/demo; adaptive controller ignores frames >250 ms.
- Memory: dispose on lab exit frees geometries/textures/programs;
  `renderer.info.memory` returns to baseline ±2 in leak test.

## 12. Tests + numeric acceptance criteria

| Check | Criterion |
|---|---|
| Hero draw calls | ≤80 Medium, ≤60 Low/Potato (incl. shadow pass) |
| Hero triangles | ≤600k Medium, ≤250k Low |
| Instancing bench | 2,500 bodies in ≤6 body draw calls |
| CPU frame (update+submit, CI) | p95 ≤6 ms hero scene (SwiftShader CPU proxy) |
| Adaptive controller unit tests | ≥12 cases: step down/up, hysteresis, override, warmup, battery cap, spike ignore |
| LOD/camera math unit tests | ≥15 cases incl. clamp, damping frame-rate independence (±1% at 30 vs 120 Hz) |
| Screenshots | hero Low/High × fa/en × light/dark (8) + instancing bench; diff ≤0.1% |
| Context-loss test | forced loss → restored scene screenshot matches baseline |
| Leak test | 20 tier switches + 5 scene rebuilds: GPU memory growth ≤5% |
| Bundle | three chunk lazy; shell initial JS still ≤350 KB gzip; renderer chunk ≤450 KB gzip |

Manual weak-laptop evidence (recorded, machine specs named): hero at
Auto ≥30 fps sustained 60 s, tier chosen by controller reported.

## 13. Performance budgets

Frame 16.6 ms at Medium on integrated graphics: sim (later) 4 ms,
render CPU submit ≤4 ms, post ≤4 ms GPU, UI ≤2 ms, headroom ≥2.6 ms.
Potato floor 30 fps (33.3 ms) with DPR 1, no post, blob shadows.
Zero per-frame allocations in render loop: verified by allocation
profiling note + code rule (scratch vectors/quaternions module-level).
Startup: renderer chunk loads on first lab/demo entry ≤800 ms on weak
laptop from local disk; home remains interactive during load (skeleton
shimmer over canvas region, localized).

## 14. Accessibility / i18n

- Canvas has localized `aria-label` describing scene + controls; camera
  fully keyboard-operable (arrows orbit, +/- zoom, 1/2/3 presets,
  F meter) with focus ring on canvas container.
- Reduced motion: no auto-orbit, no grain, camera damping τ halved
  (snappier, less drift), focus tween becomes 150 ms fade-cut.
- Photosensitivity: no flashing effects; bloom strength capped; any
  future strobe-like effect requires calm-mode gate (docs/06).
- All new strings fa+en, i18n CI from stage 00 stays green.

## 15. Risks

- Three.js WebGPU path immaturity splitting effort: timebox a spike
  (≤0.5 day); ship WebGL2 if screenshot parity fails, record evidence.
- SwiftShader CI screenshots differing from real GPU (shadow filtering,
  bloom): baselines are CI-truth; manual real-GPU screenshots attached
  for human review, thresholds not loosened to hide real regressions.
- Post chain cost on integrated GPUs underestimated: per-pass GPU timing
  where available; sacrifice ladder (6.7) is implemented, not promised.

## 16. Definition of done + evidence required

1. Pushed commit hash(es) in `PROGRESS.md`; green CI run URL with unit,
   screenshot (8 hero + bench), budget, and build jobs all passing.
2. Numbers table: hero/bench draw calls, triangles, CPU p95, bundle
   chunk sizes, leak-test memory before/after.
3. Screenshots Low vs High, fa vs en, light vs dark — committed baselines
   plus human review note that Low still looks premium.
4. Weak-laptop manual run: machine specs, Auto tier chosen, sustained
   fps over 60 s, context-loss recovery observed.
5. Deviations (e.g. WebGPU deferred) with evidence and follow-up stage.
