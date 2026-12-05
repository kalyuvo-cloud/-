/**
 * AI 解析（PHASE 5）のリレー統合テスト。
 * 本物の Claude API の代わりに、Messages API と同じ形で応答する偽サーバーを ORIGIN_AI_BASE_URL で指定する。
 */
import { spawn, type ChildProcess } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import WebSocket from 'ws'
import type { ServerMessage } from '../shared/protocol.ts'

const PORT = 4394
const FAKE_PORT = 4395
const URL = `ws://127.0.0.1:${PORT}/relay`
let proc: ChildProcess
let fake: Server
let dir: string

type Reply = { status: number; body: unknown }
let next: Reply[] = []
const requests: { url: string; headers: Record<string, unknown>; body: Record<string, unknown> }[] = []

const analysis = (switchNow: boolean) => ({
  theme: 'DNA と生命',
  category: 'LIFE',
  summary: '生命の情報',
  keywords: [{ text: 'DNA', knowledge: 'VERIFIED' }],
  concepts: [{ name: '遺伝', kind: 'SCIENCE' }],
  mood: '静謐',
  switch_now: switchNow,
  reason: '話題が DNA に移った',
  claims_needing_source: [],
  proposal: {
    scene: { category: 'LIFE', mode: 'SCIENCE', subject: 'DNA', transition: 'CROSSFADE', duration: 12 },
    overlay: { title: '生命の設計図', subtitle: '', visible: true, knowledge: 'VERIFIED' },
    visual: { camera: 'ORBIT', particles: true, lighting: 'OCEAN' },
    source_required: false,
  },
  asset_id: null,
  graphic_action: 'KEEP',
  graphic: null,
})
const message = (json: unknown, stop_reason = 'end_turn') => ({
  status: 200,
  body: {
    id: 'msg_test',
    type: 'message',
    role: 'assistant',
    model: 'claude-opus-5-5',
    content: stop_reason === 'refusal' ? [] : [{ type: 'text', text: JSON.stringify(json) }],
    stop_reason,
    stop_sequence: null,
    usage: { input_tokens: 1200, output_tokens: 300, cache_read_input_tokens: 900, cache_creation_input_tokens: 0 },
  },
})

interface Client {
  send: (m: unknown) => void
  wait: <T extends ServerMessage['type']>(type: T, pred?: (m: Extract<ServerMessage, { type: T }>) => boolean, ms?: number) => Promise<Extract<ServerMessage, { type: T }>>
  close: () => void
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
    const wait: Client['wait'] = (type, pred, ms = 5000) =>
      new Promise((res, rej) => {
        const check = () => {
          const i = msgs.findIndex((m) => m.type === type && (!pred || pred(m as never)))
          if (i < 0) return false
          const [m] = msgs.splice(i, 1)
          listeners.delete(check)
          res(m as never)
          return true
        }
        if (check()) return
        listeners.add(check)
        setTimeout(() => rej(new Error(`timeout waiting for ${type}`)), ms)
      })
    ws.on('open', () => {
      ws.send(JSON.stringify({ type: 'hello', role }))
      resolve({ send: (m) => ws.send(JSON.stringify(m)), wait, close: () => ws.close() })
    })
  })
}

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'origin-ai-relay-'))
  fake = createServer((req, res) => {
    let raw = ''
    req.on('data', (c) => (raw += c))
    req.on('end', () => {
      requests.push({ url: req.url ?? '', headers: req.headers, body: JSON.parse(raw || '{}') })
      const r = next.shift() ?? message(analysis(false))
      res.writeHead(r.status, { 'content-type': 'application/json' })
      res.end(JSON.stringify(r.body))
    })
  })
  await new Promise<void>((r) => fake.listen(FAKE_PORT, '127.0.0.1', r))
  proc = await new Promise<ChildProcess>((resolve, reject) => {
    const p = spawn(process.execPath, ['server/index.ts'], {
      env: {
        ...process.env,
        ORIGIN_RELAY_PORT: String(PORT),
        ORIGIN_DATA_DIR: dir,
        ORIGIN_ASSETS_DIR: join(dir, 'ASSETS'),
        OBS_WS_ENABLED: '0',
        ANTHROPIC_API_KEY: 'test-key',
        ORIGIN_AI_BASE_URL: `http://127.0.0.1:${FAKE_PORT}`,
        ORIGIN_AI_MIN_INTERVAL_SEC: '5',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    p.stdout!.on('data', (d) => String(d).includes('ORIGIN RELAY') && resolve(p))
    p.on('error', reject)
    setTimeout(() => reject(new Error('relay did not start')), 8000)
  })
})
afterAll(() => {
  proc?.kill()
  fake?.close()
  rmSync(dir, { recursive: true, force: true })
})

describe('AI 解析 via relay', () => {
  it('append + analyze → structured request → proposal in the director queue (ASSIST)', async () => {
    const ctl = await client('control')
    const st = await ctl.wait('ai')
    expect(st.status.configured).toBe('yes')
    expect(st.status.autoAnalyze).toBe(false) // 既定 OFF
    ctl.send({ type: 'director', command: { action: 'setMode', mode: 'ASSIST' } })
    await ctl.wait('director', (m) => m.status.mode === 'ASSIST')

    next = [message(analysis(true))]
    ctl.send({ type: 'ai', command: { action: 'append', speaker: 'human', text: 'では DNA はどうやって生まれたのでしょう？', analyze: true } })
    const done = await ctl.wait('ai', (m) => m.status.analyses.length === 1 && !m.status.busy)
    const a = done.status.analyses[0]
    expect(a.theme).toBe('DNA と生命')
    expect(a.proposalId).toBeTruthy()
    expect(a.usage.cacheRead).toBe(900)

    const d = await ctl.wait('director', (m) => m.status.proposals.some((p) => p.id === a.proposalId))
    const p = d.status.proposals.find((x) => x.id === a.proposalId)!
    expect(p.origin).toBe('ai')
    expect(p.command.scene.subject).toBe('DNA')

    const req = requests.at(-1)!
    expect(req.url).toContain('/v1/messages')
    expect(`${req.headers['x-api-key'] ?? ''}${req.headers.authorization ?? ''}`).toContain('test-key')
    expect(String(req.headers['anthropic-beta'])).toContain('server-side-fallback')
    expect(req.body.model).toBe('claude-opus-5-5')
    const oc = req.body.output_config as { format: { type: string } }
    expect(oc.format.type).toBe('json_schema')
    const sys = req.body.system as { cache_control?: unknown }[]
    expect(sys[0].cache_control).toEqual({ type: 'ephemeral' })
    const user = (req.body.messages as { content: string }[])[0].content
    expect(user).toContain('[人間] では DNA はどうやって生まれたのでしょう？')
    ctl.close()
  })

  it('MANUAL mode: analysis is shown but nothing is proposed', async () => {
    const ctl = await client('control')
    ctl.send({ type: 'director', command: { action: 'setMode', mode: 'MANUAL' } })
    await ctl.wait('director', (m) => m.status.mode === 'MANUAL')
    next = [message(analysis(true))]
    ctl.send({ type: 'ai', command: { action: 'analyze' } })
    const done = await ctl.wait('ai', (m) => m.status.analyses.length === 2 && !m.status.busy)
    expect(done.status.analyses[0].proposalId).toBeUndefined()
    expect(done.status.analyses[0].notProposed).toContain('MANUAL')
    ctl.send({ type: 'director', command: { action: 'setMode', mode: 'ASSIST' } })
    ctl.close()
  })

  it('refusal, auth error and output pages are handled', async () => {
    const ctl = await client('control')
    next = [message(null, 'refusal')]
    ctl.send({ type: 'ai', command: { action: 'analyze' } })
    let s = await ctl.wait('ai', (m) => !!m.status.lastError && !m.status.busy)
    expect(s.status.lastError).toContain('辞退')

    next = [{ status: 401, body: { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } } }]
    ctl.send({ type: 'ai', command: { action: 'analyze' } })
    s = await ctl.wait('ai', (m) => m.status.configured === 'no' && !m.status.busy)
    expect(s.status.lastError).toContain('API キー')

    // 出力ページからの AI 操作は無視される
    const out = await client('output')
    const before = requests.length
    out.send({ type: 'ai', command: { action: 'analyze' } })
    out.send({ type: 'ai', command: { action: 'clear' } })
    await new Promise((r) => setTimeout(r, 400))
    expect(requests.length).toBe(before)

    // 消去
    ctl.send({ type: 'ai', command: { action: 'clear' } })
    s = await ctl.wait('ai', (m) => m.status.transcript.length === 0)
    expect(s.status.transcript).toEqual([])
    ctl.close()
    out.close()
  })

  it('auto-analyze (opt-in) debounces appends into one request', async () => {
    const ctl = await client('control')
    ctl.send({ type: 'ai', command: { action: 'setAuto', enabled: true } })
    await ctl.wait('ai', (m) => m.status.autoAnalyze)
    const before = requests.length
    next = [message(analysis(false))]
    ctl.send({ type: 'ai', command: { action: 'append', speaker: 'human', text: '時間には始まりがあるのか' } })
    ctl.send({ type: 'ai', command: { action: 'append', speaker: 'claude', text: '一般相対論では…' } })
    await ctl.wait('ai', (m) => m.status.analyses[0]?.theme === 'DNA と生命' && m.status.analyses.length >= 3 && !m.status.busy, 12000)
    expect(requests.length).toBe(before + 1)
    const last = requests.at(-1)!
    expect((last.body.messages as { content: string }[])[0].content).toContain('[Claude] 一般相対論では…')
    ctl.send({ type: 'ai', command: { action: 'setAuto', enabled: false } })
    ctl.close()
  }, 15000)

  it('「ARCHIVE に保存」: only on explicit action, appends to the same session without duplicates (PHASE 7)', async () => {
    const H = { 'content-type': 'application/json', 'x-origin-studio': '1' }
    const B = `http://127.0.0.1:${PORT}/api/archive`
    // 自動では保存されていない
    let ov = (await (await fetch(`${B}/overview`)).json()) as { counts: { conversations: number; sessions: number } }
    expect(ov.counts.conversations).toBe(0)
    const ctl = await client('control')
    // 出力ページからは保存できない
    const out = await client('output')
    out.send({ type: 'ai', command: { action: 'archive' } })
    await new Promise((r) => setTimeout(r, 300))
    ov = (await (await fetch(`${B}/overview`)).json()) as typeof ov
    expect(ov.counts.sessions).toBe(0)

    ctl.send({ type: 'ai', command: { action: 'archive' } })
    const n = await ctl.wait('notice', (m) => m.message.includes('ARCHIVE に保存'))
    expect(n.message).toContain('発言 2 件')
    ctl.send({ type: 'ai', command: { action: 'archive' } })
    const n2 = await ctl.wait('notice', (m) => m.message.includes('ARCHIVE に保存'))
    expect(n2.message).toContain('発言 0 件')
    const { sessions } = (await (await fetch(`${B}/sessions`)).json()) as { sessions: { id: string; topic: string; conversations: number }[] }
    expect(sessions).toHaveLength(1)
    expect(sessions[0].topic).toBe('DNA と生命')
    expect(sessions[0].conversations).toBe(2)
    const map = (await (await fetch(`${B}/map`)).json()) as { topics: { name: string; kind: string; parentId: string | null }[] }
    const theme = map.topics.find((t) => t.name === 'DNA と生命')!
    expect(theme.kind).toBe('THEME')
    expect(map.topics.find((t) => t.name === 'DNA')?.kind).toBe('KEYWORD')
    expect(map.topics.find((t) => t.name === '遺伝')?.kind).toBe('CONCEPT')
    // 消去後に保存すると新しいセッション
    ctl.send({ type: 'ai', command: { action: 'clear' } })
    await ctl.wait('ai', (m) => m.status.transcript.length === 0)
    ctl.send({ type: 'ai', command: { action: 'append', speaker: 'note', text: '次回は時間について' } })
    await ctl.wait('ai', (m) => m.status.transcript.length === 1)
    ctl.send({ type: 'ai', command: { action: 'archive', topic: '時間' } })
    await ctl.wait('notice', (m) => m.message.includes('ARCHIVE に保存'))
    const after = (await (await fetch(`${B}/sessions`, { headers: H })).json()) as { sessions: { topic: string }[] }
    expect(after.sessions.map((s) => s.topic).sort()).toEqual(['DNA と生命', '時間'])
    ctl.close()
    out.close()
  })
})
