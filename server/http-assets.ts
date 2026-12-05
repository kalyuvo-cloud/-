/**
 * /api/assets — 素材ライブラリの HTTP API（Vite の /api プロキシ経由で同一オリジンから呼ばれる）
 *
 *   GET  /api/assets                 一覧（?rescan=1 で再走査）
 *   GET  /api/assets/:id             1 件
 *   GET  /api/assets/:id/file        素材ファイル（Range 対応: 動画のシーク用）
 *   GET  /api/assets/:id/thumb       サムネイル
 *   PUT  /api/assets/:id/meta        メタデータ更新
 *   POST /api/assets/upload?category=UNIVERSE/GALAXY&filename=x.mp4   素材追加（本文 = ファイル）
 *
 * 書き込み系は CSRF 対策として「localhost の Origin」かつ「X-Origin-Studio ヘッダー」を必須にする。
 * （他サイトからの fetch はカスタムヘッダーでプリフライトが発生し、ここでは許可しないため届かない）
 */
import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { AssetLibrary, HttpError } from './assets.ts'

const MIME: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  avif: 'image/avif',
  mp4: 'video/mp4',
  m4v: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  ogg: 'audio/ogg',
  flac: 'audio/flac',
}

const LOCAL_ORIGIN = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/

export interface AssetRoutesOptions {
  maxUploadBytes: number
  onChange?: () => void
}

export function json(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
  res.end(JSON.stringify(body))
}

export async function readJson(req: IncomingMessage, limit = 64 * 1024): Promise<unknown> {
  let size = 0
  const chunks: Buffer[] = []
  for await (const c of req) {
    size += (c as Buffer).length
    if (size > limit) throw new HttpError(413, '本文が大きすぎます')
    chunks.push(c as Buffer)
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw new HttpError(400, 'JSON を解析できません')
  }
}

export function assertWritable(req: IncomingMessage) {
  const origin = req.headers.origin
  if (req.headers['x-origin-studio'] !== '1') throw new HttpError(403, 'forbidden')
  if (origin && !LOCAL_ORIGIN.test(origin)) throw new HttpError(403, 'origin not allowed')
}

export function createAssetRoutes(lib: AssetLibrary, opts: AssetRoutesOptions) {
  return async function handle(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
    const url = new URL(req.url ?? '/', 'http://localhost')
    if (!url.pathname.startsWith('/api/assets')) return false
    const parts = url.pathname.split('/').filter(Boolean) // ['api','assets',id?,sub?]
    const method = req.method ?? 'GET'
    try {
      if (parts.length === 2 && method === 'GET') {
        if (url.searchParams.get('rescan') === '1' || lib.list().length === 0) await lib.scan()
        json(res, 200, { assets: lib.list(), root: lib.root, ffprobe: lib.ffprobe, ffmpeg: lib.ffmpeg })
        return true
      }
      if (parts.length === 3 && parts[2] === 'upload' && method === 'POST') {
        assertWritable(req)
        const category = url.searchParams.get('category') ?? ''
        const filename = url.searchParams.get('filename') ?? ''
        const a = await lib.upload(category, filename, req, opts.maxUploadBytes)
        opts.onChange?.()
        json(res, 201, a)
        return true
      }
      const id = parts[2]
      if (!id || !/^[a-f0-9]{12}$/.test(id)) throw new HttpError(404, 'not found')
      let a = lib.get(id)
      if (!a && lib.list().length === 0) {
        await lib.scan()
        a = lib.get(id)
      }
      if (!a) throw new HttpError(404, '素材が見つかりません')

      if (parts.length === 3 && method === 'GET') {
        json(res, 200, a)
        return true
      }
      if (parts[3] === 'meta' && method === 'PUT') {
        assertWritable(req)
        const next = lib.updateMeta(id, await readJson(req))
        opts.onChange?.()
        json(res, 200, next)
        return true
      }
      if (parts[3] === 'file' && (method === 'GET' || method === 'HEAD')) {
        await sendFile(req, res, lib.absPath(a), MIME[a.format] ?? 'application/octet-stream')
        return true
      }
      if (parts[3] === 'thumb' && method === 'GET') {
        const t = await lib.thumbnail(id)
        if (t) await sendFile(req, res, t, 'image/jpeg')
        else if (a.kind === 'image') await sendFile(req, res, lib.absPath(a), MIME[a.format] ?? 'image/jpeg')
        else throw new HttpError(404, 'サムネイルを生成できません（ffmpeg が必要）')
        return true
      }
      throw new HttpError(404, 'not found')
    } catch (e) {
      const status = e instanceof HttpError ? e.status : 500
      if (!res.headersSent) json(res, status, { error: (e as Error).message })
      else res.destroy()
      return true
    }
  }
}

/** ファイル送信（Range 対応） */
export async function sendFile(req: IncomingMessage, res: ServerResponse, file: string, type: string) {
  let st
  try {
    st = await stat(file)
  } catch {
    throw new HttpError(404, 'ファイルが見つかりません（移動または削除された可能性があります）')
  }
  const size = st.size
  const headers: Record<string, string | number> = {
    'content-type': type,
    'accept-ranges': 'bytes',
    'cache-control': 'private, max-age=300',
    'last-modified': st.mtime.toUTCString(),
  }
  const range = req.headers.range
  const m = range ? /^bytes=(\d*)-(\d*)$/.exec(range) : null
  if (m && (m[1] !== '' || m[2] !== '')) {
    let start = m[1] === '' ? size - Number(m[2]) : Number(m[1])
    let end = m[1] === '' || m[2] === '' ? size - 1 : Number(m[2])
    start = Math.max(0, start)
    end = Math.min(size - 1, end)
    if (start > end || start >= size) {
      res.writeHead(416, { 'content-range': `bytes */${size}` }).end()
      return
    }
    res.writeHead(206, { ...headers, 'content-range': `bytes ${start}-${end}/${size}`, 'content-length': end - start + 1 })
    if (req.method === 'HEAD') return void res.end()
    createReadStream(file, { start, end }).on('error', () => res.destroy()).pipe(res)
    return
  }
  res.writeHead(200, { ...headers, 'content-length': size })
  if (req.method === 'HEAD') return void res.end()
  createReadStream(file).on('error', () => res.destroy()).pipe(res)
}
