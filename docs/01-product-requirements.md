# Product requirements

## Goal
Complete, bounded, buildable scope with explicit non-goals so the agent never invents features or leaves half-systems.

## Scope and detailed requirements
- Each lab has: free play, 10+ hand-authored guided experiments, missions with checkable goals, live measurements, and reset/undo.
- Scene save/load/export (JSON), screenshot export, and experiment report export (PDF/markdown) with graphs.
- Non-goals: no multiplayer in v1, no cloud accounts, no AI chat inside the app, no monetization code.

## User experience (lively, tidy, beginner-first)
- Progress is visible as a gentle path, never a cluttered dashboard.

## Graphics and visual quality
- Every lab has a distinct color identity within one design system.

## Physics correctness (honest science, no fake claims)
- Each experiment states the law it demonstrates and the model's limits in plain words.

## Performance on weak systems
- Scene files stay small (instancing + references, no embedded meshes by default).

## Edge cases and probable bugs (must be handled and tested)
- Importing a scene from a newer version warns and loads what it can, never crashes.

## Acceptance criteria (evidence required, agent claim is not enough)
- Feature checklist in this doc maps 1:1 to tests or screenshots.
- A stage is done only with a pushed commit, green CI, and PROGRESS.md evidence (tests run, screenshots, budgets).
- No stubs, no placeholder screens, no inflated numbers, no auto-generated filler content presented as hand-authored depth.
- Every number that affects simulation or quality is configurable in one typed config, never a magic constant buried in UI code.
