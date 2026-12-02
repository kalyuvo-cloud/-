---
name: web
description: 世界水準のWebサイト・Webアプリを制作する手順。ブランドサイト、LP、ポートフォリオ、Webアプリ。Vite/Next.js、GSAP、Lenis、タイポグラフィ中心の設計。
argument-hint: <サイトの目的>
---
# /web

依頼: $ARGUMENTS — 全体は /create の工程に従い、Web固有の判断は以下。

## スタック選定
- 静的・演出重視・1〜数ページ → **Vite + TypeScript + GSAP(ScrollTrigger) + Lenis**（スターター: `templates/README.md` 参照。現状は `projects/web/yugure` の構成を複製して不要部分を削る）
- CMS・多ページ・SEO・SSR → **Next.js (App Router) + TypeScript**、演出はクライアントコンポーネントに隔離
- 3Dが主役 → /3d を併用（R3F か素の Three.js）
- Tailwind は情報量の多いアプリUIで採用。ブランドサイトは CSS 変数 + 手書きCSSの方が個性を出しやすい。

## プレミアム感の原理（KBの `premium-web` タグ参照）
- 余白が主役。セクション間は 16–30vh。要素数を減らす。
- 書体は2種まで。表示用は大胆に（clamp(3rem, 10vw, 12rem)）、字間を詰める（-0.02〜-0.04em）。
- 画像は大きく、トリミングに意図を。写真がなければ手続き的生成（SVG/Canvas/シェーダー）で「素材感」を作る。
- 動きはゆっくり（0.8–1.6s）、expo/quart 系のアウト。スクロール連動は scrub で位置と同期。
- ナビは最小。カーソルやホバーの微細な反応で「触感」を出す。

## 必須品質
- Lighthouse Performance ≥ 90（演出サイトは ≥ 80）、Accessibility ≥ 95
- reduced-motion で全演出を静的代替に。横スクロール発生ゼロ（visual-eval が検出）。
- フォントは `font-display: swap` + サブセット。画像は AVIF/WebP + 寸法指定。
