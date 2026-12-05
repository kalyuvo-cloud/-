# 2026-12-05 Benchmarks TEST 2–5: cross-project review

- Purpose: run the remaining four benchmarks through the 14-step workflow and test whether the studio's systems work
- Final scores: see `intelligence/evaluation-history/{tomori,saltglass,seikijo,morphogenesis}.json`

## 1. The independent critic is far stricter than self-scoring (confirmed in 4 projects)
- In TEST 1 I scored the work myself (86/87). From TEST 3 on, a separate `visual-critic` agent scored it, and it came in 6–12 points below my own view each time.
- Rule: **never sign off a gate on the maker's own score.** Always run `visual-critic` in a separate context.
- The critic's top-3 fixes are concrete (values, positions). Applying them in order raised scores by 3–7 points per round.

## 2. "One narrative variable drives everything" (confirmed in 3 projects → best-practice candidate)
- TEST 1 Yūgure: scroll = time of day
- TEST 2 TOMORI: the beam's rotation angle = text reveal, rhythm and transitions
- TEST 5 Morphogenesis: the organism's origin channel = colour and texture
- Projects with one such variable scored higher on Originality and Art Direction. TEST 3 (static) and TEST 4 (inventory) lacked one and stayed lower on Originality.

## 3. Problems → cause → fix (recurring)
| Problem | Cause | Fix |
|---|---|---|
| Screen looks grey and washed out (TEST 1, 2) | Linear values that are too high come out too bright after gamma | Keep base colour ≤ 0.002 linear; apply grain after gamma |
| Animation doesn't play (TEST 4) | The grid is regenerated with innerHTML on every move | Update only classes in place |
| Too much read aloud (TEST 4) | aria-live on the detail panel | Announce one short line via a separate status region |
| Dense chrome breaks on narrow screens (TEST 4) | The fixed torn-edge frame overlaps the content | Make it full-bleed at ≤980px |
| The intro can't be judged in headless capture (TEST 3) | SwiftShader fps makes delta-time motion slow | Drive animation by wall-clock time or frame index; add `?still` |
| Preview server dies after a container restart | Background processes are not persistent | Check with curl before evaluating; restart if needed |

## 4. Effective / unnecessary technology
- Effective: a deterministic `renderFrame(n)` + Playwright + ffmpeg pipeline. A 40-second 1080p film rendered in about 5 minutes with no extra dependencies and no licence question. The OfflineAudioContext score is synthesised on the same clock as the picture.
- Effective: one SVG filter (`#photo`) that unifies the material of every icon.
- Not needed: Remotion. A plain WebGL renderer was enough for TEST 2. Consider it only when React composition is required, and check its licence with the user first.

## 5. Next improvements
- TEST 3 has the most room to improve (Originality). Rather than polishing the geometry, add one variable that drives everything, e.g. orbital phase → day/night → lanterns.
- Skill update (to show the user before committing): add a "renderFrame(n) pipeline" option to the `/cinematic` tool choices.

## Reusable principles
- The gate is decided by an independent critic. The maker's own score is only a reference.
- Bind everything to one narrative variable.
- Restrict the accent colour to one meaning.
- Every frame is a pure function of t, so capture never depends on GPU speed.
