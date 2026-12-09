# Wildlife Ecosystem Game (working title: Untitled)
Single-player wildlife discovery + ecosystem simulation. Staged engine ladder: Three.js → Godot → Unity → Unreal.

- Spec: `Docs/MASTER_PRODUCTION_SPEC.md`
- Current stage: **Stage 1 (Three.js, 2D top-down, mobile-first)** — Milestone M5 (private test prep)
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
