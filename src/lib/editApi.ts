import { useCallback, useEffect, useRef, useState } from 'react'
import { EDIT_API, type EditCheck, type EditJob, type EditProject, type EditSources, type EditSummary, type ExportOptions } from '../../shared/edit.ts'
import { getBusInstance } from './studioBus.ts'

/**
 * ORIGIN EDITOR の API クライアント。
 * プロジェクトはリレー（data/edits/）に保存する。編集は手元で即時反映し、少し待ってから自動保存（rev で競合検出）。
 */
const WRITE = { 'content-type': 'application/json', 'x-origin-studio': '1' }

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let r: Response
  try {
    r = await fetch(EDIT_API + path, init)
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
    throw Object.assign(new Error(msg ?? (r.status === 502 || r.status === 504 ? 'リレーに接続できません（npm run dev で起動してください）' : `HTTP ${r.status}`)), { status: r.status, body })
  }
  return body as T
}

export const editApi = {
  sources: () => call<EditSources>('/sources'),
  projects: () => call<{ projects: EditSummary[] }>('/projects').then((r) => r.projects),
  get: (id: string) => call<EditProject>(`/projects/${id}`),
  create: (body: { name?: string; recordingId?: string }) => call<EditProject>('/projects', { method: 'POST', headers: WRITE, body: JSON.stringify(body) }),
  remove: (id: string) => call<{ ok: true }>(`/projects/${id}`, { method: 'DELETE', headers: WRITE }),
  check: (id: string) => call<EditCheck>(`/projects/${id}/check`),
  exportProject: (id: string, opts: ExportOptions) => call<EditJob>(`/projects/${id}/export`, { method: 'POST', headers: WRITE, body: JSON.stringify(opts) }),
  proxy: (recordingId: string) => call<EditJob>(`/recordings/${encodeURIComponent(recordingId)}/proxy`, { method: 'POST', headers: WRITE }),
  cancel: (jobId: string) => call<{ ok: true }>(`/jobs/${jobId}/cancel`, { method: 'POST', headers: WRITE }),
  reveal: (jobId: string) => call<{ ok: true }>(`/jobs/${jobId}/reveal`, { method: 'POST', headers: WRITE }),
}

const HISTORY = 100

export type SaveState = 'saved' | 'dirty' | 'saving' | 'error' | 'conflict'

/**
 * 編集中のプロジェクト。
 * - change(fn) で変更（元に戻す履歴に積む）。ドラッグ中は change(fn, { transient: true }) → 終わりに commit()
 * - 0.8 秒後に自動保存。別の画面が先に保存していたら conflict（読み込み直すかを選ぶ）
 */
export function useEditProject(id: string | null) {
  const [project, setProject] = useState<EditProject | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [save, setSave] = useState<SaveState>('saved')
  const [hist, setHist] = useState({ undo: 0, redo: 0 })
  const cur = useRef<EditProject | null>(null)
  const savedRev = useRef(0)
  const past = useRef<EditProject[]>([])
  const future = useRef<EditProject[]>([])
  const dragBase = useRef<EditProject | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const inFlight = useRef(false)
  const lastSent = useRef<EditProject | null>(null)
  const flushRef = useRef<() => Promise<void>>(async () => {})

  const syncHist = () => setHist({ undo: past.current.length, redo: future.current.length })

  const load = useCallback(async (pid: string) => {
    try {
      const p = await editApi.get(pid)
      cur.current = p
      savedRev.current = p.rev
      past.current = []
      future.current = []
      syncHist()
      setProject(p)
      setSave('saved')
      setError(null)
    } catch (e) {
      setError((e as Error).message)
      setProject(null)
    }
  }, [])

  useEffect(() => {
    clearTimeout(timer.current)
    if (!id) {
      cur.current = null
      // プロジェクト未選択: 表示をクリア（外部の選択状態に同期するだけ）
      queueMicrotask(() => setProject(null))
      return
    }
    void load(id)
  }, [id, load])

  const flush = useCallback(async () => {
    clearTimeout(timer.current)
    const p = cur.current
    if (!p || inFlight.current) return
    inFlight.current = true
    lastSent.current = p
    setSave('saving')
    try {
      const r = await fetch(`${EDIT_API}/projects/${p.id}`, { method: 'PUT', headers: WRITE, body: JSON.stringify({ ...p, rev: savedRev.current }) })
      const body = (await r.json()) as EditProject & { error?: string }
      if (r.status === 409) {
        setSave('conflict')
        getBusInstance()?.notify('warn', body.error ?? '別の画面が先に保存しました')
        return
      }
      if (!r.ok) throw new Error(body.error ?? `HTTP ${r.status}`)
      savedRev.current = body.rev
      if (cur.current === p) {
        // 保存中に変更がなければ、サーバーの正規化結果に合わせる
        cur.current = body
        setProject(body)
        setSave('saved')
      } else {
        setSave('dirty')
        timer.current = setTimeout(() => void flushRef.current(), 300)
      }
    } catch (e) {
      setSave('error')
      getBusInstance()?.notify('error', `編集内容を保存できませんでした: ${(e as Error).message}`)
    } finally {
      inFlight.current = false
    }
  }, [])

  useEffect(() => {
    flushRef.current = flush
  }, [flush])

  const schedule = useCallback(() => {
    setSave('dirty')
    clearTimeout(timer.current)
    timer.current = setTimeout(() => void flush(), 800)
  }, [flush])

  /** 変更。transient = ドラッグ中（履歴に積まず、commit() で 1 回分として積む） */
  const change = useCallback(
    (fn: (p: EditProject) => EditProject, opts?: { transient?: boolean }) => {
      const p = cur.current
      if (!p) return
      const next = fn(p)
      if (next === p) return
      if (opts?.transient) {
        dragBase.current ??= p
      } else {
        past.current = [...past.current, dragBase.current ?? p].slice(-HISTORY)
        future.current = []
        dragBase.current = null
        syncHist()
      }
      cur.current = next
      setProject(next)
      if (!opts?.transient) schedule()
    },
    [schedule],
  )

  const commit = useCallback(() => {
    if (!dragBase.current || !cur.current) return
    past.current = [...past.current, dragBase.current].slice(-HISTORY)
    future.current = []
    dragBase.current = null
    syncHist()
    schedule()
  }, [schedule])

  const undo = useCallback(() => {
    const prev = past.current.at(-1)
    if (!prev || !cur.current) return
    past.current = past.current.slice(0, -1)
    future.current = [cur.current, ...future.current].slice(0, HISTORY)
    cur.current = prev
    setProject(prev)
    syncHist()
    schedule()
  }, [schedule])

  const redo = useCallback(() => {
    const next = future.current[0]
    if (!next || !cur.current) return
    future.current = future.current.slice(1)
    past.current = [...past.current, cur.current].slice(-HISTORY)
    cur.current = next
    setProject(next)
    syncHist()
    schedule()
  }, [schedule])

  // 別の画面での保存・削除
  const [remote, setRemote] = useState<'changed' | 'deleted' | null>(null)
  useEffect(() => {
    const bus = getBusInstance()
    return bus?.onEditChanged((pid, rev) => {
      if (pid !== cur.current?.id) return
      if (rev === -1) setRemote('deleted')
      else if (rev > savedRev.current) {
        // 自分の保存の応答より先に通知が届く場合があるので、少し待ってから判定する
        setTimeout(() => {
          if (rev > savedRev.current) setRemote('changed')
        }, 1500)
      }
    })
  }, [])

  const reload = useCallback(async () => {
    setRemote(null)
    if (cur.current) await load(cur.current.id)
  }, [load])

  // 画面を離れる前に保存
  useEffect(() => () => void flush(), [flush])

  return { project, error, save, hist, remote, change, commit, undo, redo, reload, flush }
}

/** 録画・ffmpeg の状態（書き出し・プロキシ作成の完了で再取得） */
export function useEditSources(jobs: EditJob[]) {
  const [sources, setSources] = useState<EditSources | null>(null)
  const [error, setError] = useState<string | null>(null)
  const doneCount = jobs.filter((j) => j.state === 'done').length
  const reload = useCallback(async () => {
    try {
      setSources(await editApi.sources())
      setError(null)
    } catch (e) {
      setError((e as Error).message)
    }
  }, [])
  useEffect(() => {
    void reload()
  }, [reload, doneCount])
  return { sources, error, reload }
}
