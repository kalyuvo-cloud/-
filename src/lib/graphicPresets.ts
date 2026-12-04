import type { GraphicSpec } from '../../shared/graphics.ts'

/**
 * 組み込み図解 — EPISODE 001「何もないところから、すべては始まったのか？」
 *
 * 年代・数値は標準的な推定値（ΛCDM / Planck 2018 など）。収録で使う場合は出典を確認すること（§11）。
 * 分類の付け方:
 *   VERIFIED  観測・測定で直接確かめられているもの
 *   THEORY    観測と整合する確立した理論・推定（年代の推定を含む）
 *   HYPOTHESIS 有力だが確定していないもの
 *   UNKNOWN   正体や仕組みが未解明のもの
 */
export interface GraphicPreset {
  id: string
  label: string
  graphic: GraphicSpec
}

const g = (x: Omit<GraphicSpec, 'items' | 'columns'> & Partial<Pick<GraphicSpec, 'items' | 'columns'>>): GraphicSpec => ({
  items: [],
  columns: [],
  ...x,
})

export const BUILTIN_GRAPHICS: GraphicPreset[] = [
  {
    id: 'ep001_timeline',
    label: '年表: 宇宙と生命',
    graphic: g({
      kind: 'TIMELINE',
      title: '宇宙と生命の年表',
      source: 'Planck 2018 ほか（年代は標準的な推定値）',
      items: [
        { text: '約138億年前', detail: 'ビッグバン', knowledge: 'THEORY' },
        { text: '約38万年後', detail: '宇宙の晴れ上がり（宇宙背景放射）', knowledge: 'VERIFIED' },
        { text: '約1〜2億年後', detail: '最初の星が生まれる', knowledge: 'THEORY' },
        { text: '約46億年前', detail: '太陽系の誕生', knowledge: 'VERIFIED' },
        { text: '約40〜35億年前', detail: '最古の生命の痕跡', knowledge: 'HYPOTHESIS' },
        { text: '約30万年前', detail: 'ホモ・サピエンス', knowledge: 'VERIFIED' },
      ],
    }),
  },
  {
    id: 'ep001_matter',
    label: 'フロー: 物質の階層',
    graphic: g({
      kind: 'FLOW',
      title: '小さなものから、生命へ',
      items: [
        { text: '素粒子', detail: 'クォーク・電子など', knowledge: 'VERIFIED' },
        { text: '原子核', detail: '陽子と中性子', knowledge: 'VERIFIED' },
        { text: '原子', detail: '原子核と電子', knowledge: 'VERIFIED' },
        { text: '分子', detail: '原子が結びつく', knowledge: 'VERIFIED' },
        { text: '細胞', detail: '生命の基本単位', knowledge: 'VERIFIED' },
        { text: '生命', detail: 'どこからが「生命」かの境界は定まっていない', knowledge: 'UNKNOWN' },
      ],
    }),
  },
  {
    id: 'ep001_elements',
    label: 'フロー: 元素の起源',
    graphic: g({
      kind: 'FLOW',
      title: '私たちの体は、星から来たのか',
      items: [
        { text: 'ビッグバン元素合成', detail: '水素・ヘリウム', knowledge: 'THEORY' },
        { text: '恒星の核融合', detail: '炭素・酸素・鉄まで', knowledge: 'VERIFIED' },
        { text: '超新星・中性子星の合体', detail: '金などの重い元素', knowledge: 'THEORY' },
        { text: '惑星と生命の材料へ', detail: '体をつくる元素の多くは星の中で生まれた', knowledge: 'THEORY' },
      ],
    }),
  },
  {
    id: 'ep001_compare',
    label: '比較: 科学・哲学・未解明',
    graphic: g({
      kind: 'COMPARE',
      title: '何が分かっていて、何が分からないのか',
      columns: [
        { heading: '科学', knowledge: 'VERIFIED', rows: ['観測・実験で確かめる', '反証できる形で述べる', '新しい証拠で更新される'] },
        { heading: '哲学', knowledge: 'PHILOSOPHY', rows: ['意味や価値を問う', '概念を明確にする', '論証によって検討する'] },
        { heading: '未解明', knowledge: 'UNKNOWN', rows: ['暗黒物質の正体', '生命の起源', '意識の仕組み'] },
      ],
    }),
  },
  {
    id: 'ep001_keywords',
    label: 'キーワード: 起源',
    graphic: g({
      kind: 'KEYWORDS',
      title: '起源をめぐるキーワード',
      items: [
        { text: 'ビッグバン', knowledge: 'THEORY' },
        { text: '宇宙背景放射', knowledge: 'VERIFIED' },
        { text: 'インフレーション', knowledge: 'HYPOTHESIS' },
        { text: '暗黒物質', detail: '存在は重力の効果から推定', knowledge: 'UNKNOWN' },
        { text: '暗黒エネルギー', detail: '加速膨張を説明するための仮定', knowledge: 'UNKNOWN' },
        { text: '量子ゆらぎ', knowledge: 'THEORY' },
      ],
    }),
  },
  {
    id: 'ep001_questions',
    label: 'キーワード: 問い',
    graphic: g({
      kind: 'KEYWORDS',
      title: 'この回の問い',
      knowledge: 'PHILOSOPHY',
      items: [{ text: '「無」とは何か' }, { text: '時間に始まりはあるか' }, { text: 'なぜ、何もないのではなく何かがあるのか' }],
    }),
  },
]
