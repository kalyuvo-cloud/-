# CREATIVE DNA — TOMORI 灯守 (title sequence)

- slug: tomori
- 媒体: video (1920×1080, 24fps, 40s, H.264 + AAC)
- 作成日: 2026-12-04

## 1. 一文コンセプト
A fictional film about the last lighthouse keeper. The credits exist **only where the beam falls**. The audience learns to wait for the light, which is what the keeper does every night.

## 2. 世界観
A North Sea night, around 1950. Rain at 30° on a black swell. No colour except the sodium-warm lamp. The film treats the beam as a hand that briefly touches things and lets them go.

## 3. デザイン哲学
1. **One motif, transformed**: the rotating wedge of light is the sweep that reveals text, then the Fresnel lens, then the hand of a clock, then the title.
2. **Light is the edit**: no cuts to black between credits; darkness between sweeps *is* the cut. The beam's rotation period sets the rhythm.
3. **Afterimage, not fade**: a revealed name lingers as a phosphor ghost (decay τ≈1.1s), like an image burned into the eye.

## 4. Art Direction
- Colours (linear → sRGB): night #05070a, swell highlight #1b2633, beam #ffd9a0 (2700K), ghost text #ffd9a0 at 18%, title #f4ead8. No blue tint grading. No teal-and-orange.
- Fonts: Shippori Mincho 500 (title 灯守, OFL), Geist 300/500 tracked +0.32em for credits (OFL). Both are in the asset registry.
- Type scale @1080p: role label 18px / name 44px / title kanji 220px / romanised title 30px.
- Composition: the lamp pivot is off-frame right (x=1.18W, y=0.42H) for shots 1–3, so the beam enters the frame like a blade. The credits sit on a left-third grid (x=0.16W).
- Texture: 35mm grain (σ=0.035, animated per frame), slight halation around the beam edge, and rain streaks only inside light.

## 5. 動き
- Beam rotation: 12.5° per s nominal, with an ease into each pass (the lamp is heavy).
- Easing: expo-out for reveals, sine-in-out for camera, linear for rotation (a mechanism never eases).
- Rhythm: 60 BPM (one beat per s). Foghorn on 0s, 18s, 34s.

## 6. 構成（絵コンテ）
| # | 時間 | 内容 |
|---|---|---|
| 1 | 0–4s | Black. A horizon line of light breathes in. Low drone. |
| 2 | 4–17s | Three sweeps cross the swell. Each reveals one credit inside the wedge; it remains as a ghost. |
| 3 | 17–25s | Pull back. The pivot enters frame: the lamp becomes a Fresnel lens (concentric rings, flat graphic). |
| 4 | 25–32s | The rings become a clock dial and the beam becomes its hand: the keeper's hours. Ticking. |
| 5 | 32–40s | A full rotation reveals 灯守 / TOMORI. Final beam blink → black. |

## 7. 禁止する表現
- Lens-flare presets, light leaks, glitch transitions
- Text that fades in by itself (everything must be revealed by light)
- Teal-and-orange grading, any colour other than lamp-warm
- Stock "epic" trailer hits / braaams
- Literal lighthouse silhouette clip art

## 8. 性能予算
Offline deterministic render. `window.renderFrame(n)` is pure in n. Capture is frame-by-frame (Playwright → ffmpeg), so it does not depend on GPU speed.

## 9. Decision Log
| 日付 | 決定 | 理由 | 却下した案 |
|---|---|---|---|
| 2026-12-04 | Browser WebGL2 + Playwright frame capture + ffmpeg | No new dependencies and no licence question; the shader pipeline is already proven in TEST 5 | Remotion: licence terms depend on company size (to be confirmed with the user before adopting for commercial work); AE: needs the user's PC |
| 2026-12-04 | Audio synthesised with OfflineAudioContext | Licence-clean, deterministic, and cut to the same clock | Stock music (licence ledger) |
