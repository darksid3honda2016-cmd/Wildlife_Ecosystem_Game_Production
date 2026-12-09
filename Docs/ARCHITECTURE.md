# Architecture
## Boundary
- `/data` — engine-agnostic source of truth (species, habitats, items, worlds). Engines read only.
- `/tests/scenarios` — engine-agnostic behavior fixtures (state → expected outcome).
- `/engines/<engine>` — engine-specific runtime. Never shared across engines.
## Stage 2 — Godot (`engines/godot`, GDScript)
- `sim/` = 1:1 port of the Three.js sim rules (rng bit-identical mulberry32, geometry, env, creature FSM, world). Data via `sim/data.gd` from `res://game_data` (copied from `/data` + `/tests/scenarios` by `tools/sync-godot-data.mjs`; gitignored).
- Sim coords meters, +y north; render `(x, -y) * 32 px`, Camera2D zoom keeps 16 m on the shorter side.
- `scenes/main.gd`: placeholder `_draw` art, floating touch joystick (`_unhandled_input`, mouse emulates touch), WASD/arrows, E/Space, DBG/` /F3 debug.
- Tests: `node tools/test-godot.mjs` → headless `tests/run_tests.gd` (fixtures by `kind`, parity + stability). Dev capture: `godot --path engines/godot -- --screenshot=out.png [--at=x,y] [--debug] [--sim=s]`.
- S2-M0 scope excludes restoration, hide, objectives, save (S2-M1).

## Stage 1 (smoke test implemented)
- `engines/threejs/src/sim/` — pure TS simulation (no Three.js imports), unit tested.
- `engines/threejs/src/render/` — Three.js orthographic rendering.
- `engines/threejs/src/input/` — action abstraction (touch, keyboard).
- Fixed 30 Hz sim step; render per frame. Seeded RNG.
- Rabbit FSM: idle ↔ roam; threat → alert → flee → return → idle. stateCooldownSeconds gates calm transitions.
- Dev-only `window.__game` hook (step/interact) for automated checks; stripped from production build.
- Camera: ortho, shorter screen side = 16 m, clamped to world bounds; re-checks window size every frame.
- `sim/env.ts`: collision + zone queries from WorldDef (circle push-out for trees/rocks/pond; bounds clamp).
- `sim/world.ts`: loads WorldDef + species; player velocity smoothing; discovery tracking (zones + landmark oak).
- Creature FSM (M2): needs (hunger/thirst/fatigue, 0–1) rise per species rates; priority threat > most urgent need over threshold > idle↔roam. States: idle, roam, seek_food/feed, seek_water/drink, seek_rest/rest, alert, flee, return. Only states listed in species `behaviors` are used.
- Env queries: `foodNear` (diet → flowers/bush objects; grass = open meadow, not forest/path/water/degraded), `waterNear` (pond shore), `shelterNear` (species `shelter` object types).
- Senses: resting = 0.6× detect range; fleeing tracks pursuer out to fleeDistance.
- Herd alarm: a creature that starts fleeing alerts conspecifics within `social.alarmRange`; ignored by animals calming down (`return`) or already ≥ fleeDistance from the threat (prevents ping-pong).
- Collision resolve alternates push-out + bounds clamp; restores previous position if pinched.
- Predation (M3): fox decides from idle — hungry + prey within detectRange → stalk (slow, stealthy: prey detection range × (1 − stalkStealth)) → hunt_attempt (run, chaseSeconds) → always ends safely (timeout, give-up distance, or prey dodges at DODGE_DISTANCE) → return + huntCooldown. Not hungry → occasional investigate. Player threat interrupts hunts. Prey are never removed (spec §15).
- Threat sources: player + every predator creature (kind = species id, with stealth while stalking).
- Flying species (`movement.flies`) ignore ground obstacles; clamped to bounds.
- Habitat: `env.habitatAt` = zone habitat ?? world `zoneDefaults[type]`, water raised within 25 m of water; `suitability` = preference-weighted mean. Roam target = best of 6 samples by suitability (+ small noise) → animals avoid the degraded patch.
- Player purpose (M4): `availableAction` picks one context action (gather > build > plant) with label + enabled; `act` performs it and pushes `events` (UI drains into a toast queue).
- Restoration: zone `restoration` {item, steps, spacing, restoredHabitat, onComplete.addFlowers}. Progress = plantings/steps; `env.habitatAt` lerps zone habitat → restoredHabitat; fully restored zone counts as grass food; completion adds flower objects (to a per-world clone of the WorldDef — shared data never mutated).
- Observation hide: build site with cost; standing within `hideRadius` sets `world.hidden` and gives the player threat `hideStealth` (0.85).
- Objectives: ordered data chain in world JSON (discover / collect (lifetime gathered) / restore / build / observe (hidden + non-flying creature within range for N s)). `objectiveStatus` returns UI-agnostic text.
- Save (M5): `sim/save.ts` versioned engine-agnostic format (SAVE_VERSION 1); `applySave` validates every field, clamps counts, ignores unknown ids / positions inside obstacles, re-derives restoration flowers. `ui/storage.ts` wraps localStorage (never throws; corrupted saves quarantined to `…save.bad.<ts>`). Autosave every 10 s, on objective/restore/build events, on pagehide/visibilitychange.
- Simulation LOD: creatures > 22 m from player and not in an encounter → `reduced` tier (update every 3rd tick with accumulated dt). Debug shows tier. Measured: 109 creatures ≈ 0.12 ms/step (desktop Node).
- Robustness: per-tick NaN guard resets a creature to home (counted in metrics); global error overlay saves progress and shows copyable details.
- Discovery: first time within 9 m of a species → "Discovered: X" + HUD species count.
- Tester metrics (local only): species first-seen times, objective completion times, avg fps, sim/render ms; ☰ → Copy test report.
- Debug overlay (DBG button / ` / F3): per-creature state + needs, state rings, target lines.
- HUD: objective chain (pond → oak → damaged ground → gather 3 berries), current zone, bag, contextual Gather button, pickup toast.
