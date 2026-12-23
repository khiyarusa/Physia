# Deep 09 — i18n, Accessibility & QA (normative detail)

> Status: normative companion to `docs/21-i18n-accessibility.md`,
> `docs/22-testing-qa.md`, and stage 16 (primary), with QA rules reused
> by stages 17–19. Where this doc and a stage doc disagree, the stricter
> rule wins and the disagreement is fixed in the same commit.
> Physia in one line: stunning 3D physics lab, WebGL2 baseline + WebGPU
> enhancement, optimized for weak PCs, lively tidy UI (canvas ≥80%,
> floating glass panels, home ≤3 choices), fa/en full RTL, honest physics.

## 1. Principles

1. **No second-class language.** Persian is not a translation layer over
   an English product; both locales are authored, tested, and screenshot-
   reviewed. A feature done in en but broken in fa is not done.
2. **No second-class input.** Keyboard, screen reader, touch, pen, and
   mouse each complete every beginner flow. Drag and hover are
   conveniences, never requirements.
3. **Canvas is not an excuse.** Everything the canvas shows that matters
   (bodies, quantities, goals, fields, graphs) has a text form derived
   from the same scene IR — never a hand-maintained parallel description.
4. **Measured, not vibes.** Contrast ratios, flash rates, announcement
   rates, tab order, key parity, and clipped-label counts are numbers
   asserted in CI or recorded manual evidence.
5. **Beginner first, expert unblocked.** Plain words by default, precise
   terms one tap away (glossary), advanced controls hidden until asked.
6. **Settings respect the OS, then the user.** OS locale/motion/contrast
   are defaults; in-app choices override and persist locally only.

## 2. Locale architecture

### 2.1 Catalogs and keys

- Catalogs per locale (`fa`, `en`), namespaced keys:
  `common.*`, `home.*`, `lab.<lab>.*`, `experiment.<id>.*`,
  `mission.<id>.*`, `error.*`, `settings.*`, `about.*`, `glossary.*`.
- Keys describe meaning, not English text (`lab.mechanics.friction`
  label vs tooltip are different keys). Renaming English copy never
  changes a key; changing meaning creates a new key.
- ICU MessageFormat-style plurals/selects; no string concatenation of
  translated fragments anywhere (word order differs fa/en).
- Placeholders typed and named (`{count}`, `{name}`, `{value}`); parity
  checker verifies placeholder sets match across locales per key.
- Content strings (experiments/missions) live in content packages
  (stage 18) but obey identical key/parity/plain-language rules.
- Hard-coded user-visible strings are a CI failure (lint + allowlist
  with per-entry reason: symbols, units, proper names only).

### 2.2 Numbers, units, dates

| Concern | fa rule | en rule | Test |
|---|---|---|---|
| Prose digits | Persian ۰۱۲۳ default, Latin toggle | Latin | screenshot + unit |
| Physics readouts | one documented rule, consistent per screen | Latin | readout snapshot |
| Decimal/grouping | locale separators via Intl | `.` / `,` | format table test |
| Scientific | ۱٫۲×۱۰³ form, spoken form in SR text | 1.2×10³ | unit + SR string |
| Units | SI symbols, name spelled on first use | SI symbols + name | glossary check |
| Dates | Intl fa, Jalali option | Intl en | save-list screenshot |
| Negative/zero | minus sign placement correct in RTL | `-0` never shown | format test |

- Internal values always SI numbers; formatting is display-only and
  round-trip safe (typed entry parses fa digits, Arabic-Indic digits,
  Latin digits, `.`/`٫` decimal separators, `e` notation).
- Typed-entry errors explain the expected format with an example in the
  active locale; never a bare red border.

### 2.3 Bidi correctness

- Every interpolated name/number/identifier is wrapped in Unicode
  isolates (FSI…PDI) or `<bdi>`; formulas, file names, URLs, and code
  identifiers render LTR inside RTL paragraphs.
- Test corpus of hostile names: Latin-in-Persian, Persian-in-English,
  names with digits/punctuation/emoji/RTL marks, very long names.
  Rendered in: save list, dialogs, toasts, mission text, SR summary,
  exported report. No reordering, no markup injection, truncation with
  ellipsis that never eats the isolate terminators.
- Direction is set once at the root (`dir=rtl|ltr`, `lang=fa|en`) and
  inherited; components never hard-set direction except documented
  LTR islands (formula, numeric entry, code-like identifiers).

### 2.4 Fonts and text rendering

- Vazirmatn (fa), Inter (en), subsetted, bundled offline; fallback stack
  tested with fonts blocked (no tofu, no layout collapse).
- Line-height accommodates Persian diacritics/ZWNJ without clipping at
  every UI scale; letter-spacing never applied to Persian script
  (breaks joining) — lint/design-token rule.
- Text expansion: fa and pseudo-locale (+40%) fit every panel via
  wrapping/internal scroll; truncation only where a tooltip/full text
  is reachable by keyboard and touch.

## 3. RTL layout specification

### 3.1 Mirroring rules

Mirror (chrome): top bar order, lab switcher, dock, inspector side
(inline-end), dialogs' button order per platform convention, toasts,
command palette, mission/graph panels, settings, About, breadcrumbs,
progress path direction, slider fill + arrow-key direction, tab order.

Never mirror: 3D canvas and physics handedness, camera orbit direction,
gizmo axes, graph data meaning (axis direction documented + labeled),
play triangle, clock/refresh direction where it denotes time, checkmark,
physics symbols, logos, creator-corner identifiers (@mozrd, @angosht0).

Mirror only if directional: back/forward, undo/redo, chevrons, drawer
indicators, "next step" arrows. The icon registry lists every icon as
`mirror | never | directional` with a reason; unregistered = review fail.

### 3.2 Implementation rules

- Logical CSS properties only (`*-inline-*`, `*-block-*`,
  `inset-inline-*`, `text-align:start`); physical left/right banned by
  lint outside a documented allowlist (canvas-anchored overlays).
- Flex/grid direction follows `dir`; no `row-reverse` hacks to fake RTL.
- Absolute-positioned panels anchor with inline properties; drag/resize
  handles computed in logical coordinates, tested in both directions.
- Scroll containers: vertical scrollbars follow platform RTL behavior;
  horizontal graph/palette scrolling direction matches reading order.

### 3.3 RTL verification

Screenshot matrix (deterministic mode): locale {fa,en} × theme
{light,dark} × scale {100,150}% on home, 8 labs, inspector, mission,
graph, settings, About, palette, error dialog. Review checklist per fa
shot: chrome mirrored, canvas/icons not mirrored, sliders correct,
graphs readable, bidi names intact, nothing clipped/off-screen.
Locale state-parity test: identical scripted input → identical scene
hash in fa and en (RTL must never change physics).

## 4. Keyboard specification

### 4.1 Focus system

- Tab order = visual order in both directions; skip-links to lab
  controls, inspector, mission goal; roving tabindex inside dock,
  palette results, lab switcher, graph series list.
- Focus indicator: ≥2px, ≥3:1 vs panel and canvas, visible in both
  themes + forced-colors; `:focus-visible` for pointer users, always
  visible for keyboard; never removed without replacement.
- Focus management: dialogs trap + Esc; closing returns focus to the
  invoker; panel open moves focus to its heading/first control only
  when invoked by keyboard; language switch preserves focused element;
  deleting the focused body moves focus to a sensible neighbor + announces.
- No traps anywhere else; canvas focus mode entered/exited explicitly
  (Enter/Esc) with SR announcement and visible mode indicator.

### 4.2 Shortcut registry (single source of truth)

Help dialog (`?`), settings remap UI, and handlers all generate from
one registry: id, default binding, scope (global/lab/canvas/dialog),
fa/en description, remappable flag. Conflicts (including OS/browser
reserved combos) detected at remap time with plain-language warnings.

| Action | Default | Scope |
|---|---|---|
| Command palette | Ctrl+K | global |
| Shortcut help | ? | global (not while typing) |
| Play / pause | Space | canvas focused |
| Step one frame | . (period) | canvas, paused |
| Reset scene | Ctrl+R (confirm if unsaved edits) | lab |
| Undo / redo | Ctrl+Z / Ctrl+Shift+Z (Ctrl+Y alt) | global |
| Save / open scene | Ctrl+S / Ctrl+O | global |
| Cycle bodies | [ and ] | canvas |
| Move selected | Arrows (Shift coarse, Alt fine) | canvas |
| Rotate selected | R / Shift+R, numeric entry in inspector | canvas |
| Delete selected | Delete (undoable) | canvas |
| Duplicate | Ctrl+D | canvas/sandbox |
| Lab switch 1–8 | Ctrl+1…Ctrl+8 | global |
| Toggle inspector/graph | I / G (not while typing) | lab |
| Close panel/dialog | Esc | dialog/panel |
| Language toggle | settings + home button (no hidden shortcut) | global |

- Single-key shortcuts never fire in text fields, numeric entry, or
  during IME composition; Persian-layout keyboards trigger by physical
  key position; remapping persists and resets cleanly.
- Every mouse action has a keyboard equivalent in the registry or is
  listed as a known gap with severity — gaps block stage 16 exit.

### 4.3 Non-drag editing model

Palette → Enter places at center/last cursor → arrows position with
live coordinate readout (visual + SR) → R rotates → Enter confirms,
Esc cancels restoring prior state. Sliders: arrows/PgUp/PgDn/Home/End
+ typed entry. Graph cursor: arrows move readout point, values spoken.
Circuit wiring: select terminal → Tab/arrow to target terminal → Enter
connects; wire list in inspector allows review/delete without pointing.

## 5. Screen-reader specification

### 5.1 Structure

One `h1` per screen; landmarks labeled fa/en; lab switcher tablist
pattern; dock toolbar pattern; dialogs `role=dialog` + labelledby;
toasts `role=status`; errors `role=alert` with fix-it button reachable;
decorative effects/canvas flourishes `aria-hidden`.

### 5.2 Canvas text alternative (scene summary)

Generated from scene IR on demand + major events: lab, mission goal,
body list (name, kind, position in words, speed), pinned quantities,
extreme values, paused/running + speed. Example shape (en): "Mechanics
lab, paused. 3 bodies: ball moving right at 3.2 metres per second,
ramp fixed, spring stretched 0.4 metres. Mission: land the ball in the
target. Target is 2 metres to the right." fa equivalent authored, not
word-for-word calque. Summary accuracy tested against IR fixtures.

### 5.3 Live announcements

| Event | Politeness | Rate rule |
|---|---|---|
| Play/pause/speed/tier change | polite | each user action once |
| Pinned measurement | polite | ≤1 per 2s default, adjustable, pausable |
| Mission success/failure, fuse blown | assertive | exactly once per event |
| Clamp/invalid entry | assertive | once, with corrected value |
| Save/load/export done | polite | once, with file name (isolated) |
| Context lost / worker restart | assertive | once + recovery state |

No per-frame announcements ever; identical repeated messages de-duped;
announcement log viewable in Advanced for debugging SR behavior.

### 5.4 Readouts, vectors, graphs, fields

- Readout spoken form: name + value + unit in words + trend
  (increasing/decreasing/steady) + min/max since reset on request.
- Vectors: magnitude + direction in words (compass + degrees in
  Advanced); force/velocity/acceleration distinguishable by name, not
  color. Free-body list mirrors the diagram as text.
- Graphs: summary (axes, series, min/max/current, fit equation in
  words), data-table toggle with real table semantics, CSV export.
- Fields: E/B lines, equipotentials, spacetime grid, thermal maps get
  a pattern description + extreme values + honest-model card as text.
- Quizzes/missions: question, options, feedback, stars all text;
  predict-then-run never requires seeing the animation to answer.

### 5.5 Manual AT matrix

NVDA/Windows, VoiceOver/macOS, Orca/Linux × scenarios (stage 16 §8
S1/S3/S4 minimum). Findings logged by severity with AT+browser/app
versions; zero critical/serious open at stage exit; workarounds for
AT-specific quirks documented here, not buried in code comments.

## 6. Visual accessibility specification

### 6.1 Contrast and color

- Text ≥4.5:1, large text (≥18pt/14pt bold) ≥3:1, UI components and
  focus ≥3:1 — measured on glass-panel-over-canvas composites, both
  themes, every lab accent, brightest benchmark scene.
- Token-pair checker in CI over the design-token graph; a token change
  that breaks any pair fails the build with the pair named.
- Meaning never by color alone: vectors labeled/dashed distinctly,
  graph series dash+marker, charge +/− glyphs, temperature numeric,
  mission state icon+text, error icon+text+fix-it.
- Color-blind palettes: deuteranopia-, protanopia-, tritanopia-safe
  options for vectors/series/thermal scale; simulated-vision
  screenshots for Mechanics, E&M, Thermodynamics in the matrix.

### 6.2 Scale, targets, layout resilience

- UI scale 80/90/100/110/125/150%; canvas ≥80% at 100%, ≥60% usable at
  150% on 1280×720; panels scroll internally; zero clipped labels fa/en
  at any step (matrix §3.3 + settings/dialogs at 150%).
- Targets ≥40×40 CSS px at 100% (invisible padding where visuals are
  smaller: gizmo handles, graph points, wire terminals ≥32px + list
  alternative); adjacent-target spacing prevents mis-taps.
- 200% browser/OS zoom on web build: no horizontal page scroll, chrome
  reflows, canvas remains operable; HiDPI rendering crisp, not scaled-up
  blur (devicePixelRatio handled per tier).

### 6.3 Motion and photosensitivity

- `prefers-reduced-motion` honored by default; in-app override both
  ways; reduced = fades ≤100ms, no springs/parallax/auto-orbit/living
  background motion; simulation motion is user-started content and
  remains, with pause/step/slow-motion always available.
- Flash budget: ≤3 flashes/second in any scene (sparks, collision
  flash, shockwaves, lightning), ≤1/s in calm mode; enforced by config
  caps on effect retrigger + automated worst-case scene test counting
  luminance flashes from captured frames.
- Calm mode: reduced bloom/flash/shake/particles; one toggle in
  settings + first-run respect of OS reduced-motion implies calm
  suggestion (offered, not forced silently).
- No auto-playing sound; Doppler/audio demos start muted with a clear
  unmute, volume cap, and visual equivalent for every audio cue.

### 6.4 Forced colors and themes

Windows forced-colors: chrome uses system colors, focus/selection/
disabled distinguishable, icons inherit currentColor; canvas exempt
but every canvas action reachable via chrome. Light/dark themes both
meet §6.1; theme switch instant, persisted, screenshot-verified.

## 7. Cognitive and beginner accessibility

- Home ≤3 choices; one primary action per panel; advanced hidden until
  toggled; consistent placement of play/reset/undo/lab-switch everywhere
  (mirrored as a set in RTL).
- Every control: one-sentence explanation on hover, long-press, and
  keyboard focus; jargon linked to glossary (§8).
- Guided steps: "step 2 of 5" in words, hints escalate kindly, wrong
  actions corrected specifically, no timers, skip/resume always possible.
- Errors: what happened + why it matters + fix-it button + technical
  details disclosure; destructive actions name the object + offer undo.
- Empty states teach the next action; loading states say what is loading
  and offer cancel where waits can exceed ~2s on weak hardware.

## 8. Glossary and plain-language rules

- Glossary entries fa/en: term, plain one-line explanation, symbol/unit
  if any, "see it in" lab link. Coverage: 100% of physics terms used in
  UI/content (CI term scan produces the candidate list; humans confirm).
- Persian terminology: single chosen equivalent per concept, recorded
  in the glossary with rejected alternatives noted to prevent drift;
  ZWNJ correct, Persian ی/ک, no letter-spacing on Persian script.
- Beginner sentences ≤~20 words; steps start with the action verb;
  numbers in steps match the actual default scene values (tested).
- Honest-model cards (Relativity & Quantum, lensing, scaled orbits,
  SPH fluids): what this shows / what it does not show, specific per
  item, readable text, fa/en — boilerplate rejected in review.

## 9. QA system (how all of the above stays true)

### 9.1 Test layers

| Layer | Covers | Where |
|---|---|---|
| Unit | formatting, plural, bidi, glossary, shortcut registry, contrast tokens | CI every PR |
| Component | focus order, aria states, slider/palette/dialog patterns | CI every PR |
| E2E keyboard | stage 16 §8 scenarios fa+en, mouse disabled | CI nightly + release |
| Screenshot | §3.3 matrix + forced-colors + color-blind + pseudo-locale | CI, diff-reviewed |
| Axe-style audit | home, 8 labs, settings, dialogs, About | CI every PR, 0 crit/serious |
| Flash/motion | worst-case scene flash count, reduced-motion assertions | CI nightly |
| Manual AT | NVDA/VoiceOver/Orca matrix §5.5 | per stage + release |
| Manual beginner | fresh-profile walkthroughs fa/en, timed | stages 16–19 scenarios |

### 9.2 Pseudo-locale and overflow testing

Pseudo-locale build: strings +40% length, accented, bracket-wrapped,
plus an RTL-forced variant. Core screens must render without clipping,
overlap, or broken isolates. Bracket visibility proves externalization:
any un-bracketed user-visible text is a hard-coded string bug.

### 9.3 Flaky-test and quarantine policy

No silent retry-to-green. Flaky test → quarantine list with issue link,
owner, expiry date, and the user-facing risk it was covering; expired
quarantine blocks release. Flake rate reported in stage evidence
(`docs/22-testing-qa.md`).

### 9.4 Defect severity (shared with stage 17)

Critical: crash, data loss, wrong physics as right, security hole,
beginner soft-lock, inaccessible required flow, untranslated required
flow. Major: blocked flow with workaround, misleading readout, RTL
breakage of a panel. Minor: cosmetic/wording. Release (stage 19)
requires Critical 0, Major 0.

### 9.5 Evidence standard

Every claim in `PROGRESS.md` links: CI run, test counts, screenshot
artifacts, manual matrix with tool versions/dates. Before/after numbers
for audits (axe violations, untranslated keys, traps, RTL defects).
Agent claim alone is never evidence.

## 10. Settings inventory (accessibility & language)

Language (fa/en), digit style, calendar (fa), UI scale, theme,
reduced motion (OS/in-app), calm mode, color-blind palette, flash
guard level, announcement rate + pause, shortcut remapping + reset,
focus-highlight strength if offered. Rules: instant apply, local
persistence, migration-safe, reset-accessibility touches nothing else,
settings page itself passes every rule in this doc, no telemetry.

## 11. Performance constraints from accessibility

- DOM mirror/live regions off the render loop, throttled; ≤1ms/frame
  added at Medium; no per-frame DOM writes.
- Locale catalogs + fonts lazy/subsetted; cold start <3s weak profile
  in either locale; switching language never reloads the scene.
- Screenshot/a11y matrices sharded on GitHub Actions; weak local server
  never required for the full matrix.
- Budgets remain gates: 60fps Medium integrated, 30fps Potato floor,
  <150 draw calls Medium, >10% regression fails CI.

## 12. Security & privacy intersection

- Scene/content names are untrusted: bidi-isolated, HTML-escaped in UI,
  summaries, announcements, reports (no injection via crafted names).
- Accessibility/language settings local-only; bug-report details
  user-copied with contents disclosed, never auto-sent.
- Shortcut remap warns on OS/browser-reserved combos; no setting can
  disable error dialogs, update signature checks, or import validation.

## 13. Acceptance checklist (stage 16 exit, reused at release)

- [ ] 100% key parity fa/en (UI + content), 0 hard-coded strings,
      pseudo-locale clean, 0 blank/raw-key renders in matrix.
- [ ] Keyboard: §8 stage-16 scenarios pass fa+en mouse-free, 0 traps,
      focus visible everywhere, registry/help/remap in sync.
- [ ] SR: 0 critical/serious axe; scene summary accurate vs IR;
      announcement rates honored; NVDA/VoiceOver/Orca matrix signed.
- [ ] RTL: screenshot matrix reviewed; locale state-parity hash equal;
      icon registry complete; bidi corpus clean.
- [ ] Visual: contrast pairs green both themes; scale 80–150% no
      clipping; color-blind palettes verified; flash ≤3/s (≤1 calm);
      reduced motion complete; forced-colors usable; targets ≥40px.
- [ ] Glossary 100% coverage fa/en; plain-language review recorded.
- [ ] Perf budgets green; evidence linked per §9.5.

## 14. Known-limitation honesty

Anything not meeting this doc at a stage exit is listed in
`PROGRESS.md` with severity, affected users, workaround, and target
stage. Examples that must never be hidden: an AT/browser combination
gap, a lab whose field view lacks a full text alternative, a fa string
awaiting terminology decision. Hidden limitations are treated as
Critical defects in review, because beginners cannot work around what
they were never told.

## 15. Worked examples (the bar, concretely)

### 15.1 One control, fully accessible (friction slider, Mechanics)

- Label fa/en + glossary link on "friction"; value readout with unit/
  percent in words; arrows/PgUp/Home/End + typed entry accepting fa
  digits; RTL fill + arrow direction correct; focus ring ≥3:1 on the
  glass panel; explanation sentence on hover/long-press/focus;
  changing it announces "Friction 0.40, medium grip" politely, throttled
  while dragging; at 150% scale label/value never clip; color is never
  the only signal of low/high (words + position carry it).

### 15.2 One error, fully human (corrupt scene, both locales)

Shape: "This scene file is damaged, so Physia opened your last good
backup from 14:32 instead. Your other scenes are untouched."
[Open backup] [Choose another file] [Details: IR parse error, byte …]
fa equivalent authored to the same information content; alert role;
fix-it buttons keyboard-reachable; file name bidi-isolated; no raw
exception text outside Details.

### 15.3 One mission, completable without sight (orbit target)

Goal spoken with distances/directions in words; velocity adjustable by
typed entry + arrows with spoken vector; predicted trajectory summarized
("closest approach 1.2 units, will miss left"); success assertive once;
stars + retry in text; identical completion possible fa/en, keyboard
only, reduced motion on. If any step needs the picture, it is a defect.

## 16. Anti-patterns (reject in review)

- `aria-label` in English inside fa UI; icon buttons labeled by tooltip
  text that differs from the accessible name.
- Focus outline removed for aesthetics; hover-only explanations;
  drag-only placement; color-only charge/temperature/mission state.
- Live region announcing every frame; scene summary hand-written per
  lab instead of IR-derived; graph with no table/summary alternative.
- Physical CSS left/right "just this once" without allowlist entry;
  mirrored play icon; unmirrored back arrow in RTL; letter-spacing on
  Persian; Arabic ي/ك in fa strings; concatenated translated fragments.
- Screenshot matrix updated wholesale without per-image reasons;
  axe violations suppressed without severity + issue + expiry.
- Accessibility settings that require a mouse, reset scenes, or phone
  home. Settings page failing its own rules (§10).

## 17. Review checklist for any UI-touching PR

- [ ] New strings in fa+en catalogs, placeholders match, plain language
- [ ] Keyboard path + focus order + visible focus; shortcut registry updated
- [ ] SR name/role/state correct; announcements throttled, exactly-once
- [ ] RTL screenshot + en screenshot attached; icon registry updated
- [ ] Contrast pairs pass; scale 150% checked; reduced-motion checked
- [ ] Glossary updated if a term was introduced; error pattern followed

## 18. Terminology decision record (template + rules)

Each contested fa term gets one row; the glossary is generated/checked
against this record so drift is a reviewable diff, not folklore:

```text
Concept: velocity | fa chosen: سرعت | rejected: تندی (reserved for speed)
en: velocity (vector) vs speed (scalar) | labs: Mechanics, Gravity
Decided: date, by whom, reason in one line
```

Rules: scalar/vector pairs (speed/velocity, distance/displacement)
must stay distinct in both languages; units keep SI symbols; a term
change updates glossary + all catalogs + content in one commit, with
the parity and term-scan gates green.

## 19. Accessibility regression triage

A stage-16 gate failing after stage 16 is treated like a physics
regression: bisect to the change, fix or revert, never relax the gate
(contrast threshold, parity, flash cap, target size) without updating
this doc + owner-visible rationale in `PROGRESS.md`. Quarantined a11y
tests follow §9.3 expiry rules and block release when expired.
