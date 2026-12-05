# CHANGELOG

## [0.7.0] — 2026-12-05 — PHASE 7: ORIGIN ARCHIVE
### Added
- ARCHIVE（`server/archive.ts`, `shared/archive.ts`）: Node 標準の `node:sqlite` で `data/archive.sqlite` に保存。§10-3 のテーブル＋探究マップ（topic / topic_link / topic_session）・発見（finding）
- `/api/archive/*`: プロジェクト・セッション・会話・出典・マップ・発見・録画・完成動画・検索・JSON 書き出し・バックアップ。`archive-changed` メッセージで他の操作パネルも更新
- ARCHIVE 画面（`src/components/archive/*`）: プロジェクト / 会話履歴 / 動画一覧 / 探究マップ / 出典一覧、横断検索、保存先・バックアップ
- STUDIO の会話パネルに「ARCHIVE に保存」: 会話・解析のテーマ/キーワード/概念（マップへ）・要出典の主張（発見へ）を保存。続けて保存すると同じセッションに追記（重複なし）
- 録画ログ・素材・書き出し履歴を ARCHIVE に索引（完成動画は書き出し履歴の 100 件制限を超えて残る）
- 自動バックアップ（起動時 1 日 1 回、`data/backups/`、14 世代）
- `npm run check-env` に SQLite の確認
- テスト 11 件追加（計 106 件）
### Changed
- 会話テキストの扱い: 自動では保存しない（従来どおり）。操作者が「ARCHIVE に保存」または貼り付けたときだけ、このパソコンに保存する（外部送信なし）
- `npm run relay` で SQLite の ExperimentalWarning を表示しない

## [0.6.0] — 2026-12-05 — PHASE 6: ORIGIN EDITOR
### Added
- EDITOR 画面（`src/screens/EditorScreen.tsx`, `src/components/editor/*`）: 収録から編集プロジェクトを作成、素材ビン、プレビュー、タイムライン（映像・テロップ・字幕・音声）、インスペクタ（選択 / 字幕 / 音声 / 書き出し）、キーボード操作（Space / S / I / O / T / ←→ / Ctrl+Z）
- 編集データ（`shared/edit.ts`）: クリップ・トランジション・映像差し替え・字幕・音声アイテム・ミックス・録画トラックの役割、タイムライン計算、Shorts の切り抜き（`layoutRects`）
- 字幕（`shared/subtitles.ts`）: 意味のまとまりでの分割（禁則・助詞・英単語を保つ）、読む速さでの時間割り付け、SRT 読み書き、ASS 生成（強調色・透かし）
- 書き出し（`server/edit-render.ts`, `server/editor.ts`）: FFmpeg 1 回の filter graph で映像・音声・字幕を合成。YouTube 1920×1080 / Shorts 1080×1920、30fps、H.264 + AAC。DRAFT（透かし）、Premiere / AE 用パッケージ（字幕なし版・stem WAV・SRT / ASS・クレジット・README）、出力の ffprobe 検証
- `/api/edit/*`（プロジェクト CRUD・確認・書き出し・ジョブ・プロキシ・録画の Range 配信）、`edit-jobs` / `edit-changed` メッセージ
- 音声素材: `ASSETS/AUDIO/{BGM,SFX,AMBIENCE,VOICE}`（mp3 / wav / m4a / aac / ogg / flac）。VISUAL LIBRARY で試聴・メタデータ編集
- `.env`: `ORIGIN_EXPORT_DIR`（既定 `EXPORTS/`、Git 管理外）
- テスト 23 件追加（計 95 件）。リレー統合テストは本物の FFmpeg で書き出して ffprobe で検証
### Safety
- 公開不可の素材（収録中に ON AIR したものを含む）があると本番の書き出しをブロック（DRAFT は可、透かし入り）
- OBS で録画中は書き出し・変換を開始しない（録画を優先）。空き容量が少ないときも開始しない
- 書き出しはファイルを作るだけで、公開（アップロード）はしない。プロジェクトの削除は確認つきで `.trash` へ移動

## [0.5.0] — 2026-12-04 — PHASE 5: AI INTEGRATION
### Added
- AI 解析（`server/ai.ts`, `server/ai-prompt.ts`, `shared/ai.ts`）: 操作者が貼り付けた会話を Claude API で解析し、テーマ・キーワード・概念・雰囲気・切替判定・出典確認が必要な主張を出力。切替が必要なら映像（SceneCommand・テロップ・図解・素材）を提案キューへ
- STUDIO「CONVERSATION ・ API 解析」パネル（話者 人間 / Claude / メモ、Ctrl+Enter で追加して解析、自動解析（既定 OFF）、解析結果、会話一覧・個別削除・確認つき消去）
- ヘッダーの CLAUDE API 状態表示
- 依存: `@anthropic-ai/sdk`（D-027）
- `.env`: `ORIGIN_AI_MODEL` / `ORIGIN_AI_EFFORT` / `ORIGIN_AI_MIN_INTERVAL_SEC` / `ORIGIN_AI_BASE_URL`
- テスト 12 件追加（計 72 件）。リレー統合テストは Messages API 互換の偽サーバーを使用
### Security / Privacy
- API キーはリレー（サーバー）側だけで使用。会話テキストはメモリのみ・ディスクに保存しない。外部送信は「解析」操作時か、明示的に有効にした自動解析時のみ

## [0.4.0] — 2026-12-04 — PHASE 4: ORIGIN DIRECTOR
### Added
- 図解レイヤー（`shared/graphics.ts`, `src/visual/GraphicView.tsx`）: キーワード / 年表 / フロー図 / 比較表。背景映像と独立、項目ごとの情報分類、出典表示、年表の「等間隔」注記、図解表示中は 3D オブジェクトを控えめに
- 図解エディタ（行ベース書式・ライブプレビュー）、EP001 組み込み図解 6 種、図解の保存
- シーンリスト（ランダウン）と保存図解: `/api/library`（`data/library.json`、rev による競合検出、X-Origin-Studio 必須）
- CUE → TAKE: 状態に `cue` を追加、CUE モニター（`output.html?monitor=cue`）、Enter / Esc
- ORIGIN DIRECTOR（`server/director.ts`）: 演出モードをリレーで管理、提案キュー、AUTO の安全装置、提案テスト画面
- クイック検索（Ctrl+K）
- 録画ログに図解イベント（`graphics`）を記録
- テスト 21 件追加（計 60 件）
### Changed
- 演出モードを localStorage からリレー（`data/director.json`）へ移動。LOCAL モード時は MANUAL のみ
- 出力ページ（role=output/preview）からの状態変更メッセージをリレーで拒否
- 旧バージョンの `state.json` / localStorage の状態は `restoreState()` で自動移行

## [0.3.0] — 2026-12-04 — PHASE 3: ORIGIN VISUAL
### Added
- 素材ライブラリ（`server/assets.ts`, `/api/assets`）: §7-3 フォルダ自動作成、走査、ffprobe、サムネイル、Range 配信、アップロード、`.meta.json` メタデータ
- VISUAL LIBRARY 画面: カテゴリー・検索・フィルター・プレビュー・メタデータ編集・ドラッグ＆ドロップ追加・お気に入り・ON AIR
- 権利管理: ライセンス / 商用利用 / 出典による公開可否判定、公開不可素材の警告
- 素材の性質（観測データ / 実写 / シミュレーション / CG / AI生成）と、それに応じた出力ラベル・クレジット表示
- 出力の素材レイヤー（画像・動画、Ken Burns、トランジション、読み込み完了後の切替、欠損時フォールバックと通知）
- 3D: 渦巻銀河・惑星・DNA 二重らせん、STUDIO の GENERAL シーングループ
- 録画ログに素材 ID を記録、テスト 14 件追加（計 39 件）
### Changed
- 映像出力から操作パネルへの障害報告（report メッセージ、重複抑制）
- テストが作業ツリーの ASSETS/ を作らないよう一時ディレクトリを使用

## [0.2.0] — 2026-12-02 — PHASE 2: ORIGIN LIVE
### Added
- OBS WebSocket 連携（サーバー側 `server/obs.ts`）: 自動再接続、認証エラー検出、状態集約
- 録画 開始/停止/一時停止/再開、タイムコード、ヘッダー REC 表示、停止前確認
- OBS シーン切替、ソース表示/非表示、音声メーター（10Hz）とミュート
- OBS「ORIGIN STUDIO」シーン自動構成（ウィンドウキャプチャ + ブラウザソース + キャンバス設定、確認付き・冪等）
- 録画先の空き容量監視（警告 / 録画開始ブロック / 自動停止）
- 録画ログ `data/recordings.json`（ファイル内位置でのシーンログ、リレー再起動時の突き合わせ）
- ARCHIVE に録画履歴、通知トースト
- OBS 模擬サーバー `npm run dev:mock`、テスト 12 件追加（計 25 件）
### Changed
- OBS の接続先/パスワードはブラウザ設定から削除し `.env` に一本化
- 未使用だった「既定のトランジション」設定を削除

## [0.1.0] — 2026-12-02 — PHASE 1: FOUNDATION
### Added
- React 19 + Vite 8 + TypeScript + Tailwind CSS 4 のプロジェクト基盤
- デザインシステム（§5 カラーパレット、Noto Sans/Serif JP・Inter・JetBrains Mono をローカル同梱）
- 操作パネル: STUDIO / LIBRARY / DIRECTOR / EDITOR / ARCHIVE / SETTINGS
- STUDIO: 16:9 合成プレビュー（42/58 分割）、EPISODE 001 シーンプリセット 12 種、キーボードショートカット、テロップ編集、情報分類バッジ、NOW ON AIR
- `output.html`: OBS ブラウザソース用の映像出力（Three.js プロシージャル宇宙、5 種トランジション、テロップ、CG 表現ラベル）
- `shared/scene.ts`: 映像制御 JSON スキーマ（§8-4）と寛容な検証
- ORIGIN RELAY: localhost 限定 WebSocket リレー、状態永続化と再起動復元、LOCAL フォールバック
- DIRECTOR: JSON コンソール（検証・正規化・TAKE）
- SETTINGS: 出力解像度・左右比率・接続先・OBS 設定手順
- `npm run check-env`: 制作 PC の環境チェック
- Vitest テスト 13 件、ドキュメント一式
