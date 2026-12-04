import { DEFAULT_SCENE, parseSceneCommand } from './scene.ts'
import { parseGraphic, type GraphicSpec } from './graphics.ts'
import type { Cue } from './director.ts'
import type { ClientMessage, StudioState } from './protocol.ts'

export function initialState(): StudioState {
  return { program: structuredClone(DEFAULT_SCENE), graphic: null, cue: null, revision: 0, updatedAt: Date.now() }
}

/** undefined = 変更なし / null = 消す / 不正 = 'invalid' */
function graphicArg(v: unknown): GraphicSpec | null | undefined | 'invalid' {
  if (v === undefined) return undefined
  if (v === null) return null
  const r = parseGraphic(v)
  return r.ok ? r.value : 'invalid'
}

function parseCue(v: unknown): Cue | null | 'invalid' {
  if (v === null) return null
  if (typeof v !== 'object' || v === undefined) return 'invalid'
  const c = v as Record<string, unknown>
  const cmd = parseSceneCommand(c.command)
  if (!cmd.ok) return 'invalid'
  const g = graphicArg(c.graphic)
  if (g === 'invalid') return 'invalid'
  const id = typeof c.id === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(c.id) ? c.id : `cue_${Date.now().toString(36)}`
  const label = typeof c.label === 'string' ? c.label.slice(0, 60) : ''
  return { id, label, command: cmd.value, ...(g !== undefined ? { graphic: g } : {}) }
}

/** 保存データ（旧バージョン含む）から状態を復元する */
export function restoreState(saved: unknown): StudioState {
  const s = (typeof saved === 'object' && saved !== null ? saved : {}) as Record<string, unknown>
  const p = parseSceneCommand(s.program)
  if (!p.ok) return initialState()
  const g = graphicArg(s.graphic)
  const c = s.cue === undefined ? null : parseCue(s.cue)
  return {
    program: p.value,
    graphic: g === 'invalid' || g === undefined ? null : g,
    cue: c === 'invalid' ? null : c,
    revision: Number(s.revision) || 0,
    updatedAt: Date.now(),
  }
}

function next(state: StudioState, patch: Partial<StudioState>): StudioState {
  return { ...state, ...patch, revision: state.revision + 1, updatedAt: Date.now() }
}

/**
 * クライアントメッセージを状態へ適用する純粋関数。
 * リレーサーバーと BroadcastChannel フォールバックの両方で使う。
 * 不正な入力は無視（null を返す）し、状態を壊さない。
 */
export function reduce(state: StudioState, msg: ClientMessage): StudioState | null {
  switch (msg.type) {
    case 'take': {
      const r = parseSceneCommand(msg.command)
      if (!r.ok) return null
      const g = graphicArg(msg.graphic)
      if (g === 'invalid') return null
      return next(state, { program: r.value, ...(g !== undefined ? { graphic: g } : {}) })
    }
    case 'overlay': {
      const r = parseSceneCommand({ ...state.program, overlay: msg.overlay })
      if (!r.ok) return null
      // overlay だけを差し替え、シーン自体のトランジションは発生させない
      return next(state, { program: { ...state.program, overlay: r.value.overlay } })
    }
    case 'graphic': {
      const g = graphicArg(msg.graphic)
      if (g === 'invalid' || g === undefined) return null
      return next(state, { graphic: g })
    }
    case 'cue': {
      const c = parseCue(msg.cue)
      if (c === 'invalid') return null
      return next(state, { cue: c })
    }
    case 'take-cue': {
      const c = state.cue
      if (!c || c.id !== msg.id) return null
      return next(state, { program: c.command, cue: null, ...(c.graphic !== undefined ? { graphic: c.graphic } : {}) })
    }
    default:
      return null
  }
}

const TYPES = new Set(['hello', 'take', 'overlay', 'graphic', 'cue', 'take-cue', 'obs', 'report', 'director', 'ai'])

export function isClientMessage(v: unknown): v is ClientMessage {
  if (typeof v !== 'object' || v === null) return false
  return TYPES.has((v as { type?: unknown }).type as string)
}
