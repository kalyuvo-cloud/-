import { execFileSync, spawn, type ChildProcess } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { imageSize, normalizeCategory, sanitizeFilename } from '../server/assets.ts'
import { isPublishable, normalizeMeta, type Asset } from '../shared/assets.ts'
import { parseSceneCommand } from '../shared/scene.ts'

const PORT = 4397
const BASE = `http://127.0.0.1:${PORT}/api/assets`
let relay: ChildProcess
let dir: string
let assetsDir: string
const hasFfmpeg = (() => {
  try {
    execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' })
    return true
  } catch {
    return false
  }
})()

/** 2×3 の最小 PNG（IHDR まで正しければ imageSize は読める） */
function tinyPng(w: number, h: number) {
  const b = Buffer.alloc(33)
  b.writeUInt32BE(0x89504e47, 0)
  b.writeUInt32BE(0x0d0a1a0a, 4)
  b.writeUInt32BE(13, 8)
  b.write('IHDR', 12)
  b.writeUInt32BE(w, 16)
  b.writeUInt32BE(h, 20)
  return b
}

const W = { 'x-origin-studio': '1', 'content-type': 'application/json' }

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'origin-assets-'))
  assetsDir = join(dir, 'ASSETS')
  mkdirSync(join(assetsDir, 'UNIVERSE', 'NEBULA'), { recursive: true })
  writeFileSync(join(assetsDir, 'UNIVERSE', 'NEBULA', 'tiny.png'), tinyPng(2, 3))
  if (hasFfmpeg) {
    execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=320x180:rate=30:duration=2', '-pix_fmt', 'yuv420p', join(assetsDir, 'UNIVERSE', 'clip.mp4')])
  }
  relay = await new Promise<ChildProcess>((resolve, reject) => {
    const p = spawn(process.execPath, ['server/index.ts'], {
      env: { ...process.env, ORIGIN_RELAY_PORT: String(PORT), ORIGIN_DATA_DIR: join(dir, 'data'), ORIGIN_ASSETS_DIR: assetsDir, OBS_WS_ENABLED: '0' },
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    p.stdout!.on('data', (d) => String(d).includes('ASSETS') && resolve(p))
    p.on('error', reject)
    setTimeout(() => reject(new Error('relay did not start')), 10000)
  })
})
afterAll(() => {
  relay?.kill()
  rmSync(dir, { recursive: true, force: true })
})

async function list(): Promise<Asset[]> {
  const r = await fetch(`${BASE}?rescan=1`)
  return ((await r.json()) as { assets: Asset[] }).assets
}

describe('素材ライブラリ API', () => {
  it('creates the §7-3 folder structure', () => {
    expect(existsSync(join(assetsDir, 'LIFE', 'DNA'))).toBe(true)
    expect(existsSync(join(assetsDir, 'DATA'))).toBe(true)
  })

  it('lists assets with category, kind and size', async () => {
    const a = (await list()).find((x) => x.filename === 'tiny.png')!
    expect(a).toMatchObject({ category: 'UNIVERSE/NEBULA', kind: 'image', format: 'png', publishable: false, license: 'unknown', nature: 'unknown' })
    expect(a.id).toMatch(/^[a-f0-9]{12}$/)
    if (!hasFfmpeg) expect([a.width, a.height]).toEqual([2, 3])
  })

  it.runIf(hasFfmpeg)('probes video resolution and duration', async () => {
    const v = (await list()).find((x) => x.filename === 'clip.mp4')!
    expect(v).toMatchObject({ kind: 'video', width: 320, height: 180, category: 'UNIVERSE' })
    expect(v.duration).toBeCloseTo(2, 0)
  })

  it.runIf(hasFfmpeg)('serves byte ranges (video seeking)', async () => {
    const v = (await list()).find((x) => x.filename === 'clip.mp4')!
    const r = await fetch(`${BASE}/${v.id}/file`, { headers: { range: 'bytes=10-19' } })
    expect(r.status).toBe(206)
    expect(r.headers.get('content-range')).toBe(`bytes 10-19/${v.bytes}`)
    const body = Buffer.from(await r.arrayBuffer())
    expect(body.equals(readFileSync(join(assetsDir, 'UNIVERSE', 'clip.mp4')).subarray(10, 20))).toBe(true)
    const bad = await fetch(`${BASE}/${v.id}/file`, { headers: { range: `bytes=${v.bytes + 5}-` } })
    expect(bad.status).toBe(416)
  })

  it.runIf(hasFfmpeg)('generates thumbnails', async () => {
    const v = (await list()).find((x) => x.filename === 'clip.mp4')!
    const r = await fetch(`${BASE}/${v.id}/thumb`)
    expect(r.status).toBe(200)
    expect(r.headers.get('content-type')).toBe('image/jpeg')
  })

  it('protects writes against CSRF', async () => {
    const a = (await list())[0]
    const noHeader = await fetch(`${BASE}/${a.id}/meta`, { method: 'PUT', body: '{}' })
    expect(noHeader.status).toBe(403)
    const foreign = await fetch(`${BASE}/${a.id}/meta`, { method: 'PUT', body: '{}', headers: { ...W, origin: 'https://evil.example' } })
    expect(foreign.status).toBe(403)
  })

  it('saves metadata to a sidecar file and computes publishability', async () => {
    const a = (await list()).find((x) => x.filename === 'tiny.png')!
    const r = await fetch(`${BASE}/${a.id}/meta`, {
      method: 'PUT',
      headers: W,
      body: JSON.stringify({ title: 'オリオン大星雲', tags: 'nebula, 星雲', license: 'agency', commercial: 'allowed', nature: 'observation', credit: 'NASA, ESA', source: 'NASA', source_url: 'javascript:alert(1)' }),
    })
    expect(r.status).toBe(200)
    const u = (await r.json()) as Asset
    expect(u).toMatchObject({ title: 'オリオン大星雲', tags: ['nebula', '星雲'], publishable: true, nature: 'observation', source_url: '' })
    const side = JSON.parse(readFileSync(join(assetsDir, 'UNIVERSE', 'NEBULA', 'tiny.png.meta.json'), 'utf8'))
    expect(side.credit).toBe('NASA, ESA')
    // 再走査しても保持される
    expect((await list()).find((x) => x.id === a.id)!.title).toBe('オリオン大星雲')
  })

  it('uploads into a category, sanitising the filename and never overwriting', async () => {
    const up = (name: string, cat = 'LIFE/DNA', body: Buffer = tinyPng(4, 4)) =>
      fetch(`${BASE}/upload?category=${encodeURIComponent(cat)}&filename=${encodeURIComponent(name)}`, { method: 'POST', headers: { 'x-origin-studio': '1' }, body })
    const r1 = await up('../../evil.png')
    expect(r1.status).toBe(201)
    const a1 = (await r1.json()) as Asset
    expect(a1.path).toBe('LIFE/DNA/evil.png')
    const a2 = (await (await up('evil.png')).json()) as Asset
    expect(a2.path).toBe('LIFE/DNA/evil-1.png')
    expect((await up('x.png', '../..')).status).toBe(400)
    expect((await up('x.exe')).status).toBe(400)
    expect((await up('empty.png', 'LIFE/DNA', Buffer.alloc(0))).status).toBe(400)
    expect(existsSync(join(dir, 'evil.png'))).toBe(false)
  })

  it('returns 404 for unknown or malformed ids', async () => {
    expect((await fetch(`${BASE}/000000000000`)).status).toBe(404)
    expect((await fetch(`${BASE}/..%2F..%2Fetc`)).status).toBe(404)
  })
})

describe('素材ヘルパー', () => {
  it('normalizeCategory only accepts the §7-3 tree', () => {
    expect(normalizeCategory('universe/galaxy')).toBe('UNIVERSE/GALAXY')
    expect(normalizeCategory('DATA')).toBe('DATA')
    expect(normalizeCategory('DATA/../..')).toBeNull()
    expect(normalizeCategory('UNIVERSE/FOO')).toBeNull()
  })

  it('sanitizeFilename strips paths and reserved characters', () => {
    expect(sanitizeFilename('..\\..\\a<b>.png')).toBe('a_b_.png')
    expect(sanitizeFilename('.hidden.png')).toBe('hidden.png')
  })

  it('publishability requires known license and commercial use', () => {
    expect(isPublishable(normalizeMeta({ license: 'cc_by', commercial: 'allowed' }))).toBe(true)
    expect(isPublishable(normalizeMeta({ license: 'cc_by_nc', commercial: 'allowed' }))).toBe(false)
    expect(isPublishable(normalizeMeta({ license: 'unknown', commercial: 'allowed' }))).toBe(false)
    expect(isPublishable(normalizeMeta({ license: 'own', commercial: 'unknown' }))).toBe(false)
  })

  it('imageSize reads PNG headers', async () => {
    const f = join(dir, 't.png')
    writeFileSync(f, tinyPng(640, 360))
    expect(await imageSize(f)).toEqual({ width: 640, height: 360 })
  })

  it('parseSceneCommand validates asset_id', () => {
    const ok = parseSceneCommand({ scene: { asset_id: 'abcdef012345' } })
    expect(ok.ok && ok.value.scene.asset_id).toBe('abcdef012345')
    const bad = parseSceneCommand({ scene: { asset_id: '../x' } })
    expect(bad.ok && bad.value.scene.asset_id).toBeUndefined()
    expect(bad.ok && bad.warnings.length).toBe(1)
  })
})
