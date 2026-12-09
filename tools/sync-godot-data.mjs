// Copy engine-agnostic /data and /tests/scenarios into the Godot project (res://game_data).
// Godot cannot read outside its project folder in exported builds, so this runs before tests/exports.
import { cpSync, rmSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'engines/godot/game_data');
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
cpSync(join(root, 'data'), out, { recursive: true });
cpSync(join(root, 'tests/scenarios'), join(out, 'scenarios'), { recursive: true });
cpSync(join(root, 'assets_export/sprites'), join(out, 'sprites'), { recursive: true });
// 3D test (S2-M4): in-game models only (fox, rabbit v2, deer).
mkdirSync(join(out, 'models'), { recursive: true });
for (const m of ['fox', 'rabbit', 'deer', 'player', 'player_rigged', 'fox_rigged', 'deer_rigged', 'rabbit_rigged', 'crythyn_rigged', 'heron', 'owl', 'squirrel', 'frog', 'heron_rigged', 'owl_rigged', 'squirrel_rigged', 'frog_rigged']) cpSync(join(root, `assets_source/models/${m}.glb`), join(out, `models/${m}.glb`));
cpSync(join(root, 'assets_export/audio'), join(out, 'audio'), { recursive: true });
cpSync(join(root, 'assets_source/models/props'), join(out, 'models/props'), { recursive: true });
cpSync(join(root, 'assets_source/polyhaven'), join(out, 'polyhaven'), { recursive: true });
console.log('synced audio + /data + /tests/scenarios + sprites -> engines/godot/game_data');
