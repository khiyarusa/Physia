# Deep 11 — Experiment catalog (128 named experiments)

This is the authoritative content inventory for Physia's guided experiments. Every row is a
commitment: a named experiment that must exist as a real, runnable scene file with fa/en text,
a live goal check, and an analytic or qualitative validation — or be explicitly deferred in
`PROGRESS.md` with a reason. Counts in the README and in-app gallery are generated from the
content files, never typed by hand; if this catalog says 128 and only 90 scene files exist,
the honest number shown to users is 90.

Companion documents: formulas and validation numbers live in
`docs/deep/12-formulas-units-reference.md`; gestures, panels, and visual language in
`docs/deep/13-interaction-and-visual-language.md`; lab scopes in `docs/10`–`docs/16`;
missions in `docs/18-missions-learning.md`; authoring schema in `docs/20-content-authoring.md`.

## How to read a row

| Column | Meaning |
|---|---|
| ID | Stable content ID (`MEC-01` …). Never reused, never renumbered; scene file is `content/experiments/<id>.json`. |
| Experiment | Display name (English). The fa name is authored in the content file, not machine-translated at runtime. |
| Setup | What is placed in the scene at load, in one breath. |
| You change | The 1–4 variables the beginner is invited to touch first (sliders/drag). Advanced fields exist but stay hidden. |
| Expected result | The law the user should discover, with the formula the validation test checks. |
| Diff. | 1 = first-session, 2 = school, 3 = school-advanced, 4 = university-intro, 5 = expert sandbox. |
| Mission hook | The playable goal wrapped around the experiment (live-checked, star-rated). |

## Honesty labels (shown in-app on every experiment card)

- **Exact** — the solver integrates the stated law; measured value must match the formula
  within the tolerance in doc 12 (e.g. projectile range, pendulum small-angle period).
- **Approximate** — a real numerical model with documented error (SPH fluids, N-body with
  softening, drag with a chosen coefficient). The card names the approximation in plain words.
- **Visual model** — a correct qualitative picture, not a simulation of the underlying theory
  (spacetime grid, orbital clouds, lensing). The card says "what this shows / does not show".
  Relativity and quantum rows are Visual or Exact-by-formula (γ computed exactly, picture drawn
  from it); none may claim to "simulate quantum mechanics" or "solve Einstein's equations".

## Content schema (one file per experiment, validated in CI)

```jsonc
{
  "id": "MEC-03", "lab": "mechanics", "difficulty": 1, "honesty": "exact",
  "title": { "en": "Projectile range", "fa": "…" },
  "hook":  { "en": "One sentence a child understands.", "fa": "…" },
  "scene": "scenes/mec-03.json",            // versioned scene IR, no code
  "variables": [                            // beginner sliders, SI internally
    { "key": "angle", "unit": "deg", "min": 0, "max": 90, "default": 45, "step": 1 },
    { "key": "speed", "unit": "m/s", "min": 1, "max": 60, "default": 20, "step": 0.5 }
  ],
  "predict": { "question": {"en":"…","fa":"…"}, "choices": [/* 3, one correct */] },
  "mission": { "goal": "land-in-ring", "params": {"ringX": 40, "ringR": 2},
               "stars": {"3": "≤3 shots", "2": "≤6 shots"} },
  "hints": [ /* exactly 3 levels, fa/en */ ],
  "law": { "formula": "R = v²·sin(2θ)/g", "plain": {"en":"…","fa":"…"} },
  "limits": { "en": "No air resistance unless you turn drag on.", "fa": "…" },
  "validation": { "kind": "analytic", "ref": "12#projectile", "tolerancePct": 1.5 }
}
```

Rules enforced by the content validator (CI failure, not a warning):

1. Both languages present for every user-visible string; no empty fa, no English fallback silently.
2. Exactly 3 hints, escalating: nudge → concept → near-answer. Hint 3 never just gives the number.
3. A predict-then-run question exists for difficulty ≥ 2 (optional but encouraged at 1).
4. `validation.ref` points at a real entry in doc 12 or a named qualitative check; the test
   suite runs the scene headlessly and compares.
5. Screenshot exists at the deterministic camera (doc 22) in both fa-RTL and en-LTR.
6. Mission goal is machine-checkable from simulation state (position, energy, count, time),
   never "the user clicked the right button".

## Difficulty and curriculum mapping

- **Diff. 1 (first session):** one variable, immediate visible payoff, no formula required.
  The first guided experiment of the whole app is MEC-03 (projectile) — drag, launch, ring.
- **Diff. 2:** two variables, graph appears, predict-then-run starts.
- **Diff. 3:** conservation laws, multi-body, solver settings surface in Advanced.
- **Diff. 4:** university-intro: fields, cycles, γ, wavefunctions; formula shown with units.
- **Diff. 5:** open sandbox challenges; goal is a constraint ("with at most N parts").

Curriculum paths (doc 18) pick rows by ID: School path ≈ all Diff. 1–2 plus selected 3;
University-intro ≈ Diff. 3–4; Curious-adult path is thematic (e.g. "flight": MEC-03, MEC-14,
FLU-09, FLU-12). Paths are data, not code.

## 1. Mechanics (MEC) — Newton's laws you can touch

Solver: Rapier rigid bodies, fixed timestep, CCD for fast bodies (doc 08). Vector overlays:
velocity green, acceleration amber, force red, momentum violet (doc 13 legend). Energy bars
(kinetic/potential/total) available in every MEC scene. Default gravity 9.81 m/s², editable
(Moon 1.62, Mars 3.71, Jupiter 24.79 presets) — changing g is itself a discovery tool.

| ID | Experiment | Setup | You change | Expected result | Diff. | Mission hook |
|---|---|---|---|---|---|---|
| MEC-01 | Drop tower | Two balls (steel, foam) dropped from 10 m, vacuum toggle | mass, height, air on/off | Same fall time in vacuum: t=√(2h/g); foam lags with drag | 1 | Land both balls together with air on (adjust height) |
| MEC-02 | Galileo's ramp | Ball rolling down incline, timing gates | angle, length | a=g·sinθ (sliding) or (5/7)g·sinθ (solid sphere rolling) | 2 | Hit the gate-time target ±2% |
| MEC-03 | Projectile range | Cannon + landing ring, trail + range readout | angle, speed | R=v²sin2θ/g, max at 45°, symmetric θ↔90−θ | 1 | Land in the ring in ≤3 shots |
| MEC-04 | Projectile with drag | Same cannon, wind + quadratic drag | drag coeff., wind | Range shrinks, optimal angle <45°, trajectory asymmetric | 3 | Hit ring upwind; predict angle first |
| MEC-05 | Friction sled | Block on surface, push-force slider, μ readout | μs, μk, mass, push | No motion until F>μsN; then a=(F−μkN)/m | 2 | Stop the sled inside the painted zone |
| MEC-06 | Incline slip angle | Block on tilting ramp | angle, material pair | Slips at tanθ=μs, independent of mass | 2 | Find μs of mystery material to ±0.02 |
| MEC-07 | Elastic collision | Two carts on track, spring bumpers | masses, speeds | Momentum + KE conserved; equal masses swap velocities | 2 | Transfer all motion to cart B (stop A dead) |
| MEC-08 | Inelastic crash | Carts with clay bumpers, crumple visual | masses, speeds | Momentum conserved, KE lost: ΔKE formula doc 12 | 2 | Couple carts and reach the dock slowly |
| MEC-09 | Newton's cradle | 5 steel balls on strings | balls lifted, restitution | Momentum/energy pass through; losses decay swing | 1 | Keep it clicking for 60 s (tune restitution) |
| MEC-10 | Pendulum period | Bob on rod, period timer, angle readout | length, mass, amplitude, g | T=2π√(L/g), mass-independent; large angle lengthens T | 1 | Build a 2.00 s pendulum (seconds pendulum) |
| MEC-11 | Double pendulum | Two linked rods, fading trail | initial angles, masses | Deterministic chaos: tiny change, divergent path | 4 | Match the ghost trail for 10 s (nearly impossible — feel why) |
| MEC-12 | Spring oscillator | Mass on spring, x/v/a graphs live | k, mass, damping | T=2π√(m/k); damping envelope e^(−ζωt) | 2 | Tune to the target frequency; then kill oscillation fastest (critical damping) |
| MEC-13 | Resonance swing | Driven oscillator, frequency sweep | drive freq., damping | Amplitude peaks at f₀; Q factor from peak width | 3 | Break the (virtual) glass: reach amplitude threshold |
| MEC-14 | Circular motion | Ball on string / car on banked curve | radius, speed, bank angle | Centripetal a=v²/r; bank tanθ=v²/(rg) needs no friction | 3 | Lap the curve at target speed without sliding |
| MEC-15 | Torque balance | Seesaw with movable masses | mass, position each side | Balance when Στ=0: m₁d₁=m₂d₂ | 1 | Balance the elephant with three small masses |
| MEC-16 | Center of mass | Irregular plank + hanging plumb lines; toss-and-spin mode | shape, toss spin | COM follows parabola; body rotates about COM | 3 | Mark the COM of the mystery shape within 1 cm |
| MEC-17 | Angular momentum | Skater / rotating stool with weights | arm radius, initial ω | L=Iω conserved; pulling in spins up: ω∝1/I | 3 | Reach target rpm without a motor |
| MEC-18 | Rolling race | Solid sphere, hollow sphere, cylinder, hoop on ramp | shapes, ramp angle | a=g·sinθ/(1+I/mr²): solid sphere wins, hoop last | 3 | Predict full finishing order, then race |
| MEC-19 | Atwood machine | Two masses over pulley, tension readout | m₁, m₂, pulley inertia | a=(m₁−m₂)g/(m₁+m₂); T=2m₁m₂g/(m₁+m₂) | 2 | Lower the crate at exactly 0.5 m/s² |
| MEC-20 | Rocket sled / impulse | Cart + spring launcher / explosive impulse pads | impulse, mass | Δp=J=F·Δt; recoil conserves momentum | 3 | Dock with the station: match velocity, don't crash |

Implementation notes: MEC-02/18 must model rolling without slipping honestly (Rapier friction
does this; validation compares against the (5/7) factor, tolerance 3%). MEC-11 needs the
snapshot/rewind system (doc 09) so users can branch two runs differing by 0.1°. MEC-13's
"glass" is a visual prop with an amplitude threshold — labeled as a model, no fake acoustics.
Explosive pads (MEC-20, sandbox) are impulse sources with a hard cap from config; no
pyrotechnic claims, just Δp.

### Deep dive MEC-03 — Projectile range (the app's first success)

1. Scene opens already alive: cannon slowly tracking, dotted predicted arc (toggleable,
   default on for Diff. 1, off in mission star-3 attempt).
2. User drags the angle handle on the cannon itself (not a slider first); speed is a
   pull-back-and-release gesture like a slingshot, with the numeric slider mirrored below.
3. Predict card (optional at Diff. 1): "45° or 60° — which flies farther at same speed?"
4. Launch: trail ribbon, apex marker, range flag planted where it lands; readout compares
   measured R vs v²sin2θ/g with error % (must be <1.5% at 120 Hz stepping).
5. Mission: ring at 40 m. Star 3 = ≤3 shots with prediction arc off.
6. Pitfalls to test: angle exactly 0/90 (no NaN, ball rolls / falls on cannon), speed 0,
   g set to 0 (ball flies straight forever — cap scene bounds, show "left the lab" toast),
   rapid-fire launches (pool projectiles, max 32 alive).

### Deep dive MEC-10 — Pendulum period

1. Drag bob sideways to set amplitude; release. Period measured from zero-crossings, averaged
   over 5 swings, shown next to 2π√(L/g).
2. Discovery sequence is scripted by hints: change mass (nothing happens — the surprise),
   change length (T∝√L), change amplitude past ~40° (formula starts under-predicting;
   Advanced shows the elliptic correction factor from doc 12).
3. Mission: seconds pendulum L≈0.994 m at g=9.81; then "same pendulum on the Moon" preset.
4. Pitfalls: rod vs string (string goes slack if pushed over the top — model it, don't clip),
   pivot friction default 0 but adjustable; timer must not drift with render fps (fixed dt).

## 2. Gravity & orbits (GRV) — from apples to galaxies

Solver: direct N-body for ≤256 bodies, Barnes–Hut (θ=0.5 default) beyond, leapfrog/Yoshida
integrator, softening ε documented per scene (doc 11). Scale and time compression are always
labeled on screen ("1 s here = 1 day", "sizes not to scale"); inspector shows real SI values.
Energy drift readout is visible in Advanced — if the integrator gains energy, we show it.

| ID | Experiment | Setup | You change | Expected result | Diff. | Mission hook |
|---|---|---|---|---|---|---|
| GRV-01 | Orbit insertion | Planet + satellite, drag velocity vector | velocity magnitude/direction | Circular orbit at v=√(GM/r); ellipse otherwise (Kepler I) | 2 | Achieve circular orbit, eccentricity <0.02 |
| GRV-02 | Kepler's second law | Eccentric orbit, swept-area wedges shading | eccentricity | Equal areas in equal times; fastest at periapsis | 3 | Verify area equality with the wedge tool |
| GRV-03 | Kepler's third law | Three planets, period/radius table auto-filled | orbital radii | T²∝a³; log-log graph slope = 1.5 | 3 | Fit the line; predict period of 4th planet |
| GRV-04 | Escape velocity | Cannon on planet surface, speed slider | launch speed, planet | Escape at v=√(2GM/R)=√2·v_circ; below → ellipse/parabola boundary | 2 | Escape Earth with minimum speed (±1%) |
| GRV-05 | Earth–Moon system | Scaled Earth+Moon, barycenter marker | Moon distance/mass | Both orbit barycenter; tides bulge (visual) | 2 | Move Moon until month = 60 days |
| GRV-06 | Binary stars | Two stars, trail ribbons | mass ratio, separation | Period from Kepler with M=m₁+m₂; figure-eight needs 3 equal masses (preset) | 3 | Stable binary for 20 orbits, no ejection |
| GRV-07 | Three-body chaos | Three equal masses, figure-8 preset + perturb button | perturbation size | Figure-8 is stable; generic triples eject one body | 4 | Keep all three bound for 30 s after a nudge |
| GRV-08 | Lagrange points | Sun–Earth rotating frame, test particles | particle position | L1–L5 equilibria; L4/L5 stable (trojans librate) | 4 | Park a probe at L4; watch it stay |
| GRV-09 | Slingshot | Spacecraft + moving planet | approach geometry | Δv up to 2·v_planet in planet frame; energy from planet's orbit | 4 | Gain +3 km/s without fuel |
| GRV-10 | Tidal forces | Planet + deformable moon (particle cluster) | distance | Stretch ∝1/r³; Roche limit disruption inside ~2.44R(ρp/ρm)^⅓ | 4 | Find closest safe orbit; then break the moon |
| GRV-11 | Galaxy collision | Two disk galaxies, 5k–50k star particles (tier-scaled) | impact parameter, relative speed | Tidal tails, merger; stars rarely collide (collisionless) | 5 | Produce a ring galaxy / long tidal tail (screenshot goal) |
| GRV-12 | Black hole orbits | Compact mass, accretion disk visual, ISCO marker | orbit radius | Stable orbits end at ISCO=3R_s (Schwarzschild, stated); inside → plunge | 4 | Orbit as close as possible for 5 revolutions |
| GRV-13 | Spacetime grid | Heavy ball on deformable grid, marbles roll | mass, marble speed | Visual model: curvature ↔ orbit deflection; labeled not-to-scale | 1 | Roll a marble into a stable "orbit" on the sheet |
| GRV-14 | Gravitational lensing | Background star field + lens mass | lens mass, alignment | Einstein ring at perfect alignment; θ_E formula doc 12 (visual) | 4 | Align to form a full ring |
| GRV-15 | Solar system tour | 8 planets, labeled scale/time compression | time rate, follow target | Real periods ratios; inner planets lap outer | 1 | Catch Mercury lapping Earth; count ratio |
| GRV-16 | Build a stable system | Empty star, place planets by dragging | planet count, spacing | Hill stability: spacing ≳3.5 mutual Hill radii survives | 5 | 5 planets stable for 100 orbits of innermost |

Implementation notes: GRV-11 particle count by tier (Potato 2k … Ultra 100k) with Barnes–Hut
in worker/GPU; the physics claim is collisionless dynamics, stated on the card. GRV-12/14 are
Visual-model honesty with Exact formulas displayed. Close approaches use softening; the
inspector shows ε and warns when a "collision" was really a softened pass.

### Deep dive GRV-01 — Orbit insertion

1. Satellite sits beside planet; user drags from satellite to draw velocity arrow; predicted
   trajectory (conic from state vectors, doc 12) draws live while dragging — this preview is
   analytic, the run is numerical, and their agreement is itself a validation.
2. Readouts: apoapsis, periapsis, eccentricity, period (Kepler elements panel, Advanced).
3. Mission checks e<0.02 sustained one full period, not an instant snapshot.
4. Pitfalls: velocity aimed into planet (impact event, crater flash, reset offer), hyperbolic
   escape (camera "follow" suggestion toast), r→0 singularity (softening + merge rule).

### Deep dive GRV-09 — Gravity slingshot

1. Planet on rails (fixed circular orbit, stated simplification) so the geometry is learnable;
   Advanced toggle frees it (full N-body, planet recoils honestly).
2. Heliocentric speed before/after displayed; energy gain traced to planet's orbital energy.
3. Mission geometry is seeded so a solution exists; hint 2 explains "pass behind the planet".
4. Pitfalls: user expects free energy — the "where did it come from?" card answers with numbers.

## 3. Fluids (FLU) — water, buoyancy, pressure, flow

Solver: SPH particles (worker/GPU by tier: 2k Potato … 100k Ultra, doc 12) plus heightfield
mode for large surfaces. Honesty: Approximate — SPH viscosity/surface-tension parameters are
shown next to real water values; we claim qualitative + Archimedes/Bernoulli-quantitative
behavior where validated, not CFD-grade turbulence. Pressure coloring, velocity coloring, and
streamline ribbons are toggleable field views.

| ID | Experiment | Setup | You change | Expected result | Diff. | Mission hook |
|---|---|---|---|---|---|---|
| FLU-01 | Sink or float | Tank + objects of varied density | object density, fluid density | Floats iff ρ_obj<ρ_fluid; submerged fraction = ρ_obj/ρ_fluid | 1 | Make the submarine hover mid-tank (neutral buoyancy) |
| FLU-02 | Archimedes scale | Block hanging from spring scale, lowered into water | block volume/material | Apparent weight loss = ρ_fluid·V_sub·g | 2 | Identify mystery metal from buoyancy alone |
| FLU-03 | Pressure vs depth | Tank with pressure gauges at depths, diver figure | depth, fluid, g | p=p₀+ρgh, linear in h | 2 | Predict gauge reading on "honey planet" (ρ, g changed) |
| FLU-04 | Pascal's press | Hydraulic lift: small + large piston | piston areas, input force | F₂=F₁·A₂/A₁; distance trades inversely (energy conserved) | 2 | Lift the car with one finger's force budget |
| FLU-05 | Torricelli jet | Tank with side hole, jet arc + range marker | hole height, water level | Exit speed v=√(2gh); jet range max when hole at half depth | 3 | Hit the bucket; find the max-range hole position |
| FLU-06 | Bernoulli tube | Venturi tube, pressure taps, flow particles | flow rate, constriction | Faster ⇒ lower pressure: p+½ρv²=const along streamline | 3 | Raise the manometer column to the target line |
| FLU-07 | Continuity squeeze | Pipe narrowing, particle speed coloring | diameters, flow rate | A₁v₁=A₂v₂; speed ∝1/A | 2 | Triple the exit speed by geometry only |
| FLU-08 | Viscosity race | Spheres falling in water/honey/glycerin columns | fluid, sphere size | Stokes terminal v∝r²/η (small Re, stated limits) | 3 | Time the fall; rank three mystery fluids |
| FLU-09 | Magnus effect | Spinning ball in wind tunnel / free flight | spin rate, speed | Lift ⊥ to flow, direction flips with spin sign | 3 | Curve the ball around the wall into the goal |
| FLU-10 | Wave maker | Pool + oscillating paddle, heightfield surface | frequency, amplitude | Wave speed √(gh) shallow / √(gλ/2π) deep (stated regime) | 2 | Send a wave that arrives at the far shore on the beat |
| FLU-11 | Tsunami shoaling | Ocean floor ramp, long wave approaching shore | offshore height, slope | Amplitude grows as depth falls (Green's law A∝h^−¼) | 4 | Predict shore height from offshore height |
| FLU-12 | Airfoil lift | Wing section in wind tunnel, streamlines + lift gauge | angle of attack, speed | Lift rises then stalls ~15°; L=½ρv²S·C_L (C_L model stated) | 3 | Max lift without stall; then fly the loop mission |
| FLU-13 | Surface tension | Droplets on surfaces, capillary tubes | contact angle, tube radius | Capillary rise h=2γcosθ/(ρgr); droplets bead vs spread | 3 | Raise water 5 cm with no pump (choose tube) |
| FLU-14 | Vortex & drain | Tank draining, dye particles | initial swirl, drain size | Angular momentum concentrates spin: v∝1/r | 2 | Keep the vortex core centered for 20 s |
| FLU-15 | Laminar vs turbulent | Pipe flow, dye streak, Reynolds readout | flow speed, diameter, viscosity | Transition near Re≈2300 (pipe, stated); dye mixes above | 4 | Find transition speed for the given pipe ±10% |
| FLU-16 | Buoyant plume / convection | Heated tank bottom, tracer particles | heater power, viscosity | Convection cells; Rayleigh number threshold Ra>1708 (stated) | 4 | Start convection with minimum heater power |

Implementation notes: FLU-01/02/03/04 are validated quantitatively (Archimedes tolerance 3%
after settling); FLU-06/07 use an analytic streamline model overlaid on particles — the card
says so. FLU-12's C_L(α) is a documented empirical curve, not Navier–Stokes; stall is modeled,
labeled. Escaped SPH particles recycle; particle count auto-degrades before frame rate does.

### Deep dive FLU-01 — Sink or float

1. Drag objects into the tank; each shows a density chip (g/cm³) and, once floating, the
   submerged-fraction readout vs ρ_obj/ρ_fluid prediction.
2. Submarine mission: two ballast sliders (front/back) — hovering level teaches both neutral
   buoyancy and trim (torque from COM vs center of buoyancy).
3. Pitfalls: object dropped from height (splash + temporary full submersion must not fail the
   goal check — check only after |v|<0.05 m/s for 1 s), density exactly = fluid (hover, jitter
   damped), tank overflow when big object enters (level rises, spill particles, no leak NaN).

### Deep dive FLU-05 — Torricelli jet

1. Three holes at different heights, plugs removable; jet arcs drawn by SPH particles.
2. Discovery: bottom hole jets fastest but lands closest (less fall time); middle wins range.
3. Validation: exit speed from particle tracking vs √(2gh), tolerance 10% (SPH, Approximate).
4. Pitfalls: tank drains → h falls → arc shrinks live (that's the lesson; add refill pump
   toggle), hole at surface (dribble, surface tension ignored — stated).

## 4. Waves & optics (WAV) — ripples, sound, light

Solvers: GPU 2D wave equation (ripple tank), analytic ray optics with drawn rays, wave-optics
interference computed from path differences (not a full Maxwell solve — stated). Sound is
optional audio (doc 13 sound rules: off by default, volume-capped, visual equivalent always).

| ID | Experiment | Setup | You change | Expected result | Diff. | Mission hook |
|---|---|---|---|---|---|---|
| WAV-01 | Ripple tank basics | Point source in tank, wavelength ruler | frequency, amplitude | v=fλ; speed set by medium, not source | 1 | Make λ exactly 4 cm at two different frequencies (change depth) |
| WAV-02 | Two-source interference | Two coherent dippers, nodal lines highlighted | separation, λ | Constructive where path diff = nλ; nodal lines count grows with d/λ | 2 | Park the boat on a node (calm spot) |
| WAV-03 | Diffraction at a gap | Plane waves + barrier with slit | slit width vs λ | Spreading strong when slit ≲λ; shadow when slit ≫λ | 2 | Light up the harbor behind the breakwater |
| WAV-04 | Reflection & echo | Pulse toward wall, echo timer | distance, medium | Round trip t=2d/v; phase flip at fixed end (string mode) | 1 | Measure the canyon width from echo time |
| WAV-05 | Standing wave string | String, both ends fixed, harmonic selector | tension, length, harmonic | f_n=n·v/2L, v=√(T/μ); nodes stay still | 2 | Tune the string to A440 with tension only |
| WAV-06 | Resonance tube | Tube + speaker, water level adjustable | tube length, frequency | Max loudness at L=(2n−1)λ/4 (closed end) | 3 | Find λ from two resonance lengths |
| WAV-07 | Doppler effect | Moving source, wavefronts bunching, optional audio | source speed, observer motion | f′=f(v±v_o)/(v∓v_s); shock cone at v>v_sound, sinμ=v_sound/v | 2 | Match the heard pitch target by driving speed |
| WAV-08 | Beats | Two tones, waveform + envelope graph | f₁, f₂ | Beat frequency = |f₁−f₂| | 2 | Tune the second string until beats vanish (unison) |
| WAV-09 | Snell's law | Laser into glass block, angle readouts | incidence angle, materials | n₁sinθ₁=n₂sinθ₂; bending toward normal entering denser | 2 | Hit the target sensor through the block |
| WAV-10 | Total internal reflection | Laser inside prism/water jet, fiber strand | angle, n ratio | TIR beyond θ_c=asin(n₂/n₁); light pipes around bend | 2 | Route light around the corner to the detector |
| WAV-11 | Prism dispersion | White beam + prism, rainbow screen | prism angle, glass type | n(λ): blue bends more; spectrum order fixed | 1 | Split and recombine to white with a second prism |
| WAV-12 | Thin lens imaging | Lens bench: object, lens, screen, ray diagram | object distance, focal length | 1/f=1/d_o+1/d_i; magnification m=−d_i/d_o | 2 | Project a sharp 2× image on the screen |
| WAV-13 | Mirror funhouse | Plane/concave/convex mirrors, ray fans | mirror type, curvature | Concave: real inverted image beyond f; convex: always diminished | 2 | See yourself upside-down, then giant, with one mirror |
| WAV-14 | Telescope & microscope | Two-lens bench presets | lens focal lengths, spacing | Angular magnification ≈f_obj/f_eye (telescope) | 3 | Read the distant sign; then magnify the cell slide |
| WAV-15 | Double-slit (light) | Laser, slits, screen fringe pattern | slit spacing, λ, screen distance | Fringe spacing Δy=λL/d | 3 | Measure λ of mystery laser from fringes ±3% |
| WAV-16 | Single-slit diffraction | Laser, adjustable slit, intensity graph | slit width | Central max width ∝λ/a; minima at a·sinθ=mλ | 4 | Narrow the slit until pattern doubles in width |
| WAV-17 | Diffraction grating | Grating + white light / laser orders | lines/mm, λ | d·sinθ=mλ; higher orders spread spectrum wider | 4 | Identify gas from its spectral lines (3 mystery gases) |
| WAV-18 | Polarization | Polarizer pair + third at 45° between crossed pair | angles | Malus I=I₀cos²θ; middle polarizer lets light through crossed pair | 3 | Dim the beam to 10% with polarizers only |
| WAV-19 | Chladni patterns | Vibrating plate, sand particles, mode selector | frequency/mode (m,n) | Sand collects on nodal lines; pattern complexity grows with f | 3 | Reproduce the target pattern (screenshot match) |
| WAV-20 | Seismic waves | Layered Earth slice, P/S wavefronts | source depth, layer speeds | S waves blocked by liquid core → shadow zone; refraction bends paths | 4 | Locate the quake from P–S arrival gap at 3 stations |

Implementation notes: WAV-15/16/17 intensity patterns are computed from Fraunhofer formulas
and rendered as screen texture + graph; the photon-by-photon buildup belongs to QNT-01.
WAV-19 modes are analytic plate eigenfunctions (stated simplification). Audio (WAV-06/07/08)
never exceeds −12 dBFS, starts muted, and every audio cue has a visual twin (doc 13).

### Deep dive WAV-02 — Two-source interference

1. Ripple tank top-down; two dippers phase-locked; nodal lines fade in as a toggleable overlay
   computed from path difference, so users can check prediction vs actual ripples.
2. Boat mission: place boat, it bobs with local amplitude; goal = amplitude <10% of max for 5 s.
3. Pitfalls: sources too close (no nodes — explain d<λ/2), reflections from tank walls pollute
   pattern (absorbing boundary in solver; stated), frequency change mid-run (phase continuity).

### Deep dive WAV-12 — Thin lens imaging

1. Bench with draggable object/lens/screen; three principal rays drawn; image arrow appears
   where rays cross, screen shows blur disc when misplaced (circle of confusion ∝ defocus).
2. Readouts d_o, d_i, m vs lens equation; sign convention stated in Advanced.
3. Mission: 2× sharp image; then "camera mode": fixed screen, focus by moving lens.
4. Pitfalls: object inside f (virtual image, rays diverge — draw dashed extensions), object at
   exactly f (image at infinity, clamp + explain), lens flipped (symmetric, no change — say so).

## 5. Electricity & magnetism (ELM) — circuits and fields

Solvers: MNA (modified nodal analysis) for circuits with nonlinear LED/diode iteration;
analytic field superposition for charges/currents; Lorentz integration for charged particles.
Currents shown as flowing dots whose speed ∝ current (labeled schematic, not electron drift
speed — real drift is mm/s and the card says so; that's a feature, it teaches the difference).

| ID | Experiment | Setup | You change | Expected result | Diff. | Mission hook |
|---|---|---|---|---|---|---|
| ELM-01 | First circuit | Battery, bulb, switch, wires snap to terminals | voltage, switch | Bulb lights only in closed loop; brightness ∝P=V²/R | 1 | Light the bulb; then light it brighter two different ways |
| ELM-02 | Ohm's law | Resistor + V/A meters, graph auto-plots | V, R | I=V/R; V–I graph slope = R | 2 | Find mystery resistor from graph slope ±2% |
| ELM-03 | Series vs parallel | Two bulbs, rewirable | topology, battery V | Series: dimmer, one fails→both out. Parallel: full brightness, independent | 2 | Wire house lights: each switch controls one bulb only |
| ELM-04 | Kirchhoff's laws | Two-loop circuit, branch current meters | resistor values, EMFs | ΣI=0 at node; ΣV=0 around loop (live check badges) | 3 | Predict middle-branch current before revealing meter |
| ELM-05 | Voltage divider | Potentiometer + load, output meter | ratio, load R | V_out=V_in·R₂/(R₁+R₂); loading pulls it down | 3 | Deliver exactly 3.3 V to the sensor under load |
| ELM-06 | RC charging | Capacitor, resistor, switch, V(t) graph | R, C | V=V₀(1−e^(−t/RC)); τ=RC; 63% at t=τ | 3 | Camera flash: charge to 95% in 2 s (choose R, C) |
| ELM-07 | RL & inductor kick | Inductor, switch, neon bulb across coil | L, R | Current continuity; opening switch → voltage spike lights neon | 4 | Light the neon with a 3 V battery (induction does it) |
| ELM-08 | Capacitor energy | Charged cap discharges through bulb/motor | C, V | E=½CV²; brighter flash, same total light energy | 3 | Lift the weight with stored energy only |
| ELM-09 | Electric field lines | Draggable point charges, field arrows/lines | charge sign/size/position | Lines start/end on charges, density ∝|E|; dipole pattern | 2 | Shield the probe point: make E≈0 there with two charges |
| ELM-10 | Coulomb force | Two charged spheres on force sensor | q₁, q₂, distance | F=kq₁q₂/r²; doubling r quarters F | 2 | Balance gravity on the levitating bead (Millikan-lite) |
| ELM-11 | Equipotentials | Charges + contour surfaces, test charge on rails | charge layout | Work zero along equipotential; E ⊥ contours | 3 | Roll the charge to target spending minimum energy |
| ELM-12 | Capacitor plates | Parallel plates, field view, dielectric slab | area, gap, dielectric κ | C=ε₀κA/d; inserting dielectric at fixed V raises Q | 3 | Double capacitance without changing plate size |
| ELM-13 | Magnetic field of wire/loop | Straight wire / loop / solenoid, compasses + iron filings | current, turns | B=μ₀I/2πr (wire), μ₀nI (solenoid); right-hand rule | 2 | Make the compass at the marked point point north |
| ELM-14 | Lorentz force | Charged particle shot into B field region | v, B, q/m sign | Circular path r=mv/(qB); helix if v has ∥ component | 3 | Bend the beam onto the detector (mass-spec style) |
| ELM-15 | Cyclotron | Dees + RF source, spiral trail | B, RF frequency | Resonance f=qB/2πm independent of radius (non-relativistic, stated) | 4 | Accelerate to target energy; detune and watch it fail |
| ELM-16 | Induction (Faraday) | Magnet + coil + galvanometer | magnet speed, turns | EMF=−N·dΦ/dt; faster/stronger ⇒ bigger kick; Lenz direction | 2 | Light the LED by shaking the magnet (energy budget shown) |
| ELM-17 | DC motor | Cutaway motor, commutator visible, load fan | V, magnet strength, load | Torque ∝I; back-EMF limits speed; stall current max | 3 | Lift the load fastest without overheating (I²R budget) |
| ELM-18 | Generator & AC | Rotating coil in B, oscilloscope trace | rotation speed, turns | EMF=NBAω·sin(ωt); frequency = rotation rate | 3 | Power the bulb steadily: add capacitor smoothing / 3-phase preset |
| ELM-19 | Transformer | Two coils on core, AC source, meters both sides | turns ratio, load | V₂/V₁=N₂/N₁; I trades inversely; DC in → nothing out (steady) | 3 | Deliver 12 V to load from 230 V line, safely (fuse!) |
| ELM-20 | EM wave | Oscillating charge, E/B field vectors propagating | frequency | E⊥B⊥k, in phase, c=fλ; polarization rotatable | 4 | Match the receiver antenna orientation to max signal |

Implementation notes: MNA must handle short circuits (current cap + fuse blow visual + human
message, never NaN), floating nodes ( gmin leakage, stated in Advanced), and LED nonlinearity
(iterated, clamped). ELM-19 fuse is a real component with I²t rating. Field-line seeding is
deterministic (fixed seed) so screenshots are stable.

### Deep dive ELM-03 — Series vs parallel

1. Two bulbs and loose wires; snapping terminals with magnetic hover; invalid connections
   (wire to nowhere) simply don't conduct — no error dialog, bulb just stays dark, hint nudges.
2. Brightness from computed power; burnout if P>2× rated for >2 s (bulb pops, replace button).
3. Mission "house lights" checks independence by toggling each switch in simulation.
4. Pitfalls: short across battery (fuse in battery pack blows, explanation card), wire crossing
   without junction dot (not connected — junction dots are explicit, taught in hint 1).

### Deep dive ELM-14 — Lorentz force

1. Particle gun, uniform B region with visible boundary; trail ribbon; radius readout vs mv/qB.
2. Sign flip: electron vs proton curves opposite — predict-then-run question.
3. Mass-spec mission: three isotopes, place detector slit to select one mass.
4. Pitfalls: particle exits B region mid-arc (straight line after — correct, highlight the kink),
   relativistic speeds (cap v<0.3c here, card points to REL lab for the rest).

## 6. Thermodynamics (THM) — heat, gases, engines

Solvers: kinetic-theory particle box (elastic collisions, Maxwell–Boltzmann emerges — not
scripted), grid heat equation for conduction, analytic cycle models for engines. Honesty:
particle counts are thousands, not 10²³; temperature is mean kinetic energy by definition
here, and the card says fluctuations are exaggerated at small N (that's real physics too).

| ID | Experiment | Setup | You change | Expected result | Diff. | Mission hook |
|---|---|---|---|---|---|---|
| THM-01 | Gas particle box | Sealed box, piston, thermometer + pressure gauge | T, V, N | pV=NkT emerges; pressure = wall collision rate | 2 | Double pressure two different ways |
| THM-02 | Maxwell–Boltzmann | Speed histogram live over particle box | T, gas species (mass) | Distribution shifts/broadens; v_rms=√(3kT/m) | 3 | Match target histogram (choose gas + T) |
| THM-03 | Boyle's law | Piston + p–V graph plotting live | volume (slow, isothermal) | p∝1/V at const T; hyperbola fit | 2 | Predict p at half volume, verify ±3% |
| THM-04 | Charles & Gay-Lussac | Locked piston / free piston modes | T | V∝T (const p) or p∝T (const V); extrapolates to −273.15 °C | 2 | Find absolute zero from the graph intercept |
| THM-05 | Adiabatic squeeze | Insulated piston, fast compression, T readout | compression ratio, γ (gas choice) | TV^(γ−1)=const; gas heats with no heater | 3 | Ignite the (virtual) tinder by compression only — diesel principle |
| THM-06 | Heat conduction | Metal rod, hot/cold ends, thermal shader + probes | material k, length, ΔT | Steady linear gradient; flux q=kAΔT/L | 2 | Keep the ice cube alive 60 s (choose insulation) |
| THM-07 | Convection cell | Fluid layer heated below (links FLU-16) | heater power, viscosity | Cells onset at Ra≈1708; faster cycling when hotter | 3 | Cook the egg evenly: uniform T field goal |
| THM-08 | Radiation & color | Hot object, spectrum graph, Stefan–Boltzmann readout | T | P=σεAT⁴; peak λ_max=b/T (Wien) shifts blue | 3 | Match the star color: find its temperature |
| THM-09 | Phase change | Ice–water–steam vessel, heating curve graph | heater power, mass | Plateaus at 0/100 °C; latent heat L_f, L_v from plateau lengths | 2 | Melt exactly half the ice with an energy budget |
| THM-10 | Specific heat | Calorimeter: hot metal into water | metal type/mass, T's | m₁c₁ΔT₁=m₂c₂ΔT₂; identify metal by c | 2 | Name the mystery metal from equilibrium T |
| THM-11 | Thermal expansion | Rod + dial gauge; bimetallic strip; gap bridge | material α, ΔT | ΔL=αLΔT; strip bends toward low-α side | 2 | Set the expansion gap so bridge just closes at 40 °C |
| THM-12 | Carnot engine | Piston + PV diagram synced, hot/cold reservoirs | T_h, T_c | η=1−T_c/T_h ceiling; reversible cycle area = work | 4 | Reach 50% efficiency (choose reservoirs; feel the cost) |
| THM-13 | Otto cycle | Engine cutaway, 4 strokes animated, PV loop | compression ratio | η=1−r^(1−γ); knock limit stated as model cap | 4 | Tune ratio for max efficiency before knock |
| THM-14 | Refrigerator / heat pump | Reversed cycle, kitchen + freezer boxes | T_in, T_out, work input | COP=T_c/(T_h−T_c) max; heat moved > work in | 3 | Freeze the water with minimum electricity |
| THM-15 | Entropy & mixing | Two gas chambers, partition removal, microstate counter | N, volume ratio | ΔS=Nk·ln(V₂/V₁); never spontaneously unmixes | 4 | Wait for unmixing with N=10 vs N=1000 (feel probability) |
| THM-16 | Brownian motion | Pollen grain among gas molecules, trail | T, grain size | Random walk ⟨x²⟩=2Dt; D grows with T | 3 | Measure D from trail; predict at double T |

Implementation notes: THM-01 pressure from momentum transfer to walls, averaged over a window
shown in Advanced (instantaneous pressure is spiky at low N — show both, teach averaging).
THM-12/13 PV area integration must match net work readout (validation). Phase change (THM-09)
is an enthalpy model, stated; no molecular claim.

### Deep dive THM-01 — Gas particle box

1. Piston draggable; particles color-coded by speed; gauges for p, V, T with the product pV/T
   displayed as the "constant to discover".
2. Wall collisions flash subtly; Advanced shows collision rate and mean momentum transfer.
3. Pitfalls: piston slammed (shock, T spike — real, but cap piston speed for Diff. 2),
   N=1 particle (pressure becomes pulses — allow it, it's instructive, label fluctuation),
   T→0 (particles freeze; floor at 1 K with explanation).

### Deep dive THM-12 — Carnot engine

1. Four phases highlighted on PV diagram and piston simultaneously; heat/work flows as animated
   arrows with joule counters per phase.
2. Efficiency readout vs 1−T_c/T_h; trying T_c=0 K is refused with a human message (third law).
3. Mission forces the trade-off: 50% needs T_h≥2T_c; reservoirs cost "fuel" points.
4. Pitfalls: cycle direction reversed = refrigerator (allow, rename readouts, link THM-14).

## 7. Relativity (REL) — exact formulas, honest pictures

Every REL row: γ and derived quantities computed exactly; the visualization is a diagram, and
the card says what the diagram distorts. No claim of simulating spacetime dynamics; GRV-12/13/14
cover the visual GR side. Speeds are in units of c with c exact (doc 12).

| ID | Experiment | Setup | You change | Expected result | Diff. | Mission hook |
|---|---|---|---|---|---|---|
| REL-01 | Light clock | Photon bouncing between mirrors, moving vs rest clock | speed β=v/c | Δt=γΔt₀ from path geometry; both clocks "tick" honestly | 3 | Slow the moving clock to half rate (find β=√3/2) |
| REL-02 | Time dilation trip | Ship to star and back, twin ages compared | β, distance | Traveler ages less; asymmetry from turnaround (stated) | 3 | Return 10 years younger than your twin |
| REL-03 | Length contraction | Ship passing a barn / meter stick flyby | β | L=L₀/γ along motion only; transverse unchanged | 3 | Fit the 15 m ship in the 10 m barn (and the paradox card) |
| REL-04 | Relativistic Doppler | Approaching/receding source, color shift | β | f′=f√((1+β)/(1−β)) approaching; redshift receding | 4 | Shift green light to red by speed alone |
| REL-05 | Velocity addition | Ship launches probe forward | ship β, probe β′ | u=(u′+v)/(1+u′v/c²) < c always | 3 | Try to break c with stacked launches; get closest to c |
| REL-06 | E=mc² & momentum | Particle accelerator dial, E/p/m triangle | β | E=γmc², p=γmv; KE=(γ−1)mc² diverges as β→1 | 4 | Double the KE: how much faster? (less than you think) |
| REL-07 | Simultaneity | Train with two lightning strikes, two observers | β, strike positions | Simultaneous in one frame ≠ other; Δt′=−γvΔx/c² | 4 | Arrange strikes simultaneous for the platform, not the train |
| REL-08 | Spacetime diagram | Interactive Minkowski diagram, draggable events | event positions, frame β | Light cone invariant; interval s²=c²Δt²−Δx² same in all frames | 4 | Classify 5 event pairs: timelike/spacelike/lightlike |
| REL-09 | Gravitational redshift | Photon climbing from star surface, color/energy readout | star compactness M/R | f shifts by √(1−R_s/R) (Schwarzschild, stated) | 5 | Find the star whose light arrives at half frequency |
| REL-10 | Muon rain | Cosmic muons from 10 km, decay counters top/bottom | muon β, lifetime toggle relativity on/off | Without dilation ~none survive; with γ, most do (real experiment) | 4 | Predict surviving fraction; compare both models |

Implementation notes: REL-10 uses real muon lifetime 2.197 µs and a stated production height;
it's the strongest "relativity is measured, not philosophy" card in the app. REL-03's barn
paradox card must resolve via simultaneity (REL-07), cross-linked. β slider is logarithmic
near 1 (0.9, 0.99, 0.999…) so γ's divergence is feelable; β≥1 refused with explanation.

### Deep dive REL-01 — Light clock

1. Two clocks side by side; moving clock's photon path drawn as triangle; path length vs
   vertical distance makes γ geometric, not magic.
2. Tick counters accumulate; ratio readout converges to γ (validation: exact formula).
3. Pitfalls: user asks "whose time is really slower?" — card answers: each frame measures the
   other slow; reunion (REL-02) breaks symmetry. Photon speed is c in both views, always.

## 8. Quantum (QNT) — probability you can watch accumulate

Visual-model honesty throughout: wavefunctions are computed from the Schrödinger equation for
the stated 1D potentials (that part is Exact); detection buildup is Monte-Carlo sampling from
|ψ|² (stated); orbitals are |ψ|² clouds for hydrogenic states (stated). No many-body, no
"consciousness" nonsense anywhere in copy — reviewed as a content rule.

| ID | Experiment | Setup | You change | Expected result | Diff. | Mission hook |
|---|---|---|---|---|---|---|
| QNT-01 | Double-slit buildup | Electron gun, slits, screen dots accumulate | rate, slit spacing, which-path detector on/off | Dots form fringes; which-path info kills fringes | 3 | Build the pattern with 5000 dots; then destroy it with detector |
| QNT-02 | Particle in a box | 1D well, ψ and |ψ|² plots, energy levels | box width L, level n | E_n=n²h²/8mL²; nodes = n−1; zero-point energy >0 | 4 | Fit the electron: find L for target E₁ |
| QNT-03 | Tunneling | Wavepacket vs barrier, transmitted fraction | barrier height/width, energy | Transmission ~e^(−2κa), κ=√(2m(V−E))/ħ; nonzero below barrier | 4 | Get 1% through: tune width (feel exponential) |
| QNT-04 | Photoelectric effect | Metal plate, light source, electron counter + KE meter | frequency, intensity | Emission only if f>f₀; KE_max=hf−φ; intensity changes count, not KE | 3 | Eject electrons with dim blue; fail with bright red |
| QNT-05 | Atomic spectra | Hydrogen discharge, spectrometer lines | gas (H, He, Na presets) | Balmer lines at Rydberg wavelengths (doc 12 values) | 3 | Identify mystery gas from 4 lines |
| QNT-06 | Orbital clouds | Hydrogen n,l,m selector, volumetric point cloud | n, l, m | s spherical, p dumbbell, d clover; radial nodes n−l−1 | 3 | Find the orbital matching the target silhouette |
| QNT-07 | Uncertainty principle | Wavepacket, Δx/Δp readouts, squeeze control | packet width | ΔxΔp≥ħ/2; squeezing x spreads p | 4 | Minimize ΔxΔp; approach but never beat ħ/2 |
| QNT-08 | Stern–Gerlach | Magnet apparatus, beam splits on screen | magnet angle, cascade stages | Two spots only (spin-½); sequential filters reset statistics | 5 | Predict counts through 3 rotated magnets |
| QNT-09 | Quantum eraser (lite) | Double-slit + polarizer markers + eraser polarizer | marker/eraser on/off | Fringes vanish with path marking, return (in subsets) with eraser; stated carefully | 5 | Restore fringes without touching the slits |
| QNT-10 | Blackbody & Planck | Cavity spectrum vs T, classical curve overlay | T | Planck curve fits; Rayleigh–Jeans diverges (UV catastrophe shown) | 4 | Fit the star spectrum; read its temperature (links THM-08) |

Implementation notes: QNT-09 copy is the most review-sensitive in the app: no retrocausality
claims; subsets/coincidence counting explained plainly, labeled Visual model. QNT-01 detector
toggle changes the sampling distribution (fringes vs two blobs) — the card states this models
decoherence, it does not simulate the detector's quantum dynamics.

### Deep dive QNT-01 — Double-slit buildup

1. Fire rate slider from single clicks to 1000/s; dots persist; fringe histogram builds above.
2. Predict card: "One electron at a time — stripes or two piles?" The reveal is the lesson.
3. Which-path detector toggle: pattern morphs to two blobs as dots accumulate (old dots stay —
   reset button offered, history is honest).
4. Pitfalls: pattern must converge to cos² envelope × single-slit envelope (validation by
   chi-square on seeded run); dot rendering instanced, 100k dots cap with density texture swap.

### Deep dive QNT-04 — Photoelectric effect

1. Frequency and intensity are separate, big, physical controls (color dial + brightness dial).
2. KE meter reads stopping potential; graph KE_max vs f plots live, intercept = −φ, slope = h
   (user measures Planck's constant — validation vs doc 12 value within 2%).
3. Mission forces the classical-physics failure: bright red does nothing, dim violet works.
4. Pitfalls: intensity at high f saturates counter (cap + note), φ differs per metal preset.

## Catalog governance

- Adding an experiment = new row here + content file + validation entry + screenshots, in one
  PR/commit. Removing one = mark `deprecated` in content, keep ID reserved forever.
- Rows are the contract for stage planning: labs ship when their Diff. 1–3 rows are runnable;
  Diff. 4–5 may land in later stages but the gallery shows only what exists.
- Every row's fa title/hook/hints are human-reviewed Persian, not raw machine translation;
  physics terms follow the glossary in doc 21 (e.g. تکانه for momentum, گشتاور for torque).
- Quarterly (per release) audit: script counts content files vs this catalog and prints the
  delta into `PROGRESS.md`; unexplained delta blocks release.

## Appendix A — Misconceptions each experiment must confront

Every experiment's predict-then-run question targets a documented misconception, not a random
quiz. The wrong choices are the misconception stated plainly; feedback explains why the
tempting answer fails, using the user's own run as evidence. Authors pick from this table
(extend it, don't invent softer questions).

| ID(s) | Misconception | Confrontation in scene |
|---|---|---|
| MEC-01 | Heavier falls faster | Vacuum toggle: identical landing; air on: shape/drag, not mass, separates them |
| MEC-03 | 60° beats 45° because "higher = farther" | Symmetric pair 30°/60° land together; 45° wins |
| MEC-05 | Motion needs continuous force | Frictionless preset: one push, sled coasts; force meter reads zero |
| MEC-07 | Moving object "gives" its force to the other | Equal-mass swap + energy bars; force is interaction, not possession |
| MEC-10 | Heavier bob swings faster | Mass slider does nothing to period (the scripted surprise) |
| MEC-14 | Centrifugal force throws you outward | Release-the-string button: ball flies tangent, not radially out |
| MEC-17 | Spinning up needs a push | No motor; radius change alone changes ω, L readout constant |
| GRV-01 | Orbit = no gravity | Gravity arrow stays on; satellite is perpetually falling |
| GRV-04 | Escape needs continuous thrust | Single impulse; coasting out past escape speed |
| GRV-13 | Grid sheet is literal spacetime | Card + toggle: remove sheet, orbits unchanged (Newton mode) |
| FLU-01 | Heavy things sink, light things float | Huge steel ship floats, tiny steel ball sinks: density decides |
| FLU-03 | Pressure depends on total water weight | Narrow vs wide tank, same depth gauge reads same |
| FLU-06 | Faster flow = higher pressure | Manometer drops at constriction where particles speed up |
| FLU-12 | Lift = equal transit time | Streamline timing markers arrive at different times; pressure integral shown |
| WAV-01 | Louder/faster source = faster waves | Amplitude/frequency sliders leave v unchanged; depth changes v |
| WAV-07 | Pitch change is volume change | Wavefront spacing visual + optional audio; loudness held constant |
| WAV-09 | Light bends because it "slows and turns like a car" (half-true) | Wavefront diagram shows Huygens construction honestly |
| WAV-12 | Covering half the lens cuts half the image | Mask tool: whole image, dimmer (add as WAV-12 variant) |
| ELM-01 | Current is used up by the bulb | Ammeters both sides read equal |
| ELM-03 | Battery supplies constant current | Parallel bulbs draw more total current; battery is (near) constant voltage |
| ELM-09 | Field lines are physical strings | Toggle lines/arrows/contours: same field, three drawings |
| ELM-16 | Magnet's energy lights the LED | Energy budget: hand work in = electrical out + losses |
| THM-01 | Temperature = heat | Two boxes same T, different N: different total energy, same thermometer |
| THM-09 | Heating always raises temperature | Plateau graph while ice melts; energy goes to phase, not T |
| THM-14 | Fridge creates cold / violates energy | Heat-flow arrows: Q_h = Q_c + W, counters balance |
| THM-15 | Entropy = "disorder" as a force | Microstate counting; unmixing is improbable, not forbidden (N=10 demo) |
| REL-02 | One twin's clock is "really" wrong | Both frames consistent; turnaround asymmetry named |
| REL-05 | Speeds simply add | Stacked 0.9c + 0.9c = 0.994c, never 1.8c |
| REL-06 | E=mc² means mass turns into energy routinely | KE=(γ−1)mc² accounting; rest energy usually stays locked |
| QNT-01 | Electron splits in half / goes through one slit | Single dots, fringe statistics; which-path toggle |
| QNT-04 | Brighter light = more energetic electrons | Intensity vs frequency dials separated; KE depends on f only |
| QNT-07 | Uncertainty = clumsy measurement | Packet math: ΔxΔp floor exists before any measurement |

## Appendix B — Default probes, graphs, and readouts per lab

So experiments feel like one instrument, not 128 one-offs. Each lab defines defaults; an
experiment may add at most two extra readouts before Advanced.

| Lab | Always-visible readout | Default graph (toggle) | Vector/field overlay default |
|---|---|---|---|
| Mechanics | speed of selected body, total energy | x(t) or energy bars | velocity on, force on contact |
| Gravity | period + eccentricity of selected body | radius(t) | velocity arrow; trails on |
| Fluids | pressure at probe depth | level/pressure(t) | particle color = speed |
| Waves/optics | f, λ, v (two set, one derived) | waveform / intensity profile | wavefronts or rays |
| Electricity | V and I at selected component | V(t) or I(t) on scope | current dots; field lines in field mode |
| Thermo | p, V, T of box | p–V or speed histogram | particle color = speed |
| Relativity | β and γ | age/position comparison bars | light-cone guides where relevant |
| Quantum | probability readout of selected outcome | |ψ|² plot | none (dots/cloud are the picture) |

Probe rules (doc 19): any readout can be pinned to the graph with one tap; CSV export includes
units and the experiment ID + parameter snapshot header, so a student's file is self-describing.

## Appendix C — Prerequisite graph (unlock hints, never hard locks)

Nothing is locked behind completion — a curious user may open QNT-09 first — but the Learn
path orders by these edges, and an experiment card shows "easier after: MEC-03" chips.

- MEC-01 → MEC-03 → MEC-04; MEC-05 → MEC-06; MEC-07 → MEC-08 → MEC-20
- MEC-10 → MEC-11, MEC-12 → MEC-13; MEC-14 → GRV-01; MEC-15 → MEC-16; MEC-17 → FLU-14
- GRV-01 → GRV-02 → GRV-03; GRV-01 → GRV-04 → GRV-09; GRV-06 → GRV-07 → GRV-11
- FLU-01 → FLU-02 → FLU-04; FLU-03 → FLU-05; FLU-07 → FLU-06 → FLU-12
- WAV-01 → WAV-02 → WAV-15 → QNT-01; WAV-05 → WAV-06; WAV-09 → WAV-10 → WAV-12
- ELM-01 → ELM-02 → ELM-03 → ELM-04 → ELM-05; ELM-09 → ELM-11; ELM-13 → ELM-14 → ELM-15
- ELM-16 → ELM-17/18 → ELM-19 → ELM-20
- THM-01 → THM-03/04 → THM-05; THM-01 → THM-02 → THM-16; THM-09 → THM-12 → THM-14
- REL-01 → REL-02/03 → REL-07 → REL-08; WAV-15 → QNT-01; THM-08 → QNT-10
- QNT-02 → QNT-03, QNT-07; QNT-04 → QNT-05 → QNT-06

## Appendix D — Production waves (order content is authored)

Authoring 128 experiments at once invites shallow filler; they are produced in waves, each
wave passing the full validator + screenshot + fa review before the next begins. The gallery
count only ever reflects finished waves.

1. **Wave 1 (first playable, 16):** MEC-01/03/10/15, GRV-01/13/15, FLU-01/10, WAV-01/11,
   ELM-01/09, THM-01/09, REL-01, QNT-01. Every lab has a Diff. 1–2 door.
2. **Wave 2 (school core, +32):** remaining Diff. 2 rows and MEC-07/12, GRV-04, FLU-06,
   WAV-12/15, ELM-03/16, THM-03, QNT-04.
3. **Wave 3 (depth, +48):** Diff. 3 rows, missions with star ratings, predict questions audited
   against Appendix A.
4. **Wave 4 (advanced, +32):** Diff. 4–5 rows; REL/QNT copy reviewed line by line for honesty.

A wave is done when: validator green, headless analytic checks green, fa+en screenshots
reviewed, and a beginner scenario test (doc 22) passes for its Diff. 1 rows. Partial waves
ship hidden behind a dev flag, never half-translated in the gallery.

## Appendix E — Persian terminology for catalog content

Fixed glossary so 128 fa texts speak one language (extends doc 21). Use these, not synonyms,
in titles/hints; plain-language explanation still accompanies first use.

| English | Persian (use this) | Avoid |
|---|---|---|
| velocity | سرعت (برداری: بردار سرعت) | — |
| acceleration | شتاب | — |
| momentum | تکانه | مومنتوم |
| torque | گشتاور | تورک |
| friction (static/kinetic) | اصطکاک ایستایی / جنبشی | — |
| restitution | ضریب بازگشت | — |
| orbit / eccentricity | مدار / خروج از مرکز | — |
| escape velocity | سرعت گریز | — |
| buoyancy | نیروی شناوری | — |
| pressure | فشار | — |
| viscosity | گرانروی | ویسکوزیته (only in Advanced note) |
| wavelength / frequency | طول موج / بسامد | فرکانس in beginner text |
| refraction / diffraction | شکست / پراش | — |
| interference | تداخل | — |
| focal length | فاصلهٔ کانونی | — |
| current / voltage / resistance | جریان / ولتاژ / مقاومت | — |
| capacitance / inductance | ظرفیت خازن / القاوری | — |
| electric field | میدان الکتریکی | — |
| induction | القا | — |
| entropy | آنتروپی | بی‌نظمی as definition |
| latent heat | گرمای نهان | — |
| efficiency | بازده | راندمان in beginner text |
| time dilation | اتساع زمان | — |
| length contraction | انقباض طول | — |
| wavefunction | تابع موج | — |
| tunneling | تونل‌زنی | — |
| uncertainty principle | اصل عدم قطعیت | — |
| mission / hint / predict | مأموریت / راهنمایی / پیش‌بینی کن | — |

Numbers in fa UI: Persian digits optional toggle (doc 21); formulas always render LTR inside
RTL text with bidi isolation; units stay Latin symbols (m/s, kg) with fa name on first use.

## Appendix F — Sandbox palette inventory (what experiments are built from)

The sandbox (doc 17) and experiments share one palette; an experiment is a pre-built scene
plus mission logic, never special-case code. If an experiment needs a part the palette lacks,
the part is added to the palette (with fa/en name, icon, inspector fields) in the same commit.

| Category | Parts (v1) |
|---|---|
| Bodies | box, sphere, cylinder, capsule, wedge/ramp, plank, irregular polygon (drawn), compound group |
| Constraints | hinge, slider rail, spring, rope (taut/slack), rigid weld, pulley + rope, motor (torque/speed), conveyor belt |
| Fields & forces | gravity zone (vector), wind/fan, magnet (pole pair), charged plate, impulse pad, attractor/repulsor point |
| Fluids | tank, water volume (SPH), heightfield pool, pump, drain, rain emitter, heater/cooler block |
| Waves/optics | wave source, barrier/slit, laser, lens (convex/concave), mirror (plane/concave/convex), prism, screen/sensor, polarizer |
| Circuits | battery, resistor, capacitor, inductor, LED, bulb, switch, motor, generator, transformer, fuse, wire, voltmeter, ammeter, oscilloscope probe |
| Thermo | gas box + piston, heater, thermometer, pressure gauge, insulated wall, conducting rod |
| Measurement | ruler, protractor, stopwatch/timing gate, force sensor, probe pin (any quantity), graph panel |
| Logic (no-code) | sensor (contact/light/temperature), timer, counter, comparator, if-then action wire, goal ring/target zone |
| Scenery | ground/floor styles, backdrop presets per lab, labels/annotations, camera bookmarks |

Palette rules: search in fa/en with synonyms (doc 13); every part has a one-line plain
description and a "try it" micro-scene; part count per scene is capped by tier with a human
message, not a silent failure; logic wires are visible curves with signal pulses, debuggable
by hovering (shows current value). Explosive/impulse parts are capped in config and named
"impulse pad" — Physia teaches momentum, not pyrotechnics.

## Appendix G — Hero scenes (first impression per lab)

Each lab opens on a living hero scene, already moving, beautiful at Medium tier on integrated
graphics, with one obvious thing to grab. Hero scenes are also the CI screenshot scenes and
the perf benchmark scenes (docs 07/22) — one artifact, three jobs, so they must stay honest.

| Lab | Hero scene | The one grabbable thing |
|---|---|---|
| Mechanics | Newton's cradle + ramp with rolling spheres, soft shadows | Pull a cradle ball |
| Gravity | Earth–Moon with trails, starfield, subtle bloom | Drag the Moon's velocity arrow |
| Fluids | Glass tank, water sloshing gently, floating + sinking objects | Drop an object in |
| Waves/optics | Ripple tank interference + laser through prism beside it | Move a dipper / rotate prism |
| Electricity | Lit circuit with flowing current dots + field lines toggle | Flip the switch |
| Thermo | Gas box, speed-colored particles, live histogram | Push the piston |
| Relativity | Light clock pair at β=0.8, tick counters diverging | Drag the speed slider |
| Quantum | Double-slit dots accumulating into fringes | Fire single electrons |
| Sandbox | Rube-Goldberg starter contraption, paused at the brink | Press play |

Hero acceptance: cold start to hero interactive <3 s on weak laptop; 60 fps Medium / 30 fps
Potato floor; screenshot reviewed fa-RTL + en-LTR, light + dark; no text baked into 3D assets
(all labels are UI, so localization never needs new art).

## Appendix H — Mission star rules (uniform across catalog)

- **1 star:** complete the goal at all. **2 stars:** complete within the stated budget
  (shots, parts, time, energy) **or** with ≤1 hint. **3 stars:** budget met, no hints, and
  predict question answered correctly where one exists. Thresholds are per-experiment data
  in the content file, shown on the goal card before starting — never hidden, never changed
  retroactively for completed missions.
- Budgets measure thinking, not reflexes: shots, parts, energy, hints. Timed budgets exist
  only where time is the physics (echo timing, resonance), never as arcade pressure.
- Failing a mission is impossible in the punitive sense: the scene stays playable, progress
  readout keeps updating, reset keeps parameters. Stars record best attempt; replaying for
  elegance is the intended loop.
- Solution replay unlocks after first completion or 3 hints: a ghost run of a reference
  solution the user can scrub (timeline system, doc 09), with parameter values visible.
- Accessibility: star criteria never require audio, color discrimination alone, or
  precision dragging without a numeric alternative (deep/13 §13).
