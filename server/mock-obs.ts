/**
 * MOCK OBS — obs-websocket v5 プロトコルの最小実装（テスト・デモ用）
 *
 * 実際の OBS がない環境（CI、クラウド開発環境、OBS 未インストールの PC）で
 * ORIGIN LIVE の動作を確認するためのもの。録画ファイルは作らない。
 *
 *   npm run mock-obs            → ws://127.0.0.1:4455（パスワード: MOCK_OBS_PASSWORD, 既定なし）
 *
 * 実装しているのは ORIGIN STUDIO が使うリクエストのみ。
 */
import { createHash, randomBytes } from 'node:crypto'
import { tmpdir } from 'node:os'
import { WebSocketServer, type WebSocket } from 'ws'

interface Item {
  id: number
  source: string
  enabled: boolean
  transform: Record<string, unknown>
}
interface Input {
  kind: string
  settings: Record<string, unknown>
  muted: boolean
  volumeDb: number
  audio: boolean
}

export interface MockObsOptions {
  port: number
  password?: string
  recordDirectory?: string
  /** 入力レベルメーターを送る間隔（ms, 0 で無効） */
  meterInterval?: number
}

const sha = (s: string) => createHash('sha256').update(s).digest('base64')

export function startMockObs(opts: MockObsOptions) {
  const recordDirectory = opts.recordDirectory ?? tmpdir()
  let nextId = 10
  const scenes = new Map<string, Item[]>([
    [
      'Scene',
      [
        { id: 1, source: 'Mic/Aux', enabled: true, transform: {} },
        { id: 2, source: 'Desktop Audio', enabled: true, transform: {} },
      ],
    ],
  ])
  let current = 'Scene'
  const inputs = new Map<string, Input>([
    ['Mic/Aux', { kind: 'wasapi_input_capture', settings: {}, muted: false, volumeDb: 0, audio: true }],
    ['Desktop Audio', { kind: 'wasapi_output_capture', settings: {}, muted: false, volumeDb: -6, audio: true }],
  ])
  let video = { baseWidth: 2560, baseHeight: 1440, outputWidth: 1920, outputHeight: 1080, fpsNumerator: 60, fpsDenominator: 1 }
  const rec = { active: false, paused: false, startedAt: 0, pausedTotal: 0, pausedAt: 0, path: '' }

  const wss = new WebSocketServer({
    host: '127.0.0.1',
    port: opts.port,
    handleProtocols: (protocols) => (protocols.has('obswebsocket.json') ? 'obswebsocket.json' : false),
  })
  const clients = new Set<WebSocket>()

  const emit = (eventType: string, eventData: Record<string, unknown>) => {
    const msg = JSON.stringify({ op: 5, d: { eventType, eventIntent: 0, eventData } })
    for (const c of clients) c.send(msg)
  }
  const sceneList = () =>
    [...scenes.keys()].map((sceneName, i) => ({ sceneName, sceneIndex: i, sceneUuid: `uuid-${sceneName}` }))
  const timecode = () => {
    if (!rec.active) return '00:00:00.000'
    const now = rec.paused ? rec.pausedAt : Date.now()
    const ms = now - rec.startedAt - rec.pausedTotal
    const p = (n: number, w = 2) => String(Math.floor(n)).padStart(w, '0')
    return `${p(ms / 3600000)}:${p((ms / 60000) % 60)}:${p((ms / 1000) % 60)}.${p(ms % 1000, 3)}`
  }
  const recState = (s: string, extra: Record<string, unknown> = {}) =>
    emit('RecordStateChanged', { outputActive: rec.active, outputState: `OBS_WEBSOCKET_OUTPUT_${s}`, outputPath: null, ...extra })

  class ReqError extends Error {
    code: number
    constructor(code: number, m: string) {
      super(m)
      this.code = code
    }
  }
  const need = <T>(v: T | undefined, what: string): T => {
    if (v === undefined) throw new ReqError(600, `${what} not found`)
    return v
  }

  function handle(type: string, d: Record<string, any>): Record<string, unknown> | undefined {
    switch (type) {
      case 'GetVersion':
        return { obsVersion: '31.0.0-mock', obsWebSocketVersion: '5.5.0', rpcVersion: 1, availableRequests: [], supportedImageFormats: [], platform: 'mock' }
      case 'GetSceneList':
        return { currentProgramSceneName: current, currentPreviewSceneName: null, scenes: sceneList() }
      case 'GetCurrentProgramScene':
        return { currentProgramSceneName: current, sceneName: current }
      case 'SetCurrentProgramScene':
        need(scenes.get(d.sceneName), 'scene')
        current = d.sceneName
        emit('CurrentProgramSceneChanged', { sceneName: current })
        return
      case 'CreateScene':
        if (scenes.has(d.sceneName)) throw new ReqError(601, 'scene exists')
        scenes.set(d.sceneName, [])
        emit('SceneListChanged', { scenes: sceneList() })
        return { sceneUuid: `uuid-${d.sceneName}` }
      case 'GetSceneItemList':
        return {
          sceneItems: need(scenes.get(d.sceneName), 'scene').map((i, idx) => ({
            sceneItemId: i.id,
            sourceName: i.source,
            sceneItemEnabled: i.enabled,
            sceneItemIndex: idx,
            sceneItemTransform: i.transform,
          })),
        }
      case 'SetSceneItemEnabled': {
        const it = need(need(scenes.get(d.sceneName), 'scene').find((i) => i.id === d.sceneItemId), 'item')
        it.enabled = d.sceneItemEnabled
        emit('SceneItemEnableStateChanged', { sceneName: d.sceneName, sceneItemId: it.id, sceneItemEnabled: it.enabled })
        return
      }
      case 'SetSceneItemTransform': {
        const it = need(need(scenes.get(d.sceneName), 'scene').find((i) => i.id === d.sceneItemId), 'item')
        it.transform = { ...it.transform, ...d.sceneItemTransform }
        return
      }
      case 'CreateSceneItem': {
        const list = need(scenes.get(d.sceneName), 'scene')
        need(inputs.get(d.sourceName), 'source')
        const id = nextId++
        list.push({ id, source: d.sourceName, enabled: d.sceneItemEnabled ?? true, transform: {} })
        emit('SceneItemCreated', { sceneName: d.sceneName, sourceName: d.sourceName, sceneItemId: id })
        return { sceneItemId: id }
      }
      case 'GetInputList':
        return { inputs: [...inputs.entries()].map(([inputName, i]) => ({ inputName, inputKind: i.kind, unversionedInputKind: i.kind })) }
      case 'GetInputKindList':
        return { inputKinds: ['browser_source', 'window_capture', 'monitor_capture', 'wasapi_input_capture'] }
      case 'CreateInput': {
        if (inputs.has(d.inputName)) throw new ReqError(601, 'input exists')
        const list = need(scenes.get(d.sceneName), 'scene')
        inputs.set(d.inputName, { kind: d.inputKind, settings: d.inputSettings ?? {}, muted: false, volumeDb: 0, audio: false })
        const id = nextId++
        list.push({ id, source: d.inputName, enabled: true, transform: {} })
        emit('InputCreated', { inputName: d.inputName, inputKind: d.inputKind })
        emit('SceneItemCreated', { sceneName: d.sceneName, sourceName: d.inputName, sceneItemId: id })
        return { inputUuid: `uuid-${d.inputName}`, sceneItemId: id }
      }
      case 'GetInputSettings': {
        const i = need(inputs.get(d.inputName), 'input')
        return { inputSettings: i.settings, inputKind: i.kind }
      }
      case 'SetInputSettings': {
        const i = need(inputs.get(d.inputName), 'input')
        i.settings = d.overlay === false ? d.inputSettings : { ...i.settings, ...d.inputSettings }
        return
      }
      case 'GetInputMute': {
        const i = need(inputs.get(d.inputName), 'input')
        if (!i.audio) throw new ReqError(604, 'no audio')
        return { inputMuted: i.muted }
      }
      case 'SetInputMute': {
        const i = need(inputs.get(d.inputName), 'input')
        i.muted = d.inputMuted
        emit('InputMuteStateChanged', { inputName: d.inputName, inputMuted: i.muted })
        return
      }
      case 'GetInputVolume': {
        const i = need(inputs.get(d.inputName), 'input')
        if (!i.audio) throw new ReqError(604, 'no audio')
        return { inputVolumeDb: i.volumeDb, inputVolumeMul: Math.pow(10, i.volumeDb / 20) }
      }
      case 'GetVideoSettings':
        return video
      case 'SetVideoSettings':
        if (rec.active) throw new ReqError(500, 'output running')
        video = { ...video, ...d }
        return
      case 'GetRecordDirectory':
        return { recordDirectory }
      case 'GetRecordStatus':
        return {
          outputActive: rec.active,
          outputPaused: rec.paused,
          outputTimecode: timecode(),
          outputDuration: 0,
          outputBytes: 0,
        }
      case 'StartRecord':
        if (rec.active) throw new ReqError(500, 'already active')
        Object.assign(rec, { active: true, paused: false, startedAt: Date.now(), pausedTotal: 0, path: `${recordDirectory}/origin-mock-${Date.now()}.mkv` })
        recState('STARTING')
        setTimeout(() => recState('STARTED', { outputPath: rec.path }), 50)
        return
      case 'StopRecord': {
        if (!rec.active) throw new ReqError(501, 'not active')
        const path = rec.path
        rec.active = false
        rec.paused = false
        recState('STOPPING')
        setTimeout(() => recState('STOPPED', { outputPath: path }), 50)
        return { outputPath: path }
      }
      case 'PauseRecord':
        if (!rec.active || rec.paused) throw new ReqError(501, 'not running')
        rec.paused = true
        rec.pausedAt = Date.now()
        recState('PAUSED')
        return
      case 'ResumeRecord':
        if (!rec.paused) throw new ReqError(501, 'not paused')
        rec.paused = false
        rec.pausedTotal += Date.now() - rec.pausedAt
        recState('RESUMED')
        return
      default:
        throw new ReqError(204, `unknown request ${type}`)
    }
  }

  wss.on('connection', (ws) => {
    const salt = randomBytes(16).toString('base64')
    const challenge = randomBytes(16).toString('base64')
    let identified = false
    ws.send(
      JSON.stringify({
        op: 0,
        d: {
          obsWebSocketVersion: '5.5.0',
          rpcVersion: 1,
          ...(opts.password ? { authentication: { salt, challenge } } : {}),
        },
      }),
    )
    ws.on('message', (raw) => {
      let m: { op: number; d: Record<string, any> }
      try {
        m = JSON.parse(String(raw))
      } catch {
        return
      }
      if (m.op === 1) {
        if (opts.password) {
          const expected = sha(sha(opts.password + salt) + challenge)
          if (m.d.authentication !== expected) {
            ws.close(4009, 'Authentication failed.')
            return
          }
        }
        identified = true
        clients.add(ws)
        ws.send(JSON.stringify({ op: 2, d: { negotiatedRpcVersion: 1 } }))
        return
      }
      if (!identified) {
        ws.close(4007, 'Not identified')
        return
      }
      if (m.op === 6) {
        const { requestType, requestId, requestData } = m.d
        let responseData: Record<string, unknown> | undefined
        let requestStatus: Record<string, unknown> = { result: true, code: 100 }
        try {
          responseData = handle(requestType, requestData ?? {})
        } catch (e) {
          const err = e as { code?: number; message: string }
          requestStatus = { result: false, code: err.code ?? 500, comment: err.message }
        }
        ws.send(JSON.stringify({ op: 7, d: { requestType, requestId, requestStatus, ...(responseData ? { responseData } : {}) } }))
      }
    })
    ws.on('close', () => clients.delete(ws))
  })

  let meterTimer: NodeJS.Timeout | undefined
  if (opts.meterInterval) {
    meterTimer = setInterval(() => {
      const t = Date.now() / 1000
      emit('InputVolumeMeters', {
        inputs: [...inputs.entries()]
          .filter(([, i]) => i.audio)
          .map(([inputName, i], k) => {
            const level = i.muted ? 0 : Math.abs(Math.sin(t * (1.3 + k) + k)) * 0.5 * Math.random() + 0.02
            return { inputName, inputLevelsMul: [[level * 0.7, level, level], [level * 0.6, level * 0.9, level]] }
          }),
      })
    }, opts.meterInterval)
  }

  return {
    wss,
    state: { scenes, inputs, rec, get video() { return video }, get current() { return current } },
    /** テスト用: 全クライアントを切断 */
    dropClients: () => {
      for (const c of clients) c.terminate()
    },
    close: () =>
      new Promise<void>((r) => {
        clearInterval(meterTimer)
        for (const c of wss.clients) c.terminate()
        wss.close(() => r())
      }),
  }
}

// CLI
if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith('mock-obs.ts')) {
  const port = Number(process.env.MOCK_OBS_PORT) || 4455
  startMockObs({ port, password: process.env.MOCK_OBS_PASSWORD || undefined, meterInterval: 50 })
  console.log(`[mock-obs] obs-websocket v5 mock  ws://127.0.0.1:${port}`)
}
