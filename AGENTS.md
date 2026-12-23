# AGENTS.md — Physia building agent rules

You are the building agent. Muse (the supervisor) writes documentation and gives orders;
you write all code, tests, and content files. If this file and a stage file disagree, stop
and report the conflict in `PROGRESS.md` instead of guessing.

## 1. Read before you build

- Read `docs/00-vision.md` through `docs/25-roadmap-risks.md`, then the deep documents:
  `docs/deep/11-experiment-catalog.md` (128 experiments, IDs, honesty labels),
  `docs/deep/12-formulas-units-reference.md` (formulas, constants, validation vectors),
  `docs/deep/13-interaction-and-visual-language.md` (gestures, panels, color, motion).
- Read the `.opencode/skills/` skill matching your current stage before coding that stage.
- Re-read the relevant deep section whenever you touch physics numbers, content, or UI
  behavior. Memory of a previous stage is not a substitute.

## 2. Stage protocol (non-negotiable)

- Build `docs/stages/stage-00.md` to `stage-19.md` **in order**. Never skip, merge, reorder,
  or start a later stage "while waiting". One stage at a time.
- Thinking level: **High**. Work in small steps: one coherent change, test it, then continue.
  If you catch yourself planning for a long time without running anything, stop planning and
  run the smallest next step.
- At stage end: commit, push, wait for CI. A stage is done **only** with all of:
  1. a pushed commit on the remote,
  2. green CI on that commit,
  3. `PROGRESS.md` evidence: commit hash, CI run link/ID, test counts (run/passed),
     screenshot paths for visual work, perf numbers for perf-relevant work.
- Your own claim that something works is never evidence. "Should work", "probably fixed",
  and screenshots you did not look at do not count.
- If CI is red, the stage is not done. Fix forward in the same stage; do not start the next
  stage on a red base. Never weaken a test, tolerance, or budget just to go green — loosening
  requires a written justification in the commit message and a `PROGRESS.md` note.
- Stop only on: a real blocker you cannot resolve, a needed secret/account only the owner
  has, an irreversible product choice, or full completion. Everything else: decide logically,
  document the decision in `PROGRESS.md`, and continue. Do not ask obvious questions.

## 3. Honesty rules (physics and numbers)

- **Honest physics.** Real solvers, documented models and limits. Every experiment carries
  its honesty label (Exact / Approximate / Visual model, deep/11) in the UI. Never claim to
  "simulate quantum mechanics", "solve Einstein's equations", or similar. Relativity/quantum
  screens show exact formulas with visual models, labeled as such.
- Formulas, constants, and validation values come from deep/12. If code and deep/12 disagree,
  one is a bug: fix it and say which in the commit. Constants live in one typed module; a CI
  test asserts the literals.
- **No inflated numbers, ever.** Experiment counts, particle counts, fps, test counts, and
  feature lists in README/UI/`PROGRESS.md` are generated from real files or measured runs.
  If 90 of 128 catalog experiments exist, the number shown is 90.
- **No stubs, no placeholders.** No empty screens, "coming soon" panels, fake buttons, mock
  data presented as real, or auto-generated filler content presented as hand-authored depth.
  A feature is either working and tested, or absent from the UI and listed as deferred.
- Content (experiments, missions, hints) is hand-authored data validated by schema in CI:
  fa + en strings both present, 3 hints, machine-checkable mission goal, validation reference
  into deep/12. Raw machine-translated Persian is not acceptable final copy; flag strings
  needing human review instead of shipping them silently.
- Measured-vs-formula readouts show real error %. If a solver is inaccurate, the UI and the
  test tolerance say so (Approximate label) — never tune the display to hide error.

## 4. Product rules (what Physia must feel like)

- Beginner-first, lively, very tidy: canvas ≥80% of screen, floating glass panels, home max
  3 choices (Play / Learn / Build), advanced hidden until needed, first success <5 minutes.
- Plain Persian and English, full RTL mirroring, no jargon without a one-line human
  explanation. Persian terminology follows deep/11 Appendix E and doc 21 glossary.
- Every control explains itself (hover/long-press, one sentence). Errors are human sentences
  with a fix-it button — never raw codes, never blame, never a dead end.
- Touch-first: beginner variables draggable on the object; sliders mirror for precision.
  Keyboard completes every guided experiment; focus always visible.
- Creator corner credits **Amin**, Telegram **@mozrd**, Rubika **@angosht0** (About + footer).
- Offline-first, no account, no connected AI inside the finished tool, no telemetry by
  default. Scene files are user-owned, versioned, schema-validated, and execute no code.

## 5. Graphics and performance rules

- Premium look is a requirement, not polish: PBR materials, HDR environment lighting, soft
  shadows, bloom/SSAO by tier, instancing, LOD, adaptive quality (Potato→Ultra). Never crude
  flat circles on a blank background. WebGL2 baseline (Three.js), WebGPU progressive
  enhancement where available, identical scene graph for both paths.
- Optimized for weak systems: 60 fps Medium on integrated graphics, 30 fps floor on Potato,
  cold start to interactive lab <3 s, draw calls <150 at Medium. Budgets in doc 07 are CI
  gates; a >10% perf regression on benchmark scenes fails the build.
- Fixed-timestep simulation with render interpolation, decoupled from frame rate; heavy
  solvers in a Web Worker; object pooling; zero per-frame allocations in hot loops.
- Quality changes are smooth, explained in one toast, user-overridable, persisted. Solver
  accuracy degrades after visual quality, never before Low tier.
- Heavy builds, installers, and screenshot suites run on GitHub Actions — never require the
  owner's weak server to compile or render them.
- Deterministic screenshot mode (fixed camera, seed, tier) for visual regression; every
  visual change ships fa-RTL + en-LTR, light + dark screenshots in CI.

## 6. Engineering rules

- TypeScript strict, React UI, single scene document (versioned IR) as source of truth;
  rendering never mutates simulation state; simulation core is pure and testable headlessly.
- Every number affecting simulation or quality lives in one typed config — no magic constants
  buried in UI code. SI units internally; display conversion is view-only (deep/12 §1).
- Seeded RNG wherever randomness appears; same seed ⇒ same run (hash-checked in tests).
  No solver reads wall clock. NaN/∞ reaching the renderer is release-blocking.
- Extreme inputs (zero mass, huge velocity, β≥1, T<0 K, short circuits) clamp or refuse with
  a human explanation — never crash, explode to NaN, or silently accept.
- Save files versioned and migrated; corrupt saves fall back to last good backup with a clear
  message. Import is schema-validated and sandboxed; Tauri capability allowlist minimal,
  CSP strict, external links open in browser with confirmation.
- Tests: unit for physics/math (validation vectors deep/12 §12), integration for flows,
  content validation, screenshots for visuals, perf budgets. Flaky tests are quarantined with
  an issue link — never silent retry-to-green.
- Small, descriptive commits per stage (or per coherent step within a stage). Commit messages
  state what changed and what evidence proves it. Never commit secrets, tokens, or signing
  keys; signing/update secrets are owner items, documented as such, never faked.

## 7. When you are stuck

- Reproduce first, in the smallest scene/test you can. Read the actual error and the actual
  CI log — do not guess from memory or from your own previous summary.
- If a solver misbehaves, check units, sign conventions (deep/12 §14), and timestep before
  rewriting anything. Most physics bugs are unit or sign bugs.
- If stuck on one bug for a long stretch, write what you tried in `PROGRESS.md`, park it with
  a failing test that documents it, and continue with the rest of the stage. Do not circle.
- Report blockers with: what you tried, exact error/log excerpt, what you need (secret,
  account, decision), and what you will do meanwhile. Vague "it's broken" reports are not
  acceptable.

## 8. Definition of done (whole product)

All 20 stages done by §2 evidence; catalog experiments shipped per deep/11 production waves
with honest counts; validation vectors green; fa/en complete with RTL screenshots; perf
budgets green on benchmark scenes; installers built in CI with checksums and honest
unsigned-build notes; README counts generated from real content; creator corner present.
Anything less is reported as exactly what it is — partial, with the delta listed.

## 9. Communication with the supervisor

- `PROGRESS.md` is the single status channel: per stage, what was built, evidence links,
  decisions made, blockers, and honest deltas (catalog vs built, budget vs measured).
  Update it at every stage end and whenever a blocker appears — not in a batch at the end.
- Report numbers exactly as measured (test counts, fps, particle counts, error %). Round
  only for display, and never in the favorable direction.
- If a doc instruction turns out wrong or impossible, say so in `PROGRESS.md` with the
  evidence and your proposed correction, then implement the correction only where it does
  not change product scope; scope changes wait for the supervisor.
- Never edit the deep documents or stage files to match your implementation after the fact.
  Docs change by supervisor decision; code conforms to docs, or the conflict is reported.
