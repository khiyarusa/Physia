# Deep spec 08 — Performance engineering and graphics overhaul

> Authoritative deepening for stage 14 (graphics overhaul) and stage 15
> (performance hardening). Where a stage file and this file disagree,
> this file wins on detail, the stage file wins on scope/order. Read with
> `docs/05-graphics-engine.md`, `docs/06-shaders-effects.md`,
> `docs/07-performance.md`, `docs/04-architecture.md`,
> `docs/22-testing-qa.md`. Physia: stunning 3D physics lab, WebGL2
> baseline + WebGPU enhancement, weak-PC-first, lively tidy fa/en RTL UI,
> honest physics — beauty and speed are both acceptance criteria.

## 0. Principles

1. **Budgets are gates.** Frame/draw/triangle/memory/startup/bundle
   numbers live in typed config, are asserted in CI, and fail builds.
2. **Simulation accuracy never pays for visuals.** Degrade effects,
   resolution, particles — never solver dt below documented bounds.
3. **Measure, then optimize.** Profile first; fix top costs; prove with
   before/after traces; unmeasured optimizations are reverted.
4. **One scene graph, two backends.** WebGL2 is the product; WebGPU is
   progressive enhancement with silent fallback and a driver denylist.
5. **Honest visuals.** Every effect states what it represents and its
   model limits fa/en; no ray-tracing claims, no fake precision.
6. **Potato is a design target.** HD 4000-class iGPU, 4 GB RAM, 30 fps
   floor, clean readable scene — designed for, tested, screenshotted.

## 1. Hardware tiers (reference definitions)

| Tier | Reference | Frame target |
|---|---|---|
| Potato | Intel HD 4000-class iGPU, 4 GB RAM, dual-core | 30 fps floor (33.3 ms) |
| Low | Intel UHD 620-class iGPU, 8 GB | 60 fps light scenes, ≥45 hero |
| Medium | Iris Xe / GTX 1050-class | 60 fps (16.6 ms) hero scenes |
| High | GTX 1660 / RX 5600-class | 60 fps full post |
| Ultra | RTX 3060-class and up | 60 fps Ultra, ≤1440p internal |

Tier is auto-detected (first-run ≤2 s benchmark + adapter info),
user-overridable, persisted; override always wins over adaptive steps.
CI uses throttled profiles approximating Potato/Low/Medium (labeled
approximations) plus real-device manual evidence for ground truth.

## 2. Renderer architecture

```text
scene IR ─▶ graph builder ─▶ Three.js scene graph (shared)
sim snapshot ─▶ updaters (transforms, instances, particles, trails)
effect registry + tier config ─▶ pass graph (passes, resolutions)
env presets ─▶ PMREM cache ─▶ IBL, background, fog, floor reflection
adaptive controller ─▶ ladder steps (§7) ─▶ pass graph rebuild
screenshot mode ─▶ fixed camera/seed/time/tier ─▶ visual suite
```

- Linear color workflow: sRGB inputs flagged, HDR render target
  (half-float; byte fallback with reduced bloom), ACES tone mapping,
  exposure per lab preset, output sRGB, dither against banding.
- Render targets pooled; resize reallocates once per gesture end
  (coalesced ≤100 ms during drag); create/dispose counts asserted dev.
- Draw order: opaque → sky → transparent sorted (depth-write off) →
  additive (trails/beams/sparks) → DOM UI after post (UI never blooms).
- Context loss: rebuild GPU resources from IR+presets, restore camera/
  tier, human toast; forced-loss test in suite.
- WebGPU: detect adapter/features, denylist known-bad adapters, manual
  "use WebGL2" setting, parity screenshots where runner supports it.

## 3. Geometry, instancing, LOD, culling

- InstancedMesh: repeated bodies, particles, field arrows, debris,
  probe markers; per-instance color; partial buffer updates for moved
  instances only (`updateRanges`); full re-upload/frame is a defect.
- Merged static geometry per material for lab set dressing; texture
  atlases; KTX2/basis where supported, PNG fallback; mipmaps always.
- LOD 3 levels for hero assets (segment counts, hull detail) with
  distance hysteresis; LOD never alters collision shapes or physics.
- Frustum culling always; occlusion via cheap portal/room logic only
  where scenes are enclosed; culling correctness screenshot-tested.
- Triangle budgets per tier in §10; hero scenes authored to budget,
  stress scene (500 bodies) budgeted separately.

## 4. Lighting, shadows, environment

- HDR environment presets per lab: procedural sky gradient + softbox
  rig baked to PMREM at load (no multi-MB HDR downloads; any HDR file
  ≤512 KB, license recorded). IBL for PBR ambient/specular.
- Rig: key directional (shadow-casting), fill hemisphere/IBL, rim
  accent per lab identity; dynamic point lights pooled ≤4 (≤6 Ultra)
  for collision flashes/lasers, intensity in physical-ish units.
- Shadows: fitted orthographic camera to scene bounds, PCF Medium,
  PCSS-radius High/Ultra, blob/contact shadows Low/Potato; bias tuned
  per tier; static-scene shadow re-render only on material change.
- Floor reflection: planar High/Ultra (half-rate when camera still),
  env-map fake Medium, matte Low/Potato; roughness-blurred fake via
  env sampling, never a second full scene render below High.

## 5. Materials and shaders

### 5.1 PBR library

Presets tied to physics materials (look agrees with behavior): steel,
aluminum, wood, rubber, ice, glass, plastic, liquid surface, emissive.
Metalness/roughness/IOR physical values in config; clearcoat on hero
plastics High+; anisotropy brushed metal High+; normal detail from
procedural/atlas textures within texture budget.

### 5.2 Glass and transparency

Transmission High/Ultra; transparent fallback below with fresnel tint;
render-order table (fluid < glass < trails < beams) + depth rules;
overlapping glass/fluid regression screenshot mandatory.

### 5.3 Physics-visual shaders (catalogue)

| Shader | Represents | Model note | Min tier |
|---|---|---|---|
| Temperature ramp | temperature | legend scale °C/K | Low |
| Charge glow | sign+magnitude | color polarity | Low |
| Field arrows/lines | E/B/g direction | density illustrative | Low |
| Spacetime grid | gravity well | analogy, labeled | Medium |
| Interference | wave superposition | from wave params | Low |
| Beam glow | laser path+scatter | path exact, glow artistic | Low |
| Caustics | fluid light focus | procedural texture | Medium |
| Light shafts | volumetric scatter | screen-space approx | High |
| Heat shimmer | hot air refraction | subtle, toggleable | High |
| Shockwave ring | impact energy | radius ∝ energy | Low |

GLSL ES 3.0 baseline, WGSL only where WebGPU needs it; shared uniforms
from config (no magic constants in shader source); compile-failure
fallback material + log + one toast, never black scene; shader compile
warmed at load with progress, variant count enumerated and capped;
`mediump` fallback tested on Mali-class profile.

### 5.4 Field lines and trails

- Streamlines: RK2 integration from seed grid, pooled line segments,
  instanced arrowheads; recompute only when sources move > epsilon
  (dirty flag); line count per tier; direction animation via dashed
  offset (calm-mode/reduced-motion disables flow animation).
- Trails: per-body ring buffer history → ribbon geometry pooled,
  width/alpha taper, velocity semantic color or accent, length seconds
  configurable, cleared on reset/teleport/undo-jump; segments/body
  per tier (§10); trail positions are exact past positions.

### 5.5 Particles

Instanced quads/points: sparks, dust, splash, steam, debris. Spawn ∝
impact energy / fluid events; pooled with oldest-recycle at cap;
counts per tier; soft particles High+ where depth texture available;
no per-particle allocation; counter in dev overlay honest.

## 6. Post-processing chain (exact order)

```text
scene HDR → SSAO/GTAO → bloom (dual-Kawase) → volumetrics composite
→ depth of field (High+, focus selected body) → ACES tone map
→ AA resolve (TAA High/Ultra | MSAA | FXAA by tier) → vignette/grain
→ DOM UI composite (browser)
```

- Bloom: threshold above emissive floor so only highlights bloom;
  half-res Low/Medium, full chain High/Ultra; knee soft; intensity
  slider + calm preset.
- SSAO low (half-res, few taps) / GTAO high; radius in world units,
  intensity capped so contact grounding reads without dirt.
- DoF: focus distance = selected body, aperture subtle, bokeh cheap
  gather; off in beginner default, off under reduced-motion if user
  finds it uncomfortable (setting).
- TAA: jitter sequence, history rejection on cuts/lab switch/fast
  motion, velocity clamp; ghosting test scene gates enabling by tier.
- Grain/vignette: subtle, toggleable, first to degrade, off beginner.

## 7. Adaptive quality controller and degradation ladder

### 7.1 Controller

EMA frame time (α config); step down if EMA > budget×1.15 sustained
≥2 s; step up if EMA < budget×0.6 sustained ≥8 s; cooldown 5 s after
change; max one step per cooldown; user override freezes auto;
thermal/battery signals bias step-down; tier change toast explains
in one fa/en sentence; synthetic-trace unit tests (step/ramp/
oscillation/thermal) must show no oscillation.

### 7.2 Ladder (down order; up is reverse)

1. Grain/vignette off → 2. DoF off → 3. Volumetrics off →
4. Caustics static → 5. SSAO high→low→off → 6. Bloom res halve→off →
7. Reflection planar→fake→none → 8. Shadow halve→PCF→blob →
9. Particle cap halve → 10. Resolution scale 1→.85→.75→.66→.5 →
11. MSAA/TAA→FXAA→none. Solver dt/substeps never in ladder.
Below floor after ladder: toast suggests closing panels/reducing
bodies; simulation slows honestly (stage 15 slow-motion factor UI).

## 8. CPU performance engineering

- Fixed-timestep solver in worker, interpolation on main thread;
  snapshot double-buffered flat typed arrays, transferable ownership,
  no structured-clone object graphs per frame.
- Zero hot-loop allocation: solver, render updaters, recorder, motion,
  particles/trails; heap-snapshot diff over 60 s steady state gates it.
- Pooling everywhere with config sizes per tier; exhaustion recycles
  oldest + dev counter, never unbounded growth.
- Input coalescing per frame; message batching; probe chunks ≤100 ms.
- UI: compositor-only animation, backdrop-blur tier rules (off Potato),
  batched text updates, tabular numerals, long tasks ≤50 ms.
- Startup: per-lab code splitting, lazy assets, subset fonts, shader
  warm-up during loading, skeleton honesty; cold interactive ≤3 s Medium.

## 9. Memory engineering

- Heap ceilings per tier (§10); leak slope ≤0.5 MB/min after warm-up in
  30-min soak (scene churn, lab tour, record/export, undo spam).
- GPU resources: texture memory budget, render-target pool accounting,
  dispose on lab switch verified by counters returning to baseline.
- Recordings capped (stage 12), undo capped by bytes, autosave bounded
  and off critical path (≤150 ms largest scene).
- Listener/subscription audit on panel/lab teardown; soak asserts counts.

## 10. Numeric budgets (normative table)

| Budget | Potato | Low | Medium | High | Ultra |
|---|---|---|---|---|---|
| Frame p95 hero | ≤33.3 ms | ≤20 ms | ≤16.6 ms | ≤16.6 ms | ≤16.6 ms |
| Frame p99 hero | ≤50 ms | ≤33 ms | ≤25 ms | ≤25 ms | ≤25 ms |
| Resolution scale | .66–.75 | .85 | 1.0 | 1.0 | 1.0 ≤1440p |
| Draw calls hero/stress | 80/160 | 110/200 | 150/260 | 220/340 | 300/420 |
| Triangles hero | ≤250k | ≤450k | ≤800k | ≤1.6M | ≤3M |
| Shadow | blob | 1024 PCF | 2048 PCF | 2048 PCSS | 4096 PCSS |
| AA | none | FXAA | FXAA/MSAA2 | MSAA4/TAA | TAA+MSAA2 |
| Bloom / SSAO | off/off | half/low | half/low | full/GTAO | full/GTAO |
| Volumetrics/DoF/caustics | off | off | caustics | all | all |
| Reflection | none | none | fake | planar | planar |
| Particle cap | 2k | 5k | 12k | 30k | 60k |
| Trail segments/body | 64 | 128 | 256 | 384 | 512 |
| Texture memory | ≤96 MB | ≤160 MB | ≤256 MB | ≤512 MB | ≤768 MB |
| Heap ceiling | 350 MB | 450 MB | 600 MB | 900 MB | 1.2 GB |
| Solver+worker/frame | ≤8 ms | ≤5 ms | ≤4 ms | ≤4 ms | ≤4 ms |
| Render submit CPU | ≤6 ms | ≤5 ms | ≤4 ms | ≤4 ms | ≤5 ms |
| UI/frame | ≤2.5 ms | ≤2 ms | ≤1.5 ms | ≤1.5 ms | ≤1.5 ms |
| Recorder+probes | ≤0.30 ms | ≤0.25 ms | ≤0.20 ms | ≤0.20 ms | ≤0.20 ms |
| Cold start interactive | ≤4 s | ≤3.5 s | ≤3 s | ≤3 s | ≤3 s |
| GC pause p99 | ≤8 ms (all tiers, benchmarks) | | | | |
| Bundle initial gzip | ≤650 KB; per-lab chunk ≤220 KB | | | | |

Regression >10% on any gated metric fails CI; baseline updates require
rationale in the same commit. Docs/config disagreement is a defect:
config is source, this table mirrors it.

## 11. Benchmark scenes and methodology

Scenes (in repo, deterministic): `bench-hero-<lab>` ×8,
`bench-stress-500bodies`, `bench-fluid-particles`,
`bench-data-8series`, `bench-lab-tour`, `bench-ghosting-taa`.
Protocol: warm-up 5 s excluded, measure 30 s scripted camera, report
p50/p95/p99 + 1% low, CPU/GPU split, per-system timers, draw calls,
triangles, heap, dropped samples, sim hash; 3 runs median; variance
>10% = harness bug to fix, never silent retry. Runner specs recorded.
GPU timer queries where available, else labeled estimate.
FPS traces saved as JSON artifacts + summary tables in evidence.

## 12. Per-lab visual identity (presets)

Mechanics amber/workshop, Orbits indigo/space, Fluids teal/caustic,
Waves-Optics violet/dark-room, E&M cyan/dusk-emissive, Thermo
ember/warm, Relativity-Quantum magenta/grid, Sandbox green/studio
(stage 14 §10 normative). Identity = accent + environment + floor +
fog; survives light theme and color-blind palette; label backing
plates where contrast over bright env requires it.

## 13. Screenshot and visual QA

Matrix: 8 lab heroes × 5 tiers; fa/en UI at Medium; light/dark;
color-blind set; per-effect on/off pairs; glass/fluid overlap;
grazing-angle shadows; TAA ghosting scene. Deterministic mode fixed
camera/seed/time/tier; diff thresholds per scene documented; baseline
updates in same commit with rationale; before/after pairs for stage 14.

## 14. Failure modes and recovery (timed, tested)

No WebGL2 → friendly capability message + 2D fallback explanation.
Context loss → rebuild ≤1 s interactive. Worker kill → snapshot
restore ≤1 s, recording gap marked. Shader fail → fallback material.
WebGPU bad adapter → denylist + WebGL2. Corrupt save/prefs → last-good
backup + human message. Tab hidden 10 min → resume without dt
explosion. Disk-full save → error + retry path, scene intact in memory.

## 15. Accessibility interplay

Calm mode + photosensitivity guard cap flashes/shockwave/bloom pulse;
reduced-motion disables attract/flow/shimmer; effects never color-only
(labels/legends); quality settings fa/en plain language; FPS meter
locale-formatted; perf work must not remove keyboard/SR paths.

## 16. Risks

Ultra scope creep (registry + ladder cut from bottom), WebGPU parity
rabbit hole (WebGL2 is product), CI≠weak laptop (profiles + real
device), fill-rate wall on iGPU (resolution/post levers verified),
visuals outshining physics (honesty notes, calm beginner defaults),
bundle/texture creep (budgets + analysis in evidence).

## 17. Definition of done for this deep spec

Stages 14+15 evidence complete: hero matrix screenshots, per-tier FPS
traces vs §10, soak + weak-device checklist with specs, before/after
budget table, bundle/texture reports, tests green, `PROGRESS.md` with
commit + CI links. No effect without screenshot; no tier without trace;
no optimization without measurement.

## 18. Worked budget — Medium hero frame (16.6 ms)

| Slice | Budget |
|---|---|
| Input + UI | 1.5 ms |
| Solver snapshot + interpolation | 1.0 ms |
| Render submit CPU | 4.0 ms |
| GPU scene + shadow | 6.0 ms |
| GPU post (SSAO+bloom+AA) | 3.5 ms |
| Recorder/probes/graph | 0.6 ms |
| Headroom | remainder, p95 must still fit |

If GPU slices exceed budget on Iris Xe profile, ladder steps apply in
§7.2 order; CPU slices are fixed by pooling/batching, never by
dropping user input or probe samples.

## 19. Worked budget — Potato hero frame (33.3 ms)

Resolution scale 0.75, no blur UI, blob shadows, FXAA off, bloom/SSAO
off, particles ≤2k, trails 64/body, draw calls ≤80, triangles ≤250k.
Scene must still read premium-clean: PBR + IBL + ACES + accent identity
carry the look when post is off — screenshot proof required per lab.

## 20. Shader cost rules

- Fragment cost dominates iGPU: cap texture fetches in hot materials,
  avoid dependent reads in loops, branch on uniforms not per-pixel
  where possible, half-float targets only where HDR needs them.
- Every new shader ships with: purpose, uniforms from config, fallback,
  compile test, cost class, min tier, screenshot on/off pair.
- Variant explosion guard: feature flags via uniforms for cheap paths,
  defines only for structural differences; variant count in evidence.

## 21. Asset pipeline rules

Textures authored at needed size (no 4K for a knob), atlas-packed,
KTX2/basis preferred, PNG fallback, mipmaps, sRGB/linear flagged
correctly, licenses recorded, total pack size in evidence. Geometry:
indexed, quantized where safe, LODs authored/generated with visual
check, collision shapes separate and simple.

## 22. Worker/solver performance details

- Rapier WASM step timed separately from custom solvers; islands and
  sleeping verified on pile-up scene; CCD only for fast bodies
  (velocity threshold config), broadphase stats in dev overlay.
- Custom solvers (fluids/fields/orbits) declare per-step cost class
  and particle/grid caps per tier; accuracy bounds documented with
  analytic tests at cap settings.
- Snapshot interpolation alpha from accumulator; extrapolation never
  beyond one step (avoids visual tunneling lies).

## 23. Startup budget breakdown (Medium, cold ≤3 s)

Process + shell ≤600 ms, first frame (skeleton/hero) ≤900 ms,
interactive home ≤1.8 s, lab ready ≤3 s, palette index lazy after
interactive, shader warm-up overlapped with loading progress that
reflects real milestones. Warm start ≤1.5 s interactive.

## 24. Thermal and battery behavior

Sustained frame-time creep with constant scene = thermal signal;
controller steps down ladder, toast once, no oscillation; battery
saver suggests Low/Potato preset; attract caps 30 fps; hidden tab
pauses rendering and solver (recording gap marked), wake resumes
without dt explosion.

## 25. Profiling overlay (dev + user)

User: FPS meter toggle, tier name, plain "smooth/okay/struggling"
indicator. Dev: per-system ms, draw calls, triangles, particles,
bodies, heap, GPU time where available, dropped samples, pool
counters, ladder step, sim slow-motion factor. Overlay cost itself
budgeted ≤0.3 ms and excluded from benchmark gates when hidden.

## 26. Release perf checklist (feeds stages 16–19)

Clean-VM install + first start timed; weak-laptop checklist signed;
benchmark artifacts attached to release notes; known perf limitations
listed honestly per tier; no marketing FPS claim beyond measured
tiers/scenes in this document.

## 27. Open decisions (record in PROGRESS.md)

TAA vs MSAA default High WebGL2; planar reflection resolution scale;
GTAO implementation choice; WebGPU denylist initial entries; first-run
benchmark duration; Ultra internal resolution cap 1440p vs native.
Decide by measurement on benchmark scenes, document numbers.

## 28. Per-lab graphics cost notes

- **Mechanics:** many rigid bodies → instancing + sleeping matter most;
  contact shadows sell grounding cheaply at Low/Potato.
- **Gravity & Orbits:** dark scene, bloom on stars/trails; trail length
  is the cost knob; planet spheres LOD by screen size.
- **Fluids:** particle count + caustics + refraction; cap by tier,
  surface mesh resolution adapts before particle count drops.
- **Waves & Optics:** beams/interference shaders fill-rate bound;
  dark room means bloom threshold discipline is critical.
- **Electricity & Magnetism:** field lines/arrows recompute cost;
  emissive + bloom; spark particles pooled small.
- **Thermodynamics:** temperature ramp + steam particles; heat
  shimmer High+ only, subtle, toggleable.
- **Relativity & Quantum:** spacetime grid mesh deformation vertex
  cost; grid resolution per tier; labels carry the honesty.
- **Sandbox:** worst case unknown → caps, ladder, and slow-motion
  honesty protect frame; body-count guidance in UI at thresholds.

## 29. Body-count guidance thresholds (UI honesty)

| Bodies (dynamic) | Guidance |
|---|---|
| ≤150 | all tiers comfortable |
| 151–300 | Potato may step down ladder; toast explains |
| 301–600 | Medium target; Potato slow-motion possible |
| >600 | Advanced warning, solver cost shown live |

Thresholds are config, measured on stress scene, revised with traces.

## 30. Determinism under optimization

Sim hash tests run in CI on analytic + hero scenes; any optimization
changing hash requires solver-policy justification + analytic
re-validation + baseline update in same commit. Render-only changes
must never change hash; if they do, coupling bug — stop and fix.

## 31. CI job layout (GitHub Actions)

- `unit` + `integration`: every PR, fast.
- `visual`: screenshot matrix sharded by lab, artifacts retained.
- `bench`: Medium hero + Potato stress gates every PR touching src/
  shaders/assets/config; full matrix nightly.
- `soak`: nightly 30-min churn, slope + resource assertions.
- Heavy jobs never required on the user's weak server; local run
  commands documented for each job.

## 32. Evidence package template (stages 14/15)

```text
commit: <hash>  CI: <run link>  tests: <counts>
tier traces: <artifact paths>  p50/p95/p99 table vs §10
screenshots: <matrix path>  before/after: <pairs>
bundle: initial <KB> per-lab <KB>  textures: <MB>
weak device: <specs> checklist signed <date>
known limitations: <honest list>
```

## 33. Anti-patterns (review blockers)

Per-frame allocation in hot loops; full instance-buffer re-upload;
structured-clone snapshots; backdrop blur on Potato; unbounded
particles/trails/recordings; shader magic constants; silent quality
degradation; average-FPS-only claims; cherry-picked empty benchmarks;
retry-to-green flaky gates; accuracy cuts disguised as optimization.

## 34. Glossary (perf/graphics, fa/en plain explanations required)

Frame time, p95, draw call, instancing, LOD, fill-rate, tone mapping,
bloom, SSAO, TAA, MSAA, FXAA, IBL, PMREM, caustics, volumetrics,
resolution scale, adaptive quality, slow-motion factor. Each term:
one plain sentence fa/en in help + settings tooltip where it appears.

## 35. Final acceptance walkthrough (stage 14 + 15 combined)

1. Fresh launch Medium profile: hero Mechanics ≤16.6 ms p95, screenshot
   matches baseline, cold interactive ≤3 s.
2. Tour all 8 labs: identity presets correct, no compile hitch after
   first visit, heap near baseline on return to Mechanics.
3. Force Potato: 30 fps floor holds, scene clean, blur off, toast
   explains tier, recording still dropped=0.
4. Force Ultra on discrete GPU: full post + volumetrics + caustics,
   TAA ghosting scene passes, frame p95 ≤16.6 ms at ≤1440p.
5. Kill worker, lose context, hide tab 5 min: each recovers ≤1 s
   interactive with human message, sim hash intact where applicable.
6. Soak + weak-device checklist signed; evidence package §32 complete
   in `PROGRESS.md` with commit + CI links. Only then stages 14/15
   count as done — screenshots and traces, never adjectives.
