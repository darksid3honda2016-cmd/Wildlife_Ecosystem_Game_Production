# Wildlife Ecosystem Game (working title: Untitled)
Single-player wildlife discovery + ecosystem simulation. Staged engine ladder: Three.js → Godot → Unity → Unreal.

- Spec: `Docs/MASTER_PRODUCTION_SPEC.md`
- Current stage: **Stage 1 (Three.js, 2D top-down, mobile-first)** — Milestone M0
- Engine-agnostic content: `/data` (JSON + schema), `/tests/scenarios`
- Engine code: `/engines/<engine>`

## Setup
Requires Node.js, npm, Git, Blender (versions in `Docs/HEALTH_REPORT.md`).
Validate data: `node tools/validate-data.mjs`
