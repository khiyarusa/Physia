# Stage 05 — Gravity and Orbits

> Read first: `AGENTS.md`, docs 00, 02–05, 07–09, 11, 17, 19, 21, 22, and
> `docs/deep/04-gravity-fluids-waves-optics.md` §1–2 (physics reference).
> This stage only; do not merge with 04 or 06. Thinking level: High.
> Small steps. Done = pushed commit + green CI + `PROGRESS.md` evidence.

## 1. Goal

Deliver the Gravity & Orbits lab: real Newtonian N-body gravity the user can touch — place a star,
drag a velocity arrow, watch the predicted orbit draw itself live, let go, and fly. From an apple
falling to a galaxy collision, with honest scale/time labelling at every step: the user always knows
what is real, what is scaled, and by how much. Canvas ≥80%, floating glass panels, beginner-first,
fa/en RTL.

Success in one sentence: a beginner puts a planet around a star in under a minute, sees why it falls
*around* instead of *in*, and can read its period and check it against Kepler's law on screen.

## 2. Scope

### 2.1 In scope

- N-body simulator: direct O(N²) summation for small N, Barnes–Hut
octree for large N, in a Web Worker (WebGPU compute enhancement where available, identical results
within tolerance).
- Symplectic integrators: leapfrog (kick-drift-kick) default, Yoshida
4th-order option; documented energy behaviour (deep/04 §2).
- Orbit editor: place body, drag velocity vector, live predicted
trajectory (integrated preview, not a drawn ellipse fake), Kepler elements readout (a, e, period,
periapsis/apoapsis).
- Presets: Earth–Moon, solar system (scaled, labelled), binary stars,
figure-8 three-body, galaxy collision, Lagrange points demo, Hohmann transfer mission scene.
- Spacetime curvature grid + gravitational lensing visual, both
explicitly labelled visual models (not GR solvers).
- Tidal-force demo; Roche-limit indicator; escape-velocity readout.
- Collisions/mergers between gravitating bodies (inelastic merge with
momentum conservation), softening parameter exposed and documented.
- Time controls with labelled compression (1× … 10⁷×), trails,
barycentre marker, reference-frame switch (inertial / follow body / rotating frame for Lagrange
demo).
- Sandbox integration: gravity tools register into the stage-04
palette (`grav.*` toolIds); sandbox uniform-gravity scenes unchanged.
- Probes/graphs: distance, speed, specific energy, angular momentum,
period measurement; CSV export.

### 2.2 Non-goals

- No general-relativity solver. No claim that the grid/lensing visuals
solve Einstein's equations; copy must say "visual model" (docs 00/11).
- No relativistic corrections (Mercury perihelion precession from GR)
presented as simulated; if shown, it is a labelled annotation only.
- No fluid/gas dynamics in galaxy preset: stars are collisionless
point masses (plus optional dark-matter halo potential, labelled).
- No spacecraft engineering (propellant, staging) beyond impulse
Δv burns in the Hohmann scene.
- No ephemeris-grade accuracy claims: preset initial conditions are
textbook values, stated with source and epoch in the preset file.
- No fluids/waves/E&M/thermo content (stages 06+).

## 3. Prerequisites

| Prerequisite | Source | Must be true first |
|---|---|---|
| Sandbox builder, palette registry, scene IR v2 | stage 04 | `grav.*` tools can register; save/load round-trips |
| Sim core: fixed dt, snapshots, rewind, probes | stage 03, docs 09 | Deterministic mode hash-tested |
| Renderer tiers, instancing, trails, screenshot mode | stage 02, docs 05–07 | 10k instanced points at Medium budget |
| Inspector schema forms, fa/en, RTL, glossary | stages 01/04, docs 21 | Numeric fields with SI units + human formatting |
| Typed config | docs 00, 07 | G, softening, θ, dt all configurable, none buried |

## 4. Detailed tasks (in order)

1. **Units & scaling layer.** Internal SI always. Display scaling
(km, AU, Earth masses, days/years) is a view transform with the scale factor always visible in a
corner chip. Presets declare `lengthScale`, `timeScale`, `massScale` explicitly; a preset that hides
scaling fails review.
2. **Direct N-body core** in worker: pairwise forces, softening,
leapfrog KDK, energy/angular-momentum diagnostics per step.
3. **Barnes–Hut octree**: build, centre-of-mass aggregation, opening
criterion `s/d < θ` (θ config, default 0.7), force walk; auto-switch direct↔BH by N (config
threshold, default 512) with the active method shown in the HUD.
4. **Integrator options**: leapfrog default; Yoshida-4 for accuracy
mode; adaptive substepping near close approaches (timestep criterion §6.5) with a visible "slowing
time near close approach" indicator — never silent time distortion.
5. **Orbit editor**: click-place body, drag velocity arrow (length =
speed, live numeric readout), predicted trajectory integrated with the same integrator/softening as
the live sim, apoapsis/periapsis markers, bound/unbound colour + label (specific energy sign).
6. **Kepler readout**: elements from state vectors (§6.3), period,
vis-viva speed at periapsis/apoapsis, escape speed at current r.
7. **Presets** (section 8.2) as real scene files with sourced initial
conditions; each opens, runs 1 period, and passes its §13 check.
8. **Mergers & collisions**: overlap ⇒ merge conserving mass, momentum,
and (documented) discarding relative KE as "heat" readout; optional bounce mode for the apple-drop
demo. Fragmentation is out of scope.
9. **Spacetime grid + lensing visual**: heightfield `z ∝ −Σ GM/(r+ε)`
style potential-well surface (labelled), lensing as screen-space distortion around massive bodies
(labelled, toggleable, off on Potato).
10. **Reference frames & camera**: inertial, follow-body (camera
co-moving), rotating frame (Lagrange preset) with fictitious-force note; barycentre marker; trails
with fade, per-body toggle.
11. **Sandbox registration**: star/planet/asteroid tools, gravity
preset scenes in gallery; mixed scene (sandbox bodies under N-body gravity) documented interaction:
rigid bodies feel summed point-mass gravity at their centre of mass; tidal torque on extended bodies
is *not* modelled and the inspector says so.
12. **Performance & polish**: GPU point sprites/instancing for star
fields, trail buffer pooling, screenshots fa/en × Low/High, guided first orbit (≤5 steps).

## 5. Architecture

- **Worker solver**: structure-of-arrays `Float64Array` state
(positions, velocities, masses) — float64 for orbital accuracy; render interpolation consumes
float32 snapshots. Zero allocation in the step loop; octree nodes pooled.
- **Preview integrator**: orbit-editor prediction runs the same force
model on the main thread for one test body against frozen others (labelled "prediction assumes
others fixed" when N>2), or in the worker for full N-body preview on High tier. Preview step count
and horizon are config; preview never mutates live state.
- **Document**: bodies are scene objects (`grav.body` with mass,
radius-for-display, initial velocity); presets are ordinary scene files. Display radius is decoupled
from physical radius and the inspector shows both ("drawn 200× larger so you can see it").
- **Diagnostics bus**: energy, angular momentum, barycentre drift
computed in worker, streamed at 10 Hz to HUD/graphs; drift alarm threshold in config turns the
readout amber with an explanation.

## 6. Physics model (full treatment: deep/04 §1–2)

### 6.1 Newtonian gravity with softening

`a_i = −Σ_j G m_j (r_i − r_j) / (|r_i − r_j|² + ε²)^(3/2)`, `G = 6.67430×10⁻¹¹` SI (CODATA, config-
overridable for scaled presets where G is folded into units — and labelled when it is). Softening ε
removes the r→0 singularity; default ε = 0 for preset two-body scenes (exact Kepler), ε > 0
documented for dense systems. Close-approach handling must never produce NaN/Infinity (docs 11).

### 6.2 Two-body / Kepler

Circular speed `v_c = √(GM/r)`; escape `v_esc = √(2GM/r) = √2·v_c`; period `T = 2π√(a³/GM)`; vis-
viva `v² = GM(2/r − 1/a)`; specific energy `ε = v²/2 − GM/r` (bound iff ε<0); specific angular
momentum `h = |r × v|`. Worked examples (tests must reproduce):

- LEO: r = 6,771 km, μ⊕ = 3.986×10¹⁴ m³/s² → v_c ≈ 7.67 km/s,
T ≈ 92.4 min.
- Earth surface escape: √(2μ/R⊕) ≈ 11.19 km/s.
- Geostationary: T = 86,400 s ⇒ a = (μ(T/2π)²)^⅓ ≈ 42,241 km
(altitude ≈ 35,870 km over equator, readout shows both).
- Earth–Moon: a = 384,400 km, T ≈ 27.3 d (preset check ±1%).

### 6.3 Orbital elements from state vectors

`h = r × v`; eccentricity vector `e = (v × h)/μ − r̂`; `a = 1/(2/r − v²/μ)`; periapsis `a(1−e)`,
apoapsis `a(1+e)`; inclination from `h`. Degenerate cases: e≈0 (circular — periapsis undefined,
display "—"), e≥1 (hyperbolic — period/apoapsis "—", label "escaping"), r≈0 guarded.

### 6.4 Integrators and error behaviour

Leapfrog KDK is symplectic: energy error oscillates, does not drift secularly, for fixed dt.
Yoshida-4 composes leapfrog steps (coefficients `w₁ = 1/(2−2^⅓)`, `w₀ = −2^⅓/(2−2^⅓)`). Explicit
Euler is forbidden in this lab (energy spirals — demonstrate in deep/04, never ship). dt guidance:
`dt ≤ T_min/200` for the shortest orbit present; UI warns when user dt violates it.

### 6.5 Adaptive substepping (close approaches)

Criterion per body pair/body: `dt ≤ η·√(ε_soft³/(GM))`-style free-fall criterion and `dt ≤
η·r/v_rel` (η config, default 0.02), global dt = min over bodies, clamped to `[dt_min, dt_max]`;
hitting `dt_min` shows the amber "accuracy limited" chip. Deterministic mode disables adaptivity
(fixed dt) for replay hash equality.

### 6.6 Barnes–Hut approximation

Cell of size s at distance d treated as point mass at its centre of mass when `s/d < θ`. θ=0
recovers direct summation (test). Force error vs direct measured in CI on a Plummer sphere fixture:
RMS relative error <1% at θ=0.7 (gate, §13). Momentum conservation is approximate under BH (Newton's
third law not pairwise) — barycentre drift readout makes this visible; docs state it plainly.

### 6.7 Tides and Roche limit

Tidal acceleration across body radius R at distance d from mass M: `a_tide ≈ 2GMR/d³`. Moon on
Earth: ≈1.1×10⁻⁶ m/s² (demo readout). Fluid Roche limit `d ≈ 2.44 R_primary
(ρ_primary/ρ_satellite)^⅓`, rigid-body `≈1.26 R (ρ_p/ρ_s)^⅓`; indicator only — bodies do not
actually disrupt in this stage, and copy must not imply they do.

### 6.8 Lagrange points (rotating frame demo)

L1–L5 positions computed numerically for the preset mass ratio (collinear points via quintic root-
find / Newton iteration; L4/L5 equilateral). Stability note: L4/L5 stable for mass ratio ≲0.0385.
Rotating-frame view labels centrifugal/Coriolis as frame effects.

### 6.9 Hohmann transfer

`Δv₁ = √(μ/r₁)(√(2r₂/(r₁+r₂)) − 1)`, `Δv₂ = √(μ/r₂)(1 − √(2r₁/(r₁+r₂)))`, transfer time
`π√(((r₁+r₂)/2)³/μ)`. LEO→GEO example in deep/04; mission scene checks user burns against these
numbers (±5% = success).

### 6.10 Honest labelling

Scale chip always visible when lengths/times/masses are scaled; "visual model" tag on grid/lensing;
softening value in Advanced inspector; BH vs direct indicator; energy-drift readout. Marketing copy
never claims GR simulation (docs 00).

## 7. Data models

```ts
interface GravBodyParams {
  massKg: number;            // > 0, schema-clamped
  displayRadiusM: number;    // drawn size, decoupled, labelled
  physicalRadiusM?: number;  // for collision/Roche, optional
  initialVelocity: Vec3;     // m/s, inertial frame
  color: string; trail: boolean;
  fixed: boolean;            // pinned (infinite-mass approx, labelled)
}
interface GravityEnv {
  G: number;                 // SI or scaled-units value, labelled
  softeningM: number;
  method: 'auto' | 'direct' | 'barnes-hut';
  theta: number;             // BH opening angle
  integrator: 'leapfrog' | 'yoshida4';
  dtSeconds: number;         // base step before substepping
  collisions: 'merge' | 'bounce' | 'pass';
  timeScale: number;         // labelled compression
  frame: 'inertial' | 'follow' | 'rotating';
}
```

Preset file adds `meta.preset { source, epoch, lengthScale, timeScale, massScale, notesFa, notesEn
}`; missing source fails the preset lint test. Worker state is SoA typed arrays; snapshot format
versioned with the sim core (docs 09).

## 8. Tools / objects catalog

### 8.1 Palette tools (`grav.*`, registered into sandbox)

| toolId | Object | Key params | Notes |
|---|---|---|---|
| `grav.star` | Star | mass (M☉ display), display radius | Emissive + point light budget |
| `grav.planet` | Planet | mass, velocity arrow | PBR sphere, atmosphere rim by tier |
| `grav.moon` | Moon/small body | mass, velocity | |
| `grav.asteroid` | Asteroid | mass, spin (visual) | Instanced rock geometry |
| `grav.blackhole` | Black hole (visual) | mass | Accretion disc + lensing visual, labelled model |
| `grav.comet` | Comet | mass, velocity | Tail points away from brightest star; labelled visual |
| `grav.testParticle` | Test particle | velocity | Massless: feels gravity, exerts none |
| `grav.burnMarker` | Δv burn | Δv vector, trigger time/sensor | Hohmann scene + sandbox logic |
| `grav.lagrangeMarker` | L-point marker | primary/secondary refs | Computed, not simulated |

### 8.2 Presets (real files, sourced, counted from disk)

1. Apple drop — uniform-g vs inverse-square comparison toggle.
2. Earth–Moon (+ optional test-particle at L4/L5).
3. Inner solar system — Sun + Mercury…Mars, scaled radii labelled.
4. Full solar system — 8 planets, time compression labelled.
5. Binary stars — equal mass, circular, barycentre marker.
6. Figure-8 three-body — equal masses, known initial conditions.
7. Galaxy collision — 2×5,000 stars BH, labelled collisionless.
8. Hohmann LEO→GEO mission — two burns, Δv budget readout.
9. Lagrange playground — Sun–Earth rotating frame, L1–L5 markers.
10. Escape velocity — launch speed slider vs v_esc threshold.

## 9. UI interactions

- **Place & throw**: click empty space places body at camera focal
plane (depth adjustable with scroll while placing); drag from body draws velocity arrow; arrow tip
shows speed + bound/escaping label; release commits (or Enter/Esc). Touch: tap place, drag arrow,
two-finger orbit never conflicts (mode-aware gestures).
- **Predicted trajectory**: live polyline + peri/apo markers while
dragging; fades beyond one period; dashed when preview horizon truncates (honest incompleteness).
- **Inspector**: mass with unit switcher (kg / Earth / Sun), velocity
components (Advanced), Kepler elements, specific energy, escape speed here, "make circular" and
"make escape" fix-it buttons that set velocity from formulas (shown before applying).
- **Time**: play/pause/step/speed ladder with compression label
("1 s = 1 day"), rewind via snapshot ring, slow-motion near periapsis toggle (labelled, off in
deterministic mode).
- **Selection/follow**: click body → inspector + optional follow cam;
double-click focuses; body list panel for crowded systems with fa/en search.
- **Trails**: per-body toggle, global length (in periods or seconds),
fade; trail of selected body highlighted.
- **Warnings as chips, not dialogs**: accuracy-limited, energy drift,
bodies merged, escaping body (with "bring back" undo action).

## 10. Graphics and effects

- Stars: emissive core + bloom (tier), corona sprite, light budget —
only N brightest bodies cast real lights (config, default 3); others are emissive-only, and the docs
say so.
- Planets: PBR with procedural/preset textures from repo assets,
atmosphere fresnel rim (Medium+), night-side city glow only where preset data exists (Earth) — no
invented detail presented as data.
- Star fields / galaxy: instanced points with size attenuation,
velocity-tinted option; 10k bodies interactive at Medium (docs 11), graceful count reduction by tier
with visible count chip.
- Spacetime grid: displaced line grid, smooth normals, labelled;
lensing: screen-space distortion pass High+ only, photosensitivity and reduced-motion guards, off by
default on Low/Potato.
- Trails: pooled line buffers, additive fade; orbit prediction:
dashed line + markers; barycentre cross marker.
- Background: subtle starfield + nebula gradient per preset; never
so bright it hides bodies; deterministic screenshot mode respected.

## 11. Algorithms

- Direct force: symmetric pairwise loop (i<j) for exact momentum
conservation in direct mode; SoA layout; optional SIMD-friendly unrolling — correctness first,
profile before optimising.
- Octree: Morton-order or recursive subdivision build O(N log N),
pooled nodes, iterative stack walk (no recursion depth risk).
- Preview integration: same force code path, capped steps
(config, default 2,000) with horizon label.
- Kepler solver for annotation ellipse (mean→eccentric anomaly,
Newton iteration, convergence guard e→1) — annotation only; the simulated path is always the
integrator's.
- Merger detection: spatial hash broadphase on physical radii;
merge conserves mass/momentum; event logged with ΔKE readout.
- Lagrange collinear points: Newton iteration on the quintic with
bracketed fallback; residual tolerance 1e-10 relative.
- Snapshot/rewind: reuse docs 09 ring; BH tree rebuilt per step,
never snapshotted.

## 12. Edge cases and probable bugs (each needs a test)

- Two bodies spawned at identical position: softening/clamp prevents
NaN; merger or separation resolves; warning chip explains.
- Velocity exactly v_esc: ε≈0 classification stable (hysteresis band
in label, formula shown).
- Extremely eccentric orbit (e=0.99): substepping engages, periapsis
passage accurate to §13 tolerance or accuracy chip shows.
- Fixed (pinned) body + free body: labelled infinite-mass approx;
momentum readout excludes pinned body with a note.
- Time compression 10⁷× with dt too large: dt guidance warning;
sim slows rather than silently degrading (substep cap + chip).
- Body escaping to 10⁶× system size: float64 state fine; render
origin rebasing (floating origin) prevents jitter; "lost body" list entry with return-to-system
action.
- Galaxy preset on Potato: body count reduced by tier with chip;
physics method/θ unchanged; no silent preset alteration.
- Merge cascade (many bodies one point): single merged body, mass =
sum, no NaN, event count correct.
- Rotating frame + follow camera combined: refused combination with
explanation, or defined precedence — pick one, test it.
- Preset with scaled G: inspector shows scaled value + real G;
switching to SI rescales consistently or refuses with reason.
- Worker crash mid-run: restore last snapshot, toast, no white screen.
- RTL: panels mirror; velocity arrow drag and numeric fields do not.

## 13. Tests and numeric acceptance

| Test | Setup | Expected | Tol. |
|---|---|---|---|
| Circular orbit | LEO §6.2, 10 periods, dt=T/500 | r stays ±0.1%, T=92.4 min | ±0.5% |
| Kepler III | a = 1, 4, 9 units | T ratios 1 : 8 : 27 | ±0.5% |
| Escape | v = 1.01 v_esc / 0.99 v_esc | unbound / bound (ε sign) | exact sign |
| Ellipse elements | e=0.5 orbit state vectors | a, e, peri, apo recovered | ±0.1% |
| Energy (leapfrog) | e=0.6, 100 periods | bounded oscillation, no secular drift >0.1% | gate |
| Yoshida-4 vs leapfrog | same setup/dt | error ≥10× smaller | gate |
| BH force error | Plummer fixture, θ=0.7 | RMS rel. error <1% vs direct | gate |
| BH θ=0 | any fixture | equals direct | 1e-12 rel. |
| Figure-8 | preset ICs, 1 period | returns near start (documented tol.) | preset file |
| Binary barycentre | equal masses | barycentre drift <1e-9·a (direct) | gate |
| Merger | head-on equal masses | p conserved, v=mean, ΔKE reported | ±0.1% |
| Earth–Moon preset | 1 month sim | T≈27.3 d | ±1% |
| Hohmann numbers | LEO→GEO | Δv₁, Δv₂, transfer t vs §6.9 | ±1% |
| Tidal readout | Moon/Earth values | ≈1.1×10⁻⁶ m/s² | ±5% |
| Determinism | binary preset, fixed dt, 2 runs | identical hash | exact |
| No-NaN fuzz | random bodies/velocities, 10k steps | all finite | exact |

E2E: guided first orbit; drag-velocity prediction matches flown path (Hausdorff distance under
tolerance for 1 period, two-body case); preset open/run checks; fa/en RTL screenshots; keyboard-only
orbit creation via numeric velocity entry.

## 14. Performance budgets (CI gates, docs 07)

| Budget | Potato | Low | Medium | High/Ultra |
|---|---|---|---|---|
| Frame time | ≤33 ms | ≤20 ms | ≤16.6 ms | ≤16.6 ms |
| N-body bodies interactive | 500 | 2,000 | 10,000 | 50,000 (GPU) |
| Direct-mode bodies @120 Hz | 128 | 256 | 512 | 512 (then BH) |
| Preview recompute while dragging | <8 ms | <8 ms | <4 ms | <4 ms |
| Trail points total | 20k | 50k | 200k | 500k |
| Draw calls (solar preset) | <60 | <90 | <120 | <200 |

Benchmark fixtures: solar preset, galaxy 10k BH step time, figure-8 accuracy run, preview-drag
latency. >10% regression fails CI. Worker step budget reported per method; adaptive quality reduces
trail/star counts before touching integrator accuracy, and says so.

## 15. Accessibility and i18n

- fa/en strings externalised, CI missing-key gate; glossary for
apoapsis/periapsis/barycentre/softening etc. in plain language.
- Scale/time chips readable by screen reader; body list is a real
listbox; Kepler readout has text alternative updated on pause (not spammed every frame).
- Keyboard: place body at focal point, arrow keys set velocity
vector components, numeric entry always available; focus visible.
- Colour-blind-safe bound/escaping indication (icon + label, not
colour alone); reduced motion kills attract orbit and lensing animation; photosensitivity guard on
bloom flashes at mergers.
- UI scale 80–150%, touch targets ≥44 px, RTL screenshot-tested.

## 16. Risks

| Risk | Mitigation |
|---|---|
| Users read scaled visuals as real sizes | Persistent scale chip; display vs physical radius in inspector |
| BH momentum drift looks like a bug | Barycentre/drift readouts + plain explanation; direct mode one click away |
| Eccentric orbits blow up energy | Substep criterion, dt guidance, accuracy chip, Yoshida option |
| Galaxy preset melts weak GPUs | Tier body caps with visible count; points not meshes |
| "Spacetime grid" oversold as GR | "Visual model" labelling everywhere; copy review checklist |
| Preview ≠ flown path erodes trust | Same integrator/softening; frozen-others caveat labelled for N>2 |
| Float32 render jitter at AU scales | Float64 state + floating-origin rebasing |

## 17. Definition of done and evidence

All evidenced in `PROGRESS.md`:

- [ ] Direct + BH solvers, leapfrog + Yoshida-4, substepping, mergers.
- [ ] Orbit editor with live prediction and Kepler readout; guided
first orbit completable unaided (scripted path + screenshots).
- [ ] All §8.2 presets open/run/pass §13 checks; sources in files.
- [ ] Scale/time/method/softening labelling visible; grid/lensing
tagged visual models.
- [ ] §13 numeric table green; no-NaN fuzz green.
- [ ] §14 budgets green incl. 10k-body Medium benchmark.
- [ ] Sandbox `grav.*` registration; mixed-scene limitation labelled.
- [ ] Screenshots fa/en × LTR/RTL × Low/High (editor, solar, galaxy).
- [ ] A11y: keyboard orbit creation, text readouts, reduced motion.
- [ ] No stubs/inflated counts; preset/body counts from real files.
- [ ] Pushed commit + green CI linked with test counts and budgets.

Reviewer reminder: Newtonian gravity only; GR visuals are labelled models. Needing stage 06+ physics
is a blocker, not a licence.
