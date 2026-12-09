# Architecture
## Boundary
- `/data` — engine-agnostic source of truth (species, habitats, items, worlds). Engines read only.
- `/tests/scenarios` — engine-agnostic behavior fixtures (state → expected outcome).
- `/engines/<engine>` — engine-specific runtime. Never shared across engines.
## Stage 1 (planned, not yet implemented)
- `engines/threejs/src/sim/` — pure TS simulation (no Three.js imports), unit tested.
- `engines/threejs/src/render/` — Three.js orthographic rendering.
- `engines/threejs/src/input/` — action abstraction (touch, keyboard).
No systems implemented yet.
