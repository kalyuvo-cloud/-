import { spawn, type ChildProcess } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import WebSocket from 'ws'
import type { ServerMessage } from '../shared/protocol.ts'

const PORT = 4399
const URL = `ws://127.0.0.1:${PORT}/relay`
let proc: ChildProcess
let dataDir: string

function startRelay() {
  return new Promise<ChildProcess>((resolve, reject) => {
    const p = spawn(process.execPath, ['server/index.ts'], {
      env: { ...process.env, ORIGIN_RELAY_PORT: String(PORT), ORIGIN_DATA_DIR: dataDir, ORIGIN_ASSETS_DIR: join(dataDir, 'ASSETS'), OBS_WS_ENABLED: '0' },
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    p.stdout!.on('data', (d) => String(d).includes('ORIGIN RELAY') && resolve(p))
    p.on('error', reject)
    setTimeout(() => reject(new Error('relay did not start')), 8000)
  })
}

function client(role: 'control' | 'output') {
  return new Promise<{ ws: WebSocket; next: () => Promise<ServerMessage> }>((resolve) => {
    const ws = new WebSocket(URL)
    const queue: ServerMessage[] = []
    const waiters: ((m: ServerMessage) => void)[] = []
    ws.on('message', (d) => {
      const m = JSON.parse(String(d)) as ServerMessage
      if (m.type !== 'state') return
      const w = waiters.shift()
      if (w) w(m)
      else queue.push(m)
    })
    ws.on('open', () => {
      ws.send(JSON.stringify({ type: 'hello', role }))
      resolve({ ws, next: () => (queue.length ? Promise.resolve(queue.shift()!) : new Promise((r) => waiters.push(r))) })
    })
  })
}

beforeAll(async () => {
  dataDir = mkdtempSync(join(tmpdir(), 'origin-relay-'))
  proc = await startRelay()
})
afterAll(() => {
  proc?.kill()
  rmSync(dataDir, { recursive: true, force: true })
})

describe('ORIGIN RELAY', () => {
  it('broadcasts a take from control to output and persists it', async () => {
    const out = await client('output')
    const ctl = await client('control')
    const init = await out.next()
    await ctl.next()
    expect(init.type).toBe('state')

    ctl.ws.send(JSON.stringify({ type: 'take', command: { scene: { subject: 'BIG_BANG', mode: 'cinematic' } } }))
    const m = await out.next()
    if (m.type !== 'state') throw new Error()
    expect(m.state.program.scene.subject).toBe('BIG_BANG')
    expect(m.state.revision).toBe(1)

    // garbage must be ignored, not crash the relay
    ctl.ws.send('not json')
    ctl.ws.send(JSON.stringify({ type: 'take', command: 42 }))

    await new Promise((r) => setTimeout(r, 400))
    const saved = JSON.parse(readFileSync(join(dataDir, 'state.json'), 'utf8'))
    expect(saved.program.scene.subject).toBe('BIG_BANG')

    out.ws.close()
    ctl.ws.close()
  })

  it('restores state after restart', async () => {
    proc.kill()
    await new Promise((r) => setTimeout(r, 300))
    proc = await startRelay()
    const c = await client('output')
    const m = await c.next()
    if (m.type !== 'state') throw new Error()
    expect(m.state.program.scene.subject).toBe('BIG_BANG')
    c.ws.close()
  })

  it('rejects non-local origins', async () => {
    const ws = new WebSocket(URL, { headers: { origin: 'https://evil.example' } })
    const code = await new Promise<number>((r) => ws.on('close', (c) => r(c)))
    expect(code).toBe(1008)
  })
})
