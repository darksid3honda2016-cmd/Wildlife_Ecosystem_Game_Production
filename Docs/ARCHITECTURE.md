# Architecture
## Boundary
- `/data` — engine-agnostic source of truth (species, habitats, items, worlds). Engines read only.
- `/tests/scenarios` — engine-agnostic behavior fixtures (state → expected outcome).
- `/engines/<engine>` — engine-specific runtime. Never shared across engines.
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
- Debug overlay (DBG button / ` / F3): per-creature state + needs, state rings, target lines.
- HUD: objective chain (pond → oak → damaged ground → gather 3 berries), current zone, bag, contextual Gather button, pickup toast.
