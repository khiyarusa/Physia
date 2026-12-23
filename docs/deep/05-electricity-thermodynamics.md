# Deep 05 — Electricity, Magnetism, and Thermodynamics

> Deep reference for Stage 08 (`docs/stages/stage-08.md`) and Stage 09
> (`docs/stages/stage-09.md`). This file is the physics contract: models,
> formulas, derivations, numeric methods, limits, and tests. If UI copy,
> a mission, or code disagrees with this file, this file wins until it is
> deliberately revised. Honest labels: **Computed** (exact formula),
> **Measured** (from particle/solver state), **Sampled** (random draws
> from a true distribution), **Schematic** (intuition drawing).

## 1. Constants (typed config, cited in About/science screen)

| Constant | Value | Unit | Note |
|---|---|---|---|
| k (Coulomb) | 8.987551787e9 | N·m²/C² | 1/(4πε₀) |
| ε₀ | 8.8541878128e-12 | F/m | vacuum permittivity |
| μ₀ | 1.25663706212e-6 | H/m | vacuum permeability |
| e | 1.602176634e-19 | C | exact, SI |
| m_e | 9.1093837015e-31 | kg | electron mass |
| m_p | 1.67262192369e-27 | kg | proton mass |
| R | 8.314462618 | J/(mol·K) | exact via k_B·N_A |
| k_B | 1.380649e-23 | J/K | exact, SI |
| N_A | 6.02214076e23 | 1/mol | exact, SI |
| σ (Stefan–Boltzmann) | 5.670374419e-8 | W/(m²·K⁴) | |
| Wien b | 2.897771955e-3 | m·K | λ_max·T |

- SI internally everywhere; display formatting (mA, kΩ, °C) is view-only.
- Sign convention, stated once and used in code, graphs, and missions:
  ΔU = Q − W_by, W_by = work done *by* the system. Advanced shows the
  chemistry convention ΔU = Q + W_on as a translation note, never mixed.

## 2. Electrostatics

### 2.1 Formulas (Computed)

- Coulomb force: **F** = k·q₁q₂·r̂/r² (repulsive if q₁q₂ > 0).
- Field of point charge: **E** = k·q·r̂/r²; potential V = k·q/r
  (zero at infinity); superposition is exact for listed sources.
- Potential energy U = k·q₁q₂/r; work by field W = −ΔU = q(V_a − V_b).
- Dipole (two real charges ±q, separation d; moment p = qd):
  far field on axis E ≈ 2kp/r³, on equator E ≈ −kp/r³ — used only as a
  test oracle; the app always sums the two point charges exactly.
- Parallel plates (area A, gap d, charge ±Q): σ = Q/A,
  E_between = σ/ε₀ (uniform), V = E·d, C = ε₀A/d (κ·ε₀A/d with
  dielectric constant κ in Advanced). Fringe field outside the plate
  footprint is a documented falloff approximation (Schematic label).
- Gauss's law ∮**E**·d**A** = Q_enc/ε₀ is a readout/check for symmetric
  presets (sphere, plates), not a solver: fields come from superposition.

### 2.2 Worked numbers (test oracles)

- q₁ = q₂ = +1 µC at 0.10 m: F = 0.899 N repulsive; U = 0.0899 J.
- Midpoint of that pair: E = 0 exactly, V = 3.60e5 V. (Zero field does
  not mean zero potential — guided misconception target.)
- Single 1 µC at 0.10 m: E = 8.99e5 V/m, V = 8.99e4 V.
- Plates: A = 0.010 m², d = 1.0 mm → C = 88.5 pF; at 100 V,
  Q = 8.85 nC, E = 1.0e5 V/m, stored U = ½CV² = 0.443 µJ.
- Electron accelerated through 100 V: KE = 100 eV = 1.602e-17 J,
  v = √(2eV/m_e) = 5.93e6 m/s (non-relativistic error < 0.02% here;
  Stage 10 owns the relativistic correction and the card says so).

### 2.3 Numeric rules

- Softening radius r_soft = 5 mm (config): inside it, |E| capped at the
  r_soft value; readout flags "capped near charge". Prevents singularity
  NaNs when probe/test charge coincides with a source.
- Field lines: RK4 on dx/ds = Ê(x), step adaptive near charges,
  terminate on negative charge/plate/domain; seed count ∝ |q| capped
  per tier. Line *density* is illustrative; |E| is carried by color
  scale + probe readout, and the legend says so.
- Equipotentials: V on grid, marching squares (slice) / marching cubes
  (iso-surface, Medium+). Grid resolution per tier; contour values are
  exact V levels, geometry between grid points is interpolation.

## 3. DC circuits and MNA

### 3.1 Model

- Lumped-circuit approximation: components are points, wires are
  equipotentials (optional wire resistance), no radiation, no
  transmission-line delay. Card states the regime: bench-scale, ≤ kHz.
- Kirchhoff: KCL ΣI = 0 at every node, KVL ΣV = 0 around every loop —
  consequences of charge/energy conservation in this model; live
  residuals displayed in Advanced, asserted < 1e-9 in tests.
- Modified nodal analysis: unknowns = node voltages + currents of
  voltage-defined branches. Stamps: conductance g between a,b;
  voltage source row/column; current source RHS; companion models §4.
- Dense LU with partial pivoting; ≤ 256 unknowns; gmin = 1e-12 S to
  reference for floating islands (SPICE practice), with UI hint.
  Reference node: ground, else battery negative, else node 0 (announced).

### 3.2 Component models (honesty per component)

- Battery: ideal EMF + series internal resistance R_int. Terminal
  V = EMF − I·R_int; short-circuit I = EMF/R_int finite and physical.
  No chemistry, no discharge curve (state-of-charge is out of scope;
  if a "battery drains" visual exists it must be labeled Schematic).
- Resistor: Ohm V = IR, P = VI = I²R = V²/R. Optional temperature
  coefficient off by default; color bands rendered from value.
- LED: piecewise (leakage below V_f, clamped V_f + series R above),
  bounded fixed-point iteration. Real exponential I–V is *not* modeled;
  card says so. Reverse breakdown not modeled ("blocked").
- Lamp: filament R(T) with thermal lag τ ≈ 80 ms; brightness ∝ P with
  saturating curve. Schematic brightness, Computed electricals.
- Fuse: melts when ∫I²dt exceeds rating; state is simulation state.
- Switch: 1 mΩ / 1 GΩ. Voltmeter 10 MΩ, ammeter 0.01 Ω — meters load
  the circuit honestly, which is itself a guided experiment.
- Motor/generator: §6. AC source: V₀sin(2πft+φ) + series R.

### 3.3 Worked numbers

- Series 9 V, 100 Ω + 200 Ω: I = 30 mA, drops 3 V/6 V, P = 90/180 mW.
- Parallel 12 V, 6 Ω ∥ 3 Ω: R_eq = 2 Ω, I = 6 A (2 A + 4 A).
- Loaded divider: 10 V, 1 kΩ/1 kΩ, 1 kΩ load → V_out = 3.33 V, not 5 V.
- Internal resistance: EMF 9 V, R_int 0.5 Ω, load 8.5 Ω → I = 1.0 A,
  terminal 8.5 V, heat inside battery 0.50 W.
- LED: 5 V, 220 Ω, V_f 2.0 V, series 5 Ω → I = 13.3 mA.
- Maximum power transfer: load = R_int ⇒ P_max = EMF²/(4R_int);
  9 V/0.5 Ω → 40.5 W at 50% efficiency — efficiency-vs-power tradeoff
  is the lesson, not a design recommendation.

## 4. Transients and AC

- Capacitor i = C·dv/dt, U = ½CV², Q = CV. Inductor v = L·di/dt,
  U = ½LI². Companion models via trapezoidal rule:
  capacitor G = 2C/dt + history source; inductor G = dt/(2L) + dual.
  One backward-Euler step after switching events kills trapezoidal
  ringing; method + error behavior documented in code and here.
- RC: τ = RC; charge V_C = V_s(1−e^{−t/τ}); 10 kΩ·100 µF → τ = 1.0 s,
  V_C(τ) = 63.2% of V_s, V_C(5τ) = 99.3%. Discharge V₀e^{−t/τ}.
- RL: τ = L/R; 0.5 H/10 Ω → 50 ms; I(τ) = 63.2% of final.
- LC resonance f₀ = 1/(2π√(LC)); 10 mH·100 µF → f₀ = 159 Hz;
  energy sloshes ½CV² ↔ ½LI², total conserved minus I²R losses
  (asserted in tests with R = 0: drift < 0.1% over 100 periods).
- AC steady state (Advanced readout): X_C = 1/(2πfC), X_L = 2πfL,
  Z = √(R² + (X_L−X_C)²), phase φ = atan((X_L−X_C)/R);
  capacitor current leads voltage by 90°, inductor lags.
  Example: 100 µF at 50 Hz → X_C = 31.8 Ω; 10 mH at 50 Hz → X_L = 3.14 Ω.
  The solver integrates in time domain; phasor readout is Computed
  overlay and must agree with time-domain amplitude/phase in tests.
- Aliasing guard: substep so dt ≤ period/100 for AC sources, or clamp
  frequency with explanation. Graph sampling rate documented (docs/19).

## 5. Magnetism and Lorentz force

- Sources (analytic, labeled): dipole field for bar magnet outside its
  body **B** = (μ₀/4π)[3r̂(**m**·r̂) − **m**]/r³; straight wire
  B = μ₀I/(2πr) azimuthal (infinite-wire idealization); solenoid
  on-axis B = μ₀nI with off-axis blend (approximation disclosed);
  loop on-axis B = μ₀IR²/(2(R²+x²)^{3/2}) exact on axis.
- Lorentz **F** = q(**E** + **v**×**B**); magnetic part does no work
  (|v| constant in pure B — live readout proves it).
- Cyclotron: r = mv_⊥/(|q|B), T = 2πm/(|q|B), f independent of v
  (non-relativistic; Stage 10 card for relativistic correction).
  Proton, 1.0e6 m/s, 0.10 T: r = 0.104 m, T = 6.56e-7 s.
  Electron, 1.0e6 m/s, 1.0 mT: r = 5.7 mm, T = 35.7 ns — bench scaling
  disclosed; time is slowed by a stated factor.
- Boris pusher integration: volume-preserving, pure-B energy drift
  < 0.1% over 10⁴ steps; substep when ω_c·dt > 0.2, ω_c = |q|B/m.
- E×B drift **v**_d = **E**×**B**/B² (independent of q sign/mass);
  velocity selector passes v = E/B (1.0e4 V/m, 0.010 T → 1.0e6 m/s).
- Force on wire **F** = I**L**×**B**; torque on loop τ = NIAB·sinθ —
  the bridge to the motor model §6.
- Hall effect: V_H = IB/(nqt), sketch model with entered n, t;
  sign of carriers from V_H sign is the conceptual payload.

## 6. Induction, transformer, DC machine

- Flux Φ = ∫**B**·d**A** ≈ B·A·cosθ (uniform-over-coil approximation,
  disclosed); Faraday EMF = −N·dΦ/dt, sign = Lenz (opposes change).
  Analytic derivative from source motion, not noisy finite differences.
  Example: N = 200, A = 0.010 m², ΔB = 0.050 T in 0.10 s → |EMF| = 1.0 V.
- Motional EMF: EMF = BLv (rod on rails); energy audit: mechanical
  power in = electrical power out + I²R heat.
- Inductance energy and back-EMF on switch-off (RL kick): inductor
  current continuity forces voltage spike across opening switch —
  simulated, spark visual Schematic, magnitude Computed.
- Transformer: ideal V_s/V_p = N_s/N_p, I_s/I_p = N_p/N_s, P in = P out;
  lossy option: winding R + core-loss power, efficiency readout.
  230 V → 12 V: ratio 0.0522 (52/1000 turns). DC primary: no steady
  secondary EMF — guided discovery, primary current = V/R_winding.
- DC machine: V = IR_a + e, e = k_eω, τ = k_tI, k_e = k_t (SI),
  J·dω/dt = τ − τ_load − bω. Defaults k_e = 0.05, R_a = 2 Ω,
  J = 1e-4: 6 V stall I = 3 A; no-load ω ≈ 120 rad/s;
  τ_load = 0.02 N·m → I = 0.40 A, ω = 104 rad/s, P_mech = 2.08 W,
  P_elec = 2.4 W, heat 0.32 W. Generator: driven ω, braking torque
  from load current; energy audit residual < 1% in tests.
- Commutator/brushes: animation from solved ω (Schematic geometry,
  Computed speed); ripple in torque from commutation not modeled.

## 7. Kinetic theory and the particle gas

- Ideal gas: point particles, no inter-particle forces except optional
  elastic collisions, elastic walls. PV = nRT is then a theorem of the
  model, verified live: P_measured (wall impulse rate) vs nRT/V.
- Temperature defined by mean kinetic energy: ⟨½mv²⟩ = (3/2)kT.
  T is Measured from particles; heater thermostat (velocity rescaling
  with relaxation, or Andersen collisions) is a model of thermal
  contact, disclosed. Adiabatic walls: no rescaling, T moves only by
  piston work — the central experiment of Stage 09.
- Maxwell–Boltzmann speed pdf
  f(v) = 4π(m/(2πkT))^{3/2}v²exp(−mv²/(2kT));
  v_mp = √(2RT/M), v_mean = √(8RT/(πM)), v_rms = √(3RT/M).
  O₂ 300 K: 395 / 445 / 483 m/s. H₂ 300 K: v_rms = 1927 m/s.
  Histogram is Measured; curve is Computed; agreement meter is a real
  χ²-style statistic at fixed seed, not decoration.
- Pressure fluctuations: σ_P/P ~ 1/√N scaling shown with expected band;
  smoothing window (0.25 s sim time) labeled wherever P_measured shows.
- Scaling disclosure: visual N (500–20000 by tier) vs real molecules
  (~6e23/mol); each dot represents n·N_A/N molecules, counter displayed;
  particle radius is for visibility, not molecular size; sim time is
  slowed by a stated factor so motion is watchable.
- Mean free path λ = 1/(√2·n_d·πd²) with per-species d: labeled estimate.
- Equipartition: monatomic C_V = 3R/2, diatomic C_V = 5R/2 (rotation
  active, vibration frozen at room T — disclosed), γ = C_P/C_V =
  5/3 or 7/5, C_P − C_V = R exactly in the model.

## 8. Thermodynamic processes

| Process | Constraint | Relation | W_by | ΔU | Q |
|---|---|---|---|---|---|
| Isothermal | T const | PV const | nRT ln(V₂/V₁) | 0 | = W_by |
| Adiabatic | Q = 0 | PV^γ, TV^{γ−1} const | −ΔU | nC_VΔT | 0 |
| Isochoric | V const | P/T const | 0 | nC_VΔT | = ΔU |
| Isobaric | P const | V/T const | PΔV = nRΔT | nC_VΔT | nC_PΔT |
| Free expansion | vacuum | T const (ideal) | 0 | 0 | 0, ΔS > 0 |

- Worked: isothermal halving at 300 K, 1 mol: W_by = −1729 J.
  Adiabatic halving, diatomic: T₂ = 396 K, P₂/P₁ = 2.64, W_on = 1995 J.
  Isochoric 300→600 K: Q = 6236 J; isobaric same ΔT: Q = 8720 J,
  difference nRΔT = 2494 J leaves as work.
- PV diagram: area = work; analytic path integral (Computed) and
  piston force·displacement integral (Measured) both shown; agreement
  within stated tolerance is a test, disagreement is a bug, not a feature.
- Entropy: ΔS = ∫dQ_rev/T; ideal gas
  ΔS = nC_V ln(T₂/T₁) + nR ln(V₂/V₁); free expansion doubling:
  ΔS = nR ln 2 = 5.76 J/K per mole. Second law as audit:
  ΔS_universe ≥ 0 asserted over parameter sweeps in tests.
- Real-gas deviation: optional van der Waals overlay
  (P + an²/V²)(V − nb) = nRT with per-species a, b; shaded region where
  ideal model errs > 5%; particles still ideal — overlay is Computed
  comparison, card prevents confusion.

## 9. Heat transfer and phase change

- Conduction: Fourier q = −k·dT/dx; rod Q/t = kAΔT/L steady state;
  transient 1D heat equation ∂T/∂t = α∂²T/∂x², α = k/(ρc), explicit
  FTCS with stability substepping dt ≤ dx²/(2α).
  k values: Cu 401, Al 237, steel 50, glass 1.0, wood 0.15 W/(m·K).
  Example rod A = 1e-4 m², L = 0.50 m, ΔT = 100 K: Cu 8.02 W,
  wood 0.0030 W — melt-race preset integrates exactly this.
- Convection: qualitative roll visualization only (Schematic), never
  a Navier–Stokes claim; heating-rate and lid effects are directional.
- Radiation: P = εσA(T⁴ − T_env⁴); Wien λ_max = b/T.
  Panel ε = 0.95, A = 0.10 m², 400 K vs 300 K env: P ≈ 94 W,
  λ_max = 7.2 µm (infrared; false-color view labeled false color).
- Newton cooling dT/dt = −k(T − T_env): exponential, fit vs data.
- Phase change (water, 1 atm): c_ice 2090, c_water 4186, c_steam 2010
  J/(kg·K); L_f = 334 kJ/kg, L_v = 2257 kJ/kg.
  0.50 kg, −20 °C → steam: 20.9 + 167 + 209 + 1129 kJ segments;
  plateaus pin T while energy accumulates. Structure visual Schematic;
  bookkeeping Computed. Boiling-point vs pressure: data curve
  (Clausius–Clapeyron estimate labeled), not simulated.

## 10. Engine cycles

- Carnot η = 1 − T_c/T_h (600/300 K → 50.0%); refrigerator
  COP = T_c/(T_h−T_c); heat pump COP = COP_R + 1. Carnot is the bound:
  "beat Carnot" challenge fails by audit, teaching the second law.
- Otto η = 1 − r^{1−γ} (r = 8, γ = 1.4 → 56.5%; r = 10 → 60.2%).
- Diesel η = 1 − r^{1−γ}(ρ^γ −1)/(γ(ρ−1)), ρ = cutoff ratio.
- Stirling: ideal η = Carnot η with perfect regeneration; regenerator
  effectiveness parameter shows the loss when imperfect.
- Per-leg W/Q/ΔU/ΔS table; cycle ΔU = 0, ΔS_gas = 0, ΔS_univ ≥ 0.
  PV marker and piston share one phase parameter (sync by construction).
- Honesty card: real engines lose to friction, finite-rate heat
  transfer, non-ideal gas, incomplete combustion; car engine ~25–35%
  vs 56% Otto ideal at r = 8. Heat input is a parameter, not chemistry.

## 11. Misconceptions this design must defeat

- "Current gets used up" → ammeters before/after lamp read equal;
  series current identical everywhere, shown simultaneously.
- "Battery supplies constant current" → terminal V vs load experiment;
  battery supplies (nearly) constant EMF, circuit decides current.
- "Voltage flows" → glossary + readout language: voltage *across*,
  current *through*; fa/en copy reviewed for this.
- "Field lines are strings/paths" → test charge released does not
  follow a line except in special cases; lines are a map, card says so.
- "Magnetic force speeds charges up" → |v| readout constant in pure B.
- "Heat is a substance / cold flows" → energy-transfer language;
  particles slow/speed, nothing flows but energy.
- "Temperature = heat" → spark vs bathtub comparison preset:
  high T low total energy vs low T high total energy.
- "Engines waste energy by bad design only" → Carnot bound audit.
- "Gas pressure is particles pushing constantly" → impulse measurement
  view: pressure as averaged collisions, fluctuations visible at low N.
- "Adiabatic = insulated box, nothing changes" → T rises on compression
  with zero heat flow; work is the energy path.

## 12. Numeric methods and error behavior

- MNA: dense LU partial pivoting; residual ‖Ax−z‖ checked in tests;
  gmin handling §3.1; LED iteration bounded (≤ 8) with hysteresis.
- Trapezoidal transient: second-order, A-stable; backward-Euler first
  step after switching; convergence order verified by dt halving.
- Boris pusher: second-order, volume-preserving; energy behavior §5.
- RK4 field lines; FTCS conduction with stability substepping;
  analytic derivatives for induction EMF.
- Particle collisions: spatial hash, impulse resolution, positional
  de-overlap capped; momentum conserved to round-off, KE drift bounded
  and asserted; no particle escapes the box (bounds asserted in tests).
- Determinism: seeded RNG everywhere randomness exists (initial
  velocities, Andersen thermostat); same seed + inputs = same hash.
- Extreme parameters clamp with human explanation (T ≥ 1 K, V floor,
  P relief valve, component cap 200, β-style asymptotes where relevant);
  NaN/Infinity scan over snapshots in test builds.

## 13. Test oracle index (where each number is asserted)

- §2.2 electrostatics, §3.3 circuits, §4 RC/RL/LC/AC, §5 cyclotron/
  selector, §6 induction/machine: Stage 08 unit tests, 1e-6 relative
  DC/analytic, 0.5% transient-vs-analytic at stated dt.
- §7 moments/histogram/pressure statistics, §8 processes, §9 conduction/
  radiation/phase, §10 cycles: Stage 09 tests, statistical bounds at
  fixed seed (deterministic, never flaky-retry-to-green).
- KCL/KVL residuals, energy audits (circuit, machine, cycle, gas),
  ΔS_universe ≥ 0 sweeps, determinism hashes, save/load exactness.
- Content: every mission/experiment number in text traced to an oracle
  here or in stage docs; counts from files by script.

## 14. Glossary seeds (fa/en, one plain line each, full text in i18n)

Voltage (اختلاف پتانسیل/ولتاژ), current (جریان), resistance (مقاومت),
capacitance (ظرفیت خازنی), inductance (القایی), flux (شار مغناطیسی),
EMF (نیروی محرکه), pressure (فشار), temperature (دما), entropy (آنتروپی),
adiabatic (بی‌دررو), isothermal (هم‌دما), efficiency (بازده),
latent heat (گرمای نهان). Each entry: plain definition, unit, one
everyday example, "not to confuse with" line. Glossary is content,
schema-validated fa+en; missing entry fails CI for terms used in UI.

## 15. Open questions deliberately deferred

- Temperature-dependent resistance and battery discharge curves:
  only with a labeled model + tests, as a later stage amendment.
- Particle–particle attraction (real-gas particles): needs potential
  model + energy bookkeeping redesign; van der Waals overlay meanwhile.
- AC phasor-first teaching path vs time-domain-first: current design is
  time-domain with phasor overlay; revisit after usability testing.
- Three-phase power, semiconductors beyond LED: out of scope until a
  dedicated stage justifies them against beginner-first criteria.

## 16. Circuit topology edge cases (solver behavior table)

| Topology | Physical truth | Solver behavior | UI message |
|---|---|---|---|
| Open loop | I = 0, full EMF across gap | exact zeros | "The loop is open here" + highlight gap |
| Floating island | potentials undefined vs ground | gmin solve, relative values | "Not connected to the battery yet" |
| Ideal source shorted | I = EMF/R_int | finite, fuse likely blows | short-circuit lesson, spark, fix-it |
| Two unequal sources parallel | circulating current | solved via series R | "Batteries fighting: current flows between them" |
| Capacitor in DC steady state | I = 0, V_C = branch V | companion settles | charge readout, "full" state |
| Inductor in DC steady state | V_L = 0, I = V/R | companion settles | flux/energy readout |
| Switch opens inductor path | voltage spike, arc | spike computed, spark schematic | RL-kick explanation card |
| Ammeter in parallel | near-short | large I, fuse lesson | "Ammeters go in series" hint |
| Voltmeter in series | near-open | tiny I, reads ~EMF | "Voltmeters go in parallel" hint |
| LED reversed | blocked (model) | leakage only | "LEDs conduct one way" |
| Ground on two islands | islands now linked | re-reference, resolved | no message; correct physics |
| 200+ components | cap reached | refuse add, keep solving | human limit message with count |

- Every row is a regression test: build topology, run, assert values
  finite and message key emitted. No row may produce NaN/Infinity,
  a frozen UI, or a silently wrong readout.

## 17. Field-source catalog (analytic models and limits)

| Source | E/B model | Exact where | Approximation |
|---|---|---|---|
| Point charge | kq/r² radial | everywhere outside softening | softening cap r < 5 mm |
| Dipole pair | two point charges | everywhere | none (not far-field) |
| Parallel plates | σ/ε₀ uniform + fringe falloff | center region | fringe shape schematic |
| Charged sphere | outside: point charge; inside E = 0 (shell) | both regions | shell vs solid selectable, labeled |
| Straight wire | B = μ₀I/2πr azimuthal | infinite wire | finite-length end effects ignored, labeled |
| Loop | on-axis exact formula; off-axis dipole blend | on axis | off-axis blend disclosed |
| Solenoid | B = μ₀nI inside, dipole outside | long solenoid center | end effects schematic |
| Bar magnet | dipole field outside body | far field | near field approximate, inside not shown |

- Adding a source type requires: formula here, oracle test, model-card
  text fa/en, tier cost estimate. No source ships as pure decoration.

## 18. Thermodynamics data tables (content, sourced)

Water/ice/steam: c_ice 2090, c_water 4186, c_steam 2010 J/(kg·K);
L_f 334 kJ/kg, L_v 2257 kJ/kg at 100 °C/1 atm; boiling point vs
pressure points for data curve: 0.5 atm → 81 °C, 1 atm → 100 °C,
2 atm → 120 °C, 5 atm → 152 °C (steam-table values, curve labeled data).
Specific heats for calorimetry preset J/(kg·K): water 4186,
aluminum 897, iron 450, copper 385, lead 128, glass 840, wood 1700.
Calorimetry oracle: 0.20 kg iron at 100 °C into 0.50 kg water at 20 °C:
equilibrium T = (0.2·450·100 + 0.5·4186·20)/(0.2·450 + 0.5·4186)
= (9000 + 41860)/2183 ≈ 23.3 °C — small rise, big lesson; container
heat capacity optional parameter, default neglected and disclosed.
Thermal expansion preset (Advanced): ΔL = αLΔT; steel α = 12e-6 /K,
aluminum 23e-6 /K, glass 9e-6 /K; oracle: 1.0 m steel rail, ΔT = 50 K
→ ΔL = 0.60 mm; bimetallic strip visual Schematic, ΔL Computed.
Humidity/dew point, blackbody spectrum shape, and refrigeration
working fluids are named extensions, not silently half-modeled.

## 19. Energy-audit identities (asserted, not displayed-only)

- Circuit: ΣP_supplied = ΣP_dissipated + d/dt(½CV² + ½LI² + ½Jω²).
- Gas: ΔU = Q_heater − W_piston (thermostat bookkeeping §Stage09 App.B).
- Cycle: ∮dU = 0, W_net = Q_h − Q_c, η = W_net/Q_h ≤ 1 − T_c/T_h.
- Machine: P_elec = P_mech + I²R_a + d/dt(½Jω²).
- Conduction rod: energy in at hot end = ΔU_rod + energy out cold end,
  integrated; steady state in = out within 0.1%.
- Phase change: cumulative Q = Σ sensible + Σ latent segments exactly.
Residuals computed in Advanced readouts; test bounds per stage docs.
An audit that cannot close is a bug report, never rounded away in UI.

## 20. Worked scenario bank (missions/experiments may reuse)

Electricity:
- E1 Lamp brightness: 6 V, lamp R_hot = 12 Ω ⇒ I = 0.50 A, P = 3.0 W.
  Two in series: I = 0.25 A, each P = 0.75 W (quarter brightness-power).
  Two in parallel: each full 3.0 W, battery supplies 1.0 A.
- E2 Wire heating: 10 A through 0.50 Ω extension lead ⇒ P = 50 W heat
  in the lead, voltage drop 5.0 V — why thin long leads are dangerous;
  numbers Computed, safety copy general, no mains instructions.
- E3 Capacitor energy: 100 µF at 400 V ⇒ U = 8.0 J, Q = 40 mC;
  discharge through 1 kΩ: τ = 0.10 s, peak I = 0.40 A, peak P = 160 W.
- E4 Inductor kick: 10 mH carrying 2.0 A, opened in 1.0 µs idealized
  ⇒ |v| = L·ΔI/Δt = 20 kV upper bound; real arc clamps it — model
  shows spike + spark Schematic, magnitude labeled idealized bound.
- E5 Motor lift: τ = 0.02 N·m, drum r = 1.0 cm ⇒ F = 2.0 N, lifts
  ~0.20 kg against gravity at ω = 104 rad/s ⇒ v = 1.04 m/s,
  P_mech = 2.08 W matches §6 audit.
- E6 Transformer load: 230→12 V ideal, load 12 Ω ⇒ I_s = 1.0 A,
  P = 12 W, I_p = 52 mA; lossy option efficiency readout from winding R.
Thermodynamics:
- T1 Tire pressure: sealed volume, 20 °C → 60 °C (293→333 K):
  P ratio 1.137; gauge 220 kPa abs-ish example computed in content
  with absolute vs gauge pressure explicitly distinguished.
- T2 Pump heating: adiabatic compression ratio 5, diatomic:
  T₂ = 300·5^0.4 = 571 K — diesel ignition intuition, labeled ideal.
- T3 Fridge: T_c = 277 K, T_h = 305 K ⇒ Carnot COP_R = 9.9;
  real COP ~2–3, gap explained (finite-rate, friction, throttling).
- T4 Steam energy: 1.0 kg water 20 °C → steam 100 °C:
  334 kJ sensible + 2257 kJ latent = 2591 kJ ≈ 0.72 kWh.
- T5 Mixing entropy: 1 mol + 1 mol distinct ideal gases, equal V,T:
  ΔS = 2R ln2 = 11.5 J/K; identical gas ⇒ ΔS = 0 (Gibbs paradox named
  in Advanced, resolved by indistinguishability note).
- T6 Radiator: panel ε = 0.90, A = 1.0 m², 60 °C vs 20 °C room:
  P_rad = 0.90σ(333⁴−293⁴) ≈ 251 W; convection adds more in reality,
  card states radiation-only number.

## 21. Units and display rules

- Internal SI; display: mA/µA, kΩ/MΩ, µF/nF/pF, mH, kPa/atm (toggle),
  °C display toggle with K primary in formulas, rpm beside rad/s.
- Prefix selection: value in [1, 1000) of chosen prefix where possible;
  never 0.000001 A when 1 µA exists; fa digits per locale setting,
  unit symbols Latin SI in both locales.
- Significant figures: readouts 3 s.f. default, Advanced 5; measured
  quantities show fluctuation band instead of false precision.
- Angles: degrees display, radians internal; γ, β, COP dimensionless
  labeled as ratios, never with invented units.

## 22. Solver performance envelopes (benchmark scenes)

- Circuit benchmark: 60-node ladder network + 10 capacitors, transient
  10⁴ steps; budget ≤ 0.5 ms/step average on CI runner, LU refactor
  only on topology/parameter change, companion history update O(n).
- Field benchmark: dipole + plates, 400 lines × 2000 RK4 steps in
  worker ≤ 4 ms; equipotential grid 128³ Medium marching cubes
  ≤ 16 ms on edit, never per frame.
- Gas benchmark: 4000 particles collisions on, ≤ 2 ms/step worker;
  histogram + moments ≤ 0.2 ms; snapshot transfer transferable buffers.
- Conduction benchmark: 400-node rod, stability substeps at copper α,
  ≤ 0.1 ms/step; cycle evaluation negligible, asserted by profile.
- Regression rule: >10% slower on any benchmark fails CI (docs/07);
  optimization never loosens physics tolerance to pass perf.

## 23. Cross-lab quantity registry (mission checks consume these)

Electricity: `circuit.<id>.current|voltage|power`,
`circuit.node.<id>.voltage`, `field.probe.E|V`, `particle.radius|period`,
`motor.omega|torque`, `coil.emf|flux`, events `fuseBlown`, `ledLit`.
Thermodynamics: `gas.P_measured|P_ideal|V|T_measured|n`,
`gas.v_rms|v_mean|v_mp`, `process.W|Q|dU|dS`, `cycle.eta|COP|W_net`,
`rod.heatRate`, `phase.energyIn|temperature`, events `reliefValve`,
`plateauEntered`. Names/units/descriptions fa+en in registry file;
unregistered quantity in a mission fails CI (Stage 11 Appendix A).
