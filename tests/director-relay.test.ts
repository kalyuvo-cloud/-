import { spawn, type ChildProcess } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import WebSocket from 'ws'
import type { ServerMessage } from '../shared/protocol.ts'

const PORT = 4396
const URL = `ws://127.0.0.1:${PORT}/relay`
const API = `http://127.0.0.1:${PORT}/api/library`
let proc: ChildProcess
let dir: string

interface Client {
  ws: WebSocket
  msgs: ServerMessage[]
  send: (m: unknown) => void
  wait: <T extends ServerMessage['type']>(type: T, pred?: (m: Extract<ServerMessage, { type: T }>) => boolean) => Promise<Extract<ServerMessage, { type: T }>>
}

function client(role: 'control' | 'output'): Promise<Client> {
  return new Promise((resolve) => {
    const ws = new WebSocket(URL)
    const msgs: ServerMessage[] = []
    const listeners = new Set<() => void>()
    ws.on('message', (d) => {
      msgs.push(JSON.parse(String(d)) as ServerMessage)
      listeners.forEach((l) => l())
    })
    const wait: Client['wait'] = (type, pred) =>
      new Promise((res, rej) => {
        const check = () => {
          const i = msgs.findIndex((m) => m.type === type && (!pred || pred(m as never)))
          if (i < 0) return false
          const [m] = msgs.splice(i, 1)
          listeners.delete(check as () => void)
          res(m as never)
          return true
        }
        if (check()) return
        listeners.add(check as () => void)
        setTimeout(() => rej(new Error(`timeout waiting for ${type}`)), 4000)
      })
    ws.on('open', () => {
      ws.send(JSON.stringify({ type: 'hello', role }))
      resolve({ ws, msgs, wait, send: (m) => ws.send(JSON.stringify(m)) })
    })
  })
}

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'origin-director-relay-'))
  proc = await new Promise<ChildProcess>((resolve, reject) => {
    const p = spawn(process.execPath, ['server/index.ts'], {
      env: { ...process.env, ORIGIN_RELAY_PORT: String(PORT), ORIGIN_DATA_DIR: dir, ORIGIN_ASSETS_DIR: join(dir, 'ASSETS'), OBS_WS_ENABLED: '0' },
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    p.stdout!.on('data', (d) => String(d).includes('ORIGIN RELAY') && resolve(p))
    p.on('error', reject)
    setTimeout(() => reject(new Error('relay did not start')), 8000)
  })
})
afterAll(() => {
  proc?.kill()
  rmSync(dir, { recursive: true, force: true })
})

describe('ORIGIN DIRECTOR via relay', () => {
  it('graphic layer and CUE → TAKE are broadcast; output pages cannot change state', async () => {
    const ctl = await client('control')
    const out = await client('output')
    await out.wait('state')
    await ctl.wait('state')

    ctl.send({ type: 'graphic', graphic: { kind: 'KEYWORDS', items: ['重力', '時間'] } })
    let s = await out.wait('state', (m) => m.state.graphic !== null)
    expect(s.state.graphic?.items).toHaveLength(2)

    ctl.send({ type: 'cue', cue: { id: 'cue1', label: 'DNA', command: { scene: { subject: 'DNA' } }, graphic: null } })
    s = await out.wait('state', (m) => m.state.cue !== null)
    expect(s.state.program.scene.subject).not.toBe('DNA')

    // 出力ページ（OBS）からの take は無視される
    out.send({ type: 'take-cue', id: 'cue1' })
    out.send({ type: 'graphic', graphic: null })
    await new Promise((r) => setTimeout(r, 200))
    expect(out.msgs.filter((m) => m.type === 'state')).toHaveLength(0)

    ctl.send({ type: 'take-cue', id: 'cue1' })
    s = await out.wait('state', (m) => m.state.cue === null)
    expect(s.state.program.scene.subject).toBe('DNA')
    expect(s.state.graphic).toBeNull()
    ctl.ws.close()
    out.ws.close()
  })

  it('ASSIST: proposals queue and go on air only after approval; MANUAL refuses them', async () => {
    const ctl = await client('control')
    const first = await ctl.wait('director')
    expect(first.status.mode).toBe('ASSIST')

    ctl.send({ type: 'director', command: { action: 'propose', reason: 'テスト', command: { scene: { subject: 'GALAXY_FORMATION' } }, graphic: { kind: 'KEYWORDS', items: ['銀河'] } } })
    const st = await ctl.wait('director', (m) => m.status.proposals.some((p) => p.status === 'pending'))
    const id = st.status.proposals[0].id
    await ctl.wait('state') // 初期状態
    ctl.send({ type: 'director', command: { action: 'approve', id } })
    const s = await ctl.wait('state', (m) => m.state.program.scene.subject === 'GALAXY_FORMATION')
    expect(s.state.graphic?.items[0].text).toBe('銀河')

    ctl.send({ type: 'director', command: { action: 'setMode', mode: 'MANUAL' } })
    await ctl.wait('director', (m) => m.status.mode === 'MANUAL')
    ctl.send({ type: 'director', command: { action: 'propose', command: { scene: { subject: 'X' } } } })
    const n = await ctl.wait('notice')
    expect(n.message).toMatch(/MANUAL/)
    ctl.ws.close()
  })

  it('library API: requires the studio header, validates and detects conflicting saves', async () => {
    const lib = (await (await fetch(API)).json()) as { rev: number }
    expect(lib.rev).toBe(0)
    const body = {
      rev: 0,
      rundowns: [{ name: 'EP001', items: [{ label: '始まり', command: { scene: { subject: 'BIG_BANG' } } }, { command: 'broken' }] }],
      graphics: [],
    }
    const forbidden = await fetch(API, { method: 'PUT', body: JSON.stringify(body) })
    expect(forbidden.status).toBe(403)

    const ctl = await client('control')
    const ok = await fetch(API, { method: 'PUT', headers: { 'x-origin-studio': '1' }, body: JSON.stringify(body) })
    expect(ok.status).toBe(200)
    const saved = (await ok.json()) as { rev: number; rundowns: { items: unknown[] }[] }
    expect(saved.rev).toBe(1)
    expect(saved.rundowns[0].items).toHaveLength(1)
    const ch = await ctl.wait('library-changed')
    expect(ch.rev).toBe(1)

    const stale = await fetch(API, { method: 'PUT', headers: { 'x-origin-studio': '1' }, body: JSON.stringify(body) })
    expect(stale.status).toBe(409)
    ctl.ws.close()
  })
})
