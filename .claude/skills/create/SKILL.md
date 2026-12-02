---
name: create
description: 新しい作品を制作する総合コマンド。「〜を作りたい」という自然言語のアイデアから、調査・コンセプト・Creative DNA・実装・視覚評価・改善・納品・学習までを自律実行する。ジャンル（Web/映像/3D/ゲーム/実験）は自動判定。
argument-hint: <作りたいもののアイデア>
---
# /create — 自律制作パイプライン

依頼: $ARGUMENTS

CLAUDE.md の14工程に従う。以下は各工程の具体的な実行内容。

1. **UNDERSTAND**: 媒体を判定（web / video / 3d / games / experimental）。曖昧でも質問せず、合理的な仮定を立てて明記する。費用・公開・登録が絡む場合のみ確認。
2. **RESEARCH**: `node tools/kb.mjs search "<キーワード>"` → 過去の教訓 `grep -ril <kw> intelligence/lessons-learned`。不足分のみ `design-researcher` に調査させる。
3. **CONCEPT**: `creative-director` にコンセプト3案と推奨を出させる。
4. **CREATIVE DNA**: `intelligence/creative-dna/<slug>.md` を作成。
5. **ART DIRECTION**: `art-director` が数値トークンを確定。
6. **TECH PLAN**: `documentation/tech-decision-matrix.md` から選定。媒体別スキル（/web, /3d, /cinematic, /game, /experiment）の手順を読み込んで従う。
7. **REVIEW**: 依頼が大規模・高重要度なら `/debate` を実行。
8–9. **PROTOTYPE → IMPLEMENT**: `projects/<媒体>/<slug>/` に自己完結で作る。最も不確実な要素（シェーダー、カメラ、主要インタラクション）から着手。
10. **VISUAL TEST**: dev/preview サーバーを起動し `node tools/visual-eval.mjs <url> --out projects/<媒体>/<slug>/.eval/r<N> --scroll`。
11. **CRITIQUE**: `visual-critic` にスクショと report.json を渡して採点。
12. **REFINE**: 基準未達項目を修正 → 10へ（最大3周）。周ごとのスコアを記録。
13. **DELIVER**: プロジェクトREADME（概要・起動方法・技術・スコア・既知の課題）と代表スクショ `docs/cover.png`。
14. **LEARN**: `/learn <slug>` を実行。

最後にユーザーへ: 何を作ったか、どう見るか、スコア、次に良くできる点を短く報告。
