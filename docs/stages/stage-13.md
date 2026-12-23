# Stage 13 — UI polish, liveliness, motion design, and modes

> Read first: `AGENTS.md`, `docs/00-vision.md`, `docs/02-ux-ui.md`,
> `docs/03-design-system.md`, `docs/07-performance.md`,
> `docs/18-missions-learning.md`, `docs/21-i18n-accessibility.md`,
> `docs/22-testing-qa.md`, and `docs/deep/07-data-graphs-ui-polish.md`
> (authoritative for this stage). This stage only; do not merge stage 14
> graphics work or stage 15 hardening into it, though polish must not
> regress their budgets. Thinking level: High. Small steps. Done only
> with pushed commit + green CI + `PROGRESS.md` evidence.

## 1. Goal

Make Physia feel alive, tidy, and kind: springy micro-motion, glass panels
that float over a canvas that owns the screen, a command palette that finds
anything in fa/en, beginner/advanced modes that reveal depth without
drowning a child, and an attract mode that makes an idle lab look like a
museum exhibit — all at 60 fps on integrated graphics and fully calm under
reduced-motion.

Success sentence: a zero-knowledge beginner opens Physia, sees one living
lab and at most 3 big choices, succeeds in a first experiment within
5 minutes unaided, and never once faces a wall of controls; an advanced
student presses Ctrl+K, types "اصطکاک" or "friction", and lands on the exact
control in under 3 seconds.

## 2. Scope

- Motion system: spring tokens, panel/dialog/toast transitions, dock and
  inspector choreography, lab-switch transition, value-change feedback.
- Glass panel system finalization: blur, borders, elevation, light/dark,
  per-lab accent, density (comfortable/compact), UI scale 80–150%.
- Layout finalization: top bar, bottom tool dock, inspector, graph dock
  (stage 12), home (Play / Learn / Build), all collapsible, canvas ≥80%.
- Command palette (Ctrl+K): fuzzy fa/en search over labs, tools, bodies,
  settings, missions, help; keyboard-first; recent + suggested actions.
- Beginner/Advanced modes: progressive disclosure rules per lab, persisted,
  per-lab override, plain-language labels with expert terms alongside.
- Attract/idle mode: cinematic slow orbit, gentle scene life, wake on any
  input, never during recording/mission timing or when user disabled it.
- Onboarding polish: first-success guided hints, coach marks, skippable
  and resumable, never modal-blocking, progress remembered.
- Feedback language: toasts, inline errors with fix-it buttons, empty
  states that teach, loading skeletons that match final layout.
- Sound-free feedback design (no audio dependency this stage; visual
  haptics only — pulses, ripples, snap highlights).

## 3. Non-goals

- No new labs, solvers, or physics content.
- No graphics-engine overhaul (stage 14): materials/post stay as-is except
  where UI overlays need contrast fixes.
- No theming marketplace or user CSS; light/dark + accent + density only.
- No account, sync, or telemetry to "personalize" anything.
- No animation that delays input: every transition is interruptible and
  controls are usable mid-animation.

## 4. Prerequisites (verify, do not assume)

- Stages 00–12 merged, CI green; graph panel (12) participates in layout.
- Design tokens exist (color/spacing/radius/elevation/type/motion);
  components consume tokens only — this stage audits and removes strays.
- i18n fa/en with RTL mirroring; Vazirmatn (fa) + Inter (en) bundled.
- Keyboard shortcut registry exists or is created here as single source
  for palette, help dialog, and tooltips (no duplicated shortcut strings).
- Quality tiers + adaptive controller exist; UI polish must respect
  Potato (blur is the first thing to cheapen, see §13).

## 5. Detailed tasks (in order, each a small commit)

### 5.1 Motion tokens and primitives
1. `src/ui/motion.ts`: spring presets (snappy/gentle/bouncy-subtle),
   duration/easing tokens, reduced-motion variants, one `useSpring` /
   transition helper; no ad-hoc `transition: all .3s` in components.
2. Interruptibility: reversing a panel mid-flight continues from current
   position/velocity (spring state), never jumps to start/end.
3. Layout animation only via transform/opacity; animating width/height/
   top/left in hot paths is a review blocker (compositor-only rule).

### 5.2 Panels, dock, inspector
4. Glass recipe per §8; panels draggable by header where sensible,
   positions persisted per lab, reset-layout command in palette.
5. Dock tools: icon + label, active state, long-press/hover explanation,
   overflow into "more" sheet on narrow widths instead of shrinking text.
6. Inspector: sections collapse with spring height via transform trick,
   numeric fields with slider+entry+unit, scrub-drag on labels.
7. Focus management: opening panel moves focus logically, Esc closes and
   returns focus, focus ring always visible, never trapped outside dialogs.

### 5.3 Home and lab switching
8. Home = living lab backdrop + Play / Learn / Build (max 3 choices),
   recent scenes row, creator corner (Amin, Telegram @mozrd,
   Rubika @angosht0) in About/footer, never covering the canvas center.
9. Lab switch: cross-fade + slight camera dolly (≤450 ms), scene state
   per lab preserved, switch is instant under reduced-motion.
10. Deep-link/restore: last lab, mode, panel layout restored on launch;
    cold start still <3 s to interactive on weak laptop (budget §14).

### 5.4 Command palette
11. Index built from registries (labs, tools, quantities, settings,
    missions, glossary) with fa+en aliases and transliteration tolerance
    (e.g. "friction", "اصطکاک", "estekak" all find friction).
12. Fuzzy matcher per §9; results grouped, keyboard navigable, Enter runs,
    Ctrl+Enter opens help for the item; recent commands first when empty.
13. Palette opens ≤50 ms after keypress with index warm; index build is
    lazy/chunked so startup never pays for it.

### 5.5 Beginner/Advanced modes
14. Disclosure matrix per lab (§10): beginner sees verbs and big sliders;
    advanced adds numeric fields, vectors, solver settings, raw values.
15. Mode switch animates controls in/out (stagger ≤30 ms/item, capped),
    never resets the scene, announced to screen readers.
16. Every advanced term keeps its plain explanation one hover away;
    beginner labels never use unexplained jargon (glossary-linked).

### 5.6 Attract mode and living background
17. Idle detection (config, default 45 s, only on home or paused lab):
    slow orbit + gentle ambient motion of existing bodies; any key/
    pointer/wheel wakes instantly with no state change to the experiment.
18. Attract never runs during recording, missions with timers, dialogs,
    or when reduced-motion/photosensitivity guard is on.
19. Living background (gradient/particles behind panels) is CSS/canvas
    cheap, tier-gated, paused when tab hidden or Potato tier active.

### 5.7 Onboarding and feedback
20. Coach marks: one at a time, anchored, dismiss/skip/next, resumable
    from help; completion persisted; never re-nag after dismissal.
21. Toasts: max 3 stacked, auto-expire with pause-on-hover, action button
    where a fix exists, human sentences fa/en, no error codes alone.
22. Empty/loading/error states for every panel: teach, skeleton, or
    explain+fix — blank rectangles are defects.

### 5.8 Audit passes
23. Token audit: grep-level CI check for raw hex/px/ms in components
    outside token files (allowlist documented).
24. Contrast audit light/dark × per-lab accent; text ≥4.5:1, large ≥3:1.
25. RTL audit: every screen screenshot fa vs en; directional icons mirror,
    media/graph axes do not (documented exceptions list).

## 6. Architecture

```text
tokens (color/space/radius/elevation/type/motion)
   └─▶ primitives (Panel, Button, Slider, Segmented, Tooltip, Toast)
          └─▶ shell (TopBar, Dock, Inspector, Home, Palette)
                 └─▶ lab UI (disclosure matrix per lab)
registries (commands, shortcuts, glossary) ──▶ palette + help + tooltips
mode store (beginner/advanced, density, scale, theme) ──▶ shell + labs
```

Rules:
- UI state (panels, mode, theme) is separate from scene IR; saving a
  scene never saves someone's panel positions into a shared file.
- Motion helpers are framework-thin and unit-testable (spring integrator
  pure function); no animation library dependency without bundle note.
- All strings i18n; all shortcuts from the registry; all colors tokens.

## 7. Data models

```ts
interface UiPrefs {
  theme: "system" | "light" | "dark";
  density: "comfortable" | "compact";
  uiScale: number;                    // 0.8 … 1.5
  mode: "beginner" | "advanced";
  modePerLab: Record<LabId, "beginner" | "advanced" | undefined>;
  panelLayout: Record<string, { dock: string; collapsed: boolean;
                                offset?: [number, number] }>;
  attractEnabled: boolean; attractDelaySec: number;
  reducedMotion: "system" | "on" | "off";
  colorBlindPalette: boolean;
  onboarding: { done: string[]; dismissed: boolean };
}
interface Command {
  id: string; titleKey: string; aliases: string[];   // fa + en + translit
  group: "lab" | "tool" | "setting" | "mission" | "help";
  shortcut?: string;                  // from shortcut registry
  run: () => void; available: () => boolean;
}
interface SpringConfig { stiffness: number; damping: number; mass: number }
```

Prefs persist locally (Tauri FS / IndexedDB on web), versioned + migrated,
corrupt prefs fall back to defaults with a toast, never a white screen.

## 8. Design specifics (glass, type, color)

- Glass panel: background = surface token at 72–82% opacity, backdrop
  blur 14–20 px (Medium+), 8 px (Low), none + higher opacity (Potato);
  1 px border at 12% foreground; radius 16 px panels / 10 px controls;
  elevation shadow soft, two-layer, no hard drop shadows.
- Per-lab accent hues are tokens; accent is used for active states and
  highlights only, body text stays neutral for contrast in both themes.
- Type scale: 12/13/15/18/24/32; Vazirmatn fa, Inter en, tabular numerals
  for live values; line-height ≥1.5 for fa body text (script needs air).
- Semantic vector colors (force/velocity/acceleration/energy) fixed across
  labs with legend; color-blind palette swaps hues, keeps labels.
- Touch targets ≥40 px comfortable / ≥36 px compact; dock icons 22 px
  with labels, never icon-only for primary tools in beginner mode.
- Dark theme is designed, not inverted: surfaces lift by lightness steps,
  accent saturation reduced ~10%, glass opacity adjusted for contrast.

## 9. Algorithms

- **Spring integrator:** semi-implicit Euler at display rate with substeps
  when frame >20 ms; critically-damped default (ζ≈1) for panels, slight
  under-damp (ζ≈0.8) only for playful elements (dock icon pop), never for
  numeric readouts.
- **Fuzzy match:** subsequence scoring with bonuses for word-start,
  consecutive runs, exact alias; normalized for fa (ي/ی, ك/ک, diacritics
  stripped, ZWNJ-insensitive) and Latin case/diacritics; stable tie-break
  by recency then group order; index ≤ a few thousand entries, linear
  scan with early exit is fine and measured (§14).
- **Idle/attract:** last-input timestamp + visibility + recording/mission
  guards; camera path = slow lissajous orbit around scene centroid with
  eased in/out, collision-free radius from scene bounds.
- **Stagger:** disclosure animation delay = min(index×30 ms, 180 ms);
  items beyond cap appear together (no 2 s cascades).

## 10. Disclosure matrix (extract; full table in code + tests)

| Control | Beginner | Advanced |
|---|---|---|
| Play/pause, speed, reset | ✓ big | ✓ |
| Gravity slider (Moon/Earth/Jupiter presets) | ✓ presets | ✓ + numeric m/s² |
| Mass/friction/restitution | ✓ slider + plain label | ✓ + numeric + material presets |
| Velocity/force vectors | velocity only, labeled | all vectors + components |
| Solver dt/substeps/CCD | hidden | ✓ with explanation |
| Probe/graph (stage 12) | one-tap example + basic | full fitting/import |
| Raw state inspector | hidden | ✓ read-only table |

Rule: hiding is visual only; keyboard/palette access to advanced controls
in beginner mode explains "switch to Advanced to use this" instead of
silently doing nothing.

## 11. Motion catalogue (durations are tokens, values = defaults)

| Interaction | Motion | Duration/spring | Reduced-motion |
|---|---|---|---|
| Panel open/close | slide 12 px + fade | spring gentle ~240 ms | fade 80 ms |
| Dialog | scale .97→1 + fade | spring snappy ~200 ms | fade 80 ms |
| Toast | slide from edge + fade | ~220 ms | fade |
| Dock tool select | icon pop 1→1.12→1 | spring ζ0.8 ~260 ms | none |
| Lab switch | cross-fade + dolly | 450 ms ease | instant |
| Value change flash | accent tint decay | 300 ms | none |
| Coach mark | gentle pulse ring | 1.6 s loop ×3 max | static outline |
| Attract camera | slow orbit | continuous, eased | disabled |

Photosensitivity: no flashing >3/s anywhere; pulses are opacity-only,
low amplitude; guard setting disables pulses and attract entirely.

## 12. UI copy rules

- Plain fa/en first, expert term in parentheses once: "اصطکاک (Friction)".
- Errors = what happened + why + fix button; never "Error 500".
- Tooltips one sentence; help dialog carries the long version + glossary.
- Numbers in UI follow locale (Persian digits optional); units always shown.
- Creator corner present in About/footer: Amin — Telegram @mozrd —
  Rubika @angosht0; not a watermark over experiments.

## 13. Graphics pipeline notes (this stage)

- UI blur is compositor work; measure it: backdrop-filter over a moving
  WebGL canvas is the classic weak-iGPU killer. Tier rules: Potato no
  blur, Low 8 px + fewer simultaneous panels, Medium+ full glass.
- Canvas resize during panel animation must not thrash the renderer:
  canvas size changes are debounced/coalesced, drawing buffer realloc
  at most once per gesture end (or per 100 ms during drag).
- Attract mode reuses the normal render loop at capped 30 fps to save
  battery; wake restores tier frame target immediately.
- Screenshot mode freezes motion at deterministic t for visual regression.

## 14. Numeric budgets (gates, per hardware tier)

Tiers as stage 12. Frame 16.6 ms Medium/60 fps, 33.3 ms Potato/30 fps.

| Budget | Potato | Low | Medium | High | Ultra |
|---|---|---|---|---|---|
| UI main-thread cost / frame | ≤2.5 ms | ≤2.0 ms | ≤1.5 ms | ≤1.5 ms | ≤1.5 ms |
| Panel open to first frame | ≤50 ms | ≤40 ms | ≤32 ms | ≤32 ms | ≤32 ms |
| Palette open (warm index) | ≤80 ms | ≤65 ms | ≤50 ms | ≤50 ms | ≤50 ms |
| Palette query (2k entries) | ≤16 ms | ≤12 ms | ≤8 ms | ≤8 ms | ≤8 ms |
| Backdrop blur | off | 8 px | 16 px | 20 px | 20 px |
| Simultaneous glass panels | ≤3 | ≤4 | ≤6 | ≤6 | ≤6 |
| Attract mode frame cap | off* | 30 fps | 30 fps | 30 fps | 30 fps |
| Cold start to interactive | ≤4 s | ≤3.5 s | ≤3 s | ≤3 s | ≤3 s |

*Potato attract = static hero + slow CSS gradient only, no camera orbit
if it would drop below 30 fps; measured, not assumed.
- Animation frame callbacks allocate nothing per frame (pooled state).
- Bundle delta ≤120 KB gzip; fonts subsetted fa/en, reported in evidence.
- Long-task budget: no main-thread task >50 ms during lab switch/palette.

## 15. Measurement methodology for evidence

- Interaction traces: scripted open-panel / palette-query / lab-switch /
  mode-toggle on benchmark scenes; p50/p95 timings vs §14 in CI.
- FPS traces: 30 s per tier profile with panels open + graph live +
  attract on/off; JSON artifacts + summary; >10% regression fails.
- Usability scenario: scripted beginner path (home → Play → first
  experiment success) timed in E2E; plus manual checklist note.
- Screenshots: home, each lab beginner/advanced, palette fa/en, panels
  light/dark, RTL set, reduced-motion set, 1280×720 and 1920×1080,
  Low + Medium tiers. Diff threshold documented; flaky-pixel policy set.

## 16. Edge cases and probable bugs

- Rapid panel open/close spam, Esc during transition, resize mid-drag →
  spring state stays consistent, no stuck half-open panels.
- UI scale 150% + compact + small window → dock overflows to sheet,
  inspector becomes overlay, canvas rule relaxes gracefully with notice.
- Theme switch mid-recording/mission → no scene reset, graph colors
  update, recording untouched (tested).
- Palette with IME composition (fa keyboard) → Enter confirms composition,
  does not run command; composition events handled explicitly.
- Shortcut conflicts with OS/browser (Ctrl+K etc.) → documented fallbacks,
  web build uses same registry with platform modifier mapping.
- Attract wakes on gamepad/pen input too; never wakes from its own
  camera motion or from toasts.
- Corrupt/old prefs, missing font, forced-colors mode (Windows HC) →
  usable fallback, focus visible, no invisible text on glass.
- Long fa strings / long scene names → ellipsis + tooltip, layout holds
  at 320 px width minimum panel.

## 17. Tests

- Unit: spring integrator stability (large dt, reversal), fuzzy matcher
  fa/en/transliteration cases, disclosure matrix completeness (every
  control classified), prefs migration, shortcut registry uniqueness.
- Integration: mode switch preserves scene hash; theme switch preserves
  recording; palette runs command and lands focus correctly; attract
  guards (recording/mission/reduced-motion) each block entry.
- E2E: beginner first-success ≤5 min path keyboard-only; palette fa
  search for friction; onboarding skip/resume; layout persistence.
- Visual: screenshot matrix §15; contrast checks automated where possible.
- Perf: §15 traces as CI gates; blur cost measured per tier profile.

## 18. Accessibility and i18n

- WCAG-minded: contrast §5.24, focus visible, target sizes §8, keyboard
  completion of guided experiment, screen-reader announcements for mode/
  lab/toast (polite live region, throttled), canvas text alternatives.
- Reduced-motion honored from OS + in-app override; photosensitivity
  guard separate and stronger (kills pulses/attract/flashes).
- Full fa/en parity: no string ships in one language only (CI check);
  RTL screenshots are acceptance evidence, not optional.
- Glossary-linked terms; plain-language review pass for beginner labels
  in both languages listed in `PROGRESS.md`.

## 19. Risks and mitigations

- **Polish eats performance** → blur/tier rules §13–14, traces gate CI.
- **Motion becomes annoying** → catalogue §11 caps, reduced-motion,
  attract opt-out, no looping animation near readouts.
- **Beginner mode hides too much** → matrix §10 reviewed against missions;
  palette explains instead of blocking.
- **Palette index bloat/startup cost** → lazy chunked build, budget §14.
- **Design drift** → token audit CI check §5.23.

## 20. Done + evidence

All §5 tasks complete; §17 tests green local + CI; §14 budgets met with
§15 traces; screenshot matrix reviewed (fa/en, light/dark, tiers);
beginner-path E2E timing recorded; `PROGRESS.md` carries commit, CI link,
test counts, trace summaries, screenshot paths, bundle/font deltas, and
known limitations. No placeholder panels, no fake "polish" claims without
before/after screenshots.
