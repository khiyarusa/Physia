---
name: i18n-rtl-fa-en
description: Physia skill for i18n rtl fa en; read before touching related code.
---
# i18n-rtl-fa-en
- Follow docs/04-architecture.md, docs/05-graphics-engine.md, docs/07-performance.md as applicable.
- No per-frame allocations in hot paths; pool and instance; measure before optimizing, budgets decide.
- Deterministic simulation; rendering never mutates sim state; worker boundaries respected.
- fa/en strings externalized; RTL-safe; human error messages with fix-it actions.
- Add tests + CI screenshot for visual changes; stage done only pushed + CI green + PROGRESS evidence.
