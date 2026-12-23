# Stage 02 — Simulation core (IR, fixed timestep, snapshots, probes)

> Read first: `AGENTS.md`, `docs/04-architecture.md`, `08-physics-engine.md`,
> `09-simulation-core.md`, `19-data-graphs.md`, `22-testing-qa.md`,
> `docs/deep/02-simulation-core.md` (normative detail for this stage).
> Depends on stage 01 (renderer consumes interpolated transforms).
> This stage builds the engine room: no lab content, but a toy analytic
> system (projectile + spring) proves the whole pipeline end to end.

## 1. Goal

A deterministic, worker-based simulation core: versioned scene IR as the
single source of truth, fixed-timestep stepping with render interpolation,
save/load/migrate with backup rotation, snapshot ring buffer with
rewind/branch (time travel), undo/redo for edits, probes + live graph
data pipeline, and measurement export (CSV). Proven with analytic test
systems whose correct answers are known from formulas, not eyeballs.

## 2. User value

- Experiments behave identically on a weak laptop and a gaming PC:
  physics depends on simulated time, never on frame rate.
- Users can rewind a mistake, branch "what if", save a scene as a file
  they own, and reopen it next year — migrations keep old files alive.
- Teachers/students get numbers: probes and graphs with SI units and
  CSV export for reports, the difference between a toy and a lab.

## 3. Scope

In scope:

- Scene IR (intermediate representation): versioned JSON document,
  typed entities/components, stable ids, schema validation, migrations.
- Simulation worker (Web Worker; same code runs headless in tests):
  fixed dt (default 120 Hz, configurable 60/120/240), accumulator,
  max-steps clamp, slow-motion/fast-forward (0.1×–4×), single-step.
- State snapshots: ring buffer (default 30 s at 10 Hz keyframes +
  per-step lightweight state), rewind, scrub, branch-from-point.
- Command-based editing with undo/redo (add/remove/move/set-property),
  transactional, debounced drag coalescing.
- Probes: position/velocity/acceleration/energy sampling per entity,
  ring-buffer series, downsampling for graphs, CSV/JSON export.
- Graph foundation: canvas-2D live plot component (axes, units, legend,
  pause/freeze, hover readout) — polish later, correctness now.
- Persistence: save/load scene files (Tauri fs / web download+IndexedDB),
  autosave with 3-generation backup rotation, corrupt-file recovery.
- Determinism kit: seeded RNG (mulberry32), fixed iteration order,
  state hashing (FNV-1a over quantized state) for regression tests.
- Toy analytic systems: projectile (gravity, optional quadratic drag),
  spring oscillator (semi-implicit Euler + RK4 option) — test fixtures
  and the first thing rendered through the full pipeline.
- Time controls UI cluster: play/pause/step/speed/rewind, floating glass,
  keyboard (Space, `.` step, `[`/`]` speed, Ctrl+Z/Y undo/redo).

## 4. Non-goals

- No Rapier rigid bodies/joints yet (stage 03 plugs into this core).
- No fluids/fields/orbits solvers; only the solver interface they will
  implement. No multiplayer, no cloud sync, no accounts.
- No graph export to PDF/PNG report (stage 19 territory); CSV only.
- No visual scene editor palette (sandbox stage); editing here is via
  commands + inspector fields sufficient to prove undo/redo.

## 5. Prerequisites

- Stages 00–01 green: settings/i18n, renderer `setTransforms` +
  interpolation alpha input, screenshot mode.
- Worker bundling verified in Tauri WebView + web build (Vite worker
  format `es`); fallback: main-thread stepping with same code path if
  Worker construction fails, with a visible perf toast (never silent).
- No new runtime dependency without bundle-budget note in PROGRESS.md.

## 6. Detailed task checklist

### 6.1 Scene IR

- [ ] `SceneDocument` schema v1 (section 8): metadata, environment
      (gravity vector, air density, time scale defaults), entities,
      constraints list (typed, empty until stage 03), probes, camera.
- [ ] Ids: ULID-like sortable unique strings; never array indices as
      identity; duplicate-id import is a validation error, not a merge.
- [ ] Validation: hand-rolled typed validator (no heavy schema lib unless
      justified) returning structured errors `{path, code, messageKey}`
      localized in UI; unknown fields preserved on round-trip (forward
      compatibility), unknown entity types load as inert placeholders
      with a warning list, never a crash.
- [ ] Canonical serialization: sorted keys, numbers rounded to 12
      significant digits, so save→load→save is byte-identical (tested).
- [ ] Migrations: `migrate(doc)` chain v0→v1 fixture included even though
      v0 never shipped (proves the mechanism); each migration pure,
      unit-tested, and idempotent.

### 6.2 Worker protocol

- [ ] Typed messages (section 8): `init`, `loadScene`, `command`,
      `step(n)`, `setTimeScale`, `snapshot`, `restore`, `probeConfig`;
      replies: `state` (transferable Float64Array), `events`, `error`.
- [ ] State transfer: preallocated `Float64Array` per entity stride
      (pos3, quat4, vel3, angVel3 = 13 doubles = 104 B/entity/step);
      double-buffered transferables, zero structured-clone of objects
      in the hot path. 500 entities → 52 KB/frame worst case, fine.
- [ ] Backpressure: main thread sends at most one `advance` in flight;
      worker replies with steps taken + dropped-time report; UI shows
      "simulation slowed" indicator if dropped time >10% over 5 s.
- [ ] Worker crash/termination: watchdog ping 1 s; on failure, restart
      worker from last snapshot + toast fa/en; scene edits (IR on main
      thread) are never lost. Fault-injection test kills the worker.

### 6.3 Fixed timestep + interpolation

- [ ] Accumulator loop (section 9): dt fixed per scene config
      (1/120 default); frame dt clamped to 250 ms; max 8 steps/frame at
      120 Hz (spiral-of-death guard) with dropped time accounted, not
      silently stretched into physics.
- [ ] Render interpolation between previous/current state with alpha;
      quaternion slerp; teleport/reset snaps (no interpolation streak)
      via per-entity `snapNextFrame` flag.
- [ ] Time scale multiplies accumulated real time only; dt never changes
      with speed (determinism + stability preserved at 0.1× and 4×).
- [ ] Pause = accumulator frozen; single-step advances exactly one dt;
      step-while-paused updates probes/graphs/snapshot ring consistently.

### 6.4 Solvers (analytic fixtures + interface)

- [ ] `Solver` interface: `init(ir)`, `step(dt, inputs)`, `snapshot()`,
      `restore(s)`, `hash()`; solvers are pure TS, no DOM, no Date,
      no Math.random (seeded RNG injected).
- [ ] Projectile: `a = g - (k/m)|v|v`, k from drag config; RK4 integrator;
      analytic no-drag comparison computed alongside for tests/UI.
- [ ] Spring oscillator: Hooke + damping, semi-implicit (symplectic)
      Euler default, RK4 selectable; energy drift measured and exposed.
- [ ] Integrator registry with documented order + stability notes in code
      and `docs/deep/02-simulation-core.md`; choosing an integrator is a
      scene setting (Advanced), default is the stable one.

### 6.5 Snapshots / time travel

- [ ] Ring buffer: full state snapshot every 0.1 s sim-time, capacity
      300 (30 s), each snapshot = typed arrays + RNG state + step index;
      memory: 500 entities × 104 B × 300 ≈ 15.6 MB cap, configurable,
      oldest evicted; smaller scenes keep proportionally longer history
      up to 120 s (capacity by bytes, budget 16 MB default).
- [ ] Scrub: dragging timeline restores nearest snapshot then steps
      forward deterministically to target (max 12 steps at 120 Hz from
      a 10 Hz keyframe — imperceptible); release resumes or stays paused
      per prior state.
- [ ] Branch: editing or pressing play from a rewound point truncates
      future snapshots and records a branch marker; undo can return to
      pre-branch state once (documented, tested).
- [ ] Hash check: restore+replay reproduces identical state hash
      (section 13) — the core determinism proof.

### 6.6 Commands + undo/redo

- [ ] Every edit is a command object with `apply`/`invert` on IR;
      stacks capped at 200; drag moves coalesce within 300 ms into one
      undo step; property sliders coalesce until release.
- [ ] Commands validate before applying (mass >0, finite numbers,
      ranges per config); invalid → localized human error + no state
      change (transactional). Extreme values clamped with explanation
      toast, e.g. velocity cap 1,000 m/s in mechanics-scale scenes.
- [ ] Undo/redo while running: allowed for property edits; structural
      edits (add/remove body) auto-pause, apply, offer resume — never
      mutate solver mid-step.

### 6.7 Probes + graphs + export

- [ ] Probe config per entity: quantities (x,y,z,|v|,|a|,KE,PE,E),
      sample every step, stored in Float64 ring (capacity 36,000 =
      5 min at 120 Hz) per quantity; graph reads downsampled view.
- [ ] Downsampling: min/max bucket decimation to canvas width (preserves
      peaks, unlike stride sampling); hover readout shows true sample.
- [ ] Graph component: axes with SI unit labels, auto-range with
      hysteresis (no jitter), legend with entity color, freeze button,
      fa/en labels, RTL: time axis stays left→right (scientific
      convention) with localized axis titles — documented decision.
- [ ] CSV export: header with units + scene name + dt + integrator,
      rows `t_s,entity,quantity,value`; ≤5 MB default (decimate with
      note if larger); numbers full precision, dot decimal always.

### 6.8 Persistence

- [ ] Save format `.physia.json` (IR + metadata); desktop via Tauri
      dialog/fs, web via download + IndexedDB library; same bytes.
- [ ] Autosave every 30 s when dirty + on pause/close; 3 rotating
      backups (`autosave.1/2/3`), corrupt primary → load newest good
      backup + clear localized message naming what was recovered.
- [ ] Import newer-version file: warn, load what's understood, list
      skipped items; import >10 MB or >5,000 entities: refuse with
      human explanation (zip-bomb/DoS guard), app stays responsive.

## 7. Architecture / data models / interfaces

```ts
// src/sim/ir.ts
export interface SceneDocument {
  readonly schemaVersion: 1;
  readonly id: string; readonly name: string;
  readonly createdAt: string; readonly modifiedAt: string; // ISO, metadata only
  environment: { gravity: Vec3; airDensity: number; // kg/m^3, 1.225 default
                 dtHz: 60 | 120 | 240; integrator: IntegratorId; seed: number };
  entities: EntityIR[]; constraints: ConstraintIR[]; probes: ProbeIR[];
  camera: { target: Vec3; distance: number; azimuth: number; polar: number };
}
export interface EntityIR {
  readonly id: string; readonly kind: string; // 'projectile' | 'spring-mass' | ...
  name: string; position: Vec3; velocity: Vec3;
  params: Record<string, number>; // validated per kind
  appearance: { shape: ShapeId; size: Vec3; color: string; materialId: string };
}
// src/sim/protocol.ts
export type WorkerRequest =
  | { type: 'load'; doc: SceneDocument }
  | { type: 'advance'; realDtMs: number; timeScale: number }
  | { type: 'stepOnce' } | { type: 'restore'; snapshotId: number }
  | { type: 'command'; cmd: SerializedCommand };
export interface WorkerStateReply {
  type: 'state'; stepIndex: number; simTime: number; alpha: number;
  transforms: Float64Array; // stride 13/entity, transferable
  droppedMs: number; hash: string;
}
```

Layering: IR + solvers import nothing from React/Three/DOM (lint-enforced
import boundary) so headless tests and worker share exact code.

## 8. Algorithms / formulas

- Accumulator: `acc += min(frameDt, 250ms) * timeScale`;
  `while acc >= dt && steps < maxSteps: step(dt); acc -= dt`;
  `alpha = acc / dt`; dropped = leftover beyond maxSteps, reported.
- Projectile analytic (no drag): `x = x0 + vx t`,
  `y = y0 + vy t + ½ g t²`, range `R = v² sin2θ / |g|`,
  apex `H = (v sinθ)² / (2|g|)`, flight time `T = 2 v sinθ / |g|`.
- Spring: `a = -(k/m)(x - x0) - (c/m) v`; period `T = 2π√(m/k)`;
  energy `E = ½ m v² + ½ k (x-x0)²`; symplectic Euler energy error is
  bounded/oscillatory, explicit Euler grows — test asserts the difference.
- RK4 classic 4-stage on state vector; local error O(dt⁵).
- State hash: FNV-1a 64-bit over state doubles quantized to 1e-9,
  hex string; same seed+inputs ⇒ same hash across runs/machines
  (IEEE-754 double ops in fixed order; no parallel reductions).
- Units: SI internally always (m, kg, s, N, J); display formatting
  (cm, km/h, kJ) is view-only, conversion factors in config.

## 9. UI/UX specifics

- Time cluster floating bottom-center glass: rewind, play/pause, step,
  speed segmented (0.1/0.25/0.5/1/2/4×), sim clock readout `t = 3.42 s`
  tabular numerals; timeline scrubber appears on hover/focus of cluster
  or when paused — hidden during calm play (tidy rule).
- Inspector (right, slides over canvas): selected entity numeric fields
  with units, validated inline; Beginner mode shows 3 fields max,
  Advanced reveals integrator/dt/seed.
- Graph panel bottom-inline-start, collapsible to a pill; default shows
  one quantity; adding quantities is one tap in legend, not a dialog maze.
- All controls keyboard reachable; Space toggles play only when canvas
  or body focused (never hijacks button Space activation).

## 10. Graphics specifics

- Renderer receives interpolated transforms each frame; trails (stage 01
  ribbon) fed from probe positions at 60 Hz max, length configurable.
- Velocity/acceleration arrows from analytic state, token colors,
  length ∝ magnitude with labeled scale (e.g. 1 m arrow = 10 m/s),
  toggleable, off by default in Beginner.
- Ghost marker at analytic predicted position (projectile) in Advanced:
  visual honesty — solver vs formula divergence is visible, not hidden.

## 11. Edge cases / failure modes

- NaN/∞ injection via edited params or corrupt file: validator rejects;
  solver asserts finite state each step in dev, and in production a
  non-finite entity is frozen + flagged with human error, scene survives.
- dt change mid-run: allowed only while paused; snapshots invalidated
  with explanation; determinism hash baseline resets (documented).
- Rewind across save/load boundary: snapshot serialized in autosave
  (latest only) so restore after reload reproduces hash (tested).
- Clock skew / huge frame dt (sleep/wake): clamp handles; sim does not
  fast-forward through the night.
- Undo spam / redo after branch: stacks stay consistent; property test
  with random command sequences asserts IR validity after every op.
- Worker unavailable (old WebView): main-thread fallback, same results,
  perf toast; tests run solver both ways, hashes must match.

## 12. Tests + numeric acceptance criteria

| Check | Criterion |
|---|---|
| Projectile no-drag vs analytic | position error ≤1e-6 m over 10 s at dt=1/120 RK4 |
| Projectile range/apex | within 0.01% of formula for 5 (v,θ) cases |
| Spring period | measured within 0.1% of 2π√(m/k), 3 (m,k) cases |
| Energy drift symplectic | \|ΔE/E\| ≤0.5% over 60 s, no secular growth (slope test) |
| Determinism | 10,000 steps ×3 runs (worker, main, headless) → identical hash |
| Rewind/replay | restore at t=5 s, replay to 10 s → hash equals original t=10 s |
| Save/load round-trip | byte-identical canonical JSON; migration fixture passes |
| Corrupt file recovery | truncated/garbage/newer-version fixtures: no crash, correct warnings |
| Undo/redo property test | 1,000 random ops: IR always valid, undo-all = initial doc |
| Probe/CSV | exported values match analytic samples ≤1e-9; header units present |
| Perf | 500 analytic entities: step ≤1.5 ms CPU; state transfer ≤0.3 ms |
| Screenshots | time cluster + graph + inspector, fa/en, light/dark (6 shots) |

## 13. Performance budgets

- Sim step (analytic systems) ≤2 ms of the 16.6 ms frame at 500 entities;
  Rapier stage 03 gets its own budget inside the same envelope.
- Snapshot capture ≤0.5 ms (memcpy typed arrays); scrub restore+catch-up
  ≤4 ms; autosave serialization off the frame path (idle callback /
  worker), file write async, never blocks stepping.
- Memory: snapshot ring ≤16 MB default, probe rings ≤8 MB, IR ≤2 MB for
  500 entities; asserted in perf test with `performance.memory` where
  available, else by construction math in test.

## 14. Accessibility / i18n

- Time controls labeled fa/en; sim clock + selected-entity readouts in
  an `aria-live="off"` region updated on demand (button "read values")
  — never a screen-reader flood at 60 Hz.
- Graph has text alternative: min/max/current per series in a table
  toggle; color is never the only series distinguisher (dash patterns).
- Numbers in readouts: locale digits per settings, units always SI
  symbols (m/s, J) with localized unit names in tooltips.

## 15. Risks

- Determinism across JS engines (Math.sin etc. not bit-identical):
  hash tests run in CI Chromium + Node; cross-engine bit-equality is
  explicitly **not** promised to users — same-machine replay is.
  Document honestly in `docs/deep/02`.
- Worker + Tauri asset protocol quirks: prove in stage's first task
  with a hello-worker on all 3 OS builds before building on it.
- IR design regret when Rapier lands: constraints/entities kept generic,
  stage 03 may add schema v2 with migration — budget that, don't fear it.

## 16. Definition of done + evidence required

1. Pushed commit hash(es); green CI URL (unit incl. analytic/determinism/
   property tests, screenshots, budgets, 3-OS builds).
2. Numbers: analytic errors, energy drift, hash equality runs, step ms
   at 500 entities, snapshot memory math vs measured.
3. Screenshots: projectile + spring demo with vectors/graph/time cluster,
   fa (RTL) and en, light and dark.
4. Manual note: killed worker → recovered; corrupted autosave → backup
   loaded; rewind/branch/undo exercised on desktop build.
5. Deviations + follow-ups for stage 03 (Rapier solver interface gaps).

## 17. Follow-up contract for stage 03

- Rapier solver implements the section-7 interface without changing
  worker protocol, snapshot ring, or probe pipeline; gaps found while
  integrating are fixed in the core with tests, not worked around in
  the lab.
- Schema additions for rigid bodies/constraints are additive in v1 if
  possible; a v2 bump requires migration fixture + round-trip test.
- Experiment/mission content format is defined in stage 03, but its
  checks consume only probe/state APIs from this stage.
