# Stage 06 — Fluids Lab

> Read first: `AGENTS.md`, docs 00, 02–05, 07–09, 12, 17, 19, 21, 22, and
> `docs/deep/04-gravity-fluids-waves-optics.md` §3 (physics reference).
> This stage only; do not merge with 05 or 07. Thinking level: High.
> Small steps. Done = pushed commit + green CI + `PROGRESS.md` evidence.

## 1. Goal

Deliver the Fluids lab: water you can pour, splash, dam, and float
things in — gorgeous enough to stare at, honest enough to measure.
Two coupled solvers: SPH particles for splashing/filling/buoyancy in
tanks, and a heightfield surface for large pools/oceans. Pressure,
Archimedes, Bernoulli, and laminar-vs-turbulent colouring are
experiments, not decorations. Canvas ≥80%, floating panels,
beginner-first, fa/en RTL, weak-PC-first particle budgets.

Success in one sentence: a beginner pours water into a tank, drops a
wooden block and a steel ball, correctly predicts which floats from
the on-screen density readout, and measures pressure doubling with
depth — unaided.

## 2. Scope

### 2.1 In scope

- WCSPH particle fluid (worker; WebGPU compute enhancement) with
  viscosity, surface-tension approximation, boundary particles,
  two-way coupling to rigid bodies (buoyancy + drag + splash forces).
- Heightfield mode: shallow-water-style surface grid for pool/ocean,
  wave maker, floating bodies via sampled height/buoyancy.
- Tools: pour/emitter, drain, pump, stirrer, wave maker, rain,
  freeze-surface toggle (heightfield), dye injector (advection tracer).
- Experiments: Archimedes/displacement, hydrostatic pressure vs
  depth, Bernoulli tube (Venturi), Torricelli drain jet, communicating
  vessels, laminar/turbulent colouring by local velocity/vorticity.
- Visualisation modes: realistic water, particle view, pressure
  colour map, velocity colour map, dye — switchable without restart.
- Sandbox registration (`fluid.*` tools): tank, emitter, drain, pump
  usable with stage-04 logic (sensor → pump) and mechanics bodies.
- Probes: pressure at a point, flow rate through a section, displaced
  volume, floating draft depth; graphs + CSV (docs 19).

### 2.2 Non-goals

- No Navier–Stokes grid solver (MAC/FLIP/APIC) in this stage; SPH +
  heightfield only. Docs must not claim DNS/LES-grade turbulence.
- No multiphase chemistry, no boiling/condensation phase change
  (thermodynamics lab owns temperature; here density is a parameter).
- No compressible gas dynamics; air is a boundary/buoyancy medium
  with fixed density, labelled.
- No ocean-scale geophysics (Coriolis, tides as fluid forcing) —
  stage 05 owns tidal *forces*; here waves are tank/pool scale.
- No claim that SPH parameters equal real water at particle scale;
  inspector shows model vs real values (docs 12).

## 3. Prerequisites

| Prerequisite | Source | Must be true first |
|---|---|---|
| Sandbox + palette registry + logic wiring | stage 04 | `fluid.*` tools register; sensor→pump works |
| Rapier bodies + materials/density | stage 03 | Floating bodies are ordinary sandbox bodies |
| Worker sim core, fixed dt, snapshots | stage 03, docs 09 | Fluid steps in lockstep, deterministic mode |
| Instanced particles, post chain, tiers | stage 02, docs 05–07 | 100k point sprites path exists for Ultra |
| Probes/graphs/CSV | docs 19 | Pressure/flow probes plug in |

## 4. Detailed tasks (in order)

1. **SPH core (worker)**: neighbour search (spatial hash, cell = h),
   density summation, EOS pressure, viscosity, gravity, boundary
   handling, leapfrog/semi-implicit Euler integration, CFL dt control.
   Headless tests before any rendering.
2. **Rigid coupling**: boundary particles sampled on body surfaces;
   fluid→body force/torque accumulation; body→fluid velocity
   enforcement; stable floating (no jitter explosion) for box/sphere.
3. **Tank & tools**: glass tank object with editable size, emitter
   (rate, speed, direction), drain (sink with rate cap), pump
   (inlet/outlet pair), stirrer paddle, rain volume, dye injector.
4. **Heightfield solver**: grid wave/shallow-water update, wave maker
   paddle, rain ripples, floating-body sampling, foam mask from
   slope/curvature; GPU fragment update with CPU fallback (docs 13
   pattern reused in stage 07 — keep the grid solver shared).
5. **Rendering**: SPH as instanced spheres/sprites by tier with
   depth-based refraction approximation, fresnel, foam at contacts,
   caustics approximation on tank floor; heightfield mesh with
   normal detail, reflection/refraction, shore foam. Metaball-ish
   look via screen-space smoothing on High+, honest particle view
   always one toggle away.
6. **Experiments** (8.2) as real scene files with measurement panels
   showing measured vs analytic side by side with error % (docs 10
   pattern).
7. **Visualisation modes** + colour maps with labelled scales
   (pressure Pa, velocity m/s), colour-blind-safe map option.
8. **Sandbox registration** + logic actions (pump on/off, drain
   open/close, emitter rate) as `action.*` bindings.
9. **Stability/robustness pass**: particle recycling, escape
   handling, density-clamp diagnostics, NaN guard with body/particle
   identification, deterministic mode (fixed dt, seeded emitter).
10. **Performance pass**: tier particle counts, neighbour-search
    profiling, GPU path where available, benchmark fixtures in CI.
11. **Polish**: guided first pour (≤5 steps), screenshots
    fa/en × LTR/RTL × Low/High, sound of splashing optional/off by
    default, never autoplays.

## 5. Architecture

- **Worker SPH**: SoA `Float32Array` particle state (position,
  velocity, density, pressure, type, dye); spatial hash rebuilt each
  step (counting sort, pooled buffers, zero hot-loop allocation).
  Rigid-body coupling forces exchanged with Rapier step in the same
  worker tick ordering: fluid forces → rigid step → boundary update.
- **Heightfield**: ping-pong textures (GPU) or `Float32Array` grids
  (CPU fallback); same update equations both paths; bodies sample
  height/normal on CPU from a readback-throttled copy or analytic
  CPU mirror at lower resolution — document which, per tier.
- **Document**: tank/tools/fluid params are scene objects; particle
  state is simulation state (snapshot ring, docs 09), not saved in
  the scene file except optional "initial fill" description
  (fill box + particle spacing) so scenes reopen identically.
- **Determinism**: fixed dt + seeded emitter jitter + ordered hash
  iteration ⇒ identical hash; GPU compute path is labelled
  non-bit-deterministic (float summation order) and deterministic
  mode forces the worker path.

## 6. Physics model (full treatment: deep/04 §3)

### 6.1 Governing equations (what SPH discretises)

Incompressible-ish Navier–Stokes:
`ρ Dv/Dt = −∇p + μ∇²v + ρg`, `Dρ/Dt = −ρ∇·v`, closed by a weakly
compressible equation of state (WCSPH) instead of a pressure Poisson
solve. The lab states this trade-off plainly: small density
fluctuations (~1%) buy a much simpler, stable solver.

### 6.2 SPH discretisation

Kernel `W(r,h)`: cubic spline or Wendland C2 (config; Wendland
default for stability), support radius `2h`, particle spacing `Δx`,
`h = 1.3Δx` default. Density `ρ_i = Σ_j m_j W_ij`. Pressure from
Tait EOS `p = B[(ρ/ρ₀)^γ − 1]`, `γ = 7`, `B = ρ₀c₀²/γ`, artificial
sound speed `c₀ ≥ 10·v_max` keeps density variation ≲1%.
Momentum: symmetric pressure gradient
`a_i = −Σ_j m_j (p_i/ρ_i² + p_j/ρ_j²) ∇W_ij + viscosity + g`.
Viscosity: Morris laminar term or artificial viscosity α (config,
labelled); XSPH velocity smoothing ε∈[0,0.5] optional, labelled as
numerical smoothing, not physics.

### 6.3 Stability / timestep

`dt ≤ CFL · h / (c₀ + |v|max)`, CFL≈0.25, plus viscous and force
criteria (deep/04 §3.4); dt adapts per step within `[dt_min,dt_max]`
and the HUD shows current dt + particle count. Example: `h=0.02 m`,
`c₀=30 m/s` (v_max≈3) ⇒ `dt ≲ 0.25·0.02/33 ≈ 1.5×10⁻⁴ s` — hence
substepping inside the 120 Hz tick is normal and budgeted (§14),
and lowering c₀ (more compressible, labelled) is the honest
weak-PC lever, not silently fewer physics steps.

### 6.4 Hydrostatics & buoyancy

`p(z) = p₀ + ρg·depth`. Example: 10 m depth ⇒ gauge pressure
`1000·9.81·10 = 98.1 kPa`, absolute ≈199.4 kPa.
Archimedes: `F_b = ρ_fluid·V_submerged·g`. Floating equilibrium draft
fraction = `ρ_body/ρ_fluid`: wood 600 kg/m³ floats 60% submerged;
steel 7,800 sinks; ice 917 floats ~92% submerged. SPH coupling must
reproduce draft within §13 tolerance — this is the lab's core promise.

### 6.5 Bernoulli / Venturi / Torricelli

Steady incompressible streamline: `p + ½ρv² + ρgz = const`.
Example: v 1→2 m/s in water ⇒ Δp = ½·1000·(4−1) = 1,500 Pa drop.
Continuity `A₁v₁ = A₂v₂`. Torricelli jet `v = √(2gh)`:
h=0.45 m ⇒ v≈2.97 m/s. Experiments compare measured (probe-averaged,
with fluctuation band shown) vs analytic — SPH is unsteady, so the
panel shows mean ± spread, never a fake exact match.

### 6.6 Reynolds number & flow regime colouring

`Re = ρvL/μ`. Water μ≈1.0×10⁻³ Pa·s: v=1 m/s, L=0.02 m ⇒
Re=20,000 (turbulent pipe regime). Colouring uses local speed and
vorticity magnitude as *indicators*; copy says "turbulence indicator",
not "turbulence simulation". Pipe-flow preset: Poiseuille profile
check `Q = πR⁴Δp/(8μL)` (R=5 mm, Δp=1 kPa, L=1 m ⇒
Q≈2.45×10⁻⁴ m³/s) in the laminar configuration.

### 6.7 Surface tension & capillarity

Cohesion-force / curvature approximation with coefficient σ
(water–air 0.072 N/m real; model value shown). Capillary length
`λ_c = √(σ/(ρg)) ≈ 2.7 mm` for water — below particle spacing at
most tiers, so droplet behaviour is qualitative; inspector says so.
Contact angle parameter for tank walls (wetting toggle).

### 6.8 Heightfield model

Linearised shallow-water / wave equation on grid:
`∂²η/∂t² = c²∇²η − damping`, `c = √(g·depth)` for pool mode;
explicit update, CFL `dt ≤ Δx/(c√2)`. Labelled: no breaking waves,
no overturning, single-valued surface (no splashes/droplets) — that
is what SPH mode is for. Wave maker imposes η or velocity at paddle
cells; absorbing boundary sponge layer prevents fake reflections
unless "reflective walls" experiment toggle is on.

### 6.9 Honest labelling

Inspector shows: particle spacing vs real molecular scale (model,
not molecules), c₀ vs real sound speed in water (1,480 m/s),
viscosity model vs real μ, density fluctuation %, heightfield
limits. Colour-map scales always labelled with units.

## 7. Data models

```ts
interface FluidParams {
  restDensity: number;        // kg/m3, default 1000
  particleSpacing: number;    // m, tier-scaled, shown to user
  smoothingRatio: number;     // h = ratio * spacing
  soundSpeed: number;         // c0, artificial, labelled
  viscosityModel: 'morris' | 'artificial';
  viscosity: number;          // Pa.s or alpha, per model
  surfaceTension: number;     // N/m model value
  xsph: number;               // 0..0.5 numerical smoothing
  gravityScale: number;       // multiplies scene g
}
interface EmitterParams { ratePerSec: number; speed: number;
  direction: Vec3; spreadDeg: number; dye: number; }
interface TankParams { size: Vec3; wallThickness: number;
  initialFill: { heightM: number } | null; }
interface HeightfieldParams { gridSize: 128|256|512; depthM: number;
  damping: number; reflectiveWalls: boolean; }
```

Particle buffers are simulation state with versioned snapshot format;
scene file stores params + initial fill only (§5). All numbers live
in typed config / param schemas — no magic constants in UI (docs 00).

## 8. Tools / objects catalog

### 8.1 Palette tools (`fluid.*`)

| toolId | Object | Key params | Notes |
|---|---|---|---|
| `fluid.tank` | Glass tank | size, fill height | Boundary particles auto-sampled |
| `fluid.emitter` | Pour spout | rate, speed, direction | Logic-controllable |
| `fluid.drain` | Drain | rate cap, radius | Recycles particles to pool |
| `fluid.pump` | Pump pair | flow rate | Inlet/outlet markers, logic action |
| `fluid.stirrer` | Paddle | ω, size | Rigid body with motor |
| `fluid.rain` | Rain volume | rate, drop speed | Recycled particles |
| `fluid.waveMaker` | Wave paddle | amplitude, frequency | Heightfield + SPH boundary motion |
| `fluid.dye` | Dye injector | colour, rate | Tracer advection |
| `fluid.pool` | Heightfield pool | size, depth, grid | §6.8 |
| `fluid.pipe` | Pipe section | radius, length | Bernoulli/Poiseuille scenes |
| `fluid.venturi` | Venturi tube | throat ratio | Pressure taps pre-placed |
| `fluid.float` | Buoy / float | density preset | Draft readout attached |

Material density presets for floating bodies: cork 240, wood 600,
ice 917, plastic 950, aluminium 2,700, steel 7,800 kg/m³ — editable,
shown next to the float/sink prediction before dropping.

### 8.2 Experiment scenes (real files, counted from disk)

1. Float or sink? — density ladder drop test with prediction prompt.
2. Pressure vs depth — probe column, p–depth graph vs ρgh line.
3. Archimedes — displacement tank, overflow volume vs submerged V.
4. Bernoulli Venturi — pressure taps, measured vs analytic panel.
5. Torricelli tank — jet range vs √(2gh) prediction.
6. Communicating vessels — levels equalise; unequal-density variant.
7. Wave pool — wave maker frequency vs wavelength, c=√(g·depth).
8. Laminar vs turbulent — dye in pipe, Re readout, colouring toggle.
9. Dam break — SPH classic; front position vs time graph.
10. Sandbox starter — sensor + pump keeps tank level (logic demo).

## 9. UI interactions

- **Pour**: hold-to-pour button + draggable spout; rate slider in
  plain language ("gentle / strong") with L/s numeric in Advanced.
- **Drop test**: drag body over tank, ghost shows predicted draft
  line from densities before release — prediction first, then truth.
- **Probes**: drag pressure probe through fluid, live Pa readout +
  depth; pin probes; graph panel overlays analytic line.
- **Mode switch**: SPH tank ↔ heightfield pool are scene types;
  visualisation mode (realistic/particles/pressure/velocity/dye) is
  a floating segmented control, never buried in settings.
- **Time**: play/pause/step/slow-motion (splash in slow-mo is the
  delight feature); rewind via snapshots.
- **Inspector**: fluid params with model-vs-real pairs (§6.9);
  beginner shows density, thickness (viscosity), pour rate only.
- **Warnings as chips**: particle cap reached (emitter pauses,
  explained), density fluctuation high (c₀ guidance), body escaped
  tank (return action).
- Keyboard/touch parity with stage 04; `Space` play/pause; probe
  placement keyboard-accessible via body/probe list.

## 10. Graphics and effects

- SPH water: instanced spheres (Low) → screen-space smoothed surface
  with refraction/fresnel (Medium+) → thickness-based absorption
  tint (High+). Foam particles at high-curvature/contact, splash
  droplets are real SPH particles, not sprites faking physics.
- Caustics approximation projected on tank floor/pool bottom,
  tier-gated; god-ray volumetrics only High+ (docs 05).
- Heightfield: displaced mesh, normal detail maps, reflection probe,
  shore/contact foam mask, underwater fog tint when camera dips.
- Glass tank: transmission material by tier, thickness refraction
  High+; Potato uses transparent tint + edge highlights (still pretty,
  honestly cheaper).
- Dye: per-particle colour advected with fluid; dye mixing is
  numerical diffusion and the experiment panel says so.
- Colour maps: perceptually uniform, colour-blind-safe option,
  labelled scale bars with units; never rainbow-by-default.
- Deterministic screenshots fa/en × Low/High per experiment scene.

## 11. Algorithms

- Neighbour search: uniform grid hash, cell = 2h support, counting
  sort into pooled arrays; neighbour lists rebuilt per step (no
  Verlet lists — simplicity + determinism first).
- Boundary: static/dynamic boundary particles with density
  contribution (Akinci-style) or ghost pressure extrapolation —
  choose one, document in deep/04, test hydrostatic rest state.
- Coupling: boundary-particle force summation to rigid body with
  torque about centre of mass; clamp per-step impulse to avoid
  explosion when a body slams in (documented clamp, chip if hit).
- Emitter/drain recycling: free-list particle pool; total particle
  count hard-capped by tier; emitter rate limited by pool, visibly.
- Heightfield update: 5-point Laplacian explicit scheme, sponge
  boundaries, GPU ping-pong or CPU typed arrays, identical math.
- Pressure probe: kernel-weighted average of nearby particle
  pressures (same W), with sample count shown; dry probe reads
  atmospheric, labelled.
- Flow-rate probe: Σ v·n over particles crossing section plane per
  unit time, smoothed with stated window.

## 12. Edge cases and probable bugs (each needs a test)

- Fluid escaping tank (fast jet, thin wall): boundary thickness ≥
  support radius enforced in schema; escaped particles recycled,
  counted, never leak/NaN (docs 12).
- Body dropped from height into shallow fluid: coupling clamp,
  no explosion, splash contained or recycled.
- Emitter inside a solid body / drain with no fluid: no-op with
  hint chip, no negative particle counts.
- Viscosity extreme (honey preset μ×1000): dt criteria adapt;
  stability or explicit "too thick for this particle size" guidance.
- Zero-gravity fluid: surface tension dominates, blob forms;
  pressure probe reads ~uniform; no division by g anywhere.
- Tank resized smaller than fluid volume: overflow handled by
  recycling + warning, not compression explosion.
- Heightfield + SPH in one scene: allowed as separate volumes;
  interaction between them is *not* simulated and UI says so.
- Particle count vs tier change mid-run: resampling preserves
  volume/mass within tolerance or refuses until paused (choose,
  document, test).
- Deterministic replay with emitter: seeded jitter hash-equal.
- Worker crash / GPU context loss: snapshot restore + toast.
- RTL mirroring; colour-map scale bars do not mirror numerically.

## 13. Tests and numeric acceptance

| Test | Setup | Expected | Tol. |
|---|---|---|---|
| Hydrostatic rest | tank settled 2 s | max \|v\| < 0.01·√(g·depth); ρ fluct. <1% | gate |
| Pressure vs depth | probes at 0.25/0.5/1.0 m | p=ρgh gauge (2.45/4.9/9.81 kPa) | ±5% |
| Draft: wood | 600 kg/m³ box, settled | 60% submerged | ±3 pts |
| Draft: ice | 917 kg/m³ | ~92% submerged | ±3 pts |
| Sink: steel | 7,800 kg/m³ | rests on floor, F_b=ρVg readout | ±5% |
| Archimedes | displacement scene | overflow V = submerged V | ±5% |
| Torricelli | h=0.45 m | jet v≈2.97 m/s (probe mean) | ±10% |
| Venturi | A ratio 2:1 | Δp vs Bernoulli §6.5 | ±15% mean |
| Communicating vessels | two tanks, settled | level diff < 1 spacing | gate |
| Dam break | standard column | front x(t) within published band (deep/04) | band |
| Heightfield wave | depth 0.5 m | c=√(g·0.5)≈2.21 m/s from crest tracking | ±5% |
| Mass conservation | emitter+drain balanced 30 s | particle count drift 0 (pool) | exact |
| Determinism | pour scene fixed dt ×2 | identical hash | exact |
| No-NaN fuzz | random tools/params 10k steps | all finite | exact |

Tolerances are looser than mechanics/orbits on purpose and the docs
explain why (unsteady, weakly compressible, finite particles) —
honest error bars beat fake precision. E2E: guided first pour;
float-or-sink prediction flow; fa/en RTL screenshots; keyboard-only
experiment 1.

## 14. Performance budgets (CI gates, docs 07/12)

| Budget | Potato | Low | Medium | High/Ultra |
|---|---|---|---|---|
| Frame time | ≤33 ms | ≤20 ms | ≤16.6 ms | ≤16.6 ms |
| SPH particles | 2,000 | 8,000 | 30,000 | 60k / 100k |
| SPH substeps per 120 Hz tick | ≤4 | ≤6 | ≤8 | ≤12 |
| Heightfield grid | 128² | 256² | 256² | 512² |
| Draw calls (tank scene) | <50 | <80 | <120 | <200 |
| Worker step (30k, Medium ref) | — | — | <6 ms | <6 ms |

Benchmark fixtures: dam break 30k, pour-into-tank, floating fleet
(20 bodies), wave pool 256². >10% regression fails CI. Adaptive
quality lowers particle count/surface smoothing before solver dt
accuracy, with a visible chip; user override persists. Memory:
particle buffers preallocated at tier cap, asserted in perf test.

## 15. Accessibility and i18n

- fa/en externalised, CI missing-key gate; glossary: buoyancy,
  viscosity, pressure, density in plain words with everyday examples.
- Colour maps have numeric scale + pattern/label alternatives;
  float/sink never colour-only (icon + text prediction).
- Screen-reader text for probe values on pause/change; experiment
  measured-vs-analytic panel is real DOM table.
- Reduced motion: slow-mo default off, splash camera shake none,
  panel animation instant. Photosensitivity: foam/caustics flicker
  capped. Sound optional, off default, volume guard, mute persists.
- Keyboard-only experiment completion; UI scale 80–150%; ≥44 px
  targets; RTL screenshot-tested.

## 16. Risks

| Risk | Mitigation |
|---|---|
| SPH jitter/explosion destroys trust | Rest-state gate test, coupling clamps, NaN guard naming culprit |
| Weak PC melts at 30k particles | Tier caps, c₀ lever labelled, adaptive quality + chip |
| Users expect molecular realism | Model-vs-real inspector pairs; particle view toggle |
| Buoyancy draft visibly wrong | §13 draft gates are release blockers |
| Heightfield/SPH confusion | Scene-type labelling; limits stated in UI |
| GPU path diverges from worker | Deterministic mode forces worker; tolerance tests both paths |
| Dye mixing oversold as diffusion physics | Labelled numerical mixing in panel |

## 17. Definition of done and evidence

All evidenced in `PROGRESS.md`:

- [ ] WCSPH + heightfield solvers, coupling, tools, recycling.
- [ ] All §8.2 experiments open/run; measured-vs-analytic panels live.
- [ ] §13 numeric table green (draft/pressure gates are blockers).
- [ ] §14 budgets green incl. 30k-particle Medium benchmark.
- [ ] Sandbox `fluid.*` + logic actions; sensor→pump demo works.
- [ ] Visualisation modes + labelled colour scales.
- [ ] Screenshots fa/en × LTR/RTL × Low/High (tank, pool, Venturi).
- [ ] A11y: keyboard experiment, text probes, reduced motion.
- [ ] Honest model-vs-real labels (§6.9) present.
- [ ] No stubs/inflated counts; counts from real files/particles.
- [ ] Pushed commit + green CI linked with counts and budgets.

Reviewer reminder: SPH + heightfield only; no grid NS solver, no
phase change. Needing them is a blocker, not a licence.
