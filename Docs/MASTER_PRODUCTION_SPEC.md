# WILDLIFE ECOSYSTEM GAME
## Production Master Specification & Claude Code Build Instructions — v2 (Staged Engine Ladder)

**Document status:** Production baseline v2 — supersedes v1 (Unreal-first)
**Date:** 2026-12-08
**Project type:** Independent single-player wildlife discovery and ecosystem simulation adventure
**Working title:** Totally Tooned (chosen by the owner 2026-12-10; may still change before release)
**Development strategy:** Staged engine ladder — Three.js → Godot → Unity → Unreal; advance only on working builds + test results
**Stage 1 target:** Three.js browser-based, 2D top-down, mobile-first prototype
**Platform tracks:** Separate mobile and PC beta tracks; shared design rules + compatible content data; no cross-play

---

# PART I — PROJECT IDENTITY AND NON-NEGOTIABLE CONSTRAINTS

## 1. Project separation
Completely independent project. Do not import or reuse lore, characters, assets, systems, names, mechanics, requirements, documents, or assumptions from any other project (NYTHERION, GENESIS AI, Primal Fantasy, WILDBLOOD, or any other).

## 2. Development ownership and resources
User is solo creator and decision-maker, building with Claude Code, Blender, Blender Python (and ChatGPT for planning).
- Do not recommend hiring external developers, artists, designers, writers, consultants, or studios.
- Do not recommend purchasing tools the user already owns.
- Prioritize time savings, automation, reusable systems, clear specs, manageable scope.
- Claude Code implements and modifies files but must not assume generated code is correct.
- Build, run, test, profile, and validate all important changes.
- Never claim a feature works unless built and verified.

## 3. Locked platform and multiplayer constraints
- Strictly single-player at launch. No multiplayer, co-op, PvP, guilds, matchmaking, servers, shared worlds, or networking.
- No PC–mobile cross-play. PC and mobile are separate editions in the same fictional universe.
- PC = deeper, larger experience. Mobile = compact, optimized, touch-first, complete game — not a demo or port.
- **The mobile game must not be held hostage by the PC version.** Separate mobile and PC beta tracks (see Part VII).
- Multiplayer reconsidered only if real tester data later shows demand.
- Core gameplay works offline. Storefront/cloud-save/achievement integrations later; never a server dependency for core play.

## 4. Monetization and player-respect principles
Fully ad-free. Do not implement: ads of any kind (forced, rewarded, banner, interstitial, pay-to-remove), pay-to-win, paid loot boxes, forced daily logins, punitive streaks, wait timers, energy systems, engagement manipulation, or any monetization hooks in prototypes.

Pricing not locked. Candidates (research later): premium PC; mobile intro + one-time full unlock, or premium mobile. Expansions must add meaningful content; base game complete.

## 5. Current product hypothesis — not a final genre lock
**Single-player wildlife discovery and ecosystem simulation adventure.**

Player promise:
> Explore a living world where wildlife behaves, survives, and responds to the environment. Discover creatures, understand their needs, improve habitats, and see the world change through your actions.

Pillars: 1) Wildlife discovery 2) Believable creature behavior 3) Habitat restoration 4) Building/customization (supporting) 5) Exploration and progression. Light survival only.

Core loop: **Explore → Observe → Discover → Improve/restore → See ecological results → Unlock → Explore further.**

Hypothesis; validate with testers at every stage.

---

# PART II — STAGED DEVELOPMENT STRATEGY

## 6. The development ladder

| Stage | Engine | Form | Purpose |
|---|---|---|---|
| **1 — Start here** | **Three.js** | 2D top-down, browser, mobile-first | Prove core loop: discovery, behavior, restoration. Touch controls, small map, simple wildlife. |
| 2 | Godot 4 (stable) | Expanded 2D → early 3D | Deeper simulation, better animation + world interaction, begin 3D transition tests. |
| 3 | Unity 6 (stable) | Advanced 3D | Advanced 3D wildlife, larger environments, improved simulation; separate PC and mobile production requirements. |
| 4 — Final | Unreal Engine (latest stable, never Preview) | High-end 3D | Final visual quality, advanced creature animation, high-end PC, optimized mobile where appropriate. |

## 7. Advancement rule
**Advance on working builds and test results, never on dates.** A stage is exited only when:
- Its gate checklist passes (Part VI).
- Tester evidence shows the loop is fun/understood at the current fidelity.
- The next stage's added capability is needed to answer the next design question.
- User explicitly approves the move.

Stopping or staying at a stage longer is a valid outcome. Do not skip stages without user approval.

## 8. Camera by stage
- Stages 1–2: top-down (orthographic) camera, player-following.
- Stage 3+: third-person follow camera is the current target for 3D (from v1). **Pending user confirmation** — do not lock.

## 9. Engine migration safeguard (critical)
Moving engines is **not** an upgrade button. Rendering, physics, animation, input, and gameplay runtime differ per engine. Engine-specific gameplay code will be adapted or rebuilt each stage.

**Carry forward (engine-agnostic, must be designed for portability from day one):**
- Creature definitions and species statistics.
- Habitat and ecosystem rules.
- Item, resource, progression data.
- World layouts and environmental settings.
- Blender source models, textures, compatible exports (glTF 2.0 preferred — supported by Three.js, Godot, Unity, Unreal).
- Design specifications and automated gameplay tests (as behavior specs + data fixtures).

**Rules to enforce this:**
- All content data lives in `/data` as plain JSON (with JSON Schema in `/data/schema`). No engine-specific formats as source of truth.
- Engine code only *reads* `/data`; never hard-code species stats, habitat rules, or item values in engine code.
- Ecosystem/behavior rules are specified in docs as decision tables/thresholds so each engine implementation can be tested against the same expected outcomes.
- Gameplay tests are written as scenario fixtures (input state → expected outcome) in `/tests/scenarios`, reusable across engines.
- World layouts stored as engine-neutral data (grid/coords, zone tags, object placements), not only as engine scene files.
- Each engine implementation lives in its own folder (`/engines/threejs`, `/engines/godot`, …). Never mix.
- Save data uses a documented, versioned schema; migration across stages is optional, not promised.

## 10. Stage 1 technical baseline (Three.js)
- Three.js (pinned exact version), orthographic camera, sprite/plane-based 2D rendering.
- TypeScript + Vite (lightweight dev server/build). No heavy frameworks unless justified.
- Mobile-first: touch controls (virtual joystick or tap-to-move + tap-to-interact), portrait/landscape decision documented, responsive UI.
- Runs in mobile browsers; desktop browser for development/PC track testing.
- Simulation logic separated from rendering: pure TS modules (`sim/`) with no Three.js imports → unit-testable and directly portable as reference logic.
- Local save via browser storage with versioned schema + corrupted/missing fallback.
- Offline-capable where practical (PWA optional, later).

## 11. Architecture principles (all stages)
- Do not build elaborate frameworks before proving the loop.
- Data-driven species: new species = new data, not copied AI.
- Gameplay rules independent from presentation.
- Modular components, clear ownership, no unnecessary abstraction.
- No per-frame full AI for every creature: event-driven updates, timers, spatial queries, simulation LOD.
- Deterministic/seeded simulation where useful for debugging and cross-engine test parity.
- Automated tests for data validation and critical logic.
- Consistent naming and folder structure. Decisions documented in `Docs/`.

## 12. Blender asset pipeline
- Stage 1: 2D sprites/placeholders (may be rendered from Blender via Python batch scripts for consistency with later 3D).
- Stage 2+: glTF 2.0 as primary interchange (Godot-documented workflow); FBX only if a later engine import test requires it.
- Consistent scale, origins, naming, UVs, materials, skeletons, animation conventions from the start.
- Source files (`/assets_source`) separate from exports (`/assets_export`). Never overwrite source with exports.
- Automate export, naming, validation, batch processing with Blender Python where reliable.
- Per creature (3D stages): mesh + skeleton, collision, species-appropriate animations (idle, locomotion, feed, rest, alert, flee…), LOD plan, material/texture budget, documented scale/pivot.
- Placeholders first; no final assets before behavior is proven.

---

# PART III — STAGE 1 FIRST PLAYABLE (THREE.JS, 2D TOP-DOWN)

## 13. Definition
A small, self-contained, browser-based, mobile-first 2D top-down prototype for private testers. Not the full game; not a content promise. Proves the core promise in a short, understandable session.

## 14. Scope
**Environment (small map)**
- One connected forest-meadow habitat; readable paths and landmarks.
- One water source; vegetation, shelter, feeding locations.
- One visibly degraded patch that can be improved.
- Daylight only; weather/seasons deferred.

**Player**
- Top-down orthographic follow camera.
- Touch controls (primary); keyboard/mouse in desktop browser for dev + PC-track testing.
- Responsive movement, interaction prompts, basic gathering.
- Simple HUD: discovery/objective status, interaction feedback. Touch-sized UI.
- No complex inventory or customization.

**Prototype wildlife (placeholder; roster not final)**
- Rabbit — prey; forage, rest, alert, flee.
- Deer — herbivore; browse, drink, rest, alert; nearby-conspecific awareness if feasible.
- Fox — predator; roam, investigate, stalk/approach, hunt attempt, rest.
- Butterfly — ambient pollinator; flower attraction, simple movement, rest.
Species added/removed via `/data` only.

**Habitat:** grass/vegetation, flowers, bushes/trees, water, shelter/cover, simple habitat-quality values.

**Player activities**
1. Enter habitat. 2. Explore and discover wildlife. 3. Observe recognizable behaviors. 4. See one predator-prey interaction. 5. Gather a few resources. 6. Improve one degraded patch. 7. See visible environmental response. 8. Complete one short objective. 9. Save, exit, reload with progress retained.

**Out of scope (Stage 1):** multiplayer; large/open world; multiple biomes; many species; genetics; full food webs; migration; disease; deep social hierarchies; breeding; large crafting; extensive building; quest campaign; monetization; ads; accounts/backend; app-store release; cross-play; 3D.

## 15. Stage 1 smoke test — mandatory first
Isolated test scene in Three.js:
- Orthographic top-down camera following player.
- Touch + keyboard movement.
- Small tile/sprite environment.
- One creature: idle → move to target → detect player → react (flee) → return to safe behavior.
- One interactable resource.
- Species data loaded from `/data` JSON (proves data-driven path).
- Production build served locally and opened on desktop browser and at least one real phone (phone reaches dev PC over local Wi-Fi via `vite --host`; HTTPS only if a needed browser API requires it).

Verify:
- Dev server runs; production build succeeds.
- Runs on desktop browser and a real mobile device browser (touch works).
- `sim/` unit tests run and pass.
- Data validation against JSON Schema passes.
- Claude Code edit → build → test loop works.
- Frame time acceptable on dev PC (RTX 4060 Ti 8 GB reference — dev machine, not minimum spec) and on the test phone.

If failing: diagnose and fix actual blocker. Do not silently change engines.

---

# PART IV — REUSABLE GAMEPLAY SYSTEMS (DESIGN, ENGINE-AGNOSTIC)

## 16. Player and camera
- Stage 1–2: top-down follow, smoothing without excess lag, wildlife stays visible.
- Stage 3+: third-person follow (pending confirmation) with collision/obstruction handling.
- Interaction by proximity/tap.
- Input abstracted into actions (move, interact, menu) so gameplay never reads raw keys/touches.
- Separate input mappings and UI per platform track.

Acceptance: natural movement, camera never hides wildlife, responsive documented input.

## 17. Creature framework
One reusable foundation, data-driven species definitions. Conceptual components: identity/species data, needs, perception, movement, behavior selection (state machine or utility), animation state mapping, habitat evaluation, interaction hooks, saveable state.

Do not force every species to use every behavior.

**Needs (simple):** hunger, rest/fatigue, safety/threat, water where appropriate, social only where observable. Thresholds + ranges + debug visibility.

**States (only as needed):** Idle, Roam, SeekFood, Feed, SeekWater, Drink, Rest, Investigate, Alert, Flee, Stalk, HuntAttempt, Return. Cooldowns + transition rules prevent oscillation.

**Perception:** food, water, shelter, threats, player, relevant creatures — limited by range and reasonable filters (line of sight in 3D; range/cover in 2D). No every-creature-scans-everything.

**Species differences via data:** speed/movement style, preferred habitat, food type, alertness/detection range, flee distance/response, activity pattern, predator/prey role, social tendency. Not just color/size.

## 18. Simulation LOD and performance
Tiers: near/relevant = full; nearby not relevant = reduced frequency; distant = abstract/low frequency; unloaded = persisted state only.
- Configurable update intervals; spatial partitioning as populations grow.
- Track active creature count and update cost.
- Debug overlay: creature state + sim tier.
- Profile first; fix measured bottlenecks only.
- Mobile performance budget defined and measured per stage.

## 19. Habitat and ecosystem
Values: food, water, shelter/cover, vegetation condition, disturbance/safety, overall suitability. Species evaluate suitability via data preferences.

Restoration must visibly: improve vegetation, raise food availability, change suitability value, make wildlife more likely to visit/stay, show progress feedback. Not a complete ecological sim yet.

## 20. Predator-prey interaction
One clear example: fox detects/investigates rabbit → rabbit detects threat, flees → fox pursues or abandons (distance, conditions, cooldown) → both return to normal. No gore; approachable tone.

## 21. Gathering, restoration, building
- **Gathering:** 1–2 resource types, clear feedback, counts persist.
- **Restoration:** one patch, few actions/materials, visible before/after, habitat value update, at least one measurable wildlife effect.
- **Building:** one simple useful structure (observation hide or habitat support), fixed/limited placement.

## 22. Save and load
Local single-player, versioned schema. Persist: player position/safe spawn, objective progress, resources, restoration state, key habitat state, required creature state. Never store transient references. Test: new game, save, quit, reload, corrupted/missing save fallback.

---

# PART V — VISUAL AND AUDIO DIRECTION

## 23. Visual direction
Not locked. Stage 1: clean readable 2D top-down — distinct silhouettes, clear vegetation/terrain layers, consistent scale, readable resources and habitat condition (degraded vs restored must be obvious at phone size). Later stages: attractive natural lighting, good animal proportions/locomotion, performance-aware foliage. No polishing before gameplay works.

## 24. Audio
Stage 1: ambient habitat loop, footsteps, interaction/gathering feedback, a few species sounds if available, distinct discovery/restoration cues. Never a blocker. Licensed or original only; maintain `Docs/ASSET_LICENSES.md`. Respect mobile browser autoplay rules (audio starts on first user tap).

---

# PART VI — STAGE GATES AND MILESTONES

## 25. Stage 1 milestones (Three.js)

**M0 — Setup + smoke test:** toolchain versions recorded; repo + backup; folder structure; `/data` + schema; smoke test (Section 15) passing on desktop and phone. *Gate: no content production until pass.*

**M1 — Player + habitat:** top-down movement/camera, touch + keyboard, small connected habitat, basic interaction. *Gate: explore and interact on phone without blocking bugs.*

**M2 — Creature behavior:** shared framework; rabbit + deer; feed, rest, roam, alert, flee; debug overlay. *Gate: recognizable behavior, no state thrashing.*

**M3 — Predator + ecosystem:** fox, rabbit threat response, predator-prey, butterfly, habitat suitability + food/water relationships. *Gate: habitat feels alive without player commands.*

**M4 — Purpose + restoration:** gathering, small inventory, restoration, visible change, one structure, one objective. *Gate: new player understands purpose and gets a satisfying result.*

**M5 — Save, stability, private test:** save/load, error handling, mobile + desktop performance pass, usability/accessibility pass, tester build (hosted URL or local), feedback form. *Gate: new tester completes the loop unaided.*

## 26. Stage 1 exit checklist
- [ ] Builds from clean checkout; toolchain versions recorded.
- [ ] Runs on desktop browser and target phone browsers.
- [ ] Touch controls work; keyboard works on desktop.
- [ ] Camera reliable; wildlife always readable.
- [ ] All four species spawn and function from `/data`.
- [ ] Species-appropriate behaviors; food/activity locations found.
- [ ] Threat response and one predator-prey interaction work.
- [ ] Habitat values affect at least one creature decision.
- [ ] Gather, restore one patch, visible change, one objective completes.
- [ ] Save/reload preserves progress; corrupted save handled.
- [ ] No repeatable critical crash; no severe persistent hitch (measured).
- [ ] Debug tools show creature state + sim tier.
- [ ] `sim/` tests and scenario fixtures pass.
- [ ] New tester starts without developer help.
- [ ] Tester evidence reviewed; user approves move to Stage 2.

Performance targets set from measured hardware, never invented.

## 27. Later stage gates (outline; detail when reached)
- **Stage 2 (Godot):** reimplement against same `/data` + scenario fixtures; all Stage 1 fixtures pass; deeper sim + animation; 3D transition test scene with one glTF creature from Blender.
- **Stage 3 (Unity):** 3D vertical slice; separate PC and mobile production requirements and budgets; fixtures pass.
- **Stage 4 (Unreal, latest stable only):** final-quality production; high-end PC; optimized mobile where appropriate.
Each later stage begins with its own smoke test before content.

---

# PART VII — TESTING: SEPARATE MOBILE AND PC BETA TRACKS

## 28. Track structure
- **Shared:** design rules, `/data` content, scenario fixtures, universe.
- **Separate per track:** controls, UI/UX, performance budgets, content scope, tester groups, feedback analysis, release cadence.
- Mobile track never waits on PC features; PC track never constrains mobile UI or budgets.
- Stage 1 is mobile-first; the PC track uses the desktop browser build for early signal.

## 29. Testers
~10–20 external testers per track, not involved in development. Practical sample, not market survey. Give a short objective; observe natural behavior.

Record: control comprehension, time to first discovery, creatures observed + duration, noticed reactions, predator-prey understood, restoration completed + understood, confusion points, quit points, voluntary continuation, replay intent, bugs/crashes/hitches/input issues, device + browser.

Open questions: 1) What did you enjoy most? 2) What felt boring/repetitive? 3) What confused you? 4) What did you expect to do but couldn't? 5) Want to play more — why/why not? 6) What would make you recommend or buy a finished version?

Compliments ≠ purchase intent. Track behavior and return rate.

---

# PART VIII — CLAUDE CODE OPERATING INSTRUCTIONS

## 30. Role
Senior technical implementation agent for this solo-developed game. Build incrementally from this spec; protect scope, stability, and the user's creative control. User is product owner.

## 31. Mandatory workflow before modifying
1. Inspect workspace and existing files. 2. Identify toolchain versions, structure, build setup, working state. 3. Read all docs. 4. New vs existing project. 5. Concise plan for next milestone only. 6. Risks, dependencies, files to change. 7. Never overwrite/delete work without reason + recoverable copy. 8. Verify any asset, package, or feature exists before relying on it.

## 32. Implementation rules
- Small verifiable increments; smallest change meeting acceptance criteria.
- No premature future systems; no multiplayer, online, monetization, ads, cross-play, or unrelated concepts.
- No unnecessary dependencies; justify any package before adding; pin versions.
- Content values in `/data`, never hard-coded in engine code.
- Simulation logic free of rendering imports.
- Clear naming; comment non-obvious behavior only.
- Debug logging + visualization for creature decisions.
- Validate data at startup and in tests.
- No per-frame full logic for all creatures; no monolithic classes; no duplicated species behavior; no mass placeholder generation.
- Never claim tests passed unless run and inspected.

## 33. Build-and-test loop
1. State intended result. 2. Inspect files/APIs. 3. Implement smallest coherent change. 4. Lint/typecheck. 5. Build. 6. Run tests. 7. Run in browser (desktop; phone when touch/mobile affected). 8. Inspect console/logs. 9. Fix regressions. 10. Report: changed / tested / passed / failed / unverified.
If a tool is unavailable, say so. Never fabricate results.

## 34. Stop conditions — ask user before
- Advancing to the next engine stage or changing engine/major version.
- Multiplayer/online architecture; changing offline/single-player assumptions.
- Changing PC/mobile separation or track structure.
- Ads or monetization.
- Expanding stage scope.
- Deleting/replacing user-created assets.
- Paid dependencies or services.
- Major irreversible restructuring.
- Locking camera, art style, or other "not yet decided" items.
Routine details: choose sensibly, document, proceed.

## 35. Required documentation
- `README.md` — overview + setup.
- `Docs/MASTER_PRODUCTION_SPEC.md` — this spec.
- `Docs/DECISIONS.md` — dated decisions + rationale.
- `Docs/ROADMAP.md` — stages, milestones, status.
- `Docs/ARCHITECTURE.md` — systems, data/engine boundary.
- `Docs/DATA_SCHEMA.md` — portable data formats.
- `Docs/ASSET_PIPELINE.md` — Blender → engine workflow per stage.
- `Docs/TEST_PLAN.md` — tests, scenario fixtures, acceptance.
- `Docs/KNOWN_ISSUES.md`, `Docs/CHANGELOG.md`, `Docs/ASSET_LICENSES.md`.
Docs must reflect actual state; never describe nonexistent features.

## 36. Folder structure
```
/Docs
/data            # engine-agnostic JSON: species, habitats, items, worlds
/data/schema     # JSON Schema
/tests/scenarios # engine-agnostic behavior fixtures
/assets_source   # Blender source (never overwritten)
/assets_export   # sprites, glTF exports
/engines/threejs # Stage 1 implementation
/engines/godot   # Stage 2 (later)
/tools           # Blender Python + validation scripts
```

---

# PART IX — INITIAL CLAUDE CODE TASK

## 37. Start here
Do not implement the whole game in one pass.

**Task 1 — Audit + foundation**
- Inspect workspace; confirm Node.js/npm, Git, Blender versions.
- Create/verify version control and backup strategy (local Git + off-machine copy; private remote only with user approval).
- Create folder structure (Section 36) and docs (Section 35).
- Create `/data` schemas + rabbit species definition.
- Project health report; list missing prerequisites.
- No art or full gameplay systems yet.

**Task 2 — Stage 1 smoke test (Section 15)**
- Three.js + Vite + TypeScript, pinned versions.
- Orthographic top-down camera; player with touch + keyboard.
- Small sprite/tile scene; one creature (rabbit) from `/data`: idle/move/detect/flee/return.
- One interactable resource.
- `sim/` unit tests; schema validation.
- Production build; test on desktop browser + real phone.

**Task 3 — Report**
Toolchain versions; structure; files created/modified; build + test results; errors/warnings; desktop + phone performance observations; risks; recommended next task.

Wait for user approval before moving from smoke test to M1.

---

# PART X — PRODUCTION DECISION REGISTER

## Confirmed by user
- Independent wildlife ecosystem game.
- **Staged engine ladder: Three.js → Godot → Unity → Unreal; advance on working builds/test results, not dates.**
- **Stage 1 = Three.js 2D top-down, mobile-first, browser-based.**
- **Separate mobile and PC beta tracks; shared design rules + compatible content data; mobile not held hostage by PC.**
- **Engine-agnostic data/assets/specs/tests carried forward; engine-specific code rebuilt per stage.**
- Solo creation with Claude Code, Blender, Blender Python (ChatGPT for planning).
- Strictly single-player; no multiplayer at launch; no cross-play.
- PC and mobile separate editions, same universe; mobile is complete, not a demo.
- No ads.

## Superseded (v1)
- Unreal Engine 5.8 as starting production engine → now Stage 4 only.
- PC vertical slice first → now mobile-first Stage 1 with parallel PC track.
- Third-person camera for first playable → top-down for Stages 1–2.

## Current recommendations, not locks
- Third-person follow camera from Stage 3 (pending confirmation).
- TypeScript + Vite for Stage 1.
- glTF 2.0 as primary 3D interchange.
- Wildlife discovery + ecosystem sim positioning; Discoverer + Caretaker + Builder motivations; light survival.
- One forest-meadow habitat; rabbit, deer, fox, butterfly prototypes.
- 10–20 testers per track.

## Not yet decided
Final title; art style/realism level; species roster/count; world structure/habitat count; PC and mobile content scope; min PC hardware; target mobile devices; portrait vs landscape on mobile; pricing/store; release date; per-stage language split (e.g., GDScript vs C# in Godot, C++/Blueprint in Unreal).

Do not silently convert recommendations into locks.

---

# FINAL INSTRUCTION
Build the smallest technically sound version that proves the core experience at the current stage. Prioritize believable wildlife behavior, responsive mobile-first controls, visible habitat restoration, stability, portable data, and tester learning.

No content chasing. No multiplayer. No monetization. No big world before the first habitat is fun. No engine advancement without evidence and user approval.

**Immediate objective: Stage 1 Three.js smoke test running on desktop and a real phone, then the M1–M5 Stage 1 first playable for private testers.**
