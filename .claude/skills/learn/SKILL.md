---
name: learn
description: 制作結果から知識を蓄積する。教訓の記録、評価履歴の保存、KBエントリ追加、効果が確認された手法のSkill昇格提案、重複・陳腐化の整理。
argument-hint: <プロジェクトslug>
---
# /learn

対象: $ARGUMENTS

1. `intelligence/lessons-learned/<YYYY-MM-DD>-<slug>.md` を `intelligence/lessons-learned/_TEMPLATE.md` 形式で作成（目的/技術/採用デザイン/成功/失敗/問題と解決/次回の改善案/再利用可能な原理）。
2. 評価履歴の最終スコアを確定。
3. 再利用可能なパターンを `intelligence/visual-knowledge/entries/` に `source: "studio-project"` で登録。
4. `creative-intelligence` エージェントに、既存の教訓と照合させ「2作品以上で有効」な原理を抽出 → 該当Skillへの追記**差分を提示**（自動適用しない）。
5. `node tools/kb.mjs validate`。
