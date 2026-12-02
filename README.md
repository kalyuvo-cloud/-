# THE ORIGIN STUDIO

**HUMAN × AI × UNIVERSE × VISUAL STORYTELLING**

人間と AI が対話しながら「この世界はどこから来たのか」を探究し、その過程を映画のような映像作品として記録する制作システム。

- 左 42%: **Claude 公式 Web 画面**（OBS でキャプチャ。独自チャット UI では置き換えない）
- 右 58%: **ORIGIN VISUAL**（会話に合わせて変化する映像）
- 両方を OBS で同時収録し、ドキュメンタリー **THE ORIGIN** を制作する

> 現在の状態: **PHASE 1 (FOUNDATION) 完了**。詳細は [ROADMAP.md](ROADMAP.md) / [FEATURES.md](FEATURES.md)。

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

## OBS の設定（1920×1080）

1. 設定 → 映像: 基本解像度・出力解像度を **1920×1080**、FPS **30**
2. ソース「ブラウザ」: URL `http://127.0.0.1:5173/output.html`、幅 **1114**、高さ **1080**、位置 **X=806, Y=0**
3. ソース「ウィンドウキャプチャ」: Claude を開いたブラウザ。クロップして幅 **806** に収め、**X=0, Y=0**
   - 黒画面になる場合: キャプチャ方法を「Windows 10 (1903以降)」に変更 / ブラウザのハードウェアアクセラレーションを無効化 / 画面キャプチャ＋クロップで代替
4. 操作パネル（http://127.0.0.1:5173/）は OBS に取り込まない → 録画に映り込まない

アプリ内の **SETTINGS** 画面にも、現在の分割比率に合わせた数値が表示されます。

## 使い方（PHASE 1 時点）

- **STUDIO**: シーンボタン（または `1`〜`0`, `Q`, `W` キー）で映像を即時切替。`H` でテロップ表示切替。テロップ編集・情報分類（VERIFIED / THEORY / …）の表示。
- **DIRECTOR**: 映像制御 JSON（§8-4）を直接入力・検証して ON AIR。
- **SETTINGS**: 出力解像度・左右比率・接続先。

## スクリプト

| コマンド | 内容 |
|---|---|
| `npm run dev` | リレー + Vite 開発サーバー |
| `npm run build` | 型チェック + 本番ビルド |
| `npm start` | リレー + ビルド済みアプリ |
| `npm test` | ユニット / 結合テスト（Vitest） |
| `npm run typecheck` / `npm run lint` | 型チェック / Lint |
| `npm run check-env` | 制作 PC の環境チェック |

## ドキュメント

[CLAUDE.md](CLAUDE.md)（開発ルール）・[ARCHITECTURE.md](ARCHITECTURE.md)・[ROADMAP.md](ROADMAP.md)・[FEATURES.md](FEATURES.md)・[DECISIONS.md](DECISIONS.md)・[TESTING.md](TESTING.md)・[CHANGELOG.md](CHANGELOG.md)
