# Asset Licenses
| Asset | Source | License | Notes |
|---|---|---|---|
| fox reference sheet (`assets_source/reference/fox/`) | Provided by user | User-owned | Cropped to 4 views for Rodin |
| `assets_source/models/fox.glb` | Rodin Gen-2.5 (Hyper3D), user account, generation 315c97c5 | Per user's Hyper3D terms | ~20k polys, PBR |
| `assets_export/sprites/fox_top.png` | Rendered from fox.glb by `tools/render_sprite.py` (Blender 5.2) | Derived | 256 px top-down, nose up |
| rabbit/deer/butterfly reference sheets (`assets_source/reference/`) | Provided by user | User-owned | |
| `assets_source/models/rabbit.glb`, `deer.glb` | Rodin Gen-2.5, user account. v2 (current): rabbit 9810d6c2 (whiskers removed from refs), deer 457d0121 (3 views, 'exactly four legs'). v1 (in git history): b329022b / 2aa4ee39 — rabbit whisker fins, deer extra legs | Per user's Hyper3D terms | ~20k polys, PBR |
| `assets_export/sprites/rabbit_top.png`, `deer_top.png` | Rendered by `tools/render_sprite.py` | Derived | 256 px, nose up |
| `assets_export/sprites/butterfly_*_top.png` (5) | Cut out of user's butterfly sheet (top views, flood-fill background removal) | Derived from user-owned | No Rodin cost |
| `assets_source/models/rabbit_v3.glb` | Rodin Gen-2.5, generation 70c0381f, from user's rabbit sheet v3 | Per user's Hyper3D terms | Parked by user: keep v2 in game until v3 is needed (e.g. 3D stages). Better face/ears; grey edge artifacts; weak tail from above |
| `assets_source/models/player.glb` → `assets_export/sprites/player_top.png` | Rodin Gen-2.5, user-made generation 24010465 (no new cost) | Per user's Hyper3D terms | Chibi adventurer; 3D 1.6 m tall; 2D 1.0 m sprite + blue ring |
| `assets_source/models/player_rigged.glb` | Rodin rigging (human), generation 608efb42, user-approved (1 paid) | Per user's Hyper3D terms | Clips: human_000025 happy idle, 000089 walking, 000029 jogging, 000073 crouched walking (in place) |
| `assets_source/models/{fox,deer,rabbit}_rigged.glb` | Rodin rigging (quadruped), generations 22b50efc / 591b5cdb / 1ab52f06, user-approved (3 paid) | Per user's Hyper3D terms | fox: idle/walk/run/eat/lie/sneak; deer: idle/walk/run/trot/toss-head; rabbit: idle/hop/run/sniff |
| Crystalshade companion: sheet `assets_source/reference/companion/`, model `assets_source/models/crystalshade.glb`, sprite `assets_export/sprites/crystalshade_top.png` | User design; Rodin Gen-2.5 generation c99657be (1 paid, user-requested); sprite via render_sprite.py | User-owned / Hyper3D terms | In game as Crythyn (follow + find wildlife) |
| `assets_source/models/crystalshade_rigged.glb` | Rodin rigging (quadruped), generation 8a2dccc2, user-requested (1 paid) | Per user's Hyper3D terms | NOT used: base model is sitting, canine clips assume standing → body stays seated while legs shuffle |
| `assets_source/models/crythyn.glb` (standing) + `crythyn_rigged.glb`, sprite `crythyn_top.png` | Rodin generation 1305fc27 from Crythyn sheet 3D views + rigging f8a4691a (2 paid, user-approved) | Per user's Hyper3D terms | IN GAME (replaces sitting crystalshade model). Clips: idle, walk, run, sit, lie |

## Audio
- `assets_export/audio/*.wav`: original, procedurally synthesized by `tools/gen_audio.py` (numpy). No third-party samples. User files in `assets_source/audio/custom/` override by name.

- `assets_export/sprites/{heron,owl,frog,squirrel}_top.png`: from user-supplied character sheets (user-owned).
- `assets_source/models/heron.glb`: Rodin Gen-2.5 from user heron sheet (generation a3d9d4c4).
- `assets_source/models/{squirrel,owl,frog}.glb`: Rodin Gen-2.5 from user green sheets (generations 42a6ba55, 7faf8018, 669fb0b7).
- `assets_source/models/{heron,owl,squirrel,frog}_rigged.glb`: Rodin rigging (bird / quadruped) with stock clips.
- `assets_source/models/props/{hut_1,tree_1}.glb`: user-supplied (Hyper3D library), decimated (hut 2M->30k, tree 1M->8k tris).
- `assets_source/models/props/{rock_1,lava_ore,chest}.glb`: user-supplied (Hyper3D).
- `assets_source/models/props/quaternius/*`: Quaternius Ultimate Stylized Nature Pack (CC0), via poly.pizza.
- `assets_source/models/props/house_plants/*`: House Plants set via poly.pizza (licence per poly.pizza listing - verify CC0/CC-BY before release).
- `assets_source/polyhaven/*`: Poly Haven (CC0) - textures leafy_grass, forest_leaves_02, rocky_trail, brown_mud_leaves_01 (1k diffuse); models dead_tree_trunk, tree_stump_01, fern_02 (1k glTF).
- `engines/godot/Shaders/tex/water.png` (src `assets_source/textures/y2k_water_texture.png`): "Y2K water texture", OpenGameArt, CC0.
- `assets_source/polyhaven/textures/damp_beach_sand_diff_1k.jpg`: Poly Haven, CC0.
- `assets_source/models/props/kenney_survival/*`: Kenney Survival Kit (CC0), via OpenGameArt.
- `assets_source/models/props/torch/torch.glb`: "3D Torch", OpenGameArt, CC0.
- `assets_export/sprites/torch/torch_{0..3}.png`: from user-supplied torch sheet (`assets_source/refs/torch_sheet_green.png`).
- `assets_source/models/props/torch/torch.glb`: Rodin Gen-2.5 from user torch art (generation 3302fc6b), textures 1k. Replaces the CC0 OpenGameArt torch.
- `assets_source/models/player_rigged.glb` (+ web copy): Rodin Gen-2.5 + rigging from user character sheet.
- `assets_source/models/props/bow/bow.glb`: Rodin Gen-2.5 (text prompt), textures 1k.
- `assets_source/animations/mixamo/*.fbx`: Adobe Mixamo animations (free to use in games under Adobe/Mixamo terms; raw files not redistributed separately).
