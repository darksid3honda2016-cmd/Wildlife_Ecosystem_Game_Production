# Totally Tooned

Wildlife ecosystem game (working title **TOTALLY TOONED**, set 2026-12-10).
Single-player wildlife discovery + ecosystem simulation. Staged engine ladder: Three.js → Godot → Unity → Unreal.

- Spec: `Docs/MASTER_PRODUCTION_SPEC.md`
- Current stage: **Stage 2 (Godot 4.7.2 C#)** — milestones S2-M0…M4 complete. Stage 1 web build remains live.
- Engine-agnostic content: `/data` (JSON + schema), `/tests/scenarios`
- Engine code: `/engines/<engine>`

## Setup
Requires Node.js, npm, Git, Blender (versions in `Docs/HEALTH_REPORT.md`).
Validate data: `node tools/validate-data.mjs`

## Run / build (Stage 1)
```
cd engines/threejs
npm install
npm run dev        # http://localhost:5173 and LAN (phone) via printed Network URL
npm test           # sim + save tests
npm run build      # static tester build in engines/threejs/dist
npm run testers    # build + serve on LAN port 4173 for private testers
```
Live tester build: https://precious-flan-bf3b90.netlify.app (public, noindex).
Netlify: `netlify.toml` at repo root builds `engines/threejs` on every push to `main` (runs tests first).
`dist/` is a fully static site (relative paths) — it can be hosted on any static host or opened via `npm run preview`.
Testers: see `Docs/TESTER_GUIDE.md` and `Docs/TESTER_FEEDBACK_FORM.md`.

## Run / test (Stage 2, Godot C#)
```
node tools/sync-godot-data.mjs          # copy /data into the Godot project
dotnet test engines/godot/Tests         # engine-free sim tests (shared fixtures)
dotnet build engines/godot/Wildlife.csproj
godot --path engines/godot              # run 2D game (or open the folder in the Godot C# editor)
godot --path engines/godot res://Scenes3D/test3d.tscn   # 3D transition test (WASD)
node tools/export-godot.mjs Android     # debug APK → engines/godot/export/wildlife-stage2-debug.apk
node tools/export-godot.mjs Windows     # → engines/godot/export/windows/WildlifeStage2.exe
```
