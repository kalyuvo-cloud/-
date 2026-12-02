import { useSyncExternalStore } from 'react'
import type { ClientMessage, ClientRole, ServerMessage, StudioState } from '../../shared/protocol.ts'
import type { OverlaySpec, SceneCommand } from '../../shared/scene.ts'
import { initialState, reduce } from '../../shared/state.ts'

/**
 * StudioBus — 番組状態の同期
 *
 * 1. ローカルリレー (ws://127.0.0.1:4317/relay) に接続できればそれを使う（OBS ブラウザソースとも同期できる）
 * 2. 接続できない場合は LOCAL モード: BroadcastChannel + localStorage で同一ブラウザ内のみ同期
 *    （リレーが落ちても操作パネルは止まらない / §16）
 * 自動再接続あり。
 */
export type BusConnection = 'connecting' | 'relay' | 'local'

export interface BusSnapshot {
  state: StudioState
  connection: BusConnection
  peers: Record<ClientRole, number>
}

const LS_KEY = 'origin.state.v1'
const CHANNEL = 'origin-studio'

function loadLocal(): StudioState {
  try {
    const raw = localStorage.getItem(LS_KEY)
    if (raw) return JSON.parse(raw) as StudioState
  } catch {
    /* ignore */
  }
  return initialState()
}

class StudioBus {
  private ws: WebSocket | null = null
  private channel: BroadcastChannel | null =
    typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(CHANNEL) : null
  private listeners = new Set<() => void>()
  private retry = 0
  private retryTimer: ReturnType<typeof setTimeout> | undefined
  private snapshot: BusSnapshot
  private role: ClientRole
  private url = ''

  constructor(role: ClientRole) {
    this.role = role
    this.snapshot = { state: loadLocal(), connection: 'connecting', peers: { control: 0, output: 0, preview: 0 } }
    this.channel?.addEventListener('message', (e: MessageEvent<StudioState>) => {
      // LOCAL モード時のみ BroadcastChannel の状態を採用（リレー接続中はリレーが正）
      if (this.snapshot.connection !== 'relay') this.acceptState(e.data)
    })
  }

  connect(url: string) {
    if (url === this.url && this.ws) return
    this.url = url
    this.retry = 0
    this.open()
  }

  private open() {
    clearTimeout(this.retryTimer)
    this.ws?.close()
    let ws: WebSocket
    try {
      ws = new WebSocket(this.url)
    } catch {
      this.fallback()
      return
    }
    this.ws = ws
    ws.onopen = () => {
      this.retry = 0
      ws.send(JSON.stringify({ type: 'hello', role: this.role } satisfies ClientMessage))
      this.set({ connection: 'relay' })
    }
    ws.onmessage = (e) => {
      let msg: ServerMessage
      try {
        msg = JSON.parse(String(e.data)) as ServerMessage
      } catch {
        return
      }
      if (msg.type === 'state') this.acceptState(msg.state, true)
      else if (msg.type === 'peers') this.set({ peers: msg.peers })
    }
    ws.onclose = () => {
      if (this.ws !== ws) return
      this.ws = null
      this.fallback()
    }
  }

  private fallback() {
    this.set({ connection: 'local', peers: { control: 0, output: 0, preview: 0 } })
    const delay = Math.min(15000, 1000 * 2 ** this.retry++)
    this.retryTimer = setTimeout(() => this.open(), delay)
  }

  private acceptState(s: StudioState, authoritative = false) {
    if (!s || typeof s !== 'object' || !s.program) return
    if (!authoritative && s.revision <= this.snapshot.state.revision && s.updatedAt <= this.snapshot.state.updatedAt) return
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(s))
    } catch {
      /* ignore */
    }
    this.set({ state: s })
  }

  dispatch(msg: ClientMessage) {
    if (this.snapshot.connection === 'relay' && this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg))
      return
    }
    // LOCAL: 自分で状態を進めて同一ブラウザ内へ配信
    const next = reduce(this.snapshot.state, msg)
    if (!next) return
    this.acceptState(next)
    this.channel?.postMessage(next)
  }

  take(command: SceneCommand) {
    this.dispatch({ type: 'take', command })
  }

  setOverlay(overlay: OverlaySpec) {
    this.dispatch({ type: 'overlay', overlay })
  }

  private set(patch: Partial<BusSnapshot>) {
    this.snapshot = { ...this.snapshot, ...patch }
    this.listeners.forEach((l) => l())
  }

  subscribe = (cb: () => void) => {
    this.listeners.add(cb)
    return () => {
      this.listeners.delete(cb)
    }
  }
  getSnapshot = () => this.snapshot
}

let bus: StudioBus | null = null

export function getBus(role: ClientRole, url: string): StudioBus {
  if (!bus) bus = new StudioBus(role)
  bus.connect(url)
  return bus
}

export function useStudioBus(role: ClientRole, url: string) {
  const b = getBus(role, url)
  const snap = useSyncExternalStore(b.subscribe, b.getSnapshot)
  return { ...snap, take: (c: SceneCommand) => b.take(c), setOverlay: (o: OverlaySpec) => b.setOverlay(o) }
}
