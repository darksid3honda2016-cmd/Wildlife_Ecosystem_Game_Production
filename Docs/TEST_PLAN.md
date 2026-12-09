# Test Plan
| Layer | Tool | Status |
|---|---|---|
| Data validation | `tools/validate-data.mjs` (structural checks vs schema rules) | Implemented |
| Sim unit tests | Vitest (`engines/threejs/tests`) — 45 tests (+ restoration, wildlife response, hide stealth, objective chain) (behavior, needs, herd alarm, predation, stealth, hunt cooldown, butterfly, habitat suitability + roam bias, oscillation across 5 seeds, collision, spawns, discovery, movement) | Passing |
| Scenario fixtures | `/tests/scenarios/*.json` (rabbit_flees_player, fox_hunts_rabbit) | Passing |
| Manual device test | Desktop browser (in-app, incl. 375x812 emulation) | Passed; real phone touch + smoothness confirmed by user 2026-12-08 |
Acceptance criteria: spec §26.
