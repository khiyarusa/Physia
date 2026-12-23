# Deep 04 — Gravity, Fluids, Waves, Optics: Models, Solvers, Validation

> Reference for stages 05 (Gravity & Orbits), 06 (Fluids),
> 07 (Waves & Optics). Companion: docs 11–13 and those stage files.
> Authority on equations, discretisations, stability limits, and
> analytic validation. SI units; scaled presets label every scale.
> All constants live in typed config — no magic numbers in UI code.

## 1. Gravity: model

### 1.1 Newtonian point-mass gravity

`F_ij = −G m_i m_j (r_i−r_j)/|r_i−r_j|³`, `G=6.67430×10⁻¹¹`
m³kg⁻¹s⁻² (CODATA 2018). Extended spherical bodies act as point
masses outside their radius (shell theorem) — stated in UI help.
Inside a uniform sphere `g(r)=−(4π/3)Gρr` (linear); tunnel-through-
Earth scene optional Advanced, period `2π√(3π/(Gρ))`≈84 min for
Earth mean density — same as surface-grazing orbit, a beautiful
check that both formulas agree.

Softening: denominator `(|Δr|²+ε²)^(3/2)` (Plummer). ε=0 exact for
two-body presets; ε>0 only for dense systems, value shown in
Advanced, because softening changes close-approach physics
(suppresses hard binaries, caps max force at ~Gm²/ε²).

### 1.2 Two-body problem and Kepler

Relative motion: `r̈=−μr/r³`, μ=G(M+m). Conserved: specific energy
`ε=v²/2−μ/r`, specific angular momentum `h=r×v`, Laplace–Runge–Lenz
vector (points to periapsis, magnitude e). Orbits are conics:
e<1 ellipse, e=1 parabola, e>1 hyperbola. Kepler's laws: ellipse
with focus at barycentre (not at the big body's centre — UI marker
shows barycentre, preset Earth–Moon makes the offset visible:
Earth wobbles 4,700 km about barycentre inside Earth);
equal areas `dA/dt=h/2`; `T²=4π²a³/μ`.

Key speeds: circular `v_c=√(μ/r)`, escape `v_esc=√(2μ/r)`,
vis-viva `v²=μ(2/r−1/a)`. Worked numbers (stage-05 §6.2): LEO
7.67 km/s, T 92.4 min; Earth escape 11.19 km/s; GEO a=42,241 km;
Moon orbit a=384,400 km, T=27.3 d, v≈1.02 km/s.
Hill sphere `r_H≈a(m/3M)^⅓` (Earth ≈1.5×10⁶ km) — annotation for
"where moons can live", labelled approximation.
Roche limit §stage-05 6.7; tidal acceleration `2GMR/d³`, Moon→Earth
≈1.1×10⁻⁶ m/s², Sun→Earth ≈0.46× that (why solar tides are ~half
lunar — demo readout, spring/neap annotation).

### 1.3 Transfers and perturbations (annotation level)

Hohmann Δv formulas stage-05 §6.9; LEO(400 km)→GEO:
Δv₁≈2.40 km/s, Δv₂≈1.46 km/s, transfer ≈5.3 h (compute in test
from formulas, values here rounded). Bi-elliptic note Advanced.
Perturbations *not* simulated unless bodies present: J2 oblateness,
drag, radiation pressure, GR precession — listed in preset notes
when relevant (Mercury preset must disclose GR precession absence:
43″/century is not in this solver).

### 1.4 What "spacetime grid" and "lensing" are

Visualisations of the Newtonian potential `Φ=−ΣGM/|r−r_i|` as a
heightfield, and screen-space deflection ∝ 1/b (impact parameter)
echoing GR's `α=4GM/(c²b)`. Neither solves Einstein equations;
both carry "visual model" tags (docs 00/11). Copy review checklist
in stage-05 §17. Relativity lab owns honest SR/GR visuals later.

## 2. Gravity: solvers and stability

### 2.1 Integrators

Leapfrog KDK (symplectic, 2nd order): half-kick, drift, half-kick.
Energy error bounded oscillation O(dt²), phase error grows linearly
— orbit precesses slowly at coarse dt; acceptance: e=0.6 orbit,
dt=T/500, periapsis direction drift <0.1°/100 periods (measure).
Yoshida-4: triple-jump composition, 4th order, 3 force evals/step;
error ≥10× smaller at same dt (gate). Explicit Euler forbidden
(spiral-out demo in docs only). RK4 available in test harness as
reference truth for short runs, not shipped as user option
(non-symplectic, secular drift on long runs — explain if asked).

dt guidance: resolve periapsis passage: `dt ≤ T/200` circular,
eccentric needs `dt ≲ 0.02·√(r_p³/μ)`-style criterion; adaptive
substepping stage-05 §6.5 with visible accuracy chip. Time
reversal test: integrate N steps, negate velocities, N steps,
return to start within tolerance — symplectic signature, CI test.

### 2.2 Direct summation

O(N²), symmetric i<j accumulation ⇒ exact momentum conservation
(round-off aside), barycentre drift gate stage-05 §13. Float64
state. N≤512 at 120 Hz budget (stage-05 §14).

### 2.3 Barnes–Hut

Octree, COM aggregation, opening `s/d<θ`, θ default 0.7.
Complexity O(N log N). Errors: force RMS <1% vs direct on Plummer
fixture at θ=0.7; momentum not exactly conserved (no pairwise
symmetry) — barycentre drift readout + explanation. θ=0 ≡ direct
(1e-12 gate). Multipole beyond monopole: out of scope; quadrupole
term noted as future option, not claimed. GPU compute path
(WebGPU) same θ criterion; summation order differs ⇒ deterministic
mode forces worker path (docs 09 pattern).

### 2.4 Collisions, mergers, close approaches

Physical-radius overlap ⇒ merge: m=Σm, p=Σp, position COM;
ΔKE reported (inelastic loss). Bounce mode: restitution along
relative velocity (apple demo). Pass-through mode for galaxy stars
(collisionless — label). Close approach without collision:
substepping; softening caps force; two-body scattering angle vs
analytic hyperbola deflection `tan(φ/2)=μ/(b v_∞²)` test ±2%.

### 2.5 Validation (gravity)

Kepler III ratios, circular-orbit radius stability, escape sign,
elements recovery, energy boundedness, BH error, figure-8 return,
Earth–Moon period, Hohmann numbers, scattering angle, time
reversal, determinism hash, no-NaN fuzz (stage-05 §13 table is
normative; this section adds scattering + reversal + precession).

## 3. Fluids: model and SPH solver

### 3.1 Continuum model

Navier–Stokes, weakly compressible closure:
`Dρ/Dt=−ρ∇·v`, `ρDv/Dt=−∇p+μ∇²v+ρg(+σ curvature terms)`.
Real water: ρ₀=1000 kg/m³, μ=1.0×10⁻³ Pa·s (20 °C), σ=0.072 N/m,
sound speed 1480 m/s. Model uses artificial c₀≈10·v_max
(typically 20–50 m/s in tank scenes): density fluctuations ~1%
instead of 0.001% — the price of explicit integration, disclosed
in inspector with live fluctuation % readout.

### 3.2 SPH discretisation

Particles carry mass m, position, velocity; fields by kernel sum
`A_i≈Σ_j (m_j/ρ_j)A_jW_ij`, W compact support 2h, Wendland C2
default (stable at large neighbour counts), cubic spline option.
h=1.3Δx default ⇒ ~50–80 neighbours in 3D (measure, budget §3.6).
Density by summation `ρ_i=Σm_jW_ij` (not continuity integration —
summation is self-correcting, preferred here; free-surface density
deficiency handled by boundary particles + EOS reference, rest-
state gate catches errors).
Pressure: Tait EOS `p=B[(ρ/ρ₀)⁷−1]`, `B=ρ₀c₀²/7`.
Momentum: symmetric form (stage-06 §6.2) conserves linear/angular
momentum pairwise. Viscosity: Morris physical term
`Π_ij` form with real μ where resolution allows; artificial
viscosity α (Monaghan) fallback for stability, labelled numerical.
XSPH smoothing ε≤0.5 labelled numerical. Surface tension:
cohesion + curvature (Akinci) with model σ; contact angle via
boundary adhesion parameter.
Boundary: boundary particles sampled on solids (tank walls, rigid
bodies) contributing density + pressure force; dynamic bodies get
summed force/torque (two-way coupling, stage-06 §11). Boundary
spacing = Δx; wall thickness ≥2h enforced by schema.
Rigid coupling stability: impulse clamp per tick, substep coupling
when body speed high; floating draft gates are release blockers.

### 3.3 Heightfield (shallow-water/wave) model

Single-valued η(x,y,t): linear wave eq. `η_tt=c²∇²η−γη_t`,
c=√(g·depth) (pool) — long-wave limit, non-dispersive; real water
waves disperse `ω²=gk tanh(k·depth)`; Advanced toggle applies
spectral correction note or states non-dispersive limit. No
breaking/overturning/spray — SPH owns those. Floating bodies:
buoyancy from sampled η at hull points (spring-damper toward
Archimedean equilibrium, coefficients documented; draft still
ρ_body/ρ_fluid at rest — same gate as SPH).

### 3.4 Stability criteria (SPH dt)

`dt ≤ min( CFL·h/(c₀+|v|max), 0.25·h²/ν_eff, 0.25·√(h/|a|max) )`
(CFL≈0.25). Worked: h=0.02, c₀=30, v=3 ⇒ dt≲1.5×10⁻⁴ s ⇒ ~55
substeps per 120 Hz tick worst case — too many for weak PCs, so
tank scenes use larger Δx / lower c₀ by tier and the trade-off is
shown (particle size + c₀ + fluctuation %). Budget table stage-06
§14 caps substeps; hitting cap slows sim time visibly (chip),
never silently enlarges dt past stability.

### 3.5 Analytic validation (fluids)

- Hydrostatics p=ρgh ±5% probes; rest-state max velocity gate.
- Draft wood 60% / ice 92% ±3 pts; steel sink force ±5%.
- Torricelli v=√(2gh) ±10% (unsteady, vena contracta noted).
- Venturi Δp Bernoulli ±15% on time-mean, spread displayed.
- Communicating vessels level equality <1Δx.
- Dam break: front position vs Martin–Moyce experimental band;
  Ritter dry-bed solution `x_front=2√(gH)t` early-time reference.
- Poiseuille Q=πR⁴Δp/(8μL) laminar pipe ±15% (resolution-limited,
  stated); Re readout exact from inputs.
- Heightfield c=√(g·depth) crest tracking ±5%.
- Mass/particle conservation exact (pool accounting); momentum in
  sloshing tank bounded; determinism hash (worker path).

### 3.6 Performance shape

Neighbour search counting-sort hash O(N); force loop O(N·neighbours).
30k particles Medium budget <6 ms/step worker (stage-06 §14);
GPU compute (WebGPU) for High/Ultra 60–100k. Memory preallocated
at tier cap. Rendering: instanced spheres → screen-space surface
smoothing by tier; particle view always available (honesty toggle).

## 4. Waves: model and solver

### 4.1 Scalar wave model

`u_tt=c²∇²u−γu_t` for ripple tank (u=surface displacement),
string (1D), membrane (2D eigenmodes). Linear superposition ⇒
interference; intensity ∝ amplitude². Dispersion: solver is
non-dispersive by construction except numerical dispersion
(short λ slower: phase error ~ (kΔx)²/24 per step analysis —
guidance λ≥10Δx, warning chip below). Real deep-water gravity
waves disperse ω=√(gk); tank preset notes model vs real.
Sound: same wave physics, c=343 m/s (20 °C), λ=v/f; 440 Hz→0.78 m.
Light interference scenes: scaled c labelled; formulas use real λ.

### 4.2 Discretisation and stability

Explicit 5-point Laplacian, two time levels (leapfrog in time).
CFL 2D: `dt≤Δx/(c√2)`; 1D string `dt≤Δx/c` (exact at equality —
magic time step, dispersion-free in 1D: nice teaching note).
Sources: soft Gaussian injection `A sin(ωt+φ)`; barriers Dirichlet
u=0 (hard wall, phase flip on reflection) vs Neumann (free edge)
toggle labelled; slits are gaps in mask, effective width quantised
to Δx and displayed. Absorbing sponge: γ ramp over ~20 cells;
reflected amplitude <5% gate. Energy readout: Σ(u_t²+c²|∇u|²)
monitored in tests for blow-up detection.

### 4.3 Interference/diffraction formulas

Double-slit Δy=λL/d (532 nm/0.25 mm/1 m ⇒ 2.13 mm); single-slit
minima a sinθ=mλ, central maximum width 2λL/a; grating orders
d sinθ=mλ, resolving power R=mN (Advanced annotation); thin-film
colours annotation only (not simulated in tank). Coherence:
phase-locked sources ⇒ stable fringes; random phase ⇒ washout
(demo). Fringe measurement algorithm stage-07 §11; measured vs
formula ±5% gate in tank, ±1% for light-scene calculator values.

### 4.4 Standing waves, resonance, beats

String f_n=n/(2L)√(T/μ) (100 N, 0.01 kg/m, 1 m ⇒ f₁=50 Hz);
fixed–free odd harmonics; membrane f_mn=(c/2)√((m/a)²+(n/b)²);
closed tube λ/4 resonances; open tube λ/2. Driven resonance Q:
bandwidth Δf=f₀/Q measured from response curve in scene.
Beats |f₁−f₂| envelope; Doppler f'=f(v±v_obs)/(v∓v_src),
440 Hz @20 m/s approach ⇒ 467 Hz; Mach cone sinα=v/v_src.

## 5. Optics: geometric model and ray solver

### 5.1 Laws and materials

Rectilinear propagation in homogeneous media; reflection θ_i=θ_r;
Snell n₁sinθ₁=n₂sinθ₂ (45° air→1.5 ⇒ 28.1°); TIR beyond
θ_c=asin(n₂/n₁) (glass→air 41.8°); Fermat principle annotation.
Indices at 587 nm: vacuum 1.000, air 1.0003, water 1.333,
acrylic 1.49, crown 1.52, flint 1.62, diamond 2.42. Dispersion
Cauchy n(λ)=A+B/λ² (+C/λ⁴ Advanced); crown A=1.5046,
B=0.00420 µm² ⇒ n(400 nm)=1.531, n(700 nm)=1.513 — prism fan
spread computed from these, order red-least-deviated gate.
Thin lens/mirror 1/f=1/d_o+1/d_i, m=−d_i/d_o (f=10 cm,
d_o=30 cm ⇒ d_i=15 cm, m=−0.5); lensmaker Advanced; sign
convention documented in help + code (real-is-positive).
Aberrations: spherical (exact ray trace shows it naturally at
large aperture — feature), chromatic (dispersion on), coma/
astigmatism not modelled (labelled). Diffraction at apertures
not in bench model (wave tank owns it) — Airy disc annotation
`θ=1.22λ/D` Advanced only.

### 5.2 Ray tracing algorithm

Analytic intersections: plane, sphere, cylinder, prism (plane
set), lens as two spherical caps + thin-lens shortcut toggle
(labelled which). Vector Snell with TIR branch; Fresnel
unpolarised R/T, normal incidence R=((n₁−n₂)/(n₁+n₂))²≈4% air–
glass; split-ray budget + pruning count chip. Screen irradiance
histogram = image; formula overlay = prediction; panel compares.
Deterministic CPU tracing in worker; ray counts by tier
(stage-07 §14). Wavelength colour: spectral→sRGB approximation
table, labelled; laser λ presets 405/532/650 nm.

### 5.3 Validation (waves/optics)

Stage-07 §13 table normative: wave speed, CFL guard, fringe
spacing, string harmonics, beats, Snell/critical angles ±0.1°,
lens image ±2%, prism order/spread, Fresnel R+T=1, Doppler ±0.5%,
resonance tube, absorbing boundary <5%, determinism, no-NaN fuzz.

## 6. Cross-domain consistency checks

- Sandbox uniform g vs orbit v_c=√(GM/r) at r=R⊕: g=GM/R²=9.81
  agreement test (deep/03 §4.6).
- Buoyancy draft identical in SPH tank and heightfield pool.
- Wave-tank c vs heightfield pool c=√(g·depth) same scene params.
- Double-slit fringe formula identical in tank measurement and
  light-scene readout (different λ, same code path for Δy).
- Energy diagnostics pattern (drift chip) consistent across labs.

## 7. Honest-limits summary (must appear in UI copy)

| Lab | Model | Not modelled / scaled |
|---|---|---|
| Gravity | Newtonian N-body, softening optional | GR (grid/lensing visual), J2, drag unless bodies present |
| Fluids SPH | Weakly compressible, artificial c₀ | Molecular scale, true turbulence, phase change |
| Fluids surface | Linear shallow-water heightfield | Breaking, spray, dispersion (unless noted) |
| Waves | Scalar linear wave equation | EM vector fields, quantum build-up |
| Optics | Geometric rays + Cauchy dispersion | Aperture diffraction in bench, polarisation (Advanced note) |
| Sound | Shifted oscillator + formulas | Room acoustics, recorded fields |

## 8. References for implementers

Goldstein et al. (Kepler, scattering); Barnes & Hut 1986 (octree);
Yoshida 1990 (symplectic composition); Monaghan 2005 & Akinci et
al. 2012 (SPH, boundary, surface tension); Ihmsen et al. 2014
(SPH survey); Martin & Moyce 1952 (dam break); Hecht, *Optics*
(Snell, Fresnel, dispersion); Crawford, *Waves* (Berkeley Physics
Course — standing waves, dispersion). Cite sources in test files.

## 9. Worked numeric vectors (copy into tests)

### 9.1 Gravity vectors

| Case | Inputs | Expected |
|---|---|---|
| Surface g | μ⊕=3.986e14, R=6371 km | g=9.82 m/s² |
| LEO circular | r=6771 km | v=7.67 km/s, T=92.4 min |
| GEO radius | T=86164 s sidereal | a=42164 km (note: solar-day 86400 s gives 42241 km; preset must state which) |
| Escape Earth | surface | 11.19 km/s |
| Escape Moon | μ=4.905e12, R=1737 km | 2.38 km/s |
| Moon orbit | a=384400 km | T=27.3 d, v=1.02 km/s |
| Mars orbit | a=1.524 AU | T=1.88 yr |
| Hohmann LEO→GEO | §1.3 | Δv 2.40 + 1.46 km/s, 5.3 h |
| Tidal Moon→Earth | §1.2 | 1.1e-6 m/s² |
| Hill Earth | a=1 AU, m/M=3e-6 | r_H≈1.5e6 km |
| Binary equal | M each, separation 2a, orbit radius a | ω=√(GM/(4a³)) |

GEO note is deliberate: sidereal vs solar day is exactly the kind
of quiet unit/definition bug §8 references warn about. Preset
file declares its convention; test asserts that convention.

### 9.2 Fluids vectors

| Case | Inputs | Expected |
|---|---|---|
| Pressure 1 m | water | 9.81 kPa gauge |
| Pressure 10 m | water | 98.1 kPa gauge, 199.4 abs |
| Buoyancy 1 L submerged | water | F=9.81 N |
| Wood draft | 600/1000 | 60% submerged |
| Ice draft | 917/1000 | 91.7% submerged |
| Torricelli | h=0.45 m | v=2.97 m/s |
| Venturi | v 1→2 m/s | Δp=1500 Pa |
| Reynolds pipe | v=1, D=0.02, water | Re=20000 |
| Poiseuille | R=5 mm, Δp=1 kPa, L=1 m | Q=2.45e-4 m³/s |
| Capillary length | σ=0.072 water | λ_c=2.7 mm |
| Wave pool speed | depth 0.5 m | c=2.21 m/s |
| SPH dt example | h=0.02, c₀=30, v=3 | dt≲1.5e-4 s |

### 9.3 Waves/optics vectors

| Case | Inputs | Expected |
|---|---|---|
| Sound λ | 440 Hz, 343 m/s | λ=0.780 m |
| String f₁ | T=100, μ=0.01, L=1 | 50 Hz |
| Beats | 440/444 Hz | 4 Hz envelope |
| Doppler approach | 440 Hz, 20 m/s | 467 Hz |
| Doppler recede | 440 Hz, 20 m/s | 416 Hz |
| Double slit | 532 nm, d=0.25 mm, L=1 m | Δy=2.13 mm |
| Single slit min | a=0.1 mm, λ=532 nm | θ₁=0.305° |
| Snell | 45° → n=1.5 | 28.1° |
| Critical angle | n=1.5 → air | 41.8° |
| Thin lens | f=10, d_o=30 cm | d_i=15 cm, m=−0.5 |
| Concave lens | f=−10, d_o=30 cm | d_i=−7.5 cm, m=+0.25 |
| Fresnel R | air–glass normal | 4.0% |
| Cauchy crown | 400 / 700 nm | n=1.531 / 1.513 |
| Resonance tube | f=343 Hz closed | L₁=0.25 m |

## 10. Solver settings guidance (defaults in config)

| Solver | Setting | Default | Trade-off |
|---|---|---|---|
| N-body | θ Barnes–Hut | 0.7 | Lower = accurate, slower |
| N-body | direct threshold | N≤512 | Exact momentum below |
| N-body | softening ε | 0 presets, >0 dense | Close-approach fidelity |
| SPH | h/Δx | 1.3 | Neighbours vs resolution |
| SPH | c₀ | 10·v_max | Compressibility vs dt |
| SPH | CFL | 0.25 | Stability margin |
| Heightfield | damping γ | scene param | Ringing vs dead surface |
| Wave grid | λ guidance | ≥10Δx warn | Numerical dispersion |
| Rays | max bounces | tier 4–12 | Maze realism vs cost |
| Rays | Fresnel split | Advanced only | Beginner clarity |

## 11. Failure modes worth a named test each

- Gravity: hyperbolic flyby periapsis accuracy; binary with
  e=0.9 substepping; BH galaxy barycentre drift bound; merger
  cascade; pinned-body momentum accounting.
- Fluids: rest-state jitter; sloshing energy decay monotonic;
  emitter pool exhaustion; drain-to-empty; body slam coupling
  clamp; honey-viscosity dt adaptation; zero-g blob.
- Waves: sponge reflection <5%; slit quantisation warning;
  source at barrier cell; grid resize reset notice; strobe
  guard with photosensitivity setting.
- Optics: TIR inside prism; object at focal point; ray budget
  pruning chip; Fresnel R+T=1; dispersion order; screen image
  vs thin-lens prediction at large aperture (aberration shown).

## 12. Teaching notes (copy guidance, fa/en)

- Orbits: "falling around" framing; velocity-arrow drag makes
  tangential speed tangible; bound/escaping label tied to energy
  sign with plain words ("fast enough to leave forever").
- Fluids: prediction-first float/sink; pressure felt as depth
  readout, not formula first; dye shows flow, colour map shows
  quantity — never confuse the two in copy.
- Waves: quiet lines (nodes) named before "destructive
  interference"; phase as "in step / out of step".
- Optics: normal line always drawable; angles measured from
  normal, misconception (from surface) addressed in hints.
- Every lab: measured vs formula with error %; error is
  discussed ("particles are chunky, so ±5% is honest"), never
  hidden. That sentence pattern is the product's voice.

## 13. Numerical method comparison (why these choices)

| Method | Order | Symplectic | Cost/step | Used for | Rejected alternative |
|---|---|---|---|---|---|
| Leapfrog KDK | 2 | yes | 1 force eval | N-body default | Euler: secular energy gain |
| Yoshida-4 | 4 | yes | 3 force evals | Accuracy mode | RK4: drift on long runs |
| Barnes–Hut | — | n/a | O(N log N) | Galaxy N>512 | Direct O(N²) at 10k: too slow |
| WCSPH explicit | 1–2 | semi | O(N·nbrs) | Splash/buoyancy | ISPH Poisson: complexity, later option |
| Heightfield explicit | 2 | leapfrog-time | O(grid) | Pool/ocean surface | Full 3D grid NS: cost |
| Wave stencil explicit | 2 | leapfrog-time | O(grid) | Ripple/string | Spectral: barriers hard |
| Analytic rays | exact geom. | n/a | O(rays·hits) | Optics bench | Path tracing: noise, cost |

Rule: choose the cheapest method whose error is *measurable and
displayed*. A fancier solver with hidden error loses to a simple
solver with an honest drift/accuracy readout, every time.

## 14. Units, scales, and preset data provenance

- Internal SI; display conversions view-only (deep/12 §1 pattern).
- Presets declare length/time/mass scales and initial-condition
  source + epoch; lint test rejects missing provenance.
- Solar-system preset: real masses/periods, display radii scaled
  (factor in meta + UI chip), distances optionally compressed in
  "poster mode" — poster mode is a view, simulation distances
  unchanged, and the chip says which mode is active.
- Galaxy preset: units G=1 scaled system labelled; conversion to
  SI (kpc, Gyr, 10¹⁰ M☉) in preset notes, not implied in HUD.
- Tank/pool scenes: metres, seconds, kg/m³ real; particle spacing
  shown in mm so resolution limits are tangible.
- Optics bench: metres internally, cm/mm display; wavelengths nm.
- Sound: Hz, m/s; temperature for c stated (20 °C default).

## 15. Determinism and reproducibility per solver

| Solver | Deterministic path | Non-deterministic path |
|---|---|---|
| N-body worker | fixed dt, direct/BH ordered | GPU compute summation order |
| SPH worker | fixed dt, seeded emitter | GPU compute neighbour order |
| Heightfield/wave | CPU stencil | GPU half-float rounding |
| Rays | CPU worker analytic | — (always deterministic) |
| Audio | n/a (output only) | device latency, never sim input |

Deterministic mode (docs 09) forces the left column and labels
the switch. Replay files record solver path + build + platform.

## 16. Open questions for supervisor (not blockers)

1. ISPH/DFSPH upgrade path if draft tolerance proves hard at
   Potato particle counts — decision after stage-06 benchmarks.
2. Quadrupole Barnes–Hut term if galaxy force error at θ=0.7
   exceeds gate on target hardware.
3. Polarisation in optics Advanced (Fresnel s/p split) — scope
   call for a later stage, not stage 07.
4. Dispersive heightfield (spectral correction) vs labelled
   non-dispersive model — visual-quality judgement call.
