# THE ORIGIN STUDIO

**HUMAN × AI × UNIVERSE × VISUAL STORYTELLING**

人間と AI が対話しながら「この世界はどこから来たのか」を探究し、その過程を映画のような映像作品として記録する制作システム。

- 左 42%: **Claude 公式 Web 画面**（OBS でキャプチャ。独自チャット UI では置き換えない）
- 右 58%: **ORIGIN VISUAL**（会話に合わせて変化する映像）
- 両方を OBS で同時収録し、ドキュメンタリー **THE ORIGIN** を制作する

> 現在の状態: **PHASE 5 (AI INTEGRATION) 実装完了** — 実際の Claude API キーでの確認と、PHASE 2〜4 の Windows 実機での OBS 検証待ち。詳細は [ROADMAP.md](ROADMAP.md) / [FEATURES.md](FEATURES.md)。

---

## 必要なもの（Windows 11）

| ツール | 用途 | 入手 |
|---|---|---|
| Node.js **22.18 以上**（LTS 推奨） | アプリ本体・ローカルリレー | `winget install OpenJS.NodeJS.LTS` |
| OBS Studio 30 以上 | 画面キャプチャ・録画（PHASE 2 で自動制御） | `winget install OBSProject.OBSStudio` |
| FFmpeg | 動画書き出し（PHASE 6） | `winget install Gyan.FFmpeg` |
| Chrome / Edge | Claude 公式画面・操作パネル | — |

環境チェック（読み取りのみ・何も変更しません）:

```powershell
npm run check-env
```

## 起動

```powershell
npm install
npm run dev
```

- 操作パネル: http://127.0.0.1:5173/
- 映像出力（OBS ブラウザソース用）: http://127.0.0.1:5173/output.html
- ローカルリレー: ws://127.0.0.1:4317/relay（`npm run dev` で同時起動）

本番相当で動かす場合は `npm run build && npm start`（出力 URL は http://127.0.0.1:4173/output.html）。

## OBS との接続（初回のみ）

1. OBS → ツール → **WebSocket サーバー設定** →「WebSocket サーバーを有効にする」。ポート 4455、パスワードを控える
2. プロジェクト直下で `.env.example` を `.env` にコピーし、`OBS_WS_PASSWORD=` にパスワードを記入
3. `npm run dev` を再起動 → 画面右上の **OBS** が「接続中」になる
4. **SETTINGS → 「OBS シーンを自動構成」** を押すと、OBS に「ORIGIN STUDIO」シーン（Claude 用ウィンドウキャプチャ＋映像ブラウザソース）が作られます。
   その後 OBS で「Claude 公式画面」ソースのプロパティを開き、Claude を表示しているブラウザウィンドウを選択してください。

> OBS がなくても試せます: `npm run dev:mock`（OBS WebSocket の模擬サーバー付き。録画ファイルは作られません）

## OBS の手動設定（1920×1080）

自動構成を使わない場合:

1. 設定 → 映像: 基本解像度・出力解像度を **1920×1080**、FPS **30**
2. ソース「ブラウザ」: URL `http://127.0.0.1:5173/output.html`、幅 **1114**、高さ **1080**、位置 **X=806, Y=0**
3. ソース「ウィンドウキャプチャ」: Claude を開いたブラウザ。クロップして幅 **806** に収め、**X=0, Y=0**
   - 黒画面になる場合: キャプチャ方法を「Windows 10 (1903以降)」に変更 / ブラウザのハードウェアアクセラレーションを無効化 / 画面キャプチャ＋クロップで代替
4. 操作パネル（http://127.0.0.1:5173/）は OBS に取り込まない → 録画に映り込まない

アプリ内の **SETTINGS** 画面にも、現在の分割比率に合わせた数値が表示されます。

## 使い方

- **STUDIO**: 録画 開始/一時停止/再開/停止（タイムコード・空き容量表示）、OBS シーン切替、ソース表示切替、音声メーターとミュート。シーンボタン（または `1`〜`0`, `Q`, `W` キー）で映像を即時切替。EPISODE 001 と GENERAL（銀河・地球・DNA などの 3D）の 2 グループ。`H` でテロップ表示切替。テロップ編集・情報分類（VERIFIED / THEORY / …）の表示。
- **VISUAL LIBRARY**: `ASSETS/` の画像・動画を検索・プレビュー。ドラッグ＆ドロップで追加。タイトル・タグ・出典・クレジット・ライセンス・商用利用・**素材の性質**（観測データ / 実写 / シミュレーション / CG / AI生成）を記録し、「映像に表示」でワンクリックで ON AIR。権利が未確認の素材は「公開不可」と表示（詳しくは [ASSETS/README.md](ASSETS/README.md)）
  - **DIRECT / CUE → TAKE**: DIRECT はクリックで即 ON AIR。CUE はクリックで「次の映像」に準備し、CUE モニターで確認して `Enter`（TAKE）で ON AIR、`Esc` で取り消し。
  - **図解**: キーワード / 年表 / フロー図 / 比較表を、背景映像はそのままで重ねて表示（`G` で消す）。各項目に情報分類（確認された事実 / 科学的理論 / 仮説 / 未解明 …）を併記。年表は等間隔表示である旨を自動で注記。
  - **演出モード**: MANUAL / ASSIST（提案を承認したものだけ ON AIR）/ AUTO（カウントダウン後に自動、いつでも停止）。
  - **CONVERSATION ・ API 解析**: 公式画面からコピーした発言やメモを貼り付けると、Claude API（公式画面とは別系統）が会話のテーマ・キーワード・概念を解析し、切り替えどきなら映像・テロップ・図解を提案キューに出します。`Ctrl+Enter` で追加して解析。自動解析は既定 OFF。会話テキストは自動では保存しません（「ARCHIVE に保存」を押したときだけ、このパソコンの ARCHIVE に保存）。
  - **シーンリスト**: 自分で作った収録用のリストを 1〜0 キーで呼び出し。「現在の映像をこのリストに追加」で素材・図解ごと登録。
- **クイック検索（`Ctrl+K`、どの画面からでも）**: シーン・リスト項目・図解・素材を検索してすぐ出す。入力した語をそのままキーワード図解として表示することもできる。
- **DIRECTOR**: 図解エディタ（行ベースの書式 + プレビュー + 保存）、シーンリストの編集（名前変更・並べ替え・複製・削除・進行メモ）、提案テスト、映像制御 JSON（§8-4）コンソール。
- **EDITOR**: 収録を選んで「この収録を編集」→ タイムラインで不要部分を切る（`S` 分割・`I`/`O` 前後を切る・`Delete`）、字幕はテキストを貼り付けて自動分割（`T` で 1 枚追加）、BGM・効果音を追加 →「書き出し」。YouTube（1920×1080）/ Shorts（1080×1920）、30fps、H.264 の MP4 を `EXPORTS/` に作ります（FFmpeg が必要）。Premiere / After Effects 用に字幕なし版・音声 stem・SRT も保存できます。公開不可の素材があると本番の書き出しはできません（確認用の DRAFT は可）。アップロードは自動では行いません。OBS の MKV 録画は「プレビュー用に変換」してからプレビューできます。
- **ARCHIVE**: 過去の探究と制作履歴（`data/archive.sqlite`、このパソコンの中だけ）。**プロジェクト**（エピソードごと）、**会話履歴**（セッションごとに、公式画面からコピーした会話を貼り付け。発見・主張に情報分類と出典を記録）、**動画一覧**（完成動画と録画・シーンログ。録画をセッションに紐付け）、**探究マップ**（テーマのつながり。STUDIO で解析した会話を保存するとテーマ・キーワードが加わる）、**出典一覧**（出典の確認待ちの主張も表示）、横断検索。起動時に 1 日 1 回 `data/backups/` に自動バックアップ。
- **SETTINGS**: 出力解像度・左右比率・OBS 接続状態・OBS シーン自動構成。

### 録画データの保護
- 録画ファイルは OBS が書き込みます。アプリやリレーが落ちても OBS の録画は止まりません。
- 録画先の空き容量が `ORIGIN_DISK_CRITICAL_GB` 未満だと録画開始をブロック、`ORIGIN_DISK_AUTOSTOP_GB` 未満になると録画を自動停止してファイルを確定させます。
- OBS の録画形式は **MKV** または **ハイブリッド MP4**（OBS 30.2+）を推奨。通常の MP4 は異常終了時にファイル全体が壊れることがあります。

## スクリプト

| コマンド | 内容 |
|---|---|
| `npm run dev` | リレー + Vite 開発サーバー |
| `npm run dev:mock` | 上記 + OBS 模擬サーバー（OBS なしで動作確認） |
| `npm run build` | 型チェック + 本番ビルド |
| `npm start` | リレー + ビルド済みアプリ |
| `npm test` | ユニット / 結合テスト（Vitest） |
| `npm run typecheck` / `npm run lint` | 型チェック / Lint |
| `npm run check-env` | 制作 PC の環境チェック |

## ドキュメント

[CLAUDE.md](CLAUDE.md)（開発ルール）・[ARCHITECTURE.md](ARCHITECTURE.md)・[ROADMAP.md](ROADMAP.md)・[FEATURES.md](FEATURES.md)・[DECISIONS.md](DECISIONS.md)・[TESTING.md](TESTING.md)・[CHANGELOG.md](CHANGELOG.md)
