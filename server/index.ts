/**
 * ORIGIN RELAY — ローカル状態リレー + ORIGIN LIVE（OBS 連携）
 *
 * 操作パネルと OBS ブラウザソース（映像出力）は別のブラウザプロセスで動くため、
 * BroadcastChannel では届かない。この小さな WebSocket サーバーが番組状態を保持し配信する。
 *
 * - 127.0.0.1 のみで待ち受け（外部ネットワークに公開しない / §17）
 * - 最後の状態を data/state.json に保存し、再起動後に復元する（§16 / §22 FAILURE TEST）
 * - OBS WebSocket へはここだけが接続する（パスワードは .env の OBS_WS_PASSWORD）
 * - 録画メタデータと録画中の映像切替ログを data/recordings.json に保存
 * - ORIGIN DIRECTOR: 演出モード・提案キュー（data/director.json）、シーンリスト・保存図解（data/library.json）
 * - ORIGIN EDITOR（PHASE 6）: 編集プロジェクト（data/edits/）と FFmpeg 書き出し（EXPORTS/）（server/editor.ts）
 * - AI 解析（PHASE 5）: 操作者が入力した会話テキストを Claude API で解析し、提案キューへ（server/ai.ts）
 */
import { createServer } from 'node:http'
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { WebSocketServer, type WebSocket } from 'ws'
import { RELAY_DEFAULT_PORT, RELAY_PATH, type ClientMessage, type ClientRole, type ServerMessage, type StudioState } from '../shared/protocol.ts'
import { isClientMessage, reduce, restoreState } from '../shared/state.ts'
import { graphicKey } from '../shared/graphics.ts'
import { isDirectorAction, type Proposal } from '../shared/director.ts'
import { isObsAction } from '../shared/obs.ts'
import { ObsController } from './obs.ts'
import { RecordingLog } from './recordings.ts'
import { AssetLibrary } from './assets.ts'
import { createAssetRoutes } from './http-assets.ts'
import { Director, DirectorError } from './director.ts'
import { createLibraryRoutes, LibraryStore } from './library.ts'
import { EditorService } from './editor.ts'
import { ArchiveStore } from './archive.ts'
import { AiDirector, AiError, type Effort } from './ai.ts'
import { isAiAction } from '../shared/ai.ts'

const PORT = Number(process.env.ORIGIN_RELAY_PORT) || RELAY_DEFAULT_PORT
const HOST = '127.0.0.1'
const DATA_DIR = resolve(process.env.ORIGIN_DATA_DIR ?? 'data')
const STATE_FILE = resolve(DATA_DIR, 'state.json')
const OBS_URL = process.env.OBS_WS_URL || 'ws://127.0.0.1:4455'
const OBS_ENABLED = process.env.OBS_WS_ENABLED !== '0'
const num = (v: string | undefined, d: number) => (v !== undefined && v !== '' && Number.isFinite(Number(v)) ? Number(v) : d)

function loadState(): StudioState {
  let saved: unknown
  try {
    saved = JSON.parse(readFileSync(STATE_FILE, 'utf8'))
  } catch {
    /* 初回起動 or 破損 → 初期状態 */
  }
  return restoreState(saved)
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
const recentReports = new Map<string, number>()

// ───────────────────────── OBS / recordings ─────────────────────────

const recordings = new RecordingLog(resolve(DATA_DIR, 'recordings.json'), (list) => {
  broadcast({ type: 'recordings', recordings: list.slice(0, 50) }, 'control')
  archive?.scheduleSync()
})
/** ORIGIN ARCHIVE（PHASE 7）。下で作成する（録画ログ・素材・書き出しの変更で索引を更新） */
let archive: ArchiveStore | null = null

let reconciled = false
const obs = new ObsController({
  url: OBS_URL,
  password: process.env.OBS_WS_PASSWORD,
  diskWarnGB: num(process.env.ORIGIN_DISK_WARN_GB, 30),
  diskCriticalGB: num(process.env.ORIGIN_DISK_CRITICAL_GB, 10),
  diskAutoStopGB: num(process.env.ORIGIN_DISK_AUTOSTOP_GB, 2),
  onStatus: (s) => {
    if (s.connection === 'connected' && !reconciled) {
      reconciled = true
      recordings.reconcile(s.recording.active, state.program, state.graphic)
    }
    if (s.connection !== 'connected') reconciled = false
    broadcast({ type: 'obs', status: s }, 'control')
  },
  onMeters: (levels) => broadcast({ type: 'meters', levels }, 'control'),
  onRecordState: (e) => {
    if (e.state === 'started') recordings.start(e.outputPath, state.program, 'start', state.graphic)
    else if (e.state === 'stopped') recordings.stop(e.outputPath)
    else recordings.event(e.state)
  },
  onNotice: (level, message) => {
    console.log(`[obs] ${message}`)
    broadcast({ type: 'notice', level, message }, 'control')
  },
})

// ───────────────────────── assets ─────────────────────────

const assets = new AssetLibrary(process.env.ORIGIN_ASSETS_DIR ?? 'ASSETS', DATA_DIR)
try {
  assets.ensureStructure()
} catch (e) {
  console.warn('[relay] ASSETS フォルダを作成できません:', (e as Error).message)
}
const assetRoutes = createAssetRoutes(assets, {
  maxUploadBytes: num(process.env.ORIGIN_MAX_UPLOAD_GB, 8) * 1024 ** 3,
  onChange: () => {
    broadcast({ type: 'assets-changed' })
    archive?.scheduleSync()
  },
})

// ───────────────────────── director / library ─────────────────────────

/** 状態を進めて保存・録画ログ・配信する（人間の操作も AI 提案の実行も必ずここを通る） */
function commit(next: StudioState) {
  const prev = state
  state = next
  saveState(state)
  const p = prev.program
  const n = state.program
  if (p !== n && (p.scene !== n.scene || p.visual !== n.visual || n.overlay.visible !== p.overlay.visible || n.overlay.title !== p.overlay.title)) {
    recordings.logScene(n)
  }
  if (graphicKey(prev.graphic) !== graphicKey(state.graphic)) recordings.logGraphic(state.graphic)
  broadcast({ type: 'state', state })
}

const director = new Director({
  file: resolve(DATA_DIR, 'director.json'),
  take: (p: Proposal) => {
    const next = reduce(state, { type: 'take', command: p.command, ...(p.graphic !== undefined ? { graphic: p.graphic } : {}) })
    if (next) commit(next)
  },
  onChange: (status) => broadcast({ type: 'director', status }, 'control'),
  onNotice: (level, message) => broadcast({ type: 'notice', level, message }, 'control'),
  autoGuard: (p) => {
    if (p.command.source_required) return '出典の登録が必要なシーンです'
    const id = p.command.scene.asset_id
    if (id) {
      const a = assets.get(id)
      if (!a) return '素材が見つかりません'
      if (!a.publishable) return '権利未確認（公開不可）の素材を使う提案です'
    }
    return null
  },
})

const EFFORTS: Effort[] = ['low', 'medium', 'high', 'xhigh', 'max']
const ai = new AiDirector({
  file: resolve(DATA_DIR, 'ai.json'),
  model: process.env.ORIGIN_AI_MODEL || 'claude-opus-5-5',
  effort: EFFORTS.includes(process.env.ORIGIN_AI_EFFORT as Effort) ? (process.env.ORIGIN_AI_EFFORT as Effort) : 'medium',
  minIntervalSec: Math.max(5, num(process.env.ORIGIN_AI_MIN_INTERVAL_SEC, 20)),
  baseURL: process.env.ORIGIN_AI_BASE_URL || undefined,
  getContext: () => ({ program: state.program, graphic: state.graphic, directorMode: director.status().mode, assets: assets.list() }),
  propose: (command, graphic, reason) => director.propose(command, graphic, reason, 'ai').id,
  onChange: (status) => broadcast({ type: 'ai', status }, 'control'),
  onNotice: (level, message) => broadcast({ type: 'notice', level, message }, 'control'),
  // 操作者が「アーカイブに保存」を押したときだけ呼ばれる（自動では保存しない）
  archive: (req) => {
    if (!archive) throw new Error('ARCHIVE を開けませんでした')
    const a = archive
    const last = req.analyses[0]
    // 前回保存したセッションが削除されていれば新しく作る
    const reuse = req.sessionId && a.sessions().some((s) => s.id === req.sessionId) ? req.sessionId : undefined
    const sessionId =
      reuse ??
      a.createSession({ projectId: req.projectId ?? null, topic: req.topic?.trim() || last?.theme || 'STUDIO の会話', startedAt: req.transcript[0] ? new Date(req.transcript[0].at).toISOString() : undefined }).id
    const added = a.addConversations(
      sessionId,
      req.transcript.map((t) => ({ speaker: t.speaker, content: t.text, timestamp: new Date(t.at).toISOString(), extId: t.id })),
      'ai-panel',
    )
    // 解析結果（テーマ・概念・キーワード）を探究マップへ、要出典の主張を「発見」へ
    let topics = 0
    let claims = 0
    const existing = new Set(a.findings(sessionId).map((f) => f.text))
    for (const an of req.analyses) {
      const theme = an.theme ? a.ensureTopic(an.theme, 'THEME', null, null, sessionId) : null
      for (const c of an.concepts) if (a.ensureTopic(c.name, 'CONCEPT', c.kind === 'PHILOSOPHY' ? 'PHILOSOPHY' : null, theme, sessionId)) topics++
      for (const k of an.keywords) if (a.ensureTopic(k.text, 'KEYWORD', k.knowledge ?? null, theme, sessionId)) topics++
      for (const claim of an.claimsNeedingSource) {
        if (existing.has(claim)) continue
        existing.add(claim)
        a.createFinding({ sessionId, text: claim, knowledge: 'UNKNOWN', needsSource: true })
        claims++
      }
    }
    broadcast({ type: 'archive-changed', what: 'all' }, 'control')
    return { sessionId, message: `ARCHIVE に保存しました（発言 ${added} 件を追加${topics ? `・マップ ${topics} 語` : ''}${claims ? `・要出典 ${claims} 件` : ''}）` }
  },
})

const editor = new EditorService({
  dataDir: DATA_DIR,
  exportDir: resolve(process.env.ORIGIN_EXPORT_DIR ?? 'EXPORTS'),
  assets,
  recordings: () => recordings.list(),
  isRecording: () => obs.getStatus().recording.active,
  onJobs: (jobs) => {
    broadcast({ type: 'edit-jobs', jobs }, 'control')
    archive?.scheduleSync()
  },
  onProjectChanged: (id, rev) => broadcast({ type: 'edit-changed', id, rev }, 'control'),
})
const editorRoutes = editor.routes()

try {
  archive = new ArchiveStore({
    dataDir: DATA_DIR,
    recordings: () => recordings.list(),
    assets: () => assets.list(),
    jobs: () => editor.jobList(),
    editProject: (id) => {
      try {
        return editor.get(id)
      } catch {
        return null
      }
    },
    onChange: (what) => broadcast({ type: 'archive-changed', what }, 'control'),
  })
} catch (e) {
  // ARCHIVE が開けなくても収録・映像・編集は止めない
  console.warn('[relay] ARCHIVE (SQLite) を開けません:', (e as Error).message)
}
const archiveRoutes = archive?.routes() ?? null

const library = new LibraryStore(resolve(DATA_DIR, 'library.json'))
const libraryRoutes = createLibraryRoutes(library, (rev) => broadcast({ type: 'library-changed', rev }, 'control'))

// ───────────────────────── HTTP / WS ─────────────────────────

const http = createServer(async (req, res) => {
  if (await assetRoutes(req, res)) return
  if (await libraryRoutes(req, res)) return
  if (await editorRoutes(req, res)) return
  if (archiveRoutes && (await archiveRoutes(req, res))) return
  if (req.url === '/health') {
    res.writeHead(200, { 'content-type': 'application/json', 'access-control-allow-origin': '*' })
    res.end(
      JSON.stringify({
        ok: true,
        revision: state.revision,
        clients: roles.size,
        obs: obs.getStatus().connection,
        recording: obs.getStatus().recording.active,
      }),
    )
    return
  }
  res.writeHead(404).end()
})

const wss = new WebSocketServer({ server: http, path: RELAY_PATH, maxPayload: 256 * 1024 })

function send(ws: WebSocket, msg: ServerMessage) {
  if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg))
}
/** onlyRole を指定すると、その役割のクライアントだけに送る（OBS 出力に不要な情報を流さない） */
function broadcast(msg: ServerMessage, onlyRole?: ClientRole) {
  const data = JSON.stringify(msg)
  for (const ws of wss.clients) {
    if (onlyRole && roles.get(ws) !== onlyRole) continue
    if (ws.readyState === ws.OPEN) ws.send(data)
  }
}
function peers(): ServerMessage {
  const p: Record<ClientRole, number> = { control: 0, output: 0, preview: 0 }
  for (const r of roles.values()) p[r]++
  return { type: 'peers', peers: p }
}

async function handleObs(ws: WebSocket, msg: Extract<ClientMessage, { type: 'obs' }>) {
  const requestId = String(msg.requestId ?? '')
  if (!isObsAction(msg.command)) {
    send(ws, { type: 'obs-result', requestId, ok: false, error: '不明な OBS 操作です' })
    return
  }
  if (!OBS_ENABLED && msg.command.action !== 'reconnect') {
    send(ws, { type: 'obs-result', requestId, ok: false, error: 'OBS 連携は無効です（OBS_WS_ENABLED=0）' })
    return
  }
  try {
    const message = await obs.run(msg.command)
    send(ws, { type: 'obs-result', requestId, ok: true, message })
  } catch (e) {
    const err = e as Error & { code?: number }
    send(ws, { type: 'obs-result', requestId, ok: false, error: err.message || 'OBS 操作に失敗しました' })
  }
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
      const role: ClientRole = msg.role === 'output' || msg.role === 'preview' ? msg.role : 'control'
      roles.set(ws, role)
      if (role === 'control') {
        send(ws, { type: 'obs', status: obs.getStatus() })
        send(ws, { type: 'recordings', recordings: recordings.list().slice(0, 50) })
        send(ws, { type: 'director', status: director.status() })
        send(ws, { type: 'ai', status: ai.status() })
        send(ws, { type: 'edit-jobs', jobs: editor.jobList() })
      }
      broadcast(peers())
      return
    }
    if (msg.type === 'report') {
      const level = msg.level === 'error' ? 'error' : 'warn'
      const message = `映像出力: ${String(msg.message).slice(0, 300)}`
      // プレビューと OBS 出力の両方から同じ報告が来るので短時間の重複は 1 回にまとめる
      const now = Date.now()
      if (recentReports.get(message)! > now - 5000) return
      recentReports.set(message, now)
      if (recentReports.size > 50) recentReports.clear()
      console.warn(`[output] ${message}`)
      broadcast({ type: 'notice', level, message }, 'control')
      return
    }
    if (msg.type === 'obs') {
      if (roles.get(ws) !== 'control') return // 出力ページからの操作は受け付けない
      void handleObs(ws, msg)
      return
    }
    if (roles.get(ws) !== 'control') return // 出力ページ（OBS）からの状態変更は受け付けない
    if (msg.type === 'director') {
      if (!isDirectorAction(msg.command)) return
      try {
        director.handle(msg.command)
      } catch (e) {
        if (!(e instanceof DirectorError)) console.warn('[director]', e)
        send(ws, { type: 'notice', level: 'warn', message: `DIRECTOR: ${(e as Error).message}` })
      }
      return
    }
    if (msg.type === 'ai') {
      if (!isAiAction(msg.command)) return
      try {
        ai.handle(msg.command)
      } catch (e) {
        if (!(e instanceof AiError)) console.warn('[ai]', e)
        send(ws, { type: 'notice', level: 'warn', message: `AI: ${(e as Error).message}` })
      }
      return
    }
    const next = reduce(state, msg)
    if (!next) return
    // 人間が映像を切り替えた → AUTO はしばらく上書きしない
    if (msg.type === 'take' || msg.type === 'take-cue') director.noteManualTake()
    commit(next)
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
  void assets.scan().then((list) =>
    console.log(`[relay] ASSETS ${assets.root} — ${list.length} 件${assets.ffprobe ? '' : '（ffprobe なし: 動画の長さは取得できません）'}`),
  )
  if (OBS_ENABLED) {
    console.log(`[relay] OBS WebSocket → ${OBS_URL}${process.env.OBS_WS_PASSWORD ? '（パスワードあり）' : '（パスワードなし）'}`)
    obs.start()
  } else {
    console.log('[relay] OBS 連携は無効です（OBS_WS_ENABLED=0）')
  }
  const st = ai.status()
  console.log(`[relay] AI 解析 (Claude API) — ${st.model} / effort ${st.effort}${st.configured === 'yes' ? '' : '（認証情報が未設定: .env の ANTHROPIC_API_KEY または ant auth login）'}`)
})

// 終了時は OBS の録画を止めない（録画は OBS 側で継続させ、データを守る）
for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sig, () => {
    director.dispose()
    ai.dispose()
    editor.dispose()
    archive?.dispose()
    void obs.stop().finally(() => process.exit(0))
    setTimeout(() => process.exit(0), 1000).unref()
  })
}
