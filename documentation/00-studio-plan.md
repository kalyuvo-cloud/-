# ULTIMATE CREATIVE STUDIO — 構築計画（FIRST ACTION 回答）

調査日: 2026-12-02

## 1. 現在の環境と不足しているもの

**重要な前提**: このスタジオは Claude Code のクラウドセッション（Linuxコンテナ）上で構築した。あなたの Windows PC はこのセッションに接続されていないため、PC側は**未確認**。PCで `node tools/doctor.mjs` を実行すれば同じ形式で確認できる。

| 環境 | 状態 |
|---|---|
| リポジトリ | 空の状態から構築（この計画で作成） |
| クラウド側 | Node 22.23 / npm 10.9 / Git 2.43 / Python 3.13 / Claude Code 2.1 / gh / FFmpeg 6.1 / Playwright 1.63 + Chromium ✓ |
| クラウド側に無いもの | GPU（3D の FPS はソフトウェア描画で計測＝相対値）、Blender、Adobe、VS Code |
| Windows PC（申告ベース） | RTX 5060 Ti 16GB / 32GB RAM は 3D・ローカルAI・映像に十分。Node/Git/Python/Claude Code の有無は未確認 |

**本当に不足しているもの**: ツールではなく「スタジオ固有の知識・評価基準・改善履歴」。今回の構築の中心はそこ。

## 2〜4. ツール完全リスト・無料/有料・優先順位

| 優先 | ツール | 費用 | 用途 |
|---|---|---|---|
| A | Node.js LTS, Git, Python | 無料 | 基盤 |
| A | Claude Code | Claudeのサブスク（契約済み前提） | 統括 |
| A | Playwright（+ MCP） | 無料 | 視覚評価・ブラウザ操作 |
| A | Context7 MCP | 無料（上限超過で無料キー） | 最新ドキュメント |
| A | Vite, TypeScript, GSAP, Lenis, Three.js | 無料 | Web/3D 制作の標準 |
| B | VS Code, GitHub CLI, FFmpeg | 無料 | 編集・管理・映像処理 |
| B | React / Next.js / R3F / Tailwind | 無料 | 案件に応じて |
| B | Remotion | 個人・小規模は無料／企業は有料ライセンス | コード駆動映像 |
| B | Rive | 無料プランあり／上位有料 | インタラクティブベクター |
| B | Lighthouse CLI | 無料 | 性能監査 |
| B | Figma + Figma MCP | プランにより有料の可能性（要確認） | Figmaを使う場合のみ |
| C | Blender（+ Blender MCP） | 無料（MCPはコミュニティ製・要審査） | 3D資産 |
| C | ComfyUI（ローカル画像生成） | 無料（電気代のみ）・モデル毎のライセンス確認 | 素材生成 |
| C | Adobe CC（PS/AE/Pr） | 契約済み前提 | 実写・合成・編集 |
| C | 有料生成API（画像・動画・音声・3D） | 従量課金 | 案件ごとに見積→承認 |
| C | Spline / Theatre.js / WebGPU | 無料〜 | 特定表現 |
| D | Lottie, Framer Motion | 無料 | 既存手段で代替可能 |

技術レーダー（A/B/C/Dの根拠と版）: `intelligence/technical-research/radar.md`
料金・プランは頻繁に変わるため、**有料のものは導入時に公式ページで再確認し、あなたの承認を得てから**使う。

## 5. 具体的なインストール方法
`documentation/setup-windows.md`（winget コマンド、GPU運用、Adobe設定、フォルダ配置）。

## 6. 必要な設定ファイル（構築済み）
| ファイル | 内容 |
|---|---|
| `CLAUDE.md` | スタジオ運営規約・14工程・品質ゲート・自己改善ルール |
| `.claude/settings.json` | 権限（.env 読取禁止、push/公開は確認必須）、フック登録、MCP許可リスト |
| `.claude/hooks/guard-secrets.mjs` | .env・鍵ファイル・APIキー直書きをブロック（動作確認済） |
| `.mcp.json` | Playwright MCP, Context7 MCP（最小構成） |
| `.gitignore` | 秘密情報・大容量バイナリ・評価出力を除外 |
| `package.json` | スタジオ共通CLI（kb / eval / doctor） |

## 7. ディレクトリ構成
ブループリントの構成をそのまま採用。Claude Code の現行仕様に合わせ、**カスタムコマンドは `.claude/skills/<name>/SKILL.md` に統合**（スキルは `/name` で呼べ、かつ自動起動もできるため `.claude/commands/` は不要）。
各フォルダの役割は `CLAUDE.md` §3。

## 8. Subagents（`.claude/agents/`、11名）
creative-director / art-director / ui-ux-designer / motion-designer / 3d-artist / technical-director / design-researcher / visual-critic / performance-agent / creative-intelligence / innovation-agent

設計方針: 判断が重い役（CD・AD・3D・TD・Critic・Innovation）は opus、手順的な役は sonnet。**visual-critic は書き込み権限なし**（独立性の担保）。

## 9. Skills（`.claude/skills/`）
- コマンド: `/create` `/research` `/design` `/web` `/3d` `/cinematic` `/game` `/experiment` `/evaluate` `/optimize` `/improve` `/learn` `/debate`
- 背景知識（自動参照）: `motion-craft`（GSAP/Lenis）、`shader-lab`（GLSL部品）、`adobe-bridge`（UXP/ExtendScript/aerender と使い分け）

ブループリントの約50スキルを個別に作らず、**実際の制作で有効性が確認されたものだけを追加**する方針（肥大化防止）。外部スキルは導入前にソース・ライセンス・権限を確認。

## 10. MCP 構成
| MCP | 状態 | 理由 |
|---|---|---|
| Playwright | 導入 | 視覚評価・操作テスト |
| Context7 | 導入 | 最新API参照 |
| GitHub | 導入不要 | `gh` CLI で足りる |
| Figma | 保留 | Figma運用を始めたら |
| Blender | 保留 | コミュニティ製。3D資産制作を始める時にコード審査して導入 |
| Adobe | MCPではなくスクリプト | UXP/ExtendScript を生成しPCで実行（`adobe-bridge`） |
| Canva | このアカウントで接続済み | SNS用バリエーション等で補助的に利用可 |

## 11. 差別化システムの構築方法（実装済みの最小構成）
| 機能 | 実装 |
|---|---|
| Creative Intelligence Engine | `/research` → design-researcher が構造化分析を `intelligence/visual-knowledge/entries/*.json` に保存 |
| Visual Knowledge Base | JSONスキーマ + `tools/kb.mjs`（検索・追加・検証・タグ/カテゴリ絞り込み）。画像はコピーせずURL+分析のみ（著作権配慮） |
| Creative DNA | `intelligence/creative-dna/_TEMPLATE.md`（禁止表現・数値トークン・Decision Log 必須） |
| Multi-Agent Debate | `/debate`：3〜6名を並列起動 → 意見表 → 決定ルール |
| Automated Visual Evaluation | `tools/visual-eval.mjs`（3画面サイズ×スクロール撮影、LCP/CLS/FPS/横溢れ/エラー/alt/lang）→ visual-critic が画像を見て採点 |
| Self-Improving | `/learn`：教訓・評価履歴・KB登録・「2作品以上で有効」ならSkill追記を**差分提示** |
| Competitive Intelligence | `/research --tech` → `radar.md` に A/B/C/D |
| Asset Intelligence | `assets/registry.json` + `kb.mjs assets --commercial`。ライセンス不明は商用不可として検証でエラー |
| Multi-Model Collaboration | 役割分担を下表に定義。有料APIは見積→承認制 |
| Creative Experiment Engine | `experiments/` 隔離 + `/experiment` + innovation-agent |

Multi-Model の役割分担: Claude（企画・判断・実装・統括・画像を見た評価）／ローカル画像生成 ComfyUI（無料の素材生成）／有料の動画・音声・3D生成API（必要時のみ）／Canva（定型デザインの量産）。

## 12. 品質検証方法
1. 自動: `tools/visual-eval.mjs`（数値と警告）
2. 視覚: visual-critic が実スクリーンショットを見て `documentation/quality-rubric.md` で採点
3. 納品ゲート: 対象項目すべて ≥80、Visual Quality・Originality ≥85。未達なら最大3周の改善ループ
4. 記録: `intelligence/evaluation-history/<project>.json` にラウンドごとのスコア推移

## 13. 今後の改善計画
| フェーズ | 内容 | 状態 |
|---|---|---|
| 1 | 環境調査 | 完了（クラウド側）。PC側は doctor.mjs で |
| 2–3 | 最新技術調査・優先順位 | 完了（radar.md） |
| 4 | 基本環境（CLAUDE.md, agents, skills, MCP, hooks） | 完了 |
| 5 | 差別化機能の最小構成 | 完了 |
| 6 | ベンチマーク制作 | TEST 1（Premium Website）を実制作・評価で検証 → 残り4本を順次 |
| 7 | 継続改善 | 各ベンチマーク後に /learn。5本完了時点でスキル・基準を見直し |

次のベンチマーク順: TEST 5 Experimental Art → TEST 3 Interactive 3D → TEST 4 Game UI → TEST 2 Cinematic Video（Remotion 導入を伴うため最後）。
