# Deep 03 — Mechanics and Sandbox: Physics Models, Solvers, Validation

> Reference for stage 03 (Mechanics lab) and stage 04 (Sandbox builder).
> Companion: docs 08 (physics engine), 09 (simulation core),
> 10 (mechanics), 17 (sandbox), stage-04. This file is the authority
> on *what model is simulated, where it breaks, and how we prove it*.
> Units are SI throughout. Every constant named here lives in typed
> config; nothing in this document licenses a magic number in UI code.

## 1. Scope and philosophy

Physia mechanics is Newtonian rigid-body dynamics: bodies do not
deform, bend, or break (except joint break thresholds), speeds are
far below c, and gravity in the sandbox is a uniform field unless a
later lab's solver is explicitly engaged. Within that domain the
simulation must be *quantitatively* right: a pendulum period, a
projectile range, and a collision outcome measured in-app must match
the textbook formula within the tolerances of section 11. Outside
that domain the UI must say so in plain Persian/English at the point
of use. Honest limits are a feature; fake generality is a bug.

Three layers, never confused in copy or code:

1. **Model** — the equations of section 2–7 (what nature does,
   idealised).
2. **Solver** — Rapier's discrete constraint solver (section 8),
   which approximates the model with measurable error.
3. **Presentation** — scaled visuals, trails, effects; never allowed
   to alter 1 or 2 silently.

## 2. Kinematics and dynamics of a rigid body

State per body: position of centre of mass `x`, orientation quaternion
`q`, linear velocity `v`, angular velocity `ω`. Mass `m`, inertia
tensor `I` (body frame, diagonalised by Rapier from collider shapes).

- Linear: `ΣF = m·a`, `a = dv/dt`.
- Angular: `Στ = I·α + ω × (I·ω)` (Euler equations). The gyroscopic
  term is real physics: a spinning asymmetric body precesses. Test:
  torque-free rotation of a box with I₁<I₂<I₃ is unstable about the
  intermediate axis (Dzhanibekov effect) — a named regression scene,
  because solvers that drop the `ω × Iω` term fail it visibly.
- Kinematics: `dx/dt = v`, `dq/dt = ½·Ω(ω)·q`.
- Kinetic energy: `KE = ½m|v|² + ½ωᵀIω`. Linear momentum `p = mv`,
  angular momentum `L = Iω` (about COM).

Inertia formulas used for primitives (about COM, principal axes):

| Shape | Inertia |
|---|---|
| Solid sphere radius r | (2/5)mr² |
| Hollow sphere | (2/3)mr² |
| Box a×b×c | m(b²+c²)/12, m(a²+c²)/12, m(a²+b²)/12 |
| Solid cylinder (axis) | ½mr²; transverse m(3r²+h²)/12 |
| Rod length L (centre) | (1/12)mL² |
| Rod (end) | (1/3)mL² |
| Disc (axis) | ½mr² |

Worked example: solid cylinder m=2 kg, r=0.10 m rolling without
slipping at v=2 m/s (ω=v/r=20 rad/s): translational KE=½·2·4=4 J,
rotational KE=½·(½·2·0.01)·400=2 J, total 6 J. The energy bar must
show the 2:1 split; a hollow cylinder of same m,r gives 4 J + 4 J.
This is the classic race-down-the-ramp demo: solid beats hollow
because less energy is diverted into rotation, `a = g sinθ/(1+I/mr²)`
⇒ solid sphere (5/7)g sinθ, solid cylinder (2/3)g sinθ, hollow
sphere (3/5)g sinθ, hoop (1/2)g sinθ. All four are acceptance tests.

Density presets (kg/m³, editable): cork 240, pine 500, oak 700,
ice 917, water 1000 (reference), aluminium 2700, steel 7800,
lead 11340. Mass is derived `m=ρV` unless overridden (stage-04 §6.1).

## 3. Forces in the sandbox

### 3.1 Uniform gravity

`F = m·g`, g default (0,−9.81,0) m/s². Presets: Moon 1.62, Mars
3.71, Jupiter 24.79, zero. Flat-field approximation: valid when scene
size ≪ planet radius. The inspector labels it; stage 05 owns true
inverse-square gravity. Gravity zones override g inside a volume
(sharp boundary is a model artefact — label it; a body straddling the
boundary uses COM sampling, documented).

### 3.2 Normal force and Coulomb friction

Contact constraint prevents interpenetration; normal force is
whatever the constraint requires (not a formula the user sets).
Friction: static `|F_t| ≤ μ_s F_n` (no slip), kinetic
`F_t = −μ_k F_n·v̂_t` opposing slip. Rapier combines pair
coefficients by its documented rule (average by default in Rapier);
Physia exposes the combine rule in Advanced settings because
"μ of the pair" is otherwise a hidden modelling choice.

Material presets (μ_s/μ_k/restitution e, indicative textbook values,
editable): ice–ice 0.10/0.03/0.10, wood–wood 0.50/0.30/0.30,
rubber–concrete 1.00/0.80/0.60, steel–steel 0.60/0.40/0.60,
glass–glass 0.90/0.40/0.70. Copy must call these *typical* values;
real coefficients vary with surface condition — glossary note.

### 3.3 Restitution and collisions

`e = |v_rel,n after| / |v_rel,n before|`, e∈[0,1]. e=1 elastic,
e=0 perfectly inelastic (bodies move together along normal).
Rapier applies restitution as a velocity bias above a threshold
speed (below it, e→0 to let stacks rest); threshold is config and
documented because it changes small-bounce behaviour visibly.

1D collision formulas (acceptance tests):

`v₁' = ((m₁−e·m₂)v₁ + (1+e)m₂v₂)/(m₁+m₂)`,
`v₂' = ((m₂−e·m₁)v₂ + (1+e)m₁v₁)/(m₁+m₂)`.

Example: m₁=2, m₂=1, v₁=3, v₂=0, e=1 ⇒ v₁'=1.0, v₂'=4.0 m/s;
p: 6→2+4 ✓; KE: 9→1+8 ✓. Same with e=0: common v=2 m/s,
KE 9→6 J, ΔKE=3 J reported as lost to heat/deformation (readout,
not hidden). Newton's cradle scene: near-elastic chain; solver must
not gain energy over 60 s (drift gate, section 11).

Oblique collisions: impulse along contact normal (+ friction
impulse tangentially, capped by μ·J_n). Spin–friction coupling
(billiard draw/follow) emerges from this; test scene included.

### 3.4 Springs and damping

Hooke: `F = −k(x−x₀) − c·v_rel` along the spring axis; PE=½k(x−x₀)².
Oscillation: `ω₀=√(k/m)`, `T=2π√(m/k)`, critical damping
`c_c=2√(km)`, damping ratio `ζ=c/c_c`. Example: m=0.5 kg, k=200 N/m
⇒ T=2π√(0.0025)=0.314 s, c_c=2√100=20 N·s/m. ζ<1 underdamped
(ringing), ζ=1 fastest return, ζ>1 sluggish — slider labelled with
regime name in fa/en. Series/parallel: k_series⁻¹=Σkᵢ⁻¹,
k_parallel=Σkᵢ (two-spring demo scene).
Stability: explicit treatment needs `dt ≪ 2/ω₀`; k=10⁶ N/m, m=0.1 kg
⇒ ω₀≈3162 rad/s, period 2 ms — at 120 Hz the spring is
unresolvable; UI warns and suggests substeps/stiffer-solver joint
(stage-04 §12). Rapier spring joints use constraint formulation
(stiffer-stable) vs force springs (explicit) — the catalog must say
which each tool uses; mixing them silently is forbidden.

### 3.5 Ropes, chains, pulleys

Rope = taut-only distance constraint (inextensible idealisation).
Real rope stretch/sag: sag emerges only from segmented chains
(each segment a small body + joint); segment count vs performance
is config. Catenary check: uniform chain between equal supports,
sag vs analytic catenary within 5% at 32 segments (test).
Pulley: ideal massless/frictionless default ⇒ tension uniform,
Atwood `a=g(m₁−m₂)/(m₁+m₂)`, tension `T=2m₁m₂g/(m₁+m₂)`.
Example m₁=3,m₂=2: a=1.962 m/s², T=23.54 N. Optional wheel inertia
I_w: `a=(m₁−m₂)g/(m₁+m₂+I_w/r²)` — Advanced toggle, labelled.
Gun tackle / block-and-tackle: mechanical advantage = supporting
rope count; work in = work out (energy readout proves it).

### 3.6 Motors, conveyors, fans, magnets, impulse

- Motor: velocity servo with torque cap (stage-04 §6.5);
  `P=τ·ω` readout; stall torque and no-load speed are the two
  honest parameters, shown as a torque–speed line in Advanced.
- Conveyor: moving-surface friction boundary; a box placed on it
  accelerates at ≤μ_k g until matching belt speed (test).
- Fan/wind zone: drag-model force toward air velocity,
  `F=½ρC_dA|v_air−v|(v_air−v)`; labelled approximation.
- Magnet: point inverse-square `F=±k/(r²+r_min²)` capped, labelled
  simplified; real dipole fields are the E&M lab's job. No
  perpetual-motion exploit: capped force + energy readout exposes
  any net gain in a magnet loop scene (named test).
- Impulse emitter: `J(r)=J₀max(0,1−r/R)`, Δv=J/m per body;
  momentum added is reported; caps in schema.

### 3.7 Air drag and terminal velocity

Quadratic: `F=−½ρ_airC_dA|v|v` (default model when drag on).
Linear (Stokes) option for tiny/slow bodies: `F=−6πηrv`, labelled
regime Re≪1. Terminal velocity `v_t=√(2mg/(ρC_dA))`; example
stage-04 §6.6 ≈32.9 m/s. Projectile with drag has no closed form —
integrated; range readout vs vacuum formula shows drag effect
honestly. Magnus effect (spinning ball curve) optional toggle,
`F∝ω×v`, labelled model with coefficient in config.

## 4. Canonical experiments (formulas = acceptance tests)

### 4.1 Projectile

Vacuum: `x=v₀cosθ·t`, `y=v₀sinθ·t−½gt²`,
range `R=v₀²sin2θ/g`, apex `H=(v₀sinθ)²/2g`, flight
`T=2v₀sinθ/g`. Example v₀=20, θ=45°: R=40.77 m, H=10.19 m,
T=2.88 s. Complementary angles (30°/60°) equal range — demo.
Independence of horizontal/vertical motion: dropped vs launched
ball land together (scene + test).

### 4.2 Inclined plane

`a=g(sinθ−μ_kcosθ)` sliding; static holds iff `tanθ≤μ_s`.
Example θ=30°, μ_k=0.20 ⇒ a≈3.21 m/s². Rolling without slipping:
section 2 factors. Angle-of-repose measurement scene recovers μ_s
from slip angle: μ_s=tanθ_c (test ±0.02).

### 4.3 Pendulum

Small angle `T=2π√(L/g)`; L=1 m ⇒ 2.006 s. Large amplitude
correction `T≈T₀(1+θ₀²/16+11θ₀⁴/3072)`: θ₀=60° ⇒ +7.3% — the
sim must show it (it integrates the real equation
`θ̈=−(g/L)sinθ`), and the analytic panel must use the corrected
formula, not pretend small-angle holds. Physical pendulum
`T=2π√(I/(mgd))`. Foucault/rotation effects: not modelled, labelled.
Double pendulum: chaotic, energy conserved, sensitivity demo —
deterministic replay must still hash-match (chaos ≠ randomness).

### 4.4 Torque, balance, centre of mass

`τ=rF sinφ`; example 10 N at 0.5 m perpendicular ⇒ 5.0 N·m.
Seesaw balance `m₁d₁=m₂d₂`. COM `x_cm=Σmᵢxᵢ/Σmᵢ`; stability:
tip-over when COM projection leaves support polygon (scene).
Angular momentum conservation: figure-skater scene (arms in ⇒ ω up,
Iω const, KE increases — work done by muscles; readout explains
where extra KE came from: the motor/constraint doing work).

### 4.5 Work, energy, power

`W=F·d cosφ`, `P=dW/dt=F·v`. Work–energy theorem ΔKE=W_net checked
numerically in tests. Energy bars: KE (trans+rot split), gravitational
PE (datum labelled, default floor), spring PE, cumulative losses
(friction/restitution), cumulative input (motors/impulses).
Invariant displayed: KE+PE+losses−input = const ± drift.

### 4.6 Circular motion (mechanics view)

Centripetal `a=v²/r`, `F=mv²/r`; banked curve, loop-the-loop
minimum speed at top `v≥√(gr)` (normal force →0), conical pendulum.
Stage 05 owns orbital circular motion; formulas must agree where
they overlap (v=√(gr) vs v=√(GM/r) with g=GM/r² — cross-check test
in deep/04).

### 4.7 Oscillations beyond springs

Mass–spring vertical: equilibrium stretch `x_eq=mg/k`, period
unchanged. Coupled oscillators / normal modes (two masses, three
springs): mode frequencies analytic, scene optional Advanced.
Driven resonance + Q: amplitude peak, phase flip through resonance;
damping slider. Torsional pendulum `T=2π√(I/κ)`.

## 5. Joints and constraints (model view)

| Joint | DOF removed | Parameters | Failure mode to guard |
|---|---|---|---|
| Fixed/weld | 6 | breakForce/Torque | Solver fighting gravity in tall stacks |
| Hinge | 5 (1 rot free) | axis, limits, motor | Limit jitter at high ω |
| Slider | 5 (1 trans free) | axis, limits, motor | Binding under side load |
| Spring | 0 (force) | k, x₀, c | Explicit instability §3.4 |
| Rope/distance | 1 (taut only) | length | Slack→taut snap impulse |
| Ball/socket | 3 trans | limits cone | Twist drift |

Constraint error correction (Baumgarte/ERP-style) can inject energy;
Rapier's parameters are config-exposed in Advanced with defaults
from docs 08. Joint break: monitored impulse vs threshold, event +
visual snap; broken joint never re-heals silently.

## 6. Logic/sensor physics interface (sandbox)

Sensors sample solver state at tick boundaries (stage-04 §5):
touch = contact-begin event with impulse magnitude available;
zone = COM-in-volume (labelled; partial overlap option uses AABB);
speed = |v| of COM. Actions apply at tick start: impulse, motor
setpoint, spawn (at rest unless launcher), destroy. One-tick latency
is documented and tested (timer exactness, stage-04 §13); users
building feedback loops get delay-node semantics, not race conditions.
Sensor thresholds have hysteresis ε to prevent chatter; chatter
counter in Advanced diagnostics.

## 7. Numerical solver (Rapier) — what to trust, what to check

- Integration: semi-implicit (symplectic) Euler inside Rapier at
  fixed dt (60/120/240 Hz config, default 120). Symplectic ⇒
  bounded energy oscillation for conservative systems, no secular
  drift in the ideal case; contacts/joints add the real error.
- Solver: sequential impulses with warm starting, split-impulse
  position correction (avoids energy gain from penetration fix).
- Sleeping: islands sleep below velocity thresholds (config);
  sleeping must never freeze a body that logic/motors act on —
  wake-on-action test. Sleep is visible in dev overlay.
- CCD: swept tests for fast bodies (config speed threshold);
  tunneling detector in dev mode reports missed crossings
  (docs 08); thin-wall + 10⁴ m/s test must collide or clamp loudly.
- Determinism: Rapier deterministic mode + fixed dt + ordered
  inputs ⇒ hash-identical replay on same build/platform; cross-
  platform float differences documented (docs 09), replay files
  store platform/build.
- Substeps: raising physics rate is the honest accuracy lever;
  adaptive substepping disabled in deterministic mode.

Error budget expectations (measured, section 11): energy drift
<0.5%/min frictionless pendulum at 120 Hz; stack of 10 boxes stable
60 s (max creep <1 mm/s after settle); jointed pendulum chain
energy bounded. If a Rapier upgrade changes these, CI catches it.

## 8. Stability pathologies and mitigations

| Pathology | Cause | Mitigation / UX |
|---|---|---|
| Stack jitter | Contact solver iteration limit | Iterations config by tier; sleep; restitution threshold |
| Joint explosion | Over-constrained loop, huge k | Compile-time loop warning; k clamp + guidance |
| Tunneling | v·dt > thickness | CCD threshold; velocity clamp + explanation |
| Energy gain | Penetration correction, restitution at rest | Split impulse; e-threshold; drift readout |
| Deep overlap pop-out | Spawn inside geometry | Ghost warning; capped recovery velocity |
| Rope snap | Slack→taut at speed | Impulse cap option labelled; chain segments |
| Mass-ratio blow-up | 10⁶:1 in one stack | Warning chip; solver iterations; documented limit |
| NaN | Overflow, zero mass, bad quaternion | Schema clamps; NaN guard pauses + names body |

## 9. Energy/momentum diagnostics (honesty instruments)

Computed every tick in worker, displayed at 10 Hz: KE_trans, KE_rot,
PE_grav, PE_spring, p_total, L_total (about origin, labelled),
cumulative friction/restitution loss (estimated from contact
impulses — estimation method documented in code + here: sum over
contacts of normal impulse × approach speed × (1−e²)/2-style
bookkeeping; labelled estimate), motor/impulse input work.
Drift = (E_now + losses − input − E_start)/max(|E_start|,ε).
Amber threshold config (default 2%); clicking drift chip opens
plain-language explanation. These readouts are how Physia *proves*
honesty instead of asserting it.

## 10. Sandbox-specific modelling decisions

- Mixed scenes: stage-05+ tools in sandbox follow their own solvers;
  interaction matrix documented per pair (e.g. rigid body under
  N-body gravity: COM force only, no tidal torque — labelled).
- Scale: sandbox default room 20×10×20 m, grid 0.5 m; objects
  0.01–10 m schema range; outside ⇒ clamp + explanation. Human
  figure reference toggle for scale (1.7 m silhouette).
- Time: slow-motion 0.05×–4× (sandbox), fixed-dt substeps scale;
  slow-mo must not change outcomes (same dt, fewer ticks — test).
- Undo vs simulation: document history only (stage-04 §12).
- Spawn caps by tier; cap refusal is a toast + chip, never silent.

## 11. Validation matrix (analytic vs simulated)

| # | System | Analytic | Tolerance |
|---|---|---|---|
| 1 | Projectile range/apex/time | §4.1 | ±1% |
| 2 | Incline slide + repose angle | §4.2 | ±2%, μ ±0.02 |
| 3 | Rolling race 4 shapes | §2 factors | order + a ±3% |
| 4 | Elastic/inelastic collision | §3.3 | ±1%, p exact-ish |
| 5 | Pendulum small/large angle | §4.3 corrected | ±0.5% / ±1% |
| 6 | Spring period/energy/damping regimes | §3.4 | ±1% |
| 7 | Atwood + tension | §3.5 | ±1% |
| 8 | Seesaw torque balance | §4.4 | ±1% |
| 9 | Terminal velocity | §3.7 | ±3% |
| 10 | Conveyor capture | a≤μ_k g, match belt v | ±5% |
| 11 | Loop-the-loop min speed | √(gr) | ±5% |
| 12 | Energy drift pendulum 60 s | 0 | <0.5% |
| 13 | Stack stability 10 boxes 60 s | rest | creep <1 mm/s |
| 14 | Dzhanibekov flip | qualitative period | scene check |
| 15 | Determinism replay | hash | exact |
| 16 | No-NaN fuzz 10k steps | finite | exact |

Each row is a CI test with the formula cited in the test name;
tolerance changes require updating this file in the same commit.

## 12. Worked example: Rube-Goldberg energy audit

Ball m=0.2 kg starts h=1.5 m (PE=2.94 J), rolls down ramp
(losses 0.3 J), hits dominoes, triggers launcher imparting
J=0.6 N·s to 0.1 kg ball (Δv=6 m/s, KE=1.8 J input logged),
lands in cup. Audit panel: start 2.94 + input 1.8 − losses
(measured) = final KE+PE ± drift. If drift >2%, chip explains
likely causes (deep overlap, stiff spring, mass ratio) with links
to the offending objects. This scene is a committed fixture.

## 13. What we deliberately do not model (labelled in UI)

Deformation/fracture, air buoyancy on ordinary bodies (toggle:
ρ_air displaced, tiny), Coriolis/centrifugal from Earth rotation,
relativistic effects, quantum anything, real material fatigue,
temperature-dependent friction. Each absence that a user might
reasonably expect has a glossary entry: "Physia doesn't model X
because …; the lab that touches it is …".

## 14. References for implementers

Goldstein, Poole & Safko, *Classical Mechanics* (rigid body,
oscillations); Marion & Thornton (pendulum corrections);
Rapier documentation (solver, determinism, CCD); Baraff & Witkin,
*Physically Based Modeling* (constraints, stability);
Mueller et al. position-based dynamics lineage for intuition on
constraint error. Cite formula sources in test files (docs 22).

## 15. Worked numeric examples (regression vectors)

Each row is a unit-test vector: inputs, formula, expected output.
Implementers copy these into tests; changing a value requires
changing this table in the same commit with justification.

| Case | Inputs | Formula | Expected |
|---|---|---|---|
| Free fall | h=5 m, g=9.81 | t=√(2h/g), v=√(2gh) | t=1.010 s, v=9.90 m/s |
| Projectile | v₀=20 m/s, θ=30° | R=v₀²sin60°/g | R=35.31 m, T=2.04 s |
| Projectile apex | v₀=20, θ=45° | H=(v₀sinθ)²/2g | H=10.19 m |
| Incline static limit | μ_s=0.5 | θ_c=atan μ_s | θ_c=26.6° |
| Incline slide | θ=30°, μ_k=0.2 | a=g(sinθ−μ_kcosθ) | a=3.21 m/s² |
| Friction stop | v=10 m/s, μ_k=0.4 | d=v²/(2μ_k g) | d=12.74 m |
| Elastic collision | 2 kg@3, 1 kg@0, e=1 | §3.3 | 1.0 / 4.0 m/s |
| Inelastic collision | same, e=0 | common v | 2.0 m/s, ΔKE=3 J |
| Pendulum | L=0.25 m | T=2π√(L/g) | T=1.003 s |
| Pendulum large | L=1 m, θ₀=60° | corrected §4.3 | T≈2.15 s |
| Spring period | m=0.5, k=200 | T=2π√(m/k) | T=0.314 s |
| Spring stretch | m=2 kg hanging, k=200 | x=mg/k | x=0.098 m |
| Atwood | 3 kg / 2 kg | §3.5 | a=1.962, T=23.5 N |
| Torque | 10 N, 0.5 m, 30° | τ=rFsinφ | τ=2.5 N·m |
| Rolling sphere | θ=30° solid | a=(5/7)g sinθ | a=3.50 m/s² |
| Rolling hoop | θ=30° | a=(1/2)g sinθ | a=2.45 m/s² |
| Terminal velocity | §3.7 sphere | √(2mg/ρC_dA) | 32.9 m/s |
| Centripetal | v=10, r=5 | a=v²/r | a=20 m/s² (≈2g) |
| Loop minimum | r=2 m | v=√(gr) | v=4.43 m/s |
| Skater | I: 4→1 kg·m², ω₁=2 | Iω const | ω₂=8 rad/s, KE ×4 |

## 16. Solver settings guidance (defaults, all in config)

| Setting | Default | Why / when to change |
|---|---|---|
| Physics rate | 120 Hz | 60 Hz Potato w/ warning; 240 Hz stiff scenes |
| Solver iterations | Rapier default, tier-scaled | Tall stacks raise; cost linear |
| Restitution threshold | 1 m/s approach speed | Below: no bounce, stacks rest |
| Sleep velocity | 0.05 m/s, 0.05 rad/s | Lower = less premature freezing |
| CCD threshold | v·dt > ½ min dimension | Fast/small bodies only (cost) |
| Penetration recovery | capped velocity | Prevents pop-out energy gain |
| Joint stiffness (spring) | constraint form | Force form only for soft k |
| Max velocity clamp | 100 m/s sandbox | Above: clamp + explain (CCD scene excepted) |
| Max mass ratio warning | 1000:1 in contact island | Chip + iteration suggestion |

Changing a default is a physics change: update §11 tolerances
evidence in the same commit; never tune silently to pass a test.

## 17. Sandbox document invariants (testable)

1. Every object id unique; every wire endpoint exists or is
   flagged dangling (never silently dropped).
2. Params always within schema ranges after any edit/import.
3. Group membership acyclic; depth ≤ config max.
4. Logic graph acyclic except through delay/timer nodes.
5. Play→Stop returns document hash to pre-play value.
6. Undo-all after random commands returns initial hash.
7. Export→import round-trip preserves hash (except timestamps).
8. Unknown toolId objects survive round-trip byte-stable in params.
9. Autosave backup chain: newest valid always loadable.
10. Deterministic replay hash equal across runs on same build.

Property tests generate random documents/commands and assert
1–7; fuzz imports assert 2, 8, 9 under corrupted inputs.

## 18. Teaching notes (copy guidance, fa/en)

- Name the misconception each experiment targets: heavier falls
  faster (vacuum drop), force needed to keep moving (frictionless
  puck), action–reaction cancel (cart push), centrifugal force
  throws you out (rotating frame label), energy is used up
  (losses bar). Hints address the misconception, not just steps.
- Prediction before play: guided scenes ask, then run, then show
  measured vs predicted. Wrong prediction is never punished.
- Plain words first, term second: "how hard it is to stop
  spinning (moment of inertia)" pattern in glossary entries.
- Numbers always with units and human scale ("about as fast as
  a running person" for 5 m/s in beginner readouts, optional).

## 19. Interaction matrix with later labs (sandbox mixing)

| Pair | Interaction simulated | Not simulated (labelled) |
|---|---|---|
| Rigid + N-body gravity | COM force from point masses | Tidal torque on extended body |
| Rigid + SPH fluid | Buoyancy/drag/splash coupling | Wetting film, added-mass exactness |
| Rigid + heightfield | Draft equilibrium, wave push | Slamming loads detail |
| Rigid + wave tank | None (separate volumes) | — stated in UI |
| Rigid + optics | Sensor on screen irradiance | Radiation pressure (real but tiny; annotation value only) |
| Logic + all | Tick-aligned actions/sensors | Sub-tick timing |

Any new pair added by a later stage extends this table in the
same commit as the feature; undocumented interaction = bug.
