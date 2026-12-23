# Stage 12 — Data, graphs, measurement instruments, and reports

> Read first: `AGENTS.md`, `docs/00-vision.md`, `docs/02-ux-ui.md`,
> `docs/03-design-system.md`, `docs/04-architecture.md`, `docs/07-performance.md`,
> `docs/08-physics-engine.md`, `docs/19-data-graphs.md`,
> `docs/21-i18n-accessibility.md`, `docs/22-testing-qa.md`, and the deep spec
> `docs/deep/07-data-graphs-ui-polish.md` (authoritative for this stage).
> This stage only. Do not skip, merge, or pre-build stage 13+ work.
> Thinking level: High. Small steps. Commit + push at stage end; done only
> with pushed commit + green CI + `PROGRESS.md` evidence. Your claim is not evidence.

## 1. Goal

Turn Physia from "a simulation you watch" into "a lab instrument you measure
with": any physical quantity can be probed, recorded over time, graphed live,
fitted to a model, compared against imported data, and exported as CSV, PNG,
or a printable report — without ever covering the canvas, slowing the solver,
or lying about what was sampled.

Success sentence: a school student drops a ball, probes height vs. time,
fits a quadratic, reads `g = 9.81 ± 0.04 m/s²` from the fit, exports a
one-page Persian RTL report with graph, table, and method note, and a teacher
can reproduce every number from the exported raw CSV.

## 2. Scope

- Probe system: attach probes to bodies, fields, circuits, fluids, waves,
  thermodynamics, orbits; scalar, vector-component, and derived quantities.
- Recording engine: fixed-rate sampling decoupled from render and solver
  substeps, ring buffers, sessions, pause/resume, markers/events.
- Graph panel: multi-series time plots, XY (phase) plots, zoom/pan, cursor
  readout, legend, axis/unit handling, log scales, error bars.
- Analysis: descriptive statistics, linear/quadratic/exponential/power/
  sinusoidal fits, residuals, R², parameter uncertainties, derivative and
  integral of a series, smoothing (explicit, reversible, labeled).
- Instruments polish: ruler, protractor, stopwatch, speedometer-style gauges,
  vector readouts, energy/momentum meters — all reading the same probe bus.
- Import: CSV comparison series with column mapping and unit declaration.
- Export: CSV (raw + metadata header), PNG (graph and scene+graph),
  printable report (HTML → PDF via print pipeline), scene-embedded data.
- School mode: uncertainty entry, error bars, significant figures, fit
  quality in plain language fa/en.

## 3. Non-goals

- No spreadsheet editor, no formula language, no pivot tables.
- No cloud sync, accounts, telemetry, or sharing backend; files only.
- No new physics solvers; probes read existing state, never mutate it.
- No chart types beyond time/XY/scatter-with-fit in this stage (no pie/bar
  dashboards — they teach nothing here and bloat the bundle).
- No video export (later stage); PNG stills only.
- No AI-generated conclusions in reports; the report states measurements,
  fits, and method, the human writes the conclusion (free-text field).

## 4. Prerequisites (verify, do not assume)

- Stages 00–11 merged, CI green, `PROGRESS.md` shows evidence per stage.
- Simulation worker exposes a snapshot/state API with simulation time,
  fixed timestep `dt`, and per-body state (position, velocity, forces).
- Scene IR is versioned; this stage adds `probes[]` and `recordings[]`
  references via a migration (see §7), old saves must still load.
- Typed config module exists (`src/config/`); every number in this stage
  (sample rates, buffer caps, fit tolerances) goes there, never inline.
- Design tokens, glass panel component, i18n fa/en, RTL layout exist.
- Deterministic mode (seed + fixed dt) works; recordings must be
  reproducible under it and tests will assert that.

If any prerequisite is missing, stop and report it as a blocker in
`PROGRESS.md` instead of building a parallel workaround.

## 5. Detailed tasks (in order, each a small commit)

### 5.1 Probe bus and quantity registry
1. `src/data/quantities.ts`: registry mapping `QuantityId` → definition:
   label keys fa/en, SI unit, dimension vector, extractor function,
   valid target kinds, typical range hint, formatting precision.
2. Quantities at minimum: position x/y/z, speed, velocity components,
   acceleration magnitude, kinetic/potential/total energy, momentum
   components, angular velocity, force magnitude, torque, temperature,
   pressure, charge, current, voltage, field magnitude (E/B/g), wave
   amplitude/frequency, orbital radius/period estimate, fluid velocity.
3. Extractor signature is pure: `(state, targetId) => number | null`;
   `null` means "not applicable now" (body deleted, circuit open) and is
   recorded as a gap, never as 0.
4. Derived quantities declare their formula in the registry so the UI can
   show "how is this computed?" in one plain sentence fa/en.

### 5.2 Recording engine
5. `src/data/recorder.ts` in/near the simulation worker boundary: samples
   on simulation time, not wall time; sample period configurable
   (default 1/60 s of sim time, options 1/240 … 1 s).
6. Ring buffer per series over `Float64Array` columns (t, value, optional
   uncertainty); no per-sample object allocation.
7. Session model: start/pause/resume/stop, auto-stop conditions
   (duration, sample cap), event markers (collision, user flag, threshold
   crossing) stored with sim time and label.
8. Downsampling for display only (min/max bucket decimation, §9); raw
   buffer is never mutated by display or smoothing.
9. Backpressure: if the main thread falls behind, recorder keeps sampling
   in the worker and ships chunks; dropped-sample counter is exposed and
   must be 0 in tests, shown honestly in dev overlay if not.

### 5.3 Graph panel UI
10. Floating glass panel, dockable bottom or side, collapsible to a strip;
    canvas stays ≥80% visible with panel open at default size.
11. Canvas-2D renderer for plots (not WebGL — crisp text, cheap, printable)
    with devicePixelRatio scaling and a redraw-on-change policy.
12. Interactions: wheel zoom (x, shift=y), drag pan, double-click reset,
    crosshair cursor with per-series readout, click to pin a readout,
    drag-select region → statistics for that region.
13. Legend chips: color, name, live value, eye toggle, remove, fit button;
    colors from the semantic vector palette, color-blind safe option.
14. Axis handling: SI units, human prefix scaling (mm/m/km, ms/s/min),
    nice-number ticks, log scale toggle per axis (guard non-positive data).

### 5.4 Analysis and fitting
15. Statistics: n, mean, median, min/max, stddev, RMS over selection.
16. Fits per §10 with parameter uncertainties and residuals plot toggle.
17. Derivative (central difference, optional Savitzky–Golay) and integral
    (trapezoidal) produce new derived series, labeled with method.
18. Smoothing is a view/derived series, never destructive; original stays.

### 5.5 Instruments
19. Ruler/protractor overlays in 3D with snapped endpoints; stopwatch tied
    to sim time with lap list; gauges bound to any probe quantity.
20. All instruments read through the probe bus so numbers always agree
    with graphs and exports (single source of truth, tested).

### 5.6 Import/export/report
21. CSV export/import per §11; PNG export at 1×/2×/3× with background choice.
22. Report builder: title, author, date, scene summary, graph image,
    data table (first/last rows + sampling note), fit results, method and
    model-limits note, conclusion free text, creator corner footer.
23. Report renders as print-optimized HTML (fa RTL and en LTR), PDF via
    the platform print dialog; no bundled PDF engine dependency.

### 5.7 Persistence and migration
24. Probes and graph layout persist in the scene file; recordings persist
    only on explicit save (they can be large) with size shown before save.
25. IR migration `v(n) → v(n+1)` with fixture files from previous version.

## 6. Architecture

```text
simulation worker ──state snapshots──▶ probe extractors (pure)
        │ sim time, dt                       │ values | null
        ▼                                    ▼
   recorder (ring buffers, markers) ──chunks──▶ data store (Zustand slice)
                                                     │
              ┌──────────────┬───────────────┬───────┴────────┐
           graph panel    instruments     analysis       export/report
           (Canvas 2D)    (DOM + 3D)     (pure TS)       (CSV/PNG/HTML)
```

Rules:
- Data flows one way; graph/analysis never write simulation state.
- Analysis module is pure TypeScript, headless-testable, no DOM imports.
- Recorder lives worker-side; main thread holds display copies only.
- All user-visible strings via i18n keys; numbers via locale formatter.
- No new heavy dependency without a bundle-size note in `PROGRESS.md`;
  fitting and plotting are hand-rolled (small, auditable, deterministic).

## 7. Data models

```ts
type QuantityId = string;              // registry key, e.g. "body.speed"
interface Probe {
  id: string;                          // stable uuid
  targetId: string | null;             // body/circuit/etc; null = global
  quantity: QuantityId;
  label?: string;                      // user rename, else registry label
  colorToken: string;                  // design token, not raw hex
  uncertainty?: number;                // school mode, SI units
}
interface Series {
  probeId: string;
  t: Float64Array; v: Float64Array;    // sim seconds, SI value
  gaps: Array<[number, number]>;       // index ranges of null samples
  unit: string; dimension: Dimension;  // copied at record start
  samplePeriod: number;                // sim seconds between samples
  source: "recorded" | "imported" | "derived";
  derivedFrom?: { seriesId: string; method: string; params: object };
}
interface RecordingSession {
  id: string; startedAtSimTime: number; sceneHash: string;
  seed: number; dt: number; seriesIds: string[];
  markers: Array<{ t: number; kind: string; label: string }>;
  droppedSamples: number;              // must be reported, never hidden
}
interface FitResult {
  model: "linear" | "quadratic" | "exponential" | "power" | "sine";
  params: number[]; paramStdErr: number[];
  r2: number; rmse: number; n: number;
  range: [number, number];             // x-range actually fitted
  warnings: string[];                  // i18n keys, e.g. fit.warn.fewPoints
}
```

Scene IR additions: `probes: Probe[]`, `graphLayout: {...}`,
`recordings: RecordingRef[]` (inline data only if user chose to embed;
otherwise a sidecar file reference with checksum).

## 8. Sampling methodology (honesty contract)

- Sample instant = simulation state after a completed fixed step; the
  recorded `t` is that step's sim time. No interpolation is invented.
- If sample period < solver `dt`, effective period clamps to `dt` and the
  UI says so ("sampling every simulation step, 240 Hz") instead of
  pretending to sample faster than physics exists.
- Pause freezes sim time; recording shows a marker, not stretched data.
- Speed multiplier changes wall time only; sample density in sim time is
  unchanged, so a 4× run produces the same series as 1× (tested).
- Gaps (target deleted, quantity N/A) break the plotted line; statistics
  and fits skip gap samples and report `n` actually used.
- Every export header states: sample period, dt, seed, scene hash,
  Physia version, quantity definitions, and "values are simulated, model
  limits in docs" — reproducibility over marketing.

## 9. Algorithms

- **Decimation for display:** min/max bucket per pixel column preserves
  spikes (a collision peak must never be averaged away); ≤2 points per
  pixel column per series; recomputed on zoom, cached per (series, range).
- **Nice ticks:** Heckbert-style 1/2/5×10^k steps, ≤8 ticks per axis,
  labels formatted with prefix scaling, never `0.30000000004`.
- **Linear/quadratic fit:** weighted least squares via normal equations
  with column scaling; quadratic via centered x to avoid ill-conditioning.
- **Exponential/power fit:** log-linear initial guess → Levenberg–Marquardt
  refinement, max 50 iterations, convergence on relative SSE change <1e-10.
- **Sine fit:** periodogram/zero-crossing initial frequency → LM refine;
  amplitude/phase/offset/frequency reported with uncertainties.
- **Uncertainties:** from Jacobian covariance `σ²(JᵀJ)⁻¹`; if the matrix is
  near-singular, report "uncertainty unavailable" rather than fake digits.
- **Derivative:** central difference; Savitzky–Golay (window 5/7/9,
  poly 2/3) optional; endpoints use one-sided differences, flagged.
- **Integral:** trapezoidal cumulative; units multiply (m/s → m) via
  dimension algebra, shown in the derived series label.
- **Threshold markers:** sign-change detection on (value − threshold)
  with linear interpolation of crossing time, labeled as interpolated.

## 10. Fit quality communication

- Show equation in human form with units, e.g.
  `h(t) = 4.90 t² + 0.02 t + 1.50  (m, s)`, plus `R²`, RMSE, `n`.
- Plain-language verdict fa/en: "fits very well / roughly / poorly —
  try another model" from R² bands defined in config, never hard-coded.
- Residuals mini-plot under the main graph; systematic curvature in
  residuals is the teaching moment, surface it, don't hide it.
- Extrapolation beyond fitted range draws dashed and is labeled.

## 11. CSV format (exact)

```csv
# Physia export v1
# scene: <name>  hash: <sha256-prefix>  seed: 42  dt: 0.0041667
# sample_period_s: 0.0166667  exported: 2026-12-23T19:00:00+03:30
# columns: t_s, ball_height_m, ball_speed_m_per_s
t_s,ball_height_m,ball_speed_m_per_s
0.000000,1.500000,0.000000
```

- UTF-8, LF, `.` decimal separator always (machine-readable), 6+ significant
  digits configurable; gaps = empty field.
- Import accepts `,`/`;`/tab delimiters, optional header, column mapping
  dialog, declared units converted to SI on import, bad rows reported
  with line numbers, never silently dropped.

## 12. UI and motion specifics

- Panel entrance: spring slide+fade 240 ms, stiffness/damping from motion
  tokens; graph line draw-in only on first open (≤400 ms), never on live
  data (live data must not swim). Reduced-motion: instant, no draw-in.
- Live value chips tick with tabular numerals; value changes do not shift
  layout (fixed-width number slots).
- Record button: clear armed/recording/paused states, elapsed sim time,
  sample count, pulsing dot (disabled under reduced-motion/photosensitivity).
- Empty states teach: "Pick a ball, then tap + Probe" with a one-tap
  example that creates a working probe+graph in ≤3 taps.
- RTL: panel docks mirror, legend order mirrors, but graph axes do **not**
  mirror (time still flows left→right; this is a scientific convention,
  documented in the help tooltip fa/en so it never looks like a bug).
- Persian numerals optional in UI; CSV/report tables follow the same
  setting, exported CSV always Latin digits for machine use.

## 13. Graphics pipeline notes (this stage)

- Plots are Canvas 2D; the 3D scene is untouched except probe markers:
  small instanced ring/sprite at probed bodies, colored per series,
  depth-tested, scaled by distance so they stay readable, hidden in
  screenshot-clean mode.
- PNG export composites graph canvas over optional scene capture at the
  same pixel size; no post-processing pass is added for exports.
- Marker/label rendering must not add draw calls per probe beyond one
  instanced draw total (see budgets).

## 14. Numeric budgets (gates, per hardware tier)

Reference tiers: Potato = Intel HD 4000-class iGPU, 4 GB RAM;
Low = UHD 620-class; Medium = Iris Xe / GTX 1050-class;
High/Ultra = discrete GPU. Frame budget 16.6 ms at 60 fps (Medium),
33.3 ms floor at 30 fps (Potato).

| Budget | Potato | Low | Medium | High | Ultra |
|---|---|---|---|---|---|
| Recorder+probe cost / frame | ≤0.30 ms | ≤0.25 ms | ≤0.20 ms | ≤0.20 ms | ≤0.20 ms |
| Graph redraw (8 series, 10k pts each) | ≤6 ms | ≤5 ms | ≤4 ms | ≤3 ms | ≤3 ms |
| Max live series | 6 | 8 | 12 | 16 | 16 |
| Samples/series cap (default) | 120k | 240k | 600k | 1.2M | 1.2M |
| Recording memory ceiling | 24 MB | 48 MB | 96 MB | 192 MB | 192 MB |
| Added draw calls (markers) | ≤2 | ≤2 | ≤2 | ≤2 | ≤2 |
| Fit (10k points, LM) wall time | ≤120 ms | ≤90 ms | ≤60 ms | ≤40 ms | ≤40 ms |
| CSV export 600k rows | ≤2.5 s | ≤2 s | ≤1.5 s | ≤1 s | ≤1 s |

- Sampling never allocates per sample; chunk transfer uses transferable
  `ArrayBuffer`s. GC pause >8 ms during recording = budget failure.
- Graph redraw is throttled to animation frame and skipped when data,
  viewport, and hover state are unchanged.
- Bundle delta for this stage ≤90 KB gzip; report the number.

## 15. Measurement methodology for evidence

- Perf: benchmark scene `bench-data-8series` (8 probes, 60 s sim at
  240 Hz sampling) run headless in CI; record p50/p95 frame time, recorder
  cost, redraw cost, heap delta; compare to §14, fail on >10% regression.
- FPS traces: 30 s trace per tier profile (simulated throttling in CI,
  real weak laptop for manual QA), saved as JSON artifact + summary table.
- Correctness: analytic scenes — free fall (fit recovers g within 0.5%),
  pendulum period, exponential decay (RC circuit), sine (wave lab) —
  each asserting fitted parameters against theory with stated tolerance.
- Screenshots: graph panel fa/en × light/dark × docked/floating, fit
  dialog, report page 1, empty state, at Low and Medium tiers.

## 16. Edge cases and probable bugs

- Body deleted mid-recording → gap + marker, series stays exportable.
- Quantity becomes NaN (solver blow-up) → sample rejected, marker
  "invalid value", user told which body/quantity, never plotted as 0.
- Extremely long recording hits cap → oldest-data policy is explicit:
  stop with message by default; ring-overwrite only if user opted in.
- Log scale with zero/negative values → those points clipped + counted
  in a footnote, axis never silently switches back to linear.
- Fit on <3 points, constant series, all-gap selection → human error
  with fix-it action, no NaN parameters ever rendered.
- Duplicate probe (same target+quantity) → allowed only with distinct
  label; legend disambiguates; export column names stay unique.
- Import CSV with Persian digits or `٫` decimal separator → normalized
  on import with a note; export remains machine format.
- Clock/speed changes, pause, tab hidden, worker restart mid-recording →
  session survives from last snapshot, gap marked, counter honest.
- Undo/redo of probe creation while recording → recording keeps its own
  series identity; undo never corrupts buffers (transactional).
- Report with 16 series → table truncates with explicit "full data in
  CSV" note; report never exceeds sane page count silently.

## 17. Tests

- Unit: registry extractors, dimension algebra, decimation spike
  preservation, ticks, each fit vs. synthetic known-parameter data
  (noise-free recovery to 1e-6 relative; seeded-noise within stated σ),
  derivative/integral vs. analytic functions, CSV round-trip, import
  error reporting, migration fixtures.
- Integration: record free-fall scene deterministically twice → identical
  series hash; 1× vs 4× speed → identical series; delete-body gap flow;
  probe→graph→fit→export→re-import equality.
- E2E: beginner path — open example, add probe, record, fit, export
  report — keyboard-only variant included.
- Visual: screenshot suite §15; RTL mirroring asserted by screenshot diff.
- Perf: §15 benchmark as CI gate; allocation test on recorder hot loop.

## 18. Accessibility and i18n

- Every graph has a text alternative: auto summary ("height falls from
  1.50 m to 0 in 0.55 s, minimum at end") + data table view toggle.
- Cursor readout reachable by keyboard (arrow keys move cursor, values
  announced via live region, throttled to avoid screen-reader spam).
- Color is never the only encoding: series also differ by dash pattern
  option and legend label; color-blind palette toggle.
- All strings fa/en, glossary terms (fit, residual, uncertainty) with
  one-line plain explanations; missing-translation CI check stays green.
- UI scale 80–150% without panel overlap; focus visible on all controls;
  dialogs trap focus and return it on close.

## 19. Risks and mitigations

- **Scope creep into spreadsheet** → non-goals §3 enforced in review.
- **Fit numerics fragile on real data** → column scaling, centered x,
  LM safeguards, synthetic+analytic test corpus before UI polish.
- **Memory blow-up on long recordings** → caps §14, size shown pre-save,
  display decimation separate from raw storage.
- **Graph panel crowds canvas** → dock/collapse defaults, ≥80% canvas
  rule checked by screenshot at 1280×720.
- **Honesty drift** (smoothed/interpolated data presented as raw) →
  labeling rules §8/§10 are acceptance criteria, not suggestions.

## 20. Done + evidence

Done means all of: tasks §5 complete, tests §17 green locally and in CI,
budgets §14 met with traces §15 attached, screenshots §15 reviewed,
`PROGRESS.md` updated with commit hash, CI run link, test counts,
benchmark table, screenshot paths, bundle delta, and known limitations.
No stubs, no placeholder panels, no inflated series/quantity counts —
counts in `PROGRESS.md` come from the registry and test output.
