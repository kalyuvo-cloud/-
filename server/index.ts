/**
 * ORIGIN RELAY — ローカル状態リレー
 *
 * 操作パネルと OBS ブラウザソース（映像出力）は別のブラウザプロセスで動くため、
 * BroadcastChannel では届かない。この小さな WebSocket サーバーが番組状態を保持し配信する。
 *
 * - 127.0.0.1 のみで待ち受け（外部ネットワークに公開しない / §17）
 * - 最後の状態を data/state.json に保存し、再起動後に復元する（§16 / §22 FAILURE TEST）
 * - 将来: Claude API プロキシ (APIキーをブラウザに渡さない)、SQLite、FFmpeg ジョブをここへ追加
 */
import { createServer } from 'node:http'
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { WebSocketServer, type WebSocket } from 'ws'
import { RELAY_DEFAULT_PORT, RELAY_PATH, type ClientRole, type ServerMessage, type StudioState } from '../shared/protocol.ts'
import { initialState, isClientMessage, reduce } from '../shared/state.ts'
import { parseSceneCommand } from '../shared/scene.ts'

const PORT = Number(process.env.ORIGIN_RELAY_PORT) || RELAY_DEFAULT_PORT
const HOST = '127.0.0.1'
const STATE_FILE = resolve(process.env.ORIGIN_DATA_DIR ?? 'data', 'state.json')

function loadState(): StudioState {
  try {
    const saved = JSON.parse(readFileSync(STATE_FILE, 'utf8')) as Partial<StudioState>
    const parsed = parseSceneCommand(saved.program)
    if (parsed.ok) return { program: parsed.value, revision: Number(saved.revision) || 0, updatedAt: Date.now() }
  } catch {
    /* 初回起動 or 破損 → 初期状態 */
  }
  return initialState()
}

let saveTimer: NodeJS.Timeout | undefined
function saveState(s: StudioState) {
  clearTimeout(saveTimer)
  saveTimer = setTimeout(() => {
    try {
      mkdirSync(dirname(STATE_FILE), { recursive: true })
      const tmp = STATE_FILE + '.tmp'
      writeFileSync(tmp, JSON.stringify(s, null, 2))
      renameSync(tmp, STATE_FILE) // 書き込み途中のクラッシュで壊さない
    } catch (e) {
      console.warn('[relay] 状態の保存に失敗:', (e as Error).message)
    }
  }, 250)
}

let state = loadState()
const roles = new Map<WebSocket, ClientRole>()

const http = createServer((req, res) => {
  if (req.url === '/health') {
    res.writeHead(200, { 'content-type': 'application/json', 'access-control-allow-origin': '*' })
    res.end(JSON.stringify({ ok: true, revision: state.revision, clients: roles.size }))
    return
  }
  res.writeHead(404).end()
})

const wss = new WebSocketServer({ server: http, path: RELAY_PATH, maxPayload: 256 * 1024 })

function send(ws: WebSocket, msg: ServerMessage) {
  if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg))
}
function broadcast(msg: ServerMessage) {
  for (const ws of wss.clients) send(ws, msg)
}
function peers(): ServerMessage {
  const p: Record<ClientRole, number> = { control: 0, output: 0, preview: 0 }
  for (const r of roles.values()) p[r]++
  return { type: 'peers', peers: p }
}

wss.on('connection', (ws, req) => {
  // 同一マシン上のページ以外からの接続を拒否（ブラウザの Origin で判定。OBS の CEF も localhost を名乗る）
  const origin = req.headers.origin
  if (origin && !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) {
    ws.close(1008, 'origin not allowed')
    return
  }
  roles.set(ws, 'control')
  send(ws, { type: 'state', state })

  ws.on('message', (data) => {
    let msg: unknown
    try {
      msg = JSON.parse(String(data))
    } catch {
      return
    }
    if (!isClientMessage(msg)) return
    if (msg.type === 'hello') {
      roles.set(ws, msg.role)
      broadcast(peers())
      return
    }
    const next = reduce(state, msg)
    if (!next) return
    state = next
    saveState(state)
    broadcast({ type: 'state', state })
  })
  ws.on('close', () => {
    roles.delete(ws)
    broadcast(peers())
  })
  ws.on('error', () => {})
})

http.on('error', (e: NodeJS.ErrnoException) => {
  if (e.code === 'EADDRINUSE') {
    console.error(`[relay] ポート ${PORT} は使用中です。ORIGIN_RELAY_PORT で変更してください。`)
    process.exit(1)
  }
  throw e
})

http.listen(PORT, HOST, () => {
  console.log(`[relay] ORIGIN RELAY  ws://${HOST}:${PORT}${RELAY_PATH}  (revision ${state.revision})`)
})
