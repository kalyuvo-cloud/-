/**
 * PHASE 5 — AI INTEGRATION の型と、AI 出力 → 提案への変換（純粋関数）
 *
 * 重要（§4-2）: ここでいう「会話」は、操作者が API 解析用に入力・貼り付けたテキスト。
 * Claude 公式画面の DOM を読み取ったり、非公式 API で取得したりはしない。
 * Claude API による解析は公式画面での実際の対話とは「別系統」であり、UI でもそう表示する。
 * このファイルはブラウザ・Node 双方から import されるため、依存ライブラリを持たない。
 */
import { parseGraphic, type GraphicSpec } from './graphics.ts'
import {
  CAMERAS,
  CATEGORIES,
  KNOWLEDGE_CLASSES,
  LIGHTINGS,
  parseSceneCommand,
  TRANSITIONS,
  VISUAL_MODES,
  type Category,
  type KnowledgeClass,
  type SceneCommand,
} from './scene.ts'
import { GRAPHIC_KINDS } from './graphics.ts'

export const SPEAKERS = ['human', 'claude', 'note'] as const
export type Speaker = (typeof SPEAKERS)[number]
export const SPEAKER_LABEL: Record<Speaker, string> = { human: '人間', claude: 'Claude', note: 'メモ' }

export interface TranscriptEntry {
  id: string
  at: number
  speaker: Speaker
  text: string
}

export const TRANSCRIPT_LIMITS = { entryChars: 6000, totalChars: 60000, entries: 300, analyzeChars: 9000 } as const

export interface Analysis {
  id: string
  at: number
  theme: string
  category: Category
  summary: string
  keywords: { text: string; knowledge?: KnowledgeClass }[]
  concepts: { name: string; kind: 'SCIENCE' | 'PHILOSOPHY' | 'OTHER' }[]
  mood: string
  /** 映像切替のタイミング判定 */
  switchNow: boolean
  reason: string
  /** 出典の確認が必要な主張（会話中の数値・年代など） */
  claimsNeedingSource: string[]
  /** 提案キューに入れた提案の ID（提案しなかった場合は無し） */
  proposalId?: string
  /** 提案しなかった理由（MANUAL / 切替不要 / 変換失敗 など） */
  notProposed?: string
  warnings: string[]
  model: string
  durationMs: number
  usage: { input: number; output: number; cacheRead: number; cacheWrite: number }
}

export type AiConfigured = 'yes' | 'no' | 'unknown'

export interface AiStatus {
  configured: AiConfigured
  model: string
  effort: string
  busy: boolean
  /** 入力が増えたら自動で解析する（既定 OFF。外部送信を伴うので明示的に有効化する） */
  autoAnalyze: boolean
  minIntervalSec: number
  transcript: TranscriptEntry[]
  analyses: Analysis[]
  lastError?: string
}

export type AiAction =
  | { action: 'append'; speaker: Speaker; text: string; analyze?: boolean }
  | { action: 'remove'; id: string }
  | { action: 'clear' }
  | { action: 'analyze' }
  | { action: 'setAuto'; enabled: boolean }
  /** ARCHIVE に保存（操作者の明示操作のときだけ。sessionId がなければ新しいセッションを作る） */
  | { action: 'archive'; sessionId?: string; projectId?: string; topic?: string }

export function isAiAction(v: unknown): v is AiAction {
  if (typeof v !== 'object' || v === null) return false
  return ['append', 'remove', 'clear', 'analyze', 'setAuto', 'archive'].includes((v as { action?: unknown }).action as string)
}

// ───────────────────────── output schema（structured outputs） ─────────────────────────

const nullable = (schema: Record<string, unknown>) => ({ anyOf: [schema, { type: 'null' }] })
const knowledgeEnum = { type: 'string', enum: [...KNOWLEDGE_CLASSES] }
const obj = (properties: Record<string, unknown>) => ({
  type: 'object',
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
})

/** Claude API の output_config.format に渡す JSON Schema */
export const ANALYSIS_SCHEMA = obj({
  theme: { type: 'string', description: '現在の会話テーマ（20 字程度）' },
  category: { type: 'string', enum: [...CATEGORIES] },
  summary: { type: 'string', description: '直近の会話の要約（80 字以内）' },
  keywords: { type: 'array', items: obj({ text: { type: 'string' }, knowledge: nullable(knowledgeEnum) }) },
  concepts: { type: 'array', items: obj({ name: { type: 'string' }, kind: { type: 'string', enum: ['SCIENCE', 'PHILOSOPHY', 'OTHER'] } }) },
  mood: { type: 'string', description: '演出の雰囲気（例: 静謐・壮大・内省的）' },
  switch_now: { type: 'boolean', description: '今、映像を切り替えるべきか' },
  reason: { type: 'string', description: '判断の理由（会話のどの部分に基づくか）' },
  claims_needing_source: { type: 'array', items: { type: 'string' } },
  proposal: obj({
    scene: obj({
      category: { type: 'string', enum: [...CATEGORIES] },
      mode: { type: 'string', enum: [...VISUAL_MODES] },
      subject: { type: 'string' },
      transition: { type: 'string', enum: [...TRANSITIONS] },
      duration: { type: 'number' },
    }),
    overlay: obj({
      title: { type: 'string' },
      subtitle: { type: 'string' },
      visible: { type: 'boolean' },
      knowledge: nullable(knowledgeEnum),
    }),
    visual: obj({
      camera: { type: 'string', enum: [...CAMERAS] },
      particles: { type: 'boolean' },
      lighting: { type: 'string', enum: [...LIGHTINGS] },
    }),
    source_required: { type: 'boolean' },
  }),
  asset_id: nullable({ type: 'string' }),
  graphic_action: { type: 'string', enum: ['KEEP', 'SHOW', 'CLEAR'] },
  graphic: nullable(
    obj({
      kind: { type: 'string', enum: [...GRAPHIC_KINDS] },
      title: { type: 'string' },
      knowledge: nullable(knowledgeEnum),
      source: nullable({ type: 'string' }),
      items: { type: 'array', items: obj({ text: { type: 'string' }, detail: nullable({ type: 'string' }), knowledge: nullable(knowledgeEnum) }) },
      columns: { type: 'array', items: obj({ heading: { type: 'string' }, knowledge: nullable(knowledgeEnum), rows: { type: 'array', items: { type: 'string' } } }) },
    }),
  ),
})

// ───────────────────────── AI 出力の検証と変換 ─────────────────────────

const NUMERIC = /[0-9０-９]|[一二三四五六七八九十百千万億兆]+(年|万|億|度|個|倍|%|％)/

function str(v: unknown, max: number) {
  // oxlint-disable-next-line no-control-regex
  return typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max) : ''
}

function graphicHasNumbers(g: GraphicSpec) {
  const texts = [g.title, ...g.items.flatMap((i) => [i.text, i.detail ?? '']), ...g.columns.flatMap((c) => [c.heading, ...c.rows])]
  return texts.some((t) => NUMERIC.test(t))
}

export interface ConvertedAnalysis {
  analysis: Omit<Analysis, 'id' | 'at' | 'model' | 'durationMs' | 'usage' | 'proposalId' | 'notProposed'>
  /** null = 提案に変換できなかった */
  command: SceneCommand | null
  /** undefined = 図解はそのまま / null = 消す */
  graphic?: GraphicSpec | null
}

/**
 * Claude の構造化出力を検証し、解析結果と提案（SceneCommand + 図解）に変換する。
 * - 不明な値は parseSceneCommand / parseGraphic の規則でフォールバック（警告を残す）
 * - 素材 ID は実在する素材だけ採用（AI の作り話の ID を使わない）
 * - 数値・年代を含むテロップ / 図解は source_required を強制（§11: 出典の確認を人間に求める）
 * - 図解の出典欄は AI に書かせない（会話で出典が示されていても、実在の確認は人間が行う）
 */
export function convertAnalysis(raw: unknown, knownAssetIds: ReadonlySet<string>): ConvertedAnalysis {
  const o = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>
  const warnings: string[] = []
  const cat = typeof o.category === 'string' && (CATEGORIES as readonly string[]).includes(o.category) ? (o.category as Category) : 'ABSTRACT'
  const kn = (v: unknown) => (typeof v === 'string' && (KNOWLEDGE_CLASSES as readonly string[]).includes(v) ? (v as KnowledgeClass) : undefined)

  const keywords = (Array.isArray(o.keywords) ? o.keywords : [])
    .slice(0, 12)
    .map((k) => {
      const kk = (k ?? {}) as Record<string, unknown>
      const text = str(kk.text, 40)
      const knowledge = kn(kk.knowledge)
      return knowledge ? { text, knowledge } : { text }
    })
    .filter((k) => k.text)
  const concepts = (Array.isArray(o.concepts) ? o.concepts : [])
    .slice(0, 12)
    .map((c) => {
      const cc = (c ?? {}) as Record<string, unknown>
      const kind = cc.kind === 'SCIENCE' || cc.kind === 'PHILOSOPHY' ? cc.kind : 'OTHER'
      return { name: str(cc.name, 40), kind: kind as 'SCIENCE' | 'PHILOSOPHY' | 'OTHER' }
    })
    .filter((c) => c.name)
  const claims = (Array.isArray(o.claims_needing_source) ? o.claims_needing_source : []).map((c) => str(c, 120)).filter(Boolean).slice(0, 10)

  let command: SceneCommand | null = null
  const p = parseSceneCommand(o.proposal)
  if (p.ok) {
    command = p.value
    warnings.push(...p.warnings)
    const aid = typeof o.asset_id === 'string' ? o.asset_id : ''
    if (aid) {
      if (knownAssetIds.has(aid)) command = { ...command, scene: { ...command.scene, asset_id: aid } }
      else warnings.push(`素材 ID ${aid} はライブラリにないため使いません`)
    }
  } else {
    warnings.push(`映像の提案を読み取れません: ${p.errors.join(' / ')}`)
  }

  let graphic: GraphicSpec | null | undefined
  if (o.graphic_action === 'CLEAR') graphic = null
  else if (o.graphic_action === 'SHOW' && o.graphic) {
    const gIn = { ...(o.graphic as Record<string, unknown>), source: undefined }
    const g = parseGraphic(gIn)
    if (g.ok) {
      graphic = g.value
      warnings.push(...g.warnings)
    } else warnings.push(`図解を読み取れません: ${g.errors.join(' / ')}`)
  }

  if (command) {
    const ov = command.overlay
    const numeric = (ov.visible && (NUMERIC.test(ov.title) || NUMERIC.test(ov.subtitle))) || (graphic ? graphicHasNumbers(graphic) : false)
    if ((numeric || claims.length > 0) && !command.source_required) {
      command = { ...command, source_required: true }
      warnings.push('数値・年代または要確認の主張を含むため「出典確認が必要」にしました')
    }
  }

  return {
    analysis: {
      theme: str(o.theme, 60) || '（テーマ不明）',
      category: cat,
      summary: str(o.summary, 200),
      keywords,
      concepts,
      mood: str(o.mood, 40),
      switchNow: o.switch_now === true,
      reason: str(o.reason, 300),
      claimsNeedingSource: claims,
      warnings,
    },
    command,
    ...(graphic !== undefined ? { graphic } : {}),
  }
}
