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
│  │  将来: Claude API プロキシ / SQLite / FFmpeg ジョブ / OBS 制御      │  │
│  └────────────────────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────────────┘
```

## 5 システムとコードの対応

| システム | 役割 | 現在のコード | 予定 |
|---|---|---|---|
| ORIGIN LIVE | 対話収録・OBS | `server/obs.ts`（ObsController）, `server/recordings.ts`, `components/LivePanels.tsx`, `components/ObsSetupPanel.tsx`, `server/mock-obs.ts` | 音声の個別トラック管理（PHASE 6） |
| ORIGIN VISUAL | 映像・素材 | `src/visual/*`（CosmosEngine, heroes, AssetLayer, OutputStage, Overlay, looks）, `server/assets.ts`, `server/http-assets.ts`, `screens/LibraryScreen.tsx` | 年表・図解レイヤー（PHASE 4） |
| ORIGIN DIRECTOR | 演出制御 | `shared/scene.ts`, `src/lib/presets.ts`, `DirectorScreen` | PHASE 4–5: キーワード/年表/図解、Claude API 提案 |
| ORIGIN EDITOR | 編集・書き出し | `EditorScreen`（プレースホルダ） | PHASE 6: FFmpeg ジョブ（サーバー側） |
| ORIGIN ARCHIVE | 記録 | `ArchiveScreen`（プレースホルダ） | PHASE 7: SQLite（§10-3 のスキーマ） |

## ディレクトリ

```
index.html            操作パネル エントリ
output.html           映像出力 エントリ（OBS ブラウザソース）
shared/               ブラウザ・Node 共通（依存なし）
  scene.ts            SceneCommand スキーマと検証 parseSceneCommand()
  protocol.ts         リレーのメッセージ型
  state.ts            純粋な状態遷移 reduce()
shared/obs.ts         OBS 状態・操作・録画ログの型
server/index.ts       ORIGIN RELAY（ws）
server/obs.ts         OBS WebSocket 制御（接続・録画・シーン・音声・容量・自動構成）
server/recordings.ts  録画ログ（data/recordings.json）
server/mock-obs.ts    obs-websocket v5 模擬サーバー（テスト・デモ）
server/assets.ts      素材ライブラリ（走査・ffprobe・メタデータ・サムネイル・アップロード）
server/http-assets.ts /api/assets（Range 配信・CSRF 対策）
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
    router.ts         ハッシュルーター
  screens/            STUDIO / LIBRARY / DIRECTOR / EDITOR / ARCHIVE / SETTINGS
  visual/
    CosmosEngine.ts   Three.js プロシージャル宇宙（星雲・星・中心光・粒子・グリッド・リング）
    looks.ts          SceneCommand → Look 変換（subject → 3D オブジェクト）
    heroes.ts         3D: 渦巻銀河・惑星・DNA
    AssetLayer.ts     素材（画像・動画）の表示・切替・Ken Burns
    OutputStage.tsx   固定設計サイズでの描画・トランジション（FADE/CROSSFADE/CUT/ZOOM/BLUR）
    Overlay.tsx       テロップ・情報分類バッジ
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
5. テロップ（Overlay）
6. 性質ラベル + クレジット（素材の `nature` で決まる）

素材のあるシーンへの切替は「素材情報の取得 → 読み込み完了 → トランジション開始」の順。読み込み中に次の切替が来たら古い方は破棄する。

## 出力ステージの座標系

出力は**固定の設計サイズ**（既定 1114×1080 = 1920×1080 の右 58%）で描画し、親要素に収まるよう等倍率でスケールする。
OBS ではブラウザソースのサイズを設計サイズと一致させるので 1:1 で描画され、§5-4 の文字サイズ（px）がそのまま有効になる。

## 将来の拡張ポイント
- **AI 提案**: Claude API はリレー（サーバー）側から呼ぶ。出力 JSON は `parseSceneCommand()` で検証し、ASSIST モードでは「提案キュー」に積んで人間が承認したものだけ `take`。
- **LIVE WORLD (§18-1)**: `CosmosEngine` のカメラ・Look 補間を「世界の中を移動する」連続カメラパスへ拡張。
