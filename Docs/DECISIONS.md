# Decisions
| Date | Decision | Rationale | Status |
|---|---|---|---|
| 2026-12-08 | Staged engine ladder Three.js → Godot → Unity → Unreal | Prove fun cheaply before heavy engine investment | Confirmed by user |
| 2026-12-08 | Stage 1 = Three.js 2D top-down, mobile-first browser | Smallest buildable loop; touch-first | Confirmed by user |
| 2026-12-08 | Separate mobile + PC beta tracks; shared data/rules | Mobile not held hostage by PC | Confirmed by user |
| 2026-12-08 | Content data as JSON + JSON Schema in `/data` | Portable across all engines | Recommendation |
| 2026-12-08 | Local Git repo, branch `main` | Version control + recovery | Implemented |
| 2026-12-08 | Unreal-first plan (spec v1) | Replaced by ladder | Superseded |
| 2026-12-08 | Debug overlay available in production builds via DBG button | Tester bug reports + creature-state visibility (spec §13) | Implemented; revisit before public release |
| 2026-12-08 | Private test round over local Wi-Fi only (`npm run testers`, port 4173, production build) | User choice; no external hosting/accounts | Confirmed by user |
| 2026-12-08 | Also deploy tester build to Netlify via GitHub (netlify.toml: tests gate deploy, Node 22, noindex) | User has Netlify linked to repo; remote testers | Confirmed by user |
| 2026-12-08 | Netlify project precious-flan-bf3b90 production visibility set Public by user | Remote testers without Netlify login | Done; verified |
| 2026-12-08 | Advance to Stage 2 (Godot) without an external tester round | No testers available; user is sole tester and approved | Confirmed by user — risk: fun/clarity unvalidated by outside players |
| 2026-12-08 | Stage 2 uses Godot 4.7.2 stable (standard build) + GDScript | Installed build is non-.NET; GDScript avoids .NET toolchain, headless-testable | Recommendation — change only with user approval |
