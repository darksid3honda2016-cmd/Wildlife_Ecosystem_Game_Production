# Test Plan
| Layer | Tool | Status |
|---|---|---|
| Data validation | `tools/validate-data.mjs` (structural checks vs schema rules) | Implemented |
| Sim unit tests | Vitest (`engines/threejs/tests`) — 27 tests (behavior, needs, herd alarm, oscillation across 5 seeds, collision, spawns, discovery, movement) | Passing |
| Scenario fixtures | `/tests/scenarios/*.json` (1: rabbit_flees_player) | Passing |
| Manual device test | Desktop browser (in-app, incl. 375x812 emulation) | Passed; real phone touch + smoothness confirmed by user 2026-12-08 |
Acceptance criteria: spec §26.
