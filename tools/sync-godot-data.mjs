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
console.log('synced /data + /tests/scenarios + sprites -> engines/godot/game_data');
