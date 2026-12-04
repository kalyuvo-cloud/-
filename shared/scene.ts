/**
 * THE ORIGIN STUDIO — Scene control schema (MASTER SPEC §8-4)
 *
 * ORIGIN DIRECTOR (人間 / AI) → ORIGIN VISUAL へ渡す映像制御データ。
 * AI が生成した JSON は必ず parseSceneCommand() を通してから使う（§22 AI TEST: 不正なJSON）。
 * このファイルはブラウザ・Node 双方から import されるため、依存ライブラリを持たない。
 */

export const VISUAL_MODES = ['CINEMATIC', 'SCIENCE', 'PHILOSOPHY', 'NATURE', 'HISTORY', 'DATA'] as const
export type VisualMode = (typeof VISUAL_MODES)[number]

export const CATEGORIES = ['UNIVERSE', 'EARTH', 'LIFE', 'HUMAN', 'ABSTRACT', 'SCIENCE', 'HISTORY', 'DATA'] as const
export type Category = (typeof CATEGORIES)[number]

export const TRANSITIONS = ['FADE', 'CROSSFADE', 'CUT', 'ZOOM', 'BLUR'] as const
export type Transition = (typeof TRANSITIONS)[number]

export const CAMERAS = ['STATIC', 'SLOW_ZOOM_IN', 'SLOW_ZOOM_OUT', 'ORBIT', 'DRIFT', 'PAN_LEFT', 'PAN_RIGHT'] as const
export type Camera = (typeof CAMERAS)[number]

export const LIGHTINGS = ['DARK_COSMIC', 'NEBULA_BLUE', 'WARM_GOLD', 'DAWN', 'OCEAN', 'MONOCHROME'] as const
export type Lighting = (typeof LIGHTINGS)[number]

/** §11 情報の信頼性分類 */
export const KNOWLEDGE_CLASSES = ['VERIFIED', 'THEORY', 'HYPOTHESIS', 'UNKNOWN', 'PHILOSOPHY', 'SPECULATION'] as const
export type KnowledgeClass = (typeof KNOWLEDGE_CLASSES)[number]

export const KNOWLEDGE_LABEL_JA: Record<KnowledgeClass, string> = {
  VERIFIED: '確認された事実',
  THEORY: '科学的理論',
  HYPOTHESIS: '仮説',
  UNKNOWN: '未解明',
  PHILOSOPHY: '哲学的解釈',
  SPECULATION: '推測・思考実験',
}

export interface SceneSpec {
  category: Category
  mode: VisualMode
  /** 例: EARLY_UNIVERSE。素材検索・演出選択のキー */
  subject: string
  transition: Transition
  /** 秒。トランジション後の想定表示時間（自動切替で使用、手動時は参考値） */
  duration: number
  /** 素材ライブラリの素材 ID。指定するとプロシージャル背景の上に素材を表示する */
  asset_id?: string
}

export interface OverlaySpec {
  title: string
  subtitle: string
  visible: boolean
  /** 表示中の情報の分類（任意）。視聴者が事実と解釈を区別できるようにする */
  knowledge?: KnowledgeClass
}

export interface VisualSpec {
  camera: Camera
  particles: boolean
  lighting: Lighting
}

export interface SceneCommand {
  scene: SceneSpec
  overlay: OverlaySpec
  visual: VisualSpec
  source_required: boolean
}

export const DEFAULT_SCENE: SceneCommand = {
  scene: { category: 'UNIVERSE', mode: 'CINEMATIC', subject: 'IDLE_COSMOS', transition: 'FADE', duration: 12 },
  overlay: { title: '', subtitle: '', visible: false },
  visual: { camera: 'DRIFT', particles: true, lighting: 'DARK_COSMIC' },
  source_required: false,
}

// ───────────────────────── validation ─────────────────────────

export type ParseResult = { ok: true; value: SceneCommand; warnings: string[] } | { ok: false; errors: string[] }

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function pickEnum<T extends string>(
  list: readonly T[],
  v: unknown,
  fallback: T,
  path: string,
  warnings: string[],
): T {
  if (v === undefined) return fallback
  if (typeof v === 'string') {
    const up = v.trim().toUpperCase() as T
    if (list.includes(up)) return up
  }
  warnings.push(`${path}: 不明な値 ${JSON.stringify(v)} → ${fallback} を使用`)
  return fallback
}

/**
 * 外部入力（AI出力・手入力・保存データ）を安全な SceneCommand に変換する。
 * - 文字列なら JSON.parse を試みる（```json フェンスも除去）
 * - 必須の scene ブロックが無ければエラー
 * - 不明な enum 値は既定値にフォールバックして warnings に記録
 */
export function parseSceneCommand(input: unknown): ParseResult {
  let raw: unknown = input
  if (typeof input === 'string') {
    const cleaned = input.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '')
    try {
      raw = JSON.parse(cleaned)
    } catch (e) {
      return { ok: false, errors: [`JSON として解析できません: ${(e as Error).message}`] }
    }
  }
  if (!isObj(raw)) return { ok: false, errors: ['ルートがオブジェクトではありません'] }
  if (!isObj(raw.scene)) return { ok: false, errors: ['scene ブロックがありません'] }

  const w: string[] = []
  const s = raw.scene
  const o = isObj(raw.overlay) ? raw.overlay : {}
  const v = isObj(raw.visual) ? raw.visual : {}
  const d = DEFAULT_SCENE

  const durationNum = Number(s.duration)
  const duration = Number.isFinite(durationNum) && durationNum > 0 ? Math.min(durationNum, 600) : d.scene.duration
  if (s.duration !== undefined && duration !== durationNum) w.push(`scene.duration: 不正な値 → ${duration}`)

  const subject =
    typeof s.subject === 'string' && s.subject.trim()
      ? s.subject.trim().toUpperCase().replace(/[^A-Z0-9_]/g, '_').slice(0, 64)
      : d.scene.subject

  let assetId: string | undefined
  if (s.asset_id !== undefined && s.asset_id !== null && s.asset_id !== '') {
    if (typeof s.asset_id === 'string' && /^[a-f0-9]{12}$/.test(s.asset_id)) assetId = s.asset_id
    else w.push(`scene.asset_id: 不正な ID ${JSON.stringify(s.asset_id)} → 素材なし`)
  }

  const knowledge =
    o.knowledge === undefined || o.knowledge === null
      ? undefined
      : pickEnum(KNOWLEDGE_CLASSES, o.knowledge, 'UNKNOWN', 'overlay.knowledge', w)

  const value: SceneCommand = {
    scene: {
      category: pickEnum(CATEGORIES, s.category, d.scene.category, 'scene.category', w),
      mode: pickEnum(VISUAL_MODES, s.mode, d.scene.mode, 'scene.mode', w),
      subject,
      transition: pickEnum(TRANSITIONS, s.transition, d.scene.transition, 'scene.transition', w),
      duration,
      ...(assetId ? { asset_id: assetId } : {}),
    },
    overlay: {
      title: typeof o.title === 'string' ? o.title.slice(0, 80) : '',
      subtitle: typeof o.subtitle === 'string' ? o.subtitle.slice(0, 120) : '',
      visible: typeof o.visible === 'boolean' ? o.visible : Boolean(o.title),
      ...(knowledge ? { knowledge } : {}),
    },
    visual: {
      camera: pickEnum(CAMERAS, v.camera, d.visual.camera, 'visual.camera', w),
      particles: typeof v.particles === 'boolean' ? v.particles : d.visual.particles,
      lighting: pickEnum(LIGHTINGS, v.lighting, d.visual.lighting, 'visual.lighting', w),
    },
    source_required: typeof raw.source_required === 'boolean' ? raw.source_required : false,
  }
  return { ok: true, value, warnings: w }
}
