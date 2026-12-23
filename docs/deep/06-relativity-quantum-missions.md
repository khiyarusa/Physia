# Deep 06 — Relativity, Quantum, and Mission Design

> Deep reference for Stage 10 (`docs/stages/stage-10.md`) and Stage 11
> (`docs/stages/stage-11.md`). Physics contract + learning-design contract.
> If UI copy, a mission, or code disagrees with this file, this file wins
> until deliberately revised. Labels: **Computed** (exact formula),
> **Sampled** (draws from a true distribution), **Schematic** (intuition
> drawing), **Measured** (from solver/particle state).

## 1. Constants (typed config, cited in About/science)

| Constant | Value | Unit |
|---|---|---|
| c | 299792458 | m/s (exact) |
| h | 6.62607015e-34 | J·s (exact) |
| ħ = h/2π | 1.054571817e-34 | J·s |
| e | 1.602176634e-19 | C (exact) |
| m_e | 9.1093837015e-31 | kg |
| m_ec² | 510.99895 | keV |
| a₀ | 5.29177210903e-11 | m |
| E_h (Hartree) | 27.211386 | eV |
| Rydberg energy | 13.605693 | eV |
| hc | 1239.84198 | eV·nm |
| k_B | 1.380649e-23 | J/K (exact) |

- SI internally; eV and nm are display units in quantum lab with
  conversion shown, never silently mixed in formulas in code.
- β = v/c is the primary relativity parameter; β ≥ 1 is unrepresentable
  in scene IR (schema rejects), not a UI clamp. γ-slider maps 1→50.

## 2. Special relativity — scope boundary

In scope: inertial frames, Lorentz transformation, time dilation,
length contraction, relativity of simultaneity, velocity addition,
Doppler/aberration, invariant interval, relativistic dynamics,
twin journey (idealized + smooth-turnaround integral).
Out of scope: general relativity, curved spacetime, gravity as geometry,
black holes, cosmology, FTL, time travel. Copy must never imply the
app simulates GR. A "beyond this lab" card may name GR as further
reading; it must not present GR visuals as computed results.

## 3. Lorentz transformation (Computed)

For frame S′ moving at v along +x relative to S:

- γ = 1/√(1−β²), β = v/c.
- x′ = γ(x − vt); t′ = γ(t − vx/c²); y′ = y; z′ = z.
- Inverse: x = γ(x′ + vt′); t = γ(t′ + vx′/c²).
- Interval: Δs² = c²Δt² − Δx² − Δy² − Δz² invariant in all frames.
  Timelike Δs² > 0: proper time Δτ = √Δs²/c.
  Lightlike Δs² = 0: light cone. Spacelike Δs² < 0: no causal order.
- Proper time along a worldline: Δτ = ∫√(1 − v(t)²/c²) dt.
  This integral is the twin-paradox engine; constant-speed legs are
  its special case, smooth turnaround integrates numerically with
  step-halving convergence test.

### 3.1 γ table (test oracle, UI explorer marks)

| β | γ | Clock rate 1/γ | Length L/L₀ |
|---|---|---|---|
| 0 | 1.000 | 1.000 | 1.000 |
| 0.10 | 1.005 | 0.995 | 0.995 |
| 0.50 | 1.155 | 0.866 | 0.866 |
| 0.60 | 1.250 | 0.800 | 0.800 |
| 0.80 | 1.667 | 0.600 | 0.600 |
| 0.90 | 2.294 | 0.436 | 0.436 |
| 0.99 | 7.089 | 0.141 | 0.141 |
| 0.999 | 22.37 | 0.0447 | 0.0447 |

- Everyday anchor: airliner 250 m/s → γ − 1 ≈ 3.5e-13; GPS satellite
  clocks need both SR (−7 µs/day) and GR (+45 µs/day) corrections —
  GR part is named as beyond-lab, numbers cited as real-world fact,
  not computed by the app. Muon lifetime: τ₀ = 2.2 µs, at γ = 10
  lab lifetime 22 µs, range ~6.6 km vs 0.66 km without dilation —
  the classic evidence card.

## 4. Time dilation, contraction, simultaneity

- Moving clock: Δt = γΔτ (lab measures longer interval between ticks).
- Moving rod along motion: L = L₀/γ; transverse dimensions unchanged.
- Both are frame-dependent *measurements*, not optical illusions and
  not material squeezing; copy template: "Measured from frame A, …;
  measured from frame B, …". Reciprocity is shown: each frame measures
  the other's clock slow; resolution is simultaneity, demonstrated on
  the Minkowski diagram, not asserted.
- Light clock derivation on screen: transverse clock
  T = 2d/(c√(1−β²)) from Pythagoras + invariant c; longitudinal clock
  agrees only with contraction — order matters pedagogically.
- Simultaneity: events simultaneous in S′ satisfy t = vx/c² + const in
  S; tilt angle of x′-axis on Minkowski diagram tan α = β (ct–x axes,
  equal scales). Diagram geometry is Computed; rocket drawing Schematic.

### Worked example A (oracle)

β = 0.80, γ = 1.667: ship proper time 6.0 y ↔ lab 10.0 y;
ship L₀ = 100 m ↔ lab-measured 60 m; ship measures lab's 100 m
ruler as 60 m too (reciprocity activity).

## 5. Velocity addition, Doppler, aberration

- u′ = (u − v)/(1 − uv/c²) (collinear). |u| < c, |v| < c ⇒ |u′| < c;
  u = c ⇒ u′ = c. Oracle: 0.50c + 0.50c → 0.80c; 0.90c + 0.90c → 0.994c.
- Relativistic Doppler (source approaching): f′ = f√((1+β)/(1−β));
  receding: reciprocal. Oracle: β = 0.60 → ×2.0 / ×0.50;
  β = 0.80 → ×3.0 / ×0.333. Transverse Doppler f′ = f/γ (pure time
  dilation) in Advanced.
- Spectrum strip: Balmer lines shifted by computed factor (Computed
  positions); star tint is Schematic. Never present tint as spectrum.
- Aberration: cos θ′ = (cos θ − β)/(1 − β cos θ); starfield bunching
  toward direction of motion; Advanced toggle, labeled Computed
  directions, Schematic stars.

## 6. Twin journey (canonical scenario)

- Star distance 4.0 ly in Earth frame, β = 0.80 both legs.
- Earth elapsed: 2 × 4.0/0.80 = 10.0 y. Traveler proper: 10.0/γ = 6.0 y.
- Traveler-frame account: distance contracted to 2.4 ly each leg,
  2.4/0.80 = 3.0 y per leg, total 6.0 y — same answer, two accounts,
  both shown. Asymmetry: traveler changes inertial frame at turnaround.
- Simultaneity sweep at turnaround: traveler's "now on Earth" jumps
  from 1.8 y to 8.2 y (Earth-frame times) across the turn — diagram
  annotation must state Earth clock does not physically jump; the
  traveler's simultaneity convention changes. Finite-acceleration
  variant: proper-time integral §3, result approaches 6.0 y as turn
  duration → 0, tested by convergence.
- Aging is proper time along worldlines; no biological claim beyond
  clocks/processes measuring proper time. Copy avoids "time travel".

## 7. Relativistic dynamics

- p = γmv; E = γmc²; KE = (γ−1)mc²; E² = (pc)² + (mc²)².
- Low-speed limit recovers ½mv² (series check in tests at β = 0.01:
  KE within 0.01% of Newtonian + first correction).
- Oracles: electron β = 0.99: γ = 7.089, KE = 3.11 MeV, pc = 3.61 MeV.
  Proton β = 0.90: γ = 2.294, KE = 1.21 GeV (m_pc² = 938 MeV).
  Photon: E = pc = hf, m = 0, no rest frame — stated, not visualized
  as a tiny ball with a clock.
- E = mc² scale: 1.0 g ↔ 8.99e13 J. Presented as energy bookkeeping
  (Sun radiates ~3.8e26 W; mass loss ~4.3e9 kg/s). No weapon framing,
  no instructions, sober card. Annihilation/creation named as
  particle-physics context beyond the lab's computation.
- Approach-c explorer: KE(β) log plot; infinite energy at β → 1 is
  why c is a limit for massive objects; slider in γ keeps control.

## 8. Quantum scope boundary

In scope: wave–particle duality via double-slit statistics, particle
in a box, tunneling (rectangular barrier), hydrogen atom orbitals and
spectra, photoelectric effect, uncertainty for Gaussian packets,
superposition of two box states. Out of scope: QFT, entanglement
simulation, many-electron atoms (helium+), spin dynamics, decoherence
modeling, measurement-problem interpretation. Interpretation copy is
minimal and neutral: probabilities predict measurement outcomes;
Physia does not adjudicate interpretations. No "observer creates
reality", no consciousness language, anywhere, including missions.

## 9. Double-slit (Sampled from Computed distribution)

- Intensity: I(y) ∝ cos²(πdy/(λL)) · sinc²(πay/(λL)) (Fraunhofer,
  small-angle; exact sinθ form in Advanced readout).
  Fringe spacing Δy = λL/d. Oracle: λ = 500 nm, d = 0.25 mm,
  L = 1.0 m → Δy = 2.0 mm. Envelope first zero at y = λL/a.
- de Broglie λ = h/p. Oracles: electron 100 eV → λ = 0.123 nm;
  electron 54 eV → 0.167 nm (Davisson–Germer anchor);
  neutron thermal 0.025 eV → 0.181 nm; baseball 0.15 kg at 40 m/s →
  λ = 1.1e-34 m (why baseballs don't diffract — scale card).
- Sampling: inverse CDF on 4096-bin grid rebuilt on parameter change
  in worker; seeded RNG; histogram χ² agreement meter (real statistic).
  Each dot = one detection event. Buildup from sparse dots to fringes
  is the core visual; rate and dot cap per tier, count always true.
- Which-path detector: distribution = sum of single-slit envelopes,
  visibility V → 0. Partial information: V² + D² ≤ 1 (Advanced),
  interpolation parameter is distinguishability D, labeled model.
- Invalid regime: d ≤ λ ⇒ no first-order fringe; UI explains, draws
  envelope only. Slit params clamp with reasons, never fake fringes.
- Misconception guard: particle-mode animation does not draw a wave
  traveling through both slits hitting the screen; wave view is a
  separate labeled representation of ψ amplitude, toggleable.

## 10. Particle in a box and superposition

- ψ_n(x) = √(2/L) sin(nπx/L), 0 < x < L; E_n = n²h²/(8mL²);
  nodes: n−1 interior, walls always nodes; ⟨x⟩ = L/2 all n;
  Δx, Δp per state in Advanced, product ≥ ħ/2.
- Oracles (electron, L = 1.0 nm): E₁ = 0.376 eV, E₂ = 1.504 eV,
  E₃ = 3.384 eV; photon 2→1: 1.128 eV, λ = 1099 nm (infrared).
  Proton same box: E₁ = 0.205 meV (mass scaling lesson).
- Superposition ψ = (ψ₁ + e^{iφ}ψ₂)/√2: density sloshes, period
  T = h/(E₂−E₁) = 3.67 fs for the oracle case; time slowed by stated
  factor (displayed, e.g. ×1e15). Phase φ slider; |ψ|² ≥ 0 always;
  normalization ∫|ψ|²dx = 1 asserted numerically.
- Finite well: named as extension, not silently approximated by the
  infinite well; if shown, energies from transcendental solution with
  method note. Default: omit.

## 11. Tunneling

- Rectangular barrier height V₀, width a, E < V₀:
  κ = √(2m(V₀−E))/ħ; thick-barrier T ≈ exp(−2κa) (prefactor in
  Advanced exact formula: T = [1 + V₀²sinh²(κa)/(4E(V₀−E))]⁻¹).
- Oracles (electron, E = 1 eV, V₀ = 2 eV): κ = 5.12e9 m⁻¹;
  a = 0.50 nm → T ≈ 6.0e-3; a = 1.0 nm → T ≈ 3.6e-5;
  a = 0.10 nm → T ≈ 0.36. Exponential sensitivity is the payload.
- Wave sketch: decaying exponential inside barrier, smaller transmitted
  amplitude, same wavelength (same E) both sides — amplitude drawing
  Schematic, T value Computed. No particle dot "digging through".
- Applications card: STM current ∝ T (distance sensitivity),
  alpha decay (Gamow, named not computed), tunnel diode (named).
  STM preset: +0.10 nm tip distance ⇒ current ×~0.36 of before
  (using oracle κ), computed live from entered parameters.

## 12. Hydrogen atom

- E_n = −13.6057 eV/n². ψ_nlm = R_nl(r)·Y_lm(θ,φ), real forms for
  display (p_x, p_y, p_z; d_xy, d_yz, d_zx, d_x²−y², d_z²).
- Supported: 1s, 2s, 2p, 3s, 3p, 3d. Invalid (n,l,m) unrepresentable
  in picker (l < n, |m| ≤ l enforced by construction).
- Cloud: rejection sampling from |ψ|² in worker, cached per orbital
  + tier (8k/30k/80k points). Density ∝ probability; 90% surface
  toggle labeled convention. Phase color Advanced-only with legend.
- Radial probability P(r) = r²|R_nl|². Oracles: 1s peak at a₀,
  ⟨r⟩ = 1.5a₀, P(r<a₀) = 1 − 5e⁻² ≈ 0.323. 2s node at r = 2a₀.
  2p ⟨r⟩ = 5a₀. Sampled-cloud radial histogram must match within
  bin tolerance at fixed seed/N (test).
- Spectra: 1/λ = R_∞(1/n₁² − 1/n₂²) (reduced-mass note in Advanced).
  Oracles: Hα 3→2: 656.3 nm, 1.889 eV; Hβ 4→2: 486.1 nm;
  Lyman-α 2→1: 121.6 nm, 10.20 eV. Spectrum strip positions Computed;
  glow Schematic. Selection rules Δl = ±1 named in Advanced.
- Honesty: orbital ≠ orbit; no electron trajectory exists in the
  model; nucleus drawn oversized with scale disclaimer
  (real ratio a₀/r_p ≈ 63000).

## 13. Photoelectric effect and uncertainty

- K_max = hf − φ, threshold f₀ = φ/h, stopping potential V_s = K_max/e.
  Work functions: Cs 2.14, Na 2.28, Zn 4.30, Cu 4.65 eV (presets,
  sourced table in content, values may vary by surface — card notes).
- Oracles: Zn + 250 nm (4.96 eV): K_max = 0.66 eV, V_s = 0.66 V.
  Zn + 400 nm (3.10 eV): no emission at any intensity.
  Na threshold λ₀ = 544 nm. Intensity ↑ ⇒ rate ↑, K_max unchanged;
  frequency ↑ ⇒ K_max ↑. Predict-then-run canonical question.
- Photocurrent vs intensity linear above threshold (model), saturation
  named as real-world deviation not modeled.
- Uncertainty: Gaussian packet Δx·Δp ≥ ħ/2, equality at minimum packet;
  Δx slider → momentum histogram width Measured from packet transform;
  slit version Δy·Δp_y ~ h order-of-magnitude labeled estimate.
  Copy: property of states/waves, not clumsy measurement; joint
  precise values do not exist in the state, per standard QM.

## 14. Mission design contract (Stage 11)

### 14.1 Learning loop per mission

Hook (story, ≤ 2 sentences) → predict (lock a guess) → build/run in
the real lab → live goal check → onComplete explanation (law +
real-world example) → elegance stars → recommended next.
No mission is a quiz with a lab skin: every goal check reads real
simulation state (Stage 11 §6 CheckExpr), every number in text traces
to an oracle in deep docs or stage docs.

### 14.2 Difficulty and pacing

- Difficulty 1–5 authored, validated non-decreasing along path main
  lines; estimated minutes honest (playtested or marked estimate).
- First mission: < 5 min unaided, ≤ hint level 1, keyboard-only path
  exists; this is an E2E usability scenario, not a hope.
- One new concept per mission; vocabulary introduced in glossary
  before or at first use; fa/en plain language, jargon always glossed.
- Predict questions: distractors are named misconceptions (§15), each
  with specific feedback; correct answer never the longest option by
  construction (content review check); numeric predictions use bands
  for beginners, values for university path.

### 14.3 Hints and stars (dignity rules)

- 3 hint levels: observation nudge, strategy, concrete step.
  Generic hints ("try again", "think harder") fail content review.
- Stars: 1 complete; 2 elegance target (parts/time/hints); 3 beat
  target without level-3 hint. Solution view caps attempt at 1 star,
  replay can earn full. No fail state, no lives, no default timers.
- Stuck offer: once per step, dismissible, never modal-blocking.
- Wrong prediction copy: curiosity, measured value, two-sentence why.
  Never "wrong!" alone, never red failure screen.

### 14.4 Curriculum mapping

- Paths: School / University Intro / Curious Adult over one mission
  graph; prerequisites guide, labs/sandbox never locked.
- Tags from controlled vocabulary (`school:circuits`,
  `university:thermodynamics`…); mapping labeled alignment aid,
  no official-endorsement claim in UI or README.
- Graph validation in CI: acyclic, reachable, prerequisites exist,
  reference solution replay passes every step + 2-star metrics,
  fa+en complete, model card resolves, screenshots exist.
- Counts (missions, paths, questions) generated from files by script;
  hand-typed counts anywhere are a build failure.

### 14.5 Progress ethics

- Local only, no account, no telemetry, export/import user-owned file.
- Predictions recorded for learner's own "surprises" review, never
  used to gate, rank, or shame. Reset needs typed confirmation.
- Accessibility: keyboard completion, screen-reader step/hint/result
  announcements, data tables for graphs, color never sole carrier,
  reduced motion, UI scale 80–150%, RTL mirroring with math LTR.

## 15. Misconception catalog (predict distractors + feedback)

Relativity:
- "Moving clocks are broken/slowed by motion through ether" →
  reciprocity activity, both frames measure the other slow.
- "Length contraction is squeezing/illusion" → measurement account,
  transverse unchanged, muon/atmosphere evidence card.
- "Twin paradox means relativity inconsistent" → frame change +
  simultaneity sweep, two accounts same answer (§6).
- "Speeds just add" → probe launch 0.5c+0.5c = 0.8c.
- "Mass grows with speed" (relativistic mass language) → Physia uses
  invariant mass + γ in p/E; copy reviewed to avoid m_rel framing.
Quantum:
- "Electron orbits like a planet" → cloud + radial probability,
  most-probable vs average radius.
- "Particle goes through one slit, wave through both, as objects" →
  detection statistics language only (§8, §9).
- "Brighter light = faster electrons" → photoelectric predict (§13).
- "Uncertainty = bad instruments" → state-property copy (§13).
- "Tunneling = particle digs/borrows energy" → amplitude/T language,
  E unchanged across barrier.
- "Probability cloud is smeared electron matter" → detection finds
  whole electron; cloud predicts where, card states it.
Cross-cutting:
- "Simulation = reality" → model card on every screen, labels §header.
- "Formula is the phenomenon" → predict-run-explain loop (§14.1).

## 16. Numeric methods and tests index

- SR pure functions: γ/oracles §3.1 to 1e-12 relative; velocity
  addition bounds; interval invariance random events 1e-9;
  proper-time integral convergence under step halving.
- Sampling: seeded χ² bounds (double-slit §9, orbital radial §12),
  deterministic at fixed seed; histogram peak-finding fringe spacing
  within 1% of λL/d; visibility ≈ 0 with detector on.
- Analytic QM: E_n box/hydrogen exact; normalization integrals 1e-6;
  tunneling oracles §11 within 1%; Balmer within 0.1 nm;
  ΔxΔp ≥ ħ/2 sweep, equality within 1%.
- Mission engine: CheckExpr grammar tests, sustain timing, star/hint
  logic, progress merge/migration, graph validation on synthetic bad
  graphs, reference-solution replay for every shipped mission.
- E2E: keyboard-only first mission + twin + double-slit; predict-lock
  flow; mid-mission save/restore hash; fa RTL/en screenshots per tier.
- Perf gates: Stage 10 §10, Stage 11 §13; regression > 10% fails CI.

## 17. Glossary seeds (fa/en, one plain line + example + confusion pair)

Frame of reference (چارچوب مرجع), proper time (زمان ویژه),
simultaneity (هم‌زمانی), spacetime (فضا-زمان), photon (فوتون),
wavefunction (تابع موج), probability density (چگالی احتمال),
orbital (اوربیتال), tunneling (تونل‌زنی), threshold frequency
(بسامد آستانه), uncertainty (عدم قطعیت), mission (مأموریت),
hint (راهنما), prediction (پیش‌بینی). Each: plain definition, unit
if any, everyday example, "not to confuse with". Terms used in UI
without glossary entry fail CI.

## 18. Deferred, deliberately

- Entanglement/Bell interactive: needs honest state model + copy
  review; explainer-only or omit until a dedicated stage.
- Finite potential well, harmonic oscillator: natural next QM steps,
  only with analytic oracles + tests as here.
- GR visualization: separate stage with its own honesty contract;
  never bolted onto Stage 10 as decoration.
- Adaptive difficulty / spaced repetition: only from local progress,
  no telemetry; design after seed curriculum playtesting.

## 19. Worked scenario bank (numbers missions may reuse)

Relativity:
- R1 Light clock d = 1.5 m: rest period 2d/c = 10.0 ns; β = 0.60 →
  lab period 12.5 ns (γ = 1.25).
- R2 Muon: τ₀ = 2.2 µs, γ = 10 → lab τ = 22 µs, mean range at ~c
  6.6 km; without dilation 0.66 km; atmosphere production ~10 km
  (with energy spectrum, card simplifies honestly).
- R3 Probe: ship 0.50c launches probe 0.50c forward → 0.80c in lab;
  probe launches sub-probe 0.50c → lab 0.9286c. Speeds approach c,
  never reach it; three launches ≠ 1.5c.
- R4 Doppler: Hα 656.3 nm source receding β = 0.10 → factor
  √((1.1)/(0.9)) = 1.106 → observed 725.7 nm (near-infrared);
  approaching β = 0.10 → 593.6 nm (yellow-green). Spectrum strip oracle.
- R5 Energy: 1 kg at β = 0.90: KE = (2.294−1)·c² = 1.16e17 J;
  same mass at 10 km/s Newtonian KE = 5.0e7 J; ratio ~2.3e9.
  Presented as scale, with sober card (§7).
Quantum:
- Q1 Box photon: electron L = 2.0 nm, E₁ = 0.094 eV, 2→1 photon
  0.282 eV, λ = 4.40 µm. L scaling E ∝ 1/L² is the activity.
- Q2 Slit design: want Δy = 5.0 mm with λ = 650 nm, L = 1.5 m →
  d = λL/Δy = 0.195 mm. Mission: hit target spacing by choosing d.
- Q3 Tunneling switch: oracle §11, a: 0.50 → 0.30 nm raises T from
  6.0e-3 to exp(−3.07) = 4.6e-2, ~7.7× current — STM sensitivity.
- Q4 Photoelectric design: choose metal + λ so V_s in [0.4, 0.6] V;
  multiple solutions accepted by range check (mission design pattern).
- Q5 Orbital probability: 1s P(r < a₀) = 0.323, P(r < 2a₀) = 0.762;
  sampled cloud fraction inside sphere r = a₀ must match ±0.02 at
  30k points fixed seed (test + mission check quantity).
- Q6 Uncertainty: Δx = 0.10 nm ⇒ Δp ≥ ħ/(2Δx) = 5.27e-25 kg·m/s,
  Δv_e ≥ 5.8e5 m/s. Confining electron to atom ⇒ fast, qualitative
  bridge to why atoms don't collapse (named, not proved here).

## 20. Assessment design (predict questions)

- Item types: misconception MCQ, band prediction, numeric estimate
  (university), direction/sign, graph-shape choice.
- Each item: concept tag, misconception tags per distractor, feedback
  per option, measured-value reveal, source oracle reference.
- Difficulty from concept, not arithmetic burden; calculator-free
  numbers (round β, γ from table §3.1) for school path.
- No trick questions, no double negatives, fa/en reading level checked;
  options shuffled by seed except "all/none" forms (avoided entirely).
- Prediction data stays local (§14.5); aggregate claims about learners
  are never made from telemetry that does not exist.

## 21. Content review gates (both stages)

1. Physics: every number traced to oracle; labels Computed/Sampled/
   Schematic/Measured correct per element.
2. Copy: §15 misconceptions not reinforced; dignity rules §14.3;
   no endorsement, no mysticism, no weapon framing.
3. Language: fa + en complete, glossary-consistent, RTL screenshot.
4. Access: keyboard path, reader text, color-independent meaning.
5. Evidence: tests, screenshots, budgets, PROGRESS.md entry.
A gate failure blocks merge; "fix later" requires a tracked issue and
removing the content from release until fixed — no silent stubs.

## 22. Path maps (seed ordering rationale)

School path main line (concept order, mission ids from Stage 11 §9):
first push → ramp/energy → pendulum → float/sink → first light →
series/parallel → squeeze gas → ripple interference → lens hunt →
orbit planet → light clock → double-slit buildup. Rationale: tangible
mechanics before invisible fields; circuits before thermodynamics
(meters teach measurement); relativity/quantum last as wonder capstone
with qualitative predict items.
University path main line: collision momentum → escape velocity →
binary stars → pressure/depth → divider surprise → fuse/short →
motor → induction → adiabatic → Carnot → ice-to-steam → twin journey
→ photoelectric → orbitals. Quantitative predicts, numeric bands tight.
Curious Adult: first light → squeeze gas → orbit planet → twin journey
→ double-slit → Carnot challenge → orbital shapes → prism spectrum.
Story hooks lead; math optional layers hidden until requested.
Branches (optional, never blocking main line): Hall effect, Stirling,
velocity selector, tunneling/STM, Doppler spectrum, mixing entropy.
Prerequisite edges encode concept need only (e.g. Carnot needs squeeze
gas + adiabatic), never completion-count gates.

## 23. Telemetry-free quality signals

Without telemetry, quality evidence comes from: reference-solution CI,
scripted usability scenarios (fresh profile, keyboard-only, timed
first mission), screenshot review fa/en × tiers, physics-oracle tests,
and owner playtesting notes recorded in PROGRESS.md. Mission text
must not claim "most learners…" or any statistic not measured.
Difficulty/minutes are authored estimates labeled as such until
playtest evidence replaces them.

## 24. Cross-lab quantity registry (mission checks consume these)

Relativity: `sr.beta|gamma`, `clock.labTime|properTime`,
`ship.labLength|properLength`, `twin.earthYears|travelerYears`,
`doppler.factor`, `probe.labBeta`, events `turnaround`, `journeyDone`.
Quantum: `slit.hits|visibility|fringeSpacing`, `box.E1|nodes`,
`tunnel.T`, `orbital.fractionInsideA0|meanR`, `photo.Kmax|emitting`,
`packet.dx|dp|product`, events `detectorOn`, `thresholdCrossed`.
Missions: `mission.stepIndex|hintsUsed|partsUsed|elapsedSimTime`.
Names/units/descriptions fa+en in registry; unregistered quantity in
a mission fails CI. Visibility/fringe quantities are Measured from
accumulated histogram with stated estimator, never copied from the
input parameters — a mission checking visibility proves the sampled
pattern, not the slider position.

## 25. Final honesty audit (release checklist for Stages 10–11)

- [ ] Every relativity/quantum screen: label + model card + formula.
- [ ] β ≥ 1 unrepresentable; γ slider asymptote explained in UI.
- [ ] No GR/QFT/entanglement simulation claim in UI, README, missions.
- [ ] Sampled visuals name their distribution; seeds deterministic.
- [ ] Mission counts generated from files; solutions replay in CI.
- [ ] fa/en complete; RTL + keyboard + reader passes recorded.
- [ ] Perf budgets green; screenshots reviewed, not just generated.
