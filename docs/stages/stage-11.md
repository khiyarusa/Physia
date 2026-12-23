# Stage 11 — Missions and Curriculum

> Read first: `AGENTS.md`, `docs/00-vision.md`, `docs/02-ux-ui.md`,
> `docs/15-thermodynamics.md`, `docs/16-relativity-quantum.md`,
> `docs/18-missions-learning.md`, `docs/20-content-authoring.md`,
> `docs/deep/06-relativity-quantum-missions.md`,
> `docs/21-i18n-accessibility.md`, `docs/22-testing-qa.md`.
> This stage only. Thinking level: High. Done only with pushed commit +
> green CI + `PROGRESS.md` evidence. No stubs, no inflated mission counts:
> counts come from content files by script, or they do not appear.

## 1. Goal

Physia becomes a teacher, not just a toy. A zero-knowledge learner opens
the app, taps Learn, and is inside a first mission in under a minute:
a story hook, one clear goal checked live by the real simulation, hints
that help without spoiling, a predict-then-run question at the moment of
curiosity, and stars that reward elegance — then a path that carries
them from "make the lamp light" to Carnot's bound without ever facing a
wall of menus. Teachers get curriculum paths mapped to school/university
topics; progress persists locally, offline, with no account.

## 2. Scope

- Mission engine: declarative mission definitions (data, not code),
  live goal checking against simulation snapshots, multi-step goals,
  constraints (parts budget, forbidden parts, target ranges).
- Hint system: 3 levels per step (nudge → strategy → near-solution),
  solution replay (animated ghost of a reference solution), "show me"
  that never locks the learner out of stars permanently (§7).
- Predict-then-run quizzes embedded in missions and labs: prediction
  locked before running, immediate visual feedback, explanation after.
- Curriculum paths: School, University Intro, Curious Adult; ordered
  mission graph with prerequisites, recommended-next, free exploration
  always allowed (paths guide, never gate the sandbox/labs).
- Progress: stars, completion, attempts, hints used, best elegance
  metrics; local persistence, export/import, reset with confirmation.
- Mission authoring format + validation CLI/CI checks + authoring guide
  so new missions are content files reviewed like code.
- Seed curriculum: missions covering Stages 04–10 labs (mechanics,
  gravity/orbits, fluids, waves/optics, electricity, thermodynamics,
  relativity/quantum), each citing its law and a real-world example.
- fa/en full text for every mission; RTL mission UI; accessibility.

## 3. Non-goals

- No accounts, cloud sync, leaderboards, social features, telemetry.
  Progress is a local file the user owns (export/import only).
- No AI tutor/chat inside the finished tool; hints are authored data.
- No procedural/auto-generated missions presented as hand-authored;
  generated variants (parameter randomization) are labeled as variants
  of a named authored mission.
- No grading/LMS integration, no certificates, no paywall mechanics.
- No new physics: missions consume lab state from Stages 04–10; a
  mission needing new physics is blocked until that lab stage exists.

## 4. Prerequisites

- Stages 00–10 done with evidence; every lab exposes checkable state:
  immutable snapshots, named quantities with SI units, scene IR,
  deterministic mode, event log (fuse blown, orbit achieved, …).
- Content pipeline (docs/20): versioned JSON + markdown fa/en, schema
  validation in CI, counts by script.
- Persistence layer with backup rotation and migrations (Stage 02/03).

## 5. Mission definition format (data model)

```ts
interface Mission {
  id: string;                    // 'elec-03-divider-surprise'
  version: number;
  lab: LabId;
  title: Localized;              // {fa, en} — both required, CI-checked
  hook: Localized;               // 1–2 sentence story, plain language
  law: Localized;                // concept + real-world example
  modelCardRef: string;          // honesty card from the lab stage
  setup: SceneIR;                // starting scene, schema-validated
  steps: MissionStep[];
  constraints?: Constraint[];
  elegance?: EleganceMetric[];   // parts used, time, energy, hints
  predict?: PredictQuestion[];   // placed before named steps
  prerequisites: string[];       // mission ids
  difficulty: 1|2|3|4|5;
  estimatedMinutes: number;
  curriculumTags: string[];      // 'school:grade10:circuits' etc.
}
interface MissionStep {
  id: string;
  goalText: Localized;           // what to achieve, plain words
  check: CheckExpr;              // declarative, see §6
  hints: [Localized, Localized, Localized];  // nudge/strategy/near-solution
  onComplete: Localized;         // what just happened, why it matters
}
```

- All text externalized; a mission missing fa or en fails CI. Numbers in
  text use locale formatting at render; physics values in checks are SI.
- Setup IR must load in the current lab version; migration test loads
  every mission setup on every CI run (no bit-rotted content).

## 6. Goal checking (the engine core)

- `CheckExpr` is a small declarative language, never eval'd code:
  comparisons over named quantities (`circuit.ledCurrent > 0.010`),
  ranges with tolerance, sustained conditions (`holdsFor: 2s`),
  event occurrence (`event: fuseBlown`), counts (`components.resistor
  <= 3`), graph features (`pvLoopArea > 400`), and `all/any/not`
  composition. Parser + evaluator are pure, unit-tested, worker-safe.
- Checks run on simulation snapshots at sim rate, debounced to state
  changes; a goal completes only when its condition holds for the
  stated sustain time (prevents flicker-through completions, e.g. a
  pendulum swinging through the target zone).
- Tolerance is authored per check with a reason; defaults: relative
  5% for measured quantities, exact for counts/events. Checks must be
  *achievable*: CI runs each mission's reference solution (§8) and
  asserts every step check passes — an impossible mission fails build.
- Anti-cheese: constraints are checks too (parts budget, "battery
  voltage unchanged"); deleting the goal object, exploiting NaN, or
  pausing physics cannot complete a step (checks require running sim
  unless the step is explicitly a build step).
- Live feedback: goal chip shows progress toward target when the check
  is a numeric range ("LED current 4 mA — need at least 10 mA"), computed
  from the same snapshot; never a fake progress bar.

## 7. Hints, stars, and dignity

- Hint levels: 1) observation nudge ("Watch what happens to the lamp
  when…"), 2) strategy ("Two paths share the current…"), 3) concrete
  step ("Connect the second lamp across the first, not after it").
  Hints are authored per step; generic filler hints fail content review.
- Stars: 1 = completed, 2 = completed within elegance target (parts or
  time or hints ≤ 1), 3 = elegance target beaten with no level-3 hint.
  Using "show solution" caps that attempt at 1 star but a replay can
  earn full stars — learning is never permanently punished.
- No timers by default, no fail state, no lives; "stuck" detection
  (no progress + repeated resets) gently offers hint level 1, dismissible,
  at most once per step. Reduced-motion and anxiety-friendly: no
  countdowns, no red failure screens; wrong predictions get curiosity
  copy ("Interesting — nature chose the other one. Here's why.").
- Solution replay: reference solution IR animates as a ghost build the
  learner can pause/scrub, then "try it myself" restores their scene
  (their work is never destroyed by viewing a solution).

## 8. Reference solutions and content QA

- Every mission ships a reference solution: final IR + optional action
  script (deterministic inputs) that CI replays headlessly to prove all
  checks pass within elegance targets for 2 stars (3-star target proven
  achievable by the author's recorded best or set from solution metrics).
- Authoring checklist per mission (docs/20 extended): hook, goal,
  expected observation with numbers, law, limits/model card, hints,
  predict question, solution, screenshot fa+en, accessibility text.
- Physics review: numbers in mission text checked against analytic
  values in tests where formulas exist (e.g. divider mission's 3.33 V).
- Curriculum graph validation: no cycles, prerequisites exist, every
  mission reachable from a path start, difficulty non-decreasing along
  each path's main line (branches may vary), tags from controlled list.

## 9. Curriculum paths (seed content)

Paths are ordered views over the mission graph, not separate content:
- **School** (grades ~7–12 topics): motion & forces, energy, circuits,
  heat, waves/light, Earth & space — mapped to common curriculum topic
  names in fa/en, no claim of official endorsement.
- **University Intro**: mechanics with vectors/energy methods, orbits,
  fluids, oscillations/optics, E&M, thermodynamics cycles, relativity,
  quantum intro — quantitative predict questions with numeric answers.
- **Curious Adult**: story-first ordering, minimal math, same missions
  where suitable plus wonder-focused ones (twin paradox, entropy).

Seed mission list (minimum viable curriculum, all hand-authored;
expand only with the same QA, counts reported from files):
Mechanics: (1) First push — friction, (2) Ramp & energy,
(3) Pendulum period vs length/mass, (4) Collision momentum.
Gravity: (5) Orbit the planet, (6) Escape velocity, (7) Binary stars.
Fluids: (8) Float or sink, (9) Pressure with depth.
Waves/optics: (10) Ripple interference, (11) Lens image hunt,
(12) Prism spectrum.
Electricity: (13) First light, (14) Series vs parallel,
(15) Divider surprise, (16) Fuse & short circuit, (17) Motor spin-up,
(18) Induction & Lenz.
Thermodynamics: (19) Squeeze the gas, (20) Adiabatic temperature,
(21) Carnot bound challenge, (22) Ice-to-steam audit.
Relativity/quantum: (23) Light clock, (24) Twin journey,
(25) Double-slit buildup, (26) Photoelectric threshold,
(27) Orbital shapes.
Each mission: 2–5 steps, 1 predict question minimum in at least half,
estimated 3–10 minutes. First mission completable unaided < 5 minutes
by a zero-knowledge beginner (usability scenario test, §13).

## 10. Predict-then-run

- Question types: multiple choice (3–4 options, one correct, distractors
  are named misconceptions), numeric estimate with tolerance bands
  ("about double / about half / same" qualitative bands for beginners),
  direction/sign prediction. Prediction locks, then Run enables;
  result animates, correct/incorrect shown with the measured value and
  a two-sentence explanation; misconception-specific feedback keyed to
  the chosen distractor.
- Predictions are recorded in progress (for the learner's own review
  screen "things that surprised me"), never used to block progress.
- Example (photoelectric): "Double the brightness, same color — electrons
  come out faster / more of them / no change?" Correct: more, same
  max energy. Example (divider): predict V_out before loading it.

## 11. Progress and persistence

```ts
interface Progress {
  version: number;
  missions: Record<string, {
    stars: 0|1|2|3; attempts: number; hintsUsed: number;
    bestMetrics: Record<string, number>;
    predictions: Record<string, {choice: string; correct: boolean}>;
    completedAt?: string;        // ISO, local clock
  }>;
  paths: Record<string, {currentMissionId?: string}>;
  settings: {locale: 'fa'|'en'; reducedMotion: boolean};
}
```

- Stored locally (Tauri FS / IndexedDB web), autosave on step completion
  and on pause, backup rotation, migration on version bump, corrupt-file
  fallback to last good backup with clear message (shell contract).
- Mid-mission restart: scene IR + step index + hints used restored
  exactly (hash-checked test); quitting a mission keeps partial state
  resumable from the path screen ("Continue where you left off").
- Export/import progress as a JSON file; import validates schema and
  merges by max stars per mission, never silently overwriting better
  progress; reset requires typed confirmation in fa/en.
- No telemetry: progress never leaves the device unless user exports.

## 12. UI and graphics

- Learn home: ≤ 3 big choices preserved (Play / Learn / Build); Learn
  opens path cards (3 paths) with progress rings, then a mission map:
  winding path of nodes (completed = filled star, current = pulsing,
  locked-by-prerequisite = dimmed but tappable to preview; labs/sandbox
  never locked). Canvas-first: entering a mission is the lab itself
  with a floating goal card top-center, hint button, predict card modal
  at its moment, completion celebration (confetti-lite, reduced-motion
  safe, photosensitivity capped) + stars + "what you learned" card.
- Goal card: current step text, live numeric progress (§6), steps dots;
  collapsible to a chip so canvas stays ≥ 80%. Hint drawer slides over
  canvas; solution ghost renders translucent in-scene.
- RTL: map path direction mirrors, cards mirror, star/progress semantics
  unchanged; mission text fa/en with glossary links for physics terms.
- Keyboard: full mission completion keyboard-only (lab keyboard modes
  from earlier stages + mission UI focus order); screen reader announces
  step completion, hint text, prediction result; goal progress readable
  on demand. UI scale 80–150%.

## 13. Performance budgets (gates)

- Check evaluation ≤ 0.1 ms per snapshot for ≤ 20 active checks;
  mission load (IR + assets) ≤ 300 ms from local storage; path map
  60 fps with 100+ nodes (instanced/culled); progress save ≤ 10 ms
  async, never blocking sim. Content bundle: mission JSON lazy-loaded
  per lab; total seed curriculum ≤ 2 MB compressed (screenshots excluded).
- 60 fps Medium / 30 fps Potato in-mission (lab budgets already gate);
  perf regression > 10% on benchmark scenes fails CI.

## 14. Tests

- Engine unit: CheckExpr parser/evaluator (comparisons, ranges, sustain,
  events, composition, malformed expressions rejected with file/line),
  star logic, hint capping, progress merge/migration, path graph
  validation (cycle/orphan detection on synthetic bad graphs).
- Content CI: every mission schema-valid fa+en, setup IR loads, reference
  solution replay passes all steps + 2-star metrics, predict questions
  have exactly one correct option + misconception feedback for each
  distractor, model card reference resolves, screenshot exists fa+en.
- Determinism: solution replay hash stable; mid-mission save/restore
  hash; progress export→import round-trip identity.
- E2E: zero-knowledge scenario — fresh profile, Learn → first mission →
  complete with at most hint level 1, scripted via keyboard only;
  predict-lock flow (cannot run before predicting, can after);
  stuck-hint offer appears once, dismissible.
- Visual: mission map, goal card, predict card, completion — fa RTL +
  en, Potato/Medium/High screenshots reviewed.

## 15. Edge cases and probable bugs

- Learner solves a later step early (builds whole circuit at once):
  steps auto-advance through already-satisfied checks with their
  onComplete texts queued, never forcing teardown.
- Check quantity unavailable (component deleted): goal chip shows
  "add the LED back" guidance from authored missing-entity text,
  check evaluates false, no crash, no NaN comparisons (NaN = false +
  diagnostic).
- Parameter randomization variants: seed stored in progress; variant
  targets recomputed from formulas, reference-solution proof runs over
  the variant parameter range endpoints in CI.
- Locale switch mid-mission: text swaps, state untouched, RTL flips.
- Clock changes / completedAt in future: display-only, never logic.
- Huge progress file / hand-edited import: schema + size caps, reject
  with human message, keep existing progress untouched.

## 16. Risks

- Mission quality variance → authoring checklist + reference-solution CI
  + physics-number tests; fewer, better missions over inflated counts.
- Check language growing into a programming language → freeze grammar
  at §6; new quantity exposure is a lab-stage change, reviewed.
- Learners gaming stars vs learning → elegance metrics reward physics
  insight (few parts, target hit precisely), hints never shame.
- Curriculum claims overreach → topic mapping labeled as alignment aid,
  no official endorsement language in UI/README.

## 17. Done and evidence

Engine + paths + seed curriculum (§9) working in-app; every mission
passes content CI incl. solution replay; §14 green locally + CI;
screenshots fa/en × tiers reviewed; budgets §13 green; `PROGRESS.md`
with commit, CI run, test counts, mission count from script, screenshots.
Commit and push at stage end; report blockers honestly.

## Appendix A — CheckExpr grammar (frozen for this stage)

```
expr      := orExpr
orExpr    := andExpr ("or" andExpr)*
andExpr   := notExpr ("and" notExpr)*
notExpr   := "not" notExpr | atom
atom      := "(" expr ")" | comparison | event | count | holds
comparison:= quantity ("<"|"<="|">"|">="|"=="|"!=") number [unit]
           | quantity "in" "[" number "," number "]" [unit]
event     := "event" ":" identifier ["count" ">=" integer]
count     := "count" "(" componentKind ")" comparisonOp integer
holds     := "holds" "(" expr "," duration ")"   // e.g. holds(..., 2s)
quantity  := identifier ("." identifier)+        // lab-exposed names
```

- Quantities are a registry per lab (name, unit, description fa/en);
  a mission referencing an unregistered quantity fails CI. Units in
  expressions are converted to SI at parse; unit mismatch (volts vs
  amperes) is a parse error with file/line, never a silent false.
- Evaluation is pure over a snapshot + event log + sustain timers;
  sustain timers reset when inner expr goes false; pause freezes
  timers (sim time, not wall time).
- Examples: `circuit.led.current > 10mA`,
  `holds(gas.temperature in [390K, 410K], 2s)`,
  `count(resistor) <= 3 and event:fuseBlown count >= 1`,
  `orbit.eccentricity < 0.1 and holds(orbit.periods >= 1, 0s)`.
- Grammar changes require deep-doc amendment + parser tests; missions
  must never need eval, scripting, or hidden state to be checkable.

## Appendix B — Seed mission detail (first three, pattern for all)

**elec-01 First Light** (difficulty 1, ~3 min): setup battery + LED +
wires unconnected on bench. Steps: (1) connect a complete loop
(check: led.current > 1mA), (2) make it brighter without exceeding
20 mA (check: current in [10mA, 20mA] — resistor choice or voltage),
predict before step 2: "adding a second LED in series: brighter,
dimmer, or same?" Elegance: ≤ 4 components. Law: closed loop, current
through; real world: flashlight.
**thermo-01 Squeeze the Gas** (difficulty 2, ~5 min): gas box, piston,
thermostat on. Steps: (1) halve the volume, observe P (check:
V ratio in [0.45, 0.55] and P ratio > 1.8), predict P change first;
(2) restore V, heat to double T at locked V (check T, P ratios).
Law: Boyle + Gay-Lussac; real world: bicycle pump, sealed bottle in sun.
**quantum-01 Double-Slit Buildup** (difficulty 3, ~6 min): emitter,
slits, screen, detector off. Steps: (1) predict pattern for single
particles (fringes / two bands / uniform), (2) accumulate 2000 hits
(check: hits >= 2000 and visibility > 0.5), (3) turn detector on,
accumulate 2000 more (check: visibility < 0.1). Law: probability
distribution; real world: electron diffraction in microscopes.
All other seed missions (§9) follow this template at the same depth;
a mission file thinner than this pattern fails content review.

## Appendix C — Authoring workflow

1. Copy template mission; write fa+en text, setup IR, checks, hints,
   predict question, reference solution, screenshot.
2. Run content validator locally (schema, quantities, graph, counts).
3. Replay reference solution headlessly; fix checks until solution
   passes and a deliberately wrong attempt fails each step.
4. Physics-number review against deep-doc oracles; copy review
   (plain language, misconception feedback, no endorsement claims).
5. Screenshot fa RTL + en at Medium; accessibility text written.
6. PR with checklist; counts regenerated by script, never hand-edited.
