# Stage 03 — Mechanics lab (Rapier rigid bodies, first real lab)

> Read first: `AGENTS.md`, `docs/08-physics-engine.md`, `10-mechanics.md`,
> `09-simulation-core.md`, `18-missions-learning.md`, `02-ux-ui.md`,
> `docs/deep/01-graphics-renderer.md`, `docs/deep/02-simulation-core.md`.
> Depends on stages 00–02. This is the first lab a beginner touches;
> it sets the quality bar every later lab must match.

## 1. Goal

Mechanics you can grab: Rapier (WASM) rigid-body dynamics inside the
stage-02 core — bodies, joints, materials, forces — with vector overlays,
energy bars, free-body diagram mode, 10 hand-authored guided experiments,
checkable missions, and a small sandbox palette. Analytic comparisons
(measured vs textbook formula, error %) are shown honestly in-app.
First success for a zero-knowledge beginner in under 5 minutes, unaided.

## 2. User value

- The core promise becomes real: drag a ball, throw it, watch energy
  bars trade height for speed, break a tower, rewind, try again.
- Students see Newton's laws measured, not asserted: pendulum period,
  collision momentum, friction angle — each with formula and error %.
- Teachers get missions with automatic checking and CSV/graph evidence
  (stage 02 pipeline) instead of screenshots of a cartoon.

## 3. Scope

In scope:

- Rapier integration as a stage-02 `Solver`: world, rigid bodies
  (dynamic/kinematic/fixed), colliders (box, sphere, cylinder, capsule,
  convex hull, compound), CCD for fast bodies, sleeping, islands.
- Joints: hinge (revolute), slider (prismatic), spring, rope (max-distance),
  fixed, ball-and-socket; motors on hinge/slider with speed/torque limits.
- Materials: density/friction/restitution presets (ice, wood, steel,
  rubber, glass, foam) with editable Advanced values; combine rules
  documented (friction: geometric mean — Rapier default, stated in UI).
- Interaction: grab/drag with spring constraint, throw with release
  velocity, push/impulse tool, freeze/unfreeze body, duplicate/delete.
- Overlays: velocity/acceleration/net-force arrows (token colors),
  free-body diagram mode (per-force arrows labeled gravity/normal/
  friction/applied), energy bars KE/PE/total per selected body + system.
- 10 guided experiments (section 6.6), each: goal, steps, live measured
  vs analytic, "why" explanation fa/en, reset. Missions: ≥12 checkable
  goals across experiments + sandbox (section 6.7).
- Sandbox palette (mechanics subset): ramp, wall, ball, box, spring,
  rope, pulley (hinge+rope), motor wheel, conveyor (surface velocity),
  impulse "explosive" with hard safety caps. Place/rotate/scale via
  gizmo-lite (drag + numeric fields), snap 0.1 m / 15° toggleable.
- Lab home entry: Play opens mechanics free scene (tower + ramp + balls,
  alive immediately); Learn lists experiments as a gentle path.

## 4. Non-goals

- No soft bodies, cloth, fluids, fracture (later labs/stages); deformation
  is visual hint only (squash on impact scaled by energy, labeled visual).
- No vehicle controller, no character controller, no ragdolls.
- No user scripting/code blocks; no multiplayer; no cloud gallery yet.
- Explosive is an impulse tool with caps, not a weapons simulation:
  no shrapnel lethality modeling, copy stays playful and physical.

## 5. Prerequisites

- Stages 00–02 green: renderer instancing/LOD/post, IR + worker +
  snapshots/undo/probes/graphs, fa/en shell.
- `@dimforge/rapier3d-compat` (or `-deterministic-compat` if size/perf
  allow — decision recorded with evidence) pinned exact; WASM loaded
  lazily with the lab chunk; init failure → human error + retry, and
  analytic stage-02 scenes still work.
- Content authoring format from `docs/20-content-authoring.md` if present;
  else experiment definitions are typed TS data files in
  `src/labs/mechanics/experiments/` — hand-authored, reviewed, no
  generated filler counts.

## 6. Detailed task checklist

### 6.1 Rapier solver adapter

- [ ] `RapierSolver implements Solver` (stage 02 interface): build world
      from IR, step at fixed dt (default 1/120; solver substeps = 1 at
      120 Hz, 2 at 60 Hz config), snapshot = Rapier `world.takeSnapshot()`
      bytes + step index, restore via `World.restoreSnapshot`.
- [ ] Determinism: fixed dt, sorted entity creation order (by IR id),
      no parallel island nondeterminism claims — document that Rapier
      cross-platform bit-determinism needs the deterministic build;
      same-machine replay hash is the tested guarantee.
- [ ] Units: metres/kg/seconds; gravity default −9.81 m/s² (editable
      Advanced: Moon 1.62, Mars 3.71, Jupiter 24.79 presets + custom).
- [ ] Body params validated/clamped: mass 0.01–10,000 kg, density
      10–20,000 kg/m³, friction 0–2, restitution 0–1, linear/angular
      damping 0–10; clamps explained by toast, never silent.
- [ ] CCD enabled per-body when speed × dt > 0.5 × smallest dimension
      (auto) or manually; tunneling detector in dev overlay counts
      bodies crossing thin colliders between steps.
- [ ] Sleeping: enabled, thresholds in config (linear 0.05 m/s,
      angular 0.05 rad/s, time 0.5 s); sleeping bodies render normally,
      wake on grab/impulse/neighbor impact; sleep state in inspector.
- [ ] Contact events → impact effects queue (flash/sparks/dust scaled by
      impulse, capped particles per tier) + optional soft click sound
      (off by default, volume by impulse, mute in settings).

### 6.2 Bodies, colliders, joints, materials

- [ ] Shape set with correct inertia from density (Rapier computed);
      compound bodies from grouped primitives in IR (one rigid body,
      many colliders); convex hull from point set (Advanced/sandbox).
- [ ] Joint definitions in IR with anchors in local space, limits
      (hinge angle, slider distance), stiffness/damping (spring),
      break force (optional, joint breaks + event + visual snap).
- [ ] Material presets table (density kg/m³, friction μ, restitution e):
      ice (917, 0.05, 0.1), wood (700, 0.4, 0.3), steel (7850, 0.3, 0.55),
      rubber (1100, 0.9, 0.8), glass (2500, 0.2, 0.4), foam (60, 0.6, 0.05);
      values shown in inspector with "typical values" honesty note.
- [ ] Visual material ≠ physics material but paired by preset (steel looks
      metallic); user can decouple in Advanced.

### 6.3 Interaction tools

- [ ] Grab: raycast pick (instanced bodies resolve instance→entity id),
      drag on camera-parallel plane (Shift = vertical plane), spring
      constraint stiffness tuned so 10 kg body tracks cursor with
      ≤5 cm lag at 1 m/s; throw velocity = smoothed cursor velocity
      (last 100 ms), capped 30 m/s.
- [ ] Tools dock (bottom floating, ≤7 tools Beginner): Grab, Push
      (impulse arrow drag), Add Ball, Add Box, Ramp, Spring, Erase;
      Advanced adds rope/pulley/motor/conveyor/explosive/hull.
- [ ] Selection: click selects (outline glow + inspector), Esc deselects,
      Delete removes (undoable), Ctrl+D duplicates with 0.3 m offset.
- [ ] Touch: one finger grab/orbit disambiguated by starting on body vs
      empty space; two-finger pinch zoom; long-press = inspector.

### 6.4 Overlays + measurements

- [ ] Arrows: velocity (green), acceleration (blue, finite-difference of
      velocity, smoothed), net force (red, m·a estimate labeled as such);
      scale legend always visible when arrows on; lengths capped 3 m
      with "»" overflow marker.
- [ ] Free-body mode: per-contact force decomposition is approximated
      from contact impulses/dt — label "estimated from contacts" honestly;
      gravity arrow exact (m·g). Toggle per selected body only (tidy).
- [ ] Energy bars: KE = ½mv² + ½Iω², PE = mgh (h above floor datum,
      datum labeled), total; bars animate, numeric J readouts tabular;
      system total + "lost to friction/impacts" cumulative readout.
- [ ] Measured-vs-analytic panel in experiments: formula in plain text
      (not LaTeX dependency), measured value, analytic value, error %,
      and one sentence why they differ (drag, friction, solver dt).

### 6.5 Scene content: free-play starter

- [ ] Starter scene: tower of 12 boxes, ramp + rolling balls, pendulum,
      spring with hanging mass, seesaw — all live on open, ≤60 bodies,
      resets in one tap; attract camera until first input (stage 01).

### 6.6 Ten guided experiments (hand-authored, fa+en, each ≤6 steps)

1. Projectile range vs angle (30°/45°/60°, measured range vs v²sin2θ/g).
2. Free fall + bounce: restitution from bounce-height ratio e=√(h₂/h₁).
3. Inclined plane: slip angle vs μ (tanθ = μ), three materials.
4. Elastic collision, equal masses: velocity exchange, momentum table.
5. Inelastic collision: KE loss measured vs formula.
6. Pendulum period vs length (T=2π√(L/g)), small-angle limit stated.
7. Spring oscillator period vs mass (T=2π√(m/k)), energy bars live.
8. Torque & balance: seesaw masses/distances, τ = r·F, balance check.
9. Center of mass: compound shape, balance on a point, COM marker.
10. Friction & stopping distance: v²/(2μg) vs measured, ice vs rubber.

Each experiment file: id, title, goal, steps[], scene IR, checks[]
(measured quantity, formula fn, tolerance), explanation, common-mistake
hint. A content validator test enforces completeness in fa+en — counts
come from files, never from marketing copy.

### 6.7 Missions (≥12, automatically checked)

- [ ] Examples: "Land the ball in the hoop from 8 m", "Stack 6 boxes
      stable for 5 s", "Pendulum period within 2% of 2.0 s by choosing L",
      "Stop the cart in the zone using friction choice only".
- [ ] Checker runs on probe/state stream, debounced, success = confetti-
      light celebration (reduced-motion safe) + mission marked in local
      progress store; failure hints after 3 attempts, never punishment.
- [ ] Progress persists locally (settings store sibling), exportable JSON.

### 6.8 Sandbox palette (mechanics subset)

- [ ] Place with ghost preview + validity tint (overlap = red, still
      placeable with warning — physics will resolve, user learns);
      rotate 15° steps (R key), scale via inspector numeric fields.
- [ ] Explosive impulse: radius 1–5 m, impulse capped so 1 kg body at
      1 m gains ≤25 m/s; falloff 1/r² labeled; cooldown 1 s; particle
      cap by tier; photosensitivity-safe flash (≤3 flashes/s rule).
- [ ] Save sandbox scene via stage-02 persistence; starter templates:
      "Tower", "Rube-ish chain" (name carefully), "Pendulum row".

## 7. Architecture / data models / interfaces

```ts
// IR extensions (schema v1 additive; bump to v2 only if breaking)
export interface RigidBodyIR extends EntityIR {
  kind: 'rigid-body';
  bodyType: 'dynamic' | 'kinematic' | 'fixed';
  colliders: ColliderIR[]; // compound support
  material: MaterialPresetId | { density: number; friction: number; restitution: number };
  linearDamping: number; angularDamping: number; ccd: boolean | 'auto';
}
export type ConstraintIR =
  | { id: string; type: 'hinge'; a: string; b: string; anchorA: Vec3; anchorB: Vec3;
      axis: Vec3; limitsDeg?: [number, number]; motor?: { speed: number; maxTorque: number } }
  | { id: string; type: 'spring'; a: string; b: string; restLength: number;
      stiffness: number; damping: number } // N/m, N·s/m
  | { id: string; type: 'rope'; a: string; b: string; maxLength: number }
  | { id: string; type: 'slider'; a: string; b: string; axis: Vec3; limits?: [number, number] }
  | { id: string; type: 'fixed'; a: string; b: string };
export interface ExperimentDef {
  id: string; lab: 'mechanics'; titleKey: string; goalKey: string;
  steps: { textKey: string; highlightEntityId?: string }[];
  scene: SceneDocument;
  checks: { quantity: string; formula: (p: Params) => number; tolerancePct: number }[];
}
```

Rapier objects never leak outside `src/sim/solvers/rapier/`; UI and IR
speak only stage-02 types. WASM snapshot bytes are opaque to snapshots ring.

## 8. Algorithms / formulas

- Momentum `p = mv`; elastic 1D: `v1' = ((m1−m2)v1 + 2m2v2)/(m1+m2)`
  (and symmetric); restitution `e = |v_rel'| / |v_rel|`.
- Pendulum `T = 2π√(L/g)` (θ₀ ≤15° for ≤0.5% error; experiment shows
  large-angle deviation honestly at 60° ≈ +7%).
- Spring `T = 2π√(m/k)`; static stretch `Δx = mg/k`.
- Incline slip: `tanθ_slip = μ_s`; stopping distance `d = v²/(2μ_k g)`.
- Torque `τ = r × F`; balance `m₁r₁ = m₂r₂`; COM `Σmᵢrᵢ / Σmᵢ`.
- Grab spring: `F = k(x_target − x) − c·v`, k scaled by mass
  (k = 40·m N/m, c = 2√(k·m)·0.9) for consistent feel across masses.
- Impact effect intensity ∝ contact impulse J; particle count
  `min(cap, round(J × 2))`, flash radius ∝ √J, both tier-capped.

## 9. UI/UX specifics

- Lab layout inherits shell: canvas ≥80%, top bar (lab name, Play/Learn
  toggle, time cluster), bottom tool dock, inspector slides over canvas.
- Beginner default: 7 tools, arrows off, energy bars on for selected,
  numeric fields limited to mass/material/speed with units + steppers.
- Experiment card: floating glass, step dots, one instruction at a time,
  Next disabled until step check passes or user taps "skip step";
  card collapsible to a pill; never covers center of canvas.
- Plain fa/en everywhere; term + one-line explanation on first use
  (e.g. "Friction — the grip between surfaces / اصطکاک — گیر بین سطح‌ها").
- Undo/redo, reset, rewind always one tap/key away; destructive reset
  confirms only if scene was edited (dirty flag), else instant.

## 10. Graphics specifics

- Bodies use stage-01 PBR library; wood/steel/rubber/ice/glass presets
  visually distinct at Low tier too (color+roughness, not texture-only).
- Selection outline: emissive pulse (reduced-motion: static outline);
  grab tether line + target marker; joint visuals: hinge disc, spring
  helix (procedural tube, segment count by tier), rope catenary-ish line.
- Impact dust/sparks instanced particles, pooled, tier caps
  (Potato 200, Medium 2,000, Ultra 8,000 alive); trails optional per body.
- Starter scene screenshots Low/High must look like the same premium lab.

## 11. Edge cases / failure modes

- Stacked-body jitter: solver iterations config (default Rapier),
  sleeping helps; regression scene "tower 5×5" must settle (max body
  speed <0.02 m/s after 3 s) and stay 10 s without collapse.
- Joint explosion (over-stiff spring + light body): stiffness clamp by
  mass ratio guidance, substep hint toast; regression scene included.
- Body tunneling at 100 m/s into 0.1 m wall with CCD auto: must collide
  (tested); without CCD the dev detector reports it, user scene unaffected.
- Mass ratio >1000:1 in a stack: warning in inspector ("very heavy on
  very light can jitter"), solver still stable in regression test.
- Grabbing a body inside a stack / jointed body: spring force capped,
  joint break-force respected, no NaN; release inside geometry resolves
  by depenetration without explosion (max correction velocity capped).
- 500 dynamic bodies: step budget + adaptive tier + sleep; UI warns at
  800 bodies ("scene is heavy") but never hard-crashes; hard cap 2,000.
- WASM load failure / old browser: human error, analytic labs still open.

## 12. Tests + numeric acceptance criteria

| Check | Criterion |
|---|---|
| Free fall 10 m | impact speed within 1% of √(2gh)=14.0 m/s; time within 1% |
| Projectile experiment | range error ≤2% vs analytic at 30/45/60° (no drag scene) |
| Pendulum T (L=1 m, θ₀=10°) | within 1.5% of 2.006 s |
| Spring T (m=1 kg, k=50 N/m) | within 2% of 0.889 s |
| Elastic collision equal mass | velocities swap within 3%; momentum conserved ≤1% |
| Incline slip angle | within 2° of atan(μ) for wood/rubber/ice presets |
| Restitution bounce | measured e within ±0.05 of preset |
| Tower stability | settles <0.02 m/s by 3 s, stands 10 s, hash-replay equal |
| Determinism/replay | 60 s mixed scene rewind+replay hash identical (same machine) |
| Content validator | 10 experiments + ≥12 missions complete fa/en, checks runnable |
| Perf: 200 bodies | solver step ≤3 ms CPU; frame p95 ≤16.6 ms Medium (manual weak laptop) |
| Perf: 500 bodies | step ≤6 ms; Auto tier drops before fps <30 sustained |
| Screenshots | starter, each experiment start (10), FBD mode, fa/en, Low/High ≥16 shots |

Beginner scenario test (scripted Playwright + manual note): open app →
Play → grab/throw ball → open experiment 1 → complete step 1, ≤5 min,
no help text beyond in-app hints.

## 13. Performance budgets

Frame 16.6 ms Medium: Rapier step ≤3 ms (200 bodies), render submit
≤4 ms, post ≤4 ms GPU, UI/probes ≤2 ms, headroom ≥3.6 ms. Potato:
30 fps floor with 100 bodies, no post, blob shadows. Draw calls:
starter scene ≤90 Medium (instanced repeats), triangles ≤700k Medium.
WASM+lab chunk lazy ≤1.2 MB gzip total added; home shell unaffected.
Particle/arrow/trail pools preallocated; zero hot-loop allocation rule
from stage 01 extends to contact-event handling.

## 14. Accessibility / i18n

- Full keyboard path: Tab to dock/inspector, arrows nudge selected body
  (0.1 m, Shift 0.01 m), Enter grab/release equivalent (impulse dialog),
  experiment steps completable without pointer (numeric entry path).
- Readouts (energy, measured vs analytic) available as text table;
  arrows have text equivalents in inspector (vx, vy, vz components).
- Color-blind palette option recolors arrows/bars; bars also labeled
  KE/PE with patterns, never color-only.
- All experiment/mission strings fa+en reviewed for plain language;
  physics terms glossary entries added for every new term.

## 15. Risks

- Rapier snapshot size at 500 bodies vs stage-02 ring budget: measure;
  if >16 MB/30 s, reduce keyframe rate for large scenes (documented
  tradeoff, scrub catch-up steps increase but stay ≤25 steps).
- WASM compat build size/startup on weak PC: lazy load + progress
  shimmer; measure cold lab-open time, budget ≤1.5 s local disk.
- Experiment tolerance too tight for solver dt: tolerances above are
  starting points; loosening requires measured evidence in PROGRESS.md,
  never silent edits to make tests pass.

## 16. Definition of done + evidence required

1. Pushed commit hash(es); green CI URL: unit/integration/content/
   screenshot/budget jobs + 3-OS builds.
2. Numbers table: every section-12 physics check with measured vs
   analytic vs tolerance; step ms at 200/500 bodies; chunk sizes.
3. Screenshots: starter Low/High, 10 experiment starts, FBD + energy
   bars, fa RTL + en — committed baselines, human-reviewed for premium
   look at Low, tidy uncluttered UI, canvas ≥80%.
4. Beginner 5-minute scenario evidence (script result + manual note).
5. Deviations, known solver limits stated honestly, follow-ups listed.

## 17. Follow-up contract for later labs

- Mechanics patterns (experiment file shape, mission checker, measured-
  vs-analytic panel, tool dock, inspector fields) are the template for
  gravity/fluids/waves/EM/thermo labs; later stages reuse components
  and note deviations instead of forking UI per lab.
- Rapier gaps found here (snapshot size, joint limits, CCD cost) are
  recorded with numbers for the sandbox stage, which stresses them most.
