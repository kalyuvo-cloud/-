/**
 * /api/library — シーンリスト（ランダウン）と保存した図解
 *
 *   GET /api/library          { rev, rundowns, graphics }
 *   PUT /api/library          本文 { rev, rundowns, graphics }。rev が現在と違えば 409（他の操作パネルが先に保存した）
 *
 * data/library.json に原子的に保存する。書き込みは素材 API と同じく
 * 「localhost の Origin」かつ「X-Origin-Studio: 1 ヘッダー」を必須にする（CSRF 対策）。
 */
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { normalizeLibrary, type DirectorLibrary } from '../shared/director.ts'

const LOCAL_ORIGIN = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/
const MAX_BODY = 4 * 1024 * 1024

export class LibraryStore {
  private file: string
  private data: DirectorLibrary

  constructor(file: string) {
    this.file = file
    let saved: Partial<DirectorLibrary> = {}
    try {
      saved = JSON.parse(readFileSync(file, 'utf8')) as Partial<DirectorLibrary>
    } catch {
      /* 初回 or 破損 */
    }
    this.data = { rev: Number(saved.rev) || 0, ...normalizeLibrary(saved) }
  }

  get(): DirectorLibrary {
    return this.data
  }

  /** 成功すれば新しい内容、rev 不一致なら null */
  put(body: unknown): DirectorLibrary | null {
    const b = (typeof body === 'object' && body !== null ? body : {}) as Record<string, unknown>
    if (Number(b.rev) !== this.data.rev) return null
    this.data = { rev: this.data.rev + 1, ...normalizeLibrary(b) }
    mkdirSync(dirname(this.file), { recursive: true })
    const tmp = this.file + '.tmp'
    writeFileSync(tmp, JSON.stringify(this.data, null, 2))
    renameSync(tmp, this.file)
    return this.data
  }
}

function json(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
  res.end(JSON.stringify(body))
}

export function createLibraryRoutes(store: LibraryStore, onChange: (rev: number) => void) {
  return async function handle(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
    const url = new URL(req.url ?? '/', 'http://localhost')
    if (url.pathname !== '/api/library') return false
    if (req.method === 'GET') {
      json(res, 200, store.get())
      return true
    }
    if (req.method !== 'PUT') {
      json(res, 405, { error: 'method not allowed' })
      return true
    }
    const origin = req.headers.origin
    if (req.headers['x-origin-studio'] !== '1' || (origin && !LOCAL_ORIGIN.test(origin))) {
      json(res, 403, { error: 'forbidden' })
      return true
    }
    let size = 0
    const chunks: Buffer[] = []
    for await (const c of req) {
      size += (c as Buffer).length
      if (size > MAX_BODY) {
        json(res, 413, { error: '本文が大きすぎます' })
        req.destroy()
        return true
      }
      chunks.push(c as Buffer)
    }
    let body: unknown
    try {
      body = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    } catch {
      json(res, 400, { error: 'JSON を解析できません' })
      return true
    }
    try {
      const next = store.put(body)
      if (!next) {
        json(res, 409, { error: '他の操作パネルが先に保存しました。最新の内容を読み込み直してください', current: store.get() })
        return true
      }
      onChange(next.rev)
      json(res, 200, next)
    } catch (e) {
      json(res, 500, { error: `保存に失敗しました: ${(e as Error).message}` })
    }
    return true
  }
}
