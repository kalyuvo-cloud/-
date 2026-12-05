import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Asset } from '../../shared/assets.ts'
import {
  computeTimeline,
  EDIT_FORMATS,
  formatTime,
  locate,
  newEditId,
  sceneMarkers,
  splitAt,
  type EditProject,
  type EditSummary,
  type ItemRole,
  type RecordingSource,
} from '../../shared/edit.ts'
import { AudioInspector, AudioPanel, ClipInspector, CueInspector, ExportPanel, FormatPanel, JobCard, SubtitleTools } from '../components/editor/Panels.tsx'
import { Preview } from '../components/editor/Preview.tsx'
import { Timeline, type DragMode, type Selection } from '../components/editor/Timeline.tsx'
import { Button, cx, inputCls, Panel } from '../components/ui.tsx'
import { fetchLibrary } from '../lib/assetsApi.ts'
import { editApi, useEditProject, useEditSources } from '../lib/editApi.ts'
import { useSettings } from '../lib/settings.ts'
import { getBusInstance, useStudioBus } from '../lib/studioBus.ts'

/**
 * SCREEN 04: EDITOR（PHASE 6）
 * 収録（OBS の録画）を切り出して並べ、字幕・テロップ・BGM・効果音を加えて FFmpeg で書き出す。
 * 高度な編集は書き出したパッケージ（字幕なし版・音声 stem・SRT）を Premiere Pro / After Effects で行う（§9-4）。
 */
const LS_PROJECT = 'origin.editor.project'
const notify = (level: 'info' | 'warn' | 'error', m: string) => getBusInstance()?.notify(level, m)
const r3 = (n: number) => Math.round(n * 1000) / 1000
type Tab = 'select' | 'subs' | 'audio' | 'export'

export function EditorScreen() {
  const settings = useSettings()
  const { connection, editJobs } = useStudioBus('control', settings.relayUrl)
  const [projects, setProjects] = useState<EditSummary[] | null>(null)
  const [projectId, setProjectId] = useState<string | null>(() => localStorage.getItem(LS_PROJECT))
  const { sources, error: sourcesError, reload: reloadSources } = useEditSources(editJobs)
  const [assets, setAssets] = useState<Asset[]>([])
  const ed = useEditProject(projectId)
  const project = ed.project

  const reloadProjects = useCallback(async () => {
    try {
      setProjects(await editApi.projects())
    } catch {
      setProjects(null)
    }
  }, [])
  useEffect(() => {
    void reloadProjects()
  }, [reloadProjects, connection])
  useEffect(() => {
    if (projectId) localStorage.setItem(LS_PROJECT, projectId)
    else localStorage.removeItem(LS_PROJECT)
  }, [projectId])
  // 保存済みの ID が消えていたら選択を外す
  useEffect(() => {
    if (ed.error && projectId) queueMicrotask(() => setProjectId(null))
  }, [ed.error, projectId])

  useEffect(() => {
    let alive = true
    const load = () =>
      fetchLibrary()
        .then((l) => alive && setAssets(l.assets))
        .catch(() => {})
    void load()
    const off = getBusInstance()?.onAssetsChanged(() => void load())
    return () => {
      alive = false
      off?.()
    }
  }, [])

  const create = async (body: { name?: string; recordingId?: string }) => {
    try {
      const p = await editApi.create(body)
      setProjectId(p.id)
      void reloadProjects()
      notify('info', `プロジェクト「${p.name}」を作成しました`)
    } catch (e) {
      notify('error', (e as Error).message)
    }
  }

  if (connection !== 'relay' && projects === null) {
    return (
      <div className="p-5">
        <Panel title="EDITOR">
          <p className="text-[13px] leading-relaxed text-mute">
            EDITOR はリレー（録画ファイルと FFmpeg を扱うローカルサーバー）が必要です。<code className="font-mono">npm run dev</code> で起動してください。
          </p>
        </Panel>
      </div>
    )
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <ProjectBar
        projects={projects ?? []}
        projectId={projectId}
        project={project}
        save={ed.save}
        hist={ed.hist}
        onSelect={(id) => setProjectId(id)}
        onNew={() => void create({ name: '新しいプロジェクト' })}
        onRename={(name) => ed.change((p) => ({ ...p, name }))}
        onUndo={ed.undo}
        onRedo={ed.redo}
        onDelete={async () => {
          if (!project || !window.confirm(`プロジェクト「${project.name}」を削除しますか？\n（録画ファイルや書き出した動画は削除されません。プロジェクトは data/edits/.trash に移動します）`)) return
          try {
            await editApi.remove(project.id)
            setProjectId(null)
            void reloadProjects()
          } catch (e) {
            notify('error', (e as Error).message)
          }
        }}
      />
      {ed.remote && (
        <div className="flex items-center gap-3 border-b border-warn/30 bg-warn/5 px-5 py-2 text-[12px] text-warn">
          {ed.remote === 'deleted' ? 'このプロジェクトは別の画面で削除されました。' : 'このプロジェクトは別の画面で更新されました。'}
          {ed.remote === 'changed' && (
            <button className="underline" onClick={() => void ed.reload()}>
              読み込み直す（この画面の未保存の変更は失われます）
            </button>
          )}
        </div>
      )}
      {ed.save === 'conflict' && (
        <div className="flex items-center gap-3 border-b border-warn/30 bg-warn/5 px-5 py-2 text-[12px] text-warn">
          別の画面が先に保存したため、この画面の変更を保存できませんでした。
          <button className="underline" onClick={() => void ed.reload()}>
            最新を読み込む
          </button>
        </div>
      )}
      {project ? (
        <Workspace
          key={project.id}
          project={project}
          ed={ed}
          sources={sources?.recordings ?? []}
          assets={assets}
          jobs={editJobs}
          onProxy={(id) => void editApi.proxy(id).catch((e: Error) => notify('error', e.message))}
          ffmpeg={sources?.ffmpeg ?? null}
        />
      ) : (
        <Welcome
          sources={sources?.recordings ?? null}
          sourcesError={sourcesError}
          ffmpeg={sources?.ffmpeg ?? null}
          projects={projects ?? []}
          onOpen={setProjectId}
          onCreate={(recordingId) => void create({ recordingId })}
          onCreateEmpty={() => void create({ name: '新しいプロジェクト' })}
          onProxy={(id) => void editApi.proxy(id).then(() => reloadSources()).catch((e: Error) => notify('error', e.message))}
          jobs={editJobs}
        />
      )}
    </div>
  )
}

// ───────────────────────── header ─────────────────────────

function ProjectBar(p: {
  projects: EditSummary[]
  projectId: string | null
  project: EditProject | null
  save: string
  hist: { undo: number; redo: number }
  onSelect: (id: string | null) => void
  onNew: () => void
  onRename: (n: string) => void
  onUndo: () => void
  onRedo: () => void
  onDelete: () => void
}) {
  const saveLabel = { saved: '保存済み', dirty: '未保存', saving: '保存中…', error: '保存エラー', conflict: '競合' }[p.save] ?? ''
  return (
    <div className="flex items-center gap-3 border-b border-line/70 px-5 py-2.5">
      <span className="label">PROJECT</span>
      <select className={cx(inputCls, 'max-w-56 shrink-0 py-1.5 text-[12.5px]')} value={p.projectId ?? ''} onChange={(e) => p.onSelect(e.target.value || null)}>
        <option value="">（一覧・新規作成）</option>
        {p.projects.map((x) => (
          <option key={x.id} value={x.id}>
            {x.name}
          </option>
        ))}
      </select>
      {p.project && (
        <>
          <input
            aria-label="プロジェクト名"
            className={cx(inputCls, 'max-w-72 min-w-40 py-1.5 text-[13px]')}
            value={p.project.name}
            maxLength={80}
            onChange={(e) => p.onRename(e.target.value)}
          />
          <span className="shrink-0 whitespace-nowrap font-mono text-[10.5px] text-faint">{EDIT_FORMATS[p.project.format].label}</span>
          <span className={cx('shrink-0 whitespace-nowrap font-mono text-[10.5px]', p.save === 'saved' ? 'text-faint' : p.save === 'error' || p.save === 'conflict' ? 'text-warn' : 'text-accent')}>{saveLabel}</span>
          <div className="ml-auto flex shrink-0 items-center gap-2 whitespace-nowrap">
            <Button className="px-2.5 py-1 text-[12px]" disabled={!p.hist.undo} onClick={p.onUndo} title="元に戻す（Ctrl+Z）">
              ↶ 戻す
            </Button>
            <Button className="px-2.5 py-1 text-[12px]" disabled={!p.hist.redo} onClick={p.onRedo} title="やり直す（Ctrl+Shift+Z）">
              ↷ やり直す
            </Button>
            <Button className="px-2.5 py-1 text-[12px]" onClick={p.onNew}>
              ＋ 新規
            </Button>
            <Button className="px-2.5 py-1 text-[12px] hover:text-live" onClick={p.onDelete}>
              削除
            </Button>
          </div>
        </>
      )}
    </div>
  )
}

// ───────────────────────── welcome ─────────────────────────

function Welcome(p: {
  sources: RecordingSource[] | null
  sourcesError: string | null
  ffmpeg: boolean | null
  projects: EditSummary[]
  onOpen: (id: string) => void
  onCreate: (recordingId: string) => void
  onCreateEmpty: () => void
  onProxy: (id: string) => void
  jobs: ReturnType<typeof useStudioBus>['editJobs']
}) {
  return (
    <div className="grid min-h-0 flex-1 grid-cols-1 gap-5 overflow-auto p-5 xl:grid-cols-2">
      <Panel title="収録から編集を始める" right={<span className="font-mono text-[10.5px] text-faint">data/recordings.json</span>}>
        {p.ffmpeg === false && (
          <p className="mb-3 rounded-md border border-warn/30 bg-warn/5 px-3 py-2 text-[12px] text-warn">FFmpeg が見つかりません。書き出しとプレビュー用変換には FFmpeg が必要です（winget install Gyan.FFmpeg）。</p>
        )}
        {p.sourcesError && <p className="text-[12px] text-warn">{p.sourcesError}</p>}
        {p.sources && p.sources.length === 0 && (
          <p className="text-[12.5px] leading-relaxed text-faint">まだ収録がありません。STUDIO で録画すると、ここに表示されます。素材だけで編集する場合は空のプロジェクトを作成してください。</p>
        )}
        <ul className="space-y-2">
          {p.sources?.map((r) => (
            <li key={r.id} className="flex items-center gap-3 rounded-lg border border-line bg-deep px-3 py-2">
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13px]">{r.label}</div>
                <div className="truncate font-mono text-[10.5px] text-faint">
                  {r.filename} ・ {formatTime(r.duration)} ・ {r.audioStreams} 音声トラック ・ 映像切替 {r.scenes.length}
                </div>
                {!r.exists && <div className="text-[11px] text-live">録画ファイルが見つかりません（移動・削除された可能性）</div>}
                {r.status === 'recording' && <div className="text-[11px] text-accent">録画中</div>}
              </div>
              {r.exists && r.playable === 'none' && (
                <Button className="px-2.5 py-1 text-[11.5px]" onClick={() => p.onProxy(r.id)} title="MKV などブラウザで再生できない形式をプレビュー用に変換（540p）">
                  プレビュー用に変換
                </Button>
              )}
              <Button variant="primary" className="px-3 py-1 text-[12px]" disabled={!r.exists || r.status === 'recording'} onClick={() => p.onCreate(r.id)}>
                この収録を編集
              </Button>
            </li>
          ))}
        </ul>
        <div className="mt-3">
          <Button className="text-[12px]" onClick={p.onCreateEmpty}>
            空のプロジェクトを作成
          </Button>
        </div>
      </Panel>
      <div className="space-y-5">
        <Panel title="プロジェクト">
          {p.projects.length === 0 && <p className="text-[12.5px] text-faint">まだありません。</p>}
          <ul className="space-y-1.5">
            {p.projects.map((x) => (
              <li key={x.id}>
                <button className="flex w-full items-center gap-3 rounded-lg border border-line bg-deep px-3 py-2 text-left hover:border-[#3a4a63]" onClick={() => p.onOpen(x.id)}>
                  <span className="min-w-0 flex-1 truncate text-[13px]">{x.name}</span>
                  <span className="font-mono text-[10.5px] text-faint">
                    {x.format === 'SHORTS' ? '9:16' : '16:9'} ・ {formatTime(x.duration)} ・ 字幕 {x.subtitles}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </Panel>
        {p.jobs.length > 0 && (
          <Panel title="書き出し・変換の履歴">
            <div className="space-y-2">
              {p.jobs.slice(0, 6).map((j) => (
                <JobCard key={j.id} job={j} />
              ))}
            </div>
          </Panel>
        )}
      </div>
    </div>
  )
}

// ───────────────────────── workspace ─────────────────────────

function Workspace({
  project,
  ed,
  sources,
  assets,
  jobs,
  onProxy,
  ffmpeg,
}: {
  project: EditProject
  ed: ReturnType<typeof useEditProject>
  sources: RecordingSource[]
  assets: Asset[]
  jobs: ReturnType<typeof useStudioBus>['editJobs']
  onProxy: (id: string) => void
  ffmpeg: boolean | null
}) {
  const { change, commit, undo, redo } = ed
  const [time, setTime] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [selection, setSelection] = useState<Selection>(null)
  const [pxPerSec, setPx] = useState(24)
  const [tab, setTab] = useState<Tab>('select')
  const [bin, setBin] = useState<'rec' | 'visual' | 'audio'>('rec')

  const timeline = useMemo(() => computeTimeline(project), [project])
  const srcMap = useMemo(() => new Map(sources.map((s) => [s.id, s])), [sources])
  const assetMap = useMemo(() => new Map(assets.map((a) => [a.id, a])), [assets])
  const visualAssets = useMemo(() => assets.filter((a) => a.kind !== 'audio'), [assets])
  const audioAssets = useMemo(() => assets.filter((a) => a.kind === 'audio'), [assets])
  const scenes = useMemo(() => Object.fromEntries(sources.map((s) => [s.id, s.scenes])), [sources])
  const markers = useMemo(() => sceneMarkers(timeline, scenes), [timeline, scenes])
  const maxStreams = useMemo(() => Math.max(0, ...project.clips.map((c) => (c.source.kind === 'recording' ? (srcMap.get(c.source.id)?.audioStreams ?? 0) : 0))), [project.clips, srcMap])
  const duration = timeline.duration

  const seek = useCallback((t: number) => setTime(Math.max(0, Math.min(t, Math.max(duration, 0)))), [duration])

  const selClip = selection?.kind === 'clip' ? (timeline.clips.find((c) => c.clip.id === selection.id) ?? null) : null
  const selCue = selection?.kind === 'cue' ? project.subtitles.find((c) => c.id === selection.id) : undefined
  const selAudio = selection?.kind === 'audio' ? project.audio.find((a) => a.id === selection.id) : undefined

  const sourceLen = (c: EditProject['clips'][number]) =>
    c.source.kind === 'recording' ? (srcMap.get(c.source.id)?.duration ?? 0) : assetMap.get(c.source.id)?.kind === 'video' ? (assetMap.get(c.source.id)?.duration ?? 0) : 0

  const addRecording = (r: RecordingSource) => {
    if (r.duration <= 0.2) return notify('warn', '録画の長さを取得できません（ffprobe が必要）')
    change((p) => ({ ...p, clips: [...p.clips, { id: newEditId('clip'), source: { kind: 'recording', id: r.id }, in: 0, out: r3(r.duration), transition: 'CUT', transitionSec: 0.5, volume: 1 }] }))
  }
  const addVisual = (a: Asset) => {
    const len = a.kind === 'video' ? Math.min(a.duration ?? 5, 60) : 5
    change((p) => ({ ...p, clips: [...p.clips, { id: newEditId('clip'), source: { kind: 'asset', id: a.id }, in: 0, out: r3(len), transition: 'FADE', transitionSec: 0.5, volume: 1 }] }))
    if (!a.publishable) notify('warn', `「${a.title || a.filename}」は公開不可の素材です。本番の書き出しまでに権利を確認してください`)
  }
  const addAudio = (a: Asset, role: ItemRole) => {
    const remaining = Math.max(1, duration - time)
    const len = role === 'BGM' ? remaining : Math.min(a.duration ?? 5, remaining)
    const item = { id: newEditId('aud'), assetId: a.id, role, start: r3(time), in: 0, duration: r3(len), volume: 1, fadeIn: role === 'BGM' ? 2 : 0, fadeOut: role === 'BGM' ? 3 : 0, loop: role === 'BGM' || role === 'AMBIENCE' }
    change((p) => ({ ...p, audio: [...p.audio, item] }))
    setSelection({ kind: 'audio', id: item.id })
    setTab('select')
    if (!a.publishable) notify('warn', `「${a.title || a.filename}」は公開不可の素材です。本番の書き出しまでに権利を確認してください`)
  }
  const addCue = () => {
    const cue = { id: newEditId('cue'), start: r3(time), end: r3(time + 2.5), text: '（字幕）', kind: 'SUBTITLE' as const, speaker: 'none' as const }
    change((p) => ({ ...p, subtitles: [...p.subtitles, cue].sort((a, b) => a.start - b.start) }))
    setSelection({ kind: 'cue', id: cue.id })
    setTab('select')
  }
  const split = () => {
    const next = splitAt(project, time)
    if (next) change(() => next)
    else notify('warn', 'ここでは分割できません（クリップの端に近すぎるか、クリップがありません）')
  }
  const deleteSelection = () => {
    if (!selection) return
    if (selection.kind === 'clip') change((p) => ({ ...p, clips: p.clips.filter((c) => c.id !== selection.id) }))
    if (selection.kind === 'cue') change((p) => ({ ...p, subtitles: p.subtitles.filter((c) => c.id !== selection.id) }))
    if (selection.kind === 'audio') change((p) => ({ ...p, audio: p.audio.filter((c) => c.id !== selection.id) }))
    setSelection(null)
  }
  const trimAtPlayhead = (side: 'in' | 'out') => {
    const hit = locate(timeline, time)
    if (!hit) return
    const c = hit.placed.clip
    const t = hit.sourceTime
    if (side === 'in' && c.out - t >= 0.1) change((p) => ({ ...p, clips: p.clips.map((x) => (x.id === c.id ? { ...x, in: t } : x)) }))
    if (side === 'out' && t - c.in >= 0.1) change((p) => ({ ...p, clips: p.clips.map((x) => (x.id === c.id ? { ...x, out: t } : x)) }))
  }
  const splitByScenes = (clipId: string) => {
    const ts = markers.filter((m) => m.clipId === clipId).map((m) => m.t)
    change((p) => {
      let q = p
      for (const t of [...ts].reverse()) q = splitAt(q, t) ?? q
      return q
    })
    notify('info', `映像切替の位置で ${ts.length} か所分割しました`)
  }

  const onDrag = (sel: NonNullable<Selection>, mode: DragMode, dt: number) => {
    change(
      (p) => {
        if (sel.kind === 'clip') {
          if (mode === 'move') return p
          return {
            ...p,
            clips: p.clips.map((c) => {
              if (c.id !== sel.id) return c
              const max = sourceLen(c) || Infinity
              if (mode === 'start') return { ...c, in: r3(Math.min(c.out - 0.1, Math.max(0, c.in + dt))) }
              return { ...c, out: r3(Math.min(max, Math.max(c.in + 0.1, c.out + dt))) }
            }),
          }
        }
        if (sel.kind === 'cue') {
          return {
            ...p,
            subtitles: p.subtitles.map((c) => {
              if (c.id !== sel.id) return c
              if (mode === 'move') {
                const d = Math.max(-c.start, dt)
                return { ...c, start: r3(c.start + d), end: r3(c.end + d) }
              }
              if (mode === 'start') return { ...c, start: r3(Math.min(c.end - 0.1, Math.max(0, c.start + dt))) }
              return { ...c, end: r3(Math.max(c.start + 0.1, c.end + dt)) }
            }),
          }
        }
        return {
          ...p,
          audio: p.audio.map((a) => {
            if (a.id !== sel.id) return a
            if (mode === 'move') return { ...a, start: r3(Math.max(0, a.start + dt)) }
            if (mode === 'start') {
              const d = Math.max(-a.in, Math.max(-a.start, Math.min(dt, a.duration - 0.1)))
              return { ...a, start: r3(a.start + d), in: r3(a.in + d), duration: r3(a.duration - d) }
            }
            return { ...a, duration: r3(Math.max(0.1, a.duration + dt)) }
          }),
        }
      },
      { transient: true },
    )
  }

  // キーボード
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (t.closest('input, textarea, select, [contenteditable]')) return
      const k = e.key
      const mod = e.ctrlKey || e.metaKey
      if (mod && k.toLowerCase() === 'z') {
        e.preventDefault()
        if (e.shiftKey) redo()
        else undo()
        return
      }
      if (mod && k.toLowerCase() === 'y') {
        e.preventDefault()
        redo()
        return
      }
      if (mod || e.altKey) return
      if (k === ' ') {
        e.preventDefault()
        if (!playing && time >= duration - 0.05) setTime(0)
        setPlaying((x) => !x)
      } else if (k === 's' || k === 'S') split()
      else if (k === 'Delete' || k === 'Backspace') {
        e.preventDefault()
        deleteSelection()
      } else if (k === 'ArrowLeft' || k === 'ArrowRight') {
        e.preventDefault()
        seek(time + (k === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 1 : 1 / 30))
      } else if (k === 'Home') seek(0)
      else if (k === 'End') seek(duration)
      else if (k === 't' || k === 'T') addCue()
      else if (k === 'i' || k === 'I') trimAtPlayhead('in')
      else if (k === 'o' || k === 'O') trimAtPlayhead('out')
      else if (k === 'Escape') setSelection(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const tabs: { id: Tab; label: string }[] = [
    { id: 'select', label: '選択' },
    { id: 'subs', label: `字幕 ${project.subtitles.length || ''}` },
    { id: 'audio', label: '音声' },
    { id: 'export', label: '書き出し' },
  ]

  return (
    <div className="grid min-h-0 flex-1 grid-cols-[250px_minmax(0,1fr)_360px]">
      {/* ── 素材 ── */}
      <aside className="flex min-h-0 flex-col border-r border-line/70">
        <div className="flex gap-1 border-b border-line/70 p-2">
          {(
            [
              ['rec', '収録'],
              ['visual', '映像素材'],
              ['audio', '音声'],
            ] as const
          ).map(([id, label]) => (
            <button key={id} onClick={() => setBin(id)} className={cx('flex-1 rounded-md px-2 py-1 text-[12px]', bin === id ? 'bg-panel-2 text-accent' : 'text-faint hover:text-mute')}>
              {label}
            </button>
          ))}
        </div>
        <div className="min-h-0 flex-1 space-y-1.5 overflow-auto p-2">
          {bin === 'rec' &&
            (sources.length === 0 ? (
              <p className="p-2 text-[11.5px] text-faint">収録がありません（STUDIO で録画すると表示されます）</p>
            ) : (
              sources.map((r) => (
                <div key={r.id} className="rounded-md border border-line bg-deep px-2.5 py-2">
                  <div className="truncate text-[12px]">{r.label}</div>
                  <div className="font-mono text-[10px] text-faint">
                    {formatTime(r.duration)} ・ 音声 {r.audioStreams} ・ 切替 {r.scenes.length}
                  </div>
                  {!r.exists && <div className="text-[10.5px] text-live">ファイルなし</div>}
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    <button className="text-[11px] text-accent hover:underline disabled:opacity-40" disabled={!r.exists || r.status === 'recording'} onClick={() => addRecording(r)}>
                      ＋ 映像トラックに追加
                    </button>
                    {r.exists && r.playable === 'none' && (
                      <button className="text-[11px] text-faint hover:text-mute" onClick={() => onProxy(r.id)} disabled={!ffmpeg} title="ブラウザで再生できない形式（MKV など）をプレビュー用に変換">
                        プレビュー用に変換
                      </button>
                    )}
                    {r.playable === 'proxy' && <span className="text-[10.5px] text-faint">プレビュー: 変換済み</span>}
                  </div>
                </div>
              ))
            ))}
          {bin === 'visual' &&
            (visualAssets.length === 0 ? (
              <p className="p-2 text-[11.5px] text-faint">映像素材がありません（VISUAL LIBRARY で追加）</p>
            ) : (
              visualAssets.map((a) => (
                <div key={a.id} className="rounded-md border border-line bg-deep px-2.5 py-2">
                  <div className="truncate text-[12px]">
                    {a.kind === 'video' ? '▶ ' : ''}
                    {a.title || a.filename}
                  </div>
                  <div className={cx('text-[10.5px]', a.publishable ? 'text-faint' : 'text-warn')}>{a.publishable ? a.category : '公開不可'}</div>
                  <div className="mt-1 flex flex-wrap gap-2">
                    <button className="text-[11px] text-accent hover:underline" onClick={() => addVisual(a)}>
                      ＋ 映像トラックに追加
                    </button>
                    {selClip && selClip.clip.source.kind === 'recording' && (
                      <button className="text-[11px] text-gold hover:underline" onClick={() => change((p) => ({ ...p, clips: p.clips.map((c) => (c.id === selClip.clip.id ? { ...c, videoOverride: { assetId: a.id } } : c)) }))}>
                        選択クリップの映像と差し替え
                      </button>
                    )}
                  </div>
                </div>
              ))
            ))}
          {bin === 'audio' &&
            (audioAssets.length === 0 ? (
              <p className="p-2 text-[11.5px] leading-relaxed text-faint">音声素材がありません。VISUAL LIBRARY で AUDIO/BGM・SFX・AMBIENCE・VOICE に追加してください。</p>
            ) : (
              audioAssets.map((a) => (
                <div key={a.id} className="rounded-md border border-line bg-deep px-2.5 py-2">
                  <div className="truncate text-[12px]">♪ {a.title || a.filename}</div>
                  <div className={cx('font-mono text-[10px]', a.publishable ? 'text-faint' : 'text-warn')}>
                    {formatTime(a.duration ?? 0)} ・ {a.category.replace('AUDIO/', '')}
                    {a.publishable ? '' : ' ・ 公開不可'}
                  </div>
                  <div className="mt-1 flex flex-wrap gap-2">
                    {(['BGM', 'SFX', 'AMBIENCE', 'AI_VOICE'] as const).map((r) => (
                      <button key={r} className="text-[11px] text-accent hover:underline" onClick={() => addAudio(a, r)}>
                        ＋{r === 'AI_VOICE' ? 'AI音声' : r === 'AMBIENCE' ? '環境音' : r === 'SFX' ? '効果音' : 'BGM'}
                      </button>
                    ))}
                  </div>
                </div>
              ))
            ))}
        </div>
      </aside>

      {/* ── プレビュー + タイムライン ── */}
      <section className="flex min-h-0 min-w-0 flex-col">
        <div className="min-h-0 flex-1 bg-[#05070c] p-3">
          <Preview
            project={project}
            timeline={timeline}
            sources={srcMap}
            assets={assetMap}
            time={time}
            playing={playing}
            onTime={setTime}
            onStop={() => setPlaying(false)}
          />
        </div>
        <div className="flex items-center gap-2 border-y border-line/70 px-3 py-2">
          <Button
            variant="primary"
            className="w-20 py-1.5 text-[12px]"
            onClick={() => {
              if (!playing && time >= duration - 0.05) setTime(0)
              setPlaying(!playing)
            }}
            disabled={!project.clips.length}
          >
            {playing ? '❚❚ 停止' : '▶ 再生'}
          </Button>
          <span className="font-mono text-[13px] tabular-nums text-ink">{formatTime(time, true)}</span>
          <span className="font-mono text-[11px] text-faint">/ {formatTime(duration, true)}</span>
          <div className="mx-2 h-4 w-px bg-line" />
          <Button className="px-2.5 py-1 text-[12px]" onClick={split} title="再生位置で分割（S）">
            ✂ 分割
          </Button>
          <Button className="px-2.5 py-1 text-[12px]" onClick={addCue} title="再生位置に字幕を追加（T）">
            ＋ 字幕
          </Button>
          <Button className="px-2.5 py-1 text-[12px]" disabled={!selection} onClick={deleteSelection} title="選択を削除（Delete）">
            削除
          </Button>
          <span className="ml-auto hidden text-[11px] text-faint 2xl:inline">Space 再生 ・ S 分割 ・ I / O 前後を切る ・ T 字幕 ・ ←→ 1 フレーム</span>
          <label className="flex items-center gap-2 text-[11px] text-faint">
            ズーム
            <input type="range" min={2} max={160} value={pxPerSec} onChange={(e) => setPx(Number(e.target.value))} className="w-24 accent-[#8ccfff]" />
          </label>
        </div>
        <div className="max-h-[42%] overflow-auto p-3">
          <Timeline
            project={project}
            timeline={timeline}
            time={time}
            pxPerSec={pxPerSec}
            selection={selection}
            markers={markers}
            sources={srcMap}
            assets={assetMap}
            onSeek={seek}
            onSelect={(s) => {
              setSelection(s)
              if (s) setTab('select')
            }}
            onDrag={onDrag}
            onDragEnd={commit}
            playing={playing}
          />
          <p className="mt-2 text-[11px] leading-relaxed text-faint">
            プレビューは簡易表示です（BGM・効果音・クロスフェードは再生しません）。仕上がりは書き出しで確認してください。金色の目盛りは収録中の映像切替の位置です。
          </p>
        </div>
      </section>

      {/* ── インスペクター ── */}
      <aside className="flex min-h-0 flex-col border-l border-line/70">
        <div className="flex gap-1 border-b border-line/70 p-2">
          {tabs.map((t) => (
            <button key={t.id} onClick={() => setTab(t.id)} className={cx('flex-1 rounded-md px-2 py-1 text-[12px]', tab === t.id ? 'bg-panel-2 text-accent' : 'text-faint hover:text-mute')}>
              {t.label}
            </button>
          ))}
        </div>
        <div className="min-h-0 flex-1 overflow-auto p-4">
          {tab === 'select' &&
            (selClip ? (
              <ClipInspector
                placed={selClip}
                project={project}
                change={change}
                sourceDuration={sourceLen(selClip.clip)}
                label={selClip.clip.source.kind === 'recording' ? (srcMap.get(selClip.clip.source.id)?.label ?? '（録画）') : (assetMap.get(selClip.clip.source.id)?.title ?? '（素材）')}
                visualAssets={visualAssets}
                onDelete={deleteSelection}
                onSplitScenes={() => splitByScenes(selClip.clip.id)}
                sceneCount={markers.filter((m) => m.clipId === selClip.clip.id).length}
              />
            ) : selCue ? (
              <CueInspector cue={selCue} change={change} onDelete={deleteSelection} />
            ) : selAudio ? (
              <AudioInspector item={selAudio} asset={assetMap.get(selAudio.assetId)} change={change} onDelete={deleteSelection} />
            ) : (
              <div className="space-y-5">
                <p className="text-[12px] leading-relaxed text-faint">タイムラインのクリップ・字幕・音声を選択すると、ここで調整できます。</p>
                <FormatPanel project={project} change={change} />
                <label className="block">
                  <span className="mb-1 block text-[11px] text-faint">制作メモ</span>
                  <textarea className={cx(inputCls, 'min-h-[80px] text-[12.5px]')} value={project.notes} maxLength={4000} onChange={(e) => change((p) => ({ ...p, notes: e.target.value }))} />
                </label>
              </div>
            ))}
          {tab === 'subs' && (
            <SubtitleTools
              project={project}
              change={change}
              time={time}
              duration={duration}
              selectedClip={selClip}
              onSeek={seek}
              onSelectCue={(id) => {
                setSelection({ kind: 'cue', id })
              }}
            />
          )}
          {tab === 'audio' && <AudioPanel project={project} change={change} audioAssets={audioAssets} maxStreams={maxStreams} onAdd={addAudio} />}
          {tab === 'export' && (
            <div className="space-y-5">
              <FormatPanel project={project} change={change} />
              <ExportPanel project={project} savedRev={project.rev} saving={ed.save !== 'saved'} jobs={jobs} />
            </div>
          )}
        </div>
      </aside>
    </div>
  )
}
