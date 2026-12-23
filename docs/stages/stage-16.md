# Stage 16 — Accessibility & i18n Deep (fa/en, RTL, keyboard, screen reader)

> Normative companion: `docs/deep/09-i18n-accessibility-qa.md`.
> Base docs: `docs/21-i18n-accessibility.md`, `docs/02-ux-ui.md`,
> `docs/03-design-system.md`, `docs/22-testing-qa.md`, `docs/07-performance.md`.
> `AGENTS.md` rules apply in full: High thinking, small steps, this stage
> only, no skipping/merging; done = pushed commit + green CI +
> `PROGRESS.md` evidence. Canvas ≥80%, floating glass panels, home ≤3
> choices, honest physics, budgets are gates, no stubs/inflated counts.

## 1. Goal

Every Physia flow completable and understandable without a mouse, without
sight of the canvas, without animation, and in Persian (RTL) or English
(LTR) — no second-class language, no accessibility feature that works
only on the home screen. Exit proof: a keyboard-only user, a screen-reader
user, a low-vision user at 150% UI scale, and a Persian-speaking beginner
each finish the first guided experiment plus one experiment per lab,
unaided, in scripted scenarios (§8).

## 2. Scope

- Keyboard completion: home, lab switcher, command palette (Ctrl+K),
  all guided experiments, sandbox place/edit, inspector, graphs,
  missions, dialogs, settings, About/creator corner.
- Screen-reader layer: semantic DOM mirror of canvas state, live regions
  for measurements/missions, text alternatives for readouts, vectors,
  graphs, field visualizations.
- fa/en completeness: 100% externalized strings, plurals, number/date/
  unit formatting, bidi-safe interpolation, glossary, plain language.
- RTL mirroring: layout, icons, sliders, graphs, gizmos, dock, inspector,
  toasts, dialogs — verified by screenshot matrix, not by eye.
- Visual access: contrast, visible focus, UI scale 80–150%, color-blind
  palettes, reduced motion, photosensitivity guard, calm mode,
  forced-colors (Windows High Contrast).
- Input alternatives: ≥40px targets, non-drag placement, remappable
  shortcuts, no hover-only or drag-only action anywhere.
- CI gates: axe-style checks, i18n key parity, pseudo-locale overflow,
  RTL/locale/scale screenshot matrix, flash-rate test.

## 3. Non-goals

- No new labs/experiments/missions/physics (stage 18 owns content).
- No third language; the system stays language-agnostic, fa/en ship.
- No voice control/eye-tracking/switch drivers; standard keyboard + AT
  semantics are the contract those tools build on.
- No visual-identity redesign; token values change only where a measured
  contrast/focus failure forces it, each change recorded with before/after.
- No telemetry about accessibility settings; they stay on device.

## 4. Prerequisites (verify, do not assume)

- [ ] Stages 00–15 pushed, CI green, `PROGRESS.md` evidence present.
- [ ] All 8 labs reachable: Mechanics, Gravity & Orbits, Fluids, Waves &
      Optics, Electricity & Magnetism, Thermodynamics, Relativity &
      Quantum, Sandbox (`docs/00-vision.md`).
- [ ] Deterministic screenshot mode (fixed camera/seed/tier) exists per
      `docs/05-graphics-engine.md`; if missing, build it first here.
- [ ] Every numeric threshold added here lives in typed config
      (contrast, scale steps, flash cap, target size, announce rate).
- [ ] Baseline audit committed before changes
      (`docs/qa/stage-16-baseline.md`): axe violations per screen,
      untranslated keys, keyboard traps, RTL defects — so improvement
      is measured, not claimed.

## 5. Detailed tasks

### 5.1 String externalization & locale engine

- [ ] Grep for hard-coded user-visible strings: JSX text, `title=`,
      `aria-label=`, toast/error literals, canvas-drawn labels, chart
      titles. Move 100% to catalogs; lint rule + reasoned allowlist
      fails CI on any new hard-coded string.
- [ ] Namespaced keys (`lab.mechanics.…`, `common.…`, `error.…`),
      ICU-style plural/select; fa and en plural categories tested at
      counts 0, 1, 2, 11, 100 (missions, bodies, hints remaining).
- [ ] Bidi-safe interpolation: scene/user names and numbers wrapped in
      Unicode isolates (FSI/PDI); a Latin scene name inside a Persian
      sentence never reorders surrounding words (screenshot + unit test).
- [ ] Numbers: fa prose uses Persian digits (۰۱۲۳…) by default with a
      Latin-digit toggle; physics readouts follow one documented rule
      per locale; decimal separator, grouping, minus sign, scientific
      notation (1.2×10³) tested in both locales.
- [ ] Units: SI internally, conversion display-only; symbols
      (m, kg, s, N, J, V, A, Ω, K) never mistranslated; fa unit names
      spelled out on first use per screen.
- [ ] Dates in save lists/reports via `Intl.DateTimeFormat`; Jalali
      calendar option for fa, tested on and off.
- [ ] Missing key: release falls back to en, dev logs once, never blank
      or raw key on screen; CI parity (§7) makes it unreachable green.
- [ ] Language switch instant and lossless: scene, selection, undo
      stack, scroll, and focused element identity all preserved.
- [ ] First run: OS locale detected (fa → fa, else en); one-tap language
      switch visible on home without opening settings.

### 5.2 Glossary & plain language

- [ ] Glossary (fa/en) for every physics term in UI — velocity,
      acceleration, friction, torque, momentum, orbit, viscosity,
      buoyancy, wavelength, refraction, current, voltage, resistance,
      entropy, time dilation, superposition, … — each with a one-line
      explanation a 12-year-old can repeat back.
- [ ] Each jargon term in UI links to its glossary entry (tap/hover/
      focus) or carries the explanation inline; CI lists glossary terms
      appearing in catalogs without a reference, for human review.
- [ ] Persian consistency pass: one chosen word per concept everywhere,
      correct ZWNJ (می‌شود, not می شود), Persian ی/ک never Arabic ي/ك,
      no mixed transliteration of the same term.
- [ ] Beginner strings ≤~20 words/sentence; errors follow §5.9 pattern.

### 5.3 RTL layout correctness

- [ ] Logical CSS properties everywhere (`margin-inline-start`,
      `inset-inline-end`, …); physical left/right banned by lint with a
      short documented allowlist (overlays anchored to physics axes).
- [ ] Mirroring verified for: top bar, lab switcher, dock, inspector
      (slides from inline-end), toasts, dialogs, palette, mission and
      graph panels, settings, About.
- [ ] Icon mirror registry: directional icons mirror (back/forward,
      undo/redo, chevrons); play triangle, clock, checkmark, physics
      symbols, logos never mirror. Unregistered icon = review failure.
- [ ] RTL sliders fill from inline-start; arrow keys move the value in
      the visually expected direction; numeric entry stays digit-LTR.
- [ ] Graphs stay readable in RTL: documented axis direction, labels
      never mirrored glyphs; legend order follows reading direction.
- [ ] Canvas never mirrors: physics handedness, camera orbit, gizmo axes
      identical in fa/en; test asserts identical scene state after the
      same scripted input in both locales.
- [ ] Formulas, file names, URLs, identifiers render LTR inside RTL text
      via `<bdi>`/isolates; screenshot case: Latin-named scene in fa UI.
- [ ] Scrollbars, resize handles, panel drag edges follow platform RTL
      conventions; nothing reachable in en is off-screen in fa.

### 5.4 Keyboard completion

- [ ] Tab order matches visual order in both directions; skip-links:
      "skip to lab controls / inspector / mission goal".
- [ ] Focus always visible: ≥2px, ≥3:1 against panel and canvas behind
      it; never bare `outline:none`; focus returns to the invoking
      control after dialogs/panels close and survives language switch.
- [ ] No traps: dialogs trap with Esc exit; canvas focus mode has
      documented enter/exit (Enter interact, Esc leave), announced.
- [ ] Canvas model: arrows move selected body (Shift coarse, Alt fine),
      `[`/`]` cycle bodies, `R` rotate, `Delete` remove, `Space`
      play/pause (canvas focused), `Ctrl+Z/Y`, `Ctrl+S`, `Ctrl+K`, `?`
      shortcut help. Help dialog and handlers generated from one
      registry so they cannot drift (deep doc 09 §6 is the table).
- [ ] Sandbox without drag: palette → Enter places at center/last
      cursor → arrows position → Enter confirms; rotate/scale by keys
      with live numeric readout.
- [ ] Sliders: arrows ±1 step, PgUp/PgDn ±10, Home/End extremes, typed
      entry validated with human error, never silent clamp only.
- [ ] Shortcuts remappable, conflicts detected/explained, reset button;
      single-key shortcuts never fire while typing; Persian keyboard
      layout triggers shortcuts by physical key position.
- [ ] Palette fully keyboard-driven; fuzzy search matches fa and en
      names in either locale; result count announced politely.

### 5.5 Screen-reader layer

- [ ] Landmarks/headings: one `h1`/screen, labeled nav/main/complementary
      regions; lab switcher uses a correct tablist/listbox pattern.
- [ ] Canvas: role + localized label + described-by; hidden "scene
      summary" lists bodies, key quantities, mission goal — refreshed on
      demand and on major events, never every frame.
- [ ] Live regions: pinned measurements announce throttled (config,
      default ≤1/2s, adjustable, pausable); mission success/failure,
      fuse blown announce assertively once; play/pause/speed politely.
- [ ] Readouts in words: "Ball speed 3.2 metres per second, increasing"
      — value + unit in words + trend; vectors as magnitude + direction
      in words, never arrow glyph alone.
- [ ] Graphs: data-table toggle, axis/series summary, min/max/current,
      fit equation in words; CSV export announced when ready.
- [ ] Field views (E/B lines, equipotentials, spacetime grid): text
      paragraph of what the pattern shows + current extremes; the
      honest-model card (`docs/16-relativity-quantum.md`) is real text.
- [ ] Icon buttons localized aria-labels; decorative effects
      `aria-hidden`; toasts = status, errors = alert with fix-it action
      keyboard-reachable.
- [ ] Manual passes: NVDA/Windows, VoiceOver/macOS, Orca/Linux on §8
      scenarios; findings logged by severity, zero critical/serious open.

### 5.6 Visual accessibility

- [ ] Contrast: text ≥4.5:1, large text ≥3:1, components/focus ≥3:1,
      measured on the glass-over-canvas composite, both themes, every
      lab accent; token-pair CI checks + brightest-scene screenshots.
- [ ] UI scale 80/90/100/110/125/150%: reflow, internal panel scroll,
      canvas ≥80% at 100% and ≥60% usable at 150% on 1280×720, zero
      clipped fa/en labels at any step (matrix §7).
- [ ] Color-blind palettes (deuteranopia/protanopia/tritanopia-safe) for
      vectors/series; meaning never color-only: labels/dashes/markers,
      +/− charge glyphs, numeric temperature.
- [ ] Reduced motion: OS preference honored, in-app override; springs →
      fades ≤100ms, living background stills, no camera inertia or
      auto-orbit; user-started physics unaffected.
- [ ] Photosensitivity: ≤3 flashes/s anywhere (sparks, collision flash,
      shockwave capped in config); calm mode cuts bloom/flash/shake;
      worst-case scene test asserts the cap (§7).
- [ ] Forced-colors: chrome, focus, selection distinguishable; canvas
      exempt, controls fully usable; CI screenshot or manual evidence.
- [ ] Targets ≥40×40 CSS px at 100% (invisible padding on dock/palette/
      gizmo handles); touch + pen complete the guided experiment.

### 5.7 Cognitive / beginner access

- [ ] Home ≤3 choices both locales; advanced hidden until toggled;
      one-sentence control explanations on hover, long-press, AND focus.
- [ ] Guided experiment: hints skippable/resumable, "step 2 of 5" in
      words, no timers, wrong actions get kind specific correction.
- [ ] Play/pause, reset, undo, lab switcher same place in every lab,
      mirrored as a set in RTL.
- [ ] Destructive actions confirm with the object's name + undo path;
      crash recovery message explains autosave restore (§5.9).

### 5.8 Settings surface

- [ ] One tidy section: language, digit style, UI scale, motion, calm
      mode, palette, flash guard, announcement rate, shortcut remap.
- [ ] Instant apply, local persistence, survives restart + update
      migration; "reset accessibility settings" touches nothing else.
- [ ] The settings page itself passes every check in this stage.

### 5.9 Error & status language

- [ ] Pattern: what happened (plain words) + why it matters + fix-it
      button + details disclosure with technical code for bug reports.
      Written fa+en for: corrupt save, newer-version scene, no WebGL2,
      GPU context lost, invalid numeric entry, short circuit, clamp.
- [ ] Clamps explain: "Mass can't be zero — set to 0.01 kg, the
      smallest allowed", never a silent value change.
- [ ] No destructive outcome reported by color/icon/transient toast
      alone; persistent problems get a persistent dismissible banner.

## 6. Performance guardrails for this stage

- [ ] DOM mirror/live regions add ≤1ms/frame at Medium; announcements
      throttled off the render loop; no per-frame DOM writes.
- [ ] Locale catalogs lazy-loaded per language; fa font (Vazirmatn) and
      en font (Inter) subsetted; cold start still <3s to interactive
      lab on the weak-laptop profile (`docs/00-vision.md`).
- [ ] Screenshot/a11y suites run on GitHub Actions, sharded; local weak
      server never required to run the full matrix.
- [ ] Budgets re-asserted: 60fps Medium integrated GPU, 30fps Potato
      floor, <150 draw calls Medium, >10% perf regression fails CI.

## 7. Test matrices

### 7.1 Automated gates (all must be green)

| Gate | Rule | Failure meaning |
|---|---|---|
| i18n parity | fa/en key sets identical, placeholders match | untranslated string ships |
| Hard-coded string lint | zero new literals outside allowlist | invisible to translators |
| Pseudo-locale | +40% length, accented, RTL-forced variant renders without clipping/overlap on core screens | layout breaks in fa |
| Axe-style audit | 0 critical/serious on home, each lab, settings, dialogs | SR/keyboard blocker |
| Contrast tokens | every text/surface pair ≥ thresholds §5.6 | unreadable text |
| Flash rate | worst-case scene ≤3 flashes/s, calm mode ≤1/s | photosensitivity hazard |
| Keyboard E2E | §8 scenarios pass mouse-free in fa and en | keyboard trap/gap |
| Focus order snapshot | tab sequence per screen matches reviewed golden file | focus regression |
| Announcement test | pinned readout ≤ configured rate; mission event exactly once | SR flooding/silence |
| Locale state parity | same scripted input → identical scene hash fa vs en | RTL changed physics |

### 7.2 Screenshot matrix (deterministic mode, CI artifacts)

Axes: locale {fa, en} × theme {light, dark} × scale {100%, 150%} ×
motion {full, reduced} on: home, each of 8 labs (default scene),
inspector open, mission panel, graph panel, settings, About, one error
dialog, command palette. Plus: forced-colors home+lab, color-blind
palette per vector-heavy lab (Mechanics, E&M), pseudo-locale home+lab.
Every image diff-reviewed; golden updates require a stated reason in
the commit message. RTL shots specifically checked for: mirrored chrome,
unmirrored canvas/icons, slider direction, graph readability, bidi names.

### 7.3 Manual matrix (evidence attached to PROGRESS.md)

| Tool / setup | Scenario | Pass bar |
|---|---|---|
| NVDA + Windows build | §8 S1, S3 | completes, no unlabeled control |
| VoiceOver + macOS build | §8 S1, S4 | completes, announcements sane |
| Orca + Linux build | §8 S2 | completes or gap logged w/ severity |
| Keyboard only, fa | §8 S1–S5 | zero mouse, zero trap |
| 150% scale, 1280×720 | §8 S1 | nothing clipped/unreachable |
| Reduced motion + calm | Fluids + E&M short circuit | no flash/shake hazard |

## 8. Beginner usability scenarios (scripted, timed, both locales)

- S1 First success: fresh profile → guided projectile experiment →
  change angle → run → read range aloud from readout. Pass: ≤5 min,
  zero dead ends, hint use allowed and counted.
- S2 Language flip mid-experiment: start in en, switch to fa mid-run,
  finish the step. Pass: scene/focus/selection intact, nothing blank.
- S3 Keyboard-only sandbox: place ramp + ball, set friction by typing,
  run, undo twice, save with a Persian name. Pass: mouse untouched.
- S4 Screen-reader mission: hear goal, pin speed readout, adjust,
  hear success announced once. Pass: no frame-rate announcement flood.
- S5 Low-vision: 150% scale + dark theme + color-blind palette,
  complete Waves & Optics lens step. Pass: labels readable, targets hit.
- S6 Reduced-motion + calm: open Fluids, trigger splash + E&M short
  circuit. Pass: no strobe, no camera shake, fuse message readable.
- S7 Wrong-turn recovery: enter mass 0, delete a body, press undo,
  open a corrupt scene file. Pass: each error explains + offers fix.

## 9. Numeric acceptance criteria

- i18n: 100% key parity fa/en; 0 hard-coded strings; 0 blank/raw-key
  renders in the full screenshot matrix.
- Keyboard: 100% of §8 scenarios completable mouse-free in fa and en;
  0 traps; focus visible on 100% of focusable elements (audit + shots).
- Screen reader: 0 critical/serious axe findings; every readout/graph/
  field view has a text alternative; announcements ≤1/2s default.
- Contrast: 100% of token pairs meet §5.6 thresholds in both themes.
- Scale: 80–150% with 0 clipped labels in matrix; canvas ≥80% at 100%.
- Motion/flash: reduced-motion removes 100% of decorative animation;
  flash ≤3/s worst case, ≤1/s calm mode.
- Targets: ≥40×40px at 100% for all primary controls.
- Perf: budgets §6 green; cold start <3s weak profile; no >10% regression.
- Glossary: 100% of UI physics terms defined fa+en.

## 10. Security & privacy notes for this stage

- Accessibility/language settings stored locally only; never sent
  anywhere (no telemetry by default, `docs/24-security-privacy.md`).
- Imported scene names are untrusted text: bidi-isolated and HTML-escaped
  in every announcement, summary, and dialog (no markup injection via
  a crafted scene name read by a screen reader or shown in RTL UI).
- Shortcut remapping cannot bind OS-reserved combos silently; conflicts
  with browser/OS shortcuts are warned about in plain words.

## 11. Risks & mitigations

| Risk | Mitigation |
|---|---|
| Canvas SR mirror drifts from real state | Mirror derived from the same scene IR/store; parity test compares summary vs IR |
| RTL fixes break en layout | Logical properties + both-locale screenshot matrix on every change |
| Announcement flooding makes SR unusable | Throttle config + exactly-once mission events + manual NVDA/VoiceOver pass |
| fa strings overflow glass panels | Pseudo-locale +40% gate; panels scroll internally, never clip |
| Contrast fix dulls lab identity | Adjust token lightness only; per-lab accent hue preserved; shots reviewed |
| Shortcut conflicts with fa keyboard/IME | Physical-key mapping; typing guard; remap UI with conflict detection |
| A11y DOM hurts weak-PC fps | Off-render-loop updates, throttling, §6 budget gate |

## 12. Done + evidence

- [ ] All §5 checklists complete; §7 automated gates green in CI;
      screenshot matrix artifacts attached and reviewed.
- [ ] §8 scenarios recorded (script + result + time) in fa and en;
      manual SR matrix §7.3 signed off with findings log.
- [ ] Baseline vs final audit numbers in `PROGRESS.md`: axe violations,
      untranslated keys, traps, RTL defects — before → after.
- [ ] Commit pushed, CI run link, test counts, screenshot artifact
      links in `PROGRESS.md`. Agent claim alone is never evidence.
- [ ] Known limitations (e.g. an Orca gap) listed honestly with severity
      and workaround, not hidden.
