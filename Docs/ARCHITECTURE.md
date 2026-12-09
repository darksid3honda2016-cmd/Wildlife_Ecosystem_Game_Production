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
- HUD: objective chain (pond → oak → damaged ground → gather 3 berries), current zone, bag, contextual Gather button, pickup toast.
