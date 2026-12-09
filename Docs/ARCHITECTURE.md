# Architecture
## Boundary
- `/data` — engine-agnostic source of truth (species, habitats, items, worlds). Engines read only.
- `/tests/scenarios` — engine-agnostic behavior fixtures (state → expected outcome).
- `/engines/<engine>` — engine-specific runtime. Never shared across engines.
## Stage 2 — Godot 4.7.2 C# (`engines/godot`)
- `Sim/` = engine-free C# library (namespace `Wildlife.Sim`, no Godot references): `Defs.cs` typed data model for `/data` (System.Text.Json, camelCase), `V2` double vector, `Rng` (mulberry32, bit-identical to Three.js), `Env`, `Creature`, `World`. Same rules as the Three.js sim.
- `Tests/Wildlife.Sim.Tests.csproj` (xUnit) compiles `Sim/**` directly and reads `/data` + `/tests/scenarios` from the repo: `dotnet test engines/godot/Tests`.
- `Wildlife.csproj` (Godot.NET.Sdk 4.7.2, net8.0, roll-forward) excludes `Tests/**`. `nuget.config` adds the editor's local GodotSharp packages.
- Game runtime reads `res://game_data` (synced from `/data` by `tools/sync-godot-data.mjs`; gitignored) and passes JSON text to `DataJson`.
- `Scenes/Main.cs`: placeholder `_Draw` art, floating touch joystick (`_UnhandledInput`), WASD/arrows, E/Space, DBG/`/F3. Sim coords meters +y north → screen `(x, −y) × 32 px`, zoom keeps 16 m on the shorter side. Dev capture: `godot --path engines/godot -- --screenshot=out.png [--at=x,y] [--debug] [--sim=s]`.
- S2-M1: `World` adds plantings with growth, `RestorationProgress`/`CompleteRestoration`, build sites + `HideAt` (player threat stealth), `AvailableAction`/`Act` (gather > build > plant), data-driven objectives + `ObjectiveStatus`. `Sim/Save.cs` = same JSON save format as the web build (tolerant `Apply`, never throws).
- Godot save: `user://save.json`; autosave 10 s, on milestone events, on window close / app pause / focus loss. Unreadable saves renamed `user://save.bad.<ts>.json`. "New game" button with confirm. Screenshot mode never touches the save (`--demo` stages restoration + hide for capture).
- Camera clamped to world bounds.
- S2-M2 ecology (both engines, same rules): `Ecology` holds food stocks 0–1 for food objects (`o:<index>`) and a grass grid (`g:<cx>,<cy>`, cell = `ecology.grassCell`); only depleted entries stored. Feeding depletes the chosen source by hunger eaten × `depletionFactor` × species `forageImpact`; animal stops below `minFood`; sources are chosen only at ≥ 2× `minFood` (hysteresis). Stocks regrow per type (`regrowPerSecond`). Grazed grass scales habitat food (×0.4–1). Saves include stocks (`food`, optional).
- Behaviour fixes found via ecology tests: prey ignore predators that are resting/eating/drinking; flee gives up after 10 s, then 8 s "bravery" (only threats inside half detect range trigger).
- **Platform note:** Godot 4.7 C# cannot export to Web (official 4.7 docs). Stage 2 mobile track = Android (experimental in Godot C#).
- Exports: `node tools/export-godot.mjs Android|Windows` → `engines/godot/export/` (gitignored). Presets in `export_presets.cfg` (Android: arm64-v8a, `com.wildlife.stage2`, non-Gradle template build, debug-signed; include_filter packs `game_data/*.json`). Android requires net9.0 (conditional TargetFramework), `Wildlife.sln`, ETC2/ASTC import, and an app icon (`icon.svg`).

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
