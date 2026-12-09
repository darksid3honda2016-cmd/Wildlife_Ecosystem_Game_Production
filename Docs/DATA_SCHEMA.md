# Data Schema
- Format: JSON, validated against JSON Schema (draft 2020-12) in `data/schema/`.
- Units: distance in meters (1 world unit = 1 m), time in seconds, needs normalized 0–1.
- IDs: lowercase snake_case, unique per type.
- Every file carries `schemaVersion` (integer).

| File | Schema | Content |
|---|---|---|
| `data/species/*.json` | `schema/species.schema.json` | One species per file |
| `data/species/deer.json` | species | Herbivore, browse+grass, herd alarm 12 m |
| `data/worlds/*.json` | `schema/world.schema.json` | Bounds, zones (circle/rect + optional habitat values), objects, resources, spawns |

Species fields added (M2): `recovery` {feed, drink, rest} (need reduction/s, required), `social.alarmRange` (optional), `shelter` (object types to rest beside, optional); behavior `seek_rest`.

World coordinates: x right, y up (north), meters. Zones listed later draw/query on top. `blocksPlayer` zones and `blocks` objects are solid for player and creatures.
`meadow_01.json` was generated once by `tools/gen-world-meadow01.py` (seeded); the JSON is the source of truth.
