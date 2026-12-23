# Stage 04 — Sandbox Builder

> Read first: `AGENTS.md`, docs 00, 02–05, 07–10, 17, 19, 21, 22, and
> `docs/deep/03-mechanics-sandbox.md` (physics reference for this stage).
> This stage only; do not merge with 03 or 05. Thinking level: High.
> Small steps. A stage is done only with pushed commit + green CI +
> `PROGRESS.md` evidence; the agent's own claim is never enough.

## 1. Goal

Deliver the free Sandbox builder: a beginner combines Mechanics tools (and, via a versioned palette registry, tools from later labs) into their own machine or Rube-Goldberg contraption — placed, wired, saved, shared, and re-run deterministically. Canvas owns ≥80% of the viewport, controls are
floating glass panels, home offers at most 3 choices (Play / Learn / Build), and Build lands in a living scene, not a menu wall.

Success in one sentence: a zero-knowledge user drags three objects in, wires one sensor to one action, presses play, watches it work, saves, reopens, and gets identical behaviour — never facing a wall of controls.

## 2. Scope

### 2.1 In scope

- Searchable palette (fa/en): categories, recents, favourites,
drag-to-place and click-to-place.
- Editing: move/rotate/scale gizmos, snap (grid/angle/surface),
multi-select (click, shift-click, marquee), copy/paste/duplicate, grouping, align/distribute, mirror.
- Undo/redo as a branching history tree with named checkpoints and
transactional multi-object edits.
- Logic wiring without code and without a blocks wall: sensors, timers,
counters, comparators, if-then actions, visible wires.
- Versioned scene document (IR): save/load, autosave + backup rotation,
import/export as one shareable file, gallery with thumbnails, version checks and migrations.
- Play/edit boundary: editing never corrupts a running simulation;
running never mutates the saved document.
- Mechanics catalog (section 8) on the Rapier solver from stage 03:
joints, motors, conveyors, springs, ropes, pulleys, impulse emitters under hard safety limits.
- Probes, vector overlays, energy bars, live graphs, CSV export
(stage 03 systems) attachable to any sandbox body.
- Deterministic replay: seed + document + input log reproduces the run.

### 2.2 Non-goals

- No new physics domains: gravity/orbits (05), fluids (06),
waves/optics (07), E&M, thermo, relativity/quantum. The registry must accept their tools later without schema breakage; none are built here.
- No text scripting, no block-programming language, no user code
execution (docs 24). Logic is the fixed node set in section 8.3 only.
- No online gallery, accounts, cloud sync, multiplayer. Sharing is a file.
- No mesh modelling/CSG sculpting; catalogued primitives and compounds
only, per-axis scale on primitives only.
- No soft-body/cloth/fracture. "Breakable" = joints with a break-force
threshold (section 7.6) and nothing more.
- No claims beyond the documented model (section 6.9).

## 3. Prerequisites

| Prerequisite | Source | Must be true first |
|---|---|---|
| App shell, floating panels, dock, inspector | stage 01, docs 02–03 | Canvas ≥80%, panels collapse, RTL mirrors |
| Renderer: WebGL2 + WebGPU enhancement, instancing, LOD, tiers | stage 02, docs 05–07 | Deterministic screenshot mode; tier budgets in CI |
| Rapier bodies/joints/CCD/sleeping/materials | stage 03, docs 08, 10 | Analytic mechanics tests green |
| Fixed-dt sim core, snapshots, probes/graphs | stage 03, docs 09, 19 | 60/120/240 Hz + interpolation; rewind hash-checked |
| Scene IR v1 + migrations | stage 01, docs 04 | Corrupt save falls back to last good backup |
| i18n fa/en, glossary, a11y baseline | docs 21 | No blank strings in release; focus visible |
| Typed config for every tunable | docs 00, 07 | No magic constants in UI code |

Missing/red prerequisite = blocker to report, not work to absorb here.

## 4. Detailed tasks (in order, each small and testable)

1. **Palette registry.** `toolId → {category, icon, i18n keys, default
params, param schema, spawn factory, solver binding, thumbnail}`. Later labs register tools; sandbox never hard-codes a lab list. Unknown `toolId` on load → labelled placeholder ghost (section 12).
2. **Scene document v2.** Groups, wires, logic nodes, checkpoint meta,
per-object param overrides. Write v1→v2 migration + fixture test before any UI work.
3. **Edit interaction.** Raycast picking (instanced bodies included),
hover highlight, selection outline, gizmos with axis/plane handles, snap toggles, numeric entry in inspector.
4. **Multi-select & transforms.** Screen-space marquee, shift-toggle,
group transform about centroid, align/distribute/mirror, duplicate with offset, copy/paste across scenes via clipboard JSON.
5. **History tree.** Command-pattern edits, human fa/en labels,
branching after undo, named checkpoints, tree panel with current node highlighted.
6. **Logic & wires.** Node model (7.4), bezier wires, port-type checks
(signal/number/boolean), evaluation order, cycle detection with a human explanation, live signal pulse along wires in play mode.
7. **Play/edit boundary.** Play clones the document and builds solver
state; Stop restores the exact pre-play document (hash-equal). "Keep result" bakes final transforms into a new history branch.
8. **Catalog completion.** Every object in 8.1–8.2 spawns, edits,
simulates, saves, reloads; inspector forms are schema-generated, never hand-built per object.
9. **Gallery & sharing.** Local gallery, deterministic thumbnails,
rename/duplicate/delete, export `.physia`, import with version/size/schema validation, starter scenes (8.4).
10. **Autosave & recovery.** Debounced autosave, rotating backups
(count from config), crash-recovery prompt, corrupt-file fallback.
11. **Performance pass.** Instancing, merged statics, spatial-hash
picking, batched wires; benchmark scenes (section 14) into CI.
12. **Polish.** Spring-physics panel motion, empty-state guidance,
first-run tour (≤5 steps, skippable/resumable), screenshots fa/en × LTR/RTL × Low/High.

## 5. Architecture

### 5.1 Layering (docs 04, filled in here)

- **Document**: scene IR is the single source of truth. UI edits are
commands on the document; renderer and solver are projections. Rendering never mutates simulation; simulation never mutates document.
- **Editor**: selection, gizmos, palette, history, wiring. Pure TS,
headlessly testable; no Three.js types leak in (plain `[x,y,z]`).
- **Solver**: Rapier in a Web Worker. Editor sends a compiled solver
scene; worker returns state/events at fixed dt. Logic nodes evaluate in the worker in lockstep with physics, so sensor timing is deterministic, not frame-rate dependent.
- **Render**: Three.js graph from IR + interpolated solver state.
WebGL2 baseline, WebGPU enhancement, identical graph both paths.

### 5.2 One edit, end to end

`pointer → raycast pick → command → validate (schema, clamps, wire types) → apply to document → push history node → incremental re-render → autosave debounce`. Validation failure = human sentence + fix-it button; document untouched (transactional).

### 5.3 Play, end to end

`Play → clone document → compile solver scene → worker steps fixed dt (default 120 Hz, config) → events + snapshots → render interpolation → probes/graphs`. Stop discards solver state. Deterministic mode fixes seed and dt and disables adaptive substepping (docs 09).

## 6. Physics model (full treatment: deep/03)

### 6.1 Rigid bodies

Newton–Euler per body: `ΣF = m·a`, `Στ = I·α + ω × (I·ω)`, Rapier sequential impulses, warm starting, sleeping islands, CCD for fast bodies. Materials: friction `μ`, restitution `e`, density `ρ`; mass is derived (`m = ρ·V`) unless explicitly overridden, then density becomes the derived
displayed value. Zero/negative mass is schema-impossible (clamped with explanation).

### 6.2 Gravity

Uniform vector `g`, default `(0, −9.81, 0)` m/s²; presets Earth 9.81, Moon 1.62, Mars 3.71, Jupiter 24.79, zero-g. Flat-field approximation, labelled as such; true N-body gravity is stage 05, never faked here.

### 6.3 Contacts

Coulomb friction `|F_t| ≤ μ·F_n` (static/kinetic where preset gives both); restitution `e ∈ [0,1]` scales normal relative velocity. Check: 30° incline, `μ_k = 0.20` → `a = g(sin30° − μ_k cos30°) = 9.81(0.500 − 0.173) ≈ 3.21 m/s²`.

### 6.4 Springs, ropes, joints, pulleys

- Spring `F = −k(x − x₀) − c·v_rel`, energy `½k(x−x₀)²`.
Example: `k = 200 N/m`, stretch `0.10 m` → `F = 20 N`, `U = 1.0 J`.
- Rope: taut-only distance constraint (inextensible idealisation);
sag comes from segmenting into a chain (`ropeSegments` config).
- Hinge/slider/fixed: Rapier joints, optional motor (target ω, max τ)
and angle/translation limits.
- Pulley: ideal (massless, frictionless) by default, optional wheel
inertia. Atwood `m₁=3, m₂=2 kg` → `a = g(m₁−m₂)/(m₁+m₂) = 1.962 m/s²`.

### 6.5 Motors, conveyors, impulse emitters

- Motor: `τ = clamp(k_p(ω*−ω), ±τ_max)`; power readout `P = τ·ω` so
energy input is visible and honest.
- Conveyor: surface-velocity boundary condition; friction drives
bodies toward belt speed. Speed/direction editable.
- Impulse emitter: one-shot radial impulse `J(r) = J₀·max(0, 1 − r/R)`,
hard caps `J₀ ≤ config.maxImpulse`, `R ≤ config.maxBlastRadius`. Labelled an impulse model, not combustion. Caps are schema clamps.

### 6.6 Drag (optional; off in beginner mode)

`F = −½ρ_air C_d A |v| v`. Example: 1 kg sphere `r = 0.10 m`, `C_d = 0.47`, `ρ_air = 1.225` → terminal velocity `v_t = √(2mg/(ρ C_d A)) ≈ 32.9 m/s`. Drag off ⇒ projectile range matches the vacuum formula exactly, and the UI says drag is off.

### 6.7 Energy/momentum bookkeeping

`KE = Σ(½mv² + ½ωᵀIω)`, `PE = Σmgh + Σ½k(x−x₀)²`, total, drift since play start, `p = Σmv`. Drift is displayed, not hidden; deep/03 §9 explains solver energy behaviour.

### 6.8 Determinism

Fixed dt, seeded RNG (emitter jitter only, default off), ordered logic evaluation, no wall-clock inputs in the worker. Same document + seed + input log ⇒ identical state hash at every snapshot (tested, §13).

### 6.9 Honest labelling

Each approximation is labelled where met: uniform gravity, ideal pulley, impulse-not-explosion, inextensible rope, rigid bodies. Inspector "Model" section: one plain fa/en sentence per object plus glossary link (docs 21).

## 7. Data models

### 7.1 Scene document (IR v2)

```ts
interface SceneDoc {
  schemaVersion: 2;
  id: string;
  name: { fa: string; en: string } | string;
  createdAt: string; modifiedAt: string; // ISO, display only
  seed: number;
  environment: Environment; // gravity, drag, air density, floor
  objects: SceneObject[];
  groups: Group[];
  logic: LogicNode[];
  wires: Wire[];
  camera: CameraState;      // saved viewpoint, not simulated
  meta: { author?: string; description?: string; tags: string[] };
}
```

### 7.2 Scene object

```ts
interface SceneObject {
  id: string;
  toolId: string;           // e.g. "mech.ramp"
  name: string;             // auto-numbered, renamable
  transform: { position: Vec3; rotation: Quat; scale: Vec3 };
  params: Record<string, number | boolean | string>;
  material: MaterialRef;    // preset + optional overrides
  groupId?: string;
  locked: boolean; visible: boolean;
  probes: ProbeRef[];
}
```

SI internally (m, rad, kg, s); locale formatting is display-only and never feeds back into the document.

### 7.3 Groups

`Group { id, name, memberIds, transform }`; transform derived from members (centroid, identity rotation) unless user sets a pivot. Nesting ≤ `config.maxGroupDepth` (default 4).

### 7.4 Logic nodes and wires

```ts
type PortType = 'signal' | 'number' | 'boolean';
interface LogicNode {
  id: string; kind: LogicKind;         // section 8.3
  params: Record<string, number | string>;
  boundObjectId?: string;
  position: Vec2;                      // wiring-canvas position
}
interface Wire { id: string; from: PortRef; to: PortRef; }
```

Topological evaluation order computed on edit. Cycles legal only through `delay`/`timer` (one-tick break); otherwise the wire is refused naming the loop members.

### 7.5 History tree

```ts
interface HistoryNode {
  id: string; parentId: string | null;
  label: { fa: string; en: string };
  command: Command;          // serialisable do/undo payloads
  checkpoint?: string;
  createdAt: number;
}
```

Session state, not saved in the scene file. Cap `config.historyMaxNodes` (default 500); pruning never removes the current path.

### 7.6 Solver compilation

Pure function document → solver scene: bodies (mass/inertia from density × geometry), colliders, joints (optional `breakForce`/`breakTorque` → joint removed + event when exceeded), ordered logic program. Compile errors are a fix-it list, never a stack trace.

## 8. Tools / objects catalog

### 8.1 Bodies and structure

| toolId | Object | Key params (SI) | Notes |
|---|---|---|---|
| `mech.box` | Box | size xyz, density | Default 0.5 m, wood |
| `mech.sphere` | Ball | radius | Rolling-friction preset |
| `mech.cylinder` | Cylinder/wheel | radius, height, axis | Wheel = + hinge preset |
| `mech.capsule` | Capsule | radius, length | |
| `mech.ramp` | Ramp/wedge | length, height, width | Live angle readout |
| `mech.wall` | Wall/platform | size, static toggle | Static by default |
| `mech.plank` | Plank/beam | length, thickness | Seesaw-ready |
| `mech.cone` | Cone | radius, height | |
| `mech.compound` | Compound body | member list | Group + "make one body" |
| `mech.container` | Open bin | size, wall thickness | 5 colliders, 1 object |

### 8.2 Mechanisms and fields

| toolId | Object | Key params | Model |
|---|---|---|---|
| `mech.spring` | Spring | k, rest length, damping | §6.4 |
| `mech.rope` | Rope/chain | length, segments | Taut-only |
| `mech.hinge` | Hinge | axis, limits, motor ω*, τ_max | Joint |
| `mech.slider` | Slider | axis, limits, motor | Joint |
| `mech.fixedJoint` | Weld | breakForce | Rigid attach |
| `mech.pulley` | Pulley + rope | wheel radius, inertia toggle | §6.4 |
| `mech.motor` | Motor | ω*, τ_max | §6.5 |
| `mech.conveyor` | Conveyor | belt speed, direction | §6.5 |
| `mech.impulse` | Impulse emitter | J₀, R, trigger | §6.5, capped |
| `mech.magnet` | Magnet | strength, range, polarity | Inverse-square capped at r_min; labelled simplified, full E&M later |
| `mech.fan` | Fan/wind zone | direction, speed, volume | Drag-model force |
| `mech.gravityZone` | Local gravity | g vector, volume | Overrides uniform g inside |
| `mech.launcher` | Launcher | speed, angle, projectile | Initial velocity; honest projectile after |

### 8.3 Logic nodes

| kind | Ports | Semantics |
|---|---|---|
| `sensor.touch` | → signal | Contact begin with bound body/filter |
| `sensor.zone` | → signal, boolean | Body enters/leaves volume |
| `sensor.speed` | → boolean, number | \|v\| vs threshold |
| `timer` | signal → signal | Delay or periodic pulse (s) |
| `counter` | signal → number, signal | Counts, fires at target, reset |
| `compare` | number,number → boolean | < ≤ = ≥ > with hysteresis ε |
| `gate.and/or/not` | boolean → boolean | Truth table in tooltip |
| `action.impulse` | signal → | Trigger emitter/launcher |
| `action.motor` | boolean/number → | Start/stop/set speed |
| `action.spawn` | signal → | Spawn at marker, cap enforced |
| `action.destroy` | signal → | Remove bound body |
| `action.sound` | signal → | Optional sound; never on load |
| `action.camera` | signal → | Saved viewpoint; reduced-motion aware |
| `delay` | signal → signal | One tick; only legal cycle breaker |

### 8.4 Starter scenes (hand-authored real files, counted from disk)

1. First machine — ramp + ball + sensor + launcher (guided tour).
2. Seesaw balance — plank, fulcrum, unequal masses, torque readout.
3. Domino run — 20 dominoes, counter, camera action at the end.
4. Pendulum clock — rope + bob + timer sync display.
5. Cannon target — launcher, zone sensor, score counter.

UI counts are generated from the file list, never typed by hand.

## 9. UI interactions

- **Palette**: bottom floating dock, category icon tabs, fa/en search
with synonyms; drag onto canvas with ghost preview (placeable vs intersecting, with reason); click- to-place for keyboard/touch parity.
- **Gizmos**: translate/rotate/scale handles, colour-blind-safe axis
option; live numeric delta while dragging; typing a number sets the exact value; `Esc` cancels transactionally.
- **Snap**: grid 0.05/0.1/0.5/1 m, angle 5°/15°/45°, surface snap;
modifier inverts snap temporarily; snap state always visible.
- **Selection**: click, shift-toggle, marquee, `Ctrl+A`, invert,
select-by-type; count + bounding-box size shown; shared-param edits apply to all selected, mixed values show "—".
- **Inspector**: right floating panel over canvas, collapsible;
beginner ≤6 plain controls, Advanced reveals numerics/vectors/solver settings; every control explains itself in one fa/en sentence.
- **Wiring**: dock toggle; nodes as floating chips anchored to their
objects (context never lost); drag port→port; incompatible ports refuse with reason; wires dim off- screen; `Delete` removes.
- **Play mode**: dock morphs to time controls (play/pause/step/speed/
rewind); edit tools hide; grabbing a body = spring constraint, throw preserves velocity; sensor pulses animate along wires.
- **Keyboard**: full shortcut map, `Ctrl+K` command palette (fa/en
fuzzy), arrow nudge (snap step, shift ×10), `Ctrl+Z/Shift+Z`, `Ctrl+D` duplicate, `F` focus, `Space` play/pause.
- **Touch**: one-finger orbit, two-finger pan/zoom, long-press menu,
gizmo targets ≥44 px, no hover-only functionality.
- **Errors**: human sentence + fix-it button; clamps explain
themselves ("Mass can't be zero — set to minimum 0.001 kg", fa/en).

## 10. Graphics and effects

- PBR presets (wood, brushed steel, rubber, ice, glass), HDR
environment, soft shadows, ACES tone mapping, bloom/SSAO by tier (docs 05–06). Default: bright lab, reflective floor, subtle grid, ruler toggle.
- Instancing per (geometry, material); merged static geometry;
selection outline in shader, not duplicated meshes.
- Effects scaled by impact energy and tier: contact dust, metal-impact
sparks, honest spring coil (fixed coil count, pitch = length/coils), rope tube/line by tier, impulse shockwave ring + brief light (photosensitivity-capped flash, docs 21), per-body motion trails.
- Ghost material for placement/paste; invalid = red tint + icon,
never colour alone.
- Wires: batched lines + animated pulse shader in play; logic chips
are DOM (accessible), projected, clustered when zoomed out.
- Deterministic screenshot mode (fixed camera/seed/tier); CI
screenshots fa/en × Low/High for every visual change.

## 11. Algorithms

- **Picking**: BVH statics + spatial hash dynamics; instanced raycast
→ instance id → object id. <1 ms at 1,000 objects (section 14).
- **Marquee**: project AABB centres/corners to screen, containment
test, frustum-culled O(n).
- **History**: inverse-payload commands; gizmo drag coalesces into
one node on release.
- **Logic**: Kahn topological sort on edit; per-tick flat loop over
preallocated port arrays; zero allocation in worker hot loop.
- **Cycle check**: DFS on wire-add; error names the cycle path and
suggests a `delay` node.
- **Thumbnails**: offscreen fixed-camera render framing scene AABB,
512×320, deterministic tier, cached by document hash.
- **Autosave**: 2 s debounce (config), temp file + fsync + rename,
backup rotation, hash-verify on load.
- **Import**: size cap → parse → schema → migrate → toolId check →
clamp report. Failure leaves current scene untouched, names the failed check.

## 12. Edge cases and probable bugs (each needs a test)

- Overlapping placement: ghost warns; solver resolves on play without
explosion; penetration recovery capped; fully-overlapping boxes test.
- Deleting a logic/joint-bound body: dangling wires highlighted,
"needs attention" chip, play allowed with those nodes disabled and labelled; never a crash.
- Undo across play: history and simulation separate; "Keep result"
branches, never rewrites.
- Paste with wires: internal wires remap; external wires dropped with
a notice count.
- Non-uniform group scale over jointed pair: refused with reason.
- Extremes: 10⁶ kg vs 10⁻³ kg stack; 10⁴ m/s body (CCD, clamp +
explanation); spring k=10⁶ N/m (stability warning, deep/03 §8).
- Spawn loop (sensor→spawn→sensor): tier-scaled body cap, rate
limiter, graceful refusal + toast.
- Newer-schema file: "made with a newer Physia" refusal; older
migrates; corrupt JSON → last good backup.
- Unknown toolId: placeholder ghost preserves transform/params,
round-trips on save, excluded from solver.
- Undo/click spam at 100 ops/s: debounced, transactional, tree stays
consistent (synthetic test).
- Tab hidden / GPU context lost / worker crash mid-play: pause,
restore snapshot, toast, never NaN the document.
- RTL mirrors dock/inspector/chips/history; gizmo axes and numeric
fields do not mirror (world/SI space).
- 5,000-object scene: count warning + one-click quality reduction;
editing stays responsive.

## 13. Tests and numeric acceptance

Unit: registry/schema validation, v1→v2 migration fixture hash, history branch/prune/coalesce, logic order + cycle rejection, wire types, command-inverse property test (random commands + undo-all = initial hash).

Physics (analytic; formulas in deep/03):

| Test | Setup | Expected | Tol. |
|---|---|---|---|
| Projectile | v₀=20 m/s, 45°, drag off | R=40.77 m, flight 2.88 s | ±1% |
| Incline | 30°, μ_k=0.20, 2 s | a≈3.21 m/s², x≈6.41 m | ±2% |
| Elastic collision | 2 kg/1 kg, 3/0 m/s, e=1 | v′=1.0/4.0 m/s, p & KE kept | ±1% |
| Pendulum | L=1 m small angle | T≈2.006 s | ±0.5% |
| Spring energy | k=200, x=0.10 m | max KE=1.0 J | ±2% |
| Atwood | 3/2 kg ideal pulley | a=1.962 m/s² | ±1% |
| Torque | 10 N at 0.5 m ⊥ | τ=5.0 N·m | ±1% |
| Terminal velocity | §6.6 sphere, drag on | v_t≈32.9 m/s | ±3% |
| Energy drift | frictionless pendulum 60 s @120 Hz | drift <0.5% | gate |
| Determinism | starter 3, 10 s, two runs | identical hash | exact |
| Logic timing | timer 0.5 s @120 Hz | ticks 60, 120, … | exact |
| Breakable joint | breakForce 50 N ramp | breaks at 50 N | ±5% |

E2E: scripted beginner tour; build-wire-play-save-reopen-replay hash equality; import/export round- trip incl. unknown toolId; corrupt-save recovery; fa/en RTL screenshots; keyboard-only starter scene 1.

## 14. Performance budgets (CI gates, docs 07)

| Budget | Potato | Low | Medium | High/Ultra |
|---|---|---|---|---|
| Frame time | ≤33 ms | ≤20 ms | ≤16.6 ms | ≤16.6 ms |
| Draw calls (1,000 obj) | <80 | <110 | <150 | <250 |
| Dynamic bodies | 150 | 300 | 600 | 1,500 |
| Picking @1,000 obj | <2 ms | <1.5 ms | <1 ms | <1 ms |
| Logic nodes/tick | 200 | 500 | 1,000 | 2,000 |
| Starter scene load | <1.5 s | <1 s | <1 s | <1 s |
| Cold start interactive | <3 s all tiers (docs 00) | | | |

Benchmark fixtures: 600-box collapse, 500 dominoes, logic counter wall, 1,000-object editing scene.
>10% CI regression fails the build. Adaptive tiers with hysteresis; user override wins/persists.
Solver substeps adapt before visuals drop below Low. Zero hot-loop allocations, asserted by harness.

## 15. Accessibility and i18n

- Strings externalised fa/en; CI fails on missing keys; dev fallback
visible, never blank in release (docs 21).
- RTL screenshot-tested; locale numbers/dates; SI + human formatting;
glossary for every physics term in UI.
- Keyboard-only guided build; visible focus; ARIA on
dock/inspector/history; canvas readouts have text alternatives.
- Reduced motion: animations/camera actions instant, no attract
orbit. Photosensitivity guard on impulse flashes.
- Colour-blind-safe gizmo/wire/vector palette; state never colour-only.
- UI scale 80–150%; touch targets ≥44 px.

## 16. Risks

| Risk | Mitigation |
|---|---|
| Palette becomes a cluttered wall | Categories + search + recents; ≤8 dock items before scroll; beginner mode hides advanced |
| Logic grows into a language | Fixed node set; no expressions/variables beyond counter/compare |
| Solver explosions from user stacks | Clamps, penetration caps, stability warnings, NaN guard pauses + names body |
| History memory blow-up | Node cap, branch pruning, delta payloads not scene copies |
| Schema churn breaks shared scenes | Versioned IR, migration fixtures, unknown-tool ghosts, round-trip tests |
| Worker desync makes sensors random | Logic in worker at fixed dt, tick-timestamped events |
| Thumbnails stall UI | Offscreen, debounced, hash-cached, tier-capped |

## 17. Definition of done and evidence

All of the following, evidenced in `PROGRESS.md`:

- [ ] Every §8 object/node spawns, edits, simulates, saves, reloads;
schema-generated inspector.
- [ ] History branching/checkpoints/transactional edits tested.
- [ ] Logic type checks, cycle rules, deterministic tick timing.
- [ ] Play/edit boundary and replay hash-tested.
- [ ] Gallery, import/export, autosave/backups, recovery tested.
- [ ] §13 numeric table green in CI.
- [ ] §14 budgets green; benchmark fixtures committed.
- [ ] Screenshots fa/en × LTR/RTL × Low/High: palette, wiring, play.
- [ ] Keyboard-only build passes; reduced-motion + colour-blind
screenshots; missing-translation check green.
- [ ] Honest-model labels for every §6.9 approximation.
- [ ] No stubs/placeholders/inflated counts; starter count from files.
- [ ] Pushed commit + green CI linked in `PROGRESS.md` with test
counts, screenshot paths, budget numbers.

Reviewer reminder: no stage 05+ physics, no scripting, no online features. Needing them is a blocker to report, not a licence to build.
