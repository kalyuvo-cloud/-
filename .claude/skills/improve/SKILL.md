---
name: improve
description: 既存作品を改善する。過去の評価履歴と新しい批評から、最も効果の大きい改善を選んで実装し、再評価する。
argument-hint: <プロジェクトパス> [改善の観点]
---
# /improve

1. `intelligence/evaluation-history/<project>.json` と DNA を読む。
2. `/evaluate` で現状を採点。
3. 「効果 ÷ 工数」で改善候補を並べ、上位3つを実装。DNAの禁止表現を破らない。
4. 再評価し、スコア推移を記録。
