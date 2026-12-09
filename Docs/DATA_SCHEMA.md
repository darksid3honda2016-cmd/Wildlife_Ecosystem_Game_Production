# Data Schema
- Format: JSON, validated against JSON Schema (draft 2020-12) in `data/schema/`.
- Units: distance in meters (1 world unit = 1 m), time in seconds, needs normalized 0–1.
- IDs: lowercase snake_case, unique per type.
- Every file carries `schemaVersion` (integer).

| File | Schema | Content |
|---|---|---|
| `data/species/*.json` | `schema/species.schema.json` | One species per file |
| `data/species/deer.json` | species | Herbivore, browse+grass, herd alarm 12 m |
| `data/species/fox.json` | species | Predator; prey rabbit; diet small_prey + fruit (bushes); `hunting` tuning |
| `data/species/butterfly.json` | species | Pollinator; nectar from flowers; flies |
| `data/worlds/*.json` | `schema/world.schema.json` | Bounds, zones (circle/rect + optional habitat values), objects, resources, spawns |

Species fields added (M2): `recovery` {feed, drink, rest} (need reduction/s, required), `social.alarmRange` (optional), `shelter` (object types to rest beside, optional); behavior `seek_rest`.

Species fields added (M3): `prey`, `hunting` {stalkSpeedFactor, stalkStealth, pounceRange, chaseSeconds, giveUpDistance, cooldownSeconds}, `movement.flies`; diet `fruit`; shelter `flowers`.
World field added (M3): `zoneDefaults` (habitat values per zone type, required).
World field (companion): `companion` {id, name, followDistance, maxSpeed, senseRange}.
World/species fields (day/night): world `dayNight` {dayLengthSeconds, startHour}; species `activeHours` [[from,to],…]. Scenario fixtures may set `hour`.
World field added (S2-M2): `ecology` {grassCell, minFood, depletionFactor, regrowPerSecond{grass, flowers, bush}} (required). Species field: `forageImpact` (optional, default 1; butterfly 0.25). Save field: `food` {objects{index→stock}, grass{"cx,cy"→stock}} (optional).
World fields added (playtest 1): zone `restoration.growSeconds`; objective type `discover_species`. Save plantings carry optional `t` (planted at sim time; missing = fully grown).
World fields added (M4): zone `restoration`, `buildSites` (structure, cost, hideRadius, hideStealth), `objectives` (ordered chain); resource kind `sticks`.
Save format v1 (`sim/save.ts`): saveVersion, worldId, savedAt, time, player{x,y}, inventory, gathered, resources{id→amount}, plantings{zoneId→[{x,y}]}, built[], objective, observeTime, discovered[], seenSpecies[], metrics{firstSeen, objectiveAt, recoveries}, creatures[{id,x,y,hunger,thirst,fatigue}]. Newer versions rejected; missing fields default. Saves are engine-specific runtime data — cross-stage migration not promised (spec §9).

Scenario fixtures carry `kind` (`creature_vs_player`, `predator_prey`) so each engine's runner picks the right ones.

World coordinates: x right, y up (north), meters. Zones listed later draw/query on top. `blocksPlayer` zones and `blocks` objects are solid for player and creatures.
`meadow_01.json` was generated once by `tools/gen-world-meadow01.py` (seeded); the JSON is the source of truth.
