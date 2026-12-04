import { useCallback, useEffect, useRef, useState } from 'react'
import type { DirectorLibrary } from '../../shared/director.ts'
import { getBusInstance } from './studioBus.ts'

/**
 * シーンリスト（ランダウン）と保存図解 — リレーの /api/library に保存する。
 * 複数の操作パネルで同時に編集しても古い内容で上書きしないよう rev で競合を検出する（409 → 最新を再読込）。
 */
const API = '/api/library'

export type LibraryData = Omit<DirectorLibrary, 'rev'>

async function load(): Promise<DirectorLibrary> {
  const r = await fetch(API)
  if (!r.ok) throw new Error(`シーンリストを読み込めません（HTTP ${r.status}）`)
  return (await r.json()) as DirectorLibrary
}

export function useDirectorLibrary() {
  const [lib, setLib] = useState<DirectorLibrary | null>(null)
  const [error, setError] = useState<string | null>(null)
  const ref = useRef<DirectorLibrary | null>(null)

  const reload = useCallback(async () => {
    try {
      const l = await load()
      ref.current = l
      setLib(l)
      setError(null)
    } catch (e) {
      setError((e as Error).message.includes('HTTP') ? (e as Error).message : 'リレーに接続できません（npm run dev で起動してください）')
    }
  }, [])

  useEffect(() => {
    void reload()
    const bus = getBusInstance()
    return bus?.onLibraryChanged((rev) => {
      if (rev !== ref.current?.rev) void reload()
    })
  }, [reload])

  /** 現在の内容に変更を加えて保存する。成功すれば true */
  const update = useCallback(async (fn: (d: LibraryData) => LibraryData): Promise<boolean> => {
    const cur = ref.current
    if (!cur) return false
    const next = fn({ rundowns: cur.rundowns, graphics: cur.graphics })
    try {
      const r = await fetch(API, {
        method: 'PUT',
        headers: { 'content-type': 'application/json', 'x-origin-studio': '1' },
        body: JSON.stringify({ rev: cur.rev, ...next }),
      })
      const body = (await r.json()) as DirectorLibrary & { error?: string; current?: DirectorLibrary }
      if (r.status === 409 && body.current) {
        ref.current = body.current
        setLib(body.current)
        getBusInstance()?.notify('warn', body.error ?? '他の操作パネルが先に保存しました')
        return false
      }
      if (!r.ok) throw new Error(body.error ?? `HTTP ${r.status}`)
      ref.current = body
      setLib(body)
      return true
    } catch (e) {
      getBusInstance()?.notify('error', `保存できませんでした: ${(e as Error).message}`)
      return false
    }
  }, [])

  return { lib, error, reload, update }
}
