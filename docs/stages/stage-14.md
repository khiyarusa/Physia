# Stage 14 — Graphics overhaul: HDR, volumetrics, caustics, trails, Ultra

> Read first: `AGENTS.md`, `docs/05-graphics-engine.md`,
> `docs/06-shaders-effects.md`, `docs/03-design-system.md`,
> `docs/07-performance.md`, `docs/21-i18n-accessibility.md`,
> `docs/22-testing-qa.md`, and
> `docs/deep/08-performance-graphics-overhaul.md` (authoritative here).
> This stage only. Stage 15 hardens performance afterwards; this stage
> must still respect every budget below — beauty that melts a weak laptop
> is a defect, not a feature. Thinking level: High. Small steps. Done
> only with pushed commit + green CI + `PROGRESS.md` evidence
> (screenshots + FPS traces, not adjectives).

## 1. Goal

Make Physia jaw-dropping: HDR-lit PBR scenes with soft shadows, bloom,
SSAO, reflective lab floors, volumetric light, water caustics, glowing
trails and field lines, per-lab color identity, and a genuine Ultra tier —
while Potato still holds 30 fps on an HD 4000-class iGPU and simulation
accuracy never degrades for looks.

Success sentence: the hero scene of each lab, screenshotted at High,
looks like a premium product render; the same scene at Potato is still
clean, readable, and smooth — and a side-by-side in `PROGRESS.md` proves
both, with frame traces attached.

## 2. Scope

- Renderer finalization: WebGL2 baseline (Three.js), WebGPU progressive
  enhancement behind feature detection, identical scene graph both paths.
- Lighting: HDR environment presets per lab, image-based lighting (IBL),
  key/fill/rim rig, soft shadows (PCF/PCSS by tier), contact shadows.
- Materials: PBR library (metal, glass, rubber, wood, ice, liquid,
  emissive), clearcoat where earned, anisotropy on brushed metal (High+).
- Post chain per tier: ACES tone mapping, bloom, SSAO/GTAO, FXAA/MSAA/
  TAA-by-tier, depth of field on selected body (High+), vignette,
  subtle film grain (toggleable, off by default in beginner mode).
- Volumetrics: god-ray style light shafts (High+), fog tuned per lab,
  laser/beam glow, charge/heat emissive shaders (docs/06).
- Water/fluid visuals: refraction, caustics (projected texture/shader),
  foam hints, surface normal detail — labeled as visual model.
- Trails/ribbons: fading motion trails, orbit paths, field lines,
  streamline integration visuals, collision flash + shockwave rings.
- Per-lab color identity: accent, environment, floor tint, fog color —
  coherent system, not eight random rainbows.
- Ultra tier: higher shadow maps, MSAA 4×/TAA, full post, volumetrics,
  caustics, denser particles — only where measured headroom exists.
- Deterministic screenshot mode upgrade: fixed camera/seed/tier/time,
  used by the visual regression suite for every lab × tier.

## 3. Non-goals

- No ray tracing/path tracing; no claim of it anywhere in UI or docs.
- No new physics; visuals read simulation state, never feed back into it
  (except documented visual-only aids like trails).
- No photoreal human characters, no asset-store dump; procedural +
  small curated textures only, licenses recorded.
- No effect that strobes, flashes >3/s, or hides the physics it decorates.
- No WebGPU-only feature that makes WebGL2 look broken; graceful ladder.

## 4. Prerequisites (verify, do not assume)

- Stages 00–13 merged, CI green; adaptive quality controller + tiers exist.
- Instancing, LOD, merged static geometry, texture atlases in place.
- Shader compile-failure fallback (basic material + log) already works;
  this stage extends it to every new shader.
- Screenshot CI harness exists; this stage expands its matrix.
- Typed config holds tier parameters; new knobs go there, not in shaders
  as magic constants (uniforms are fed from config).

## 5. Detailed tasks (in order, each a small commit)

### 5.1 Renderer and color pipeline
1. Linear workflow end-to-end: sRGB textures flagged, renderer output
   sRGB, ACES filmic tone mapping, exposure per lab preset (config).
2. WebGPU path: feature-detect adapter + required features; fall back to
   WebGL2 silently with one info toast; parity screenshot pair in CI
   where runner supports it, else documented manual evidence.
3. Render-target management: pooled targets, resize handling without
   leak (create/dispose counts asserted in dev), half-float where needed
   for HDR bloom, byte fallback with reduced bloom quality.

### 5.2 Lighting and shadows
4. HDR environment presets per lab (procedural gradient + softbox rig
   baked to PMREM at load; no multi-MB HDR downloads — bundle budget).
5. Shadow system: single directional key light shadow camera fitted to
   scene bounds, PCF soft at Medium, PCSS-ish radius at High/Ultra,
   contact-shadow blob/AO decal under bodies at Low/Potato.
6. Reflective lab floor: planar reflection at High/Ultra, env-map +
   roughness fake at Medium, matte at Low/Potato; reflection resolution
   scaled by tier, updated at half rate when camera is still.

### 5.3 Materials library
7. PBR presets with physical parameters (metalness/roughness/IOR where
   relevant) tied to physics material presets so look and behavior agree
   (ice looks slippery because it is, in the solver too).
8. Glass: transmission at High/Ultra, transparent phong-ish fallback
   below; thickness tint; never sorting-artifact soup (render order rules).
9. Emissive/heat/charge shaders: temperature ramp (documented scale),
   charge glow polarity colors from semantic palette, intensity sliders.

### 5.4 Post-processing chain
10. Order: scene HDR → SSAO/GTAO → bloom (dual-Kawase) → volumetrics
    composite → DoF (High+) → tone map → AA (FXAA/TAA resolve) →
    vignette/grain. Each pass tier-gated and individually toggleable
    in Advanced settings with plain-language explanation.
11. Bloom threshold/knee tuned so only emissive/laser/spark highlights
    bloom; UI is composited after post and never blooms.
12. TAA (High/Ultra, WebGL2/WebGPU where stable): jitter + history
    rejection on camera cut/lab switch; ghosting test scene in suite.

### 5.5 Volumetrics, caustics, atmosphere
13. Light shafts: screen-space radial blur from key light position
    (cheap, tier-gated) with occlusion mask; intensity per lab preset.
14. Caustics: animated procedural caustic texture projected under fluid
    surfaces, scale/speed from fluid parameters, labeled visual-only.
15. Fog: exponential height fog per lab, density capped so distant
    bodies stay readable; fog color = environment horizon color.

### 5.6 Trails, fields, particles
16. Trails: ribbon geometry from ring-buffer history per body (pooled),
    width/alpha taper, color = velocity semantic color or lab accent,
    length in seconds configurable, cleared on reset/teleport.
17. Field lines: streamline integration (RK2) from seed points, line
    segments pooled, arrowheads instanced; recompute only when field
    sources move beyond epsilon (dirty flag), never every frame blindly.
18. Particles: instanced quads/points for sparks, dust, splash, steam;
    counts per tier (§14), spawn rate ∝ impact energy, pooled, no alloc.
19. Collision flash/shockwave: expanding ring + point light pulse from a
    small light pool (≤4 dynamic lights), photosensitivity-safe amplitude.

### 5.7 Per-lab identity and hero scenes
20. Identity table §10 implemented as presets; hero scene per lab tuned
    and screenshotted; attract mode (stage 13) uses hero framing.
21. Scale aids (grid/ruler/trails) styled per identity but never distort
    simulated scale; scale label always available.

### 5.8 Quality ladder wiring
22. Every effect declares min tier + cost class in a registry; adaptive
    controller steps effects down in documented order (§11) before
    resolution scale drops below 0.75.
23. User override per effect in Advanced; override wins over adaptive,
    persisted, with "reset to auto" command.

## 6. Architecture

```text
scene IR ──▶ scene graph builder ──▶ Three.js graph (shared WebGL2/WebGPU)
sim state ─▶ transform/particle/trail updaters (pooled, no alloc)
tier config + effect registry ──▶ pass graph (which passes, what res)
environment presets ──▶ PMREM cache ──▶ IBL + background + fog colors
screenshot mode ──▶ fixed camera/seed/time ──▶ CI visual suite
```

Rules:
- Rendering never mutates simulation; updaters read snapshots.
- Pass graph is data (registry), so tier changes rebuild passes without
  code branches scattered through materials.
- Every shader has a fallback material and a compile test in CI.
- Textures: atlas + KTX2/basis where supported, PNG fallback; total
  texture memory budget per tier (§14), mipmaps always.

## 7. Data models

```ts
interface LabVisualPreset {
  lab: LabId; accentToken: string;
  env: { skyTop: string; skyHorizon: string; ground: string;
         keyLight: { color: string; intensity: number; angle: [number, number] };
         exposure: number; fogDensity: number };
  floor: { tint: string; roughness: number; reflection: "none"|"fake"|"planar" };
}
interface EffectDef {
  id: string;                 // "bloom" | "ssao" | "volumetrics" | ...
  minTier: Tier; costClass: "cheap"|"medium"|"heavy";
  explanationKey: string;     // plain fa/en for settings UI
  create(ctx: RenderCtx): Pass | null;   // null = unsupported, fall back
}
interface TierGraphics {
  resolutionScale: number; msaa: 0|2|4; taa: boolean; fxaa: boolean;
  shadowMap: number; shadowFilter: "off"|"pcf"|"pcss";
  bloom: boolean; ssao: "off"|"low"|"high"; dof: boolean;
  volumetrics: boolean; caustics: boolean; reflection: "none"|"fake"|"planar";
  particleCap: number; trailSegments: number; anisotropy: number;
}
```

## 8. Graphics pipeline specifics

- Draw order: opaque → sky/env → transparent (sorted, depth-write off)
  → additive (trails, beams, sparks) → UI (DOM, after post).
- Instancing: bodies of same geometry/material, particles, field arrows,
  debris; per-instance color via instanceColor; frustum culling per
  instanced mesh with computed bounds, updated when instances move far.
- LOD: 3 levels for hero assets (sphere/cylinder segments, hull detail),
  hysteresis to avoid popping; LOD never changes collision shapes.
- Shaders: GLSL ES 3.0 for WebGL2, WGSL equivalents only where WebGPU
  path needs them; shared uniform layout documented; no derivative-based
  effects without `OES_standard_derivatives` check (core in WebGL2).
- Precision: `highp` fragment where available, `mediump` fallback tested
  on Mali-class profile; banding mitigated by dithering in tone-map pass.
- Context loss: rebuild all GPU resources from IR + presets, restore
  tier and camera, toast in human language; tested by forced loss.

## 9. Shader/effect catalogue (each: purpose, model note, min tier)

| Effect | Represents | Honesty note | Min tier |
|---|---|---|---|
| Temperature ramp | body/fluid temperature | scale legend shown, °C/K toggle | Low |
| Charge glow | sign + magnitude | color = polarity, size = magnitude | Low |
| Field lines/arrows | E/B/g field direction | density is illustrative | Low |
| Spacetime grid | gravity well depth | visual analogy, labeled | Medium |
| Wave interference | superposition amplitude | computed from wave params | Low |
| Laser beam | beam path + scatter | glow is artistic, path is exact | Low |
| Caustics | focused light in fluid | procedural, not ray-traced | Medium |
| Light shafts | volumetric scatter | screen-space approximation | High |
| Trails | past positions | exact history, taper is styling | Potato |
| Shockwave ring | impact energy | radius ∝ energy, labeled | Low |

Every effect's settings entry carries its honesty note fa/en (docs/06).

## 10. Per-lab color identity (defaults, all token-driven)

| Lab | Accent | Environment mood | Floor |
|---|---|---|---|
| Mechanics | warm amber | bright workshop daylight | light matte, fake reflection |
| Gravity & Orbits | deep indigo | dark space, starfield subtle | dark, planar reflection High+ |
| Fluids | teal | aqua lab, caustic light | wet-look, reflection |
| Waves & Optics | violet | dark room, beams pop | near-black matte |
| Electricity & Magnetism | electric cyan | dusk lab, emissive focus | dark semi-gloss |
| Thermodynamics | ember orange | warm gradient, heat glow | warm matte |
| Relativity & Quantum | magenta-plasma | abstract dark, grid glow | dark, grid floor |
| Sandbox | neutral green | clean studio | light studio sweep |

Identity must survive color-blind palette swap and light theme; identity
is accent+environment, never text color alone.

## 11. Degradation ladder (adaptive controller order)

1. Film grain / vignette off (free). 2. DoF off. 3. Volumetrics off.
4. Caustics → static texture. 5. SSAO high→low→off. 6. Bloom resolution
halved, then off. 7. Reflection planar→fake→none. 8. Shadow map halved,
PCSS→PCF→blob. 9. Particle cap halved. 10. Resolution scale
1.0→0.85→0.75→0.66→0.5. 11. MSAA/TAA→FXAA→none.
Simulation dt/substeps are **never** degraded for visuals (docs/07);
if still below floor, toast explains and suggests closing panels.
Step-up requires sustained headroom (hysteresis, §deep/08), no oscillation.

## 12. UI interplay

- Quality settings in Advanced with plain explanations + live FPS meter
  toggle; tier change toast explains what changed in one sentence.
- Effect intensity sliders (bloom, trails, field density) with calm mode
  preset; photosensitivity guard caps flash/shockwave amplitude.
- Screenshot-clean mode hides UI/markers for exports and gallery.

## 13. Measurement methodology for evidence

- Benchmark scenes: `bench-hero-<lab>` (8) + `bench-stress-500bodies` +
  `bench-fluid-particles`; fixed camera path, 30 s, per tier profile.
- Metrics: frame p50/p95/p99, GPU time where timer queries available,
  draw calls, triangles, texture memory, pass timings (dev overlay data
  exported as JSON artifact).
- Screenshots: every lab hero at Potato/Low/Medium/High/Ultra, fa/en UI
  at Medium, light/dark; before/after pairs for this stage in evidence.
- Visual diff thresholds per scene; intentional changes update baselines
  in the same commit with rationale in `PROGRESS.md`.

## 14. Numeric budgets (gates, per hardware tier)

Tiers as stage 12. Medium = 60 fps/16.6 ms on Iris Xe-class;
Potato = 30 fps/33.3 ms floor on HD 4000-class.

| Budget | Potato | Low | Medium | High | Ultra |
|---|---|---|---|---|---|
| Resolution scale | 0.66–0.75 | 0.85 | 1.0 | 1.0 | 1.0 (≤1440p) |
| Draw calls (hero scene) | ≤80 | ≤110 | ≤150 | ≤220 | ≤300 |
| Triangles (hero scene) | ≤250k | ≤450k | ≤800k | ≤1.6M | ≤3M |
| Shadow map | blob only | 1024 | 2048 | 2048 PCSS | 4096 PCSS |
| MSAA / AA | none | FXAA | FXAA or MSAA2 | MSAA4 or TAA | TAA + MSAA2 |
| Bloom | off | half-res | half-res | full chain | full chain |
| SSAO | off | low | low | high (GTAO) | high (GTAO) |
| Particle cap | 2k | 5k | 12k | 30k | 60k |
| Trail segments/body | 64 | 128 | 256 | 384 | 512 |
| Texture memory | ≤96 MB | ≤160 MB | ≤256 MB | ≤512 MB | ≤768 MB |
| GPU frame (hero, target) | ≤28 ms | ≤14 ms | ≤11 ms | ≤11 ms | ≤13 ms |
| Dynamic point lights | 0 | 2 | 4 | 4 | 6 |

- CPU render submission ≤4 ms Medium; zero per-frame allocations in
  updaters (asserted by allocation test / heap snapshot diff).
- Bundle delta ≤250 KB gzip excluding textures; texture pack delta
  reported separately; no HDR file >512 KB (procedural env preferred).

## 15. Edge cases and probable bugs

- Shader compile fail (old driver) → fallback material, log, toast once,
  scene never black; tested with forced broken shader in dev build.
- Transparent sorting artifacts (glass + fluid + trails) → render-order
  table + depth rules; regression screenshot with overlapping glass/fluid.
- TAA ghosting on fast bodies / lab switch → history rejection, velocity
  clamp; ghosting test scene must pass visual review.
- Shadow acne/peter-panning → bias tuned per tier, hero screenshots at
  grazing angles in suite.
- Bloom washing out UI/readouts → UI after post; emissive threshold test.
- WebGPU adapter present but buggy → denylist by adapter info + manual
  "use WebGL2" setting; fallback never loses the experiment.
- Resize/DPR change mid-frame, context loss, tab hidden → §8 recovery,
  no NaN camera, no leaked render targets (counts asserted).
- Extreme particle spawn (huge explosion) → cap + oldest-recycle, frame
  stays in budget, counter shown in dev overlay honestly.

## 16. Tests

- Unit: effect registry completeness (min tier, explanation, fallback),
  tier config sanity (monotonic quality), trail ring buffer, field-line
  integrator vs analytic dipole/point-charge direction, color pipeline
  conversions.
- Integration: tier switch mid-scene preserves sim hash; effect toggle
  preserves scene; context-loss recovery restores screenshot similarity.
- Visual: §13 matrix; per-effect on/off pairs; color-blind palette set.
- Perf: §13 benchmarks as CI gates, >10% regression fails; draw-call
  and triangle counters asserted per hero scene.
- Manual QA: weak laptop run (Potato/Low), one discrete-GPU Ultra run,
  recorded in `PROGRESS.md` with machine specs.

## 17. Accessibility and i18n

- Effects never encode information by color alone (labels/legends §9).
- Calm mode + photosensitivity guard + reduced-motion respected by
  trails/shockwaves/attract; flash amplitude caps in config.
- Quality/effect settings fully fa/en with plain explanations; RTL
  settings layout screenshot in suite.
- Contrast of 3D labels/readouts over bright environments checked per
  lab preset (label backing plates where needed).

## 18. Risks and mitigations

- **Ultra eats the schedule** → ladder §11 + registry §7 keep effects
  independent; ship order = registry order, cut from the bottom.
- **WebGPU parity rabbit hole** → WebGL2 is the product; WebGPU is
  enhancement with denylist + fallback, parity screenshots where possible.
- **Weak-GPU regressions** → Potato budgets are gates in CI, not hopes;
  hero scenes benchmarked per tier profile every run.
- **Visuals outshine physics** → honesty notes §9, calm defaults in
  beginner mode, scale aids labeled.

## 19. Done + evidence

All §5 tasks complete; §16 tests green local + CI; §14 budgets met with
§13 traces; hero screenshot matrix (8 labs × 5 tiers) + before/after
pairs reviewed; `PROGRESS.md` carries commit, CI link, test counts,
benchmark table, screenshot paths, bundle/texture deltas, adapter/driver
notes for WebGPU evidence, and known limitations. No effect claimed
without its screenshot; no tier claimed without its trace.
