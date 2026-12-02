# 技術選定表（2026-12 時点）

「表現 → 最小の技術」で選ぶ。新規ライブラリはまず `experiments/` で試す。

| 作りたいもの | 第一候補 | 代替 | 判断の決め手 |
|---|---|---|---|
| ブランドサイト / LP（演出重視） | Vite + TS + GSAP + Lenis | Astro | ページ数少・演出最大・依存最小 |
| 多ページ / CMS / SEO / アプリ | Next.js (App Router) + TS | Astro, Remix系 | SSR・ルーティング・データ取得 |
| UI量の多いアプリ | React + Tailwind CSS | CSS Modules | 一貫性と速度 |
| UI内のベクターアニメ | Rive | Lottie | ステートマシン・インタラクティブ性 |
| 3D体験（性能最大） | Three.js (WebGL2) | Babylon.js | 制御の細かさ |
| 3D + React UI | React Three Fiber + drei | — | 宣言的・UI統合 |
| 大量粒子 / 計算シェーダー | three/webgpu + TSL | 生WebGPU | WebGL2 へ自動フォールバック |
| 3Dのカメラ/演出タイムライン | GSAP タイムライン | Theatre.js（保守状況を要監視） | 依存の安定性 |
| コード駆動の映像 | Remotion | Motion Canvas | React資産を再利用・決定的レンダ |
| 実写編集・合成 | Premiere Pro / After Effects | DaVinci Resolve(無料) | ユーザー既存環境 |
| モデリング・ベイク | Blender | Spline（簡易・Web書き出し） | 無料・glTF |
| 画像処理の自動化 | Photoshop UXP / sharp / ImageMagick | — | バッチ量と品質 |
| E2E・視覚評価 | Playwright + tools/visual-eval.mjs | — | 既に導入済 |
| 性能監査 | Lighthouse CLI | Chrome DevTools | 数値化 |
