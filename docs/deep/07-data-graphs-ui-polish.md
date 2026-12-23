# Deep spec 07 — Data, graphs, instruments, reports, UI polish, liveliness

> Authoritative deepening for stage 12 (data/reports) and stage 13
> (UI polish/liveliness). Where a stage file and this file disagree, this
> file wins on detail and the stage file wins on scope/order. Read with
> `docs/02-ux-ui.md`, `docs/03-design-system.md`, `docs/19-data-graphs.md`,
> `docs/21-i18n-accessibility.md`, `docs/07-performance.md`.
> Physia in one line: stunning 3D physics lab, WebGL2 + WebGPU enhancement,
> optimized for weak PCs, lively tidy UI, fa/en full RTL, honest physics.

## 0. Design principles (apply to every decision below)

1. **Canvas is the product.** ≥80% of screen at default layout; panels
   float, collapse, dock — never a wall of sidebars.
2. **Beginner first, depth on demand.** Home ≤3 choices (Play/Learn/Build);
   advanced hidden until asked; first success <5 min unaided.
3. **Measurement honesty.** Sampled ≠ interpolated ≠ smoothed ≠ fitted;
   every number states which it is, with units, rate, and method.
4. **One source of truth.** Probes feed graphs, gauges, readouts, exports;
   numbers can never disagree between surfaces.
5. **Motion with manners.** Springs, interruptible, compositor-only,
   reduced-motion and photosensitivity guards are first-class modes.
6. **Persian and English are equals.** Same features, same polish, RTL
   mirrored layout, scientific conventions (graph axes) documented.
7. **Weak-PC budgets are gates.** Every feature below carries a cost and
   a tier rule; Potato is a design target, not an afterthought.

## 1. Quantity registry (complete contract)

### 1.1 Registry entry shape

```ts
interface QuantityDef {
  id: QuantityId;                    // "body.speed", "circuit.current"
  labelKey: string;                  // i18n, fa + en
  explainKey: string;                // one plain sentence fa/en
  formulaKey?: string;               // how derived quantities compute
  unit: string;                      // SI symbol, e.g. "m/s"
  dimension: Dimension;              // {L,M,T,I,Θ,N,J} exponents
  targets: TargetKind[];             // body|circuit|fluid|wave|field|global
  extract(state, targetId): number | null;
  format: { sigFigs: number; prefixScale: boolean };
  typicalRange?: [number, number];   // axis hint only, never a clamp
}
```

### 1.2 Minimum quantity catalogue

| Group | Quantities |
|---|---|
| Kinematics | x, y, z, speed, vx, vy, vz, acceleration magnitude, angular speed |
| Dynamics | force magnitude, Fx/Fy/Fz, torque magnitude, momentum px/py/pz, \|p\| |
| Energy | kinetic, potential (gravitational, declared zero), elastic, total, dissipated estimate |
| Orbits | radius, radial velocity, tangential velocity, period estimate, specific energy |
| Fluids | local velocity magnitude, pressure, density, flow rate at probe |
| Waves/optics | amplitude at point, frequency, wavelength, intensity estimate |
| Electricity | charge, current, voltage, resistance (derived V/I, guarded), power |
| Magnetism/fields | \|E\|, \|B\|, \|g\|, field component along axis |
| Thermodynamics | temperature, pressure, volume, internal energy estimate |
| Global | sim time, total energy, total momentum magnitude, body count |

Rules: derived quantities declare formulas; division-derived quantities
(resistance, period) return `null` near zero denominators instead of
Infinity; potential energy states its reference height in the label
tooltip; "estimate" quantities are named estimates in fa/en, never
presented as exact solver state.

### 1.3 Dimension algebra

- Dimensions are exponent vectors; derivative divides by time dimension,
  integral multiplies, fit parameters inherit units from model + axes.
- Unit prefix scaling (mm/m/km, ms/s/min, mJ/J/kJ) is display-only;
  stored/exported values are always SI base.
- Incompatible-axis guard: plotting two series with different dimensions
  on one axis requires explicit dual-axis opt-in with both units labeled.

## 2. Probe lifecycle

- Create: select body → "+ Probe" (or palette, or one-tap example);
  quantity picker grouped, searchable fa/en, each with explanation.
- Probe marker in 3D: instanced ring + label chip, series color, follows
  body, occluded gracefully (depth test, fade when behind), click marker
  selects series in graph; hidden in screenshot-clean mode.
- Rename, recolor (token palette), duplicate-with-new-label, delete;
  delete during recording ends that series with a marker, keeps data.
- Probe on deleted/renamed target: series persists, probe shows
  "target gone" state with reattach action, never crashes or zeroes.
- Undo/redo covers probe create/delete/rename transactionally; recording
  buffers are outside undo (data is data).

## 3. Recorder (exact behavior)

### 3.1 Timing model

- Sample times are simulation times after completed fixed steps.
- Requested period options: every step, 1/240, 1/120, 1/60 (default),
  1/30, 0.1 s, 0.5 s, 1 s of **sim time**.
- Effective period = max(requested, solver dt) rounded up to whole steps;
  UI displays effective rate honestly.
- Pause: no samples, marker `pause`; resume: marker `resume`; time axis
  shows the gap as break or compressed (user toggle, default break).
- Speed multiplier: no effect on series content (tested 1× vs 4× hash).
- Slow-motion under load (stage 15): sim time still governs; wall-clock
  duration stretches, data unchanged.

### 3.2 Buffers and caps

- Per series: preallocated `Float64Array` columns grown geometrically,
  capped per tier (stage 12 §14); growth copies are amortized, never
  per-sample allocation.
- Cap reached: default stop-with-message; optional ring-overwrite only
  if user enabled it before recording, with persistent on-screen badge.
- Markers: user flag (button/shortcut), collision (impact energy above
  config threshold), threshold crossing (interpolated time, labeled),
  pause/resume, invalid-value, target-gone. Marker list is navigable;
  clicking a marker moves graph cursor + camera focus optionally.

### 3.3 Worker protocol

- Recorder runs worker-side beside solver; chunks (≤4096 samples/series)
  transfer as `ArrayBuffer`s at most every 100 ms or on pause/stop.
- Main thread appends to display buffers; backpressure counter
  `droppedSamples` must stay 0; any drop is surfaced in UI + export.
- Worker restart mid-recording: session resumes from snapshot, gap
  marker `worker-restart`, prior data intact.

## 4. Graph rendering (Canvas 2D, exact)

### 4.1 Why Canvas 2D

Crisp text, cheap on iGPU, identical pixels for PNG/report, no WebGL
context contention with the 3D scene. Redraw only when data/viewport/
hover changes; throttle to animation frame; DPR-aware backing store.

### 4.2 Plot types

- **Time plot** (default): x = sim time, multi-series, gaps break lines.
- **XY plot**: any series vs any series (phase space: x vs vx), points
  connected in time order with direction arrowheads optional.
- **Scatter + fit**: imported or recorded points unconnected, fit overlay.
- **Residuals strip**: under time/scatter when a fit is active.

### 4.3 Decimation

Min/max bucket per pixel column (spike-preserving). At ≤2 points/column
draw raw. Cache keyed by (series version, x-range, width). Decimation
never feeds statistics/fits/exports — those use raw buffers.

### 4.4 Axes, ticks, scales

- Heckbert nice ticks 1/2/5×10^k, ≤8 per axis, prefix-scaled labels.
- Linear default; log per axis with non-positive clipping counted in a
  footnote ("12 points ≤0 not shown on log scale").
- Auto-range with padding, follow-live mode (window scrolls), lock-range,
  fit-to-data, fit-to-selection; manual range entry in Advanced.
- Axis titles: quantity + unit, fa/en; time axis always left→right even
  in RTL (documented convention, tooltip explains).

### 4.5 Interaction

| Input | Action |
|---|---|
| Wheel | zoom x around cursor (Shift: y, Ctrl: both) |
| Drag | pan; Shift+drag: select region → stats |
| Double-click | reset view |
| Hover / arrow keys | crosshair + per-series readout |
| Click | pin readout; click marker: jump |
| Touch pinch / drag | zoom / pan; long-press: readout |

Readout shows t + each visible series value with unit, interpolated
between samples **only** for cursor display and labeled with `≈` when
between samples; pinned readout stores exact nearest sample values.

### 4.6 Legend and series management

Chips: color swatch, dash pattern, name, live value (tabular numerals),
visibility eye, fit, derivative/integral, export-single, remove.
Reorder by drag; dual-axis assignment in Advanced; color-blind palette
+ dash patterns ensure color is never the only encoding.

## 5. Analysis (algorithms, exact)

### 5.1 Statistics

n (valid samples), mean, median, min, max, stddev (sample, n−1, stated),
RMS, range; over full series or selection; gap-aware; units carried.

### 5.2 Fits

Models: linear `a·x+b`, quadratic `a·x²+b·x+c`, exponential `a·e^(b·x)+c`,
power `a·x^b`, sine `a·sin(2πf·x+φ)+c`, plus fixed-exponent variants for
school use (e.g. `h = ½g t²` form via quadratic with b,c free or fixed).

- Weighted least squares when uncertainties present (school mode).
- Linear/quadratic: normal equations with column scaling, x centered.
- Nonlinear: Levenberg–Marquardt, analytic Jacobians, ≤50 iterations,
  convergence rel. SSE Δ <1e-10, parameter bounds where physical
  (f > 0), multi-start for sine frequency from zero-crossing estimate.
- Outputs: params ± std-err (covariance σ²(JᵀJ)⁻¹), R², RMSE, n, range,
  warnings (few points, singular, extrapolation, poor fit).
- Equation rendered humanly with units; verdict bands from config;
  residuals strip; extrapolation dashed + labeled.
- Fit on selection vs full series is explicit; changing selection
  refits only on demand (button), never silently under the user.

### 5.3 Derivative / integral / smoothing

- Derivative: central difference default; Savitzky–Golay windows 5/7/9
  poly 2/3 optional; endpoint handling flagged; unit dimension updated.
- Integral: cumulative trapezoidal; constant of integration stated (0 at
  first sample) and editable in Advanced.
- Smoothing: moving average / Savitzky–Golay as **derived series** with
  method in name; raw series untouched; smoothing never applied to
  exports unless user exports the derived series explicitly.

### 5.4 Peak/threshold tools

Peak finder (prominence threshold from config), period estimate from
peak intervals with spread, threshold-crossing list; results feed
markers and report; algorithms unit-tested on synthetic signals.

## 6. Instruments

| Instrument | Behavior |
|---|---|
| Ruler | two draggable 3D endpoints, snap to bodies/grid, length + Δx/Δy/Δz |
| Protractor | three points or body orientation, degrees/radians toggle |
| Stopwatch | sim-time based, start/lap/reset, lap list exportable |
| Gauge | any probe quantity, arc + digital, range auto/manual, alarm band |
| Vector readout | components + magnitude + angle, semantic colors |
| Energy/momentum meter | stacked bars KE/PE/elastic, total drift indicator |

All read the probe bus; instrument values equal graph/export values at
the same sim time (integration-tested). Instruments are floating chips,
dockable, removable; beginner mode shows at most 2 by default.

## 7. Import / export / report (exact formats)

### 7.1 CSV export

Header comment block (scene, hash, seed, dt, sample period, Physia
version, column definitions with units, model-limits pointer), then
`t_s,...` columns, UTF-8, LF, `.` decimals, gaps empty, digits config.
Single-series and all-series; derived series marked in header.

### 7.2 CSV import

Delimiter sniffing (`,` `;` tab), header detection, column mapping
dialog with preview, unit declaration per column → SI conversion,
Persian digits/`٫` normalized with note, bad rows listed by line number,
imported series visually distinct (hollow markers) and labeled imported.

### 7.3 PNG export

Graph alone or scene+graph composite; 1×/2×/3×; transparent/white/dark
background; filename from scene + date; export never alters live view.

### 7.4 Report

Sections: title/author/date, scene summary (lab, key parameters),
question/hypothesis (free text), method (sampling, instruments, model
+ limits), graph image(s), data table (head/tail + count + "full CSV
attached/separate"), fit results with uncertainties, conclusion (free
text), creator corner footer (Amin, Telegram @mozrd, Rubika @angosht0).
Print HTML, fa RTL / en LTR, A4/Letter, page numbers, table repeats
header; PDF via platform print. No auto-written conclusions.

## 8. School mode

- Uncertainty per probe (absolute or %), error bars on scatter/time
  (toggle, capped rendering cost), weighted fits, significant-figure
  display, fit verdict in plain language, "compare with theory" field
  (expected value → % difference with uncertainty-aware statement).
- Teacher affordances: lock parameters (mission), export includes
  scene hash so submitted data is verifiable against the assignment.

## 9. Layout system

```text
┌ top bar: lab switcher · play/pause · speed · mode · palette · settings ┐
│ inspector (slides over, right in LTR / left in RTL)     graph dock     │
│                         3D CANVAS ≥80%                  (bottom/side)  │
└ bottom dock: tools · probe · record · instruments · more ──────────────┘
```

- Panels: draggable by header (where sensible), dockable, collapsible
  to strip/chip, positions persisted per lab, reset-layout command.
- Narrow/small-window rules: inspector → overlay sheet, dock overflow →
  "more" sheet, graph dock → bottom sheet; canvas rule relaxes with a
  dismissible notice, never silently.
- UI scale 80–150%, density comfortable/compact, both persisted.

## 10. Glass and design tokens (values)

- Panel: surface @72–82% opacity, blur 16–20 px Medium+ / 8 px Low /
  off+opaque Potato, border 1 px @12% fg, radius 16, two-layer shadow.
- Controls radius 10; chips radius full; focus ring 2 px accent + offset.
- Type: Vazirmatn fa / Inter en; scale 12/13/15/18/24/32; fa line-height
  ≥1.5; tabular numerals for live values; subsetted fonts, swap display.
- Color: neutral surfaces, per-lab accent (stage 14 table), semantic
  vector colors fixed, success/warn/error semantic tokens, light+dark
  designed separately, contrast ≥4.5:1 text / ≥3:1 large+icons.
- Spacing 4-pt grid; touch targets ≥40 px (36 compact); dock icons 22 px
  with labels in beginner mode.

## 11. Motion system (exact)

- Springs: gentle (panels, ζ≈1, ~240 ms settle), snappy (dialogs,
  ~200 ms), playful (dock pop, ζ≈0.8, ~260 ms, small elements only).
- Semi-implicit Euler integration, substeps on long frames, velocity
  preserved on reversal; transform/opacity only in hot paths.
- Catalogue: panel slide+fade, dialog scale .97→1, toast edge-slide,
  lab-switch cross-fade+dolly ≤450 ms, mode-toggle stagger ≤30 ms/item
  capped 180 ms, value-flash tint decay 300 ms, coach-mark pulse ≤3 loops.
- Reduced motion: fades ≤80 ms or instant, no dolly/pop/pulse/attract.
- Photosensitivity: no flash >3/s, pulse amplitude capped, guard kills
  pulses/shockwave flashes/attract.
- Input never blocked by animation; Esc/close works mid-transition.

## 12. Command palette (exact)

- Ctrl+K (Cmd+K macOS), index from registries: labs, tools, quantities,
  settings, missions, glossary, scenes; fa+en aliases + transliteration.
- Normalization: fa ي/ی ك/ک, diacritics/ZWNJ-insensitive; Latin case/
  diacritic-insensitive. Scoring: subsequence + word-start/consecutive/
  exact-alias bonuses; recency tie-break; grouped results with shortcuts.
- Empty query: recent + suggested (context: current lab/mode).
- IME-safe: composition Enter does not execute. Open ≤50 ms warm,
  query ≤8 ms @2k entries Medium (stage 13 budgets).
- Advanced-only command in beginner mode: explains + offers mode switch.

## 13. Beginner/Advanced disclosure

Matrix in stage 13 §10 is normative; additions: graph fitting basic in
beginner (linear/quadratic + verdict), full models Advanced; instruments
basic beginner, gauge alarm bands Advanced; quality settings Advanced
with beginner preset (Auto/Pretty/Fast) mapping to tiers.
Mode switch: animated, scene preserved, announced, persisted per lab
with global default; first-run default beginner.

## 14. Attract mode and living background

- Entry: idle 45 s (config) on home or paused lab; guards: not recording,
  no mission timer, no dialog, reduced-motion/photosensitivity off,
  user-enabled. Camera: slow lissajous orbit, eased, 30 fps cap.
- Exit: any key/pointer/wheel/pen/gamepad input, instant, zero state
  change to experiment; attract never advances simulation unless the
  scene was already playing (then it only moves camera).
- Living background: subtle gradient/particle layer behind glass,
  tier-gated, paused hidden/Potato; never behind graph plot area.

## 15. Onboarding, help, feedback

- Coach marks: one at a time, anchored, skip/next/dismiss, resumable
  from help, persisted, never modal, never re-nag.
- First-success path: home → Play → guided experiment with animated
  hints; E2E timed <5 min; hint text plain fa/en, glossary-linked.
- Help: searchable glossary + shortcuts (from registry) + "how is this
  computed?" per quantity/effect; palette Ctrl+Enter opens item help.
- Toasts ≤3 stacked, pause-on-hover, action buttons, human sentences.
- Errors: what + why + fix button; empty states teach with one-tap
  example; loading skeletons match final layout.

## 16. Accessibility and i18n (acceptance-level)

- Keyboard: full guided-experiment completion, graph cursor by arrows,
  palette, panels, dialogs (focus trap + return), visible focus.
- Screen reader: canvas text alternative + live readouts (throttled),
  graph auto-summary + data-table view, mode/lab/toast announcements.
- Color-blind palette + dash patterns + labels; forced-colors mode
  usable; UI scale to 150% without overlap at 1280×720.
- fa/en parity CI check; RTL screenshot set; Persian digits optional;
  decimal separator per locale in UI, `.` in machine CSV always.

## 17. Performance budgets (summary; stage files normative)

Recorder+probes ≤0.20 ms/frame Medium; graph redraw 8×10k ≤4 ms Medium;
UI ≤1.5 ms/frame Medium; palette open ≤50 ms, query ≤8 ms; panel first
frame ≤32 ms; blur tier rules §10; bundle delta stages 12+13 ≤210 KB
gzip combined; zero per-frame allocation in recorder/graph/motion loops;
canvas ≥80% default; cold start ≤3 s Medium. Full tables: stage 12 §14,
stage 13 §14. Regression >10% fails CI.

## 18. Measurement and evidence

- Benchmarks: `bench-data-8series`, palette/panel/lab-switch interaction
  traces, attract on/off FPS traces, per tier profile; p50/p95/p99.
- Analytic fit tests: free-fall g recovery ≤0.5%, RC decay τ, pendulum
  period, sine frequency — parameters vs theory with tolerances.
- Screenshots: graph/fit/report/instruments, home/palette/panels,
  fa/en × light/dark × Low/Medium, RTL set, reduced-motion set.
- Usability: scripted beginner path timing + manual checklist note.

## 19. Edge cases (must-handle list)

Deleted target mid-record; NaN quantity; cap reached; log-scale
non-positives; fit degeneracies; duplicate probes; Persian-digit CSV;
worker restart; undo during recording; IME composition in palette;
shortcut conflicts; theme/mode switch mid-recording; UI scale 150% small
window; corrupt prefs; forced-colors; long fa strings; attract guards;
report with 16 series; import with 100k rows (chunked, progress, cancel).

## 20. Risks

Spreadsheet creep (non-goals), fit numerics fragility (test corpus),
panel crowding (canvas rule + screenshots), blur cost on iGPU (tier
rules + traces), honesty drift (labeling as acceptance criteria),
palette index bloat (lazy build + budgets).

## 21. Definition of done for this deep spec

Stages 12+13 evidence packages complete: tests green, budgets met with
traces, screenshot matrices reviewed, analytic fit results table,
beginner-path timing, bundle deltas, `PROGRESS.md` entries with commit +
CI links. Counts (quantities, commands, instruments) from registries and
test output, never hand-inflated.

## 22. Worked example — free-fall measurement (acceptance scenario)

1. Beginner opens Mechanics, Play, drops ball from 1.50 m.
2. One-tap example adds height probe + graph; record at 1/60 s.
3. Quadratic fit returns a = 4.90 ± 0.02 → g = 2a = 9.80 ± 0.04 m/s²,
   R² > 0.999, verdict "fits very well" fa/en, residuals structureless.
4. Derivative series shows velocity linear in t; integral of velocity
   recovers height change within sampling tolerance (stated).
5. Report export (fa RTL): graph, table head/tail, method, fit,
   conclusion field empty for the student, creator footer present.
6. CSV re-import overlays exactly; scene hash matches assignment.
This scenario is an E2E test, not just documentation.

## 23. Worked example — palette and disclosure

- Ctrl+K, type "estekak" → Friction slider result with shortcut hint;
  Enter focuses inspector control; beginner mode shows plain slider,
  Advanced adds numeric field + material presets.
- Type "اصط" → same result first; IME composition Enter does not run.
- Type "solver" in beginner → result explains Advanced required and
  offers one-key mode switch; scene hash unchanged after switch.

## 24. Copy deck requirements (fa/en pairs to author)

Record states, gap/invalid markers, fit verdicts (3 bands), log-scale
footnote, dual-axis warning, cap-reached dialog, import error summary,
report section titles, attract hint, quality-change toast, mode-switch
announcement, graph summary template, quantity explanations (§1.2),
instrument names, palette groups, coach-mark texts. Each pair reviewed
for plain language; glossary terms linked; no machine-translated filler
presented as authored copy — counts from i18n files in evidence.

## 25. Component inventory (stage 13 deliverable checklist)

Panel, Dock, Inspector section, TopBar, Home choices, Palette, Dialog,
Toast stack, Tooltip, CoachMark, Slider+numeric, Segmented, Toggle,
Select, Chip (legend), Gauge, Readout, EmptyState, Skeleton, ErrorState,
ShortcutHelp, GlossaryPopover. Each: tokens only, RTL screenshot,
keyboard path, reduced-motion variant, light/dark, density variants.

## 26. Data-panel state machine

States: empty → probing (live values, not recording) → recording →
paused → stopped (analysis) → exported. Transitions guarded: fit needs
stopped-or-paused data or explicit live-fit toggle; export during
recording snapshots current buffer with "partial" header note; clear
data requires confirm with sample count; new recording archives or
discards previous only by explicit choice. State shown in panel header
fa/en at all times; screen-reader announcements on transitions.

## 27. Graph performance details

- Redraw budget split: decimation ≤1 ms, axes/grid ≤0.5 ms, series
  strokes ≤2 ms, labels/readout ≤0.5 ms at Medium 8×10k.
- Stroke batching per series path; dash patterns via setLineDash only
  when enabled (cost noted); error bars capped by decimation buckets.
- Hover readout uses binary search on t column; no linear scans.
- Resize: backing store realloc coalesced; plot area recomputed once.

## 28. Report print specifics

A4/Letter, margins 18 mm, graph width full text width, table font
≥10 pt, header repeats, footer page numbers + creator corner, fa font
embedded via bundled Vazirmatn, images 2× for print sharpness, links
as text (offline), color + grayscale legible (dash patterns retained).

## 29. Migration and compatibility

Scene files without probes/recordings load with empty data state;
probe quantity ids unknown to older version render as "unknown
quantity" chips, data preserved on re-save; CSV v1 header versioned;
prefs migration tested with fixtures; palette index rebuilds on
registry change without user action.

## 30. Open decisions (record choice in PROGRESS.md)

Dual-axis default off vs auto for energy+height; live-fit toggle
default; attract delay 45 s vs 60 s; report table head/tail row count;
gauge alarm bands in beginner; Persian digits default by locale.
Decide logically, document, do not block the stage on taste questions.
