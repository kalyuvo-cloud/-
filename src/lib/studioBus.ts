import { useSyncExternalStore } from 'react'
import type { ClientMessage, ClientRole, ServerMessage, StudioState } from '../../shared/protocol.ts'
import { initialObsStatus, type MeterLevels, type ObsAction, type ObsStatus, type RecordingEntry } from '../../shared/obs.ts'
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

export interface Notice {
  id: number
  level: 'info' | 'warn' | 'error'
  message: string
  at: number
}

export interface BusSnapshot {
  state: StudioState
  connection: BusConnection
  peers: Record<ClientRole, number>
  obs: ObsStatus
  recordings: RecordingEntry[]
  notices: Notice[]
}

export interface ObsResult {
  ok: boolean
  message?: string
  error?: string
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
  private seq = 0
  private pending = new Map<string, { resolve: (r: ObsResult) => void; timer: ReturnType<typeof setTimeout> }>()

  constructor(role: ClientRole) {
    this.role = role
    this.snapshot = {
      state: loadLocal(),
      connection: 'connecting',
      peers: { control: 0, output: 0, preview: 0 },
      obs: initialObsStatus(),
      recordings: [],
      notices: [],
    }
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
      switch (msg.type) {
        case 'state':
          this.acceptState(msg.state, true)
          break
        case 'peers':
          this.set({ peers: msg.peers })
          break
        case 'obs':
          this.set({ obs: msg.status })
          break
        case 'recordings':
          this.set({ recordings: msg.recordings })
          break
        case 'meters':
          this.meters = msg.levels
          this.meterListeners.forEach((l) => l())
          break
        case 'notice':
          this.notify(msg.level, msg.message)
          break
        case 'assets-changed':
          this.assetListeners.forEach((l) => l())
          break
        case 'obs-result': {
          const p = this.pending.get(msg.requestId)
          if (p) {
            this.pending.delete(msg.requestId)
            clearTimeout(p.timer)
            p.resolve({ ok: msg.ok, message: msg.message, error: msg.error })
          }
          break
        }
      }
    }
    ws.onclose = () => {
      if (this.ws !== ws) return
      this.ws = null
      this.fallback()
    }
  }

  private fallback() {
    for (const [id, p] of this.pending) {
      clearTimeout(p.timer)
      p.resolve({ ok: false, error: 'リレーとの接続が切れました' })
      this.pending.delete(id)
    }
    this.set({ connection: 'local', peers: { control: 0, output: 0, preview: 0 }, obs: initialObsStatus() })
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
    if (msg.type === 'report') {
      if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(msg))
      else console.warn('[output]', msg.message)
      return
    }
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

  /** OBS 操作を依頼する（リレー経由）。結果は Promise で返る */
  obs(command: ObsAction): Promise<ObsResult> {
    if (this.snapshot.connection !== 'relay' || this.ws?.readyState !== WebSocket.OPEN) {
      return Promise.resolve({ ok: false, error: 'リレーに接続されていません（npm run dev で起動してください）' })
    }
    const requestId = `q${Date.now().toString(36)}${(++this.seq).toString(36)}`
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.pending.delete(requestId)
        resolve({ ok: false, error: 'OBS からの応答がありません（タイムアウト）' })
      }, 15000)
      this.pending.set(requestId, { resolve, timer })
      this.ws!.send(JSON.stringify({ type: 'obs', requestId, command } satisfies ClientMessage))
    })
  }

  notify(level: Notice['level'], message: string) {
    const n: Notice = { id: ++this.seq, level, message, at: Date.now() }
    this.set({ notices: [...this.snapshot.notices, n].slice(-5) })
    setTimeout(() => this.dismiss(n.id), level === 'error' ? 15000 : 6000)
  }

  dismiss(id: number) {
    this.set({ notices: this.snapshot.notices.filter((x) => x.id !== id) })
  }

  private assetListeners = new Set<() => void>()
  /** 素材ライブラリが更新されたら呼ばれる（別の操作パネルで編集した場合も） */
  onAssetsChanged = (cb: () => void) => {
    this.assetListeners.add(cb)
    return () => {
      this.assetListeners.delete(cb)
    }
  }

  private meters: MeterLevels = {}
  private meterListeners = new Set<() => void>()
  subscribeMeters = (cb: () => void) => {
    this.meterListeners.add(cb)
    return () => {
      this.meterListeners.delete(cb)
    }
  }
  getMeters = () => this.meters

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
  return {
    ...snap,
    take: (c: SceneCommand) => b.take(c),
    setOverlay: (o: OverlaySpec) => b.setOverlay(o),
    obsCall: (c: ObsAction) => b.obs(c),
    notify: (level: Notice['level'], message: string) => b.notify(level, message),
    dismiss: (id: number) => b.dismiss(id),
    report: (level: 'warn' | 'error', message: string) => b.dispatch({ type: 'report', level, message }),
  }
}

/** 音声メーター（10Hz）。再描画をメーター部品だけに限定するため別購読 */
export function getBusInstance() {
  return bus
}

export function useMeters(): MeterLevels {
  if (!bus) throw new Error('bus not initialised')
  return useSyncExternalStore(bus.subscribeMeters, bus.getMeters)
}
