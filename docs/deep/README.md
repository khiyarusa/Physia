# Physia — Deep Specification Index

This folder is the normative deep layer. Where a stage file and a deep file
disagree on detail, the deep file wins; where they disagree on scope or order,
the stage file wins. Report any other conflict instead of guessing.

## Reading order for the building agent

1. `AGENTS.md` (rules, stage protocol, evidence)
2. `docs/00`–`docs/25` (product and lab overviews)
3. This index, then the deep file(s) named by the current stage
4. The current `docs/stages/stage-NN.md`, in order, never skipping
5. `.opencode/skills/*` relevant to the stage

## Files

| File | Covers |
|---|---|
| 01-graphics-renderer.md | WebGL2/WebGPU pipeline, materials, lighting, post, instancing, LOD, adaptive quality |
| 02-simulation-core.md | Fixed timestep, IR, determinism, snapshots, workers, probes, serialization |
| 03-mechanics-sandbox.md | Rigid bodies, joints, friction, canonical mechanics, sandbox invariants |
| 04-gravity-fluids-waves-optics.md | N-body/Kepler, SPH fluids, wave solver, geometric optics |
| 05-electricity-thermodynamics.md | MNA circuits, fields, motors, gases, cycles, heat |
| 06-relativity-quantum-missions.md | SR visuals, quantum models, mission/check system |
| 07-data-graphs-ui-polish.md | Probes, graphs, fitting, reports, motion, command palette |
| 08-performance-graphics-overhaul.md | Hardware tiers, budgets, benchmark protocol, degradation ladder |
| 09-i18n-accessibility-qa.md | fa/en RTL, keyboard, screen readers, visual accessibility, QA layers |
| 10-release-security-content.md | Threat model, privacy, signing, updater, content gates, rollback |
| 11-experiment-catalog.md | 128 named experiments, mission hooks, content schema, misconceptions |
| 12-formulas-units-reference.md | Formulas, SI units, constants, 45 validation vectors |
| 13-interaction-and-visual-language.md | Gestures, tools, panels, color/type/motion tokens, states |

## Honesty-label taxonomy (single source of truth)

User-facing labels are exactly three: **Exact**, **Approximate**,
**Visual model**. Internal solver terms map onto them and must never be shown
to the user as a fourth label:

| Internal term | User-facing label | Meaning |
|---|---|---|
| Computed | Exact | Solved from the governing equations within stated tolerance |
| Measured | Approximate | Derived from simulated particle/solver state, with error |
| Sampled | Approximate | Random draws from a true distribution; statistics converge |
| Schematic | Visual model | Intuition drawing; geometry/magnitude not to scale |

Every experiment, effect, and readout declares one user-facing label in the
UI and in its content JSON (see deep/11). Claiming Exact for a Visual model
is a release-blocking defect.
