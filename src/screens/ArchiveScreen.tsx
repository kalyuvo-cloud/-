import { useEffect, useState } from 'react'
import { ARCHIVE_API, type ArchiveOverview, type SearchHit } from '../../shared/archive.ts'
import { MapTab } from '../components/archive/MapTab.tsx'
import { ProjectsTab } from '../components/archive/ProjectsTab.tsx'
import { SessionsTab } from '../components/archive/SessionsTab.tsx'
import { SourcesTab } from '../components/archive/SourcesTab.tsx'
import { VideosTab } from '../components/archive/VideosTab.tsx'
import { Tabs } from '../components/archive/common.tsx'
import { archiveCall, archiveWrite, useArchive } from '../lib/archiveApi.ts'
import { Button, cx, inputCls } from '../components/ui.tsx'

type Tab = 'projects' | 'sessions' | 'videos' | 'map' | 'sources'

const KIND_LABEL: Record<SearchHit['kind'], string> = { project: 'プロジェクト', session: 'セッション', conversation: '会話', finding: '発見', topic: 'マップ', source: '出典' }

/**
 * SCREEN 05: ARCHIVE（PHASE 7, §10）— 会話履歴・動画一覧・探究マップ・出典一覧・プロジェクト管理
 * データはリレーの SQLite（data/archive.sqlite）。このパソコンの中だけに保存する。
 */
export function ArchiveScreen() {
  const [tab, setTab] = useState<Tab>('projects')
  const [project, setProject] = useState<string | null>(null)
  const [session, setSession] = useState<string | null>(null)
  const [topic, setTopic] = useState<string | null>(null)
  const [highlight, setHighlight] = useState<string | null>(null)
  const ov = useArchive<ArchiveOverview>('/overview')
  const c = ov.data?.counts

  const openSession = (id: string, hl: string | null = null) => {
    setSession(id)
    setHighlight(hl)
    setTab('sessions')
  }

  const openHit = (h: SearchHit) => {
    if (h.kind === 'project') {
      setProject(h.id)
      setTab('projects')
    } else if (h.kind === 'topic') {
      setTopic(h.id)
      setTab('map')
    } else if (h.kind === 'source') setTab('sources')
    else if (h.sessionId) openSession(h.sessionId, h.kind === 'conversation' ? h.id : null)
    else setTab('sources')
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-wrap items-center gap-4 border-b border-line/70 px-5 py-2.5">
        <Tabs
          value={tab}
          onChange={setTab}
          items={[
            { id: 'projects', label: 'プロジェクト', count: c?.projects },
            { id: 'sessions', label: '会話履歴', count: c?.sessions },
            { id: 'videos', label: '動画一覧', count: c ? c.videos + c.recordings : undefined },
            { id: 'map', label: '探究マップ', count: c?.topics },
            { id: 'sources', label: '出典一覧', count: c?.sources },
          ]}
        />
        {c && c.needsSource > 0 && (
          <button className="rounded border border-warn/40 px-2 py-0.5 text-[11px] text-warn hover:bg-warn/10" onClick={() => setTab('sources')}>
            出典の確認待ち {c.needsSource}
          </button>
        )}
        <Search onOpen={openHit} />
        <ArchiveMenu ov={ov.data} />
      </div>
      {ov.error && <p className="mx-5 mt-3 rounded-md border border-warn/30 bg-warn/5 px-3 py-2 text-[12px] text-warn">{ov.error}</p>}
      <div className="min-h-0 flex-1 overflow-auto p-5">
        {tab === 'projects' && <ProjectsTab selected={project} onSelect={setProject} onOpenSession={(id) => openSession(id)} />}
        {tab === 'sessions' && (
          <SessionsTab
            selected={session}
            highlight={highlight}
            onSelect={(id) => {
              setSession(id)
              setHighlight(null)
            }}
          />
        )}
        {tab === 'videos' && <VideosTab onOpenSession={(id) => openSession(id)} />}
        {tab === 'map' && <MapTab selected={topic} onSelect={setTopic} onOpenSession={(id) => openSession(id)} />}
        {tab === 'sources' && <SourcesTab onOpenSession={(id) => openSession(id)} />}
      </div>
    </div>
  )
}

function Search({ onOpen }: { onOpen: (h: SearchHit) => void }) {
  const [q, setQ] = useState('')
  const [hits, setHits] = useState<SearchHit[] | null>(null)
  useEffect(() => {
    const term = q.trim()
    if (!term) return
    let alive = true
    const t = setTimeout(() => {
      archiveCall<{ hits: SearchHit[] }>(`/search?q=${encodeURIComponent(term)}`)
        .then((r) => alive && setHits(r.hits))
        .catch(() => alive && setHits([]))
    }, 250)
    return () => {
      alive = false
      clearTimeout(t)
    }
  }, [q])
  const open = q.trim() && hits
  return (
    <div className="relative ml-auto w-80">
      <input
        className={cx(inputCls, 'py-1.5 text-[12.5px]')}
        placeholder="会話・発見・マップ・出典を検索"
        value={q}
        onChange={(e) => {
          setQ(e.target.value)
          if (!e.target.value.trim()) setHits(null)
        }}
        onKeyDown={(e) => e.key === 'Escape' && (setQ(''), setHits(null))}
      />
      {open && (
        <div className="absolute right-0 z-30 mt-1 max-h-[60vh] w-[480px] overflow-auto rounded-lg border border-line bg-panel shadow-xl">
          {hits.length === 0 ? (
            <p className="px-4 py-3 text-[12px] text-faint">見つかりませんでした。</p>
          ) : (
            <ul className="divide-y divide-line/60">
              {hits.map((h) => (
                <li key={h.kind + h.id}>
                  <button
                    className="w-full px-4 py-2 text-left hover:bg-panel-2"
                    onClick={() => {
                      onOpen(h)
                      setQ('')
                      setHits(null)
                    }}
                  >
                    <div className="flex items-baseline gap-2">
                      <span className="w-20 shrink-0 text-[10.5px] text-faint">{KIND_LABEL[h.kind]}</span>
                      <span className="truncate text-[12.5px] text-ink">{h.title}</span>
                    </div>
                    <div className="ml-22 truncate pl-0.5 text-[11.5px] text-mute">{h.snippet}</div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}

function ArchiveMenu({ ov }: { ov: ArchiveOverview | null }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="relative">
      <Button className="px-2.5 py-1 text-[12px]" onClick={() => setOpen(!open)}>
        保存先・バックアップ
      </Button>
      {open && (
        <div className="absolute right-0 z-30 mt-1 w-[420px] space-y-2 rounded-lg border border-line bg-panel p-4 text-[12px] shadow-xl">
          <p className="leading-relaxed text-mute">ARCHIVE はこのパソコンの中だけに保存します（外部には送信しません）。</p>
          <div className="font-mono text-[11px] break-all text-faint">{ov?.dbFile ?? '—'}</div>
          <p className="text-faint">
            起動時に 1 日 1 回、data/backups/ に自動バックアップ（14 世代）。
            {ov?.lastBackup && <span className="block font-mono text-[10.5px] break-all">最新: {ov.lastBackup}</span>}
          </p>
          <div className="flex gap-2 pt-1">
            <Button className="py-1 text-[12px]" onClick={() => void archiveWrite('POST', '/backup').then(() => setOpen(false))}>
              今すぐバックアップ
            </Button>
            <a className="inline-flex items-center rounded-lg border border-line bg-deep px-3 py-1 text-[12px] text-ink hover:bg-panel-2" href={`${ARCHIVE_API}/export`} download>
              全データを JSON で保存
            </a>
          </div>
        </div>
      )}
    </div>
  )
}
