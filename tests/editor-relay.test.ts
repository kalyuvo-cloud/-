/**
 * ORIGIN EDITOR（PHASE 6）のリレー統合テスト — 本物の FFmpeg で書き出す（FFmpeg がなければスキップ）
 */
import { execFileSync, spawn, spawnSync, type ChildProcess } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { EditCheck, EditJob, EditProject, EditSources } from '../shared/edit.ts'
import type { Asset } from '../shared/assets.ts'

const PORT = 4393
const BASE = `http://127.0.0.1:${PORT}`
const HAS_FFMPEG = spawnSync('ffmpeg', ['-version']).status === 0 && spawnSync('ffprobe', ['-version']).status === 0
let proc: ChildProcess
let dir: string

const W = { 'content-type': 'application/json', 'x-origin-studio': '1' }
async function api<T>(path: string, init?: RequestInit & { json?: unknown }): Promise<{ status: number; body: T }> {
  const r = await fetch(BASE + path, { ...init, ...(init?.json !== undefined ? { body: JSON.stringify(init.json) } : {}) })
  const text = await r.text()
  return { status: r.status, body: (text ? JSON.parse(text) : null) as T }
}
const probe = (f: string) =>
  JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,codec_name,width,height,r_frame_rate:format=duration', '-of', 'json', f]).toString()) as {
    streams: { codec_type: string; codec_name: string; width?: number; height?: number; r_frame_rate: string }[]
    format: { duration: string }
  }
async function waitJob(id: string, ms = 90000): Promise<EditJob> {
  const t0 = Date.now()
  while (Date.now() - t0 < ms) {
    const { body } = await api<{ jobs: EditJob[] }>('/api/edit/jobs')
    const j = body.jobs.find((x) => x.id === id)
    if (j && ['done', 'failed', 'cancelled'].includes(j.state)) return j
    await new Promise((r) => setTimeout(r, 300))
  }
  throw new Error('job timeout')
}

beforeAll(async () => {
  if (!HAS_FFMPEG) return
  dir = mkdtempSync(join(tmpdir(), 'origin-editor-'))
  const data = join(dir, 'data')
  const assets = join(dir, 'ASSETS')
  mkdirSync(data, { recursive: true })
  mkdirSync(join(assets, 'UNIVERSE'), { recursive: true })
  mkdirSync(join(assets, 'AUDIO', 'BGM'), { recursive: true })
  const rec = join(dir, 'obs', '2026-12-05 10-00-00.mkv')
  mkdirSync(join(dir, 'obs'))
  const ff = (args: string[]) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args])
  // 収録の代わり: 1920×1080 / 30fps / 音声 2 トラック（マイク・デスクトップ）/ 8 秒
  ff(['-f', 'lavfi', '-i', 'testsrc2=size=1920x1080:rate=30:duration=8', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=8', '-f', 'lavfi', '-i', 'sine=frequency=660:duration=8',
    '-map', '0', '-map', '1', '-map', '2', '-c:v', 'libx264', '-preset', 'ultrafast', '-c:a', 'aac', rec])
  ff(['-f', 'lavfi', '-i', 'color=c=navy:size=1280x720', '-frames:v', '1', join(assets, 'UNIVERSE', 'nebula.png')])
  ff(['-f', 'lavfi', '-i', 'sine=frequency=220:duration=3', join(assets, 'AUDIO', 'BGM', 'calm.mp3')])
  writeFileSync(
    join(data, 'recordings.json'),
    JSON.stringify([
      {
        recording_id: 'rec_20261205T100000',
        started_at: '2026-12-05T01:00:00.000Z',
        ended_at: '2026-12-05T01:00:08.000Z',
        duration_ms: 8000,
        filename: '2026-12-05 10-00-00.mkv',
        file_path: rec,
        scenes: [
          { t_ms: 0, subject: 'BIG_BANG', mode: 'CINEMATIC', title: '宇宙の始まり' },
          { t_ms: 4000, subject: 'NEBULA', mode: 'SCIENCE', title: '星雲', asset_id: 'PLACEHOLDER' },
        ],
        events: [],
        status: 'completed',
      },
    ]),
  )
  proc = await new Promise<ChildProcess>((resolve, reject) => {
    const p = spawn(process.execPath, ['server/index.ts'], {
      env: { ...process.env, ORIGIN_RELAY_PORT: String(PORT), ORIGIN_DATA_DIR: data, ORIGIN_ASSETS_DIR: assets, ORIGIN_EXPORT_DIR: join(dir, 'EXPORTS'), OBS_WS_ENABLED: '0' },
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    p.stdout!.on('data', (d) => String(d).includes('ORIGIN RELAY') && resolve(p))
    p.on('error', reject)
    setTimeout(() => reject(new Error('relay did not start')), 8000)
  })
}, 30000)

afterAll(() => {
  proc?.kill()
  if (dir) rmSync(dir, { recursive: true, force: true })
})

describe.skipIf(!HAS_FFMPEG)('ORIGIN EDITOR via relay (FFmpeg)', () => {
  let project: EditProject
  let image: Asset
  let bgm: Asset

  it('lists recordings with probe info and requires the header to write', async () => {
    const { body } = await api<EditSources>('/api/edit/sources')
    expect(body.ffmpeg).toBe(true)
    const r = body.recordings[0]
    expect(r.exists).toBe(true)
    expect(r.duration).toBeCloseTo(8, 0)
    expect(r.audioStreams).toBe(2)
    expect(r.playable).toBe('none') // MKV はプロキシが必要
    expect(r.scenes[1]).toEqual({ t: 4, label: '星雲' })

    expect((await api('/api/edit/projects', { method: 'POST', headers: { 'content-type': 'application/json' }, json: { recordingId: r.id } })).status).toBe(403)
    const c = await api<EditProject>('/api/edit/projects', { method: 'POST', headers: W, json: { recordingId: r.id } })
    expect(c.status).toBe(201)
    project = c.body
    expect(project.clips).toHaveLength(1)
    expect(project.trackRoles).toEqual(['HUMAN', 'CLAUDE_SCREEN'])

    const list = (await api<{ assets: Asset[] }>('/api/assets')).body.assets
    image = list.find((a) => a.kind === 'image')!
    bgm = list.find((a) => a.kind === 'audio')!
    expect(bgm.category).toBe('AUDIO/BGM')
    expect(bgm.duration).toBeCloseTo(3, 0)
  })

  it('saves with rev check; unpublishable assets block the final export', async () => {
    const edited: EditProject = {
      ...project,
      clips: [
        { ...project.clips[0], in: 0, out: 3 },
        { id: 'c2', source: { kind: 'recording', id: project.clips[0].source.id }, in: 4, out: 7, transition: 'CROSSFADE', transitionSec: 1, volume: 1, videoOverride: { assetId: image.id } },
      ],
      subtitles: [
        { id: 's1', start: 0.2, end: 2, text: '何もないところから、\n**すべて**は始まったのか', kind: 'SUBTITLE', speaker: 'human' },
        { id: 's2', start: 2.5, end: 4.5, text: '宇宙の始まり', kind: 'TELOP', speaker: 'none' },
      ],
      audio: [{ id: 'b1', assetId: bgm.id, role: 'BGM', start: 1, in: 0, duration: 4, volume: 1, fadeIn: 0.5, fadeOut: 0.5, loop: true }],
    }
    expect((await api('/api/edit/projects/' + project.id, { method: 'PUT', headers: W, json: { ...edited, rev: 0 } })).status).toBe(409)
    const put = await api<EditProject>('/api/edit/projects/' + project.id, { method: 'PUT', headers: W, json: edited })
    expect(put.status).toBe(200)
    project = put.body
    expect(project.rev).toBe(2)

    const check = (await api<EditCheck>(`/api/edit/projects/${project.id}/check`)).body
    expect(check.errors).toEqual([])
    expect(check.duration).toBeCloseTo(5, 2) // 3 + 3 - 1（クロスフェード）
    expect(check.blockers.length).toBeGreaterThan(0) // 権利未確認の画像・BGM
    expect(check.assets.map((a) => a.id).sort()).toEqual([image.id, bgm.id].sort())

    const blocked = await api<{ error: string }>(`/api/edit/projects/${project.id}/export`, { method: 'POST', headers: W, json: { draft: false } })
    expect(blocked.status).toBe(409)
    expect(blocked.body.error).toContain('公開不可')
  })

  it('DRAFT export: 1920×1080 30fps H.264 + subtitles + stems + credits', async () => {
    const r = await api<EditJob>(`/api/edit/projects/${project.id}/export`, { method: 'POST', headers: W, json: { draft: true, package: true } })
    expect(r.status).toBe(202)
    const job = await waitJob(r.body.id)
    expect(job.error).toBeUndefined()
    expect(job.state).toBe('done')
    expect(job.outDir).toContain('_DRAFT')
    const out = job.outDir!
    const main = job.files.find((f) => f.endsWith('.mp4') && !f.includes('字幕なし'))!
    const p = probe(join(out, main))
    const v = p.streams.find((s) => s.codec_type === 'video')!
    expect(v).toMatchObject({ codec_name: 'h264', width: 1920, height: 1080, r_frame_rate: '30/1' })
    expect(p.streams.find((s) => s.codec_type === 'audio')?.codec_name).toBe('aac')
    expect(Number(p.format.duration)).toBeCloseTo(5, 0)
    expect(job.files).toEqual(expect.arrayContaining(['subtitles.srt', 'telop.srt', 'subtitles.ass', 'stems/human.wav', 'stems/claude_screen.wav', 'stems/bgm.wav', 'credits.txt', 'README.txt', 'project.json']))
    expect(job.files.some((f) => f.includes('字幕なし'))).toBe(true)
    const srt = readFileSync(join(out, 'subtitles.srt'), 'utf8')
    expect(srt).toContain('00:00:00,200 --> 00:00:02,000')
    expect(srt).toContain('すべては始まったのか') // ** は外す
    expect(Number(probe(join(out, 'stems/bgm.wav')).format.duration)).toBeCloseTo(5, 0)
    const credits = readFileSync(join(out, 'credits.txt'), 'utf8')
    expect(credits).toContain('観測映像ではありません')
    expect(credits).toContain('公開不可')
    expect(existsSync(join(out, 'burn.ass'))).toBe(false) // 作業ファイルは残さない
  }, 120000)

  it('after rights are confirmed: final Shorts export 1080×1920', async () => {
    for (const a of [image, bgm]) {
      const m = await api(`/api/assets/${a.id}/meta`, { method: 'PUT', headers: W, json: { license: 'own', commercial: 'allowed', source: '自作' } })
      expect(m.status).toBe(200)
    }
    const put = await api<EditProject>('/api/edit/projects/' + project.id, { method: 'PUT', headers: W, json: { ...project, format: 'SHORTS', shortsLayout: 'STACK' } })
    project = put.body
    const check = (await api<EditCheck>(`/api/edit/projects/${project.id}/check`)).body
    expect(check.blockers).toEqual([])
    const r = await api<EditJob>(`/api/edit/projects/${project.id}/export`, { method: 'POST', headers: W, json: { draft: false, package: false } })
    expect(r.status).toBe(202)
    const job = await waitJob(r.body.id)
    expect(job.state).toBe('done')
    expect(job.outDir).not.toContain('DRAFT')
    // package=false: 完成動画と字幕ファイルのみ（音声 stem・クレジットなどは作らない）
    expect(job.files.some((f) => f.startsWith('stems/') || f === 'credits.txt')).toBe(false)
    expect(job.files).toContain('subtitles.srt')
    expect(job.files[0]).toMatch(/の収録\.mp4$/)
    const v = probe(join(job.outDir!, job.files[0])).streams.find((s) => s.codec_type === 'video')!
    expect(v).toMatchObject({ width: 1080, height: 1920, r_frame_rate: '30/1' })
  }, 120000)

  it('preview proxy for MKV, served with Range; delete moves project to trash', async () => {
    const id = project.clips[0].source.id
    expect((await fetch(`${BASE}/api/edit/recordings/${id}/media`)).status).toBe(409)
    const r = await api<EditJob>(`/api/edit/recordings/${id}/proxy`, { method: 'POST', headers: W })
    expect(r.status).toBe(202)
    expect((await waitJob(r.body.id)).state).toBe('done')
    const m = await fetch(`${BASE}/api/edit/recordings/${id}/media`, { headers: { range: 'bytes=0-99' } })
    expect(m.status).toBe(206)
    expect(m.headers.get('content-type')).toBe('video/mp4')
    const src = (await api<EditSources>('/api/edit/sources')).body.recordings[0]
    expect(src.playable).toBe('proxy')

    expect((await api('/api/edit/projects/' + project.id, { method: 'DELETE' })).status).toBe(403)
    expect((await api('/api/edit/projects/' + project.id, { method: 'DELETE', headers: W })).status).toBe(200)
    expect((await api('/api/edit/projects/' + project.id)).status).toBe(404)
    expect((await api<{ projects: unknown[] }>('/api/edit/projects')).body.projects).toEqual([])
  }, 60000)
})
