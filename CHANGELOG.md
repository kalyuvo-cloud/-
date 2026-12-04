# CHANGELOG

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
