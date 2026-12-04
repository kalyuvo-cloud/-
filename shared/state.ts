import { DEFAULT_SCENE, parseSceneCommand } from './scene.ts'
import type { ClientMessage, StudioState } from './protocol.ts'

export function initialState(): StudioState {
  return { program: structuredClone(DEFAULT_SCENE), revision: 0, updatedAt: Date.now() }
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
      return { program: r.value, revision: state.revision + 1, updatedAt: Date.now() }
    }
    case 'overlay': {
      const r = parseSceneCommand({ ...state.program, overlay: msg.overlay })
      if (!r.ok) return null
      // overlay だけを差し替え、シーン自体のトランジションは発生させない
      return {
        program: { ...state.program, overlay: r.value.overlay },
        revision: state.revision + 1,
        updatedAt: Date.now(),
      }
    }
    default:
      return null
  }
}

export function isClientMessage(v: unknown): v is ClientMessage {
  if (typeof v !== 'object' || v === null) return false
  const t = (v as { type?: unknown }).type
  return t === 'hello' || t === 'take' || t === 'overlay' || t === 'obs' || t === 'report'
}
