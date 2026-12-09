// Sync data, build C#, and export a Godot preset headlessly.
// Usage: node tools/export-godot.mjs [Android|Windows]   (default Android → engines/godot/export/wildlife-stage2-debug.apk)
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const preset = process.argv[2] ?? 'Android';
const out = { Android: 'export/wildlife-stage2-debug.apk', Windows: 'export/windows/WildlifeStage2.exe' }[preset];
if (!out) { console.error(`unknown preset ${preset}`); process.exit(2); }
const project = join(root, 'engines/godot');
mkdirSync(dirname(join(project, out)), { recursive: true });
execFileSync(process.execPath, [join(root, 'tools/sync-godot-data.mjs')], { stdio: 'inherit' });
const fallback = join(process.env.LOCALAPPDATA ?? '', 'Programs/Godot/4.7.2-mono/Godot_v4.7.2-stable_mono_win64_console.exe');
const godot = process.env.GODOT ?? (existsSync(fallback) ? fallback : 'godot');
spawnSync(godot, ['--headless', '--path', project, '--import'], { stdio: 'ignore' });
const r = spawnSync(godot, ['--headless', '--path', project, '--export-debug', preset, join(project, out)], { stdio: 'inherit' });
if (r.status !== 0 || !existsSync(join(project, out))) { console.error(`export failed (${r.status})`); process.exit(1); }
console.log(`exported ${preset}: engines/godot/${out}`);
