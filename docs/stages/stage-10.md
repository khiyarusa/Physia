# Stage 10 — Relativity and Quantum Visuals

> Read first: `AGENTS.md`, `docs/00-vision.md`, `docs/02-ux-ui.md`,
> `docs/07-performance.md`, `docs/09-simulation-core.md`,
> `docs/16-relativity-quantum.md`,
> `docs/deep/06-relativity-quantum-missions.md`,
> `docs/21-i18n-accessibility.md`, `docs/22-testing-qa.md`.
> This stage only. Thinking level: High. Done only with pushed commit +
> green CI + `PROGRESS.md` evidence. No stubs, no fake claims — this
> stage lives or dies on honesty (§3, §11).

## 1. Goal

The two most mythologized areas of physics, shown truthfully. A learner
rides beside a light clock and watches it tick slower, sends a twin to a
star and back and reads both clocks, fires electrons one at a time at two
slits and watches interference build dot by dot from probability, and
walks around a glowing hydrogen orbital that is a probability cloud, not
an orbit. Every screen computes real formulas from special relativity
and introductory quantum mechanics, and every screen carries a plain
card: "What this shows / what this does not show." Physia never claims
to simulate general relativity, quantum field theory, or "what an
electron is really doing."

## 2. Scope

Relativity (special relativity only, flat spacetime):
- Light clock (transverse + longitudinal), time dilation, length
  contraction, relativistic velocity addition, Doppler shift.
- Twin paradox journey with spacetime diagram (Minkowski), simultaneity
  lines, invariant interval readout.
- Relativistic momentum/energy, E = mc² mass–energy conversion scale.
- "Approach c" explorer: γ vs β curve, why c is a limit (energy cost).

Quantum (introductory, non-relativistic):
- Double-slit: single-particle buildup sampled from |ψ|², with/without
  which-path detector, fringe spacing controls (λ, d, L).
- Particle in a box: eigenfunctions ψ_n, |ψ_n|², energy levels E_n,
  superposition time evolution (two-state) with beating.
- Tunneling: rectangular barrier, transmission coefficient, wave packet
  sketch animated from analytic amplitudes.
- Hydrogen orbitals: s/p/d probability clouds from real |ψ_nlm|²,
  radial distribution P(r), energy levels, spectral lines (Balmer).
- Photoelectric effect: threshold frequency, K_max = hf − φ, intensity
  vs frequency roles.
- Uncertainty principle sandbox: Gaussian packet Δx·Δp ≥ ħ/2 measured
  from the actual packet, slit-width version.

Shared: model cards, formula panel showing the exact equations computed,
fa/en RTL, keyboard, reduced motion, graphs/probes (Stage 19).

## 3. Honesty contract (non-negotiable)

- Three labels, used consistently everywhere: **Computed** (formula
  evaluated exactly, e.g. γ, E_n), **Sampled** (random draws from a true
  probability distribution, e.g. double-slit hits), **Schematic**
  (drawing that aids intuition, e.g. twin's rocket, orbital color phase).
  Each visual element's label is in its model card; marketing/README
  copy uses the same words. No "quantum simulation" claim for sampled
  or schematic content.
- Speed slider approaches c asymptotically (β = tanh-like mapping or
  γ-slider), never reaches or exceeds c; β ≥ 1 is unrepresentable in IR
  (schema rejects it), not merely clamped in UI.
- Length contraction/time dilation shown as frame-dependent measurement,
  with both frames' readouts visible; copy never says "time slows down
  for the traveler" without "as measured from the other frame."
- Orbitals: cloud density ∝ |ψ|²; no electron dot orbiting; phase shown
  by color only in Advanced with legend "phase, not charge/temperature."
- Double-slit: each dot is one detected particle sampled from the
  interference distribution; the wave is not drawn hitting the screen
  as a physical wave in particle mode; detector toggle changes the
  distribution (which-path → no fringes), explained without mysticism.

## 4. Non-goals

- No general relativity (no curved spacetime solver, no black-hole
  geodesics; a labeled "beyond this lab" card may point to Stage 16
  doc scope only if already planned — do not build it here).
- No QFT, entanglement simulation, Bell tests, or many-body states.
  (Entanglement *explainer card* is allowed only if it makes no
  interactive claim; default: omit.)
- No numerical Schrödinger PDE solver on a grid as a general tool;
  analytic eigenfunctions + two-state superposition only. If a wave
  packet is animated, its motion follows analytic group velocity.
- No faster-than-light anything, no time-travel framing.

## 5. Prerequisites

- Stages 00–09 done with evidence; renderer tiers, volumetric/point-cloud
  rendering path, graphs, i18n/RTL, screenshot mode, perf gates.
- Constants in typed config with CODATA values cited:
  c = 299792458 m/s (exact), h = 6.62607015e-34 J·s (exact),
  ħ = h/2π, e = 1.602176634e-19 C (exact), m_e = 9.1093837e-31 kg,
  a₀ = 5.2917721e-11 m, R_∞ energy 13.6057 eV.
- Seeded RNG for sampled content; determinism hash tests as before.

## 6. Architecture

- `sim/relativity/sr.ts` — pure functions: γ, dilation, contraction,
  velocity addition, Doppler, interval, momentum/energy. No state.
- `sim/quantum/wave.ts` — ψ_n box, double-slit intensity, tunneling T,
  hydrogen radial/angular functions, Gaussian packet moments.
- `sim/quantum/sample.ts` — inverse-CDF / rejection sampling from |ψ|²
  with seeded RNG; histogram accumulation in typed arrays.
- `labs/relativity/`, `labs/quantum/` — panels + scene; orbital cloud as
  instanced points/sprites with density from sampling |ψ|² (rejection
  sampling in worker, cached per (n,l,m) + tier).
- Minkowski diagram is a 2D canvas/SVG overlay panel synced to the 3D
  twin scene by one journey-phase parameter; both derive from the same
  analytic worldlines, never from each other's pixels.

## 7. Relativity — formulas and worked examples

- β = v/c, `γ = 1/√(1−β²)`. Δt = γΔτ (moving clock ticks slower as
  measured in lab frame), `L = L₀/γ` along motion only.
  Example: β = 0.80 → γ = 1.667. Ship clock 6.0 y ↔ lab 10.0 y;
  100 m ship measured 60 m in lab frame; transverse size unchanged
  (shown, a common misconception target).
- Light clock: transverse period `T = 2d/(c√(1−β²)) = γ·2d/c` derived
  on screen from Pythagoras; longitudinal clock gives the same γ only
  with length contraction — guided two-step discovery.
- Velocity addition: `u' = (u−v)/(1−uv/c²)`. Example: 0.50c ship fires
  0.50c probe forward → lab measures 0.80c, not 1.00c. Light (u = c)
  stays c in every frame — asserted in tests for β grid.
- Relativistic Doppler (approaching): `f' = f√((1+β)/(1−β))`.
  β = 0.60 → factor 2.0 (blue); receding 0.60 → 0.50 (red). Star color
  shift is schematic (real spectra shift lines, shown in Advanced as a
  spectrum strip with Balmer lines moved by the computed factor).
- Interval invariance: `Δs² = c²Δt² − Δx²` same in both frames, readout
  proves it during twin journey; light cone drawn on Minkowski diagram.
- Twin paradox: star 4.0 ly away (lab), β = 0.80 outbound/inbound,
  instant turnaround labeled idealization (finite-acceleration variant
  in Advanced integrates proper time along a smooth velocity profile).
  Lab elapsed 10.0 y; traveler proper time 6.0 y; asymmetry explained by
  frame change at turnaround, simultaneity lines sweeping on the diagram
  show the "jump" in what the traveler calls "now" on Earth. Both twins'
  views offered; no paradox left as magic.
- Momentum/energy: `p = γmv`, `E = γmc²`, `E² = (pc)² + (mc²)²`.
  Electron at β = 0.99: γ = 7.09, KE = (γ−1)×511 keV = 3.11 MeV.
  E = mc² scale: 1.0 g ↔ 9.0e13 J ≈ 21 kt TNT equivalent — presented as
  energy bookkeeping with a sober card, no weapon framing or instructions.
- Approach-c explorer: KE vs β log plot; β = 0.9/0.99/0.999 →
  γ = 2.29/7.09/22.4; energy cost diverges; slider maps linearly in γ
  (1→50) so control stays usable near c.

## 8. Quantum — formulas and worked examples

- Double-slit intensity (Fraunhofer, single-slit envelope optional):
  `I(θ) ∝ cos²(πd·sinθ/λ)·sinc²(πa·sinθ/λ)`, fringe spacing on screen
  `Δy = λL/d`. Example: λ = 500 nm, d = 0.25 mm, L = 1.0 m →
  Δy = 2.0 mm. Electron preset: 100 eV electron λ = h/√(2m_e·e·100)
  = 0.123 nm; d = 1 µm crystal-like preset labeled scale change.
  Hits sampled by inverse CDF on a precomputed grid (4096 bins, rebuilt
  on parameter change in worker); buildup rate configurable; histogram
  converges to I(y) — χ² agreement meter like Stage 09.
  Which-path detector on: distribution becomes sum of two single-slit
  envelopes (no cos² term); partial-information slider interpolates
  fringe visibility V with `V² + D² ≤ 1` shown in Advanced.
- Particle in a box: `ψ_n = √(2/L)·sin(nπx/L)`, `E_n = n²h²/(8mL²)`.
  Electron, L = 1.0 nm: E₁ = 0.376 eV, E₂ = 1.50 eV, E₃ = 3.38 eV.
  Nodes count = n−1 interior; |ψ|² never negative; superposition
  ψ = (ψ₁+ψ₂)/√2 sloshes with period `h/(E₂−E₁)` = 3.7 fs — time
  slowed by a stated factor, factor displayed.
- Tunneling: `T ≈ exp(−2κa)`, `κ = √(2m(V₀−E))/ħ` (exact rectangular
  formula in Advanced). Example: electron E = 1 eV, barrier V₀ = 2 eV,
  a = 0.50 nm: κ = 5.12e9 m⁻¹, T ≈ e^{−5.12} ≈ 0.60%. Doubling a to
  1.0 nm → T ≈ 3.6e-5: exponential sensitivity is the lesson; STM
  preset ties current ∝ T to tip distance.
- Hydrogen: `E_n = −13.6 eV/n²`; orbitals 1s, 2s, 2p, 3s, 3p, 3d
  (real forms) sampled from |ψ|²; radial probability `P(r) = r²|R|²`,
  1s peak at a₀ = 0.0529 nm, ⟨r⟩ = 1.5a₀ — both marked on the graph so
  "most probable" vs "average" is explicit. Balmer: Hα 3→2 =
  656.3 nm red, Hβ 4→2 = 486.1 nm; spectrum strip + photon energy
  `E = hc/λ` = 1.89 eV for Hα.
- Photoelectric: `K_max = hf − φ`, φ presets (Cs 2.1, Na 2.3, Zn 4.3 eV).
  Example: Zn, λ = 250 nm → hf = 4.96 eV, K_max = 0.66 eV, stopping
  potential 0.66 V; λ = 400 nm (3.10 eV) → no emission at any intensity
  (intensity slider raises count only above threshold). Classic
  predict-then-run setup for Stage 11.
- Uncertainty: Gaussian packet, measured Δx, Δp from sampled/analytic
  moments, product ≥ ħ/2 with equality for minimum packet; narrowing
  Δx slider widens momentum histogram live. Copy: a property of waves/
  states, not "clumsy measurement" — misconception card included.

## 9. Visual design

- Relativity scene: starfield with subtle aberration (schematic, labeled;
  star directions from relativistic aberration formula in Advanced),
  ship with clock face + digital proper-time readout, lab frame ghost
  ruler showing contraction, Doppler tint on approach/recede.
- Minkowski panel: axes ct/x, light cone, worldlines, simultaneity lines
  animated through turnaround; fa labels, math axes LTR.
- Quantum scene: dark lab bench, emitter, barrier with slits, detection
  screen accumulating glowing dots (instanced sprites, pooled, cap with
  fade-to-histogram), probability curve ghost overlay toggle.
- Orbital: volumetric-feel point cloud (additive sprites, depth-sorted
  approximation), nucleus marker with scale disclaimer, slice-plane
  cross-section showing |ψ|² heatmap; rotate/zoom; density legend.
- Canvas ≥ 80%, floating panels, beginner defaults: one slider + one
  readout per experiment; Advanced reveals formulas, frames, phase.
  Reduced motion: journey/buildup become steppable, no auto camera moves.
  Photosensitivity: no strobing; dot buildup rate capped.

## 10. Performance budgets (gates)

- Analytic formulas negligible; sampling: double-slit 10⁴ hits ≤ 5 ms
  in worker; orbital cloud generation ≤ 50 ms on selection change
  (cached), points Potato 8k / Medium 30k / High 80k, one draw call.
- Detection dots pooled instanced sprites, cap 20k visible then histogram
  only; Minkowski overlay redraw ≤ 1 ms; 60 fps Medium, 30 fps Potato.
- No per-frame allocations; tier cuts cloud/dot counts before accuracy.
  Perf regression > 10% on benchmark scenes fails CI.

## 11. Model cards (required text pattern, fa/en)

Every experiment ships: Shows (computed/sampled/schematic list) /
Does not show / Key formula (the one actually evaluated) / Scale
changes (time slowed ×N, sizes not to scale) / Try this. Example —
double-slit: "Shows: where single particles land, sampled from the
quantum probability pattern. Does not show: a particle traveling through
both slits as a tiny ball, or the wave collapsing. Formula: I ∝ cos²(πdy/λL)."
Cards are content files, schema-validated, screenshot-reviewed.

## 12. Experiment catalog (hand-authored)

Relativity: (1) Light clock ticks, (2) Ship length both frames,
(3) Probe launch velocity addition, (4) Twin journey + diagram,
(5) Doppler spectrum, (6) Energy cost of speed.
Quantum: (7) Double-slit buildup, (8) Detector kills fringes,
(9) Box levels & nodes, (10) Tunneling & STM, (11) Orbital shapes,
(12) Balmer lines, (13) Photoelectric threshold, (14) Uncertainty squeeze.
Each: goal, setup, expected observation with numbers, law, limits,
3 hints, solution, screenshot. Counts come from files, never hand-typed.

## 13. Numeric tests

- γ grid β ∈ {0, 0.1, …, 0.999}: analytic 1e-12 relative; β ≥ 1 and
  NaN rejected by IR schema; velocity addition keeps |u'| < c and
  u = c invariant; interval invariance random events both frames 1e-9.
- Twin: lab 10.0 y / traveler 6.0 y exact for §7 parameters; smooth-
  turnaround proper-time integral converges under step halving.
- Doppler factors §7 exact; spectrum line positions scaled exactly.
- Double-slit: seeded 200k hits histogram vs I(y) χ² bound; fringe
  spacing from peak-finding within 1% of λL/d; detector-on visibility
  ≈ 0 within statistical bound; V²+D² ≤ 1 sweep.
- Box: E_n §8 exact; ψ normalization ∫|ψ|² = 1 numeric 1e-6; node
  positions exact; superposition period within 0.1%.
- Tunneling: T examples §8 within 1% (approx) and exact-formula check
  in Advanced path; monotonic in a and V₀−E.
- Hydrogen: E_n, Balmer wavelengths within 0.1 nm; sampled cloud radial
  histogram peak near a₀ (1s) within bin tolerance, ⟨r⟩ within 2% at
  fixed seed/N; angular nodes for 2p/3d present (density ≈ 0 in nodal
  plane within sampling bound).
- Photoelectric/uncertainty: threshold behavior exact; ΔxΔp ≥ ħ/2 for
  all slider positions, equality at minimum packet within 1%.
- Determinism hash for sampled scenes; E2E keyboard-only twin + slit
  experiments; fa RTL/en screenshots Potato/Medium/High.

## 14. Accessibility and i18n

- Sliders have numeric fields + keyboard steps; β readout also as
  "80% of light speed" plain text fa/en. Screen reader: journey summary
  ("traveler aged 6 years, Earth twin 10"), histogram data table,
  orbital shape description ("2p: two lobes along z, node at nucleus").
- Color never sole carrier: Doppler also numeric factor + line positions;
  orbital phase color optional and legended. Glossary: frame, proper
  time, probability, wavefunction, photon — one plain line each.
- Missing translation fails CI; UI scale 80–150%; focus visible.

## 15. Edge cases and probable bugs

- β slider at max (γ = 50): contraction 2% of L₀, ship still renderable
  (min visual thickness with "not to scale" note); readouts finite.
- Turnaround instant: simultaneity sweep must not imply Earth clock
  physically jumps; copy + diagram annotation guard this.
- Slit params extreme (d ≤ λ): no first-order fringe exists; UI explains
  instead of drawing fake fringes; envelope-only pattern correct.
- Sampling grid stale after param change: rebuild token invalidates old
  hits optionally (keep-with-label vs clear — user choice, default clear
  with undo). Dot cap reached: histogram continues, dots fade, count true.
- Orbital (n,l,m) invalid combos unrepresentable in picker; cloud cache
  key includes tier; context loss restores from IR + seed.
- Time-scale factors: every slowed/sped animation displays its factor;
  pausing freezes proper-time integration exactly (no drift).

## 16. Risks

- Mysticism creep in copy ("observer creates reality") → copy review
  checklist against §3 labels; every claim traceable to a formula here.
- Learners leave thinking contraction is optical illusion → both-frames
  measurement activity + "real measurement, frame-dependent" card.
- Point-cloud orbitals read as solid blobs → slice view, density legend,
  "90% probability surface" toggle labeled as convention.
- Scope creep into GR/QFT → non-goals §4 enforced in review.

## 17. Done and evidence

All §2 working in-app with §3 labels and §11 cards on every screen;
§13 suites green locally + CI; screenshots fa/en × tiers (light clock,
twin + diagram, slit buildup, orbital) reviewed; budgets §10 green;
`PROGRESS.md` with commit, CI run, test counts, screenshots, budgets.
Commit and push at stage end; report blockers honestly.

## Appendix A — Minkowski diagram specification

- Axes: x horizontal, ct vertical, equal scales so light cone is at
  45°. Gridlines of constant x′ and ct′ for the selected frame,
  toggleable; axes of S′ tilted by α = atan(β) toward the light cone,
  calibration hyperbolas (c²t²−x² = const) optional in Advanced to
  show why S′ unit lengths look stretched on paper.
- Worldlines: Earth (vertical), star (vertical at x = 4 ly), traveler
  (two segments, kink at turnaround; smooth variant curved).
  Simultaneity line through traveler's current event, rotating at
  turnaround; Earth-clock reading at its intersection displayed.
- Interaction: scrub journey phase; click an event to read (t, x) in
  both frames + interval; β slider redraws geometry live (Computed).
  Diagram is an overlay panel, never covering > 40% of canvas, fa
  labels with LTR math axes, keyboard-scrubbable, data table export.
- Tests: event transform round-trip S→S′→S identity 1e-12; simultaneity
  intersection Earth times 1.8 y / 8.2 y at turnaround for §7 scenario
  within 0.01 y; light-cone slope exact at all zoom levels.

## Appendix B — Orbital rendering specification

- Sampling: rejection sampling from |ψ|² in worker; bounding radius
  per orbital from radial CDF 99.9% quantile (computed, table in code
  tests: 1s ≈ 6.6a₀, 3d ≈ 21a₀); seed fixed per orbital so screenshots
  are deterministic; cache key (n,l,m,tier,seed).
- Points: additive sprites, size attenuation, opacity ∝ local density
  estimate; depth sorting approximated by render order buckets —
  artifact disclosed in dev notes, visually reviewed per tier.
  Potato: 8k points, no slice heatmap; Medium: 30k + slice;
  High: 80k + slice + 90% surface mesh (marching cubes on |ψ|² grid).
- Slice plane: draggable through nucleus, heatmap texture from analytic
  |ψ|² on the plane (Computed), colorblind-safe ramp, numeric probe.
- Radial graph P(r) beside cloud with a₀ marker, peak and ⟨r⟩ marked;
  sampled histogram overlay toggle proves cloud = distribution.
- Tests: sampled ⟨r⟩ and node-plane density bounds (Stage 10 §13);
  generation ≤ 50 ms Medium on CI; cache hit on revisit < 5 ms.

## Appendix C — Copy review checklist (relativity/quantum)

Every string in this lab passes review against these rules:
1. No "time slows down" without "as measured from … frame".
2. No "mass increases with speed"; use γ, p, E language.
3. No "observer/consciousness creates reality"; detector = physical
   interaction that changes the distribution.
4. No "particle is in two places at once" as literal claim; use
   amplitude/probability language with the model card.
5. No "quantum leap" meaning big jump; no "relativity says everything
   is relative" — invariants (c, interval, proper time) are the point.
6. Every schematic visual named schematic in its card; every sampled
   visual states what distribution it samples.
7. fa translation reviewed by physics-literate reader; glossary terms
   (§14) used consistently, no improvised synonyms for defined terms.
Checklist is a PR template section for this stage; reviewer initials
recorded in PROGRESS.md evidence.
