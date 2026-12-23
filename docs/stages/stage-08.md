# Stage 08 — Electricity and Magnetism

> Read first: `AGENTS.md`, `docs/00-vision.md`, `docs/02-ux-ui.md`,
> `docs/04-architecture.md`, `docs/05-graphics-engine.md`,
> `docs/07-performance.md`, `docs/09-simulation-core.md`,
> `docs/14-electricity-magnetism.md`, `docs/deep/05-electricity-thermodynamics.md`,
> `docs/19-data-graphs.md`, `docs/21-i18n-accessibility.md`, `docs/22-testing-qa.md`.
> This stage only. Do not merge with Stage 09. Thinking level: High.
> A stage is done only with a pushed commit, green CI, and `PROGRESS.md`
> evidence (commit, CI run, test counts, screenshots, budgets). Your own
> claim is never enough. No stubs, no inflated counts.

## 1. Goal

A learner who has never seen a circuit drags a battery, a resistor, and an
LED onto a glowing 3D bench, connects them with snapping wires, and within
five minutes sees current flow, reads voltage and current that obey
Kirchhoff's laws, breaks the circuit safely (short circuit, blown fuse),
then moves to a field lab where point charges bend field lines and a moving
charge spirals in a magnetic field, and finally spins a DC motor and turns
it into a generator. Every number on screen comes from a real solver:
modified nodal analysis (MNA) for circuits, analytic superposition for
fields, Boris/leapfrog integration for Lorentz motion. Nothing is animated
to *look* right while being numerically wrong.

## 2. Scope

In scope, all of it working, none of it a placeholder:

- Circuit bench (3D, drag-and-drop components, wire drawing with snapping).
- DC and transient circuit solving by MNA with companion models.
- Components: battery/DC source, AC source, resistor, capacitor, inductor,
  switch, LED, incandescent lamp, fuse, DC motor, generator, ground,
  voltmeter, ammeter, wire/junction.
- Live readouts: node voltage, branch current, power, charge/energy stored.
- Field lab: point charges, dipole, parallel plates, field lines,
  equipotential surfaces/contours, field vectors, test-charge probe.
- Magnetic lab: bar magnet / solenoid field model, Lorentz force,
  cyclotron/helix motion, velocity selector, Hall-effect sketch model.
- Induction: moving magnet through coil, Faraday EMF, Lenz direction,
  transformer (ideal + lossy option), DC motor/generator cutaway.
- Guided experiments and measurement probes feeding Stage 11 missions
  (mission *engine* is Stage 11; this stage exposes checkable state).
- fa/en strings, RTL layout, keyboard operation, reduced motion.

## 3. Non-goals

- No semiconductor device physics: LED/diode is a documented piecewise
  model, no transistor, no SPICE-level nonlinear Newton iteration beyond
  the LED clamp described in §7.4.
- No RF, transmission lines, skin effect, or radiation from circuits.
- No full Maxwell PDE solve (no FDTD/FEM); fields are analytic
  superposition of named sources (§10). Do not claim otherwise in UI copy.
- No PCB layout, no mains-wiring instruction, no safety certification.
- No new mission/curriculum system (Stage 11), no sandbox scripting
  (Stage 12+), no multiplayer.

## 4. Prerequisites

- Stages 00–07 done with evidence: app shell, scene IR, fixed-timestep
  simulation core in a worker, renderer tiers, graphs/probes, i18n/RTL,
  screenshot mode, perf gates. If any is missing, stop and report; do not
  rebuild it inside this stage.
- Typed config (`docs/07`) is the only home for numeric limits below;
  every limit named here becomes a config key, not a literal in UI code.
- Deterministic mode: same seed + same inputs = same result (Stage 02/03
  contract) must hold for the field-particle integrator too.

## 5. Architecture

### 5.1 Module layout (names indicative, keep the boundaries)

- `sim/electricity/mna.ts` — pure solver, no DOM, no Three.js, worker-safe.
- `sim/electricity/components.ts` — component stamps and parameter schemas.
- `sim/electricity/fields.ts` — analytic E/B superposition, line tracing.
- `sim/electricity/lorentz.ts` — Boris pusher for charged particles.
- `sim/electricity/induction.ts` — flux, EMF, motor/generator model.
- `labs/electricity/` — React panels + Three.js scene graph driven from IR.
- Renderer never mutates simulation state; simulation never imports React.
- Solver runs in the existing simulation worker; UI sends IR edits,
  worker returns solved node voltages/branch currents per step.

### 5.2 Scene IR additions (versioned, migrated, schema-validated)

```ts
type TerminalId = string;            // `${componentId}:${terminalName}`
interface CircuitComponent {
  id: string;
  kind: 'battery'|'acSource'|'resistor'|'capacitor'|'inductor'|'switch'
      | 'led'|'lamp'|'fuse'|'motor'|'generator'|'ground'|'voltmeter'
      | 'ammeter';
  params: Record<string, number>;    // SI units only, schema-checked
  position: [number, number, number];
  rotationY: number;                 // bench-plane rotation, radians
}
interface Wire {
  id: string;
  from: TerminalId;
  to: TerminalId;
  waypoints: [number, number, number][];  // visual routing only
}
interface FieldSource {
  id: string;
  kind: 'pointCharge'|'dipole'|'plates'|'barMagnet'|'solenoid'|'wireCurrent';
  params: Record<string, number>;
  position: [number, number, number];
  orientation: [number, number, number, number]; // quaternion
}
```

- Wires are ideal (0 Ω) unless the user enables wire resistance in
  Advanced; then each wire stamps `wireResistancePerMetre × length`.
- Node identity is derived, never stored: union-find over terminals joined
  by wires and closed switches. Recompute on every edit; cache by IR hash.
- Every IR change is one undoable transaction; undo/redo spam is debounced
  and transactional (existing shell contract).

### 5.3 Solver data flow per fixed step

1. Build node map (union-find); pick reference node (ground if present,
   else the battery negative terminal, else node 0 — and say so in UI).
2. Stamp conductances and companion models into MNA matrix `A`, RHS `z`.
3. Solve `A·x = z` (dense LU with partial pivoting; size cap in §13).
4. Recover branch currents, powers, stored charge/energy.
5. Publish an immutable snapshot: node voltages, branch currents,
   component states (fuse blown, LED brightness, motor ω), diagnostics.
6. Renderer interpolates visuals (wire glow, rotor angle) between
   snapshots; readouts show the latest solved values, never interpolated
   fake values.

## 6. Component catalog (each: model, params, defaults, limits)

| Component | Model | Params (SI) | Default | Allowed range |
|---|---|---|---|---|
| Battery | ideal V source + series R | `voltage`, `internalResistance` | 9 V, 0.5 Ω | 0–48 V, 0–100 Ω |
| AC source | V(t)=V₀·sin(2πft+φ) + series R | `amplitude`, `frequency`, `phase` | 10 V, 50 Hz | 0–48 V, 0.1–1000 Hz |
| Resistor | Ohm, optional tempco off | `resistance` | 100 Ω | 0.1 Ω–10 MΩ |
| Capacitor | companion model §7.3 | `capacitance`, `initialVoltage` | 100 µF, 0 V | 1 pF–1 F |
| Inductor | companion model §7.3 | `inductance`, `initialCurrent` | 10 mH, 0 A | 1 µH–10 H |
| Switch | 1 mΩ closed / 1 GΩ open | `closed` | open | boolean |
| LED | piecewise §7.4 | `forwardVoltage`, `seriesResistance`, `color` | 2.0 V, 5 Ω | 1.2–3.6 V |
| Lamp | R(T) filament, thermal lag | `ratedVoltage`, `ratedPower` | 6 V, 3 W | — |
| Fuse | melts when ∫I²dt > rating | `ratingCurrent`, `i2t` | 1 A | 0.05–30 A |
| Motor | DC machine §11 | `ke`, `kt`, `armatureResistance`, `inertia`, `loadTorque` | see §11 | — |
| Generator | same machine, driven ω | same + `driveSpeed` | — | — |
| Ground | reference node marker | — | — | — |
| Voltmeter | 10 MΩ branch, readout | — | — | — |
| Ammeter | 0.01 Ω branch, readout | — | — | — |

- Color bands on resistors render from the value (4-band code) and update
  live; the numeric value is always also shown as text (never color-only).
- Lamp brightness from dissipated power with a first-order thermal lag
  (τ = 80 ms config) so it warms up visibly but honestly; label it a model.
- Fuse state is part of simulation state: blown fuse = open branch, spark
  burst, human message, one-click "replace fuse" fix-it button.

## 7. Circuit solver (MNA) — formulas and rules

### 7.1 Stamping

Unknowns: non-reference node voltages, then currents of voltage-defined
branches (battery, AC source, closed-switch idealization if used).
Resistor conductance `g = 1/R` between nodes a,b stamps
`A[a][a]+=g, A[b][b]+=g, A[a][b]-=g, A[b][a]-=g`.
Voltage source V between a,b adds a row/column pair enforcing
`V_a − V_b = V` with branch current as an unknown. Current sources add
to RHS only. Series internal resistance is stamped as a real resistor
node so short-circuit current is finite and physical: `I_sc = V/R_int`.

### 7.2 Singular and floating cases (must never NaN)

- Floating subcircuit (no path to reference): detect via graph reachability;
  add `gmin = 1e-12 S` from every node to reference (SPICE practice) so
  the matrix solves, and show a gentle hint: "This part is not connected
  to the battery yet." Voltages in a floating island are labeled
  "relative — not connected" in Advanced readout.
- Two ideal voltage sources in parallel with different voltages, or a
  voltage source shorted by an ideal wire: series R (battery) and wire
  resistance floor (1 mΩ) keep it finite; if the user set both to zero in
  Advanced, clamp to the floor and explain in one sentence.
- Open circuit: current exactly 0 in that branch; capacitor charges to
  source voltage; no division by zero anywhere (guard `g` stamps).
- LU pivot < 1e-14 relative: fall back to gmin-augmented resolve; if still
  singular, freeze last good snapshot, show human error with fix-it
  (highlight the offending loop), log diagnostics. Never white-screen.

### 7.3 Transient companion models (trapezoidal, fixed dt)

Capacitor: `i(t) = (2C/dt)·v(t) − [(2C/dt)·v(t−dt) + i(t−dt)]`, i.e.
conductance `G = 2C/dt` in parallel with history current source.
Inductor: `G = dt/(2L)` with dual history source. Trapezoidal is
A-stable; document ringing risk at stiff switching and mitigate: on a
switch toggle or fuse blow, take one backward-Euler step (L-stable),
then resume trapezoidal. Initial conditions come from IR params;
"reset experiment" restores them exactly.

### 7.4 LED piecewise model (honest, documented)

Below `Vf`: leakage conductance 1e-9 S (dark). At/above `Vf`: voltage
clamped by a stiff conductance `1/seriesResistance` branch with offset
`Vf`. Solve with at most 8 fixed-point iterations re-stamping the LED
state; if not converged, keep last state and flag in diagnostics (must
not happen in tests). Brightness ∝ forward current, saturating curve,
plus a plain-language card: "A real LED's current grows exponentially;
Physia uses a simplified two-part model so the numbers stay stable."
Reverse breakdown is not modeled; reverse voltage shows "blocked".

### 7.5 Worked examples (these become tests, §14)

1. Series: 9 V battery (R_int = 0 in test), 100 Ω + 200 Ω.
   `I = 9/300 = 0.030 A`; drops 3.0 V and 6.0 V; powers 0.090 W, 0.180 W;
   total 0.270 W = 9 V × 0.030 A. KVL residual < 1e-9 V.
2. Parallel: 12 V across 6 Ω ∥ 3 Ω. `R_eq = 2 Ω`, `I_total = 6 A`,
   branch currents 2 A and 4 A, KCL residual < 1e-9 A.
3. Divider with load: 10 V, 1 kΩ/1 kΩ divider loaded by 1 kΩ to ground:
   lower leg = 500 Ω, `V_out = 10 × 500/1500 = 3.333 V` (not 5 V — the
   classic surprise; guided experiment uses exactly this).
4. RC charge: 8 V, R = 10 kΩ, C = 100 µF → τ = RC = 1.0 s.
   `V_C(τ) = 8(1 − e⁻¹) = 5.06 V` (63.2%); `V_C(5τ) = 7.95 V` (99.3%).
   Initial current 0.80 mA decaying exponentially.
5. RL rise: 10 V, R = 10 Ω, L = 0.5 H → τ = L/R = 50 ms,
   `I(τ) = 1(1 − e⁻¹) = 0.632 A`, final 1.0 A, stored energy
   `½LI² = 0.25 J`.
6. Short circuit: 9 V, R_int = 0.5 Ω, wire floor 1 mΩ →
   `I ≈ 17.96 A`; 1 A fuse (I²t rating in config) blows; after blow,
   current 0, battery terminal voltage back to 9 V. No NaN, no crash.
7. LED: 5 V, 220 Ω, Vf = 2.0 V, series 5 Ω →
   `I = (5 − 2)/225 = 13.3 mA`; resistor drop 2.93 V.

## 8. Field lab — formulas

- Point charge: `E = (1/4πε₀)·q·r̂/r²`, `V = (1/4πε₀)·q/r`,
  `k = 8.987551787e9 N·m²/C²` (config constant, cited in About/science).
- Superposition is exact for the listed sources; equipotentials from
  `V(x)` evaluated on a grid + marching squares (2D slice) / marching
  cubes iso-surface (3D, Medium tier and up; Potato gets slice contours).
- Dipole: two point charges ±q separated by d (not the far-field
  approximation) so near-field lines are correct; moment `p = qd` shown.
- Parallel plates: uniform `E = σ/ε₀` between plates with analytic
  fringe falloff outside the plate footprint (documented approximation,
  labeled on the model card); `V = Ed` across gap d.
- Field lines: RK4 integration of `dx/ds = Ê(x)` seeded on spheres around
  positive charges (count ∝ |q|, capped), terminating on negative charges,
  plates, or domain bounds. Line density is illustrative; the card says
  so. Arrowheads show direction; color encodes |E| on a log scale with a
  legend in V/m, color-blind-safe palette option honored.
- Worked example: q₁ = q₂ = +1 µC, 0.10 m apart →
  `F = kq²/r² = 8.988e9 × 1e-12 / 0.01 = 0.899 N` repulsive.
  At midpoint E = 0 but V = 2kq/0.05 = 3.60e5 V — the "zero field,
  nonzero potential" guided moment. E at 0.10 m from a single 1 µC:
  `8.99e5 V/m`.
- Softening: inside radius `r_soft = 5 mm` (config) field is capped to
  avoid singularity when a probe/test charge sits on a source; the cap is
  disclosed on the model card and in Advanced readout ("capped").

## 9. Magnetism and Lorentz motion

- Sources: bar magnet as two magnetic poles? No — as a dipole field
  `B = (μ₀/4π)[3r̂(m·r̂) − m]/r³` outside the magnet body (labeled
  approximation; inside-body field not shown), solenoid on-axis
  `B = μ₀nI` with off-axis dipole falloff blend, straight wire
  `B = μ₀I/(2πr)` azimuthal (exact for infinite wire, labeled).
- Lorentz force `F = q(E + v×B)`; Boris pusher (volume-preserving,
  energy-stable for pure B) at fixed dt with substeps when
  `ω_c·dt > 0.2`, `ω_c = |q|B/m`. Pure-B energy drift < 0.1% over
  10⁴ steps in tests.
- Worked example: proton, v = 1.0e6 m/s ⊥ B = 0.10 T.
  `r = mv/(qB) = 1.67e-27×1e6/(1.602e-19×0.10) = 0.104 m`;
  `T = 2πm/(qB) = 6.56e-7 s`; kinetic energy unchanged (magnetic force
  does no work — readout proves it live). Electron same B:
  r = 5.7e-5 m at v = 1e6 — so electron preset uses B = 1 mT to keep the
  circle on the bench; the scaling choice is shown, not hidden.
- Velocity selector preset: E = 1.0e4 V/m, B = 0.010 T → passes
  `v = E/B = 1.0e6 m/s` undeflected; ±20% speed visibly curves away.
- Helix: v ∥ component constant, pitch `= v_∥·T`; camera can follow.
- Hall effect: qualitative slab with charge pile-up shading and
  `V_H = IB/(nqt)` readout from entered n, t — labeled sketch model.

## 10. Induction, transformer, motor/generator

- Coil + moving magnet: flux `Φ = B·A·cosθ` with B from dipole model at
  coil center (uniform-over-coil approximation, disclosed);
  `EMF = −N·dΦ/dt` by analytic derivative of magnet position, not finite
  difference of noisy samples. Lenz: induced current direction arrow and
  a force opposing motion when the coil is closed through a load;
  open coil: EMF shown, no current, no opposing force.
- Worked example: N = 200, A = 0.010 m², B goes 0 → 0.050 T in 0.10 s:
  `|EMF| = 200 × 0.010 × 0.50 = 1.0 V` average.
- Transformer: ideal `V_s/V_p = N_s/N_p`, `I_s/I_p = N_p/N_s`; lossy
  option adds winding resistance and a fixed core-loss power, efficiency
  readout. DC into primary: steady state → no secondary EMF, primary
  current limited by winding R, hint explains why transformers need AC.
  Example: 230 V → 12 V needs ratio 0.0522; 1000-turn primary → 52 turns.
- DC motor: `V = IR_a + e`, `e = k_e·ω`, `τ = k_t·I` (k_e = k_t in SI),
  `J·dω/dt = τ − τ_load − b·ω`. Defaults: k_e = 0.05 V·s/rad,
  R_a = 2 Ω, J = 1e-4 kg·m². At 6 V no-load: stall current 3 A,
  no-load ω ≈ 120 rad/s (≈1150 rpm); with τ_load = 0.02 N·m,
  I = 0.40 A, e = 5.2 V, ω = 104 rad/s. Commutator/brushes animate from
  solved ω; reversing polarity reverses rotation; generator mode: drive
  ω, terminal V = k_e·ω − IR_a, load current creates braking torque.
- Energy audit readout: electrical in = mechanical out + I²R heat +
  Δ(½Jω²), residual shown in Advanced; tests assert < 1% over a spin-up.

## 11. Experiment catalog (hand-authored, each with model card)

Circuits: (1) First light (battery+LED), (2) Series vs parallel lamps,
(3) Voltage divider surprise (§7.5.3), (4) RC charge/discharge graph,
(5) Short circuit & fuse, (6) Internal resistance (terminal V vs I),
(7) AC + capacitor phase, (8) RL kick / inductor energy.
Fields: (9) Two charges: attract/repel, (10) Dipole lines,
(11) Plates & test charge, (12) Equipotential mapping.
Magnetism: (13) Cyclotron circle, (14) Velocity selector,
(15) Helix pitch, (16) Induction & Lenz, (17) Transformer turns,
(18) Motor spin-up, (19) Generator braking.
Each entry: goal in plain fa/en, setup IR, expected observation, law,
limits, 3 hint levels (Stage 11 consumes), solution state, screenshot.
Counts in README come from files, never typed by hand.

## 12. UI and graphics

- Canvas ≥ 80% of screen; floating glass panels: left/bottom component
  dock (icons + fa/en labels), right inspector (selected component params
  as sliders + numeric fields), top bar (lab switch, play/pause, speed).
  Beginner mode default: dock shows 8 core parts; Advanced reveals AC,
  meters, wire resistance, solver settings. Home stays ≤ 3 choices.
- Drag from dock or click-to-place; terminals glow on hover; wire drawing
  is click-terminal → move → click-terminal with live preview, Esc cancels,
  invalid target shakes gently with a one-sentence reason. Wires route as
  smooth tubes (TubeGeometry, pooled) with sag; current shown by moving
  dash/particle flow whose speed ∝ |I| (log-clamped, legend explains)
  and direction = conventional current; electron-flow toggle flips arrows
  and relabels honestly. Wire glow ∝ power dissipated in that branch.
- Components are glossy PBR models (battery with +/− embossed, resistor
  with real color bands, capacitor can, coil windings as instanced torus
  turns, motor cutaway with visible commutator). No flat circles.
- Field lines: instanced tube/line segments with arrowheads, recomputed
  on source edit (debounced), not per frame. Equipotential iso-surface
  translucent; slice plane draggable.
- Short circuit: spark particle burst + fuse flash, photosensitivity
  guard caps flash rate/brightness; reduced-motion disables burst.
- Readouts: floating labels anchored to components (V across, I through),
  toggleable; graphs (Stage 19 probes) for V(t), I(t), ω(t), Φ(t).
- RTL: panels mirror, dock order mirrors, but circuit physics labels,
  +/− signs, and numeric values never mirror; numbers use locale digits
  per settings with SI unit symbols untranslated.

## 13. Performance budgets (gates, from docs/07)

- MNA solve: ≤ 0.5 ms for ≤ 60 nodes / 80 branches on CI runner;
  hard cap 200 components with a human message, matrix ≤ 256 unknowns.
- Field-line trace: ≤ 4 ms for 400 lines × 2000 RK4 steps, on edit only,
  in worker; Potato tier 120 lines, Medium 400, High 900.
- Lorentz particles: ≤ 2000 instanced, Boris in worker, ≤ 1 ms/step.
- Draw calls < 150 at Medium for the busiest preset scene; instancing for
  coil turns, field arrows, flow particles; zero per-frame allocations
  in render and solver hot loops (pooled typed arrays).
- 60 fps Medium integrated GPU, 30 fps floor Potato; adaptive tier steps
  down field-line count and iso-surface resolution before touching
  solver accuracy. Perf regression > 10% on benchmark scenes fails CI.

## 14. Numeric tests (analytic, tolerances stated)

Unit (pure solver, headless): §7.5 examples 1–7 exact to 1e-6 relative
(DC) ; RC/RL transient vs analytic at t = τ, 3τ, 5τ within 0.5% at
dt = τ/200 and convergence order checked by halving dt; KCL/KVL residuals
< 1e-9 on 50 seeded random networks; energy balance
`ΣP_sources = ΣP_dissipated + d/dt(stored)` within 1e-6 relative (DC)
and 1% (transient integral). Floating island, parallel unequal sources,
open capacitor, shorted inductor, switch bounce sequence: finite outputs,
correct diagnostics, no NaN/Infinity anywhere (asserted by scan).
Fields: E/V vs analytic at probe points 1e-9 relative (outside softening);
dipole far-field vs point-charge pair agreement; line tracer terminates
and stays finite near charges. Lorentz: radius/period §9 within 0.5%,
energy drift bound, E×B drift velocity `E×B/B²` within 1%.
Induction/motor: EMF example §10 within 1%; motor steady states §10
within 0.5%; generator braking torque sign and magnitude.
Determinism: same seed+inputs → identical snapshot hash after 10⁴ steps.
Integration: build each catalog experiment from its IR, run, assert the
documented expected observation numerically. E2E: keyboard-only first
experiment; RTL screenshot fa + en at Potato/Medium/High.

## 15. Accessibility and i18n

- Every dock item, terminal, and control reachable by keyboard; wire
  drawing has a keyboard mode (select terminal A, Tab to B, Enter).
- Screen reader: component list with values, live region announces solved
  readouts on demand (not every frame), text alternative for field-line
  scenes ("dipole: lines leave + and enter −, denser near charges").
- Color never sole carrier: current direction also arrows, charge sign
  also +/− glyphs, resistor bands also numeric label.
- All strings externalized fa/en; glossary entries for voltage, current,
  resistance, flux, EMF with one-line plain explanations; missing
  translation fails CI. UI scale 80–150%, focus visible, reduced motion.

## 16. Edge cases and probable bugs

- Dragging a component with wires attached: wires follow terminals,
  waypoints re-route, solver unaffected (topology unchanged).
- Deleting a component mid-wire-draw; undo across a fuse blow (fuse state
  restores); save/load mid-transient restores capacitor V / inductor I /
  motor ω exactly (hash-checked).
- AC frequency × dt aliasing: substep so dt ≤ period/100 or warn and
  clamp frequency with explanation; graph sampling documented.
- Huge/tiny params (1 pF with 10 MΩ, τ = 10 µs vs frame dt): companion
  model stays stable; readout shows "settles instantly at this timescale"
  instead of pretending to resolve it; time-scale control offered.
- Two grounds at different islands; ground moved while running;
  voltmeter across a wire (0 V, correct); ammeter in parallel (near-short,
  fuse lesson, not a crash).
- Worker crash: restart from last snapshot with toast (shell contract).
- Context loss / tab hidden: pause cleanly, resume without dt spike.

## 17. Risks

- MNA + LED iteration oscillation → bounded iterations, state hysteresis,
  regression test with LED directly across battery.
- Field-line tracing cost on weak CPU → worker + tier caps + debounce;
  benchmark scene in CI before content grows.
- Visual clutter (labels + lines + glow) → beginner defaults minimal,
  every overlay toggleable, screenshot review at each tier.
- Learners read flow-particle speed as literal electron speed → legend
  and model card state drift speed is ~mm/s in real wires; particles
  show direction and relative size only.

## 18. Done and evidence

Done means: all §2 scope working in the app (not just tests), catalog
§11 experiments load and pass their numeric assertions, §14 suites green
locally and in CI, screenshots (fa RTL + en, Potato/Medium/High, circuit
+ field + motor scenes) reviewed, perf budgets §13 green on CI runner,
model cards present on every lab screen, `PROGRESS.md` updated with
commit hash, CI run link, test counts, screenshot paths, budget numbers.
Commit and push at stage end. Report blockers honestly; never inflate.
