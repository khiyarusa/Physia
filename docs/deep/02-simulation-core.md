# Deep 02 — Simulation core (timestep, determinism, state, workers)

> Normative companion to `docs/08-physics-engine.md`, `09-simulation-core.md`,
> `19-data-graphs.md` and stages 02–03. Where this file and a stage file
> disagree on a number, this file wins and the stage file gets fixed in the
> same commit. Audience: the building agent. The core is pure TypeScript:
> no DOM, no React, no Three.js, no `Date`, no `Math.random` — enforced by
> lint import boundaries so worker, main-thread fallback, and headless
> tests run bit-identical code paths.

## 1. Design contract

1. **Physics depends on simulated time, never frame rate.** A pendulum
   period measured on a 30 fps weak laptop equals the 144 Hz desktop
   value within solver tolerance. Fixed dt + interpolation achieves this.
2. **Same seed + same inputs + same machine ⇒ same result**, hash-proven.
   Cross-engine bit-equality is not promised (transcendental functions
   differ); same-machine replay/rewind is a tested guarantee.
3. **State is data.** Scene IR (document) + solver snapshot (bytes) fully
   describe a moment; save/load/rewind/branch/undo are operations on
   data, never on live object graphs.
4. **Honest numerics.** Integrator, dt, and model limits are visible in
   Advanced UI; analytic comparisons expose error instead of hiding it.
5. **Weak-PC first.** Stepping has a CPU budget inside the 16.6 ms frame;
   heavy solvers live in a worker; memory caps are by construction.

## 2. Time model

### 2.1 Fixed timestep with accumulator

```text
dt        = 1 / dtHz            // dtHz ∈ {60, 120, 240}, default 120
frameDt   = clamp(now - last, 0, 250 ms)
acc      += frameDt * timeScale // timeScale ∈ [0.1, 4], UI presets
steps     = 0
while acc >= dt and steps < maxSteps:   // maxSteps = ceil(8 * timeScale) @120Hz
    solver.step(dt); stepIndex++; acc -= dt; steps++
droppedMs = max(0, acc - dt) reported if steps == maxSteps; acc = min(acc, dt)
alpha     = acc / dt            // render interpolation factor ∈ [0, 1)
```

- **Why 120 Hz default:** mechanics contacts/joints at 60 Hz show visible
  penetration/jitter in stacks; 240 Hz doubles CPU for marginal gain.
  120 Hz with Rapier substeps=1 is the sweet spot; stiff-spring scenes
  may request 240 Hz in Advanced with a CPU-cost warning.
- **Spiral-of-death guard:** maxSteps caps catch-up; excess real time is
  dropped and *reported* (`droppedMs`), UI shows a subtle "slowed"
  indicator if dropped >10% over 5 s. Physics never stretches dt to
  catch up — stretched dt is how explosions and tunneling happen.
- **Time scale** multiplies accumulated real time only; dt is invariant
  at 0.1× and 4×, preserving stability and determinism. Slow motion is
  therefore exact, not a different simulation.
- **Pause** freezes the accumulator (alpha held); **single-step**
  advances exactly one dt and refreshes probes/snapshots/graphs;
  **step-back** is snapshot restore + replay (§6), never inverse physics.
- **Clock source:** `performance.now()` on main thread; worker receives
  `realDtMs` per advance request, never reads its own wall clock for
  physics. Sim time = `stepIndex * dt`, derived, never accumulated by
  floating addition (drift-free at 10⁶ steps).

### 2.2 Interpolation

- Renderer receives previous + current transforms and alpha; position
  lerp, quaternion slerp (nlerp acceptable <5°/step, slerp otherwise).
- Teleports, resets, restores, and body spawns set `snapNextFrame` so
  interpolation never streaks across a discontinuity.
- At 240 Hz sim on 60 Hz display, interpolation still applies (alpha
  between the two latest states); at 60 Hz sim on 144 Hz display it is
  essential. Input latency added: ≤1 dt (8.3 ms @120 Hz) — acceptable,
  and grab interaction (§9) compensates with a kinematic target.

## 3. Units, constants, and numeric ranges

- **SI everywhere internally:** metre, kilogram, second, newton, joule,
  pascal, kelvin (thermo), ampere/volt/tesla (EM). Display conversion
  (cm, km/h, kJ, °C) is view-only; conversion factors live in
  `src/config/units.ts`, formatting in i18n layer.
- **Constants** in `src/config/physics-constants.ts`, typed, sourced:
  g = 9.81 m/s² (standard gravity 9.80665 available in Advanced),
  G = 6.67430e-11, c = 299792458, k_B = 1.380649e-23,
  ε₀ = 8.8541878128e-12, μ₀ = 1.25663706212e-6, e = 1.602176634e-19.
  Labs that scale reality (orbits) state their scale factor in-scene.
- **Validated ranges** (clamp + human explanation, never NaN):

| Quantity | Range | Why |
|---|---|---|
| mass | 0.01 – 10,000 kg | solver mass-ratio stability |
| density | 10 – 20,000 kg/m³ | foam → osmium-ish |
| speed | ≤1,000 m/s mechanics scenes | CCD + dt sanity |
| friction μ | 0 – 2 | beyond 2 is glue, model it as joint |
| restitution e | 0 – 1 | e>1 creates energy, forbidden |
| spring k | 0.1 – 100,000 N/m | stability vs dt, see §5 |
| gravity | 0 – 100 m/s² | zero-g allowed, negative is a direction edit |
| temperature | 0 – 10,000 K | thermo lab guardrails |

- **Finite checks:** validator rejects NaN/∞ in IR and commands; solver
  asserts finite state per step in dev builds; production freezes and
  flags a non-finite entity with a localized error, scene survives.

## 4. Scene IR (document) and serialization

### 4.1 Shape

```ts
export interface SceneDocument {
  readonly schemaVersion: number;          // current: 1
  readonly id: string; readonly name: string;
  readonly createdAt: string; readonly modifiedAt: string; // metadata only
  environment: EnvironmentIR;
  entities: EntityIR[]; constraints: ConstraintIR[]; probes: ProbeIR[];
  camera: CameraIR; lab: LabId;            // owning lab, for routing
}
export interface EnvironmentIR {
  gravity: Vec3; airDensity: number;       // kg/m³, default 1.225
  dtHz: 60 | 120 | 240; integrator: IntegratorId; seed: number;
  timeScaleDefault: number;
}
```

- Entities/constraints/probes carry stable ULID ids; array order is
  presentation only. Solver construction sorts by id so creation order
  (and therefore island/solver iteration order) is deterministic
  regardless of edit history.
- `params: Record<string, number>` per entity kind, validated against a
  per-kind schema registry (name, unit, range, default). Unknown kinds
  load as inert placeholders with a warning list (forward compatibility).
- Unknown fields are preserved on round-trip. Removing a field requires
  a migration; renaming requires a migration; both are reviewed changes.

### 4.2 Canonical serialization

- JSON, sorted keys recursively, numbers at 12 significant digits,
  2-space indent for user files (readable, diffable, teachable),
  compact for autosave. Save→load→save is byte-identical (tested).
- File extension `.physia.json`; size guards: refuse import >10 MB or
  >5,000 entities with a human explanation; typical scene <200 KB
  because meshes are referenced by shape+size, never embedded.
- **Migrations:** pure functions `migrateVNtoVN1(doc)`, chained, each
  unit-tested with a fixture and idempotent. Newer-than-app file: warn,
  load what's understood, list skipped items, never crash, never
  silently overwrite the original file on save (save-as suggested).

### 4.3 Persistence and backups

- Desktop: Tauri fs in app-data + user-chosen files via dialog.
  Web: IndexedDB library + download/upload. Same bytes both paths.
- Autosave every 30 s when dirty + on pause/close; 3 rotating backups;
  corrupt primary → newest good backup + message naming what recovered
  and its timestamp. Autosave writes are async/off-frame-path.
- Settings and mission progress are separate versioned documents;
  a corrupt settings file never endangers scenes and vice versa.

## 5. Solvers and integrators

### 5.1 Solver interface

```ts
export interface Solver {
  readonly id: string;
  init(doc: SceneDocument): void;          // build from IR, sorted by id
  step(dt: number, inputs: StepInputs): StepEvents; // contacts, breaks
  readState(out: Float64Array): void;      // stride 13/entity, §7
  snapshot(): Uint8Array;                  // opaque, restorable
  restore(bytes: Uint8Array): void;
  hash(): string;                          // §8
  dispose(): void;
}
```

Implementations: analytic (projectile/spring, stage 02), Rapier rigid
bodies (stage 03), later orbits (RK4/Verlet), fluids (SPH/grid),
fields (analytic superposition), thermo (particle/kinetic), waves
(FDTD-lite). Each documents model, limits, and integrator in its lab
doc; the interface never leaks solver objects to UI/renderer.

### 5.2 Integrator choices and error behavior

| Integrator | Order | Energy behavior | Used for |
|---|---|---|---|
| Semi-implicit (symplectic) Euler | 1 | bounded oscillation, no secular drift | springs, Rapier internal |
| Velocity Verlet | 2 | excellent long-term energy | orbits, pendulums analytic |
| RK4 | 4 | tiny local error, slight drift | projectile w/ drag, orbits precise |
| Explicit Euler | 1 | energy grows — **forbidden** except as a teaching demo labeled as such | — |

- Spring stability guide: explicit/semi-implicit stable-ish when
  `dt < 2/ω`, `ω = √(k/m)`; UI warns when `k/m > (0.5/dt)²` and
  suggests 240 Hz or softer spring instead of exploding quietly.
- Rapier: fixed dt, solver iterations default (record actual value in
  config), CCD per-body auto when `speed·dt > 0.5·minDimension`,
  sleeping thresholds in config, contact events drained each step.
- Every solver ships analytic regression scenes (§11) before its lab UI.

## 6. Snapshots, rewind, branching (time travel)

- **Ring buffer:** full solver snapshot every 0.1 s sim-time (12 steps
  @120 Hz), capacity by bytes: budget 16 MB default, max 300 snapshots
  (30 s) for large scenes, up to 120 s for small ones. Each entry:
  `{stepIndex, simTime, bytes, rngState, hash}`.
- **Scrub:** restore nearest snapshot ≤ target, step forward
  deterministically (≤12 steps) to exact target step. Scrubbing is
  read-only until user presses play or edits — then it **branches**:
  future snapshots truncate, branch marker recorded, one-level undo
  returns to pre-branch tip.
- **Snapshot cost:** Rapier `takeSnapshot` memcpy-class; capture budget
  ≤0.5 ms at 200 bodies, measured; if exceeded, keyframe interval
  doubles for that scene with a dev-overlay note (never silent jank).
- **Across save/load:** latest snapshot + stepIndex stored in autosave
  sidecar; restore after reload reproduces hash (tested). User scene
  files store IR + initial state only (clean experiment definition),
  not mid-run snapshots — "share the setup, not the mess".
- **Memory math example:** 500 bodies × ~200 B Rapier state ≈ 100 KB
  per snapshot × 160 snapshots ≈ 16 MB. Analytic stride state is
  104 B/entity; either way the byte budget, not a count, is the cap.

## 7. Worker architecture and state transfer

```ts
// main → worker
type Request =
  | { type: 'load'; doc: SceneDocument }
  | { type: 'advance'; realDtMs: number; timeScale: number }
  | { type: 'stepOnce' } | { type: 'restore'; stepIndex: number }
  | { type: 'command'; cmd: SerializedCommand }
  | { type: 'ping' };
// worker → main
type Reply =
  | { type: 'state'; stepIndex: number; simTime: number; alpha: number;
      prev: Float64Array; curr: Float64Array; // transferable, stride 13
      droppedMs: number; hash: string; events: StepEvents }
  | { type: 'error'; code: string; messageKey: string }
  | { type: 'pong' };
```

- **Stride-13 state:** position xyz, quaternion xyzw, velocity xyz,
  angular velocity xyz = 13 doubles = 104 B/entity. 500 entities =
  52 KB per reply; double-buffered transferables, buffers returned for
  reuse (ping-pong ownership), zero structured-clone in the hot path.
- **Backpressure:** at most one `advance` in flight; main thread sends
  the next after reply (or on rAF if reply already arrived). Worker
  never queues unbounded work; a slow step shows as dropped time, §2.
- **Commands** (edits) apply between steps inside the worker in receive
  order; structural edits auto-pause first (§9). Command replies carry
  new hash so UI can confirm, not assume.
- **Crash recovery:** ping every 1 s, 3 misses → restart worker, reload
  IR (main thread owns it), restore last snapshot, toast fa/en.
  Fault-injection test terminates the worker mid-run.
- **Fallback:** Worker construction failure (old WebView) → same solver
  code on main thread, same hashes, perf toast shown. Tested both ways.
- **No SharedArrayBuffer dependency** (COOP/COEP pain in Tauri/web);
  transferables are sufficient at our entity counts. Revisit only with
  measured evidence at >2,000 bodies.

## 8. Determinism and hashing

- Seeded RNG mulberry32, state inside snapshot; solvers receive RNG,
  never call `Math.random`. Iteration order fixed (sorted ids, arrays,
  no `Map` iteration in physics paths without sorted keys).
- No parallel reductions, no `Date`, no locale, no floating-point
  environment flags in solver code. Rapier deterministic build adopted
  if size/perf allow; otherwise same-machine guarantee documented.
- **State hash:** FNV-1a 64-bit over state doubles quantized to 1e-9
  (round(x·1e9) as int64 bytes) + stepIndex; hex string in replies,
  diagnostics, and regression tests. Quantization avoids hash flapping
  from irrelevant last-bit noise while catching real divergence.
- Determinism test: 10,000 steps × 3 contexts (worker/main/headless)
  identical hash; rewind+replay identical hash; save/load+continue
  identical hash. Any failure blocks the stage, no tolerance fudge.

## 9. Editing model: commands, undo/redo, interaction inputs

- Every edit is a serializable command with `apply`/`invert` on IR:
  add/remove entity, set param, move, add/remove constraint, set
  environment. Stacks capped 200; drag/slider coalescing 300 ms /
  until-release; undo-all returns byte-identical initial document
  (property-tested with 1,000 random ops).
- Validation before apply: ranges (§3), finite, referential integrity
  (constraint endpoints exist). Invalid → localized human error, zero
  state change. Clamps explain themselves via toast with the limit.
- Running edits: param changes (mass, friction, gravity) apply live
  between steps; structural changes auto-pause, apply, offer resume.
  Undo during run follows the same rule. Never mutate solver mid-step.
- **Grab interaction** is a step input, not an IR edit: kinematic target
  + spring force `F = k(x_t−x) − c·v`, `k = 40·m`, `c = 1.8√(k·m)`,
  force capped at `200·m·g` equivalent; release velocity from smoothed
  pointer velocity (100 ms window), capped 30 m/s. Grabbing is recorded
  in input log for replay tests, excluded from saved scenes.

## 10. Probes, graphs, and measurement honesty

- Probe quantities per entity: position, velocity, acceleration
  (finite-difference, labeled estimated), KE/PE/total energy, momentum,
  plus lab-specific (period, range, temperature…). Sampled every step
  into Float64 rings: 36,000 samples (5 min @120 Hz) per quantity,
  ≤8 MB total probe budget, oldest overwritten.
- Graph decimation: min/max bucket per pixel column (peaks preserved);
  hover shows true nearest sample; auto-range with 10% headroom and
  hysteresis; axes SI-labeled; time axis always left→right (documented
  scientific convention) with localized titles in RTL.
- CSV export: header comments (scene, dt, integrator, seed, units),
  columns `t_s,entity_id,quantity,value`, dot decimals, full precision,
  ≤5 MB default with decimation note. Export is evidence, not a picture.
- Measured-vs-analytic: formula, measured, analytic, error %,
  one-sentence reason for difference. Tolerances per experiment are
  set from solver behavior (§11), loosened only with recorded evidence.

## 11. Analytic regression suite (examples, per solver)

| System | Check | Tolerance |
|---|---|---|
| Projectile no drag | range/apex/time vs v²sin2θ/g etc. | ≤0.01% RK4 @120 Hz |
| Spring oscillator | period vs 2π√(m/k); energy drift 60 s | ≤0.1%; \|ΔE/E\|≤0.5% symplectic |
| Pendulum θ₀=10° | period vs 2π√(L/g) | ≤1.5% (Rapier hinge) |
| Elastic collision | momentum conserved; equal-mass swap | ≤1%; ≤3% |
| Free fall 10 m | impact speed √(2gh) | ≤1% |
| Incline slip | θ vs atan(μ) | ≤2° |
| Tower stack 5×5 | settles <0.02 m/s by 3 s, stands 10 s | hash-stable |
| Orbit circular | period vs Kepler T²=4π²a³/GM | ≤0.5% Verlet (gravity lab) |

Each check names formula source in test comments; scenes are committed
fixtures so a solver upgrade that changes behavior fails loudly.

## 12. Performance budgets

| Budget | Value | Notes |
|---|---|---|
| Analytic step, 500 entities | ≤1.5 ms CPU | stage 02 gate |
| Rapier step, 200 bodies | ≤3 ms CPU | stage 03 gate, inside 16.6 ms frame |
| Rapier step, 500 bodies | ≤6 ms CPU | Auto quality drops visuals first |
| State transfer 500 entities | ≤0.3 ms | transferable ping-pong |
| Snapshot capture 200 bodies | ≤0.5 ms | else keyframe interval doubles |
| Scrub restore+catch-up | ≤4 ms | ≤12 steps replay |
| Snapshot ring memory | ≤16 MB | byte-capped |
| Probe rings | ≤8 MB | fixed capacity |
| Autosave serialization | off frame path | idle/worker, async write |

Body caps: warn at 800 dynamic bodies, hard cap 2,000 (human message);
particle systems have their own tier caps (deep/01 §8) and never feed
back into solver cost. Perf regression >10% on bench scenes fails CI.

## 13. Failure modes and recovery

- **Worker crash/hang:** watchdog restart from IR + last snapshot (§7).
- **Non-finite state:** entity frozen + flagged, event logged with
  stepIndex and last inputs; scene and other bodies continue.
- **Corrupt scene/autosave:** backup rotation recovery (§4.3);
  validator errors are structured `{path, code, messageKey}` and shown
  as human sentences with the offending field named.
- **dt/integrator change mid-run:** pause required; snapshots invalidated
  with explanation; hash baseline resets — documented, never silent.
- **Extreme edits:** mass ratio >1000:1, k/m stability, speed caps —
  warnings with physics reasons, solver stays finite in regression tests.
- **Sleep/wake, tab hidden:** frame dt clamp (§2) prevents fast-forward;
  worker ping distinguishes sleep from crash (grace period 5 s).

## 14. Accessibility and i18n in the core

- Sim clock, selected-entity values, measured-vs-analytic available as
  text on demand (button), never aria-live flooding at frame rate.
- Graph text alternative: min/max/current table per series.
- All error/warning strings are message keys localized fa/en; numbers
  formatted per locale at display, SI symbols untranslated with
  localized unit names in tooltips. CSV always machine-readable en.
- Keyboard: Space play/pause (canvas focus), `.` step, `[`/`]` speed,
  Ctrl+Z/Y undo/redo, `R` reset (confirm if dirty) — listed in help.

## 15. What "done" evidence looks like (every sim-touching stage)

Pushed commit + green CI (analytic suite, determinism hashes, property
tests, screenshots, budgets) + numbers table (errors vs tolerance,
step ms at stated body counts, memory math vs measured) + manual note
(worker kill recovery, corrupt-file recovery, rewind/branch exercised)
+ deviations and honest model limits. Agent claim alone never counts.

## 16. Input log and replay

- All step inputs that affect physics (grab targets, impulses, motor
  changes, param edits during run) are appended to an input log:
  `{stepIndex, type, payload}`. Replay = initial IR + seed + input log
  stepped headlessly; hash must match the recorded final hash.
- Input log is session-scoped (not saved in scene files by default);
  "export replay" in Advanced writes IR + log as one JSON for bug
  reports and mission verification. Size: typical 60 s session <100 KB.
- Mission checking can run on replay headlessly in tests, proving the
  checker judges physics, not UI state.

## 17. Solver state layout and entity lifecycle

- Entity slots are stable indices assigned at solver init (sorted ids);
  spawning during run appends slots, removal tombstones them (state
  stride rows zeroed, renderer hides) so indices never shift mid-run
  and snapshots stay comparable. Compaction happens only on scene reload.
- Renderer mapping id→slot is rebuilt on load/restore and sent once;
  per-frame replies are pure typed arrays with no ids (bandwidth + GC).
- Kinematic bodies (conveyor, motor platform) get transforms from IR
  animation/command each step; their velocity is derived
  (Δpos/dt) so friction carries dynamic bodies correctly — tested with
  a box on a conveyor reaching belt speed within 5% in 2 s.

## 18. Contact and event model

```ts
export interface StepEvents {
  contacts: { a: string; b: string; impulse: number; // N·s
              point: Vec3; normal: Vec3 }[];          // capped 256/step, strongest kept
  jointBreaks: { constraintId: string; force: number }[];
  sleeps: string[]; wakes: string[];
  missionSignals: Record<string, number>; // lab-defined, e.g. hoop crossings
}
```

- Events are drained every step, capped, strongest-first; effects/audio
  consume them on main thread, mission checkers consume signals.
- Contact impulse feeds impact effects (deep/01) and free-body force
  estimation `F ≈ J/dt`, always labeled estimated in UI.

## 19. Numerical hygiene rules (code-review checklist)

- No `a == b` float equality in physics paths; tolerances named in config.
- Normalize quaternions after integration/restore; guard zero-length
  vectors before normalize (return axis default + dev warning).
- Avoid catastrophic cancellation: energies computed from velocities,
  not from total-minus-parts; orbit positions relative to central body.
- Summations over entities in sorted order; Kahan summation where a
  total is displayed to 4+ significant figures (system energy).
- Angles wrapped to (−π, π] at state boundaries; angular velocity
  clamp 200 rad/s with explanation (beyond that, dt cannot resolve it).

## 20. Testing pyramid for the core

| Layer | Examples | Runs |
|---|---|---|
| Unit math | integrators vs analytic, hash, RNG sequence | every CI |
| Solver regression | §11 scenes, tower, tunneling, joint break | every CI |
| Property | random commands undo-all; random IR round-trip | every CI, seeded |
| Determinism | 10k steps ×3 contexts; rewind/replay; save/continue | every CI |
| Integration | worker crash recovery, corrupt autosave, CSV values | every CI |
| Perf bench | step ms at 200/500 bodies, snapshot cost | CI budget gate |
| Manual | weak-laptop sustained run, beginner scenario | stage end, recorded |

Flaky-test policy: quarantine with issue link and owner, never silent
retry-to-green; determinism failures are never quarantined — they block.

## 21. Versioning and compatibility promises

- Scene schema, settings schema, mission-progress schema version
  independently; each has migrations + fixtures (§4).
- Solver snapshot bytes are **not** a compatibility format: they are
  valid only for the same app version + solver build; autosave sidecar
  carries app version and is discarded (with message) on mismatch.
- Constants/ranges changes that alter experiment outcomes require a
  changelog entry in release notes (honest science, docs/23).

## 22. Per-lab solver map (interface consumers)

| Lab | Solver | Integrator | dt default | Honesty label |
|---|---|---|---|---|
| Mechanics | Rapier rigid bodies | Rapier internal | 120 Hz | contact forces estimated |
| Gravity & Orbits | N-body analytic | velocity Verlet / RK4 | 120 Hz (scaled time) | scale factor stated |
| Fluids | SPH-lite / grid | semi-implicit | 60–120 Hz | particle count vs realism |
| Waves & Optics | analytic + ray geometry | closed-form | n/a (parametric) | geometric optics limits |
| Electricity & Magnetism | field superposition + Lorentz | RK4 for charges | 120 Hz | point-charge model |
| Thermodynamics | kinetic particles + stats | semi-implicit | 120 Hz | sample-size fluctuations shown |
| Relativity & Quantum | visual/analytic models | closed-form | n/a | **visual model, not simulation** |
| Sandbox | composition of above | per system | 120 Hz | mixed-model note |

A lab may not invent a private timestep or state format; if the core
interface cannot express a lab, the core evolves (with migrations and
tests) in that lab's stage — forks are how determinism dies.

## 23. Implementation order inside stage 02 (risk-first)

1. Hello-worker on 3 OS builds + transferable ping-pong proof.
2. IR types, validator, canonical serialization, migration fixture.
3. Accumulator loop + analytic solvers + interpolation to renderer.
4. Snapshot ring, scrub/branch, hash, determinism suite.
5. Commands/undo property tests, persistence + backup recovery.
6. Probes, decimation, graph component, CSV export.
7. Time-cluster UI, inspector fields, screenshots fa/en, polish.

Each step lands green; determinism and analytic tests exist before the
UI that displays their results, so the UI never defines correctness.

## 24. Glossary (simulation terms as used in Physia docs)

- **IR:** versioned scene document; the single source of truth for a
  setup, independent of solver internals and renderer objects.
- **Snapshot:** opaque solver state bytes + step index + RNG state;
  restorable within the same app version, not a sharing format.
- **Branch:** playing/editing from a rewound point, truncating the old
  future; one-level undo returns to the pre-branch tip.
- **Alpha:** render interpolation factor between previous/current sim
  states, in [0,1); rendering only, never fed back into physics.
- **Dropped time:** real time discarded by the max-steps guard and
  reported to UI; physics dt is never stretched to hide it.
