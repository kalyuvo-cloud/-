# Maison Yūgure — Benchmark TEST 1: Premium Website

A fictional Kyoto atelier that makes lamps for "the hour between". Scrolling the page moves the story clock from 17:40 to 19:20: western sun through a shoji screen fades, the palette turns from umber to ink blue, and a lamp lights.

![cover](docs/cover.png)

| Night (pinned "hours" chapter) | Mobile |
|---|---|
| ![](docs/hours-night.png) | ![](docs/mobile-hero.png) |

## Run
```bash
npm install
npm run dev        # http://localhost:5173
npm run build && npm run preview
```

## How it's built
- **Vite + TypeScript**, **GSAP 3.15 (ScrollTrigger)**, **Lenis** (inertia only, no scroll-jacking)
- `src/light.ts`: a single full-screen WebGL2 fragment shader (no textures): sheared window of sunlight with kumiko lattice shadows, washi fibre noise, a lamp that lights at night, faint cursor light. Rendered at 0.75× (0.5× on touch) because the image is soft light.
- Product "photographs" are procedural CSS light studies (no image licensing).
- Fonts: Bodoni Moda, Geist, Shippori Mincho (all OFL, self-hosted via Fontsource). The Japanese face's large @font-face table is loaded asynchronously.
- `prefers-reduced-motion`: no smooth scroll, no reveals, static light.

Creative DNA: `intelligence/creative-dna/yugure.md` · Scores: `intelligence/evaluation-history/yugure.json`

## Final scores (round 4/5)
| Item | Score |
|---|---|
| Visual Quality | 86 |
| Originality | 87 |
| Art Direction | 89 |
| Typography | 88 |
| Composition | 84 |
| Color | 85 |
| UI/UX | 82 |
| Motion | 82 |
| Performance | 80 |
| Responsiveness | 84 |
| Accessibility | 82 |
| Technical Quality | 86 |

## Known issues / next
- FPS was measured only in headless software GL (20–27 fps desktop at 1440×900). Needs a real-GPU check; if an integrated GPU drops below 60, lower the render scale or remove one FBM octave.
- Motion timing is judged from code and static frames only; record a video pass (`page.video`) next time.
- The CTA is a placeholder (fictional brand, no booking flow).
