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
