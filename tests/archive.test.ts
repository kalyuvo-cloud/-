/**
 * ORIGIN ARCHIVE（PHASE 7）— 共有関数と ArchiveStore（SQLite・索引の同期・HTTP API）
 * リレー全体は起動せず、ArchiveStore の routes() をその場の HTTP サーバーに載せて確かめる。
 */
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { cleanUrl, layoutMap, normalizeFindingInput, parseConversationText } from '../shared/archive.ts'
import type { EditJob, EditProject } from '../shared/edit.ts'
import type { RecordingEntry } from '../shared/obs.ts'
import { ArchiveStore } from '../server/archive.ts'

describe('shared/archive', () => {
  it('parses pasted conversations by speaker prefix, keeping paragraphs', () => {
    const r = parseConversationText('人間: 宇宙は何もないところから？\nClaude: 現在の宇宙論では…\n\n第二段落です。\nメモ：ここで星雲の映像', 'human')
    expect(r).toEqual([
      { speaker: 'human', content: '宇宙は何もないところから？' },
      { speaker: 'claude', content: '現在の宇宙論では…\n\n第二段落です。' },
      { speaker: 'note', content: 'ここで星雲の映像' },
    ])
    // 接頭辞なし → 既定の話者 1 件
    expect(parseConversationText('ただの文章\n続き', 'claude')).toEqual([{ speaker: 'claude', content: 'ただの文章\n続き' }])
    expect(parseConversationText('  \n\n')).toEqual([])
  })

  it('only keeps http(s) URLs', () => {
    expect(cleanUrl('https://arxiv.org/abs/1807.06209')).toBe('https://arxiv.org/abs/1807.06209')
    expect(cleanUrl('javascript:alert(1)')).toBe('')
    expect(cleanUrl('file:///C:/secret.txt')).toBe('')
    expect(cleanUrl('not a url')).toBe('')
  })

  it('normalizes findings (unknown knowledge → UNKNOWN, ids filtered)', () => {
    const f = normalizeFindingInput({ text: ' 主張 ', knowledge: 'TRUE', needsSource: 'yes', topicIds: ['tpc_1', '../x', 5] })
    expect(f).toMatchObject({ text: '主張', knowledge: 'UNKNOWN', needsSource: false, topicIds: ['tpc_1'] })
  })

  it('lays out the map left-to-right; parents sit between children; cycles do not hang', () => {
    const m = layoutMap([
      { id: 'a', name: '宇宙', parentId: null },
      { id: 'b', name: '星', parentId: 'a' },
      { id: 'c', name: '時間', parentId: 'a' },
      { id: 'x', name: 'X', parentId: 'y' },
      { id: 'y', name: 'Y', parentId: 'x' },
      { id: 'z', name: 'Z', parentId: 'missing' },
    ])
    expect(m.size).toBe(6)
    expect(m.get('a')!.depth).toBe(0)
    expect(m.get('b')!.x).toBeGreaterThan(m.get('a')!.x)
    expect(m.get('a')!.y).toBe((m.get('b')!.y + m.get('c')!.y) / 2)
    expect(m.get('z')!.depth).toBe(0)
  })
})

const PORT = 4391
const B = `http://127.0.0.1:${PORT}/api/archive`
const H = { 'content-type': 'application/json', 'x-origin-studio': '1' }
let dir: string
let store: ArchiveStore
let server: Server
let changes: string[] = []
const recordings: RecordingEntry[] = [
  {
    recording_id: 'rec_1',
    started_at: '2026-12-05T01:00:00.000Z',
    ended_at: '2026-12-05T01:10:00.000Z',
    duration_ms: 600000,
    filename: 'a.mkv',
    file_path: 'C:/OBS/a.mkv',
    scenes: [
      { t_ms: 0, subject: 'BIG_BANG', mode: 'CINEMATIC', title: '宇宙の始まり' },
      { t_ms: 120000, subject: 'NEBULA', mode: 'SCIENCE', title: '星雲', knowledge: 'VERIFIED' },
    ],
    events: [],
    status: 'completed',
  },
]
const jobs: EditJob[] = [
  {
    id: 'job_1',
    kind: 'export',
    label: 'EP001（YouTube）',
    projectId: 'ed_1',
    draft: false,
    state: 'done',
    step: '',
    progress: 1,
    createdAt: '2026-12-05T02:00:00.000Z',
    finishedAt: '2026-12-05T02:05:00.000Z',
    outDir: 'C:/EXPORTS/EP001',
    files: ['EP001.mp4', 'EP001_字幕なし.mp4', 'subtitles.srt'],
    warnings: [],
  },
]

async function api<T>(method: string, path: string, body?: unknown, headers: Record<string, string> = H): Promise<{ status: number; body: T }> {
  const r = await fetch(B + path, { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) })
  const t = await r.text()
  return { status: r.status, body: (t ? JSON.parse(t) : null) as T }
}

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'origin-archive-'))
  store = new ArchiveStore({
    dataDir: dir,
    recordings: () => recordings,
    assets: () => [],
    jobs: () => jobs,
    editProject: (id) => (id === 'ed_1' ? ({ id, name: 'EP001 編集', clips: [{ source: { kind: 'recording', id: 'rec_1' } }] } as unknown as EditProject) : null),
    onChange: (w) => changes.push(w),
  })
  const routes = store.routes()
  server = createServer(async (req, res) => {
    if (!(await routes(req, res))) {
      res.writeHead(404)
      res.end()
    }
  })
  await new Promise<void>((r) => server.listen(PORT, '127.0.0.1', r))
})
afterAll(() => {
  server?.close()
  store?.dispose()
  if (dir) rmSync(dir, { recursive: true, force: true })
})

describe('ArchiveStore via HTTP', () => {
  let projectId = ''
  let sessionId = ''

  it('indexes recordings, scenes and finished videos on start', async () => {
    const { body } = await api<{ recordings: { id: string; scenes: number; sessionId: string | null }[] }>('GET', '/recordings')
    expect(body.recordings).toEqual([expect.objectContaining({ id: 'rec_1', scenes: 2, sessionId: null })])
    const sc = await api<{ scenes: { t_ms: number; duration_ms: number }[] }>('GET', '/recordings/rec_1/scenes')
    expect(sc.body.scenes.map((s) => s.duration_ms)).toEqual([120000, 480000])
    const v = await api<{ videos: { jobId: string; mainFile: string; recordingIds: string[] }[] }>('GET', '/videos')
    expect(v.body.videos[0]).toMatchObject({ jobId: 'job_1', mainFile: 'EP001.mp4', recordingIds: ['rec_1'] })
  })

  it('requires the write header and validates input', async () => {
    expect((await api('POST', '/projects', { title: 'x' }, { 'content-type': 'application/json' })).status).toBe(403)
    expect((await api('POST', '/projects', { title: 'x' }, { ...H, origin: 'https://evil.example' })).status).toBe(403)
    expect((await api('POST', '/projects', { title: '  ' })).status).toBe(400)
    expect((await api('POST', '/sources', { title: 'S', url: 'javascript:alert(1)' })).status).toBe(400)
  })

  it('project → session → conversations → recording link → video belongs to the project', async () => {
    const p = await api<{ id: string }>('POST', '/projects', { title: 'EP001 何もないところから', episode: 'EP 001', status: 'RECORDING' })
    expect(p.status).toBe(201)
    projectId = p.body.id
    const s = await api<{ id: string }>('POST', '/sessions', { projectId, topic: '宇宙の始まり' })
    sessionId = s.body.id
    const c = await api<{ added: number }>('POST', `/sessions/${sessionId}/conversations`, { text: '人間: 宇宙は？\nClaude: 約138億年前に…' })
    expect(c.body.added).toBe(2)
    expect((await api('POST', `/sessions/${sessionId}/conversations`, { text: '' })).status).toBe(400)
    expect((await api('PATCH', '/recordings/rec_1', { sessionId })).status).toBe(200)
    // 録画ログが更新されても（再同期）、紐付けは残る
    recordings[0].duration_ms = 600500
    store.sync()
    const d = await api<{ recordings: { id: string; durationMs: number }[]; conversations: { speaker: string }[] }>('GET', `/sessions/${sessionId}`)
    expect(d.body.recordings).toEqual([expect.objectContaining({ id: 'rec_1', durationMs: 600500 })])
    expect(d.body.conversations.map((x) => x.speaker)).toEqual(['human', 'claude'])
    const v = await api<{ videos: { projectIds: string[]; sessionIds: string[] }[] }>('GET', '/videos')
    expect(v.body.videos[0]).toMatchObject({ projectIds: [projectId], sessionIds: [sessionId] })
    const pl = await api<{ projects: { sessions: number; videos: number }[] }>('GET', '/projects')
    expect(pl.body.projects[0]).toMatchObject({ sessions: 1, videos: 1 })
    expect(changes).toContain('sessions')
  })

  it('findings ↔ sources, search, and the map (example, cycles, delete re-parents)', async () => {
    const src = await api<{ id: string }>('POST', '/sources', { title: 'Planck 2018 VI', url: 'https://arxiv.org/abs/1807.06209', publisher: 'Planck Collaboration', accessedAt: '2026-12-05' })
    const f = await api<{ id: string; needsSource: boolean }>('POST', '/findings', { sessionId, text: '宇宙の年齢は約 138 億年', knowledge: 'VERIFIED', needsSource: true })
    expect(f.body.needsSource).toBe(true)
    const f2 = await api<{ sourceIds: string[] }>('PATCH', `/findings/${f.body.id}`, { sourceIds: [src.body.id], needsSource: false })
    expect(f2.body.sourceIds).toEqual([src.body.id])
    const ov = await api<{ counts: { needsSource: number; findings: number } }>('GET', '/overview')
    expect(ov.body.counts).toMatchObject({ findings: 1, needsSource: 0 })

    const hits = await api<{ hits: { kind: string; sessionId: string }[] }>('GET', `/search?q=${encodeURIComponent('138')}`)
    expect(hits.body.hits.map((h) => h.kind).sort()).toEqual(['conversation', 'finding'])
    // LIKE の特殊文字はそのまま検索
    expect((await api<{ hits: unknown[] }>('GET', `/search?q=${encodeURIComponent('%')}`)).body.hits).toEqual([])

    expect((await api<{ added: number }>('POST', '/map/example')).body.added).toBe(12)
    expect((await api<{ added: number }>('POST', '/map/example')).body.added).toBe(0)
    const m = await api<{ topics: { id: string; name: string; parentId: string | null }[] }>('GET', '/map')
    const id = (n: string) => m.body.topics.find((t) => t.name === n)!.id
    // 子孫を親にはできない
    expect((await api('PATCH', `/topics/${id('宇宙')}`, { parentId: id('DNA') })).status).toBe(400)
    expect((await api('POST', '/topics', { name: '宇宙' })).status).toBe(409)
    expect((await api('POST', '/links', { a: id('時間'), b: id('宇宙の未来') })).status).toBe(201)
    expect((await api('POST', '/links', { a: id('宇宙の未来'), b: id('時間') })).status).toBe(409)
    // 「生命」を消すと DNA は「元素」の下につなぎ直される
    expect((await api('DELETE', `/topics/${id('生命')}`)).status).toBe(200)
    const m2 = await api<{ topics: { name: string; parentId: string | null }[] }>('GET', '/map')
    expect(m2.body.topics.find((t) => t.name === 'DNA')!.parentId).toBe(id('元素'))
  })

  it('deleting a project keeps sessions; deleting a session removes its conversations only', async () => {
    expect((await api('DELETE', `/projects/${projectId}`)).status).toBe(200)
    const s = await api<{ projectId: string | null }>('GET', `/sessions/${sessionId}`)
    expect((s.body as unknown as { session: { projectId: string | null } }).session.projectId).toBeNull()
    expect((await api('DELETE', `/sessions/${sessionId}`)).status).toBe(200)
    const ov = await api<{ counts: { conversations: number; findings: number; recordings: number; sources: number } }>('GET', '/overview')
    expect(ov.body.counts).toMatchObject({ conversations: 0, findings: 1, recordings: 1, sources: 1 })
    const r = await api<{ recordings: { sessionId: string | null }[] }>('GET', '/recordings')
    expect(r.body.recordings[0].sessionId).toBeNull()
  })

  it('exports everything as JSON and makes backups', async () => {
    const r = await fetch(`${B}/export`)
    expect(r.headers.get('content-disposition')).toContain('origin-archive-')
    const j = (await r.json()) as { tables: Record<string, unknown[]> }
    expect(Object.keys(j.tables)).toEqual(expect.arrayContaining(['project', 'session', 'conversation', 'source', 'topic', 'finding', 'recording', 'scene', 'video']))
    expect((await api('POST', '/backup')).status).toBe(200)
    const files = readdirSync(join(dir, 'backups'))
    expect(files.some((f) => /^archive-\d{8}-\d{6}\.sqlite$/.test(f))).toBe(true)
    expect(existsSync(join(dir, 'archive.sqlite'))).toBe(true)
  })
})
