// Sync /data into the Godot project, then run the headless Godot test suite.
// Usage: node tools/test-godot.mjs   (uses GODOT env var, else `godot` on PATH, else the default install path)
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
execFileSync(process.execPath, [join(root, 'tools/sync-godot-data.mjs')], { stdio: 'inherit' });
const fallback = join(process.env.LOCALAPPDATA ?? '', 'Programs/Godot/4.7.2/Godot_v4.7.2-stable_win64_console.exe');
const godot = process.env.GODOT ?? (existsSync(fallback) ? fallback : 'godot');
const project = join(root, 'engines/godot');
spawnSync(godot, ['--headless', '--path', project, '--import'], { stdio: 'ignore', shell: godot === 'godot' });
const r = spawnSync(godot, ['--headless', '--path', project, '-s', 'res://tests/run_tests.gd'], { stdio: 'inherit', shell: godot === 'godot' });
process.exit(r.status ?? 1);
