import { useCallback, useEffect, useRef, useState } from 'react'
import { ARCHIVE_API } from '../../shared/archive.ts'
import { getBusInstance } from './studioBus.ts'

/**
 * ORIGIN ARCHIVE（PHASE 7）の API クライアント。
 * 書き込みは X-Origin-Studio ヘッダー必須。別の操作パネルでの変更は archive-changed で読み直す。
 */
const WRITE = { 'content-type': 'application/json', 'x-origin-studio': '1' }

export async function archiveCall<T>(path: string, init?: { method?: string; body?: unknown }): Promise<T> {
  let r: Response
  try {
    r = await fetch(ARCHIVE_API + path, init?.method ? { method: init.method, headers: WRITE, body: init.body === undefined ? undefined : JSON.stringify(init.body) } : undefined)
  } catch {
    throw new Error('リレーに接続できません（npm run dev で起動してください）')
  }
  const text = await r.text()
  let body: unknown = null
  try {
    body = text ? JSON.parse(text) : null
  } catch {
    /* not json */
  }
  if (!r.ok) {
    const msg = (body as { error?: string } | null)?.error
    throw new Error(msg ?? (r.status === 404 && !body ? 'ARCHIVE が使えません（リレーを再起動してください）' : r.status >= 500 ? 'リレーに接続できません（npm run dev で起動してください）' : `HTTP ${r.status}`))
  }
  return body as T
}

/** 書き込み。失敗は通知に出して null を返す */
export async function archiveWrite<T>(method: 'POST' | 'PATCH' | 'DELETE', path: string, body?: unknown): Promise<T | null> {
  try {
    return await archiveCall<T>(path, { method, body: body ?? {} })
  } catch (e) {
    getBusInstance()?.notify('warn', (e as Error).message)
    return null
  }
}

/** 読み込み（path が null なら読まない）。ARCHIVE の変更通知で読み直す */
export function useArchive<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const seq = useRef(0)
  const load = useCallback(async () => {
    if (!path) return
    const my = ++seq.current
    try {
      const v = await archiveCall<T>(path)
      if (my !== seq.current) return
      setData(v)
      setError(null)
    } catch (e) {
      if (my !== seq.current) return
      setError((e as Error).message)
    }
  }, [path])
  useEffect(() => {
    void load()
  }, [load])
  useEffect(() => getBusInstance()?.onArchiveChanged(() => void load()), [load])
  return { data, error, reload: load }
}
