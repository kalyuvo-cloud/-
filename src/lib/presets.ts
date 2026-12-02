import type { SceneCommand } from '../../shared/scene.ts'

/**
 * シーンプリセット — EPISODE 001「何もないところから、すべては始まったのか？」(§26)
 * ワンクリックで ON AIR できる映像の雛形。Phase 3 で素材ライブラリと結び付ける。
 *
 * 注意: subtitle の数値は広く受け入れられている標準宇宙論 (ΛCDM) の値。
 * 収録時は出典（例: Planck 2018 results）を SOURCE として登録すること（§11）。
 */
export interface ScenePreset {
  id: string
  label: string
  hint: string
  command: SceneCommand
}

const base = (p: {
  subject: string
  mode?: SceneCommand['scene']['mode']
  category?: SceneCommand['scene']['category']
  transition?: SceneCommand['scene']['transition']
  title?: string
  subtitle?: string
  knowledge?: SceneCommand['overlay']['knowledge']
  camera?: SceneCommand['visual']['camera']
  lighting?: SceneCommand['visual']['lighting']
  particles?: boolean
  source?: boolean
}): SceneCommand => ({
  scene: {
    category: p.category ?? 'UNIVERSE',
    mode: p.mode ?? 'CINEMATIC',
    subject: p.subject,
    transition: p.transition ?? 'FADE',
    duration: 12,
  },
  overlay: {
    title: p.title ?? '',
    subtitle: p.subtitle ?? '',
    visible: Boolean(p.title),
    ...(p.knowledge ? { knowledge: p.knowledge } : {}),
  },
  visual: { camera: p.camera ?? 'DRIFT', particles: p.particles ?? true, lighting: p.lighting ?? 'DARK_COSMIC' },
  source_required: p.source ?? false,
})

export const EPISODE_001_PRESETS: ScenePreset[] = [
  {
    id: 'opening',
    label: 'OPENING',
    hint: 'シリーズタイトル',
    command: base({ subject: 'IDLE_COSMOS', title: 'THE ORIGIN', subtitle: 'この世界は、どこから来て、どこへ向かうのか。', camera: 'SLOW_ZOOM_IN', transition: 'FADE' }),
  },
  {
    id: 'ep1-title',
    label: 'EPISODE 001',
    hint: 'エピソードタイトル',
    command: base({ subject: 'VOID', mode: 'PHILOSOPHY', category: 'ABSTRACT', title: '何もないところから、すべては始まったのか？', subtitle: 'EPISODE 001', camera: 'STATIC', lighting: 'MONOCHROME' }),
  },
  {
    id: 'void',
    label: '無とは何か',
    hint: '哲学的な「無」',
    command: base({ subject: 'VOID', mode: 'PHILOSOPHY', category: 'ABSTRACT', title: '「無」とは何か', knowledge: 'PHILOSOPHY', camera: 'STATIC', lighting: 'MONOCHROME', transition: 'CROSSFADE' }),
  },
  {
    id: 'quantum-vacuum',
    label: '量子真空',
    hint: '物理学の「真空」は空っぽではない',
    command: base({ subject: 'QUANTUM_VACUUM', mode: 'SCIENCE', category: 'SCIENCE', title: '量子真空', subtitle: '物理学の「真空」は、完全な空っぽではない', knowledge: 'THEORY', camera: 'DRIFT', lighting: 'NEBULA_BLUE', transition: 'BLUR', source: true }),
  },
  {
    id: 'big-bang',
    label: 'ビッグバン',
    hint: '宇宙の始まり',
    command: base({ subject: 'BIG_BANG', title: '宇宙の誕生', subtitle: '約138億年前', knowledge: 'THEORY', camera: 'SLOW_ZOOM_OUT', lighting: 'WARM_GOLD', transition: 'ZOOM', source: true }),
  },
  {
    id: 'inflation',
    label: 'インフレーション',
    hint: '誕生直後の急膨張',
    command: base({ subject: 'INFLATION', mode: 'SCIENCE', title: 'インフレーション理論', subtitle: '誕生直後、宇宙は急激に膨張したと考えられている', knowledge: 'HYPOTHESIS', camera: 'SLOW_ZOOM_OUT', lighting: 'NEBULA_BLUE', transition: 'CROSSFADE', source: true }),
  },
  {
    id: 'early-universe',
    label: '初期宇宙',
    hint: '晴れ上がり・宇宙背景放射',
    command: base({ subject: 'EARLY_UNIVERSE', title: '宇宙の晴れ上がり', subtitle: '誕生から約38万年後', knowledge: 'VERIFIED', camera: 'DRIFT', lighting: 'DAWN', transition: 'CROSSFADE', source: true }),
  },
  {
    id: 'time',
    label: '時間の始まり',
    hint: '時間はいつ生まれたのか',
    command: base({ subject: 'TIME', mode: 'PHILOSOPHY', category: 'ABSTRACT', title: '時間は、いつ生まれたのか', knowledge: 'UNKNOWN', camera: 'SLOW_ZOOM_IN', lighting: 'WARM_GOLD', transition: 'FADE' }),
  },
  {
    id: 'spacetime',
    label: '時空',
    hint: '相対性理論・時空の構造',
    command: base({ subject: 'SPACETIME', mode: 'SCIENCE', category: 'SCIENCE', title: '時空', subtitle: '時間と空間はひとつの構造として結びついている', knowledge: 'THEORY', camera: 'ORBIT', lighting: 'NEBULA_BLUE', transition: 'CROSSFADE', source: true }),
  },
  {
    id: 'first-stars',
    label: '最初の星',
    hint: '宇宙の夜明け',
    command: base({ subject: 'FIRST_STARS', title: '最初の星々', subtitle: '誕生から数億年後', knowledge: 'THEORY', camera: 'SLOW_ZOOM_IN', lighting: 'DARK_COSMIC', transition: 'CROSSFADE', source: true }),
  },
  {
    id: 'open-question',
    label: 'まだ分からないこと',
    hint: '未解明の問い',
    command: base({ subject: 'OPEN_QUESTION', mode: 'PHILOSOPHY', category: 'ABSTRACT', title: 'ビッグバンの「前」には何があったのか', knowledge: 'UNKNOWN', camera: 'DRIFT', lighting: 'DARK_COSMIC', transition: 'FADE' }),
  },
  {
    id: 'clean',
    label: 'CLEAN',
    hint: 'テロップなしの宇宙',
    command: base({ subject: 'IDLE_COSMOS', camera: 'DRIFT', transition: 'CROSSFADE' }),
  },
]
