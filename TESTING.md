# TESTING

## 自動テスト（`npm test`）

| ファイル | 内容 | 対応する §22 |
|---|---|---|
| `tests/scene.test.ts` | 仕様例 JSON の受理、```json フェンス、不正 JSON、scene 欠如、不明 enum のフォールバック、duration/subject の正規化、情報分類の検証、reduce の状態遷移 | AI TEST（不正な JSON / 情報分類） |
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

## 手動チェックリスト（Windows 実機）
- [ ] `npm run check-env` がすべて ✔ / 想定どおりの ▲
- [ ] OBS ブラウザソース 1114×1080 で `output.html` が 1:1・30fps で表示される
- [ ] 操作パネルで切替 → OBS 側の映像が 1 秒以内に変化
- [ ] リレーを停止 → 操作パネルは「ローカル」表示で操作継続、再起動で自動再接続
- [ ] OBS のブラウザソースを「更新」しても直前のシーンとテロップが復元される
- [ ] 1 時間連続表示でメモリ使用量が増え続けない（タスクマネージャ / OBS 統計）
