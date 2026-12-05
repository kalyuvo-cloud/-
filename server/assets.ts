/**
 * AssetLibrary — ORIGIN VISUAL 素材ライブラリ（§7-3）
 *
 * - ASSETS/ を走査し、画像・動画を一覧化（カテゴリー = フォルダ）
 * - 解像度・長さは ffprobe で取得（なければ PNG/JPEG のヘッダーから解像度のみ）
 * - メタデータ（タグ・出典・ライセンス・素材の性質など）は「<ファイル>.meta.json」に保存
 * - サムネイルは ffmpeg で data/thumbs/ に生成してキャッシュ
 * - 素材 ID は ASSETS/ からの相対パスのハッシュ（12 桁）
 */
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createWriteStream, existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { open, readdir, stat } from 'node:fs/promises'
import { basename, dirname, extname, join, relative, resolve, sep } from 'node:path'
import type { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import {
  ASSET_TREE,
  EMPTY_META,
  isPublishable,
  kindOf,
  normalizeMeta,
  type Asset,
  type AssetMeta,
} from '../shared/assets.ts'

const META_SUFFIX = '.meta.json'
const MAX_FILES = 20000
const MAX_DEPTH = 5

interface ProbeCacheEntry {
  size: number
  mtimeMs: number
  width?: number
  height?: number
  duration?: number
}

export class AssetLibrary {
  readonly root: string
  private dataDir: string
  private assets = new Map<string, Asset>()
  private probeCache = new Map<string, ProbeCacheEntry>()
  private probeCacheFile: string
  private thumbDir: string
  ffprobe: boolean | null = null
  ffmpeg: boolean | null = null
  private scanning: Promise<Asset[]> | null = null
  private thumbQueue: Promise<unknown> = Promise.resolve()

  constructor(root: string, dataDir: string) {
    this.root = resolve(root)
    this.dataDir = resolve(dataDir)
    this.probeCacheFile = join(this.dataDir, 'asset-probe-cache.json')
    this.thumbDir = join(this.dataDir, 'thumbs')
    try {
      const raw = JSON.parse(readFileSync(this.probeCacheFile, 'utf8')) as Record<string, ProbeCacheEntry>
      for (const [k, v] of Object.entries(raw)) this.probeCache.set(k, v)
    } catch {
      /* none */
    }
  }

  /** §7-3 のフォルダ構成を作成（既存のものは変更しない） */
  ensureStructure() {
    for (const [top, subs] of Object.entries(ASSET_TREE)) {
      mkdirSync(join(this.root, top), { recursive: true })
      for (const s of subs) mkdirSync(join(this.root, top, s), { recursive: true })
    }
  }

  list(): Asset[] {
    return [...this.assets.values()].sort((a, b) => a.path.localeCompare(b.path))
  }

  get(id: string): Asset | undefined {
    return this.assets.get(id)
  }

  absPath(a: Asset) {
    return join(this.root, ...a.path.split('/'))
  }

  /** 同時に複数回呼ばれても走査は 1 回だけ行う */
  scan(): Promise<Asset[]> {
    if (!this.scanning) {
      this.scanning = this.doScan().finally(() => {
        this.scanning = null
      })
    }
    return this.scanning
  }

  private async doScan(): Promise<Asset[]> {
    if (this.ffprobe === null) this.ffprobe = await hasBinary('ffprobe')
    if (this.ffmpeg === null) this.ffmpeg = await hasBinary('ffmpeg')
    const files: string[] = []
    const walk = async (dir: string, depth: number) => {
      if (depth > MAX_DEPTH || files.length >= MAX_FILES) return
      let entries
      try {
        entries = await readdir(dir, { withFileTypes: true })
      } catch {
        return
      }
      for (const e of entries) {
        if (e.name.startsWith('.')) continue
        const p = join(dir, e.name)
        if (e.isDirectory()) await walk(p, depth + 1)
        else if (e.isFile() && !e.name.endsWith(META_SUFFIX) && kindOf(e.name)) files.push(p)
      }
    }
    await walk(this.root, 0)

    const next = new Map<string, Asset>()
    for (const file of files) {
      try {
        const a = await this.load(file)
        next.set(a.id, a)
      } catch {
        /* 読めないファイルはスキップ（壊れたファイル・権限など） */
      }
    }
    this.assets = next
    this.saveProbeCache()
    return this.list()
  }

  /** 1 ファイルを読み込んで Asset を作る */
  private async load(file: string): Promise<Asset> {
    const rel = relative(this.root, file).split(sep).join('/')
    const st = await stat(file)
    const kind = kindOf(file)!
    const probe = await this.probe(rel, file, st.size, st.mtimeMs, kind)
    const meta = readMeta(file)
    const dir = dirname(rel)
    return {
      ...meta,
      id: idFor(rel),
      filename: basename(file),
      path: rel,
      category: dir === '.' ? 'UNCATEGORIZED' : dir,
      kind,
      format: extname(file).slice(1).toLowerCase(),
      bytes: st.size,
      ...probe,
      modified: st.mtime.toISOString(),
      publishable: isPublishable(meta),
    }
  }

  private async probe(rel: string, file: string, size: number, mtimeMs: number, kind: Asset['kind']) {
    const cached = this.probeCache.get(rel)
    if (cached && cached.size === size && cached.mtimeMs === mtimeMs) {
      return { width: cached.width, height: cached.height, duration: cached.duration }
    }
    let r: { width?: number; height?: number; duration?: number } = {}
    if (this.ffprobe) r = await ffprobe(file)
    if (!r.width && kind === 'image') r = { ...r, ...(await imageSize(file)) }
    this.probeCache.set(rel, { size, mtimeMs, ...r })
    return r
  }

  private saveProbeCache() {
    try {
      mkdirSync(this.dataDir, { recursive: true })
      const obj: Record<string, ProbeCacheEntry> = {}
      for (const a of this.assets.values()) {
        const c = this.probeCache.get(a.path)
        if (c) obj[a.path] = c
      }
      atomicWrite(this.probeCacheFile, JSON.stringify(obj))
    } catch {
      /* キャッシュなので失敗しても続行 */
    }
  }

  updateMeta(id: string, patch: unknown): Asset | undefined {
    const a = this.assets.get(id)
    if (!a) return undefined
    const meta = normalizeMeta(patch, pickMeta(a))
    const file = this.absPath(a)
    atomicWrite(file + META_SUFFIX, JSON.stringify(meta, null, 2))
    const next: Asset = { ...a, ...meta, publishable: isPublishable(meta) }
    this.assets.set(id, next)
    return next
  }

  /** サムネイル（480px 幅 JPEG）のパス。生成できない場合は null */
  async thumbnail(id: string): Promise<string | null> {
    const a = this.assets.get(id)
    if (!a || !this.ffmpeg || a.kind === 'audio') return null
    mkdirSync(this.thumbDir, { recursive: true })
    const out = join(this.thumbDir, `${id}-${Date.parse(a.modified)}.jpg`)
    if (existsSync(out)) return out
    // ffmpeg は重いので 1 本ずつ直列に処理する
    const job = this.thumbQueue.then(() =>
      run('ffmpeg', [
        '-v', 'error', '-y',
        ...(a.kind === 'video' ? ['-ss', String(Math.min(1, (a.duration ?? 2) / 2))] : []),
        '-i', this.absPath(a),
        '-frames:v', '1',
        '-vf', 'scale=480:-2',
        '-q:v', '4',
        out,
      ]),
    )
    this.thumbQueue = job.catch(() => {})
    try {
      await job
      return existsSync(out) ? out : null
    } catch {
      return null
    }
  }

  /**
   * アップロード（ストリームを .part に書いてから rename）。同名ファイルは上書きせず連番を付ける。
   */
  async upload(category: string, filename: string, body: Readable, maxBytes: number): Promise<Asset> {
    const cat = normalizeCategory(category)
    if (!cat) throw new HttpError(400, 'カテゴリーが不正です')
    const name = sanitizeFilename(filename)
    if (!name || !kindOf(name)) throw new HttpError(400, '対応していないファイル形式です')
    const dir = join(this.root, ...cat.split('/'))
    mkdirSync(dir, { recursive: true })
    let target = join(dir, name)
    for (let i = 1; existsSync(target); i++) {
      const ext = extname(name)
      target = join(dir, `${basename(name, ext)}-${i}${ext}`)
    }
    const part = target + '.part'
    let bytes = 0
    body.on('data', (c: Buffer) => {
      bytes += c.length
      if (bytes > maxBytes) body.destroy(new HttpError(413, 'ファイルが大きすぎます'))
    })
    try {
      await pipeline(body, createWriteStream(part))
      if (bytes === 0) throw new HttpError(400, '空のファイルです')
      renameSync(part, target)
    } catch (e) {
      try {
        unlinkSync(part)
      } catch {
        /* ignore */
      }
      throw e
    }
    const a = await this.load(target)
    this.assets.set(a.id, a)
    this.saveProbeCache()
    return a
  }
}

export class HttpError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

// ───────────────────────── helpers ─────────────────────────

export function idFor(rel: string) {
  return createHash('sha1').update(rel).digest('hex').slice(0, 12)
}

function pickMeta(a: AssetMeta): AssetMeta {
  const m = {} as Record<string, unknown>
  for (const k of Object.keys(EMPTY_META)) m[k] = (a as unknown as Record<string, unknown>)[k]
  return m as unknown as AssetMeta
}

function readMeta(file: string): AssetMeta {
  try {
    return normalizeMeta(JSON.parse(readFileSync(file + META_SUFFIX, 'utf8')))
  } catch {
    return { ...EMPTY_META, tags: [] }
  }
}

function atomicWrite(file: string, data: string) {
  const tmp = file + '.tmp'
  writeFileSync(tmp, data)
  renameSync(tmp, file)
}

/** 'UNIVERSE/GALAXY' 形式。§7-3 の構成（または UNCATEGORIZED）のみ許可し、パス操作を防ぐ */
export function normalizeCategory(c: string): string | null {
  const parts = c.toUpperCase().split('/').filter(Boolean)
  if (parts.length === 1 && parts[0] === 'UNCATEGORIZED') return 'UNCATEGORIZED'
  if (parts.length < 1 || parts.length > 2) return null
  const subs = ASSET_TREE[parts[0]]
  if (!subs) return null
  if (parts.length === 2 && !subs.includes(parts[1])) return null
  return parts.join('/')
}

export function sanitizeFilename(f: string): string {
  const base = basename(f.replace(/\\/g, '/'))
    .normalize('NFC')
    // oxlint-disable-next-line no-control-regex -- 制御文字をファイル名から除去するため意図的
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_')
    .replace(/^\.+/, '')
    .trim()
  return base.slice(-120)
}

function run(cmd: string, args: string[], timeout = 30000) {
  return new Promise<string>((res, rej) =>
    execFile(cmd, args, { timeout, windowsHide: true, maxBuffer: 4 * 1024 * 1024 }, (err, stdout) => (err ? rej(err) : res(stdout))),
  )
}

async function hasBinary(cmd: string) {
  try {
    await run(cmd, ['-version'], 5000)
    return true
  } catch {
    return false
  }
}

async function ffprobe(file: string): Promise<{ width?: number; height?: number; duration?: number }> {
  try {
    const out = await run('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height:format=duration', '-of', 'json', file], 15000)
    const j = JSON.parse(out) as { streams?: { width?: number; height?: number }[]; format?: { duration?: string } }
    const s = j.streams?.[0] ?? {}
    const d = Number(j.format?.duration)
    return { width: s.width, height: s.height, ...(Number.isFinite(d) && d > 0.05 ? { duration: Math.round(d * 100) / 100 } : {}) }
  } catch {
    return {}
  }
}

/** ffprobe がない環境向け: PNG / JPEG のヘッダーから解像度を読む */
export async function imageSize(file: string): Promise<{ width?: number; height?: number }> {
  let fh
  try {
    fh = await open(file, 'r')
    const buf = Buffer.alloc(64 * 1024)
    const { bytesRead } = await fh.read(buf, 0, buf.length, 0)
    const b = buf.subarray(0, bytesRead)
    if (b.length > 24 && b.readUInt32BE(0) === 0x89504e47) return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) }
    if (b[0] === 0xff && b[1] === 0xd8) {
      let i = 2
      while (i + 9 < b.length) {
        if (b[i] !== 0xff) {
          i++
          continue
        }
        const marker = b[i + 1]
        const len = b.readUInt16BE(i + 2)
        if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
          return { height: b.readUInt16BE(i + 5), width: b.readUInt16BE(i + 7) }
        }
        i += 2 + len
      }
    }
  } catch {
    /* ignore */
  } finally {
    await fh?.close()
  }
  return {}
}
