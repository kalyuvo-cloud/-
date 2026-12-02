---
name: research
description: 指定分野の優れた作品・技術・制作手法を調査し、構造化してナレッジベースに保存する。技術調査ではA/B/C/Dの導入判断も行う。
argument-hint: <分野やテーマ> [--tech]
---
# /research

テーマ: $ARGUMENTS

- **作品調査**: `design-researcher` を起動。最低5件、異なる出典（Awwwards/FWA/CSSDA/映画タイトル/ゲームUI/建築など）から。各件を `intelligence/visual-knowledge/entries/` に保存し `node tools/kb.mjs validate`。最後に「横断して見えた原理」を `intelligence/design-research/<YYYY-MM-DD>-<slug>.md` にまとめる。
- **技術調査**（`--tech` または技術名が含まれる場合）: 公式ドキュメント・リリースノート・GitHub（最終コミット・Issue・ライセンス）を確認。`intelligence/technical-research/radar.md` に A（すぐ導入）/ B（候補）/ C（実験）/ D（不要）で追記。判断理由と調査日を必ず書く。
- 画像や動画のファイルはリポジトリに保存しない。URLと分析のみ。
