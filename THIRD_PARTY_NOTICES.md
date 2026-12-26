# Third-party notices

Physia is licensed under the MIT License (see `LICENSE`). It bundles or depends
on the following open-source software and fonts; their licenses are reproduced by
the respective projects and included in the npm/Tauri dependency metadata in the
source distribution.

| Component                                                              | Version            | License                   | Usage                           |
| ---------------------------------------------------------------------- | ------------------ | ------------------------- | ------------------------------- |
| React / React DOM                                                      | 18.3.1             | MIT                       | UI runtime                      |
| Zustand                                                                | 5.1.1              | MIT                       | client state store              |
| Three.js                                                               | 0.180.0            | MIT                       | WebGL2 renderer                 |
| Rapier 3D (`@dimforge/rapier3d-compat`)                                | 0.21.0             | Apache-2.0                | rigid-body physics              |
| Tauri (`tauri`, CLI, API, plugins dialog/opener/store/single-instance) | 2.x                | MIT or Apache-2.0         | desktop shell                   |
| Vazirmatn Variable font                                                | bundled            | SIL Open Font License 1.1 | Persian UI typography           |
| Inter Variable font                                                    | bundled            | SIL Open Font License 1.1 | English UI typography           |
| Vite / React plugin                                                    | 6.x                | MIT                       | build tooling (dev only)        |
| TypeScript / ESLint / Prettier / Vitest / Playwright                   | pinned in lockfile | MIT / Apache-2.0          | build & test tooling (dev only) |

Notes:

- Full license texts for bundled dependencies are available in their upstream
  packages and in the source tree's lockfile-resolved `node_modules` after
  `pnpm install`. Shipping a combined license-text bundle inside installers is a
  1.1 packaging item.
- Creator corner contacts (Amin, Telegram `@mozrd`, Rubika `@angosht0`) are the
  only personal data in the app; no telemetry or analytics libraries are bundled.
- Fonts are self-hosted as local WOFF2 assets; no network font loading occurs.
