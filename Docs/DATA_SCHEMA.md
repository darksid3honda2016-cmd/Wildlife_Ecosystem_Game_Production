# Data Schema
- Format: JSON, validated against JSON Schema (draft 2020-12) in `data/schema/`.
- Units: distance in meters (1 world unit = 1 m), time in seconds, needs normalized 0–1.
- IDs: lowercase snake_case, unique per type.
- Every file carries `schemaVersion` (integer).

| File | Schema | Content |
|---|---|---|
| `data/species/*.json` | `schema/species.schema.json` | One species per file |
