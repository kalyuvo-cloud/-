# ARCHITECTURE — THE ORIGIN STUDIO

## 全体像

```
┌──────────────────────── Windows 11 制作 PC ─────────────────────────┐
│                                                                     │
│  Chrome / Edge                         OBS Studio                   │
│  ┌──────────────┐                     ┌──────────────────────────┐  │
│  │ claude.ai    │── ウィンドウキャプチャ ─▶│ LEFT 806×1080            │  │
│  │ (公式画面)    │                     │                          │  │
│  └──────────────┘                     │ RIGHT 1114×1080          │  │
│                                       │  ブラウザソース            │  │
│  ┌──────────────┐                     │  output.html  ◀──┐       │  │
│  │ 操作パネル     │                     └─────────────────│────────┘  │
│  │ index.html   │                          録画 (PHASE 2: WebSocket 制御)
│  └──────┬───────┘                                       │           │
│         │ ws  take / overlay                    ws state │           │
│         ▼                                               │           │
│  ┌──────────────────────────────────────────────────────┴────────┐  │
│  │ ORIGIN RELAY  (Node, 127.0.0.1:4317)                           │  │
│  │  番組状態の保持・配信・永続化 (data/state.json)                    │  │
│  │  OBS 制御 / Claude API / FFmpeg ジョブ / ARCHIVE (SQLite)         │  │
│  └────────────────────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────────────┘
```

## 5 システムとコードの対応

| システム | 役割 | 現在のコード | 予定 |
|---|---|---|---|
| ORIGIN LIVE | 対話収録・OBS | `server/obs.ts`（ObsController）, `server/recordings.ts`, `components/LivePanels.tsx`, `components/ObsSetupPanel.tsx`, `server/mock-obs.ts` | 音声の個別トラック管理（PHASE 6） |
| ORIGIN VISUAL | 映像・素材 | `src/visual/*`（CosmosEngine, heroes, AssetLayer, OutputStage, Overlay, GraphicView, looks）, `server/assets.ts`, `server/http-assets.ts`, `screens/LibraryScreen.tsx` | LIVE WORLD（連続カメラパス） |
| ORIGIN DIRECTOR | 演出制御 | `shared/scene.ts`, `shared/graphics.ts`, `shared/director.ts`, `server/director.ts`, `server/library.ts`, `src/lib/{presets,graphicPresets,switcher,libraryApi}.ts`, `components/{DirectorPanels,CommandPalette}.tsx`, `DirectorScreen` | |
| AI INTEGRATION | 会話解析・映像提案 | `shared/ai.ts`（型・JSON Schema・convertAnalysis）, `server/ai.ts`（AiDirector）, `server/ai-prompt.ts`, `components/AiPanel.tsx` | 素材候補の絞り込み（大規模ライブラリ） |
| ORIGIN EDITOR | 編集・書き出し | `shared/edit.ts`（プロジェクト・タイムライン・切り抜き）, `shared/subtitles.ts`, `server/editor.ts`（EditorService・ジョブ・/api/edit）, `server/edit-render.ts`（FFmpeg コマンド生成）, `src/lib/editApi.ts`, `components/editor/*`, `EditorScreen` | NVENC、音声認識・音声合成（PHASE 8） |
| ORIGIN ARCHIVE | 記録・知識 | `shared/archive.ts`（型・貼り付けの読み取り・マップ配置）, `server/archive.ts`（ArchiveStore: node:sqlite・索引・/api/archive・バックアップ）, `src/lib/archiveApi.ts`, `components/archive/*`, `ArchiveScreen` | 全文検索の高速化、EDITOR との直接の紐付け |

## ディレクトリ

```
index.html            操作パネル エントリ
output.html           映像出力 エントリ（OBS ブラウザソース）
shared/               ブラウザ・Node 共通（依存なし）
  scene.ts            SceneCommand スキーマと検証 parseSceneCommand()
  protocol.ts         リレーのメッセージ型
  state.ts            純粋な状態遷移 reduce() / restoreState()
  graphics.ts         図解（キーワード/年表/フロー/比較）の型・検証・行書式
  director.ts         演出モード・提案・CUE・シーンリストの型と正規化
shared/obs.ts         OBS 状態・操作・録画ログの型
server/index.ts       ORIGIN RELAY（ws）
server/obs.ts         OBS WebSocket 制御（接続・録画・シーン・音声・容量・自動構成）
server/recordings.ts  録画ログ（data/recordings.json）
server/mock-obs.ts    obs-websocket v5 模擬サーバー（テスト・デモ）
server/assets.ts      素材ライブラリ（走査・ffprobe・メタデータ・サムネイル・アップロード）
server/http-assets.ts /api/assets（Range 配信・CSRF 対策）
server/director.ts    演出モードと提案キュー（AUTO の安全装置）
server/library.ts     /api/library（シーンリスト・保存図解、rev 競合検出）
server/editor.ts      /api/edit（編集プロジェクト・書き出しジョブ・プロキシ）
server/archive.ts     /api/archive（SQLite data/archive.sqlite、録画・素材・完成動画の索引、バックアップ）
shared/archive.ts     ARCHIVE の型・会話テキストの読み取り・探究マップの配置
server/edit-render.ts FFmpeg の filter graph 生成（映像・音声・字幕・stem）
shared/edit.ts        編集プロジェクトの型・タイムライン・Shorts の切り抜き
shared/subtitles.ts   字幕の分割・SRT / ASS
shared/assets.ts      素材の型・ライセンス・性質・公開可否
ASSETS/               素材フォルダ（中身は Git 管理外）
src/
  App.tsx             シェル（ナビ・ステータス）
  main.tsx            操作パネル起動
  output-main.tsx     映像出力起動
  styles.css          デザイントークン（§5）
  components/ui.tsx   Panel / Button / StatusPill / NotYet など
  lib/
    studioBus.ts      リレー接続 + LOCAL フォールバック
    settings.ts       設定（localStorage、秘密情報は保存しない）
    presets.ts        EPISODE 001 シーンプリセット
    graphicPresets.ts EPISODE 001 組み込み図解
    switcher.ts       DIRECT / CUE 切替（useSwitcher）
    libraryApi.ts     シーンリスト・保存図解の読み書き
    router.ts         ハッシュルーター
  screens/            STUDIO / LIBRARY / DIRECTOR / EDITOR / ARCHIVE / SETTINGS
  visual/
    CosmosEngine.ts   Three.js プロシージャル宇宙（星雲・星・中心光・粒子・グリッド・リング）
    looks.ts          SceneCommand → Look 変換（subject → 3D オブジェクト）
    heroes.ts         3D: 渦巻銀河・惑星・DNA
    AssetLayer.ts     素材（画像・動画）の表示・切替・Ken Burns
    OutputStage.tsx   固定設計サイズでの描画・トランジション（FADE/CROSSFADE/CUT/ZOOM/BLUR）
    Overlay.tsx       テロップ・情報分類バッジ
    GraphicView.tsx   図解レイヤー（出力・プレビュー共通）
scripts/check-env.mjs 制作 PC 環境チェック
tests/                Vitest（スキーマ・状態遷移・リレー結合）
data/                 ローカルデータ（Git 管理外）
```

## データフロー（シーン切替）

1. 操作パネルでシーンを選ぶ → `take(SceneCommand)` をリレーへ送信
2. リレーが `reduce()` で検証・適用、revision を +1、全クライアントへ `state` を配信、`data/state.json` へ保存
3. `output.html` が新しい revision を受信 → シーン部分が変わっていれば `transition` に従い Look を切替、テロップは独立してアニメーション
4. 操作パネル内のプレビューも同じ `output.html`（`role=preview`）を iframe で表示するため、見た目は OBS 出力と一致する

## データフロー（録画）

1. 操作パネル → `{type:'obs', command:{action:'startRecord'}}` → リレー → `ObsController.run()` → OBS `StartRecord`
2. OBS の `RecordStateChanged(STARTED, outputPath)` → `RecordingLog.start()`、全操作パネルへ `ObsStatus` を配信
3. 録画中の `take` / テロップ変更 → `RecordingLog.logScene()`（録画ファイル内の位置で記録）
4. 1 秒ごとに `GetRecordStatus` でタイムコード、10 秒ごとに録画先の空き容量を確認
5. OBS が切断されても録画は OBS 側で継続。再接続時に `reconcile()` で状態を突き合わせる

## 出力のレイヤー構成（下から）

1. CosmosEngine（Three.js: 星雲・星・3D オブジェクト）— 不透明な素材の表示中は描画停止
2. AssetLayer（画像・動画）— `scene.asset_id` があるとき
3. 下部グラデーション（素材表示時、テロップの可読性）
4. ヴェール（FADE / ZOOM トランジション）
5. 図解（GraphicLayer）— シーンと独立。上部〜中央に配置、上部に薄い暗がり
6. テロップ（Overlay）
7. 性質ラベル + クレジット（素材の `nature` で決まる）

素材のあるシーンへの切替は「素材情報の取得 → 読み込み完了 → トランジション開始」の順。読み込み中に次の切替が来たら古い方は破棄する。

## 出力ステージの座標系

出力は**固定の設計サイズ**（既定 1114×1080 = 1920×1080 の右 58%）で描画し、親要素に収まるよう等倍率でスケールする。
OBS ではブラウザソースのサイズを設計サイズと一致させるので 1:1 で描画され、§5-4 の文字サイズ（px）がそのまま有効になる。

## データフロー（演出: CUE と提案）

- **CUE → TAKE**: `cue`（準備）→ 全クライアントへ配信、CUE モニター（`output.html?monitor=cue`）が描画 → `take-cue{id}` で `program`/`graphic` に昇格。id が違えば無視。
- **提案**: `director{propose}` → `Director.propose()` が検証してキューへ → ASSIST は `approve` で、AUTO は猶予・最短間隔を満たしたら `commit()`（人間の操作と同じ経路で保存・録画ログ・配信）。
- **AI 解析（PHASE 5）**: 操作パネル `ai{append|analyze|…}` → `AiDirector`（会話はメモリのみ。「ARCHIVE に保存」を押したときだけ SQLite へ）→ Claude API（構造化出力）→ `convertAnalysis()`（parseSceneCommand / parseGraphic、素材 ID の実在確認、出典必要の強制）→ `switch_now` なら `director.propose(..., 'ai')` → 以降は通常の提案と同じ。状態は `ai` メッセージで操作パネルにだけ配信（出力ページには送らない）。
- **シーンリスト**: `PUT /api/library`（rev 一致時のみ）→ `library-changed` を操作パネルへ配信 → 他のパネルが再読込。

## データフロー（編集・書き出し）

- **編集**: EDITOR は `useEditProject` で手元に即時反映 → 0.8 秒後に `PUT /api/edit/projects/:id`（rev 一致時のみ）→ `edit-changed` を他の操作パネルへ配信。
- **書き出し**: `POST .../export` → `check()`（公開不可・欠損・収録中に ON AIR した素材）→ ジョブキュー（1 本ずつ、OBS 録画中は開始しない）→ `buildRender()` で filter graph を生成 → ffmpeg（`-progress` で進行状況）→ ffprobe で検証 → `edit-jobs` で配信。出力は `EXPORTS/<名前>_<日時>[_DRAFT]/`。
- **プレビュー**: `/api/edit/recordings/:id/media`（Range 配信、MKV は `data/proxies/` の変換版）。

## データフロー（ARCHIVE）

- **人が書くデータ**: ARCHIVE 画面 → `/api/archive/*`（X-Origin-Studio 必須）→ `ArchiveStore`（SQLite）→ `archive-changed` を操作パネルへ配信 → 各画面が読み直す。
- **会話の保存**: 貼り付け（`POST /sessions/:id/conversations`）、または STUDIO の会話パネル `ai{archive}` → `AiDirector` → リレーが会話・解析結果をセッション・マップ・発見に書く（同じ発言は ext_id で重複させない）。
- **索引**: 録画ログ・素材・書き出しの変更 → `scheduleSync()`（0.8 秒まとめ）→ recording / scene / asset / video を更新（セッションの紐付けは保持）。
- **保護**: 起動時に 1 日 1 回 `VACUUM INTO data/backups/archive-YYYYMMDD.sqlite`（14 世代）。ARCHIVE が開けなくてもリレーは起動する。

## 将来の拡張ポイント
- **LIVE WORLD (§18-1)**: `CosmosEngine` のカメラ・Look 補間を「世界の中を移動する」連続カメラパスへ拡張。
