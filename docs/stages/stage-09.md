# Stage 09 — Thermodynamics

> Read first: `AGENTS.md`, `docs/00-vision.md`, `docs/02-ux-ui.md`,
> `docs/04-architecture.md`, `docs/07-performance.md`,
> `docs/09-simulation-core.md`, `docs/15-thermodynamics.md`,
> `docs/deep/05-electricity-thermodynamics.md`, `docs/19-data-graphs.md`,
> `docs/21-i18n-accessibility.md`, `docs/22-testing-qa.md`.
> This stage only. Do not merge with Stage 08 or 10. Thinking level: High.
> Done only with pushed commit + green CI + `PROGRESS.md` evidence
> (commit, CI run, test counts, screenshots, budgets). No stubs.

## 1. Goal

Heat stops being a vague word. The learner watches thousands of gas
particles bounce inside a glass box, squeezes the piston and feels
pressure rise on the gauge, heats the box and sees the speed distribution
widen exactly as Maxwell–Boltzmann predicts, then runs a piston engine
around a PV diagram and discovers why no engine beats Carnot. Two honest
layers run side by side and are never confused: a particle simulation
(kinetic theory, measured pressure from wall collisions) and analytic
thermodynamics (ideal-gas law, cycle integrals). The UI constantly shows
both and their agreement — that agreement *is* the lesson.

## 2. Scope

- Ideal-gas particle box: N particles, movable piston wall, heater/cooler,
  temperature/pressure/volume/amount controls, live Maxwell–Boltzmann
  histogram with analytic curve overlay.
- Gas laws playground: isothermal, isobaric, isochoric, adiabatic
  processes with PV graph tracing in real time.
- Kinetic-theory readouts: measured P (wall impulse), T from mean kinetic
  energy, rms/mean/most-probable speeds, mean free path estimate.
- Heat transfer bench: conduction rod (1D heat equation), convection cell
  (qualitative flow + honest label), radiation (Stefan–Boltzmann panel),
  insulation comparison.
- Phase-change visual: ice → water → steam heating curve with plateaus,
  latent heat bookkeeping (visual + analytic, labeled).
- Engine cycles: Carnot, Otto, Diesel, Stirling, refrigerator/heat pump;
  animated piston synced to PV diagram, work/heat/efficiency audit.
- Entropy playground: free expansion, mixing, ΔS bookkeeping for cycles.
- Probes/graphs export (Stage 19), fa/en RTL, keyboard, reduced motion.

## 3. Non-goals

- No real-gas equation of state beyond an optional, clearly-labeled
  van der Waals comparison curve (no particle-level attractions in v1;
  if added later it is a new stage, not a silent change).
- No molecular dynamics with inter-particle potentials, no chemistry,
  no combustion chemistry in Otto/Diesel (heat input is a parameter).
- No CFD: convection is a labeled qualitative visualization, never
  presented as a Navier–Stokes solution.
- No claim that particle count, sizes, or speeds are to literal scale;
  scaling is disclosed on every model card (§10).

## 4. Prerequisites

- Stages 00–08 done with evidence (shell, IR, fixed-step worker sim,
  renderer tiers, graphs, i18n, perf gates, screenshot mode).
- Typed config holds every limit/constant below; SI units internally,
  display formatting only (K primary, °C toggle display-only).
- Deterministic seeded RNG from simulation core; same seed + inputs =
  same particle trajectory hash in tests.

## 5. Architecture

### 5.1 Modules

- `sim/thermo/gas.ts` — particle state in typed arrays, wall collisions,
  optional particle–particle collisions, thermostat, pressure estimator.
- `sim/thermo/cycles.ts` — analytic cycle state machines + PV integrals.
- `sim/thermo/heat.ts` — 1D conduction solver, radiation, phase bookkeeping.
- `sim/thermo/stats.ts` — histogram, moments, Maxwell–Boltzmann pdf.
- `labs/thermo/` — React panels, Three.js box/piston/engine scene.
- Particle sim and analytic layer exchange only scalars (P, V, T, n, W, Q)
  through snapshots; renderer interpolates positions, never invents them.

### 5.2 IR additions

```ts
interface GasBox {
  particleCount: number;        // visual particles, see scaling §10
  molarMassKg: number;          // species preset or custom
  temperatureK: number;         // target/initial
  volumeM3: number;             // via piston position
  pistonMode: 'locked'|'free'|'driven';
  wallMode: 'adiabatic'|'isothermal'|'heated';
  collisions: boolean;          // particle-particle on/off
  seed: number;
}
interface CycleSpec {
  kind: 'carnot'|'otto'|'diesel'|'stirling'|'refrigerator';
  params: Record<string, number>; // Th, Tc, compression ratio, gamma...
  moles: number;
}
```

- Species presets with real molar masses: H₂ 2.016, He 4.003, N₂ 28.014,
  O₂ 31.999, CO₂ 44.010 g/mol; monatomic/diatomic γ = 5/3 / 7/5 with
  equipartition note (vibration frozen — disclosed).
- Amount of gas n is derived from P,V,T for display; particle count is a
  *visual* count. The mapping "each dot stands for ~10²⁰ molecules" is
  computed from n and shown, never hidden.

## 6. Particle gas — model and formulas

- Point particles, elastic wall reflection; optional elastic
  particle–particle collisions via spatial hash grid (equal-mass and
  mixed-mass impulse formulas; momentum/energy conserved to round-off).
- Initial velocities sampled from Maxwell–Boltzmann at T with the seeded
  RNG (Box–Muller per component, σ = √(kT/m)); center-of-mass drift
  removed so the box does not slosh.
- Temperature is *measured*, not asserted:
  `T_meas = m⟨v²⟩/(3k)` per particle species mass; heater/cooler is a
  thermostat: velocity rescaling toward target with a relaxation rate
  (config, disclosed as a model of thermal contact), or Andersen
  collisions in Advanced. Adiabatic mode: no rescaling, T changes only
  by piston work — the key experiment.
- Pressure is *measured* from wall impulse:
  `P_meas = Σ|Δp_wall|/(A·Δt)` over a rolling window (config 0.25 s sim
  time), shown next to analytic `P = nRT/V`; fluctuation band shrinks
  ∝ 1/√N and the UI shows the expected band, teaching statistics honestly.
- Moving piston: reflection in piston frame, `v' = 2u_piston − v` for the
  normal component; piston speed capped well below rms speed in guided
  mode (quasi-static), Advanced can push faster and watch shock-like
  bunching with a "no longer quasi-static" warning.
- Speeds: `v_rms = √(3RT/M)`, `v_mean = √(8RT/(πM))`,
  `v_mp = √(2RT/M)`. Histogram bins normalized to a pdf; analytic curve
  `f(v) = 4π(m/(2πkT))^{3/2} v² exp(−mv²/(2kT))` overlaid; χ²-style
  agreement indicator in Advanced, plain "matches theory" meter for
  beginners (computed, not decorative).
- Mean free path estimate `λ = 1/(√2·n_density·πd²)` with stated
  molecular diameter d per species; labeled estimate.

### Worked examples (become tests, §13)

1. n = 1.00 mol, T = 300 K, V = 0.02494 m³ →
   `P = nRT/V = 8.314×300/0.02494 ≈ 1.00e5 Pa` (≈0.987 atm).
2. O₂ at 300 K: `v_rms = √(3×8.314×300/0.032) = 483 m/s`;
   `v_mean = 445 m/s`; `v_mp = 395 m/s`. H₂ same T: v_rms = 1927 m/s —
   species preset comparison experiment.
3. Isothermal compression to half volume at 300 K: P doubles,
   `W_by_gas = nRT·ln(V₂/V₁) = 2494×ln(0.5) = −1729 J` (work done *on*
   gas +1729 J), ΔU = 0, Q_out = 1729 J. Sign convention stated once,
   used everywhere: ΔU = Q − W_by (physics) with a toggle note for the
   chemistry convention in Advanced; graphs label arrows, not just signs.
4. Adiabatic compression, diatomic γ = 1.40, V halved from 300 K:
   `T₂ = 300×2^{0.40} = 396 K`; `P₂/P₁ = 2^{1.40} = 2.64`;
   `W_on = ΔU = nC_VΔT = 1×(5/2×8.314)×96 ≈ 1995 J`.
5. Isochoric heating 300→600 K: P doubles, W = 0,
   Q = nC_VΔT = 6236 J (diatomic). Isobaric same ΔT:
   Q = nC_PΔT = 8720 J, W_by = nRΔT = 2494 J. Difference = R per mole —
   guided "where did the extra heat go?" moment.

## 7. Processes and PV diagram

- Process driver: user drags piston / heater; mode selector constrains
  the path (isothermal thermostat on, adiabatic insulated, isobaric free
  piston against constant external pressure, isochoric locked).
- PV trace drawn from measured (P_meas smoothed, V) with analytic curve
  underlay; enclosed area = work, shaded live, numeric integral
  `W = ∮P dV` accumulated by trapezoid on the analytic path and by
  piston force×displacement on the particle side; both shown.
- Free expansion preset: partition removed, gas fills double volume,
  T unchanged (ideal gas), W = Q = 0, ΔS = nR ln 2 = 5.76 J/K for 1 mol —
  entropy increases with no heat flow; model card explains irreversibility.
- Mixing two species/colors: diffusion visual from particle motion only
  (no scripted blending), entropy of mixing readout for equal amounts
  `ΔS = 2nR ln 2` labeled ideal-mixing formula.

## 8. Heat transfer bench

- Conduction: 1D rod, explicit FTCS `T_i^{n+1} = T_i + α·dt/dx²·(T_{i−1}
  −2T_i+T_{i+1})`, stability enforced `dt ≤ dx²/(2α)` by substepping;
  materials table with real k, ρ, c (copper 401, aluminum 237, steel 50,
  glass 1.0, wood 0.15 W/(m·K)); steady state linear profile,
  `Q/t = kAΔT/L`. Example: copper rod A = 1e-4 m², L = 0.50 m,
  ΔT = 100 K → 8.02 W; same geometry wood → 0.0030 W. Thermal shader
  maps T to a colorblind-safe ramp + numeric probe; ice-cube melt race
  preset (copper vs wood) timed by integrated heat.
- Convection: heated-from-below cell with rising/sinking tracer particles
  advected by a prescribed roll field; card: "Pattern illustration —
  real convection needs fluid equations Physia does not solve here."
  Qualitative only: faster heating → faster rolls, lid/insulation effect.
- Radiation: `P = εσA(T⁴ − T_env⁴)`, σ = 5.670374419e-8; example:
  black panel A = 0.10 m², ε = 0.95, T = 400 K, env 300 K →
  P = 0.95×5.67e-8×0.10×(2.56e10 − 8.1e9) ≈ 94 W. Wien peak
  `λ_max = 2.898e-3/T` shown (400 K → 7.2 µm, infrared — why it glows
  only in the false-color view, toggle labeled false color).
- Newton's cooling preset: `dT/dt = −k(T−T_env)` exponential fit vs data.

## 9. Phase change

- Heating curve for 0.50 kg ice from −20 °C: sensible segments
  (c_ice 2090, c_water 4186, c_steam 2010 J/(kg·K)), plateaus at 0 °C
  (L_f = 334 kJ/kg) and 100 °C (L_v = 2257 kJ/kg). Energy audit:
  warm ice 20.9 kJ, melt 167 kJ, warm water 209 kJ, boil 1129 kJ —
  boiling dominates; the graph makes that visceral. Particle visual
  changes structure (lattice jitter → liquid sloshing → gas) as a labeled
  schematic; temperature readout stays pinned during plateaus while
  energy counter climbs. Pressure dependence of boiling point shown as
  a data table/curve (Clausius–Clapeyron estimate labeled), not simulated.

## 10. Engine cycles

- Analytic state points computed exactly; piston animation interpolates
  V(t) along each leg with the correct P(V) relation per leg
  (isothermal hyperbola, adiabatic `PV^γ = const`, isochoric vertical,
  isobaric horizontal); PV marker and piston stay in sync by construction
  (single phase parameter drives both).
- Carnot: `η = 1 − T_c/T_h`; example T_h = 600 K, T_c = 300 K → 50.0%.
  Q_h = 1000 J → W = 500 J, Q_c = 500 J. Refrigerator COP
  `= T_c/(T_h−T_c) = 1.0` for same reservoirs; heat-pump COP = COP_R + 1.
- Otto: `η = 1 − r^{1−γ}`; r = 8, γ = 1.4 → 56.5%; r = 10 → 60.2%.
  State points from intake P₁ = 1.0e5 Pa, T₁ = 300 K worked in tests.
- Diesel: `η = 1 − r^{1−γ}·(ρ^γ −1)/(γ(ρ−1))`, cutoff ratio ρ.
- Stirling: isothermal legs + regenerator note; ideal η = Carnot η,
  shown with and without regenerator effectiveness parameter.
- Every cycle: per-leg W, Q, ΔU, ΔS table; cycle sums ΔU = 0, ΔS_gas = 0,
  ΔS_universe ≥ 0 asserted; "try to beat Carnot" challenge mode lets the
  user tweak and watch the audit refuse — second law as a game mechanic.
- Real-engine honesty card: friction, finite-rate heat transfer, and
  non-ideal gas make real efficiencies lower; typical car engine ~25–35%
  vs Otto ideal 56% at r = 8, stated plainly.

## 11. Honesty limits (model cards, plain fa/en)

Simulated: particle motion/collisions, measured P and T, conduction PDE,
cycle integrals. Analytic overlay: ideal-gas law, Maxwell–Boltzmann,
Carnot bound. Visualized/schematic: convection rolls, phase structure,
false-color radiation, particle size/count/speed scaling (real molecules
~0.3 nm, ~10²³ per mole, hundreds of m/s — bench slows time by a stated
factor, config `timeScale`, shown in UI). Ideal gas assumes point
particles, no attractions, elastic collisions; deviations at high P/low T
shown via the optional van der Waals curve with a,b per species and a
"where the ideal model breaks" shaded region. Thermostat rescaling is a
model of thermal contact, not a literal wall.

## 12. UI and graphics

- Canvas ≥ 80%: glass gas box center-stage, instanced spheres with
  speed-based color (legend + numeric probe; colorblind palette option),
  motion trails optional by tier, piston with pressure gauge needle.
- Floating panels: left controls (heat/cool, piston, species, N),
  right readouts (P, V, T, n, W, Q with units), bottom graph dock
  (histogram / PV / heating curve tabs). Beginner: 5 controls max
  visible; Advanced reveals γ, thermostat rate, collision toggle, seeds.
- Engine view: cutaway cylinder, flywheel, glowing hot/cold reservoirs,
  PV diagram floating beside it, leg label in plain words
  ("squeezing without heat escaping").
- Temperature color ramp is perceptually uniform; never red=hot only —
  numeric T always adjacent. Reduced motion: particles still simulate
  (that is the content) but camera/UI animation stops; pause/step and
  slow-motion are first-class. RTL mirrors panels, not axes numbers;
  PV graph axes keep LTR math convention with fa labels.

## 13. Performance budgets (gates)

- Particles: Potato 500, Low 1500, Medium 4000, High 10000, Ultra 20000
  instanced spheres, one draw call; sim step ≤ 2 ms at Medium in worker
  (spatial hash collisions; collisions auto-off above High with notice).
- Histogram/stats ≤ 0.2 ms; conduction rod 400 nodes trivial; cycle math
  negligible. No per-frame allocations; typed-array pools; snapshot
  transfer via transferable buffers.
- 60 fps Medium integrated GPU, 30 fps Potato floor; adaptive tier cuts
  particle count/trails before touching dt or physics accuracy.
  Perf regression > 10% on benchmark scenes fails CI (docs/07).

## 14. Numeric tests

- Moments: seeded sample N = 20000 at 300 K O₂: mean KE → T within 1%,
  v_rms/v_mean/v_mp within 1.5% of §6 values; histogram vs analytic pdf
  χ² within stated bound for the fixed seed (deterministic, not flaky).
- Measured pressure: time-averaged P_meas within 2% of nRT/V at
  N = 4000 over the config window; fluctuation σ scales ~1/√N (ratio
  test N vs 4N within 20%).
- Adiabatic piston: slow compression V→V/2, T ratio within 3% of
  2^{γ−1} (particle side) and exact on analytic side; energy audit
  W_on = ΔU within 3% particle side.
- Collisions: total momentum conserved 1e-9 relative, KE conserved
  1e-6 relative over 10⁴ steps adiabatic locked box; no particle escapes
  (position bounds asserted every step in test build).
- Conduction: steady profile linear within 0.1 K; transient vs analytic
  series solution at center within 1 K; stability substepper engages
  when user sets extreme α (no oscillation blow-up).
- Cycles: §10 examples exact to 1e-9 relative (analytic); PV loop area
  by numeric integration matches W within 0.1%; ΔS_universe ≥ 0 sweep
  over parameter grid; Otto/Diesel/Carnot ordering sanity.
- Phase: plateau energies §9 exact; T pinned during plateau while
  energy integrates. Radiation/cooling examples §8 within 0.1%.
- Determinism hash; save/load mid-run restores particle state exactly;
  E2E keyboard-only gas-law experiment; fa RTL + en screenshots per tier.

## 15. Accessibility and i18n

- All controls keyboard-operable; piston drag has slider equivalent;
  readouts in a screen-reader list with units spoken; graph data tables
  available as text (Stage 19 export). Glossary fa/en: pressure,
  temperature, entropy, adiabatic, efficiency — one plain line each.
- Photosensitivity: no flashing; heater glow changes smoothly.
  UI scale 80–150%, focus visible, missing translation fails CI.

## 16. Edge cases and probable bugs

- T → 0: velocities → 0, histogram collapses; clamp T ≥ 1 K with
  explanation ("absolute zero is a limit, not a setting"); P → 0 shown.
- Extreme compression: V floor (piston stop) prevents density blow-up;
  particle overlap with collisions on → positional de-overlap capped,
  energy audit flags it; guided mode limits ratio to 10:1.
- Heater at max with locked piston: P gauge red zone, relief-valve event
  at config P_max (vents particles, counted, honest bookkeeping) instead
  of numeric explosion.
- N changed mid-run: resample velocities at current T, preserve V and
  piston state; n display updates; no energy jump unaccounted (logged).
- Species switch mid-run: masses change, T preserved by rescaling
  velocities, speeds visibly change — labeled as a new gas, not magic.
- Tab hidden / context loss / worker crash: pause, restore snapshot,
  no dt spike; long runs: rolling stats windows bounded, memory flat.

## 17. Risks

- Learners think dots are literal molecules → scaling card + "each dot =
  ~10²⁰ molecules" counter, tested in usability scenario.
- Pressure noise read as "physics is broken" → fluctuation band UI and
  N-slider experiment showing noise shrink; never secretly smooth P_meas
  without labeling the window.
- Cycle animation implying real engine timing → phase parameter labeled
  schematic; numbers from analytic legs only.
- Particle count vs weak CPU → tier caps §13 are gates, benchmark first.

## 18. Experiment catalog (hand-authored)

(1) Squeeze the gas (Boyle), (2) Heat at fixed volume (Gay-Lussac),
(3) Charles expansion, (4) Adiabatic squeeze — temperature from work,
(5) Speed distribution & species race, (6) Free expansion & entropy,
(7) Conduction melt race, (8) Radiation panel & Wien, (9) Ice-to-steam
energy audit, (10) Carnot bound challenge, (11) Otto compression ratio,
(12) Refrigerator COP. Each: goal, setup IR, expected observation with
numbers, law, limits, 3 hints, solution, screenshot. Counts from files.

## 19. Done and evidence

All §2 working in-app; §14 suites green locally + CI; screenshots fa/en ×
Potato/Medium/High (gas box, histogram, PV cycle, conduction) reviewed;
budgets §13 green; model cards on every screen; `PROGRESS.md` with
commit, CI run, test counts, screenshots, budget numbers. Commit + push.

## Appendix A — Species and materials data (content tables)

Gas species presets (molar mass, γ, molecular diameter for λ estimate):
H₂ 2.016 g/mol, γ 1.405, d 289 pm; He 4.003, γ 1.660, d 260 pm;
N₂ 28.014, γ 1.400, d 364 pm; O₂ 31.999, γ 1.395, d 346 pm;
CO₂ 44.010, γ 1.289, d 330 pm; Ar 39.948, γ 1.667, d 340 pm.
γ values are room-temperature measurements; the model uses C_V from
equipartition (5R/2 diatomic ⇒ γ = 1.400) unless Advanced selects the
measured γ, in which case C_V = R/(γ−1) and the card notes the change.
CO₂ γ = 1.289 exposes vibration partially active — Advanced discussion
point, beginner presets default to He/N₂/O₂ where the model is clean.
Van der Waals a (Pa·m⁶/mol²) / b (m³/mol) for the overlay curve:
He 0.00346 / 2.38e-5; N₂ 0.137 / 3.87e-5; O₂ 0.138 / 3.18e-5;
CO₂ 0.364 / 4.27e-5. Overlay only; particles remain ideal (§11).

Conduction materials (k W/(m·K), ρ kg/m³, c J/(kg·K)):
copper 401 / 8960 / 385; aluminum 237 / 2700 / 897; iron 80 / 7870 / 450;
stainless steel 16 / 8000 / 500; glass 1.0 / 2500 / 840;
brick 0.72 / 1920 / 840; wood (pine) 0.15 / 500 / 1700;
expanded polystyrene 0.033 / 20 / 1300. Diffusivity α = k/(ρc) computed,
never typed: copper α = 1.16e-4 m²/s, wood α = 1.76e-7 m²/s — the
660× ratio is why the melt race is dramatic; test asserts α derivation.

## Appendix B — Readout definitions (exact semantics)

- `P_measured`: wall impulse sum over rolling 0.25 s sim-time window
  divided by total wall area × window; window labeled in UI.
- `P_ideal`: nRT_measured/V using measured T, so comparison isolates
  the equation of state, not thermostat error.
- `T_measured`: m⟨v²⟩/(3k) over all particles, species mass m.
- `W_piston`: ∫F·dx accumulated from piston impulses (Measured).
- `W_analytic`: trapezoid ∫P_ideal dV along the driven path (Computed).
- `Q_heater`: energy injected by thermostat rescaling, accumulated
  exactly (sum of ΔKE from rescaling events), so the first-law audit
  ΔU = Q_heater − W_piston closes by construction and any residual
  exposes collision/overlap bugs. Audit residual shown in Advanced,
  asserted < 2% in integration tests over a full heat–expand–cool loop.
- Histogram: 40 bins default, bin width from current v_rms (0 to
  3·v_rms), counts normalized to pdf; raw counts exportable (docs/19).
