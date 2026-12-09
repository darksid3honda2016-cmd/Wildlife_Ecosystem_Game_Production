# Asset Pipeline
- Source: `/assets_source` (Blender .blend, never overwritten by exports).
- Exports: `/assets_export` (Stage 1 sprites PNG; Stage 2+ glTF 2.0 .glb).
- Naming: `<type>_<id>_<variant>` e.g. `spr_rabbit_idle_01.png`, `mdl_rabbit.glb`.
- Scale: 1 unit = 1 m. +Y up in engine (glTF convention).
- Stage 1: placeholder shapes acceptable; Blender batch render to sprites later via `/tools`.
Not yet tested: no assets exist.

## Creature sprites (S2-M3)
1. Reference sheet (user) → crop single views into `assets_source/reference/<id>/` (front/right/back/left).
2. Rodin (paid; ask user per generation) → `assets_source/models/<id>.glb` (Gen-2.5 medium, ~20k polys, PBR).
3. Blender: `blender --background --python tools/render_sprite.py -- <abs glb> <abs assets_export/sprites> <id> 256 <yaw>` → `<id>_top.png` (transparent, nose up; use the `_side.png` check render to pick yaw; use absolute paths).
4. Engines: web imports `assets_export/sprites/<id>_top.png` (SPRITES map in view.ts); Godot loads `res://game_data/sprites/` (synced by `tools/sync-godot-data.mjs`; SpriteSize map in Main.cs). Sprites rotate to movement heading.
Status: all 4 species have sprites — fox 1.8 m, rabbit 1.1 m, deer 2.2 m (Rodin + Blender); butterflies 0.8 m, 5 variants cut directly from top views (flat subjects need no 3D model). Butterfly flap = width squeeze.

Lessons (Rodin): thin strokes outside the silhouette (whiskers) become solid fins — strip them from refs first (morphological opening); inconsistent left/right views can duplicate limbs — use front/right/back only and state the limb count in the prompt. Always check side + front renders (`side_ortho` 1.6 for tall subjects) before swapping models in.

## Animation (S2-M3 cont.)
- Rodin rigging (paid per character): `rodin_generate_rigging` with bone_template (human / quadruped) + stock clips (`in_place: true`). Catalog categories: human, canine, leanhooved, rodentia, bird… (free to browse).
- 3D (Godot): clips play via the model's AnimationPlayer (looped); Test3D picks idle / walk / jog / sneak from player speed and hide state.
- 2D: top-down walk frames are hidden under the body/hair (verified with `tools/render_anim_frames.py`), so 2D uses a procedural step (bob scale + sway, speed-scaled) for player and ground animals. `render_anim_frames.py` renders N frames of any clip (top/side) for future angled views.
Status: player + fox + deer + rabbit rigged (4 paid runs total). Test3D maps sim state → clip per species (walk for roam/seek, run for flee/hunt, eat, rest, stalk, alert where available; else idle).

Lesson: rig only models generated in a neutral standing pose (T/A-pose for humans, four legs straight for quadrupeds). A sitting base pose breaks stock locomotion clips.

## Toon art style (current)
- 2D sprites: `python tools/toonify_sprite.py <pbr.png> <out.png> [colors] [outline_px]` — smooth + palette quantize (14 colours; butterflies 12), subtle inner ink, 2 px dark outline. Realistic originals kept in `assets_export/sprites/pbr/` (re-run toonify from there).
- 3D (Godot Test3D): `ApplyToon` — StandardMaterial3D DiffuseMode/SpecularMode = Toon + inverted-hull outline next pass (grow 2.8 cm world); primitives use toon too. `--pbr` user arg renders the realistic look for comparison.
- `tools/render_sprite.py ... toon` adds Blender cel shading + solidify outline (kept for future angled renders; top-down sprites use toonify instead — the solidify hull bloated silhouettes).

## Audio
`python tools/gen_audio.py` → `assets_export/audio/` (22.05 kHz mono WAV); custom WAVs in `assets_source/audio/custom/` override same-named files (list in that README). Web imports via Vite; Godot gets them via `node tools/sync-godot-data.mjs` → `res://game_data/audio`.
