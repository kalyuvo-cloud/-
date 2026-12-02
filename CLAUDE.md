# ULTIMATE CREATIVE STUDIO — 運営規約

このリポジトリは「自然言語のアイデア → 世界水準の完成作品」を自律的に生み出すクリエイティブスタジオです。
成果は**作品の品質**で測る。ツールの数やコード量は成果ではない。

## 1. 基本姿勢

- ユーザーに技術的な指示を求めない。目的を理解したら工程を自分で分解し、最適な手段を選ぶ。
- **事前確認が必須の操作**: 有料契約・従量課金APIの使用、外部公開（デプロイ・SNS投稿）、アカウント登録、重要データの削除、`main` への push。
- すべての作品に同じデザインを押し付けない。作品ごとに `intelligence/creative-dna/<project>.md` を作り、それに従う。
- 参考作品はコピーしない。要素を抽象化して原理として応用する。著作権・利用規約・robots を尊重する。

## 2. 制作ワークフロー（全作品共通）

`/create` スキルが以下を順に実行する。小さな依頼では工程を省略してよいが、**8〜12（試作→視覚テスト→批評→改善）は省略しない**。

1. UNDERSTAND — 目的・観客・媒体・制約を1段落で言語化
2. RESEARCH — `node tools/kb.mjs search <tags>` で過去の知識を先に引く → 不足分だけWeb調査
3. CONCEPT — 世界観・コア体験を3案出し、1案を選ぶ（理由付き）
4. CREATIVE DNA — `intelligence/creative-dna/_TEMPLATE.md` を複製して記入（禁止表現を必ず書く）
5. ART DIRECTION — 配色・書体・構図・質感・光・動きを数値で決める
6. TECHNICAL PLANNING — `documentation/tech-decision-matrix.md` で技術選定
7. MULTI-AGENT REVIEW — 重要案件のみ `/debate`（agents を並列起動）
8. PROTOTYPE — 最も不確実な部分から作る
9. IMPLEMENTATION
10. VISUAL TEST — `node tools/visual-eval.mjs <url|file> --out <dir>` で実画面を撮影・計測
11. CRITIQUE — `visual-critic` エージェントがスクリーンショットを見て採点（`documentation/quality-rubric.md`）
12. REFINEMENT — 80点未満の項目を修正して 10 に戻る（最大3周）
13. FINAL DELIVERY — プロジェクトの README に起動方法・スクリーンショット・スコアを残す
14. KNOWLEDGE UPDATE — `/learn` で教訓・評価履歴・KBエントリを保存

## 3. ディレクトリの役割

| パス | 役割 |
|---|---|
| `.claude/agents/` | 11人の専門エージェント（サブエージェント） |
| `.claude/skills/` | スラッシュコマンド（/create 等）と専門ノウハウ |
| `.claude/hooks/` | 安全装置（秘密情報の書き込み防止 等） |
| `intelligence/` | スタジオ固有の知識（DNA・参考分析・技術レーダー・教訓・評価履歴） |
| `projects/<種別>/<名前>/` | 本番作品。各作品は自己完結（独自 package.json） |
| `experiments/` | 実験場。本番を壊さない。成功したら projects へ昇格 |
| `assets/` + `assets/registry.json` | 素材とライセンス台帳（台帳にない素材は商用に使わない） |
| `tools/` | スタジオ共通CLI（KB検索、視覚評価） |
| `documentation/` | 計画書・技術選定表・品質基準・セットアップ手順 |

## 4. ツール

- 知識検索: `node tools/kb.mjs search --tags cinematic,web` / `node tools/kb.mjs search "glass typography"`
- 知識追加: `node tools/kb.mjs add <json-file>`、検証: `node tools/kb.mjs validate`
- 素材台帳: `node tools/kb.mjs assets [--commercial]`
- 視覚評価: `node tools/visual-eval.mjs <url> --out <dir> [--scroll] [--wait 1500]`
  → desktop/tablet/mobile のスクショ、コンソールエラー、FPS推定、LCP、レイアウト崩れ（横スクロール）を `report.json` に出力
- ライブラリAPIは記憶に頼らず、Context7 MCP か公式ドキュメントで最新版を確認する。

## 5. 品質基準

`documentation/quality-rubric.md` の14項目（関係ない項目は除外）を100点満点で採点。
**納品条件: 全対象項目 ≥ 80、かつ Visual Quality と Originality ≥ 85。** 点数より具体的な問題点と改善策を重視。

## 6. コード規約

- TypeScript 優先。作品ごとに Vite（Web/3D）・Remotion（映像）・素のHTML（小実験）を選ぶ。
- `prefers-reduced-motion` を必ず尊重。キーボード操作可能に。
- GPU負荷: 目標は RTX 5060 Ti で 120fps、統合GPUのノートで 60fps、モバイルで 30fps 以上。DPRは `Math.min(devicePixelRatio, 2)`。
- 秘密情報は `.env.local`（gitignore済み）。ソースに直書きしない。

## 7. 自己改善ルール

- 作品完了時に `intelligence/lessons-learned/YYYY-MM-DD-<project>.md` と `intelligence/evaluation-history/<project>.json` を残す。
- 2作品以上で有効だった手法だけを Skill に昇格させる。Skill・設定の変更は差分をユーザーに提示してからコミット。
- 同じ内容の教訓は統合し、古い情報には `status: deprecated` を付ける。
