/**
 * ORIGIN LIVE 結合テスト: リレー ⇄ Mock OBS（obs-websocket v5）
 */
import { spawn, type ChildProcess } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import WebSocket from 'ws'
import type { ObsStatus, RecordingEntry } from '../shared/obs.ts'
import type { ServerMessage } from '../shared/protocol.ts'
import { startMockObs } from '../server/mock-obs.ts'

const RELAY_PORT = 4398
const OBS_PORT = 4498
const PASSWORD = 'origin-test-pw'

let relay: ChildProcess
let mock: ReturnType<typeof startMockObs>
let dataDir: string

function startRelay(env: Record<string, string>) {
  return new Promise<ChildProcess>((resolve, reject) => {
    const p = spawn(process.execPath, ['server/index.ts'], {
      env: { ...process.env, ORIGIN_RELAY_PORT: String(RELAY_PORT), ORIGIN_DATA_DIR: dataDir, ORIGIN_ASSETS_DIR: join(dataDir, 'ASSETS'), ...env },
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    p.stdout!.on('data', (d) => String(d).includes('ORIGIN RELAY') && resolve(p))
    p.on('error', reject)
    setTimeout(() => reject(new Error('relay did not start')), 8000)
  })
}

class Client {
  ws!: WebSocket
  obs: ObsStatus | null = null
  recordings: RecordingEntry[] = []
  meters = 0
  notices: string[] = []
  private waiters: { pred: () => boolean; resolve: () => void }[] = []
  private results = new Map<string, (m: Extract<ServerMessage, { type: 'obs-result' }>) => void>()
  private seq = 0

  open() {
    return new Promise<void>((resolve) => {
      this.ws = new WebSocket(`ws://127.0.0.1:${RELAY_PORT}/relay`)
      this.ws.on('message', (d) => {
        const m = JSON.parse(String(d)) as ServerMessage
        if (m.type === 'obs') this.obs = m.status
        if (m.type === 'recordings') this.recordings = m.recordings
        if (m.type === 'meters') this.meters++
        if (m.type === 'notice') this.notices.push(m.message)
        if (m.type === 'obs-result') this.results.get(m.requestId)?.(m)
        this.waiters = this.waiters.filter((w) => (w.pred() ? (w.resolve(), false) : true))
      })
      this.ws.on('open', () => {
        this.ws.send(JSON.stringify({ type: 'hello', role: 'control' }))
        resolve()
      })
    })
  }
  until(pred: () => boolean, ms = 6000) {
    if (pred()) return Promise.resolve()
    return new Promise<void>((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('timeout waiting for condition')), ms)
      this.waiters.push({ pred, resolve: () => (clearTimeout(t), resolve()) })
    })
  }
  call(command: Record<string, unknown>) {
    const requestId = `r${++this.seq}`
    return new Promise<Extract<ServerMessage, { type: 'obs-result' }>>((resolve) => {
      this.results.set(requestId, resolve)
      this.ws.send(JSON.stringify({ type: 'obs', requestId, command }))
    })
  }
  take(subject: string, title = '') {
    this.ws.send(JSON.stringify({ type: 'take', command: { scene: { subject }, overlay: { title, visible: !!title } } }))
  }
}

beforeAll(async () => {
  dataDir = mkdtempSync(join(tmpdir(), 'origin-live-'))
  mock = startMockObs({ port: OBS_PORT, password: PASSWORD, recordDirectory: dataDir, meterInterval: 30 })
  relay = await startRelay({ OBS_WS_URL: `ws://127.0.0.1:${OBS_PORT}`, OBS_WS_PASSWORD: PASSWORD })
})
afterAll(async () => {
  relay?.kill()
  await mock?.close()
  rmSync(dataDir, { recursive: true, force: true })
})

describe('ORIGIN LIVE — OBS 連携', () => {
  const c = new Client()

  it('connects to OBS with password auth and reports status', async () => {
    await c.open()
    await c.until(() => c.obs?.connection === 'connected')
    expect(c.obs!.obsVersion).toContain('31.0.0-mock')
    expect(c.obs!.scenes).toContain('Scene')
    expect(c.obs!.audio.map((a) => a.name)).toEqual(['Mic/Aux', 'Desktop Audio'])
    await c.until(() => c.obs!.disk.level !== 'unknown')
    expect(c.obs!.disk.path).toBe(dataDir)
    expect(c.obs!.studioSceneReady).toBe(false)
  })

  it('streams audio meters to control clients (throttled)', async () => {
    const before = c.meters
    await new Promise((r) => setTimeout(r, 600))
    const n = c.meters - before
    expect(n).toBeGreaterThan(2)
    expect(n).toBeLessThan(10) // 100ms 間隔に間引かれている（mock は 30ms 間隔）
  })

  it('sets up the ORIGIN STUDIO scene idempotently', async () => {
    const layout = { outputUrl: 'http://127.0.0.1:5173/output.html', width: 1920, height: 1080, leftWidth: 806 }
    const r1 = await c.call({ action: 'setupStudio', layout, applyVideoSettings: true })
    expect(r1.ok).toBe(true)
    const r2 = await c.call({ action: 'setupStudio', layout, applyVideoSettings: true })
    expect(r2.ok).toBe(true)

    const items = mock.state.scenes.get('ORIGIN STUDIO')!
    expect(items.map((i) => i.source).sort()).toEqual(['Claude 公式画面', 'ORIGIN VISUAL'])
    const visual = items.find((i) => i.source === 'ORIGIN VISUAL')!
    expect(visual.transform.positionX).toBe(806)
    const claude = items.find((i) => i.source === 'Claude 公式画面')!
    expect(claude.transform.boundsWidth).toBe(806)
    expect(mock.state.inputs.get('ORIGIN VISUAL')!.settings).toMatchObject({ url: layout.outputUrl, width: 1114, height: 1080 })
    expect(mock.state.video).toMatchObject({ baseWidth: 1920, baseHeight: 1080, outputWidth: 1920, fpsNumerator: 30 })
    expect(mock.state.current).toBe('ORIGIN STUDIO')
    await c.until(() => c.obs!.studioSceneReady && c.obs!.currentScene === 'ORIGIN STUDIO')
  })

  it('toggles scene item visibility and mute', async () => {
    const item = c.obs!.sceneItems.find((i) => i.name === 'ORIGIN VISUAL')!
    expect((await c.call({ action: 'setItemEnabled', itemId: item.id, enabled: false })).ok).toBe(true)
    await c.until(() => c.obs!.sceneItems.find((i) => i.id === item.id)?.enabled === false)
    await c.call({ action: 'setItemEnabled', itemId: item.id, enabled: true })
    await c.call({ action: 'setMute', input: 'Mic/Aux', muted: true })
    await c.until(() => c.obs!.audio.find((a) => a.name === 'Mic/Aux')?.muted === true)
  })

  it('records: start → scene log → pause/resume → stop, with metadata', async () => {
    expect((await c.call({ action: 'startRecord' })).ok).toBe(true)
    await c.until(() => c.obs!.recording.active)
    await c.until(() => c.recordings[0]?.status === 'recording')

    c.take('BIG_BANG', '宇宙の誕生')
    await c.until(() => (c.recordings[0]?.scenes.length ?? 0) >= 2)
    c.ws.send(JSON.stringify({ type: 'graphic', graphic: { kind: 'TIMELINE', title: '宇宙の年表', items: ['約138億年前'] } }))
    await c.until(() => (c.recordings[0]?.graphics?.length ?? 0) >= 1)

    await c.call({ action: 'pauseRecord' })
    await c.until(() => c.obs!.recording.paused)
    await c.call({ action: 'resumeRecord' })
    await c.until(() => !c.obs!.recording.paused)

    // second start must not fail hard
    const again = await c.call({ action: 'startRecord' })
    expect(again.ok).toBe(true)
    expect(again.message).toContain('既に録画中')

    await c.until(() => c.obs!.recording.timecode !== '00:00:00', 3000)

    const stop = await c.call({ action: 'stopRecord' })
    expect(stop.ok).toBe(true)
    await c.until(() => c.recordings[0]?.status === 'completed')

    const rec = c.recordings[0]
    expect(rec.filename).toMatch(/^origin-mock-\d+\.mkv$/)
    expect(rec.duration_ms).toBeGreaterThan(1000)
    expect(rec.scenes.at(-1)).toMatchObject({ subject: 'BIG_BANG', title: '宇宙の誕生' })
    expect(rec.events.map((e) => e.type)).toEqual(['start', 'paused', 'resumed', 'stop'])
    expect(rec.graphics?.[0]).toMatchObject({ kind: 'TIMELINE', title: '宇宙の年表' })

    const onDisk = JSON.parse(readFileSync(join(dataDir, 'recordings.json'), 'utf8')) as RecordingEntry[]
    expect(onDisk[0].recording_id).toBe(rec.recording_id)
  })

  it('rejects OBS commands from output clients', async () => {
    const out = new WebSocket(`ws://127.0.0.1:${RELAY_PORT}/relay`)
    await new Promise((r) => out.on('open', r))
    out.send(JSON.stringify({ type: 'hello', role: 'output' }))
    let got = false
    out.on('message', (d) => JSON.parse(String(d)).type === 'obs-result' && (got = true))
    out.send(JSON.stringify({ type: 'obs', requestId: 'x', command: { action: 'startRecord' } }))
    await new Promise((r) => setTimeout(r, 300))
    expect(got).toBe(false)
    expect(mock.state.rec.active).toBe(false)
    out.close()
  })

  it('survives OBS disconnect and reconnects automatically', async () => {
    mock.dropClients()
    await c.until(() => c.obs!.connection !== 'connected')
    const r = await c.call({ action: 'startRecord' })
    expect(r.ok).toBe(false)
    expect(r.error).toContain('接続されていません')
    await c.until(() => c.obs!.connection === 'connected', 8000)
  })

  it('reports auth failure with a wrong password', async () => {
    relay.kill()
    await new Promise((r) => setTimeout(r, 300))
    relay = await startRelay({ OBS_WS_URL: `ws://127.0.0.1:${OBS_PORT}`, OBS_WS_PASSWORD: 'wrong' })
    const c2 = new Client()
    await c2.open()
    await c2.until(() => c2.obs?.connection === 'auth_failed')
    expect(c2.obs!.error).toContain('OBS_WS_PASSWORD')
    c2.ws.close()
  })
})
