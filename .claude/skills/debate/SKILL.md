---
name: debate
description: 重要な制作判断で、複数の専門エージェントが異なる視点から並列に意見を出し、比較して最適案を決めるマルチエージェント討議。
argument-hint: <論点・案>
---
# /debate

論点: $ARGUMENTS

1. 論点の重要度に応じて参加者を選ぶ（3〜6名）。既定: creative-director, art-director, ui-ux-designer, technical-director, performance-agent, visual-critic。
2. 各エージェントを**並列**に起動し、同じ資料（DNA・案・スクショ）を渡して「賛成点 / 懸念 / 代替案 / 譲れない条件」を200字以内で答えさせる。
3. 意見を表にまとめ、対立点を明示。
4. 決定ルール: 譲れない条件（アクセシビリティ、性能予算、DNA禁止事項）を満たす案の中で、Originality と Visual Quality の期待値が最大の案。
5. 決定と却下理由を DNA の「Decision Log」に追記。
