# Test Results

## Session 1 — 2026-12-09 — developer (not an external tester)
Build 0.5.0-stage1-m5 · iPhone (iOS 26.7.3), Chrome 158 · 440x956 @3x

| Metric | Value |
|---|---|
| Play time | 3:09 |
| Avg fps / sim / render | 60 fps / 0.20 ms per step / 1.34 ms |
| Errors / sim recoveries | 0 / 0 |
| Species found | Rabbit 0:00, Butterfly 0:02 — **Deer and Fox never found** |
| Objectives | explore 0:39 · seeds 1:10 · restore 1:17 · sticks 1:17 · hide 1:21 · watch 1:26 (all complete) |

### Findings
1. **Performance: excellent** on a current iPhone (60 fps, ~2% of frame budget).
2. **Discovery pillar under-served:** the objective chain never leads the player to the deer herd (west forest) or the fox (north-east). Half the species went unseen in 3 minutes.
3. **Loop is very short:** the full chain took 1:26. Restoration took ~7 s (4 plantings back-to-back); the sticks objective completed the moment restoration did (sticks had already been gathered — collect objectives count lifetime totals).
4. **Predator-prey moment not observed** (fox never seen) — the key ecological showcase was missed.

### Fixes applied (2026-12-09, build 0.5.1-stage1-playtest1) — approved by user
- ✅ Objective 2/7 "Find every species" (`discover_species`), HUD names species still to find.
- ✅ Plantings grow over `growSeconds` = 25 s (sprouts scale up, patch greens gradually); restoration completes and flowers appear only when fully grown; objective shows "planted n/4" then "growing x%".
- ✅ sticks_1 moved beside the deer herd (−17, 4); seed_patch_2 moved toward the fox area (12, 7).
- Not changed: collect objectives still count lifetime gathering (early gathering is rewarded, not punished).

Caveat: one session by the developer; not evidence about new players.

## Session 2 — 2026-12-09 — developer (iPhone)
- Bug: "New game" kept previous progress. Cause: pagehide/visibility save re-wrote the old world after the save was cleared. Fixed in 0.5.3 (web) and Godot; verified in browser.
