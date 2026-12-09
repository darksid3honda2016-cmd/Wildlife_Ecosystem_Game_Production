# Roadmap
## Stage 1 — Three.js (current)
| Milestone | Status |
|---|---|
| M0 Setup + smoke test | **Passed 2026-12-08** — desktop + real phone verified by user |
| M1 Player + habitat | **Passed 2026-12-08** — user confirmed on phone |
| M2 Creature behavior | Built + verified (browser); user approved moving to M3 (phone result not explicitly reported) |
| M3 Predator + ecosystem | **Passed 2026-12-08** — user confirmed smooth on phone |
| M4 Purpose + restoration | **Passed 2026-12-08** — user completed full chain on phone |
| M5 Save, stability, private test | Built + verified (57 tests, browser); hosted at https://precious-flan-bf3b90.netlify.app (public, verified 200 without login); tester round pending |
**Stage 1 exit (2026-12-08):** M0–M4 passed on user's phone; M5 built and hosted. External tester round NOT run (no testers available) — user approved advancing anyway. Stage 1 build stays live for later testers.

## Stage 2 — Godot 4.7.2 stable, GDScript (current)
Goal: deeper simulation, better animation/world interaction, first 3D transition test. Built against the same `/data` and `/tests/scenarios`.
| Milestone | Scope | Status |
|---|---|---|
| S2-M0 Smoke test | `engines/godot` project; load `/data` JSON; headless GDScript test runner; port enough sim to pass both scenario fixtures; top-down scene with player + rabbit; touch + keyboard; Windows + web (or Android) export test | Built + verified: 9/9 Godot tests (both fixtures, RNG parity, collision, 5-seed stability), scene renders; **export pending (templates not installed)**; interactive play not yet checked by user |
| S2-M1 Parity | Full Stage 1 loop in Godot (all species, restoration, hide, objectives, save) passing all fixtures | Not started |
| S2-M2 Deeper simulation | Scope TBD with user (candidates: food depletion + regrowth, day/night activity, population dynamics) | Not started |
| S2-M3 Animation + interaction | Sprite animation (Blender-rendered), richer world interactions | Not started |
| S2-M4 3D transition test | One Blender glTF creature in a Godot 3D test scene; pipeline validated | Not started |

## Stage 3 Unity / Stage 4 Unreal
Not started. Entry requires previous stage exit checklist + user approval.
