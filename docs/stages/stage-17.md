# Stage 17 — Bug Sweep & Usability Hardening

> Base docs: `docs/22-testing-qa.md`, `docs/02-ux-ui.md`,
> `docs/08-physics-engine.md`, `docs/09-simulation-core.md`,
> `docs/24-security-privacy.md`, `docs/07-performance.md`, plus deep docs
> `docs/deep/09-i18n-accessibility-qa.md` and
> `docs/deep/10-release-security-content.md`.
> `AGENTS.md` rules apply: High thinking, small steps, this stage only;
> done = pushed commit + green CI + `PROGRESS.md` evidence. No new
> features disguised as fixes; no stubbing a bug away; budgets are gates.

## 1. Goal

Hunt down and fix everything that makes a beginner stuck, confused, or
lose work — before content completion (18) and release (19) freeze the
surface. This stage proves, with tests, that Physia survives hostile
inputs, corrupt files, dead GPUs, spam-clicking, extreme physics
parameters, and its own save format's past versions — and that every
failure speaks human fa/en with a fix-it path. Exit bar: zero known
critical/major bugs, fuzzers clean for their budgeted runs, beginner
scenarios (§8) pass in both locales, and every fix carries a regression
test that fails without it.

## 2. Scope

- Systematic bug sweep across all 8 labs, sandbox, missions, graphs,
  save/load/export, settings, updater-check UI (not release itself).
- Edge-case fuzzing: scene files, numeric inputs, parameter extremes,
  rapid input, undo/redo spam, resize/context-loss, worker crashes.
- Save-format migration: every historical IR version loads, migrates,
  or fails kindly; corrupt-save backup recovery proven.
- Physics robustness: no NaN/Infinity escapes into scene state, energy
  blow-ups contained, solver fallbacks honest and announced.
- Usability defects: dead ends, unexplained states, inconsistent
  controls, misleading readouts, tutorial steps that can soft-lock.
- Error-message sweep: every error human, fa/en, with fix-it action
  (pattern from stage 16 §5.9) — including errors found in this stage.
- Flaky-test elimination: quarantine policy enforced, root causes fixed.

## 3. Non-goals

- No new labs, experiments, missions, or content counts (stage 18).
- No release packaging/signing/updater publishing (stage 19); only the
  in-app surfaces a user could hit early are hardened here.
- No performance re-architecture (stage 15); perf bugs found here get
  fixed only if they breach budgets, else logged with measurements.
- No visual redesign; UI changes limited to fixing confusion/defects,
  each with before/after screenshots.
- No "fix" that deletes a feature, lowers a physics claim silently, or
  widens a test tolerance without a documented physical justification.

## 4. Prerequisites (verify, do not assume)

- [ ] Stages 00–16 pushed, CI green, `PROGRESS.md` evidence present,
      including stage 16 accessibility/i18n gates still green.
- [ ] Issue/defect log exists (`docs/qa/defects.md` or tracker) with
      severity scale (§5.1); sweep findings go there, not in chat only.
- [ ] Deterministic mode (seed/camera/tier) and headless sim core work,
      so every bug can be reduced to a replayable case.
- [ ] Fuzz harness runnable in CI with time budgets; crash corpus folder
      versioned in repo (minimized repro files only, no user data).
- [ ] Golden save fixtures for every shipped IR version present; if a
      version lacks a fixture, reconstruct one and note the gap honestly.

## 5. Detailed tasks

### 5.1 Sweep method & severity discipline

- [ ] Severity scale, applied uniformly: **Critical** = crash, data
      loss, wrong physics presented as right, security hole, beginner
      soft-lock with no recovery. **Major** = flow blocked but workaround
      exists, misleading readout, save/load failure on valid file.
      **Minor** = cosmetic, wording, non-blocking glitch.
- [ ] Sweep order: (1) data loss/crash paths, (2) physics correctness,
      (3) beginner flows, (4) per-lab depth, (5) polish. Do not polish
      while a Critical is open.
- [ ] Every defect entry: title, severity, lab/screen, locale, tier,
      repro steps or replay file, expected vs actual, screenshot/video
      where visual, root cause (once known), fix commit, regression test.
- [ ] Fix protocol: reproduce first (failing test or replay), fix root
      cause not symptom, add regression test, re-run the lab's analytic
      checks, screenshot if visual. "Cannot reproduce" needs 3 attempts
      across tiers/locales recorded before closing as such.
- [ ] Daily (per work session) triage note in `PROGRESS.md`: opened/
      closed by severity; stage cannot end with open Critical/Major.

### 5.2 Input & interaction abuse

- [ ] Rapid clicking/double-submit on: play, reset, save, export, mission
      check, lab switch, delete — debounced/transactional, no duplicated
      bodies, saves, or mission completions (`docs/02-ux-ui.md`).
- [ ] Undo/redo spam (100+ rapid ops, interleaved with simulation
      running and paused): state always valid, history tree consistent,
      redo branch truncation correct, memory bounded (config cap).
- [ ] Drag abuse: fling bodies at extreme velocity, drag through walls,
      release outside window, multi-touch/pen+mouse simultaneously,
      drag during pause/step/slow-motion — no tunneling explosions,
      no stuck drag, no NaN.
- [ ] Keyboard abuse: held keys, shortcut storms, Esc during every
      modal/drag/placement, Tab during panel animation — focus and
      state recover cleanly (stage 16 guarantees re-verified).
- [ ] Resize storm: window dragged small→large, DPI change, monitor
      switch, fullscreen toggle mid-simulation; canvas ≥80% rule holds
      at rest, panels never strand off-screen, sim timestep unaffected.
- [ ] Tab hidden / OS sleep / app minimized for 10 min: on return, sim
      resumes from paused state with a "paused while you were away"
      note if time was clamped; never a giant catch-up step explosion.

### 5.3 Numeric & parameter extremes (per lab)

Clamp-with-explanation (stage 16 §5.9) verified for each; solver must
never emit NaN/Infinity into IR, readouts, graphs, or saved files.

- [ ] Mechanics: zero/negative/huge mass, infinite friction, restitution
      0 and 1 and >1 typed, spring k extreme, pendulum length ~0,
      explosive impulse max, 500-body pile stability.
- [ ] Gravity & Orbits: coincident bodies, zero velocity at center,
      escape-velocity slingshot, dt extremes, Barnes-Hut vs direct
      divergence readout honesty, scaled solar-system labels intact.
- [ ] Fluids: particle count max on Potato, viscosity 0/max, drain+
      pump+rain simultaneously, body density extremes (float/sink
      boundary), SPH explosion containment and auto-recovery message.
- [ ] Waves & Optics: frequency/amplitude extremes, lens focal length
      ~0/negative typed, total-internal-reflection boundary angle,
      double-slit spacing extremes, sound off/on with no audio device.
- [ ] Electricity & Magnetism: short circuit (fuse blows, spark cap,
      recovery), open circuit, capacitor/inductor extremes, MNA
      singular matrix (floating nodes) → human message, not NaN volts;
      charge extremes in field lab, Lorentz motion stability.
- [ ] Thermodynamics: T→0 and huge T, volume→0 piston, particle count
      extremes, phase-change boundary flicker, Carnot efficiency never
      >1 or negative in readout (analytic guard).
- [ ] Relativity & Quantum: β→1 slider end (γ readout finite, labeled
      model limits), twin-paradox reset mid-journey, double-slit
      buildup reset, tunneling probability bounds [0,1] always.
- [ ] Sandbox logic: sensor/timer/counter loops, self-triggering
      actions, deleted-body references in triggers, copy/paste of
      grouped wired assemblies, 1000-object scene load/save time.

### 5.4 Physics correctness regression

- [ ] Analytic assertion suite re-run and extended for every bug fixed
      in solvers: projectile range, pendulum period, collision momentum/
      energy, Kepler period, Archimedes buoyancy, Snell angle, Ohm's
      law/MNA node voltages, ideal-gas PV=nRT, γ factor — each with
      formula source + tolerance in the test (`docs/22-testing-qa.md`).
- [ ] Energy/momentum drift budgets per lab over 60s sim: drift beyond
      config threshold fails CI or surfaces an honest "numerical drift"
      note in Advanced — never silently wrong numbers.
- [ ] Determinism: same seed + inputs → identical state hash across
      runs, locales, and WebGL2/WebGPU paths (rendering never mutates
      sim, `docs/04-architecture.md`); worker vs main-thread parity.
- [ ] Unit integrity: SI internally; display conversion round-trips;
      no readout mixes units after locale/unit-setting change mid-run.

### 5.5 Save / load / migration / export hardening

- [ ] Round-trip: every lab's representative scene + sandbox assembly +
      mission progress + settings: save → restart → load → state hash
      equal (modulo documented volatile fields).
- [ ] Migration matrix: fixture per historical IR version loads into
      current, migrates with a plain-language note listing anything
      dropped/changed, and re-saves as current version.
- [ ] Newer-version file: loads what it can, warns precisely what was
      skipped, never crashes (`docs/01-product-requirements.md`).
- [ ] Corruption fuzz: truncated JSON, bit flips, wrong types, huge
      numbers, duplicate IDs, cyclic references, missing assets,
      100MB file, zip-bomb-style nesting if archives exist — each yields
      recovery from last-good backup or a kind error, never a crash,
      hang, or silent empty scene presented as success.
- [ ] Autosave: crash/kill during save (simulated), disk-full, read-only
      folder, file locked by another process — backup rotation keeps
      ≥1 good copy; recovery banner explains what was restored.
- [ ] Export integrity: scene JSON re-imports; screenshot PNG correct
      dimensions/locale labels; report PDF/markdown + CSV graphs match
      on-screen values at export instant; filenames safe in fa/en and
      on Windows (reserved names, RTL marks stripped).
- [ ] Import security: schema-validated, no code execution from scene
      files, external references never fetched silently
      (`docs/24-security-privacy.md`); malicious-name bidi/HTML cases.

### 5.6 Graphics / GPU failure paths

- [ ] No WebGL2: friendly capability message + 2D fallback explanation
      (`docs/00-vision.md`), fa/en, with what to try (driver/browser).
- [ ] WebGPU present-but-broken: feature detection falls back to WebGL2
      automatically, one toast explains, scene state untouched.
- [ ] Context lost mid-simulation (forced in test): pause cleanly,
      restore renderer + state, no NaN, user told what happened.
- [ ] Tier thrash: frame-time oscillation must not flip tiers more than
      config rate (hysteresis, `docs/07-performance.md`); user override
      always wins and persists.
- [ ] Memory: 30-min soak per heavy lab (Fluids, Gravity) — heap/GPU
      memory plateau, no leak trend; object pooling verified by
      allocation counter in dev overlay.
- [ ] Shader compile failure on exotic GPU strings (simulated): effect
      disables itself with a note, lab remains usable, bug-report
      details include GPU/driver strings only with user consent to copy.

### 5.7 Worker / concurrency failures

- [ ] Sim worker crash/restart: scene recovered from last IR snapshot,
      user informed, no progress loss beyond the documented window.
- [ ] Message flood: parameter slider dragged continuously for 60s —
      coalescing keeps UI responsive, final value exact.
- [ ] Race: lab switch during load, save during migration, mission
      complete during reset — each resolves to one consistent state.

### 5.8 Usability defect sweep

- [ ] Walk every beginner flow with fresh profile, fa and en, recording
      hesitation points: home choice, first experiment, first mission,
      first sandbox build, first save/share, first graph, settings.
- [ ] Dead-end audit: every screen has a visible way back/home/reset;
      every empty state (no saves, no gallery scenes, no graph data)
      explains the next action in one sentence + button.
- [ ] Consistency audit: same action = same icon/word/place/shortcut in
      all labs; destructive styling reserved for destructive actions.
- [ ] Tutorial soft-locks: each guided step completable after wrong
      actions, skipping, language switch, resize, and undo — or the
      hint escalates (3 hint levels, `docs/18-missions-learning.md`).
- [ ] Readout honesty: no stale values after pause/reset/lab switch;
      units always shown; "—" placeholder only with explanation.
- [ ] Error-message sweep: trigger every error in the catalog; each
      meets stage 16 §5.9 in fa and en; untriggerable errors are
      reviewed as text and marked as such.

## 6. Fuzzing plan (budgeted, in CI)

| Target | Method | Budget | Pass bar |
|---|---|---|---|
| Scene importer | structure-aware mutation of valid fixtures + corpus | 10 min/PR nightly 60 min | 0 crashes/hangs; all rejects kind |
| Numeric fields | random typed values incl. `1e999`, `NaN`, fa digits, commas | property tests in unit suite | clamp/explain, never NaN state |
| Sandbox logic wiring | random sensor/action graphs, cycles | 5 min CI | no infinite loop; watchdog message |
| Undo/redo + edits | random op sequences vs model | property tests | state hash matches model |
| Sim parameters | random in-range extremes per lab, 10s sim each | nightly matrix | finite state, drift in budget |
| Save migration | mutate old-version fixtures | unit suite | migrate or kind error only |

- [ ] Every fuzz crash minimized, added to corpus, fixed with regression
      test before the fuzzer budget is considered green again.
- [ ] Fuzzers seeded and reproducible; seed + corpus version recorded
      in CI output and `PROGRESS.md` evidence.

## 7. Test matrices

### 7.1 Regression & correctness gates

| Gate | Rule |
|---|---|
| Full unit/integration/E2E | green; count reported, no silent skips |
| Analytic physics suite | all labs, tolerances + formula sources present |
| Determinism hash | identical across runs/locales/render paths |
| Migration matrix | every IR fixture loads/migrates/kind-errors |
| Corruption corpus | 0 crashes, 0 hangs >5s, recovery path shown |
| A11y/i18n (stage 16) | still green; fixes did not regress RTL/SR/keyboard |
| Perf budgets | 60fps Medium, 30fps Potato, <150 draw calls, cold <3s |
| Flaky policy | quarantined tests have issue links + owner + expiry; 0 silent retry-to-green (`docs/22-testing-qa.md`) |

### 7.2 Environment matrix (manual + CI where possible)

| Axis | Values |
|---|---|
| OS | Windows 10, Windows 11, macOS (Intel + Apple Silicon if available), Linux (Ubuntu LTS) |
| GPU | integrated (weak laptop profile), discrete, software rendering fallback |
| Locale | fa RTL, en LTR, switch mid-session |
| Tier | Potato, Medium, Ultra (override), Auto |
| Input | mouse, keyboard only, touch, pen |
| Display | 1280×720, 1920×1080, HiDPI 200%, ultrawide, 150% UI scale |

Clean-VM install smoke is stage 19; here, the already-installed build
must survive the matrix without Critical/Major defects.

### 7.3 Soak & stability

- [ ] 30-min soak: Fluids max particles + Gravity N-body + Sandbox
      1000 objects, each: fps floor held or tier stepped down gracefully,
      memory plateau, no error toast storm, autosave intact.
- [ ] 8-hour idle/attract (CI nightly or manual evidence): no leak
      trend, reduced-motion respected, wake-up state correct.

## 8. Beginner usability scenarios (scripted, fa + en)

- S1 Fresh start → first guided experiment → deliberately do the wrong
  action → recover via hint → finish. Pass ≤5 min, no dead end.
- S2 Break it kindly: mass 0, fling a ball, short a circuit, drain the
  tank — each produces an explanation + recovery, never a crash/NaN.
- S3 Save, close, reopen, continue mission; then open a corrupt copy
  and a newer-version copy. Pass: progress intact, messages clear.
- S4 Spam test: double-click everything, undo 20×, resize wildly,
  switch labs mid-run. Pass: one consistent state, work preserved.
- S5 GPU trouble (simulated context loss / no WebGL2 profile): message
  understood by a beginner, fallback path offered, scene preserved.
- S6 Keyboard-only + screen-reader spot re-run of stage 16 S1/S4 to
  prove fixes did not regress accessibility.

## 9. Numeric acceptance criteria

- Open defects at stage end: Critical 0, Major 0; Minor only with
  written rationale + target stage (18/19) in the defect log.
- Every fix: ≥1 regression test that fails pre-fix; suite counts in
  `PROGRESS.md` (before → after), 0 skipped without quarantine record.
- Fuzz: budgets in §6 completed with 0 unresolved crashes/hangs.
- Migration: 100% of IR fixtures pass; corruption corpus 100% kind
  recovery/error, 0 crashes, 0 hangs >5s.
- Physics: analytic suite 100% within tolerance; 60s drift within
  config budgets per lab; 0 NaN/Infinity reaching IR/readout/save in
  any test or fuzz run (asserted, not eyeballed).
- Usability: §8 scenarios pass fa+en; first-success ≤5 min.
- Perf: budgets green; no fix regresses frame time >10% on benchmark
  scenes; cold start <3s weak profile.
- Errors: 100% of catalog errors meet the human + fix-it pattern fa/en.

## 10. Security & privacy notes for this stage

- Malicious scene/content fuzzing is a security test, not only QA:
  no code execution, no silent network fetch, no path traversal via
  crafted filenames/asset refs, no markup/bidi injection via names
  (`docs/24-security-privacy.md`, deep doc 10).
- Crash/bug-report details are user-copied, never auto-sent; reports
  scrub scene names/paths by default and say what they contain.
- Fixes must not widen Tauri capabilities or CSP; any change there is
  reviewed against deep doc 10 and justified in the commit.

## 11. Risks & mitigations

| Risk | Mitigation |
|---|---|
| Sweep becomes endless polish | Severity discipline §5.1; Minor deferral rule; timebox per lab recorded |
| Fix in one lab breaks another via shared core | Full analytic + determinism + a11y gates on every fix batch |
| Fuzzer finds deep solver instability | Containment + honest message first, solver fix second; never hide with wider tolerance |
| Migration fixture gaps hide data loss | Reconstruct fixtures, mark gaps honestly, test newest→oldest chain |
| Flaky tests mask real regressions | Quarantine with issue/owner/expiry; flake rate reported in evidence |
| Usability fixes regress stage 16 | §8 S6 + stage 16 gates in §7.1 are blocking |

## 12. Done + evidence

- [ ] Defect log: opened/closed by severity, zero Critical/Major open,
      deferred Minors listed with rationale.
- [ ] Fuzz budgets, seeds, corpus size, crash count (→0 open) recorded.
- [ ] Migration/corruption/soak/environment matrix results attached.
- [ ] §8 scenario recordings/results fa+en; screenshot diffs for every
      visual fix.
- [ ] Commit(s) pushed, CI links, test counts before→after in
      `PROGRESS.md`. Agent claim alone is never evidence.

## 13. Appendix — defect entry template & worked examples

Template (one per defect, in the defect log):

```text
ID / severity / lab / locale / tier / build SHA
Title: <user-visible symptom, plain words>
Repro: <steps or replay/seed file>   Expected: …   Actual: …
Evidence: <screenshot/log/state hash>  Root cause: …
Fix commit: …  Regression test: <name, fails pre-fix>  Status: …
```

Worked examples of the bar (illustrative, replace with real findings):

- Critical: "Opening a scene saved before IR v3 empties the sandbox
  silently" → fixture added, migration fixed, near-miss corrupt fixture
  still kind-errors, counts in evidence.
- Major: "fa slider arrow keys move value opposite to visual fill" →
  RTL direction fix, stage 16 slider test extended, screenshot pair.
- Major: "MNA floating node shows NaN volts" → singular-matrix message
  fa/en + clamp, analytic circuit suite gains the floating-node case.
- Minor: "Graph legend truncates long fa series name at 150%" →
  deferred only with rationale + target stage, listed in known issues.

## 14. Appendix — sweep coverage checklist (tick per lab)

For each of Mechanics, Gravity & Orbits, Fluids, Waves & Optics,
Electricity & Magnetism, Thermodynamics, Relativity & Quantum, Sandbox:
fresh-profile entry, free play, one experiment end-to-end, one mission
fail→hint→pass, parameter extremes (§5.3), save/load/export, undo spam,
resize/context-loss, fa+en, keyboard-only, Potato + Medium tiers.
A lab is "swept" only when every box has a result or a defect ID.
