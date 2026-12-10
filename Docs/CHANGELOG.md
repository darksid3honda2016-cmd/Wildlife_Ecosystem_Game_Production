# Changelog
## 2026-12-08
- Spec v2 (staged engine ladder) written.
- Task 1: folder structure, Git repo, docs, species schema, rabbit data, data validator.
- Task 2: Three.js smoke test (Vite 8.4.2, TS 7.0.2, three 0.187.0, Vitest 5.1.2): ortho top-down follow cam, keyboard + floating touch joystick + Gather button, rabbit FSM from /data, berry bush resource, debug overlay, 7 passing tests, scenario fixture, production build.
- M0 gate passed: user confirmed smooth play on real phone.
- M1: world layout data (schema + meadow_01: forest edges, pond, paths, damaged patch, old oak landmark, 84 objects, 3 resources, 2 rabbits); collision for player + creatures; smoothed movement; discovery objectives; contextual prompts + toast; validator $ref support; camera 0x0 window guard.
- M1 gate passed (user phone test).
- M2: needs-driven creature framework (feed/drink/rest), deer species (3, herd alarm), 3 rabbits, food/water/shelter queries, flee tracking, pinch-safe collision, debug overlay, 27 tests incl. oscillation + alarm ping-pong regression.
- M3: fox (stalk/pounce/chase, always ends safely, cooldown, investigate, flees player), rabbit reacts to fox, 4 butterflies (flying, nectar), habitat values + suitability driving roam choice, zoneDefaults, hunt rings/lines + habitat-here readout in debug, 37 tests, fox_hunts_rabbit fixture.
- M3 gate passed (user phone test).
- M4: context action button (gather/plant/build), sticks + 2nd seed patch, seed planting restores the damaged patch (visible regrowth, habitat values, 4 new flower patches, rabbits/butterflies use it), observation hide (4 sticks; hidden player stealth 0.85), data-driven 6-step objective chain, toast queue, 45 tests.
- M4 gate passed (user completed full chain on phone).
- M5: versioned save/load + autosave + corrupted/blocked storage fallback, sim LOD tiers, NaN guard, error overlay, How-to-play card, menu (resume/help/report/new game), species discovery + HUD count, local tester report, perf timings, TESTER_GUIDE + TESTER_FEEDBACK_FORM, 57 tests.
- Local Wi-Fi tester server: `npm run testers` (production build, LAN port 4173).
- netlify.toml: GitHub-linked Netlify deploys (tests gate deploy, Node 22, noindex header).
- Stage 2 approved. Godot 4.7.2 installed to %LOCALAPPDATA%\Programs\Godot\4.7.2 (+ user PATH via godot.cmd, Start Menu shortcut).
- S2-M0: Godot project, data sync, GDScript sim port (rng parity, env, creature FSM, world), headless test runner (9/9 incl. both fixtures), top-down scene with touch/keyboard/debug, dev screenshot mode.
- Playtest 1 fixes (0.5.1): find-every-species objective, 25 s planting growth with visible sprouts, resources moved near deer/fox, save support for growth; 60 tests.
- Godot 4.7.2 .NET (C#) installed (SHA-512 verified), PATH switched to it. S2-M0 converted GDScript → C#: engine-free Sim library + 14 xUnit tests (both fixtures pass), Godot C# scene. GDScript port removed.
- S2-M1: C# parity with Stage 1 loop (restoration growth, hide, actions, objectives, save in shared format), Godot HUD/actions/restoration/hide visuals, autosave + New game, camera clamp; 28 C# tests.
- Android + Windows export: templates, JDK 17, Android SDK installed (checksums verified); net9.0 for Android, sln, ETC2/ASTC, icon, export presets, tools/export-godot.mjs. Debug APK built + signature/contents verified; Windows export smoke-tested.
- Platform tracks set (option A): PC = Godot Windows, iPhone = Stage 1 web.
- S2-M2 part 1 (0.5.2): food depletion + regrowth in Godot C# and web builds from shared ecology data; grazing/food-stock visuals; flee timeout + bravery; prey ignore resting predators; source-selection hysteresis. 37 C# + 67 web tests.
- 0.5.3: fix "New game" not clearing progress (unload handler re-saved the old world); same guard in Godot.
- S2-M2 part 2 (0.5.4): day/night cycle in both engines; full-day robustness fixes (obstacle sliding, travel timeouts, opportunistic fox + mousing, interrupted-hunt cooldown, habituation, stale-threat alert fix, flyer search). 48 C# / 76 web tests.
- S2-M3 started (0.5.5): fox model via Rodin (1 paid generation, user-approved), Blender top-down sprite pipeline, fox sprite in Godot + web (rotates to heading).
- 0.5.6: rabbit + deer sprites (2 Rodin generations, user-approved) and 5 butterfly variants (free cut-outs) in both engines.
- 0.5.7: regenerated rabbit (no whisker fins) and deer (4 legs) — 2 Rodin generations, user-approved; new sprites; render_sprite.py side_ortho option.
- S2-M4: Godot 3D transition test scene (sim-driven Rodin models, third-person camera, day/night sun). Stage 2 milestones M0–M4 complete.
- 0.5.8: player character model (user's Rodin generation) in Godot 3D test; top-down player sprite + blue ring in Godot 2D and web.
- 0.5.9: player rigged via Rodin (1 paid): idle/walk/jog/sneak clips in 3D test; procedural step bob/sway for 2D sprites (Godot + web); tools/render_anim_frames.py.
- Fox, deer, rabbit rigged via Rodin (3 paid); 3D test plays state-driven animal animations.
- Crystalshade Companion model + sprite created (Rodin, 1 paid). Not yet in gameplay.
- 0.6.0: Crythyn companion (follow + sense undiscovered wildlife) in Godot 2D/3D and web; 52 C# / 80 web tests.
- 0.6.1: standing Crythyn model + rig (2 paid); 3D clips by speed (sit when still, walk, run to catch up); new 2D sprite.
- 0.6.2: Crythyn glows softly every night (NightGlow 0.45 × darkness) and brighter when sensing; Godot glow on untinted layer, web halo above night overlay. 53 C# tests.
- 0.6.3: toon art style — all sprites toonified (flat colours + outline), Godot 3D toon shading + outlines.

## 0.6.4-audio (web) / 2.1-audio (Godot)
- Audio: synthesized SFX (gather, plant, discover, objective, build, Crythyn, restored), footsteps, day/night ambience crossfade. Sound toggle in menu (saved).
- Custom audio: drop WAVs in `assets_source/audio/custom/` (same names), run `python tools/gen_audio.py`, then `node tools/sync-godot-data.mjs`.
- Godot tester tools: Menu (Esc) with Resume, Sound, How to play, Copy test report, New game; first-run help.

## 0.7.0-population (web) / 2.2-population (Godot)
- Population dynamics (data: `population` in world JSON): fed animals breed up to a cap every 45 s check; starving animals leave; newcomers wander in below minimum. Save keeps births/departures. Toasts announce each.

## 0.8.0-east (web) / 2.3-east (Godot)
- East area: reed pond, east woods, reed bed restoration, pond hide. New species (placeholder art): frog, heron (hunts frogs), squirrel, owl (night). 4 new objectives.
- Crythyn story lines at milestones (first discovery, first birth, food shortage, restoration, hide built, all done) and at nightfall.
- Save: creature position check relaxed (animals at water edge kept position).
- Sprites for heron, owl, frog, squirrel: cut from user-supplied character sheets (`assets_source/refs/*_sheet.png`, back view) via `tools/sheet_to_sprite.py`, then toonified.
- Models: new 4 decimated to ~40k tris (tools/decimate_glb.py, Blender) -> 2-5 MB each; added to Godot 3D test scene with state->clip maps.

## Godot 3.0-pc3d
- PC game is now 3D by default: main scene renders the shared world through Scenes3D (models, clips, toon). Main keeps sim, input, UI, audio, save. Menu: View 3D/2D (saved).
- 3D props: resources by amount, growing plantings, open hides, restoration flowers; views follow population changes; ground margin past bounds.
- Dev: `-- --screenshot=x.png --3d` captures the 3D view.
- PC visuals: Forward+ renderer (mobile kept for Android), MSAA 4x + FXAA; outline only on creatures (thinner), none on trees/props; calmer player idle (0.45x) with idle/walk hysteresis; HUD species count uses total species; lava ore removed from map (model kept).
- 3D: tree fade when between camera and player; outline off by default (--outline to enable); heron/owl/squirrel/frog re-decimated from Rodin originals at 120-150k (clean legs/feet). Originals kept locally in assets_source/models/originals (gitignored).
- 3D nature: Quaternius CC0 trees (normal + maple variants), bushes, rocks, flower clumps, ~220 grass tufts, berry bushes; variant loader for multi-model pack files.
- 3D: reeds (sansevieria) ringing ponds, ~70 woodland undergrowth plants, watering can + shovel by the damaged ground.
- 3D ground: Poly Haven textures (grass tinted, forest floor, rocky paths, muddy damaged ground; world-triplanar); fallen log, ~38 ferns + stumps in woods.
- 3D water: procedural toon shader (Shaders/toon_water.gdshader) - depth bands, drifting ripple lines, sparkles, shore foam, dims at night. Poly Haven has no water textures.
- 3D ponds: sandy shore ring (Poly Haven damp beach sand); water shader blends a CC0 water texture (two scrolling, posterized samples) under the toon bands/foam.

## Godot 3.1-survival (PC)
- Survival: health, hunger, thirst, energy (sprint with Shift, exhaustion slows you), body warmth (night cold, campfire heat, hide shelter). Damage from starving/thirst/cold/heat; regen when comfortable; collapse respawns at start. E drinks at ponds / eats berries; C lights a campfire (3 sticks, burns 5 min). HUD bars top right. Saved. 6 new tests.
- Camp near start: workbench, repair bench (anvil), grinder, tent, bedroll, axe, pickaxe, shovel, hammer, hoe (Kenney CC0) + spear, bow and arrows, fishing rod (built from shapes). Campfire model + flickering light.
- Web build not yet updated with survival.

## Godot 3.2-tools (PC)
- Tools: craft at the camp workbench (axe, pickaxe, shovel, fishing spear, rod, bow) from sticks/stone/wood/seeds. Axe chops trees (wood), pickaxe mines rocks (stone); each tree/rock holds 3, regrows 1/min. Shovel digs roots. Rod (70%) / spear (45%) fish at ponds; cook fish at a lit campfire; eat best food first (cooked fish 40, berries 22, roots 15, raw fish 10). Tools wear 8%/use and break at 0; repair all at the anvil (1 stone + 1 wood). Stone piles added. Saved. 5 new tests (67 total). Bow crafted but no use yet.

## 0.9.0-survival (web)
- Web build now 3D by default (Menu > View 3D/2D): same models (lightweight web copies, ~1-2 MB each), Quaternius nature, Kenney camp, Poly Haven ground, toon water, orbit camera (right-drag/wheel; phone: two-finger drag + pinch), camera-relative movement, tree fade, day/night.
- Survival + tools ported to web sim (90 tests): vitals bars, Run and Fire buttons (Shift / C on keyboard), crafting panel at the workbench.
- Web assets: tools/sync-web-assets.mjs -> engines/threejs/public/a3d (26 MB).

## 0.9.1-smooth (web) / 3.2.1-fixes (PC)
- Removed wind noise from day/night ambience (sounded like a jet/torch).
- Bushes/flowers sunk slightly so they sit on the ground; heron/owl feet sink offset (rest-pose bounds reached below feet).
- Web: higher-detail animal models (heron 40k tris, others 25k, 1k textures) so thin legs hold up; adaptive resolution (up to 2x, steps down if slow); smoothed follow camera.

## 0.9.2-torch (web) / 3.3-torch (PC)
- Hand torch (CC0 low-poly "3D Torch", OpenGameArt): lights itself at dusk, flickering flame + warm light (range 9 m), +6 warmth. T key / Torch button toggles.
- Torch now uses the user's painted torch sheet (4 frames, chroma-keyed) as a camera-facing sprite; cycling frames animates the flame. Held to the player's side.
- Torch: Rodin 3D model from the user torch art (single object), held upright in the right hand (grip at the hand bone, turns with the player); procedural cartoon flame shader (toon bands, wobble, sparks) on PC and web.

## 0.10.0-hero (web) / 3.4-hero (PC)
- New player character: Rodin model from the user sheet (gen 6455df20, 60k tris), human rig (0bd9efd9) with calm standing idle, walk, jog, sprint (Shift), crouched sneak (in hide), plus fishing-cast/throw/happy-idle clips for later. Old player kept in originals/player_rigged_v1.glb.

## Name
- Game is now called **Totally Tooned** (working title). Web title/help/test report, PC window title, help dialog, test report, exe (`export/windows/TotallyTooned.exe`), Android package `com.totallytooned.game`, README, spec.
- Player one-shot animations: fishing cast when fishing, throw/shot when using the bow at the new camp archery target (Shoot at target: bullseye/hit/miss, bow wear), cheerful idle after ~6 s standing still.
- Bow shots fly a visible arrow (arc, lands bullseye/ring/miss, sticks 6 s). Fishing cast and bow shot lock movement until the animation finishes (3.4 s / 1.2 s).
- Player re-rigged with Rodin core skinning (gen aec07184, firmer limbs, full 60k mesh on PC, 40k web); run uses the steadier carry-run clip. Shown positions of player/companion/animals blend toward the 30 Hz sim every frame (removes stepping blur), PC + web. Arm-spread correction added but off until tuned.
- Held items: torch and tools sit in the right fist on a hand-bone grip (follows the hand/arm animation; orientation found by close-up tests). Axe/pickaxe/shovel/rod/spear/bow appear in hand during chop/mine/dig/fish/shoot (swing uses the throw clip, movement locked 1.2 s); torch hides while a tool is out. PC + web.
- Bow: Rodin model (gen 0e2a7816) replaces the primitive bow in hand (PC + web).
- Mixamo animations (Standing Melee Attack Downward, Digging, Dig And Plant Seeds) retargeted onto the player rig in Blender (tools/add_mixamo_anims.py, free): chop/mine use the overhead axe swing, dig the shovel dig, planting the kneel-and-plant (body lowered while kneeling). Action locks: chop/mine 1.4 s, dig 2.5 s, plant 2.8 s.
