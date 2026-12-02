---
name: 3d
description: ブラウザで動く3D空間・3Dモデル・シェーダー表現を制作する手順。Three.js / React Three Fiber / GLSL / WebGPU(TSL) / Blender連携。
argument-hint: <3D体験のアイデア>
---
# /3d

依頼: $ARGUMENTS

## 選定
- UIと3Dが密結合のReactアプリ → React Three Fiber + drei
- 単一の没入体験・最大性能 → 素の Three.js（Vite）
- 大量パーティクル/計算シェーダー → `three/webgpu` + TSL（WebGL2 フォールバックを必ず確認）
- 複雑な有機形状・キャラクター → Blender で作成 → glTF（Blender MCP は信頼性確認後に導入）

## 品質チェックリスト
- [ ] ACES/AgX トーンマッピング、sRGB 出力、環境光（RoomEnvironment/HDRI）
- [ ] 影 or AO（ベイク優先）、フォグで奥行き
- [ ] ポストエフェクトは最小（Bloom/色収差/ビネット/グレイン）で、DNAに沿うものだけ
- [ ] カメラ: ダンピング、操作範囲の制限、初回の「導入カメラワーク」
- [ ] `renderer.setPixelRatio(Math.min(devicePixelRatio, 2))`、画面外/タブ非表示で停止
- [ ] 読み込み中の演出、WebGL非対応時のフォールバック
- [ ] visual-eval の FPS 推定値と drawcalls を README に記録
