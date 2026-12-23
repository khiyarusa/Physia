# Stage 15 — Performance hardening and weak-device QA

> Read first: `AGENTS.md`, `docs/04-architecture.md`,
> `docs/07-performance.md`, `docs/05-graphics-engine.md`,
> `docs/22-testing-qa.md`, `docs/23-ci-release.md`, and
> `docs/deep/08-performance-graphics-overhaul.md` (authoritative here).
> This stage only: no new features, no new effects, no UI redesign —
> measure, budget, fix, prove. Thinking level: High. Small steps.
> Done only with pushed commit + green CI + `PROGRESS.md` evidence
> (FPS traces and budget tables, not "feels faster").

## 1. Goal

Prove Physia is fast where it matters: 60 fps at Medium on integrated
graphics, 30 fps floor at Potato on an HD 4000-class weak laptop, cold
start under 3 s, no GC hitches, bounded memory over a long session, and
CI gates that fail the build when any of it regresses — so performance
stays true after this stage, not just during it.

Success sentence: a teacher on a 10-year-old school laptop opens Physia,
runs the mechanics hero scene and a 300-body sandbox, records data for
10 minutes, and never sees a freeze, a crash, or a fan-melting slideshow;
the traces in `PROGRESS.md` show exactly that, per tier.

## 2. Scope

- Budget enforcement: frame, draw calls, triangles, memory, startup,
  bundle, texture, worker, recording — all as CI gates with owners.
- Pooling/allocation audit: render loop, solver loop, recorder, UI
  animation, particle/trail systems; zero hot-loop allocation proven.
- Worker optimization: message batching, transferables, snapshot layout,
  solver substep policy, backpressure, crash recovery timing.
- Adaptive quality controller hardening: hysteresis, oscillation tests,
  thermal/battery response, user-override precedence.
- Startup optimization: code splitting per lab, lazy assets, font subset,
  first-interactive path measured cold and warm.
- Long-session stability: soak test, leak detection (GPU resources,
  listeners, buffers), autosave cost, undo history bounds.
- Weak-device QA pass: real or faithfully throttled profiles, manual
  checklist on weak laptop, clean-VM install timing (with stage 16/17
  release work in mind, not duplicating it).
- Profiling overlay finalization: user FPS meter + dev per-system timings.

## 3. Non-goals

- No new labs/effects/features; bug fixes only where perf work exposes them.
- No solver accuracy reduction to buy speed; dt/substep policy may adapt
  within documented accuracy bounds, never silently below them.
- No native rewrite (Rust core) unless profiling proves a specific hot
  spot and a measured prototype beats TS by ≥2× — decision recorded.
- No telemetry/phone-home perf reporting; all measurement is local/CI.

## 4. Prerequisites (verify, do not assume)

- Stages 00–14 merged, CI green; benchmark scenes from stage 14 exist.
- Typed config holds budgets; this stage may tighten values with evidence.
- Deterministic mode + screenshot mode work (perf fixes must not change
  simulation results; hash tests guard this).
- GitHub Actions runs heavy suites; weak server is never the benchmark.

## 5. Detailed tasks (in order, each a small commit)

### 5.1 Measurement infrastructure first
1. Benchmark harness: scripted scenes, fixed camera paths, warm-up
   exclusion, p50/p95/p99 frame, CPU/GPU split, per-system timers
   (solver, recorder, render submit, UI, post), heap + GPU memory where
   available, JSON artifact schema versioned.
2. Tier profiles: CPU/GPU throttling presets approximating Potato/Low/
   Medium in CI (documented approximation) + real-device manual runs.
3. Baseline capture on `main` before changes; every optimization commit
   cites before/after numbers in its message/`PROGRESS.md` entry.

### 5.2 Allocation and pooling audit
4. Heap-snapshot diff over 60 s steady-state per benchmark; list every
   retained-growth source; fix by pooling/reuse/typed arrays.
5. Hot-loop lint/review checklist: no closures, arrays, objects, string
   concat, or `map/filter` in solver/render/recorder per-frame paths.
6. Pool sizing from config per tier; pool exhaustion policy = recycle
   oldest + dev counter, never unbounded growth or crash.

### 5.3 Worker and solver path
7. Snapshot layout: flat `Float32Array`/`Float64Array` views, double
   buffering, transferable ownership ping-pong, no structured-clone of
   object graphs per frame.
8. Message protocol audit: coalesce input events, batch probe chunks
   (stage 12), cap messages/frame, measure round-trip latency p95.
9. Substep policy: fixed dt, max substeps/frame cap with slow-motion
   honesty (sim slows, never spirals); accuracy bounds documented and
   tested against analytic scenes at each policy setting.
10. Worker crash/restart: restore from snapshot ≤1 s, recording gap
    marked, no white screen; chaos test kills worker mid-run.

### 5.4 Render path
11. Draw-call audit per hero/stress scene vs budget; merge/instance
    stragglers; frustum/occlusion culling correctness screenshots.
12. Post-pass cost table per tier; resolution-scale steps verified to
    actually save GPU time on iGPU profile (fill-rate bound check).
13. Texture audit: sizes, formats, mipmaps, atlas occupancy, memory vs
    budget; compress or resize offenders with visual diff review.
14. Shader audit: compile time at startup (parallel compile where
    available, warm-up during loading), variant count, precision flags.

### 5.5 UI and startup path
15. Bundle analysis: per-lab chunks, lazy loading verified by network/
    file trace, tree-shaking offenders removed, font subsets fa/en.
16. Cold/warm startup timing: process start → first frame → interactive
    → lab ready; loading skeleton honesty (progress = real milestones).
17. UI long-task hunt: palette open, lab switch, mode toggle, report
    generation chunked/yielding so no task >50 ms (budget §14).

### 5.6 Adaptive controller hardening
18. Controller state machine §9 with hysteresis + cooldown; synthetic
    frame-time traces (step, ramp, oscillation, thermal decay) as tests.
19. Battery/thermal signals where platform exposes them; graceful tier
    drop with one explanatory toast, user override always wins.
20. Tier persistence + first-run auto-detect benchmark (≤2 s, skippable,
    result explained in plain fa/en, never blocks first success).

### 5.7 Soak, leaks, long session
21. 30-min soak (CI nightly/manual): scene churn, lab switches, record/
    export cycles, undo/redo spam; memory slope ≈ 0 after warm-up,
    GPU resource counts return to baseline, listeners audited.
22. Autosave/undo bounds: save cost measured on largest scene, history
    capped by bytes not just count, backup rotation cost bounded.

### 5.8 Weak-device QA
23. Manual pass on weakest available real machine (specs recorded):
    install/start, each lab hero, 300-body sandbox, recording+fit,
    report export; checklist signed in `PROGRESS.md` with traces.
24. Failure-mode pass: no WebGL2, context loss, worker kill, corrupt
    save/prefs, disk-full save, tab-hidden long pause — each recovers
    with human message, timed.

## 6. Architecture (what is being hardened)

```text
main thread: UI (React) ─ input coalescing ─ render submit ─ post chain
                  │  transferable snapshots ▲        │
worker: solver (fixed dt) ─ probes/recorder ────────┘
config: budgets + tier tables ──▶ adaptive controller ──▶ effect ladder
CI: benchmark harness ──▶ budget gates ──▶ artifacts (traces, tables)
```

Rules:
- One budget table in typed config is the source for code, CI, and docs;
  docs numbers that disagree with config are defects.
- Optimizations must keep deterministic sim hash identical unless the
  change is explicitly a solver-policy change with analytic re-validation.
- Every fix ships with the measurement that proves it; unmeasured
  "optimizations" are reverted.

## 7. Data models

```ts
interface BudgetTable {           // src/config/budgets.ts, single source
  tiers: Record<Tier, {
    frameMsP95: number; drawCalls: number; triangles: number;
    textureMB: number; heapMB: number; particleCap: number;
    recorderMs: number; uiMs: number; renderSubmitMs: number;
  }>;
  startup: { coldInteractiveMs: number; warmInteractiveMs: number };
  bundle: { initialGzipKB: number; perLabGzipKB: number };
  longTaskMs: number; gcPauseMs: number;
}
interface BenchResult {
  scene: string; tierProfile: string; commit: string; runner: string;
  frames: number; frameMs: { p50: number; p95: number; p99: number };
  systemsMs: Record<string, { p50: number; p95: number }>;
  drawCalls: number; triangles: number; heapMB: number;
  droppedSamples: number; simHash: string;
}
interface AdaptiveState {
  tier: Tier; source: "auto" | "user"; emaFrameMs: number;
  lastChangeAt: number; cooldownUntil: number; stepIndex: number;
}
```

## 8. Measurement methodology (how numbers are earned)

- Warm-up 5 s excluded; measurement 30 s; camera path scripted; vsync
  state recorded; CI runner specs recorded with every artifact.
- Report p50/p95/p99, never average FPS alone (averages hide hitches);
  1% low frame time is the headline smoothness number.
- Repeatability: 3 runs, median reported; variance >10% flags the
  benchmark as flaky — fix the harness, never retry-to-green silently.
- CPU throttling profiles are approximations; real weak-device numbers
  (§5.23) are the ground truth and both are reported, labeled.
- GPU timing via timer queries where available; else frame-time delta
  method with passes toggled, labeled as estimate.
- Memory: `performance.memory` where available + heap snapshots +
  GPU resource counters; absence of an API is stated, not faked.

## 9. Algorithms

- **Adaptive controller:** EMA of frame time (α from config), step down
  when EMA > budget×1.15 for ≥2 s, step up when EMA < budget×0.6 for
  ≥8 s, cooldown 5 s after any change, ladder order = stage 14 §11;
  user override freezes auto until "reset to auto".
- **Substep cap:** accumulate real dt, step fixed dt at most N times
  (config per tier), leftover time discarded with slow-motion factor
  exposed to UI ("simulation slowed to keep smooth, 0.8×") — honesty
  over spiral-of-death.
- **Input coalescing:** pointermove/wheel merged per animation frame,
  latest-wins for camera, accumulated for drag-throw velocity sampling.
- **Snapshot double-buffer:** worker writes buffer B while main reads A,
  swap ownership via transfer; interpolation alpha from accumulator.
- **Leak slope test:** linear regression of heap vs time after warm-up;
  slope budget in MB/min (§14), R² reported so noise isn't called a leak.

## 10. UI/motion performance specifics

- Backdrop blur cost re-measured with final glass (stage 13) over final
  post chain (stage 14); tier blur rules adjusted only with traces.
- Animations compositor-only verified by paint/flashing profiler pass;
  any layout-thrashing animation found is fixed or removed.
- Live readouts/graph updates throttled to frame, text updates batched,
  tabular numerals prevent layout shift (stage 12/13 rules re-audited).

## 11. Graphics pipeline specifics

- Fill-rate is the iGPU wall: resolution scale + bloom/SSAO resolution
  are the big levers; verify each ladder step's actual saving (§5.12).
- Shadow map re-render only when light/scene bounds change materially
  for static scenes; dynamic scenes keep per-frame with fitted camera.
- Instanced updates: partial buffer updates (`updateRanges`) for moved
  instances only; full re-upload per frame is a defect.
- Program cache: shader variants enumerated, compile at load with
  progress, no mid-experiment compile hitch (tested by lab tour trace).

## 12. Honesty rules under load

- Simulation accuracy bounds are documented per policy; UI shows
  slow-motion factor and sampling rate truthfully (stage 12 contract).
- Quality drops are explained in one toast fa/en; silent degradation
  that changes what a student measures is forbidden.
- Benchmark scenes are representative (hero + stress + recording),
  never cherry-picked empty scenes; scene definitions are in repo.

## 13. Numeric budgets (gates, per hardware tier)

Tiers: Potato HD 4000-class/4 GB, Low UHD 620-class, Medium Iris Xe/
GTX 1050-class, High/Ultra discrete. These tighten/confirm stages 12–14.

| Budget | Potato | Low | Medium | High | Ultra |
|---|---|---|---|---|---|
| Frame p95 (hero scenes) | ≤33.3 ms | ≤20 ms | ≤16.6 ms | ≤16.6 ms | ≤16.6 ms |
| Frame p99 (hero scenes) | ≤50 ms | ≤33 ms | ≤25 ms | ≤25 ms | ≤25 ms |
| Solver+worker / frame | ≤8 ms | ≤5 ms | ≤4 ms | ≤4 ms | ≤4 ms |
| Render submit CPU | ≤6 ms | ≤5 ms | ≤4 ms | ≤4 ms | ≤5 ms |
| UI main thread / frame | ≤2.5 ms | ≤2 ms | ≤1.5 ms | ≤1.5 ms | ≤1.5 ms |
| Recorder+probes | ≤0.30 ms | ≤0.25 ms | ≤0.20 ms | ≤0.20 ms | ≤0.20 ms |
| Draw calls (hero / stress) | 80 / 160 | 110 / 200 | 150 / 260 | 220 / 340 | 300 / 420 |
| Heap ceiling (steady) | 350 MB | 450 MB | 600 MB | 900 MB | 1.2 GB |
| Leak slope after warm-up | ≤0.5 MB/min all tiers (soak test) | | | | |
| GC pause p99 | ≤8 ms all tiers during benchmarks | | | | |
| Long task (interaction) | ≤50 ms all tiers | | | | |
| Cold start → interactive | ≤4 s | ≤3.5 s | ≤3 s | ≤3 s | ≤3 s |
| Initial bundle gzip | ≤650 KB total; per-lab chunk ≤220 KB | | | | |
| Worker restart recovery | ≤1 s to interactive scene | | | | |
| Autosave (largest scene) | ≤150 ms, off critical path | | | | |

Regression rule: >10% worse than baseline on any gated metric fails CI;
improvements update the baseline in the same commit with rationale.

## 14. Edge cases and probable bugs

- Thermal throttling mid-session → controller steps down smoothly,
  no oscillation (synthetic trace test), toast once.
- 300+ body pile-up solver spike → substep cap + slow-motion honesty,
  frame p99 budget holds, no explosion to NaN.
- Recording 10 min at 240 Hz × 12 series → memory ceiling holds,
  export still ≤ budget, dropped samples = 0.
- Lab-switch tour ×20 → no GPU resource growth, no compile hitches
  after first visit, heap returns near baseline.
- Resize storm / DPR change / multi-monitor move → target realloc
  bounded, no leak, frame budget recovers ≤1 s.
- Background tab 10 min → resume without dt explosion or recording gap
  corruption; attract/recording guards respected.
- Battery saver / OS power mode → tier suggestion, user choice wins.
- Extremely small window + UI scale 150% → layout holds, perf holds.

## 15. Tests

- Unit: controller state machine on synthetic traces, substep cap math,
  pool behavior, snapshot layout round-trip, budget table sanity
  (monotonic across tiers), leak-slope regression helper.
- Integration: deterministic hash unchanged across perf fixes; worker
  kill/restart; recording under load dropped=0; tier override precedence.
- Benchmark gates: §8 harness on hero/stress/recording scenes per tier
  profile in CI; artifacts uploaded; >10% regression fails.
- Soak: 30-min churn (§5.21) nightly/manual with slope + resource counts.
- E2E timing: cold start, palette, lab switch, first-success path.
- Visual: screenshot suite still green (perf fixes must not change look
  beyond documented tier differences).

## 16. Accessibility and i18n under performance work

- FPS meter and quality toasts fully fa/en; numbers locale-formatted.
- Reduced-motion/calm mode paths benchmarked too (they should be faster;
  prove it, don't assume).
- No perf fix may remove keyboard/screen-reader paths or text
  alternatives; a11y E2E stays in the gate set.

## 17. Risks and mitigations

- **CI runner ≠ weak laptop** → throttled profiles + real-device pass,
  both labeled; budgets set with headroom for runner variance.
- **Optimization breaks physics** → sim-hash + analytic tests gate merges.
- **Micro-optimizing the wrong thing** → profile first (§5.1–5.3),
  fix top-3 costs only, re-measure, stop when budgets hold with margin.
- **Controller oscillation annoys users** → hysteresis/cooldown tests,
  toast rate-limit, override precedence.
- **Bundle creep from stages 12–14** → per-chunk budgets §13, analysis
  report in evidence.

## 18. Done + evidence

All §5 tasks complete; §15 tests/gates green local + CI; budget table
§13 met per tier profile with §8 traces attached (JSON artifacts +
summary table); soak + weak-device checklist signed with machine specs;
before/after table vs stage-start baseline; `PROGRESS.md` carries commit,
CI link, test counts, trace paths, bundle report, and known limitations.
No "optimized" claim without its trace; no tier claimed without its run.

## 19. Profiling playbook (how to hunt, in order)

1. Reproduce on a benchmark scene; capture trace + heap snapshot.
2. Split frame: solver/worker, snapshot transfer, render submit,
   GPU, post, UI, GC. Fix only the largest slice first.
3. CPU-bound: flame graph top-5 self-time; check allocation rate,
   layout thrash, string work, JSON, structured clone.
4. GPU-bound: toggle passes (bloom/SSAO/shadow/reflection), halve
   resolution — if frame halves, it is fill-rate; if not, vertex/
   draw-call bound. Record which, in the commit message.
5. Hitch-bound (p99 ≫ p95): GC, shader compile, texture upload,
   autosave, chunk load, worker message burst. Timeline markers
   around each suspect; fix by warming, pooling, or chunking.
6. Re-measure same scene/profile; keep change only if p95 or p99
   improves beyond run variance (>10% or stated absolute ms).
7. Check sim hash + screenshot suite before calling it done.

## 20. CI gate configuration (exact behavior)

- Gates run on every PR touching `src/`, config, shaders, assets.
- Benchmark job: hero scenes Medium profile + stress Potato profile;
  nightly: full matrix + soak.
- Failure output: metric, baseline, measured, delta %, artifact link,
  and the benchmark scene name — a red gate must be actionable.
- Baseline file is versioned in repo; updating it requires the
  rationale line in `PROGRESS.md` in the same commit.
- Flaky benchmark policy: quarantine with issue link, gate stays red
  for that metric until harness is fixed; never retry-to-green.

## 21. Weak-device manual checklist (sign in PROGRESS.md)

- [ ] Cold start timed, first success path completed, specs recorded.
- [ ] Each lab hero 60 s: tier auto-selected, FPS meter noted.
- [ ] 300-body sandbox pile-up: slow-motion honesty observed.
- [ ] Record 5 min + fit + CSV/PNG/report export timed.
- [ ] Lab tour ×8, theme/mode switches, palette fa search.
- [ ] Sleep/wake or tab-hide 5 min, resume clean.
- [ ] Battery saver on: tier suggestion + override respected.
