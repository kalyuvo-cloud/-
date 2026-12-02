---
name: cinematic
description: 映画のオープニング・タイトルシーケンス・モーショングラフィックス・短編映像を制作する手順。Remotion（コードで映像）、ブラウザ実時間レンダ、After Effects/Premiere連携の使い分け。
argument-hint: <映像のアイデア・尺>
---
# /cinematic

依頼: $ARGUMENTS

## 工程
1. **ログライン**（1文）と**感情曲線**（秒ごとの緊張度）を書く。
2. **絵コンテ表**: ショット#、尺、カメラ（焦点距離・動き）、被写体、光、音、トランジション。
3. **ツール選定**:
   - タイポ・グラフィック・データ・3D(Three.js)中心、反復修正が多い → **Remotion**（React→MP4、決定的レンダ）。`templates/` にない場合は `npx create-video@latest`。ライセンス: 個人/小規模は無料、企業は要確認。
   - 実写素材・カラーグレーディング・複雑な合成 → **After Effects / Premiere Pro**（ユーザーPC）。スクリプト自動化は adobe-bridge スキル参照。
   - 生成AI映像素材 → 有料API。費用見積りを出して確認を取る。
4. **音**: 映像は音から設計する。BPM を決めてカットを拍に合わせる。音源は `assets/registry.json` でライセンス確認済みのもののみ。
5. **レンダ**: 1080p/24fps を既定（シネマ感）。H.264 + AAC。`ffmpeg` でサムネイル（コンタクトシート）を作り visual-critic に渡す:
   `ffmpeg -i out.mp4 -vf "fps=1,scale=480:-1,tile=4x3" -frames:v 1 contact.png`
