import { useCallback, useEffect, useState } from 'react'
import { ASSET_API, type Asset, type AssetMeta } from '../../shared/assets.ts'
import { getBusInstance } from './studioBus.ts'

/** 素材ライブラリ API クライアント（/api は Vite がリレーへ転送） */
const WRITE_HEADERS = { 'x-origin-studio': '1' }

async function errorOf(r: Response) {
  try {
    return ((await r.json()) as { error?: string }).error ?? `HTTP ${r.status}`
  } catch {
    return r.status === 502 || r.status === 504 ? 'リレーに接続できません（npm run dev で起動してください）' : `HTTP ${r.status}`
  }
}

export interface LibraryInfo {
  assets: Asset[]
  root: string
  ffprobe: boolean | null
  ffmpeg: boolean | null
}

export async function fetchLibrary(rescan = false): Promise<LibraryInfo> {
  const r = await fetch(`${ASSET_API}${rescan ? '?rescan=1' : ''}`)
  if (!r.ok) throw new Error(await errorOf(r))
  return (await r.json()) as LibraryInfo
}

export async function saveMeta(id: string, meta: Partial<AssetMeta>): Promise<Asset> {
  const r = await fetch(`${ASSET_API}/${id}/meta`, {
    method: 'PUT',
    headers: { ...WRITE_HEADERS, 'content-type': 'application/json' },
    body: JSON.stringify(meta),
  })
  if (!r.ok) throw new Error(await errorOf(r))
  return (await r.json()) as Asset
}

/** 進捗つきアップロード（fetch はアップロード進捗を取れないので XHR） */
export function uploadAsset(file: File, category: string, onProgress?: (ratio: number) => void): Promise<Asset> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('POST', `${ASSET_API}/upload?category=${encodeURIComponent(category)}&filename=${encodeURIComponent(file.name)}`)
    xhr.setRequestHeader('x-origin-studio', '1')
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(e.loaded / e.total)
    xhr.onload = () => {
      if (xhr.status === 201) resolve(JSON.parse(xhr.responseText) as Asset)
      else {
        let msg = `HTTP ${xhr.status}`
        try {
          msg = (JSON.parse(xhr.responseText) as { error?: string }).error ?? msg
        } catch {
          /* ignore */
        }
        reject(new Error(msg))
      }
    }
    xhr.onerror = () => reject(new Error('アップロードに失敗しました（リレーに接続できません）'))
    xhr.send(file)
  })
}

export function useLibrary() {
  const [info, setInfo] = useState<LibraryInfo | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  const reload = useCallback(async (rescan = false) => {
    setLoading(true)
    try {
      setInfo(await fetchLibrary(rescan))
      setError(null)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void reload(true)
    return getBusInstance()?.onAssetsChanged(() => void reload(false))
  }, [reload])

  const replace = useCallback((a: Asset) => {
    setInfo((cur) => (cur ? { ...cur, assets: cur.assets.map((x) => (x.id === a.id ? a : x)) } : cur))
  }, [])

  return { info, error, loading, reload, replace }
}

export function formatBytes(n: number) {
  if (n < 1024) return `${n} B`
  if (n < 1024 ** 2) return `${(n / 1024).toFixed(0)} KB`
  if (n < 1024 ** 3) return `${(n / 1024 ** 2).toFixed(1)} MB`
  return `${(n / 1024 ** 3).toFixed(2)} GB`
}

export function formatDuration(s?: number) {
  if (s === undefined) return '—'
  const m = Math.floor(s / 60)
  return `${m}:${String(Math.floor(s % 60)).padStart(2, '0')}`
}
