# CLAUDE.md — THE ORIGIN STUDIO 開発ルール

マスター仕様書（THE ORIGIN STUDIO COMPLETE MASTER BLUEPRINT v1.0）が全体の基準。§番号はその仕様書の章を指す。

## 絶対に守る理念
- 「人間と AI が対話しながら世界を探究し、その過程を美しい映像作品にする」を維持する。
- **Claude 公式 Web 画面を実際に使う**。独自チャット UI で置き換えない。公式画面の DOM 解析・非公式 API に依存しない（§4-2）。
- Claude API 経由の解析（PHASE 5）は公式画面の対話とは**別系統**として扱い、混同・誤認させない。会話は操作者の貼り付けのみ（自動取得しない）。外部送信は明示操作または明示的に有効化した自動解析のときだけ。会話テキストは自動ではディスクに保存しない（ARCHIVE への保存は操作者の明示操作＝貼り付け / 「ARCHIVE に保存」のときだけ。ローカルのみ）。
- 科学的事実と解釈を区別する（VERIFIED / THEORY / HYPOTHESIS / UNKNOWN / PHILOSOPHY / SPECULATION, §11）。
- 生成映像・CG を実際の観測映像に見せない。出力には既定で「VISUALIZATION · CG表現」ラベルを出す。
- 未実装機能を完成済みと表示・報告しない。UI では `NotYet` / `PhaseBadge` で正直に示す。

## アーキテクチャの要点
- `index.html` = 操作パネル、`output.html` = 映像出力（OBS ブラウザソース）。**出力側に操作 UI を描画しない**（§15）。
- 番組状態は `server/index.ts`（ORIGIN RELAY, 127.0.0.1:4317）が保持・配信。リレー不在時は BroadcastChannel の LOCAL モードで継続（§16）。
- 映像制御はすべて `SceneCommand`（`shared/scene.ts`, §8-4）。外部入力（AI 出力・手入力・保存データ）は必ず `parseSceneCommand()` を通す。
- 状態遷移は純粋関数 `shared/state.ts#reduce` に集約し、リレーとローカルの両方で共有する。
- 図解（キーワード / 年表 / フロー / 比較）はシーンと独立した `StudioState.graphic`。外部入力は `parseGraphic()` / `parseGraphicText()` を通す。年表の「等間隔」注記は消さない。
- 演出モードと提案キューは `server/director.ts`。AI 提案（PHASE 5）は `director.propose(..., 'ai')` に渡すだけにし、AUTO の安全装置（猶予・最短間隔・出典必要/公開不可の保留・失効・再起動時に ASSIST へ戻す）を迂回しない。
- AI 解析は `server/ai.ts`（リレー側のみで Claude API を呼ぶ）。AI 出力は必ず `convertAnalysis()` を通す（素材 ID は実在確認、数値・要確認の主張は出典必要を強制、図解の出典は AI に書かせない）。プロンプトは `server/ai-prompt.ts`（固定部分はキャッシュされるので毎回変わる値を入れない）。テストは `ORIGIN_AI_BASE_URL` で偽サーバーを使う。
- 映像の切替はすべてリレーの `commit()` を通す（保存・録画ログ・配信を一貫させる）。出力ページ（role=output/preview）からの状態変更は受け付けない。
- 見た目の変換は `src/visual/looks.ts`（SceneCommand → Look）。描画は `CosmosEngine`（Three.js）、トランジション・テロップは GSAP。
- OBS にはリレーだけが接続する（`server/obs.ts`）。ブラウザは `obsCall()` で依頼する。リレーや UI の障害で OBS の録画を止めない。
- OBS 連携の変更は `server/mock-obs.ts` と `tests/live.test.ts` で検証する（`npm run dev:mock` で UI 確認）。
- 素材は `ASSETS/`（Git 管理外）、メタデータは素材の隣の `.meta.json`。素材の性質（nature）で出力ラベルが決まる。未設定を観測扱いしない。
- 権利未確認の素材は「公開不可」。収録は止めず警告し、公開前（書き出し）でブロックする。
- 素材 API の書き込みは `X-Origin-Studio: 1` ヘッダー必須。UI から素材ファイルを削除しない。
- 編集（PHASE 6）は `server/editor.ts`（/api/edit・ジョブ）と `server/edit-render.ts`（FFmpeg コマンド生成）。書き出しは 1 本ずつ、OBS 録画中は開始しない。公開不可の素材（収録中に ON AIR したものを含む）があれば本番の書き出しをブロックし、DRAFT は透かしを必ず入れる。録画・素材ファイルを EDITOR から変更・削除しない。プロジェクト削除は `.trash` へ。プレビューと書き出しの切り抜きは `layoutRects()` を共有する。
- Claude 画面の音（録画トラック）と生成した AI 音声は別の役割として扱う（§9-3）。音声認識・音声合成は未実装（NotYet）。
- ARCHIVE（PHASE 7）は `server/archive.ts`（Node 標準 `node:sqlite`、`data/archive.sqlite`）。録画ログ・素材・書き出し履歴は元データのまま（JSON / ASSETS）で、ARCHIVE は索引を持つだけ。録画中の経路に ARCHIVE を挟まない。ARCHIVE が開けなくてもリレーは止めない。書き込みは `X-Origin-Studio: 1` 必須、削除は確認つき、URL は http/https のみ。SQL は `server/archive.ts` に閉じ込める。
- テストでリレーを起動するときは `ORIGIN_ASSETS_DIR` / `ORIGIN_DATA_DIR` / `ORIGIN_EXPORT_DIR` を一時ディレクトリにする。
- `shared/` はブラウザと Node 双方から読むため依存ライブラリを持たない。TS は erasable syntax のみ（Node の type stripping で直接実行）。

## コーディング規約
- TypeScript strict。`npm run typecheck && npm test && npm run lint && npm run build` が通る状態でコミット。
- 不要なライブラリを増やさない（§23-3）。追加時は DECISIONS.md に理由を書く。
- UI 文字サイズは 1080p 基準（§5-4）。出力ステージは固定設計サイズで描画し等倍率で拡縮するので、px 指定がそのまま仕様値になる。
- 色は `src/styles.css` の `@theme` トークン（void / deep / panel / ink / mute / accent / gold / line）を使う。過剰なネオン・グラデーション禁止（§5-1）。
- アニメーションは上品に。`gsap.ticker.lagSmoothing(0)` 前提（負荷時も実時間で進む）。

## セキュリティ（§17）
- API キー・OBS パスワードはコードやブラウザ（localStorage）に保存しない。`.env`（Git 管理外）→ サーバー側のみで使用。
- リレーは 127.0.0.1 のみで待ち受け、localhost 以外の Origin を拒否する。
- 削除操作には確認を設ける。自動公開はしない。

## ドキュメント更新
機能追加・変更時は FEATURES.md / ROADMAP.md / CHANGELOG.md を更新。設計判断は DECISIONS.md、テスト結果は TESTING.md。
