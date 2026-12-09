# Known Issues
- Git `user.name`/`user.email` not configured — commits blocked until set.
- Off-machine backup: GitHub remote origin.
- Bundle 537 KB (134 KB gzip), mostly three.js; chunk warning acceptable for now.
- FPS readout shows 0 when tab is hidden (rAF paused) — expected.
- Godot C# build cannot run on the user's iPhone (no C# web export in Godot 4.7; iOS needs a Mac). iPhone testing uses the Stage 1 web build.
- No audio yet (spec §24 says audio must not block; planned after first tester round).
- Netlify and local Wi-Fi saves are separate (browser storage is per address).
- Local Wi-Fi testing (decision 2026-12-08): testers must be on the host network while the PC runs `npm run testers`. Saves live in each tester's browser per address — if the PC IP changes, the URL changes and earlier browser saves will not appear.
