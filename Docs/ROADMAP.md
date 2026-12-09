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

## Stage 2 — Godot 4.7.2 stable, C# (.NET) (current)
Goal: deeper simulation, better animation/world interaction, first 3D transition test. Built against the same `/data` and `/tests/scenarios`.
| Milestone | Scope | Status |
|---|---|---|
| S2-M0 Smoke test | C# sim library + xUnit (14 tests incl. both fixtures, RNG parity, collision, 5-seed stability); Godot C# scene renders; touch + keyboard | Built + verified; exports work: Android debug APK (arm64, 104 MB, signed) + Windows exe (smoke-tested); APK not yet run on a phone; interactive play not yet checked by user |
| S2-M1 Parity | Full Stage 1 loop in Godot C#: restoration with 25 s growth, hide, context actions, 7-step objective chain incl. find-every-species, versioned save (same format as web build) | Built + verified: 28 C# tests (+ reads a web-build save), screenshots; user hands-on play pending; no tester menu/report yet |
| S2-M2 Deeper simulation | Done: food depletion + regrowth; day/night activity (8-min day, species active hours, rest when inactive, night tint + clock). Deferred: population dynamics (after testers) | Built + verified (48 C# / 76 web tests, screenshots) |
| S2-M3 Animation + interaction | Creature sprites from Rodin/Blender (fox, rabbit v2, deer) + 5 butterfly cut-outs, heading rotation, butterfly flap. Walk cycles deferred (needs rigging) | Done (sprites) |
| S2-M4 3D transition test | `Scenes3D/test3d.tscn`: same C# sim rendered in 3D with Rodin glTF models (auto-normalized), primitive trees/rocks/bushes, third-person follow camera, sun + sky driven by the sim clock | Done — day + night verified by screenshot; Rodin GLB → Godot import pipeline proven |

### Stage 2 platform tracks (decision 2026-12-09)
| Track | Build | Device |
|---|---|---|
| PC | Godot C# Windows export (`node tools/export-godot.mjs Windows`) | Dev PC |
| iPhone | Stage 1 Three.js web build (Netlify), updated from the same `/data` | User's iPhone |
| Android | Debug APK builds and is verified offline; no device to test | — |
Watch item: Godot C# web export (re-check each release). Native iOS needs a Mac + Apple Developer account (applies to all later stages).

## Stage 3 Unity / Stage 4 Unreal
Not started. Entry requires previous stage exit checklist + user approval.
