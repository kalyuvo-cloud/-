# ULTIMATE CREATIVE STUDIO

Claude Code を中心にした自律型クリエイティブスタジオ。アイデアを自然言語で伝えると、調査 → コンセプト → Creative DNA → 実装 → 実ブラウザでの視覚評価 → 改善 → 学習まで進める。

```
/create 宇宙空間に浮かぶ日本の城を作りたい
```

## はじめに
1. Windows PC のセットアップ: [`documentation/setup-windows.md`](documentation/setup-windows.md)
2. 環境チェック: `node tools/doctor.mjs`
3. 全体計画（ツール一覧・優先順位・エージェント・スキル・MCP・差別化・品質・改善計画）: [`documentation/00-studio-plan.md`](documentation/00-studio-plan.md)
4. 運営規約（Claude が毎回読む）: [`CLAUDE.md`](CLAUDE.md)

## コマンド
`/create` `/research` `/design` `/web` `/3d` `/cinematic` `/game` `/experiment` `/evaluate` `/optimize` `/improve` `/learn` `/debate`

## ベンチマーク
| # | 作品 | 状態 | スコア |
|---|---|---|---|
| 1 | Premium Website — [Maison Yūgure](projects/web/yugure) | ✅ Meets the delivery bar (self-scored) | VQ 86 / Orig 87 |
| 2 | Cinematic Video — [TOMORI 灯守](projects/video/tomori) | ✅ Meets the delivery bar (independent critic) | VQ 85 / Orig 87 |
| 3 | Interactive 3D — [Seiki-jō 静軌城](projects/3d/seikijo) | ⚠ Below the bar (3 rounds used) | VQ 76 / Orig 72 |
| 4 | Game UI — [Saltglass](projects/games/saltglass) | ⚠ Below the bar: Motion 78, Responsive 76 | VQ 85 / Orig 85 |
| 5 | Experimental Art — [Morphogenesis](projects/experimental/morphogenesis) | ⚠ Below the bar (3 rounds used) | VQ 80 / Orig 78 |

Scoring note: from TEST 2 onward, a **separate read-only critic agent** scores the work. It came in 6–12 points stricter than self-scoring, which is why TEST 1 should also be re-scored by the critic. Score history: `intelligence/evaluation-history/`, lessons: `intelligence/lessons-learned/2026-12-05-studio-benchmarks.md`

![Maison Yūgure](projects/web/yugure/docs/cover.png)
