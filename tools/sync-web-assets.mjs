// Copy the lightweight 3D assets the web build needs into engines/threejs/public/a3d (served as static files).
// Heavy PC models are NOT copied; web models come from assets_export/web_models (tools/decimate_glb.py + shrink_glb.py).
import { cpSync, mkdirSync, rmSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'engines/threejs/public/a3d');
rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true });
const cp = (src, dst) => { const d = join(out, dst); mkdirSync(dirname(d), { recursive: true }); cpSync(join(root, src), d, { recursive: true }); };
cp('assets_export/web_models', 'models');
cp('assets_source/models/props/torch/torch.glb', 'props/torch.glb');
cp('assets_source/models/props/bow/bow.glb', 'props/bow.glb');
for (const f of ['Trees', 'Maple Trees', 'Bushes', 'Flowers', 'Grass', 'Rocks']) cp(`assets_source/models/props/quaternius/${f}.glb`, `nature/${f.replace(' ', '_')}.glb`);
for (const f of ['workbench', 'workbench-anvil', 'workbench-grind', 'tent-canvas', 'bedroll', 'tool-axe', 'tool-pickaxe', 'tool-shovel', 'tool-hammer', 'tool-hoe', 'resource-wood', 'resource-stone', 'barrel', 'bucket', 'campfire-pit', 'tree-log'])
  cp(`assets_source/models/props/kenney_survival/${f}.glb`, `kenney/${f}.glb`);
cp('assets_source/models/props/kenney_survival/Textures', 'kenney/Textures');
for (const [src, dst] of [['Sansevieria Plant-V1yPemXoOW', 'reed_a'], ['Sansevieria Plant-2zmROipXIE', 'reed_b'], ['Monstera Plant', 'plant_a'], ['Zz Plant-bTRzVhywtU', 'plant_b'], ['Pothos Plant Medium', 'plant_c'], ['Yucca Plant-rR6S0uzgYa', 'plant_d']])
  cp(`assets_source/models/props/house_plants/${src}.glb`, `plants/${dst}.glb`);
// Ground textures at 512 px (Pillow) to keep the phone download small.
mkdirSync(join(out, 'tex'), { recursive: true });
const py = `import sys\nfrom PIL import Image\nfor a,b in zip(sys.argv[1::2],sys.argv[2::2]): Image.open(a).convert('RGB').resize((512,512),Image.LANCZOS).save(b,quality=85)`;
const tex = ['leafy_grass', 'forest_leaves_02', 'rocky_trail', 'brown_mud_leaves_01', 'damp_beach_sand'];
execFileSync('python', ['-c', py, ...tex.flatMap(t => [join(root, `assets_source/polyhaven/textures/${t}_diff_1k.jpg`), join(out, `tex/${t}.jpg`)]),
  join(root, 'engines/godot/Shaders/tex/water.png'), join(out, 'tex/water.jpg')]);
console.log('synced web 3D assets -> engines/threejs/public/a3d');
