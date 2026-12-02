# CHANGELOG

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
