# ASSETS — 映像素材ライブラリ（§7-3）

ここに映像素材（画像・動画）を置きます。**素材ファイルは Git に含めません**（容量とライセンスのため）。

```
ASSETS/
  UNIVERSE/  GALAXY NEBULA STARS PLANETS BLACK_HOLE COSMIC_EVENTS
  EARTH/     OCEAN MOUNTAINS ATMOSPHERE GEOLOGY CLIMATE
  LIFE/      DNA CELLS MICROORGANISMS PLANTS ANIMALS EVOLUTION
  HUMAN/     BRAIN CONSCIOUSNESS CIVILIZATION CULTURE HISTORY
  ABSTRACT/  SCIENCE/  HISTORY/  DATA/
  AUDIO/     BGM SFX AMBIENCE VOICE      ← 編集（EDITOR）用の音声素材
```

フォルダは `npm run dev` の初回起動時に自動で作成されます。

- 対応形式: 画像 `jpg png webp avif` ／ 動画 `mp4 webm mov m4v` ／ 音声 `mp3 wav m4a aac ogg flac`（`AUDIO/` に置く。映像には出さず EDITOR で使う）（OBS で確実に再生するには **H.264 の MP4** を推奨）
- 追加方法: このフォルダにコピーして VISUAL LIBRARY の「再読み込み」、または画面の「素材を追加」から
- メタデータ（タイトル・タグ・出典・ライセンス・素材の性質）は VISUAL LIBRARY で編集すると
  `<ファイル名>.meta.json` として素材の隣に保存されます。フォルダごと移動・バックアップしても失われません

## 権利と表示のルール
- **ライセンスと商用利用条件が確認できない素材は「公開不可」** と表示されます。公開動画には使わないでください
- 「素材の性質」を必ず設定してください。出力映像の右下ラベルがこれで決まります
  - 観測データ（例: 望遠鏡の画像）／実写映像／科学的シミュレーション／CG表現／AI生成
  - 未設定の素材は「イメージ映像」と表示され、観測データとして扱われることはありません（§11）
- 出典（機関名・URL）とクレジット表記を記入すると、映像にクレジットが表示されます
