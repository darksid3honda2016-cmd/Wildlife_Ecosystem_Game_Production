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
| 2026-12-09 | Stage 2 language GDScript → C# (Godot 4.7.2 .NET) | User choice | Confirmed by user; GDScript port removed |
| 2026-12-09 | C# sim as engine-free library tested with `dotnet test` (xUnit) | Fast tests without Godot; reusable logic | Implemented |
| 2026-12-09 | Stage 2 mobile track = Android export (not web) | Godot 4.7 C# has no web export (official docs) | Recommendation — needs Android SDK + JDK + templates |
| 2026-12-09 | Android toolchain: portable OpenJDK 17 + Android SDK in user folders; Godot .NET export templates; user accepted Android SDK license | Stage 2 mobile track | Done |
| 2026-12-09 | Platform tracks (option A): keep Godot C#. PC track = Godot Windows build; iPhone track = Stage 1 web build (Netlify), kept in sync via shared /data. Re-check Godot C# web export each Godot release; native iOS deferred (needs Mac + Apple Developer) | User has iPhone only (no Android, no Mac) | Confirmed by user |
| 2026-12-09 | Rabbit: keep v2 sprite in game; v3 model parked for later (3D) | v2 reads better top-down; v3 has edge artifacts | Confirmed by user |
| 2026-12-09 | Companion: keep current Rodin model (c99657be); extra sheets kept as references only | Model already matches design | Confirmed by user |
| 2026-12-09 | Companion name: Crythyn (assets keep file prefix 'crystalshade') | User choice | Confirmed by user |
| 2026-12-09 | Crythyn: standing model from Crythyn sheet replaces sitting model (rigging needs neutral pose) | First rig unusable | Confirmed by user (2 paid runs) |
| 2026-12-09 | Art style: toon (cel) look for whole game, made free in-house (no Rodin toon export available via API) | User preference | Confirmed by user |
- 2026-12-10: Working title set to **Totally Tooned** by the owner (replaces "Untitled").
