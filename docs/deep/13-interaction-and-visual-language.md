# Deep 13 — Interaction and visual language

How Physia feels in the hand: every gesture, tool, panel, color, motion, sound, and state.
This document is the contract between design and code; tokens named here exist in the design
system (doc 03) with these values, components behave as specified here, and deviations need a
written reason in the commit. Companion: UX architecture doc 02, design tokens doc 03,
i18n/accessibility doc 21, experiment catalog doc deep/11.

## 1. Principles (in priority order when they conflict)

1. **The lab is the interface.** Canvas ≥80% of the viewport at all times in a lab; panels
   float over it, collapse to edges, and never push the canvas into a corner. If a design
   needs a permanent sidebar wall, the design is wrong.
2. **Touch first, numbers second.** Every beginner variable is draggable on the object itself
   (angle handle on the cannon, piston you push, velocity arrow you pull); sliders mirror the
   same value for precision. Nobody's first interaction is typing.
3. **Three choices, then depth.** Home offers Play / Learn / Build. Inside a lab, at most one
   primary action is visually loud. Advanced is a single toggle that reveals numeric fields,
   vectors, and solver settings progressively — never a separate "pro mode" app.
4. **Alive but tidy.** The scene moves, panels spring, buttons squash slightly — and everything
   sits on a strict spacing grid with one accent color per lab. Lively ≠ noisy: at most two
   things animate unprompted on any screen (the simulation + one hint pulse).
5. **Explain in place.** Every control has a one-sentence plain explanation on hover/long-press
   (fa/en). Jargon appears only with its human translation next to it, first time per session.
6. **Never punish exploration.** Undo always available, reset is one tap and non-destructive
   (keeps parameters), breaking the scene (short circuit, crash, escape to infinity) produces
   a friendly explanation and a fix-it button, never a dead end or data loss.

## 2. Screen anatomy

### Home (first launch and lab switcher root)
- Full-bleed living hero scene (rotates lab heroes, doc deep/11 App. G) behind glass UI.
- Exactly three large choices: **Play** (jump into a lab), **Learn** (missions/paths),
  **Build** (sandbox). Below, a quiet row: Continue (last scene), Gallery, Settings, About
  (creator corner: Amin, Telegram @mozrd, Rubika @angosht0).
- First launch only: language choice (فارسی / English) as two big cards over the hero, then
  straight into MEC-03 guided first experiment — no account, no tour wall, skippable in one tap.

### Lab screen (the 95% screen)
```
┌──────────────────────────────────────────────────────────────┐
│ [Lab ▾] [Experiment name]      [▶/⏸] [speed] [↺] [⋯]      │ top floating bar
│                                                              │
│                    3D CANVAS (≥80%)                          │
│   [goal card,                       [inspector slides        │
│    collapsible]                      over canvas]            │
│                                                              │
│        [tool dock: contextual tools for this lab]            │ bottom floating dock
└──────────────────────────────────────────────────────────────┘
```
- **Top bar** (glass, 56 px, margins 12 px): lab switcher, experiment title (tap = card with
  law/limits/honesty label), transport cluster (play/pause, step, speed 0.1×–4×, rewind),
  overflow menu (save, share/export, screenshot, settings, help).
- **Goal card** (start-side, below top bar): mission goal with live progress, stars preview,
  hint button (3 levels), predict question when pending. Collapses to a pill showing progress.
- **Inspector** (end-side slide-over, 320 px desktop / bottom sheet mobile): selected object
  or experiment variables; beginner sliders first, Advanced section below a divider.
- **Tool dock** (bottom center, glass pill): contextual tools (§4), max 7 visible + "more".
- **Graph strip** (optional, bottom above dock, height 120–240 px, resizable): live graph;
  collapsed by default in Diff. 1, open when the experiment's default graph matters (App. B
  of doc deep/11).
- **Timeline scrubber** appears when paused after ≥2 s of run: scrub snapshots, branch button.
- RTL: the whole anatomy mirrors (goal card and inspector swap sides, dock order reverses,
  transport icons that imply direction flip; play triangle does **not** flip — media convention,
  tested in screenshots).

### Learn screen
Path map (School / University-intro / Curious) as a winding trail of experiment nodes over a
dimmed hero; node states: done (star count), current (pulsing), available, suggested-after
(chip, never locked). Progress is local; no streaks, no guilt mechanics, no notifications.

### Build (sandbox) screen
Lab anatomy plus: palette drawer (start-side, search + categories, doc deep/11 App. F),
selection gizmos, logic-wire mode toggle, scene name + save state in top bar. Palette drawer
overlays canvas and auto-collapses when a part is placed.

## 3. Gestures and input (complete map)

### Pointer / touch on canvas
| Gesture | Action | Notes |
|---|---|---|
| Drag on empty space (left / 1 finger) | Orbit camera | Inertia with damping; stops at polar limits, never flips under floor unless lab allows |
| Drag on a body | Grab & move/throw (spring constraint) | Grab point matters (torque); release velocity = throw; cursor changes to grabbing |
| Drag on a handle (angle, velocity arrow, piston, slider-in-3D) | Adjust that variable | Handle highlights + value chip follows pointer; snapping to round numbers with subtle tick |
| Right-drag / 2-finger drag | Pan camera | Clamped to lab bounds with soft edge resistance |
| Wheel / pinch | Zoom to pointer | 0.2×–5× of default framing; zoom never clips inside selected body |
| Click / tap body | Select → inspector | Selection ring + name chip; click empty deselects |
| Double-click body | Focus camera on it | Smooth dolly; Esc or double-click empty returns |
| Long-press (touch) / hover 600 ms | Explain tooltip | One plain sentence + unit if numeric |
| Shift+click / lasso (Build) | Multi-select | Group inspector shows common fields only |
| Drag from palette | Place part with ghost preview | Invalid placement tints red + reason chip; release places, Esc cancels |
| Drag wire terminal→terminal (ELM) | Connect wire | Magnetic snap radius 24 px; junction dot explicit |

Conflict rules: grabbing a body wins over orbiting; handles win over bodies; UI panels capture
their own gestures and never leak to canvas. Touch targets ≥44 px; handles get invisible
44 px hit areas even if drawn smaller. While dragging a variable, simulation keeps running
unless the experiment is in predict phase (then it pauses with a "paused while you predict"
chip). All drags are undoable as single transactions.

### Keyboard (every action reachable; focus visible always)
| Key | Action |
|---|---|
| Space | Play/pause |
| . / , | Step forward / back one frame (paused) |
| [ ] | Speed down/up |
| R | Reset experiment (keeps parameters) |
| Ctrl/Cmd+Z, +Shift+Z | Undo / redo |
| Delete | Remove selected (Build) |
| D | Duplicate selected |
| G / V / F | Toggle graphs / vectors / fullscreen |
| 1–7 | Tool dock tools |
| Tab / Shift+Tab | Cycle panels and controls (canvas controls included, ARIA-labeled) |
| Arrow keys | Nudge selected body / adjust focused slider (Shift = coarse) |
| Ctrl/Cmd+K | Command palette (fuzzy, fa/en, recent first) |
| Ctrl/Cmd+S | Save scene |
| Esc | Close panel/dialog, cancel drag, exit focus — in that order |
| ? | Shortcut help overlay |

Shortcuts are remappable in settings; conflicts warn, never silently steal. When a text/number
field is focused, single-key shortcuts suspend (except Esc/Enter). fa keyboard layout: shortcuts
bind by physical key position, so they work with Persian layout active.

### Gamepad / stylus
Gamepad: left stick orbit, right stick pan, triggers zoom, A select/grab, B back, X play/pause
(best-effort, documented as such). Stylus pressure maps to grab strength in Build painting of
polygon bodies; tilt ignored. Neither is required for any mission.

## 4. Tools (dock inventory per context)

Universal tools (every lab): Select/Grab, Measure (ruler+protractor+stopwatch), Probe (pin a
quantity to graph), Annotate (label arrow), Camera (bookmarks, follow, reset view).
Lab tools: Mechanics — Force push, Vector view, Free-body diagram, Energy bars.
Gravity — Place body, Velocity arrow, Orbit prediction, Trails, Barycenter.
Fluids — Add/remove water, Wave maker, Dye tracer, Pressure view, Heater.
Waves/optics — Source, Barrier/slit, Laser, Ray view, Screen sensor.
Electricity — Wire, Multimeter probe, Field view (lines/arrows/contours), Scope.
Thermo — Heater/cooler, Piston lock, Histogram, PV view.
Relativity — Frame switcher, Light-cone guides, β slider (log near 1).
Quantum — Fire single / Fire stream, Detector toggle, |ψ|² view.
Build — Place, Move, Rotate, Scale, Wire logic, Group, Paint material.

Tool behavior rules: one active tool at a time, shown by accent fill + name chip; Esc returns
to Select; switching tools never resets the simulation; tools that need a target show a
one-line instruction chip ("Tap a body to probe it") that dismisses on completion; every tool
has the hover explanation and a keyboard number.

## 5. Panels and components

- **Glass panel**: backdrop blur 16 px, surface token at 72% opacity, 1 px border, radius
  16 px (cards) / 999 px (pills/dock), elevation shadow soft and large. On Potato tier or
  reduced-transparency setting: opaque surface, no blur (perf + readability).
- **Slider with numeric entry**: track 6 px, thumb 22 px with value chip while dragging;
  tap value → numeric field with unit; steppers ± on long-press sides; min/max labels in
  beginner mode, hidden in compact. Out-of-range typed values clamp with a shake + message
  naming the allowed range (never silent).
- **Segmented control** for 2–4 exclusive choices (view modes, material presets).
- **Toggle** with label + one-line description for consequential settings (drag on/off).
- **Readout chip**: label, value+unit, optional sparkline; tap pins to graph; long-press
  explains the quantity. Measured-vs-formula pairs show error % with green/amber state.
- **Goal card**: goal sentence, live progress bar or counter, star thresholds, hint button
  (badge shows hints used), predict card replaces it until answered or skipped.
- **Toast**: bottom-above-dock, one at a time, 4 s, action button when a fix exists
  ("Quality lowered to keep things smooth — Undo"). Never stacks, never blocks canvas center.
- **Dialog**: only for destructive/irreversible or settings; everything else is panel/toast.
  Focus trapped, Esc closes, destructive button is not the default focus.
- **Command palette** (Ctrl+K): fuzzy search over experiments, tools, settings, actions in
  fa/en with transliteration tolerance; results show lab color dot + difficulty.
- **Inspector sections**: Variables (beginner) → Readouts → Advanced (numeric fields, solver
  settings, model limits) → About this experiment (law, honesty label, "shows / does not show").

## 6. Motion language

- Springs, not tweens, for UI: panel slide stiffness 260, damping 28; button press scale 0.97
  spring back; dock tool switch indicator slides with slight overshoot. Durations land
  150–350 ms; nothing UI-side exceeds 500 ms.
- Camera moves: ease-in-out cubic, 600 ms focus dolly; orbit inertia decay 0.92/frame at 60 fps
  (frame-rate independent formulation required).
- Simulation-driven motion is never eased — physics is physics; only camera/UI interpolate.
  Slow-motion is a time scale, labeled, not an animation effect.
- Hint pulse: gentle scale 1.0↔1.06, 1.2 s period, max 3 pulses then rests (no infinite nagging).
- Success feedback: goal card check draw-on, star fill stagger 90 ms, confetti only on
  mission-complete with stars and only if reduced-motion is off; particle count tier-scaled.
- Reduced motion (OS setting or in-app): springs become 120 ms fades, hero scene stills to a
  slow drift, confetti off, camera cuts instead of dollies. Simulation itself unaffected.
- Photosensitivity guard: no flashing >3/s anywhere; collision flashes are single soft pulses
  with capped luminance delta; strobe-like effects (WAV) default off with a warning chip.

## 7. Color system

Base neutrals (light / dark), lab accents, and semantic vector colors are tokens; components
never hard-code hex. Contrast: text ≥4.5:1 on its surface in both themes, large text ≥3:1,
checked by token test in CI.

| Token | Light | Dark | Use |
|---|---|---|---|
| bg | #F4F6FB | #0B0F1A | app background behind canvas |
| surface | #FFFFFF | #151B2D | panels (glass uses 72% alpha) |
| surface-muted | #E8ECF5 | #1E2740 | inset areas, tracks |
| text | #14213D | #EDF1FA | primary text |
| text-muted | #5A6B8C | #9AA8C7 | secondary text, units |
| border | #D7DEEE | #2A3552 | panel borders, dividers |
| success | #1F9D66 | #2ECC8F | goal met, within tolerance |
| warning | #D97706 | #F5A524 | clamp, near limit, approximate |
| danger | #D92D20 | #F97066 | fuse blown, invalid placement |
| info | #2563EB | #5B8DEF | hints, links |

Lab accents (one per lab, used for dock indicator, goal card edge, graph series 1, node color):
Mechanics #F97316 orange · Gravity #7C3AED violet · Fluids #0284C7 sky · Waves/Optics
#DB2777 pink · Electricity #EAB308 yellow (dark text on it) · Thermo #DC2626 red ·
Relativity #0F766E teal · Quantum #4F46E5 indigo · Sandbox #16A34A green.

Semantic vector/field colors (identical in every lab, legend in inspector + help):
velocity #22C55E green · acceleration #F59E0B amber · force #EF4444 red ·
momentum #8B5CF6 violet · electric field #EAB308 · magnetic field #06B6D4 cyan ·
temperature gradient blue→red (thermal shader, colorblind-safe alternative blue→orange) ·
pressure low→high transparent→deep blue. Colorblind mode remaps vectors to a
Okabe–Ito-based set and adds arrowhead shape coding (filled/open/barbed) so color is never
the only channel. Charge: positive red +, negative blue −, always with sign glyph.
Current dots: warm white-yellow; electron-flow view: blue dots (matches negative charge).

3D scene palette: PBR materials with lab-tinted environment lighting (HDR presets per lab,
doc 05); floor is reflective lab bench, not infinite void; sky/backdrop gradients derive from
accent at low saturation so the UI accent still pops. Bloom threshold set so only emissive
(lasers, LEDs, stars, sparks) blooms — UI never blooms.

## 8. Typography

- Persian: **Vazirmatn** (variable, bundled, subset). English/numbers: **Inter** (variable).
  Mono (readouts in Advanced, CSV preview, code-like values): **JetBrains Mono** or system mono.
- Scale (px, 1.25 ratio): caption 12, body 14, body-large 16, title 20, headline 28, display 40.
  Line height: fa 1.9 (Vazirmatn needs air), en 1.5. Minimum UI text 12 px at 100% UI scale;
  UI scale setting 80–150% multiplies all.
- Numerals: tabular figures in readouts/graphs so digits don't jitter; fa digits optional
  toggle (۰۱۲۳ vs 0123) applies to UI text, never to formula rendering or CSV.
- Formulas render as styled text (italic variables, proper sub/superscripts), LTR-isolated
  inside RTL paragraphs with bidi controls; no formula images (accessibility + scaling).
- Weight: 400 body, 600 emphasis/titles, 800 display. No light weights on glass (contrast).
- Truncation: experiment titles wrap to 2 lines in cards, ellipsis in top bar with full title
  in tooltip; fa text never letter-spaced (breaks joining) — tracking tokens apply to en only.

## 9. Iconography and imagery

- One icon set, 24 px grid, 2 px stroke, rounded caps; filled variant for active states.
  Icons always pair with a text label in beginner mode (dock shows labels under icons);
  icon-only allowed in top bar with tooltip + ARIA label.
- Lab icons are literal mini-scenes (orbit ring, droplet, wave, bolt, thermometer, light
  clock, atom, blocks) — drawn once, used in switcher, map nodes, gallery filters.
- No emoji as UI icons. No stock photos. Gallery thumbnails are real screenshots of scenes.
- Empty-state illustrations are simple line-art in lab accent, same stroke language.

## 10. Sound (optional, off by default)

- Master sound toggle in settings + per-lab mute; default **off** on first launch; enabling
  asks nothing else. Volume cap −12 dBFS; no sound ever plays before user interaction.
- UI sounds: soft click (tool switch), springy pop (place part), gentle chime (goal met),
  low thud (collision, scaled by impact energy, rate-limited to 8/s with voice stealing).
- Physics audio: WAV lab tones (oscillator, exact frequency, gain envelope to avoid clicks),
  Doppler pitch from formula, beats; ELM hum at mains frequency only in Advanced with cap.
- Every audio cue has a visual twin (flash, meter, caption chip "[tone: 440 Hz]") so sound is
  never required information. Reduced-motion setting also halves UI sound density.
- No background music. No voice narration in v1 (text hints only) — avoids fa/en voice quality
  debt; revisit only with recorded human fa narration.

## 11. States: empty, loading, error, offline, degraded

Every screen designs its non-happy states; a blank rectangle is a bug.

| State | Presentation |
|---|---|
| Empty gallery | Line-art + "No scenes yet — build one or open an experiment" + two buttons |
| Empty search/palette | "Nothing matches «…»" + closest suggestions + clear button |
| No selection | Inspector shows experiment variables (never empty panel) |
| Loading lab | Hero-colored skeleton shimmer ≤1 s, then scene fades in; progress only if >1 s, with stage text ("Loading fluids…") |
| First-launch capability check | Friendly card: WebGL2 missing → what works (2D fallback list), what doesn't, how to update driver/browser; never a raw error code |
| GPU context lost | Pause, overlay "Graphics restarted — your scene is safe", auto-restore state, resume button |
| Simulation NaN guard | Auto-reset to last good snapshot, toast explains in human words, report button copies diagnostics |
| Short circuit / fuse | Fuse visual blows, circuit dims, card explains + "Replace fuse" fix-it |
| Body escaped bounds | "It left the lab" toast with Follow / Bring back actions |
| Corrupt save file | Fall back to last good backup, banner names what was recovered and when |
| Import version too new | Card: file needs newer Physia, shows both versions, no partial load |
| Offline | Everything works (offline-first); only update check shows quiet "offline" chip |
| Quality auto-lowered | One toast naming new tier + why + Undo (pins tier); never repeated nagging |
| Thermal/battery saver | Tier lowered silently to floor, chip in top bar, tap explains |

Error copy rules: human sentence first ("The wire made a short circuit"), cause second,
fix-it button third; error codes only in Advanced details expander. fa errors are written
natively, not translated word-for-word. No blame language ("you did X wrong" → "X needs Y").

## 12. Onboarding and teaching moments

- First success <5 min: MEC-03 guided with animated hand hint on the angle handle, predict
  card optional, ring goal, star celebration, then "Pick your next lab" with 3 choices.
- Coach marks: max one at a time, anchored to the real control, dismiss by doing the action
  (not by tapping "OK"), never reappear after dismissal; all skippable, resumable from Help.
- Hint ladder per experiment (3 levels, doc deep/11): nudge → concept → near-answer; using
  hints caps stars at 2 (shown before first hint, so it's a choice, not a trap).
- Predict-then-run: question card before first run (Diff. ≥2), answer revealed by the
  simulation itself; wrong prediction gets the misconception explanation (App. A), not "Wrong!".
- Glossary: tapping any underlined term opens a one-line definition sheet (fa/en) with a
  "see it" button jumping to the experiment that demonstrates it.

## 13. Accessibility specifics (beyond doc 21 baseline)

- Full keyboard completion of every guided experiment (tested scenario per Diff. 1 row).
- Screen reader: canvas has ARIA description updated at 1 Hz max ("Pendulum swinging, period
  2.01 s"); readouts are live regions polite; goal completion announced assertive once.
- Focus order: top bar → goal card → dock → inspector → canvas controls; focus ring 2 px
  accent + offset, visible on glass in both themes.
- Contrast and colorblind rules in §7; vector shape coding; graph series differ by dash
  pattern as well as color; heat maps have labeled contour lines option.
- Motor: 44 px targets, drag alternatives for every gesture (sliders mirror handles),
  sticky-drag option (click to pick up, click to drop) for users who can't hold-drag.
- Cognitive: beginner mode hides Advanced entirely; consistent placement across labs;
  no time-limited interactions anywhere (missions score shots/parts, never reflexes).

## 14. Responsive behavior

| Width | Layout |
|---|---|
| ≥1280 px | Full anatomy; inspector 320 px slide-over; graph strip resizable |
| 768–1279 px | Inspector 280 px; dock labels hidden (icons + tooltip); goal card compact |
| <768 px (phone) | Inspector = bottom sheet (drag handle, 40%/90% detents); dock scrolls horizontally; top bar condenses to lab, play, overflow; canvas still ≥70% |
| Portrait phone | Graph strip becomes tab with inspector sheet; hero choices stack |

Touch and pointer layouts are the same components; no separate mobile UI to drift apart.
Safe-area insets respected; canvas resizes without resetting simulation (tested, doc 02).

## 15. RTL and localization behavior (fa)

- Full mirroring: panels, dock order, sliders (fill from right), progress bars, map path,
  back chevrons. Non-mirroring: play triangle, clock faces, graphs' axes (time always →),
  formulas, 3D scene itself, media controls.
- Sliders in RTL: dragging right decreases? No — value increases toward the end side
  (left in RTL), matching fill direction; numeric entry unaffected. This is tested with fa
  users' convention, screenshot-verified.
- Mixed-direction text: experiment names with Latin units use bidi isolation; phone/Telegram
  handles (@mozrd) render LTR inside fa sentences.
- Date/number formats per locale; file names stay ASCII; exported CSV always §16 of doc 12.
- Every layout change ships with fa-RTL + en-LTR screenshots in CI (doc 22); a change that
  only screenshots en is incomplete.

## 16. Visual QA checklist (per screen, per release)

1. Canvas ≥80% (≥70% phone) with panels open; nothing important under glass.
2. Light + dark + fa-RTL + en-LTR screenshots reviewed side by side.
3. Potato tier: opaque panels, no blur/bloom, still tidy and readable.
4. Reduced motion + colorblind + UI scale 150% passes without overlap/clipping.
5. Longest fa strings (hint 3, error cards) fit without truncation of the fix-it button.
6. Hero scenes at Medium on integrated GPU: 60 fps, no pop-in, bloom only on emissive.
7. Focus ring visible on every interactive element via keyboard-only walkthrough.
8. Empty/loading/error states (§11) screenshotted, not just the happy path.

## 17. Selection, gizmos, and direct manipulation detail

- Selection ring: accent-colored outline following body silhouette (outline shader), plus a
  ground ellipse when the body is above the floor so height stays readable. Multi-select
  shows individual rings + one group bounding box; group inspector shows only shared fields.
- Move gizmo (Build): axis arrows X red / Y green / Z blue (axis colors are reserved and
  never reused for vectors — legend notes the difference), plane handles as translucent
  quads, drag with 0.1 m snapping (Alt = free, Shift = 1 m). Rotate gizmo: three rings with
  degree readout chip, 15° snapping. Scale gizmo: corner handles, uniform by default,
  per-axis with modifier; scale is stored in IR, never baked into geometry silently.
- Handles on experiment variables (angle arc, velocity arrowhead, piston face, lens position)
  pulse once when the experiment loads, then rest; hover grows handle 1.2× with value chip.
- Cursor states: default arrow; grab hand over draggable body; grabbing while dragging;
  crosshair in Measure/Probe; not-allowed over invalid drop; resize cursors on panel edges
  and graph strip. Touch has no cursor — the value chip and highlight carry the same info.
- Dragging a body in a running simulation applies a spring constraint (stiffness in config)
  so throws feel physical; in paused/Build mode dragging is kinematic placement. The mode
  difference is visible: running = body strains against the spring, paused = ghost follows.
- Numeric scrubbing: drag horizontally on any numeric field label to scrub its value
  (Shift = fine, Alt = coarse), with the same clamping/messages as typing.

## 18. Graph interaction specification

- Live graph: series colors from lab accent + semantic palette, dash patterns differ per
  series; axes auto-scale with hysteresis (no jitter), manual lock toggle; gridlines at
  round SI values only.
- Tap/click graph pauses follow-mode and shows cursor readout (t + all series values with
  units); drag selects a range → stats chip (mean, min, max, slope) + "fit" actions
  (linear/power/exponential/sinusoid per deep/12 §16).
- Pinch/wheel zooms time axis; double-tap resets. Legend chips toggle series; long-press
  renames label (export uses original quantity name + custom label).
- Export PNG (with title, units, experiment ID footer) and CSV (deep/12 §16 header).
  Import comparison CSV overlays as dashed series with its own legend entry.
- Graph strip never covers the dock; on phone it becomes a sheet tab (§14).

## 19. Animation tokens (single source, code-generated)

| Token | Value | Used for |
|---|---|---|
| spring-panel | stiffness 260, damping 28, mass 1 | inspector/drawer slide |
| spring-pop | stiffness 420, damping 22 | button press, chip appear |
| spring-dock | stiffness 320, damping 26 | tool indicator slide |
| fade-fast | 120 ms ease-out | tooltips, chips |
| fade-base | 200 ms ease-out | dialogs, toasts |
| camera-dolly | 600 ms ease-in-out cubic | focus/return |
| hint-pulse | 1.2 s period, scale 1.06, max 3 | coach marks |
| star-stagger | 90 ms between stars | mission complete |
| toast-life | 4000 ms, pause on hover | toasts |
| skeleton-shimmer | 1.4 s, low contrast | loading (off in reduced motion) |

Reduced-motion mapping: springs → fade-fast; dolly → cut; pulse → static outline;
shimmer → static muted blocks; confetti → none. Tokens live in design system; components
reference token names, never raw numbers.

## 20. Per-lab dock layouts (default tool order)

Order is muscle memory: universal tools first (Select, Measure, Probe), lab tools middle,
view toggles last. Dock order mirrors in RTL; keyboard numbers follow visual order in the
active locale and the help overlay shows the current mapping.

| Lab | Dock (left→right in LTR) |
|---|---|
| Mechanics | Select · Push · Measure · Probe · Vectors · Energy · More |
| Gravity | Select · Place body · Velocity · Measure · Trails · Prediction · More |
| Fluids | Select · Add water · Wave maker · Dye · Probe · Pressure view · More |
| Waves/optics | Select · Source · Laser · Barrier · Measure · Rays · More |
| Electricity | Select · Wire · Probe (multimeter) · Field view · Scope · More |
| Thermo | Select · Heater · Piston · Probe · Histogram · PV view · More |
| Relativity | Select · Frame · Measure · Light cone · β slider · More |
| Quantum | Select · Fire one · Fire stream · Detector · |ψ|² view · More |
| Sandbox | Select · Place · Move · Rotate · Scale · Logic wire · More |

"More" opens a glass sheet with the lab's remaining tools + universal Annotate/Camera;
recently used tools promote into the sheet's top row, never silently reordering the dock.
