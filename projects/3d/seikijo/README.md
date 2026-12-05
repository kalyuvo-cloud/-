# Seiki-jō 静軌城 — the Castle of the Still Orbit (TEST 3 Interactive 3D)

A Japanese castle on a fragment of ground that broke away and now holds a still orbit above a planet. A ring of ishigaki stones, torn from its walls, circles it.

![hero](docs/hero.png)
<img src="docs/mobile.png" width="320" alt="mobile">

## Run
```bash
npm install && npm run build && npm run preview   # http://localhost:4175   (?still skips the intro)
```
Drag or the arrow keys orbit the castle, scroll or +/- approach, and L toggles the lanterns. After 9 seconds idle the view rotates by itself. `prefers-reduced-motion` is respected.
Three.js r187, with everything procedural (geometry and textures). The only external asset is the font Zen Old Mincho (OFL).

## Score (independent visual-critic, round 8) — **below gate**
Visual 76 · Originality 72 · Art Direction 77 · Typography 80 · Composition 75 · Color 76 · UI/UX 78 · Motion 70 · 3D 76 · Performance 80 · Responsive 79 · Accessibility 80 · Technical 84

Still below the bar after three refinement rounds. Next steps:
1. **Concept:** drive the scene with one variable, orbital phase → day/night → lanterns.
2. **Materials:** add roof tile ribbing, plaster AO and dirt, and uneven window light.
3. **UI:** keep debris out of the UI zones.

FPS was measured in software GL, so it is a relative figure only. Check it on the RTX 5060 Ti. History: `intelligence/evaluation-history/seikijo.json`
