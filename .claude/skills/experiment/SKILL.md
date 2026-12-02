---
name: experiment
description: 新しい表現方法を隔離環境で実験する。ジェネラティブアート、シェーダー、音反応、新しい操作方法、AIリアルタイム生成など。本番を壊さない。
argument-hint: <試したい表現・仮説>
---
# /experiment

仮説: $ARGUMENTS

1. `innovation-agent` に仮説を磨かせる（3つの変種を提案）。
2. `experiments/<YYYY-MM-DD>-<slug>/` を作成。依存は最小（素のHTML + ES modules か Vite）。
3. README に: 仮説 / 手法 / 結果（スクショ・FPS）/ 本番転用の可否 / 次の問い。
4. `node tools/visual-eval.mjs` で撮影し記録。
5. 有望なら `intelligence/visual-knowledge/entries/` に `source: "studio-experiment"` として登録。
