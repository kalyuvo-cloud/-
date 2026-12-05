# TESTING

## 自動テスト（`npm test`）

| ファイル | 内容 | 対応する §22 |
|---|---|---|
| `tests/scene.test.ts` | 仕様例 JSON の受理、```json フェンス、不正 JSON、scene 欠如、不明 enum のフォールバック、duration/subject の正規化、情報分類の検証、reduce の状態遷移 | AI TEST（不正な JSON / 情報分類） |
| `tests/live.test.ts` | Mock OBS に対して: パスワード認証で接続・状態取得、音声メーターの間引き、シーン自動構成（冪等・配置・キャンバス）、ソース表示/ミュート、録画 開始→シーンログ→一時停止/再開→停止とメタデータ保存、出力クライアントからの操作拒否、OBS 切断→自動再接続、パスワード誤りの検出 | FAILURE TEST（OBS 切断）/ STORAGE TEST（録画保存） |
| `tests/recordings.test.ts` | シーン時刻がファイル内位置（一時停止を除く）になること、リレー再起動後の中断記録、起動前から続く録画への再接続 | STORAGE TEST |
| `tests/assets.test.ts` | §7-3 フォルダ作成、走査（カテゴリー・種類）、ffprobe（解像度・長さ）、Range 配信と 416、サムネイル生成、CSRF 拒否（ヘッダーなし・外部 Origin）、.meta.json 保存と再走査後の保持、javascript: URL の拒否、公開可否、アップロード（パス操作の無害化・連番・不正カテゴリー/拡張子/空ファイル）、不正 ID、PNG ヘッダー解析、asset_id の検証 | STORAGE TEST（素材）/ FAILURE TEST（素材欠損） |
| `tests/graphics.test.ts` | 図解の JSON / 行書式の解析、日本語の分類名、上限超過の切り詰めと警告、制御文字除去、組み込み図解すべての検証と往復変換、図解・CUE の状態遷移（take-cue の id 照合）、旧形式の状態の復元、シーンリストの正規化 | AI TEST（不正な出力）/ STORAGE TEST |
| `tests/director.test.ts` | MANUAL は提案拒否、ASSIST は承認まで出さない、AUTO の猶予・人間の切替後の最短間隔・一時停止、出典必要の提案は保留、提案の失効、再起動後に AUTO を復元しない | AI TEST（暴走防止）/ FAILURE TEST |
| `tests/director-relay.test.ts` | リレー経由: 図解・CUE→TAKE の配信、出力ページからの状態変更の拒否、提案 → 承認 → ON AIR、MANUAL での拒否通知、`/api/library` の CSRF 拒否・検証・rev 競合（409）・変更通知 | STORAGE TEST / セキュリティ |
| `tests/ai.test.ts` | AI 出力の変換: 正常系、実在しない素材 ID の不採用、数値（算用数字・漢数字）/ 要確認の主張 → 出典必要の強制、図解の出典除去・CLEAR、壊れた出力でも落ちない、JSON Schema の全プロパティ必須、会話の新しい順・上限、isAiAction | AI TEST（不正な JSON / 誤情報対策） |
| `tests/ai-relay.test.ts` | Messages API 互換の偽サーバーで: 追加 → 解析 → 提案キュー（origin=ai）、送信内容（構造化出力・キャッシュ指定・フォールバック beta・会話の話者ラベル）、MANUAL では提案しない、拒否（refusal）と認証エラーの表示、出力ページからの AI 操作の拒否、消去、自動解析のデバウンス（2 件追加 → 1 回の解析） | AI TEST / セキュリティ |
| `tests/relay.test.ts` | リレー起動 → control から take → output へ配信、不正メッセージで落ちない、`state.json` 保存、**再起動後の状態復元**、外部 Origin の拒否 | FAILURE TEST（アプリ再起動）/ STORAGE TEST |

## 実行結果

### 2026-12-02 — PHASE 1（Linux クラウド環境）
- `npm run typecheck` ✅
- `npm test` ✅ 13/13
- `npm run lint` ✅（警告 2: Fast Refresh 関連のみ）
- `npm run build` ✅
- **UI TEST（Playwright + ソフトウェア WebGL）** ✅
  - STUDIO / DIRECTOR / LIBRARY / SETTINGS の表示崩れなし（1680×1000）、コンソールエラー 0
  - キー `5`（ビッグバン, ZOOM）、`4`（量子真空, BLUR）、`9`（時空, CROSSFADE）で `output.html`（1114×1080）の映像とテロップが切り替わることを確認
  - 別コンテキスト（OBS 相当: ストレージ非共有）で開いた `output.html` がリレー経由で同じ状態を表示することを確認
- **未実施（Windows 実機が必要）**: OBS での取り込み、RTX 5060 Ti 上でのフレームレート、長時間（1 時間以上）の安定性、Claude 画面のウィンドウキャプチャ可否。→ PHASE 2 で実施。

### 2026-12-02 — PHASE 2（Linux クラウド環境 + Mock OBS）
- `npm run typecheck` ✅ / `npm test` ✅ 25/25（3 回連続実行で安定）/ `npm run build` ✅
- **UI TEST（`npm run dev:mock` + Playwright）** ✅ コンソールエラー 0
  - SETTINGS →「OBS シーンを自動構成」→ 確認ダイアログ → 構成結果表示
  - STUDIO → 録画開始 → ヘッダー REC・タイムコード → シーン切替 → 一時停止/再開 → 録画停止（確認ダイアログ）
  - ARCHIVE に録画とシーンログ（00:00:02 BIG_BANG / 00:00:04 TIME）が表示される
- **未実施（Windows 実機が必要）**: 実 OBS 31 との接続、ウィンドウキャプチャ、実録画ファイル、長時間録画。

### 2026-12-04 — PHASE 3（Linux クラウド環境）
- `npm run typecheck` ✅ / `npm test` ✅ 39/39 / `npm run lint` ✅ / `npm run build` ✅
- **UI / VIDEO TEST（Playwright + ソフトウェア WebGL、FFmpeg で生成したテスト素材）** ✅
  - VISUAL LIBRARY: カテゴリー件数、サムネイル、メタデータ編集・保存 →「公開可」に変わる、ON AIR
  - 出力: 画像（「VISUALIZATION · CG表現 / © クレジット」表示）、動画（ループ再生）、3D 銀河・地球・DNA
  - 存在しない素材 ID を ON AIR → 操作パネルに「素材が見つかりません — 背景映像のみで続行」、出力は止まらない
- **未実施（Windows 実機が必要）**: OBS ブラウザソースでの 4K 動画素材の再生負荷、長時間ループ再生時のメモリ。

### 2026-12-04 — PHASE 4（Linux クラウド環境）
- `npm run typecheck` ✅ / `npm test` ✅ 60/60 / `npm run lint` ✅（既存と同種の警告のみ）/ `npm run build` ✅
- **UI TEST（Playwright + ソフトウェア WebGL、リレー起動）** ✅ コンソールエラー 0
  - 図解 4 種（年表・フロー・比較・キーワード）を STUDIO から表示 → `output.html`（1114×1080）でテロップと重ならず表示
  - CUE → TAKE: キー `7` で CUE（CUE モニターに図解ごと表示）→ Enter で ON AIR。ボタンにフォーカスがあっても Enter で TAKE
  - Ctrl+K で「DNA」→ シーン・キーワード表示の候補
  - DIRECTOR: シーンリスト作成 → 現在の映像を追加、提案テスト送信 → STUDIO で承認 → ON AIR
  - AUTO: カウントダウン表示 → 人間の切替から最短間隔（20 秒）経過後に自動 ON AIR
- **未実施（Windows 実機が必要）**: OBS ブラウザソースで CUE モニターと本番出力を同時に動かしたときの GPU 負荷、長時間運用。

### 2026-12-04 — PHASE 5（Linux クラウド環境）
- `npm run typecheck` ✅ / `npm test` ✅ 72/72 / `npm run lint` ✅（既存と同種の警告のみ）/ `npm run build` ✅
- **UI TEST（Playwright、リレー + Messages API 互換の偽サーバー）** ✅ コンソールエラー 0
  - 発言 2 件を入力（Ctrl+Enter で追加して解析）→ 解析中表示 → テーマ・キーワード（分類つき）・概念・SWITCH 判定・出典確認が必要な主張・使用トークンを表示
  - 提案キューに AI 提案 → 承認 → `output.html` に DNA の 3D・フロー図・テロップ（未解明）・「VISUALIZATION · CG表現」
- **未実施**: 実際の Claude API への接続（この環境に API キーがないため）。提案の質・切替頻度は実キーで確認が必要。

### 2026-12-05 — PHASE 6（Linux クラウド環境、FFmpeg 6.1.1）
- `npm run typecheck` ✅ / `npm test` ✅ 95/95 / `npm run lint` ✅（既存と同種の警告のみ）/ `npm run build` ✅
- `tests/edit.test.ts`（18 件）: タイムライン計算（クロスフェードの重なり）・分割・正規化・字幕の分割と時間割り付け・SRT 往復・ASS 生成・書き出しコマンド・ファイル名
- `tests/editor-relay.test.ts`（5 件、本物の FFmpeg）: 録画の probe、書き込みヘッダー必須、rev 競合 409、公開不可でブロック → DRAFT で 1920×1080 パッケージ（字幕なし版・stem・SRT/ASS）、権利更新後に Shorts 1080×1920、プロキシの Range 206、削除 → `.trash`
- **UI TEST（Playwright、リレー + 20 秒・2 音声トラックの合成録画）** ✅ コンソールエラー 0
  - 収録から編集 → テキストから字幕 5 枚を自動作成 → BGM 追加（公開不可の警告）→ 書き出し前の確認で本番ボタンがブロック → Shorts（上下分割）に切替 → DRAFT 書き出し完了
  - 出力: 1080×1920 / 30fps / H.264 + AAC 48kHz / 20.0 秒。フレームに字幕・透かし・上下分割を確認
- **未実施（Windows 実機が必要）**: OBS の実録画（MKV・複数音声トラック）、Premiere Pro / After Effects での読み込み、Windows のフォント（Yu Gothic）での字幕描画、長尺の書き出し時間

### 2026-12-05 — PHASE 7（Linux クラウド環境、Node 22.23 / SQLite 3.54）
- `npm run typecheck` ✅ / `npm test` ✅ 106/106 / `npm run lint` ✅（既存と同種の警告のみ）/ `npm run build` ✅
- `tests/archive.test.ts`（10 件）: 会話の貼り付けの話者判別、URL の制限、マップ配置（循環・親なし）、録画・シーン・完成動画の索引、書き込みヘッダー・Origin 必須、プロジェクト → セッション → 会話 → 録画 → 完成動画の関係、再同期で紐付けが残る、発見と出典、検索（LIKE の特殊文字）、マップの例・循環の拒否・削除時のつなぎ直し、削除の範囲、JSON 書き出し・バックアップ
- `tests/ai-relay.test.ts`（1 件追加）: 「ARCHIVE に保存」は明示操作のときだけ、出力ページからは不可、続けて保存しても重複しない、消去後は新しいセッション、テーマ/キーワード/概念がマップに入る
- **UI TEST（Playwright、リレー + PHASE 6 の検証データ）** ✅ コンソールエラー 0。プロジェクト / 会話履歴 / 動画一覧 / 探究マップ / 出典一覧 / 検索を確認
  - 修正: 探究マップを放射状 → 左から右の木に変更（深い連鎖で線が長く文字が小さかった）、入力欄の幅指定が効かずボタンの文字が縦に折り返していた
- **未実施（Windows 実機が必要）**: Windows 上の Node での `node:sqlite`、長期運用（数百セッション）での速度、`フォルダを開く`（エクスプローラー）

## 手動チェックリスト（Windows 実機）
- [ ] `npm run check-env` がすべて ✔ / 想定どおりの ▲
- [ ] OBS ブラウザソース 1114×1080 で `output.html` が 1:1・30fps で表示される
- [ ] 操作パネルで切替 → OBS 側の映像が 1 秒以内に変化
- [ ] リレーを停止 → 操作パネルは「ローカル」表示で操作継続、再起動で自動再接続
- [ ] OBS のブラウザソースを「更新」しても直前のシーンとテロップが復元される
- [ ] 1 時間連続表示でメモリ使用量が増え続けない（タスクマネージャ / OBS 統計）
- [ ] `.env` にパスワード設定 → ヘッダー OBS が「接続中」。誤ったパスワードで「認証エラー」
- [ ] SETTINGS →「OBS シーンを自動構成」→ OBS に ORIGIN STUDIO シーンができ、ブラウザソースが X=806 に 1114×1080 で配置される
- [ ] 「Claude 公式画面」ソースで Claude のブラウザウィンドウを選び、文字が読める大きさで映る（黒画面にならない）
- [ ] 録画開始 → 停止で、OBS の録画フォルダにファイルができ、ARCHIVE にファイル名と長さが出る
- [ ] 録画中に OBS を閉じる → 通知が出てアプリは止まらない。OBS 再起動で自動再接続
- [ ] 録画中に `npm run dev` を止める → OBS の録画は継続している。再起動後 ARCHIVE で「録画中」に再接続される
- [ ] 音声メーターがマイクの声に反応する
- [ ] 1080p / 4K の H.264 MP4 素材を ON AIR → OBS で滑らかに再生（OBS の統計でフレーム落ちなし）
- [ ] 素材の表示中に OBS のブラウザソースを「更新」→ 同じ素材が復元される
- [ ] ASSETS のファイルを削除してから ON AIR → 通知が出て背景映像に戻る
- [ ] EDITOR: OBS の MKV 録画 →「プレビュー用に変換」→ プレビューで再生できる
- [ ] EDITOR: 音声トラック 1 / 2 が人間 / Claude 画面の音に割り当てられ、stem WAV が別々に出る
- [ ] EDITOR: YouTube / Shorts の書き出しが YouTube にそのままアップロードできる形式（確認のみ・自動公開はしない）
- [ ] EDITOR: 字幕（Yu Gothic）が画面からはみ出さず 2 行以内
- [ ] EDITOR: 書き出しパッケージを Premiere Pro に読み込める（MP4・WAV・SRT）
- [ ] EDITOR: 録画中は書き出しが開始されない
- [ ] ARCHIVE: `npm run check-env` で SQLite が ✔
- [ ] ARCHIVE: STUDIO の会話パネルで解析 →「ARCHIVE に保存」→ 会話履歴・探究マップに出る
- [ ] ARCHIVE: 録画をセッションに紐付け → 書き出し → プロジェクトの完成動画に出る
- [ ] ARCHIVE: 翌日の起動で `data/backups/` にバックアップができる
