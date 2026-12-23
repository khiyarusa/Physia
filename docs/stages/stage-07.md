# Stage 07 — Waves and Optics

> Read first: `AGENTS.md`, docs 00, 02–05, 07–09, 13, 17, 19, 21, 22, and
> `docs/deep/04-gravity-fluids-waves-optics.md` §4–5 (physics reference).
> This stage only; do not merge with 06 or 08. Thinking level: High.
> Small steps. Done = pushed commit + green CI + `PROGRESS.md` evidence.

## 1. Goal

Deliver the Waves & Optics lab: ripples, interference, sound, and
light made visible and measurable. A GPU ripple tank where two
sources paint interference fringes; an optics bench where lenses,
mirrors, and prisms bend real ray-traced beams; a sound corner where
Doppler shift is heard, not just described. Every wavelength,
frequency, and angle is measured live against its formula.
Canvas ≥80%, floating panels, beginner-first, fa/en RTL.

Success in one sentence: a beginner drops two pebbles, sees quiet
lines where waves cancel, drags a lens until the image flips, and
reads *why* from numbers that match the textbook.

## 2. Scope

### 2.1 In scope

- Ripple tank: 2D wave equation on GPU (fragment ping-pong), CPU
  fallback; point/line sources, barriers with slits, reflectors,
  absorbing boundaries, freeze/strobe view.
- Interference & diffraction: double-slit (wave tank + light version),
  single-slit, grating, standing waves on string and membrane,
  beats, resonance demo.
- Optics bench: point/extended sources, laser, convex/concave lenses,
  plane/concave/convex mirrors, prism with dispersion, glass slab,
  aperture, screen; geometric ray tracing with Snell refraction,
  total internal reflection, Fresnel-weighted split rays (advanced).
- Sound: tone generator with waveform view, Doppler demo with
  optional audio, resonance tube, speed-of-sound measurement scene.
  Audio never autoplays; volume guard + mute persistence (docs 13).
- Measurement: wavelength/frequency/speed readouts, fringe spacing,
  focal length finder, angle protractor overlay; graphs + CSV.
- Sandbox registration (`wave.*`, `optics.*` tools) and logic hooks
  (sensor → source on/off) reusing stage-04 wiring.

### 2.2 Non-goals

- No full Maxwell FDTD electromagnetism; light is geometric rays +
  scalar wave model for interference, labelled as such.
- No quantum optics claims: double-slit here is classical waves;
  photon/single-particle build-up belongs to the relativity/quantum
  lab with its own honest labelling.
- No acoustic room simulation / HRTF; Doppler audio is a shifted
  tone, labelled.
- No lens manufacturing aberrations beyond optional spherical/
  chromatic toggles labelled as models; no camera-engine claims.
- No fluids/E&M/thermo content (other stages); ripple tank is a
  wave solver, not the stage-06 SPH fluid, and UI says so.

## 3. Prerequisites

| Prerequisite | Source | Must be true first |
|---|---|---|
| Sandbox, palette registry, logic | stage 04 | `wave.*`/`optics.*` register; wiring works |
| Heightfield grid solver pattern | stage 06 | Ping-pong grid + CPU fallback reusable |
| Renderer tiers, post, screenshot mode | stage 02, docs 05–07 | Bloom for beams by tier; deterministic shots |
| Probes/graphs/CSV | docs 19 | Fringe/angle measurements plug in |
| Audio policy baseline | docs 13, 21 | No autoplay; mute persists; volume guard |

## 4. Detailed tasks (in order)

1. **Wave solver core**: 2D wave equation explicit scheme on GPU
   ping-pong textures + identical CPU typed-array path; sources,
   barriers (mask texture), damping sponge boundaries; stability
   (CFL) enforced by construction (§6.2).
2. **Ripple tank UI**: top-down tank with 3D height-displaced view
   toggle, source placement/dragging, frequency/amplitude/phase
   controls in plain language + Hz numeric, strobe/freeze, colour
   modes (height, energy, phase) with labelled scales.
3. **String & membrane**: 1D wave equation string with fixed/free
   ends, pluck/drive, harmonic readout; 2D membrane modes (Chladni-
   style nodal patterns, labelled eigenmode visualisation).
4. **Optics ray tracer**: analytic intersections (plane, sphere,
   cylinder, prism faces), Snell refraction, TIR, reflection,
   dispersion via Cauchy model, ray budget + splitting policy,
   screen irradiance accumulation for image formation.
5. **Optics bench UI**: drag components along bench rail or free
   placement, rotate, laser/source toggles, ray density control,
   image/screen view, protractor + normal-line overlays, focal
   markers computed from lensmaker equation.
6. **Sound corner**: oscillator + waveform/spectrum view, moving
   source/listener Doppler with optional audio, resonance tube with
   length slider, beats (two tones) audible + visible envelope.
7. **Experiments** (8.2) as real scene files with measured-vs-
   analytic panels and error %.
8. **Sandbox registration** + logic actions (source toggle, laser
   trigger, shutter) and sensors (light-on-screen threshold).
9. **Performance pass**: grid sizes by tier, ray budgets, beam
   rendering instancing, benchmark fixtures in CI.
10. **Polish**: guided first interference (≤5 steps), screenshots
    fa/en × LTR/RTL × Low/High, reduced-motion/photosensitivity
    review (strobe limits!), audio safety review.

## 5. Architecture

- **Wave grid**: ping-pong float/half-float textures (WebGL2) or
  compute (WebGPU); CPU fallback same stencil; barrier/source masks
  as textures updated on edit only. State is simulation state
  (snapshots throttled — full grid snapshots are large; rewind
  horizon for wave scenes documented per tier).
- **Ray tracer**: CPU analytic tracing in worker for bench scenes
  (rays are cheap; determinism exact), results as line segments +
  screen hits to renderer. GPU path only if ray counts demand it,
  with identical-math tolerance tests. Rays recompute on edit/
  animation tick, pooled buffers, zero hot-loop allocation.
- **Audio**: WebAudio graph created only after user gesture;
  oscillator → gain (guarded) → destination; Doppler frequency
  updated per animation frame from sim state; mute persisted;
  analyser node feeds waveform view (visual is data, not decoration).
- **Document**: sources/components are scene objects with param
  schemas; wave-grid state not saved (scene stores source/barrier
  layout + params, reopens to same experiment).

## 6. Physics model (full treatment: deep/04 §4–5)

### 6.1 Wave basics

`v = f·λ`, `ω = 2πf`, `k = 2π/λ`, superposition linear: amplitudes
add, intensity ∝ amplitude². Sound in air `v ≈ 343 m/s` at 20 °C
(temperature dependence shown: `v ≈ 331 + 0.6·T_C`). Example:
440 Hz ⇒ λ = 343/440 ≈ 0.78 m. Light `c = 299,792,458 m/s`;
when scaled for visibility the scale factor is labelled (docs 13)
— bench rays are geometric (instant), wave-tank light scenes use
scaled c and say by how much.

### 6.2 Wave equation solver & stability

`∂²u/∂t² = c²(∂²u/∂x² + ∂²u/∂y²) − γ∂u/∂t`, explicit 5-point
stencil. CFL: `dt ≤ Δx/(c√2)` in 2D. Example: Δx=2 mm, c=0.3 m/s
(tank scale) ⇒ dt ≤ 4.7 ms; solver substeps to satisfy it, HUD
shows dt/grid. Numerical dispersion (short λ travels slower on
grid) documented; guidance λ ≥ 10Δx, UI warns below it. Barriers:
u=0 cells (Dirichlet) or reflective Neumann toggle, labelled.
Absorbing sponge: damping ramp near edges; reflection coefficient
measured in tests (§13), not assumed zero.

### 6.3 Interference & diffraction

Double-slit fringe spacing `Δy = λL/d`. Example: λ=532 nm,
d=0.25 mm, L=1 m ⇒ Δy ≈ 2.13 mm. Path-difference condition
`d sinθ = mλ` (bright), `(m+½)λ` (dark). Single-slit minima
`a sinθ = mλ`; grating `d sinθ = mλ` with sharper orders.
Wave-tank version measures fringe spacing from grid data (probe
line scan + peak finding) vs formula — measured, not asserted.
Coherence note: sources must be phase-locked for stable fringes;
phase slider demonstrates fringe shift; random-phase toggle washes
fringes out (labelled coherence demo).

### 6.4 Standing waves & resonance

String fixed–fixed: `f_n = n/(2L)·√(T/μ)`. Example: T=100 N,
μ=0.01 kg/m, L=1 m ⇒ f₁=50 Hz. Fixed–free: odd harmonics only.
Membrane modes `f_mn ∝ √( (m/a)² + (n/b)² )`. Resonance: driven
oscillator amplitude peak at f₀, Q factor from damping; beats
`f_beat = |f₁−f₂|`. Resonance tube: closed tube `L = λ/4, 3λ/4…`.

### 6.5 Geometric optics

Reflection `θ_i = θ_r`. Snell `n₁sinθ₁ = n₂sinθ₂`. Example:
air→glass n=1.5 at 45° ⇒ θ₂ = asin(sin45°/1.5) ≈ 28.1°.
Critical angle `θ_c = asin(n₂/n₁)`: glass→air ≈ 41.8°; beyond it
TIR (fibre-optic demo scene). Thin lens `1/f = 1/d_o + 1/d_i`,
magnification `m = −d_i/d_o`. Example: f=10 cm, d_o=30 cm ⇒
d_i=15 cm, m=−0.5 (inverted, half size). Lensmaker
`1/f = (n−1)(1/R₁ − 1/R₂ + …)` for Advanced. Mirror equation same
form, sign convention stated in UI help and deep/04. Prism
deviation + dispersion: Cauchy `n(λ) = A + B/λ²` (crown glass
A≈1.504, B≈0.00420 µm²), rainbow order red-least-deviated.

### 6.6 Fresnel & intensity (advanced toggle)

Unpolarised reflectance at interface from Fresnel equations;
normal-incidence `R = ((n₁−n₂)/(n₁+n₂))²` (air–glass ≈4%).
Ray splitting: reflected+refracted children weighted by R/T,
budget-capped, weakest rays pruned with count shown. Beginner mode:
single transmitted/reflected ray, intensity not split, labelled.

### 6.7 Doppler

`f' = f·(v ± v_obs)/(v ∓ v_src)` (sound, medium frame stated).
Example: 440 Hz source approaching at 20 m/s ⇒
f' = 440·343/323 ≈ 467 Hz. Light Doppler (relativistic formula)
shown only as labelled annotation in Advanced, not simulated in
bench rays. Shock/Mach cone when v_src ≥ v: visual + label,
no sonic-boom audio blast (volume guard).

### 6.8 Honest labelling

Scaled c labelled; scalar-wave vs EM stated; geometric-optics
limits (no diffraction at apertures in bench mode — wave tank owns
diffraction); membrane Chladni = eigenmode model; audio tone =
shifted oscillator, not recorded sound field.

## 7. Data models

```ts
interface WaveSourceParams { kind: 'point'|'line'; frequencyHz: number;
  amplitude: number; phaseRad: number; enabled: boolean; }
interface WaveGridParams { gridSize: 256|512|1024; cellM: number;
  waveSpeed: number; damping: number; boundary: 'absorb'|'reflect'; }
interface OpticsComponentParams {
  kind: 'lens'|'mirror'|'prism'|'slab'|'aperture'|'screen'|'source'|'laser';
  focalLengthM?: number; refractiveIndex?: number; // at 587 nm
  dispersion: boolean; radiusM?: number; apertureM?: number;
}
interface RaySettings { rayCount: number; maxBounces: number;
  fresnelSplit: boolean; wavelengthNm: number; }
interface SoundParams { frequencyHz: number; waveform: 'sine'|'square'|'sawtooth';
  sourceSpeed: number; observerSpeed: number; audioEnabled: boolean; }
```

All tunables in typed config/schemas; units SI internally, nm/µm
display for light wavelengths with conversion shown.

## 8. Tools / objects catalog

### 8.1 Palette tools

| toolId | Object | Key params | Notes |
|---|---|---|---|
| `wave.pointSource` | Ripple source | f, amplitude, phase | Draggable in tank |
| `wave.lineSource` | Line source | f, length, angle | Plane waves |
| `wave.barrier` | Barrier | length, slit count/width | Mask editing |
| `wave.string` | String | L, T, μ, ends | Pluck/drive |
| `wave.membrane` | Membrane | size, mode m,n | Eigenmode view |
| `optics.laser` | Laser | λ, power (visual) | Beam + glow by tier |
| `optics.source` | Point/extended source | size, rays | Image formation |
| `optics.lensConvex` | Convex lens | f, diameter, n | Thin-lens + thick visual |
| `optics.lensConcave` | Concave lens | f, diameter, n | Virtual image markers |
| `optics.mirrorPlane` | Plane mirror | size | |
| `optics.mirrorCurved` | Curved mirror | R, concave/convex | |
| `optics.prism` | Prism | apex angle, material | Dispersion rainbow |
| `optics.slab` | Glass slab | thickness, n | Lateral shift demo |
| `optics.aperture` | Aperture/iris | diameter | |
| `optics.screen` | Screen | size | Irradiance image |
| `sound.speaker` | Tone source | f, waveform | Audio after gesture |
| `sound.tube` | Resonance tube | length | §6.4 |

Materials (n at 587 nm): crown glass 1.52, flint 1.62, acrylic 1.49,
water 1.33, diamond 2.42 — editable, source noted in preset data.

### 8.2 Experiment scenes (real files, counted from disk)

1. Two pebbles — interference, quiet lines, phase slider.
2. Double-slit tank — fringe spacing measured vs λL/d.
3. Single-slit & barrier diffraction — Huygens view toggle.
4. Standing string — harmonics, f₁ vs √(T/μ)/2L.
5. Lens bench — image flip through focal point, m readout.
6. Prism rainbow — dispersion order + deviation measurement.
7. Total internal reflection — angle sweep past θ_c, fibre demo.
8. Doppler pass-by — moving source, heard + graphed f′.
9. Beats & resonance tube — f_beat envelope, λ/4 resonance.
10. Laser maze (sandbox) — mirrors + sensor + logic shutter.

## 9. UI interactions

- **Tank**: drag sources/barriers directly; frequency slider with
  musical/plain labels + Hz; strobe freeze button; probe line tool
  draws intensity profile graph across fringes.
- **Bench**: components snap to rail or free-place (toggle); rotate
  handle with angle readout; rays update live while dragging;
  screen shows formed image; click ray segment → angle/normal
  inspector (θ_i, θ_r, n₁, n₂, Snell check line).
- **Sound**: big play/stop (user gesture), frequency slider +
  piano-key helper, moving-source animation synced to audio;
  waveform + spectrum panels; mute always visible.
- **Measurement overlays**: protractor, ruler, focal markers,
  fringe-spacing calipers — toggleable, never forced clutter.
- **Beginner/Advanced**: beginner hides Fresnel split, Cauchy
  coefficients, grid dt; Advanced reveals with model notes.
- Keyboard/touch parity; numeric entry for every slider; `Space`
  play/pause (audio scenes: Space also stops audio immediately).

## 10. Graphics and effects

- Ripple tank: height-displaced glossy surface or top-down colour
  map; caustic-style brightening at crests (visual, labelled);
  sources as glowing dippers bobbing at f (reduced-motion: static).
- Beams: additive line/tube rendering with bloom by tier, colour by
  wavelength (spectral approximation table, labelled), prism fan
  as discrete λ rays (count shown) blending to rainbow on screen.
- Lenses: transmission material, edge highlight, focal markers;
  mirrors: reflective PBR; screen: emissive irradiance texture.
- String: tube geometry updated from 1D solution, node markers;
  membrane: displaced mesh + nodal-line overlay.
- Strobe/flashing: hard caps on flash rate/contrast
  (photosensitivity, docs 21); strobe default off, warning label.
- Deterministic screenshots fa/en × Low/High per experiment.

## 11. Algorithms

- Wave stencil: 5-point Laplacian, two time levels, source injection
  soft (Gaussian footprint) to avoid grid artefacts; barrier mask
  applied each step; sponge damping profile precomputed.
- Fringe measurement: sample probe line, detrend, peak-find with
  parabolic interpolation, spacing = median peak distance, compare
  λL/d with error %.
- Ray intersection: analytic plane/sphere/cylinder/prism; nearest
  hit; Snell vector form with TIR branch; dispersion per-λ child
  rays; screen accumulation grid (irradiance histogram).
- Lens image: ray-traced screen hits are truth; thin-lens formula
  overlay is prediction — panel compares them (aberration visible
  at large aperture is a feature, labelled).
- Audio Doppler: f′ computed from radial velocity each frame,
  smoothed (one-pole) to avoid zipper noise; gain guard limiter.
- String solver: 1D stencil, CFL dt=Δx/c substeps; pluck initial
  triangle; drive at endpoint; FFT-free harmonic readout via
  zero-crossing + known mode projection.

## 12. Edge cases and probable bugs (each needs a test)

- Source frequency so high λ<10Δx: warning + auto grid refinement
  offer; numerical dispersion explained, not hidden.
- Barrier slit narrower than Δx: mask quantisation warning;
  effective slit width displayed.
- Ray exactly at critical angle / grazing incidence: stable branch,
  no NaN; energy R+T=1 within tolerance in Fresnel mode.
- Lens object at focal point: image at infinity handled (parallel
  rays, readout "—", no divide-by-zero).
- Prism ray missing second face / TIR inside prism: traced honestly,
  exit face highlighted.
- Audio: context suspended, device switch, tab hidden → audio
  stops; volume never exceeds guard; no autoplay path exists.
- Doppler source faster than sound: Mach cone visual, f′ formula
  branch guarded (no negative-frequency audio).
- Wave grid resize mid-run: state resampled or reset with notice —
  choose reset-with-notice, test it.
- Ray budget exhaustion in mirror maze: pruning count chip shown.
- Strobe + reduced-motion/photosensitivity settings: strobe
  disabled with explanation.
- RTL mirroring; protractor angles and spectra do not mirror.

## 13. Tests and numeric acceptance

| Test | Setup | Expected | Tol. |
|---|---|---|---|
| Wave speed | tank pulse tracking | v=fλ, grid c | ±2% |
| CFL guard | max f/c config | dt≤Δx/(c√2) always | exact |
| Double-slit tank | known λ,d,L | fringe Δy=λL/d measured | ±5% |
| Light double-slit calc | 532 nm, 0.25 mm, 1 m | Δy≈2.13 mm | ±1% |
| Standing string | T=100, μ=0.01, L=1 | f₁=50 Hz, f₂=100 Hz | ±1% |
| Beats | 440 + 444 Hz | envelope 4 Hz | ±1% |
| Snell | 45° air→n=1.5 | θ₂≈28.1° | ±0.1° |
| Critical angle | glass n=1.5→air | θ_c≈41.8°, TIR beyond | ±0.1° |
| Thin lens | f=10 cm, d_o=30 cm | d_i=15 cm, m=−0.5 (rays+formula) | ±2% |
| Prism order | white ray, crown | red deviated least; Δθ vs Cauchy | ±5% |
| Fresnel normal | air–glass | R≈4.0%, R+T=1 | ±0.2 pt |
| Doppler | 440 Hz, approach 20 m/s | f′≈467 Hz | ±0.5% |
| Resonance tube | closed, f given | peak at L=λ/4 | ±3% |
| Absorbing boundary | pulse to edge | reflected amplitude <5% | gate |
| Determinism | tank + bench fixed steps ×2 | identical hash (CPU paths) | exact |
| No-NaN fuzz | random optics/wave params | all finite | exact |

E2E: guided interference; lens-drag image flip; audio gesture/mute
flow (mocked AudioContext); fa/en RTL screenshots; keyboard-only
experiment 5.

## 14. Performance budgets (CI gates, docs 07)

| Budget | Potato | Low | Medium | High/Ultra |
|---|---|---|---|---|
| Frame time | ≤33 ms | ≤20 ms | ≤16.6 ms | ≤16.6 ms |
| Wave grid | 256² CPU/GPU | 512² | 512² | 1024² |
| Wave substeps/frame | ≤4 | ≤8 | ≤8 | ≤16 |
| Rays traced/frame | 500 | 2,000 | 10,000 | 50,000 |
| Ray bounces | 4 | 6 | 8 | 12 |
| Draw calls (bench scene) | <50 | <80 | <120 | <200 |
| Audio callback | no alloc; <1 ms | same | same | same |

Benchmark fixtures: double-slit tank 512², prism fan 10k rays,
mirror maze, string+membrane scene. >10% regression fails CI.
Adaptive quality cuts grid/rays/bloom before solver correctness,
with visible chip; CPU fallback path benchmarked separately.

## 15. Accessibility and i18n

- fa/en externalised, CI missing-key gate; glossary: wavelength,
  frequency, refraction, focal length in plain words.
- Fringe/angle/image readouts as DOM text; colour of beams always
  paired with λ numeric label; colour-blind-safe tank colour maps.
- Audio is never the only channel: Doppler/beats/resonance all have
  visual graphs; captions/labels for sound events.
- Photosensitivity: strobe caps + opt-in; reduced motion: no
  bobbing dippers/auto-orbit; UI scale 80–150%; ≥44 px targets.
- Keyboard-only bench editing; focus visible; RTL screenshots.

## 16. Risks

| Risk | Mitigation |
|---|---|
| Numerical dispersion taught as physics | λ≥10Δx guidance, warning chip, deep/04 explanation |
| Bench rays imply diffraction included | Labelled geometric model; tank owns diffraction |
| Audio surprises/blasts | Gesture-only, gain guard, mute persistence, Space stops |
| Strobe triggers photosensitivity | Caps, opt-in, settings override disables |
| Rainbow looks wrong (order/spread) | Cauchy data + §13 prism gate |
| GPU/CPU wave paths diverge | Identical stencil, tolerance test, deterministic=CPU |
| Cluttered bench UI | Rail snap, overlays toggleable, beginner ray count low |

## 17. Definition of done and evidence

All evidenced in `PROGRESS.md`:

- [ ] Wave solver GPU+CPU, tank/string/membrane, fringe measurement.
- [ ] Optics bench ray tracer: Snell/TIR/dispersion/Fresnel modes.
- [ ] Sound corner: Doppler/beats/resonance, audio safety verified.
- [ ] All §8.2 experiments open/run; measured-vs-analytic panels.
- [ ] §13 numeric table green.
- [ ] §14 budgets green incl. CPU-fallback benchmark.
- [ ] Sandbox `wave.*`/`optics.*` + logic hooks; laser maze works.
- [ ] Screenshots fa/en × LTR/RTL × Low/High (tank, bench, prism).
- [ ] A11y: keyboard bench, text readouts, strobe/motion guards.
- [ ] Honest labels: scaled c, scalar wave, geometric optics.
- [ ] No stubs/inflated counts; counts from real files.
- [ ] Pushed commit + green CI linked with counts and budgets.

Reviewer reminder: classical waves + geometric optics only; no
Maxwell FDTD, no quantum-optics claims. Needing them is a blocker.
