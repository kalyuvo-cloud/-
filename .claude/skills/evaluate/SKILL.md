---
name: evaluate
description: 制作物を実ブラウザで表示・撮影・計測し、独立した批評エージェントが品質基準14項目で採点する。
argument-hint: <URL・ファイル・プロジェクトパス>
---
# /evaluate

対象: $ARGUMENTS

1. 対象がプロジェクトパスなら build → preview サーバー起動（バックグラウンド）。
2. `node tools/visual-eval.mjs <url> --out <project>/.eval/<timestamp> --scroll`
3. `visual-critic` エージェントに出力ディレクトリを渡し採点させる。
4. 結果を `intelligence/evaluation-history/<project>.json` の `rounds` 配列に追記（日時・スコア・主要issue）。
5. ユーザーには「スコア表 / 最重要の問題3つ / 推奨修正」を簡潔に報告。
