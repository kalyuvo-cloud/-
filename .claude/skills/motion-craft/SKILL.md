---
name: motion-craft
description: GSAP・ScrollTrigger・Lenis・CSSアニメーションの実装パターン集。スクロール演出、テキストリビール、ページ遷移、マグネティックカーソルを高品質かつ軽量に実装するときに使う。
user-invocable: false
---
# Motion Craft（スタジオ検証済みパターン）

## 初期化（Lenis + ScrollTrigger の同期）
```ts
import gsap from "gsap"; import { ScrollTrigger } from "gsap/ScrollTrigger"; import Lenis from "lenis";
gsap.registerPlugin(ScrollTrigger);
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
if (!reduce) {
  const lenis = new Lenis({ lerp: 0.09 });
  lenis.on("scroll", ScrollTrigger.update);
  gsap.ticker.add((t) => lenis.raf(t * 1000));
  gsap.ticker.lagSmoothing(0);
}
```
GSAP は 2025年以降、全プラグイン（SplitText, ScrollSmoother 等）含め無料。

## テキストリビール（行マスク）
SplitText で lines を mask し `yPercent: 110 → 0`, `duration: 1.2`, `ease: "expo.out"`, `stagger: 0.08`。

## 原則
- `gsap.matchMedia()` で reduced-motion とブレークポイントごとに演出を分岐し、クリーンアップを自動化。
- scrub は数値（`scrub: 0.6`）で慣性を付ける。pin は1ページ2箇所まで。
- 変化させるのは transform/opacity/clip-path。`filter: blur` は小さな要素のみ。
