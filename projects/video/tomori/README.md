# TOMORI 灯守 — title sequence (TEST 2 Cinematic Video)

A 40-second opening title sequence for a fictional film. **Credits exist only where the lighthouse beam falls.** The beam turns into a Fresnel lens, then a clock hand, then the title.

![beam reveals a credit](docs/beam-credit.png)
![Fresnel lens](docs/fresnel.png)
![title](docs/title.png)
![contact sheet, one frame per 2s](docs/contact.png)

## Run / render
```bash
npm install
npm run build && npm run preview        # http://localhost:4177  (Space = play with sound, ←→ = scrub)
npm run render                          # → out/tomori.mp4 (1920×1080, 24fps, H.264 + AAC, ~5 min in software GL)
node render.mjs --stills 6,22.5,36.5    # selected stills only
```
- Every frame is a pure function of its index (`window.renderFrame(n)`), so rendering does not depend on GPU speed.
- The score is synthesised in code (`src/audio.ts`, OfflineAudioContext) on the same clock as the picture. No licensed material is used.
- Fonts: Shippori Mincho and Geist (OFL; registered in `assets/registry.json`). Credit names are fictional.

## Score (independent visual-critic, round 2) — passes the gate
Visual 85 · Originality 87 · Art Direction 84 · Typography 85 · Composition 85 · Color 88 · Motion 85 · Cinematic 85 · Technical 82

Remaining notes:
- On frames sampled every 2 seconds, the credit afterglow can look like a plain fade.
- The opening 0–12s is quiet.

Next improvements: add one swell or horizon-flash event per credit, and vary the rain. History: `intelligence/evaluation-history/tomori.json`
