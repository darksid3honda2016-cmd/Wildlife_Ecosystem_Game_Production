# Test Plan
| Layer | Tool | Status |
|---|---|---|
| Data validation | `tools/validate-data.mjs` (structural checks vs schema rules) | Implemented |
| Sim unit tests | Vitest (`engines/threejs/tests`) — 57 tests (+ restoration, wildlife response, hide stealth, objective chain, save round-trip/malformed/rejection, storage corrupted/blocked, LOD, NaN recovery, discovery, 10× creature perf) (behavior, needs, herd alarm, predation, stealth, hunt cooldown, butterfly, habitat suitability + roam bias, oscillation across 5 seeds, collision, spawns, discovery, movement) | Passing |
| Scenario fixtures | `/tests/scenarios/*.json` (rabbit_flees_player, fox_hunts_rabbit) | Passing |
| C# sim tests (Stage 2) | `dotnet test engines/godot/Tests` — 14 xUnit tests incl. both shared fixtures, RNG parity with Three.js, collision, 5-seed stability | Passing |
| Manual device test | Desktop browser (in-app, incl. 375x812 emulation) | Passed; real phone touch + smoothness confirmed by user 2026-12-08 |
Acceptance criteria: spec §26.
