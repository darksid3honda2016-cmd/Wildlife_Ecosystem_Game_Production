# Test Plan
| Layer | Tool | Status |
|---|---|---|
| Data validation | `tools/validate-data.mjs` (structural checks vs schema rules) | Implemented |
| Sim unit tests | Vitest (`engines/threejs/tests`) — 7 tests | Passing |
| Scenario fixtures | `/tests/scenarios/*.json` (1: rabbit_flees_player) | Passing |
| Manual device test | Desktop browser (in-app, incl. 375x812 emulation) | Passed via dev hook; real phone NOT yet tested |
Acceptance criteria: spec §26.
