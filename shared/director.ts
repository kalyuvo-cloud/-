/**
 * ORIGIN DIRECTOR（PHASE 4）— 演出モード・提案キュー・シーン管理（ランダウン）の型
 *
 * MANUAL: 人間がすべて選ぶ。提案は受け付けない
 * ASSIST: 提案はキューに入り、人間が承認したものだけが ON AIR になる
 * AUTO  : 提案をカウントダウン後に自動で ON AIR。人間はいつでも停止・上書きできる
 *
 * 提案を出すのは PHASE 5 の AI（Claude API）。PHASE 4 ではテスト用の手動提案で動作を確認する。
 * このファイルはブラウザ・Node 双方から import されるため、依存ライブラリを持たない。
 */
import { parseGraphic, type GraphicSpec } from './graphics.ts'
import { parseSceneCommand, type SceneCommand } from './scene.ts'

export const DIRECTOR_MODES = ['MANUAL', 'ASSIST', 'AUTO'] as const
export type DirectorMode = (typeof DIRECTOR_MODES)[number]

export type ProposalOrigin = 'test' | 'ai' | 'rundown'
export type ProposalStatus = 'pending' | 'taken' | 'rejected' | 'expired' | 'held'

export interface Proposal {
  id: string
  origin: ProposalOrigin
  /** 提案理由（AI の場合は根拠となった会話の要点） */
  reason: string
  command: SceneCommand
  /** undefined = 図解はそのまま / null = 図解を消す */
  graphic?: GraphicSpec | null
  createdAt: number
  status: ProposalStatus
  decidedAt?: number
  decidedBy?: 'human' | 'auto'
  /** AUTO で自動 ON AIR される予定時刻 */
  autoAt?: number
  /** AUTO で自動実行しない理由（出典が必要・公開不可の素材 など）→ 人間の承認待ち */
  holdReason?: string
  warnings: string[]
}

export interface DirectorSettings {
  /** AUTO: 提案から自動 ON AIR までの猶予（秒）。この間に人間が止められる */
  autoDelaySec: number
  /** AUTO: 映像が切り替わってから次の自動切替までの最短間隔（秒） */
  minIntervalSec: number
  /** 未処理の提案が古くなって無効になるまで（秒）。会話から遅れた映像を出さない */
  proposalTtlSec: number
}

export const DEFAULT_DIRECTOR_SETTINGS: DirectorSettings = { autoDelaySec: 8, minIntervalSec: 20, proposalTtlSec: 90 }

export interface DirectorStatus {
  mode: DirectorMode
  /** AUTO の一時停止（停止中は自動切替しない） */
  paused: boolean
  settings: DirectorSettings
  /** 新しい順。処理済みは直近のみ保持 */
  proposals: Proposal[]
}

export type DirectorAction =
  | { action: 'setMode'; mode: DirectorMode }
  | { action: 'pause'; paused: boolean }
  | { action: 'settings'; settings: Partial<DirectorSettings> }
  | { action: 'propose'; origin?: ProposalOrigin; reason?: string; command: unknown; graphic?: unknown }
  | { action: 'approve'; id: string }
  | { action: 'reject'; id: string }
  | { action: 'clear' }

export function isDirectorAction(v: unknown): v is DirectorAction {
  if (typeof v !== 'object' || v === null) return false
  const a = (v as { action?: unknown }).action
  return ['setMode', 'pause', 'settings', 'propose', 'approve', 'reject', 'clear'].includes(a as string)
}

export const DIRECTOR_MODE_INFO: Record<DirectorMode, string> = {
  MANUAL: '人間がすべての映像を選択します。提案は受け付けません。',
  ASSIST: '提案はキューに入り、人間が承認したものだけが ON AIR になります。',
  AUTO: '提案をカウントダウン後に自動で ON AIR します。人間はいつでも停止・上書きできます。',
}

// ───────────────────────── CUE（次の映像の準備） ─────────────────────────

export interface Cue {
  id: string
  label: string
  command: SceneCommand
  /** undefined = 図解はそのまま / null = 図解を消す */
  graphic?: GraphicSpec | null
}

// ───────────────────────── Library（ランダウン・保存図解） ─────────────────────────

export interface RundownItem {
  id: string
  label: string
  command: SceneCommand
  graphic?: GraphicSpec | null
  /** 進行メモ（出力には表示しない） */
  note?: string
}

export interface Rundown {
  id: string
  name: string
  items: RundownItem[]
}

export interface SavedGraphic {
  id: string
  graphic: GraphicSpec
}

export interface DirectorLibrary {
  /** 変更ごとに増える。複数の操作パネルからの同時編集で古い内容を上書きしないため */
  rev: number
  rundowns: Rundown[]
  graphics: SavedGraphic[]
}

export const LIBRARY_LIMITS = { rundowns: 50, items: 200, graphics: 200, label: 60, note: 300 } as const

const ID_RE = /^[A-Za-z0-9_-]{1,40}$/

export function newId(prefix: string) {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`
}

function str(v: unknown, max: number) {
  // oxlint-disable-next-line no-control-regex
  return typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max) : ''
}

function graphicField(v: unknown): GraphicSpec | null | undefined {
  if (v === undefined) return undefined
  if (v === null) return null
  const r = parseGraphic(v)
  return r.ok ? r.value : undefined
}

/** 保存データ / PUT 本文を検証して正規化する。壊れた項目は捨てる */
export function normalizeLibrary(input: unknown): Omit<DirectorLibrary, 'rev'> {
  const o = (typeof input === 'object' && input !== null ? input : {}) as Record<string, unknown>
  const L = LIBRARY_LIMITS
  const seen = new Set<string>()
  const id = (v: unknown, prefix: string) => {
    let x = typeof v === 'string' && ID_RE.test(v) ? v : newId(prefix)
    if (seen.has(x)) x = newId(prefix)
    seen.add(x)
    return x
  }
  const rundowns: Rundown[] = []
  for (const r of Array.isArray(o.rundowns) ? o.rundowns.slice(0, L.rundowns) : []) {
    if (typeof r !== 'object' || r === null) continue
    const rr = r as Record<string, unknown>
    const items: RundownItem[] = []
    for (const it of Array.isArray(rr.items) ? rr.items.slice(0, L.items) : []) {
      if (typeof it !== 'object' || it === null) continue
      const ii = it as Record<string, unknown>
      const cmd = parseSceneCommand(ii.command)
      if (!cmd.ok) continue
      const item: RundownItem = { id: id(ii.id, 'item'), label: str(ii.label, L.label) || cmd.value.overlay.title || cmd.value.scene.subject, command: cmd.value }
      const g = graphicField(ii.graphic)
      if (g !== undefined) item.graphic = g
      const note = str(ii.note, L.note)
      if (note) item.note = note
      items.push(item)
    }
    rundowns.push({ id: id(rr.id, 'rd'), name: str(rr.name, L.label) || '無題のシーンリスト', items })
  }
  const graphics: SavedGraphic[] = []
  for (const g of Array.isArray(o.graphics) ? o.graphics.slice(0, L.graphics) : []) {
    if (typeof g !== 'object' || g === null) continue
    const gg = g as Record<string, unknown>
    const r = parseGraphic(gg.graphic)
    if (r.ok) graphics.push({ id: id(gg.id, 'gfx'), graphic: r.value })
  }
  return { rundowns, graphics }
}
