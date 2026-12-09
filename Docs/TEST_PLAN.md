# Test Plan
| Layer | Tool | Status |
|---|---|---|
| Data validation | `tools/validate-data.mjs` (structural checks vs schema rules) | Implemented |
| Sim unit tests | Vitest (`engines/threejs/tests`) — 57 tests (+ restoration, wildlife response, hide stealth, objective chain, save round-trip/malformed/rejection, storage corrupted/blocked, LOD, NaN recovery, discovery, 10× creature perf) (behavior, needs, herd alarm, predation, stealth, hunt cooldown, butterfly, habitat suitability + roam bias, oscillation across 5 seeds, collision, spawns, discovery, movement) | Passing |
| Scenario fixtures | `/tests/scenarios/*.json` (rabbit_flees_player, fox_hunts_rabbit) | Passing |
| C# sim tests (Stage 2) | `dotnet test engines/godot/Tests` — 48 xUnit tests (incl. 9 ecology, 11 day/night): both shared fixtures, RNG parity, collision, 5-seed stability, restoration growth, wildlife response, hide, objective chain, save round-trip/mid-growth/rejects/malformed, reads a web-build save | Passing |
| Manual device test | Desktop browser (in-app, incl. 375x812 emulation) | Passed; real phone touch + smoothness confirmed by user 2026-12-08 |
Acceptance criteria: spec §26.
