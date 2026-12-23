---
name: react-typescript-ui
description: Physia skill for react typescript ui; read before touching related code.
---
# react-typescript-ui
- Follow docs/04-architecture.md, docs/05-graphics-engine.md, docs/07-performance.md as applicable.
- No per-frame allocations in hot paths; pool and instance; measure before optimizing, budgets decide.
- Deterministic simulation; rendering never mutates sim state; worker boundaries respected.
- fa/en strings externalized; RTL-safe; human error messages with fix-it actions.
- Add tests + CI screenshot for visual changes; stage done only pushed + CI green + PROGRESS evidence.
