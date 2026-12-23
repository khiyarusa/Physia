# Deep 01 — Graphics renderer (pipeline, shaders, adaptive quality)

> Normative companion to `docs/05-graphics-engine.md`, `06-shaders-effects.md`,
> `07-performance.md` and stage 01. Where this file and a stage file disagree
> on a number, this file wins and the stage file gets fixed in the same commit.
> Audience: the building agent. Everything here is implementable with
> Three.js on WebGL2; WebGPU is progressive enhancement behind the same
> scene graph, never a second visual identity.

## 1. Design contract

Physia must look cinematic — glossy PBR bodies, HDR-ish lighting, soft
shadows, bloom on emissive things, reflective floor, depth — on integrated
graphics and weak laptops. The contract, in priority order:

1. **Never ugly at Low.** Low/Potato lose effects, not identity: same
   materials, colors, lighting direction, composition. A screenshot pair
   (Low vs High) must read as "same lab, softer", never two products.
2. **Never slow silently.** Frame time is measured continuously; quality
   adapts with hysteresis; the user can see fps/tier and override.
3. **Never distort physics.** Visual scale aids (grid, ruler, trails,
   arrows) are labeled; rendering never mutates simulation state.
4. **Never block the shell.** Renderer + three.js load lazily on first
   lab/demo entry; home is interactive without them.

## 2. Backend strategy: WebGL2 baseline, WebGPU progressive

| Aspect | WebGL2 (baseline, ships) | WebGPU (enhancement) |
|---|---|---|
| Availability | Windows WebView2, macOS WKWebView 15+, Linux WebKitGTK 2.40+, all modern browsers | Chrome/Edge, Safari 26+ partial, Tauri WebViews inconsistent |
| Renderer | Three.js `WebGLRenderer` | Three.js `WebGPURenderer` behind flag |
| Shaders | GLSL ES 3.00 via Three.js chunks + custom `ShaderMaterial`/onBeforeCompile | TSL/WGSL equivalents only where parity proven |
| Post | EffectComposer render targets, MSAA via `samples` | Native MSAA + compute passes (future) |
| Gate | Always available path; capability screen if absent | Enabled only if screenshot suite passes pixel-diff ≤0.5% vs WebGL2 at same tier |

Rules:

- Feature-detect, never UA-sniff: `navigator.gpu?.requestAdapter()` with
  500 ms timeout; adapter null → WebGL2 silently (no error toast).
- One scene graph, one material library, one descriptor format. Any
  effect that exists only on WebGPU must degrade to a WebGL2 approximation
  with the same meaning (e.g. compute particles → instanced quads).
- Context creation: `antialias: false` always (AA is done via render
  target MSAA or FXAA pass so tier switching doesn't need a new context),
  `stencil: false`, `depth: true`, `preserveDrawingBuffer: false`
  (screenshots render one explicit frame then read — see §12).
- `powerPreference`: `'high-performance'` on High/Ultra desktop,
  `'default'` otherwise (dual-GPU laptops on battery must not wake the
  discrete GPU for Potato). Changing it requires context recreation;
  do it only on explicit user tier pin, with scene rebuild from IR.

## 3. Frame pipeline (per rendered frame)

```text
input/camera update (damped, §9)
  → simulation interpolation alpha → write transforms to Object3D/pools
  → visibility: frustum cull, LOD select (§8), shadow-caster set
  → shadow pass (directional, tier map size; throttled on Low/Potato)
  → opaque pass → transparent pass (sorted back-to-front, capped count)
  → post chain per tier (§7): [SSAO] → bloom → composite
      (tone map + sRGB + vignette + grain + FXAA if no MSAA)
  → DOM UI composites above canvas (never inside WebGL)
  → stats sampling: frame ms EMA/p95, draw calls, triangles
```

Ordering guarantees:

- Tone mapping + color-space conversion happen **once**, in the final
  composite pass when post is on, or in the renderer when post is off
  (Potato). Materials always work in linear space; UI colors converted
  sRGB→linear once at material creation. Double tonemapping is a bug
  class with a screenshot fixture (mid-gray sphere must read 0.5±0.03).
- Transparent objects (glass, trails, field volumes) render after opaque,
  depth-write off, depth-test on. Transparent count budget: ≤40 draw
  calls; beyond that, merge or instance (trails/particles already pooled).
- No per-frame allocations: scratch `Vector3/Quaternion/Matrix4/Color`
  module-level; arrays reused; closures in the loop are forbidden by
  lint review. GC pause >8 ms in perf trace is a defect to fix, not weather.

## 4. Scene graph and draw-call discipline

- Descriptors (stage 01 §7) diff by id into Object3D/pool slots.
  Static geometry (floor, walls, lab props) merged per material with
  `BufferGeometryUtils.mergeGeometries`; dynamic repeated bodies go to
  instanced pools keyed by `(geometryId, materialId)`.
- Draw-call budgets (whole frame incl. shadow + post passes):

| Tier | Draw calls | Triangles | Transparent calls | Shadow casters |
|---|---|---|---|---|
| Potato | ≤60 | ≤150k | ≤15 | blob shadows only |
| Low | ≤90 | ≤400k | ≤25 | ≤80 |
| Medium | ≤150 | ≤1.0M | ≤40 | ≤150 |
| High | ≤220 | ≤2.5M | ≤60 | ≤250 |
| Ultra | ≤320 | ≤5.0M | ≤80 | ≤400 |

- `renderer.info.render.calls` sampled after each frame in dev/bench;
  bench scenes assert budgets in CI (SwiftShader counts calls fine).
- Materials/programs: ≤40 programs; shader variants explode via defines —
  audit with `renderer.info.programs.length` in bench output. Custom
  shaders share chunks; per-lab effects register through one registry
  with compile-failure fallback to `MeshStandardMaterial` + log.
- Textures: atlas for 3D labels/icons (2048² max, one atlas per lab);
  procedural canvas textures (wood, brushed metal, grid) generated once
  at 512², shared, `anisotropy` per tier (1/2/4/8/16), mipmaps on,
  `generateMipmaps` off for render targets.

## 5. Materials and lighting

### 5.1 PBR material library

| Id | Base | Roughness | Metalness | Notes |
|---|---|---|---|---|
| `glossy` | entity color | 0.25 | 0.0 | clearcoat 0.6 (Physical) High+, Standard below |
| `matte` | entity color | 0.85 | 0.0 | default for boxes/walls |
| `metal` | tinted gray | 0.35 | 1.0 | needs env map or looks black — env always on |
| `rubber` | dark/entity | 0.95 | 0.0 | slight sheen fake via env intensity 0.3 |
| `glass` | white tint | 0.05 | 0.0 | transmission 1, thickness 0.5 High+; transparent opacity 0.25 fallback below |
| `emissive` | entity color | 0.4 | 0.0 | emissiveIntensity 1.6–2.4 (bloom source, §7) |
| `wood` | procedural tex | 0.7 | 0.0 | grain along local X; tintable |
| `ice` | pale blue | 0.15 | 0.0 | transmission 0.6 High+, glossy fallback below |

- `MeshPhysicalMaterial` only where clearcoat/transmission earns its
  cost (glossy hero bodies, glass, ice) and only Medium+; identical
  color/roughness parameters on the Standard fallback so tiers match.
- Per-instance color via `instanceColor`; per-instance roughness/metalness
  variation needs a custom instanced attribute + onBeforeCompile chunk —
  allowed, documented, with fallback if compile fails.

### 5.2 Lighting rig (fixed structure, per-lab presets)

- **Environment (IBL):** PMREM from a procedural room scene (gradient
  dome + 3 emissive area cards) generated at startup per lab accent —
  no HDR file downloads, deterministic, ~20 ms one-time cost. Env
  intensity 0.55 dark theme / 0.8 light theme; scene.environment only,
  background is a separate gradient/fog so UI contrast stays controlled.
- **Key light:** one directional, intensity 2.2–3.0 (physical units
  mode), warm white `#FFF2E0` light theme / cooler `#DCE8FF` dark,
  casts the only shadow map.
- **Fill:** hemisphere (sky/ground from theme tokens) 0.35–0.6.
- **Rim/accent:** one point or directional without shadows, lab accent
  color, High+ only; intensity ≤0.8 so it never recolors physics coding
  (vector colors must stay recognizable under accent light — tested by
  screenshot with arrows on).
- Fog: exponential, density tuned so lab bounds (±25 m) stay clear and
  background melts; fog color = background gradient horizon color.

### 5.3 Shadows

- PCFSoft, map size per tier (0/1024/2048/2048/4096), shadow camera
  fitted to active scene bounds with 10% margin, texel-snapped in light
  space to prevent swimming; `bias −0.0002`, `normalBias 0.02` starting
  points, tuned per tier and recorded in config with screenshots.
- Potato: blob shadows — instanced radial-gradient quads under bodies,
  scale/alpha by height (`alpha = clamp(0.45 − h·0.08, 0.08, 0.45)`),
  one draw call. Honest, cheap, still grounds bodies visually.
- Low: shadow map updates throttled to every 2nd frame or when a caster
  moved >1 cm; Medium+ every frame. `renderer.shadowMap.autoUpdate`
  managed explicitly, never left default-on by accident.
- Contact darkening under stacks: SSAO (High+) or baked gradient decal
  under static props (all tiers) — pick per tier, not both stacked.

### 5.4 Floor and environment set

- Lab floor: large disc/plane, radial gradient shader (center lighter),
  grid lines via `fwidth` anti-aliased shader (1 m major alpha 0.18,
  0.1 m minor alpha 0.06, distance fade 8–30 m), reflection:
  planar reflector (High+, half-res, blur by roughness fake via mip bias)
  → env-map gloss with fresnel (Medium) → plain gradient (Low/Potato).
- Background: vertical gradient dome shader (theme tokens), subtle
  vignette baked in composite pass, optional starfield/particles only
  in gravity lab (its own budget), never behind mechanics (tidy).
- Scale aids: 1 m ruler ticks on floor edge when Advanced; axis tripod
  small in corner (DOM/SVG overlay, not WebGL) with localized labels.

## 6. Custom shaders (registry, fallbacks, honesty labels)

Every custom shader registers: id, uniforms schema, tier availability,
fallback material, and a one-line "what this represents" label shown in
Advanced UI (docs/06 honesty rule). Compile failure → fallback + log +
dev toast; black scene is a release-blocking bug, fault-injection tested.

| Shader | Used for | Technique | Tier floor |
|---|---|---|---|
| `grid-floor` | floor grid + fade | fwidth lines, radial mask | Potato |
| `arrow` | vector arrows | instanced cone+shaft, per-instance color/length | Potato |
| `trail-ribbon` | motion trails | triangle strip, alpha by age, additive off | Low |
| `field-arrows` | E/B/gravity fields | instanced arrows, color by magnitude (viridis) | Low |
| `field-lines` | streamlines | line segments, animated dash flow | Medium |
| `heat-map` | temperature | 1D LUT texture (inferno), value→color in shader | Low |
| `wave-surface` | waves/interference | vertex displacement + normal perturb | Medium |
| `laser-beam` | optics | additive cylinder + fresnel core | Low |
| `spacetime-grid` | gravity visual | vertex z = −Σ GM/(r+ε) clamped, labeled visual model | Medium |
| `charge-glow` | charged bodies | fresnel rim, sign color (+ red / − blue) | Low |
| `shockwave` | impacts/explosions | expanding ring, alpha decay, ≤3 flashes/s | Low |

Uniform discipline: time uniform from sim clock (pauses with sim, scrubs
with rewind — effects are part of the experiment, not wall-clock deco),
except attract-mode ambience which uses wall clock and stops on input.
Photosensitivity: no shader may strobe >3 Hz or swing luminance >20%
over >25% of screen; calm mode halves effect intensity globally.

## 7. Post-processing chain per tier

| Pass | Potato | Low | Medium | High | Ultra |
|---|---|---|---|---|---|
| AA | none (DPR1) | FXAA | FXAA | MSAA4 | MSAA4 |
| Bloom | – | – | half-res | half-res | full-res |
| SSAO | – | – | – | half-res | half-res |
| DOF | – | – | – | – | focus=selected |
| Vignette+grain | vignette only | ✓ | ✓ | ✓ | ✓ |
| Tone map | ACES in renderer | composite | composite | composite | composite |

- Bloom: UnrealBloom, threshold 0.85, strength 0.35/0.5, radius 0.6.
  Emissive intensity ≥1.6 is the intended trigger; a white glossy body
  under key light must **not** bloom (fixture screenshot asserts).
- SSAO: GTAO/SSAO pass, radius 0.4 m, intensity 0.6, half-res, blur on;
  first pass sacrificed by adaptive controller before tier drop.
- DOF: bokeh pass, focus = selected body distance (lerped 200 ms),
  aperture capped so text-like labels stay readable; off in screenshot
  mode unless fixture opts in; toggle in settings (motion sickness).
- Composite final pass does tone map + sRGB + vignette (0.18) + grain
  (0.015, toggle, off under reduced motion) + FXAA when MSAA absent.
  One pass, one fullscreen triangle — never a chain of trivial passes.
- Render targets: HalfFloat for HDR chain Medium+; UnsignedByte on
  Low/Potato (banding acceptable, memory halved); sizes = canvas × DPR
  (bloom/SSAO half), resized on settle only, disposed on tier change.

## 8. Instancing, LOD, culling, particles

- **Instance pools:** keyed `(geometry, material)`, capacity doubling
  from 64, free-list reuse, per-instance color, matrix upload once per
  frame (`needsUpdate` + `updateRanges` where supported). Pool bounding
  sphere recomputed on structural change, not per frame.
- **LOD:** projected-pixel thresholds (stage 01 §8 formula): sphere
  segments 48×32 / 24×16 / 12×8; box bevel segments 3/1/0; cylinder
  radial 32/16/10. Hysteresis 15%. LOD is per-asset-class shared
  geometry — switching swaps geometry reference, never rebuilds buffers.
- **Culling:** frustum culling per object/pool; `matrixAutoUpdate=false`
  for static merged meshes with manual `updateMatrix()` on change.
  Occlusion culling deliberately absent v1 (integrated-GPU cost).
- **Particles:** one instanced quad pool per system type (sparks, dust,
  debris), CPU-simulated with pooled arrays, GPU billboarding in shader;
  alive caps Potato 2k / Low 8k / Medium 25k / High 60k / Ultra 150k
  across all systems; spawn requests beyond cap are dropped oldest-first,
  never allocated. Particle update ≤1 ms CPU at Medium cap.
- **Trails:** ribbon per body, max 256 points, sampled ≤60 Hz, width
  taper + alpha fade in shader; pool of 64 ribbons, LRU reuse.

## 9. Camera rig

- Spherical orbit: target (clamped ±25 m), azimuth free, polar
  0.05–1.52 rad, distance 2–60 m exponential zoom (×1.12/notch,
  pinch continuous). Damping τ=90 ms frame-rate-independent
  (`1 − exp(−dt/τ)`); pan speed ∝ distance.
- Focus tween 600 ms easeInOutCubic framing bounding sphere with 1.4×
  margin; any pointer/wheel/key input cancels instantly (no fighting).
- Presets Iso/Front/Top (keys 1/2/3); attract auto-orbit 0.05 rad/s
  after 20 s idle on home/demo only; reduced motion disables attract
  and shortens tweens to 150 ms.
- Near/far: 0.1 / 200 m default; logarithmic depth only if a lab proves
  z-fighting (orbits scale) — it costs early-z, so it is opt-in per lab
  with evidence, never global default.
- FOV 45° vertical; ultrawide handled by horizontal FOV growth cap
  (≤100°) so bodies don't stretch at screen edges.

## 10. Adaptive quality controller (normative algorithm)

```text
state: tier, emaMs, ring[120] frame times, lastChangeAt, evalTimer
every frame: push frameMs (ignore >250 ms spikes: tab switch, GC storm)
every 2 s (after 3 s warmup, not in screenshot mode, override=auto):
  p95 = percentile(ring, 95)
  if p95 > 19 ms for 2 consecutive evals → sacrifice step (below)
  if p95 < 11 ms for 5 consecutive evals and now-lastChange > 30 s
     and battery not low → restore one step / tier up
sacrifice ladder (inside tier first, then tier down):
  DPR −0.25 (floor 1.0) → SSAO off → bloom half→quarter res →
  shadow throttle → tier down (reset ladder at new tier defaults)
```

- One change per evaluation; toast on tier change only (ladder steps are
  silent, visible in perf overlay); Undo on toast pins previous tier.
- User override always wins and persists; Auto resumes from current tier.
- Battery: `getBattery()` discharging & <20% caps Auto at Low.
- Thermal hint: sustained p95 degradation with no scene change is
  treated as normal step-down; no special API, no nagging UI.
- Controller decisions logged to a 50-entry ring (dev overlay + copied
  diagnostics) so "why did quality drop?" is answerable with data.

## 11. Budgets (CI gates + manual gates)

| Budget | Value | Verified by |
|---|---|---|
| Frame Medium integrated GPU | 16.6 ms (render CPU ≤4, post GPU ≤4) | manual weak-laptop run + CPU proxy in CI |
| Frame Potato floor | 33.3 ms at DPR 1, hero scene | manual run, machine named |
| Hero draw calls / tris | §4 table per tier | CI bench assertion |
| Instancing bench | 2,500 bodies ≤6 body draw calls | CI bench assertion |
| Renderer chunk | ≤450 KB gzip, lazy | CI bundle budget |
| GPU memory hero Medium | ≤256 MB (targets+textures+buffers est.) | bench report math |
| Tier-switch leak | ≤5% GPU memory growth over 20 switches | CI leak test |
| Context restore | scene back ≤2 s, camera preserved | Playwright forced-loss test |
| Startup to first frame | ≤800 ms after lab entry, weak laptop | manual + CI timing proxy |

Perf regression >10% on bench CPU p95 fails CI (docs/07). Numbers are
recorded in PROGRESS.md per stage; loosening a budget needs evidence
and an explicit note, never a silent edit.

## 12. Deterministic screenshot mode

- Entry: `?screenshot=<scene>&tier=<t>&locale=<fa|en>&theme=<l|d>&t=1.25`
  or Playwright fixture API; forces DPR 1, fixed camera, seeded RNG
  (mulberry32, seed in fixture), sim/animation clock frozen at t,
  adaptive controller off, attract off, grain off, fonts awaited.
- Render 2 warmup frames (PMREM + shader compile), then one frame,
  then `canvas.toBlob` / Playwright screenshot; diff threshold 0.1%
  pixels at Δ>8/255 per channel; diff images uploaded as CI artifacts.
- Baselines committed per scene×tier×locale×theme as specified per
  stage; updating a baseline requires attaching the diff and a human
  review note — blind `--update-snapshots` is forbidden by AGENTS.md.
- SwiftShader CI is baseline truth; real-GPU screenshots attached at
  stage end for human premium-look review (shadow/bloom differences
  documented, thresholds not loosened to hide regressions).

## 13. Failure modes and recovery

- **No WebGL2:** capability screen fa/en, what to try, analytic/2D
  explanation; app shell, settings, docs remain usable. No blank canvas.
- **Context lost:** overlay "restoring graphics…", rebuild from IR
  descriptors, pools/targets/programs recreated, ≤2 s, camera + sim
  state untouched (sim lives in worker, stage 02).
- **Shader compile error:** fallback material/pass-off + log + dev toast;
  user sees a slightly plainer lab, never black/magenta.
- **OOM / huge scene:** body/particle caps enforced at IR validation;
  renderer refuses pool growth beyond tier cap with a human toast.
- **Resize storm / monitor hop:** debounced target resize, DPR re-read,
  aspect never NaN (guard height ≥1), panels collapse before canvas
  shrinks below 80% rule at min window.
- **Driver quirks:** ANGLE/D3D vs Metal vs Mesa differences logged in a
  known-issues table in PROGRESS.md as found; workarounds behind
  capability flags, never UA string checks.

## 14. Accessibility and i18n in the renderer

- Canvas `aria-label` localized, describes scene + camera keys; keyboard
  camera (arrows/+/-/1/2/3/F) with visible focus ring on container.
- Reduced motion: no attract orbit, no grain, DOF off, tween 150 ms,
  particle velocities halved (calm mode), flash effects capped.
- Color-blind palette swaps vector/field LUTs (Okabe–Ito / cividis);
  magnitude always also encoded by length/label, never color alone.
- 3D text labels: sprite atlas with fa/en strings, RTL shaped correctly
  (canvas 2D text shaping), billboarded, scale-clamped 12–20 px screen
  size; labels fade beyond 30 m to avoid clutter.

## 15. What "done" evidence looks like (every renderer-touching stage)

Pushed commit + green CI (unit, bench budgets, screenshot suite) +
numbers table (calls/tris/CPU p95 per bench scene and tier) +
Low-vs-High screenshot pair human-reviewed + weak-laptop manual run
(machine specs, Auto tier chosen, sustained fps) + deviations listed.
Claims without these artifacts do not count, per AGENTS.md.

## 16. Color pipeline in detail

- Working space is linear-sRGB throughout the HDR chain. Inputs:
  material colors (sRGB hex → linear at creation), canvas textures
  (flagged `SRGBColorSpace`), procedural data textures (linear,
  `NoColorSpace`), environment PMREM (linear HDR values >1 allowed).
- Output: ACES filmic approximation in composite pass, then linear→sRGB.
  Exposure is a per-lab preset (0.9–1.2), user brightness slider scales
  exposure 0.7–1.4 and persists; it never changes material colors.
- Why ACES: highlight rolloff keeps glossy speculars and emissive bloom
  from clipping to flat white; known cost is slight desaturation of
  saturated reds/blues — vector token colors were chosen and screenshot-
  checked *after* tonemapping, not from raw hex values.
- Dark theme is a lighting preset, not inverted CSS: env intensity down,
  key light cooler, background gradient darker, floor gradient center
  dimmer. Switching theme mid-simulation cross-fades exposure/env over
  300 ms and never resets scene, camera, or sim (tested).
- Color-blind palette: vector colors remapped to Okabe–Ito
  (force #D55E00, velocity #009E73, acceleration #0072B2, energy #E69F00),
  field LUT viridis→cividis; legend updates; screenshot fixture exists.

## 17. Geometry catalog and memory math

| Asset | LOD0 tris | LOD1 | LOD2 | Shared |
|---|---|---|---|---|
| Sphere r=0.5 | ~2,800 (48×32) | ~700 | ~160 | yes, scaled per instance |
| Box (beveled) | ~700 | ~120 | 12 | yes |
| Cylinder | ~1,900 | ~480 | ~120 | yes |
| Capsule | ~1,600 | ~420 | ~120 | yes |
| Arrow (shaft+cone) | ~220 | ~90 | ~40 | instanced |
| Floor disc | ~1,000 | same | same | merged static |
| Spring helix | segments by tier: 200×8 / 120×6 / 60×5 | | | per spring, pooled |

- Non-uniform instance scale distorts normals; shader uses inverse-
  transpose normal matrix per instance where scale is non-uniform
  (Three.js handles via `normalMatrix` only for uniform — custom chunk
  required and unit-screenshot-tested with a stretched ellipsoid).
- Geometry memory: shared catalog <5 MB GPU; per-lab merged statics
  <20 MB; render targets Medium (1920×1080, DPR 1.5, HalfFloat, bloom
  half, SSAO half) ≈ 95 MB — the dominant cost, hence DPR caps.
- Disposal audit: lab exit disposes merged statics, lab atlas, lab PMREM;
  shared catalog and pools persist. `renderer.info.memory` baseline
  check after 5 lab enter/exit cycles in leak test.

## 18. Text, labels, and 2D overlays in 3D space

- DOM for UI chrome; sprites only for in-world labels (body names,
  measurement callouts, axis ticks). Sprite atlas 2048², glyphs rendered
  via canvas 2D at 2× for crispness, fa shaping by the browser text
  engine (never manual glyph placement — ZWNJ/ligatures must work).
- Label screen-size clamp 12–20 px equivalent, fade 25–35 m, max 24
  visible labels (nearest win), leader line when offset from anchor.
- Measurement callouts (range, height, period) are DOM projected from
  3D anchors each frame (≤8 callouts, transform-only updates, no layout
  thrash) so fa/en text stays selectable and screen-reader reachable.

## 19. Bench scenes (canonical, committed fixtures)

| Scene | Contents | Asserts |
|---|---|---|
| `bench/hero` | stage-01 hero, 40 bodies | calls/tris per tier, CPU p95 |
| `bench/instancing` | 2,000 spheres + 500 boxes | ≤6 body calls |
| `bench/post` | hero × each tier | pass list per tier, target memory |
| `bench/particles` | 25k particles Medium | update ≤1 ms CPU |
| `bench/labels` | 24 labels fa+en | atlas build time, no missing glyphs |
| `bench/transparent` | 40 glass bodies | transparent call budget, sort sanity |

Bench output is JSON committed per stage in PROGRESS.md summary form;
CI compares against budgets and previous baseline (>10% regression fails).

## 20. Renderer diagnostics and copied report

Dev overlay + "copy diagnostics" (About/settings) includes: backend
(WebGL2/WebGPU), GPU renderer string if exposed, tier + ladder step,
DPR, canvas size, draw calls, triangles, programs, textures, geometries,
frame p50/p95, controller decision log (last 10), context-loss count.
No telemetry leaves the machine; the user pastes it if they choose.
This makes weak-PC bug reports actionable without accounts or tracking.

## 21. Future-proofing without speculative code

- WebGPU compute particles, clustered lighting, and TAA are named
  future options with entry criteria (screenshot parity + measured win
  ≥20% on a bench scene), not TODO stubs in code.
- Asset pipeline stays procedural/primitive until a lab proves need;
  first glTF import must bring Draco/meshopt budget + LOD generation
  plan in its stage doc, not ad-hoc model files.

## 22. Per-lab visual identity (one system, eight accents)

| Lab | Accent | Env preset | Signature visual |
|---|---|---|---|
| Mechanics | orange | warm room | wood/steel/rubber PBR, energy bars |
| Gravity & Orbits | violet | dark space, starfield | trails, spacetime grid toggle |
| Fluids | cyan | bright aqua room | translucent volume, caustic fake |
| Waves & Optics | magenta | dark bench | laser beams, interference surface |
| Electricity & Magnetism | yellow | neutral dark | field arrows/lines, charge glow |
| Thermodynamics | red | warm dim | heat-map LUT, particle gas |
| Relativity & Quantum | indigo | near-black | labeled visual models only |
| Sandbox | green | neutral bright | ghost previews, snap grid |

Accent appears in: env rim light, UI lab chip, selected outline, graph
series default, mission celebration. Accent never recolors semantic
vector colors or material presets — identity must not break coding.

## 23. Implementation order inside stage 01 (risk-first)

1. Context + resize + capability + screenshot mode skeleton (prove CI).
2. Descriptor→scene diff, materials, env PMREM, lights, floor, hero.
3. Instancing pools + LOD + bench scenes + budget assertions.
4. Post chain per tier + composite + leak test.
5. Camera rig + focus/presets/attract + keyboard.
6. Adaptive controller + overlay + toast/undo + battery cap.
7. Context-loss recovery, shader-fallback fault injection, polish pass
   with Low-vs-High screenshot review against §1 contract.

Each step lands with its tests/screenshots; the stage is not "code
complete, tests later" at any point a commit is pushed.

## 24. Glossary (renderer terms as used in Physia docs)

- **Tier:** named quality preset (Potato…Ultra) in typed config; the
  adaptive controller moves between tiers, users may pin one.
- **Ladder step:** sub-tier sacrifice (DPR, SSAO, bloom res, shadow
  throttle) applied before a full tier drop (section 10).
- **Hero scene:** canonical demo/bench/screenshot scene proving premium
  look and budgets; changes to it require baseline review.
- **Blob shadow:** instanced gradient quad grounding a body on Potato;
  honest approximation, labeled in Advanced graphics info.
- **Composite pass:** final fullscreen pass doing tonemap/sRGB/vignette/
  grain/FXAA exactly once (section 3 ordering guarantee).
