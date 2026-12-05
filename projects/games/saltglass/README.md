# Saltglass — satchel of a sun-print botanist (TEST 4 Game UI)

An inventory UI designed as a cyanotype field book. Every item is a photogram, a silhouette exposed on sun-sensitive paper. Focus "develops" a print.

![satchel](docs/satchel.png)
![herbarium](docs/herbarium.png)
![chart](docs/chart.png)
<img src="docs/mobile.png" width="320" alt="mobile bottom sheet">

## Run
```bash
npm install && npm run build && npm run preview   # http://localhost:4176
```
| Input | Keyboard | Gamepad | Pointer / touch |
|---|---|---|---|
| Move | ↑↓←→ / WASD | D-pad / stick | click |
| Equip / unequip | Enter | A | click the focused cell / slot |
| Discard (2 presses) | X | X | right-click / long-press |
| Cancel | Esc | B | — |
| Pages | Q / E | LB / RB | tabs |
| Sound | M | — | footer button |

Sound is synthesised with WebAudio (paper, glass, water). `prefers-reduced-motion` is respected. Fonts are IM Fell English and IBM Plex Mono (OFL).

## Score (independent visual-critic, round 5) — **below gate**
Visual 85 · Originality 85 · Art Direction 85 · Typography 81 · Composition 80 · Color 83 · UI/UX 83 · **Motion 78** · Performance 92 · **Responsive 76** · Accessibility 80 · Technical 85

Still below the bar after three refinement rounds:
- Tablet (768–980px) needs its own two-column layout.
- UI motion needs video evidence.

History: `intelligence/evaluation-history/saltglass.json`
