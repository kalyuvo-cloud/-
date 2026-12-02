---
name: design
description: 実装前のデザイン設計を行う。Creative DNA、デザイントークン、レイアウト案、モーション原則を作り、必要ならHTMLモックで検証する。
argument-hint: <対象プロジェクトまたはアイデア>
---
# /design

対象: $ARGUMENTS

1. 既存DNAがあれば読む（`intelligence/creative-dna/`）。なければ `creative-director` で作る。
2. `art-director` にトークン（CSS変数）・書体・グリッドを数値化させる。
3. 主要画面を素のHTML/CSSで2〜3案モック（`experiments/` 配下）→ `node tools/visual-eval.mjs` で撮影 → 並べて比較し1案に決定。
4. `ui-ux-designer` に操作性レビューさせる。
成果: DNA更新、`tokens.css`、選定モックのスクリーンショット。
