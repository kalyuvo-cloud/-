import { useState } from 'react'
import { PROJECT_STATUSES, PROJECT_STATUS_LABEL, type ArchiveProject, type ArchiveSession, type ArchiveVideo, type ProjectStatus } from '../../../shared/archive.ts'
import { archiveWrite, useArchive } from '../../lib/archiveApi.ts'
import { Button, cx, inputCls, Panel } from '../ui.tsx'
import { CommitInput, Empty, fmtDate, SmallLabel } from './common.tsx'

type ProjectRow = ArchiveProject & { sessions: number; videos: number }
type SessionRow = ArchiveSession & { conversations: number; findings: number; recordings: number }

const STATUS_TONE: Record<ProjectStatus, string> = { PLANNING: 'text-faint', RECORDING: 'text-live', EDITING: 'text-accent', DONE: 'text-ok' }

/** プロジェクト管理（§10-3 PROJECT）: エピソード単位の企画・収録・編集・完成 */
export function ProjectsTab({ selected, onSelect, onOpenSession }: { selected: string | null; onSelect: (id: string | null) => void; onOpenSession: (id: string) => void }) {
  const { data, error } = useArchive<{ projects: ProjectRow[] }>('/projects')
  const projects = data?.projects ?? []
  const [title, setTitle] = useState('')
  const current = projects.find((p) => p.id === selected) ?? null

  const create = async () => {
    const t = title.trim()
    if (!t) return
    const p = await archiveWrite<ArchiveProject>('POST', '/projects', { title: t })
    if (p) {
      setTitle('')
      onSelect(p.id)
    }
  }

  return (
    <div className="grid min-h-0 gap-5 lg:grid-cols-[minmax(0,420px)_minmax(0,1fr)]">
      <Panel title="PROJECTS ・ プロジェクト" right={<span className="font-mono text-[11px] text-faint">{projects.length} 件</span>}>
        <div className="mb-3 flex gap-2">
          <input
            className={cx(inputCls, 'py-1.5 text-[13px]')}
            placeholder="新しいプロジェクト（例: EP 001 何もないところから）"
            value={title}
            maxLength={200}
            onChange={(e) => setTitle(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && void create()}
          />
          <Button variant="primary" className="shrink-0 py-1.5 text-[12.5px]" disabled={!title.trim()} onClick={() => void create()}>
            作成
          </Button>
        </div>
        {error && <p className="mb-2 text-[12px] text-warn">{error}</p>}
        {projects.length === 0 ? (
          <Empty>
            まだプロジェクトがありません。エピソードごとに作ると、会話・録画・完成動画をまとめて管理できます。
          </Empty>
        ) : (
          <ul className="space-y-1.5">
            {projects.map((p) => (
              <li key={p.id}>
                <button
                  onClick={() => onSelect(p.id)}
                  className={cx('w-full rounded-lg border px-3 py-2.5 text-left transition-colors', p.id === selected ? 'border-accent/60 bg-accent/10' : 'border-line bg-deep/40 hover:border-[#3a4a63]')}
                >
                  <div className="flex items-baseline gap-2">
                    {p.episode && <span className="font-mono text-[11px] text-gold">{p.episode}</span>}
                    <span className="min-w-0 flex-1 truncate text-[13.5px] text-ink">{p.title}</span>
                    <span className={cx('text-[11px]', STATUS_TONE[p.status])}>{PROJECT_STATUS_LABEL[p.status]}</span>
                  </div>
                  <div className="mt-1 flex gap-3 font-mono text-[10.5px] text-faint">
                    {p.series && <span className="font-sans">{p.series}</span>}
                    <span>セッション {p.sessions}</span>
                    <span>完成動画 {p.videos}</span>
                    <span className="ml-auto">{fmtDate(p.updatedAt, false)}</span>
                  </div>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      {current ? <ProjectDetail key={current.id} p={current} onOpenSession={onOpenSession} onDeleted={() => onSelect(null)} /> : <Empty>左の一覧からプロジェクトを選んでください。</Empty>}
    </div>
  )
}

function ProjectDetail({ p, onOpenSession, onDeleted }: { p: ProjectRow; onOpenSession: (id: string) => void; onDeleted: () => void }) {
  const sessions = useArchive<{ sessions: SessionRow[] }>(`/sessions?project=${encodeURIComponent(p.id)}`).data?.sessions ?? []
  const videos = (useArchive<{ videos: ArchiveVideo[] }>('/videos').data?.videos ?? []).filter((v) => v.projectIds.includes(p.id))
  const patch = (body: Partial<ArchiveProject>) => void archiveWrite('PATCH', `/projects/${p.id}`, body)

  const newSession = async () => {
    const s = await archiveWrite<ArchiveSession>('POST', '/sessions', { projectId: p.id, topic: '' })
    if (s) onOpenSession(s.id)
  }

  return (
    <Panel
      title="PROJECT"
      right={
        <button
          className="text-[11.5px] text-faint hover:text-live"
          onClick={() => {
            if (window.confirm(`プロジェクト「${p.title}」を削除しますか？\nセッション・会話・録画は消えず、「プロジェクトなし」として残ります。`))
              void archiveWrite('DELETE', `/projects/${p.id}`).then((r) => r && onDeleted())
          }}
        >
          削除
        </button>
      }
    >
      <div className="grid gap-3 md:grid-cols-[1fr_140px]">
        <div>
          <SmallLabel>タイトル</SmallLabel>
          <CommitInput value={p.title} maxLength={200} onCommit={(title) => patch({ title })} />
        </div>
        <div>
          <SmallLabel>エピソード</SmallLabel>
          <CommitInput value={p.episode} maxLength={80} placeholder="EP 001" onCommit={(episode) => patch({ episode })} />
        </div>
        <div>
          <SmallLabel>シリーズ・部</SmallLabel>
          <CommitInput value={p.series} maxLength={80} placeholder="第一部 存在の始まり" onCommit={(series) => patch({ series })} />
        </div>
        <div>
          <SmallLabel>状態</SmallLabel>
          <select className={cx(inputCls, 'py-1.5 text-[12.5px]')} value={p.status} onChange={(e) => patch({ status: e.target.value as ProjectStatus })}>
            {PROJECT_STATUSES.map((s) => (
              <option key={s} value={s}>
                {PROJECT_STATUS_LABEL[s]}
              </option>
            ))}
          </select>
        </div>
        <div className="md:col-span-2">
          <SmallLabel>概要・企画メモ</SmallLabel>
          <CommitInput multiline value={p.description} maxLength={4000} placeholder="このエピソードで探究する問い、構成のメモなど" onCommit={(description) => patch({ description })} />
        </div>
      </div>

      <div className="mt-5 flex items-center justify-between">
        <div className="label">SESSIONS ・ 対話セッション</div>
        <Button className="px-2.5 py-1 text-[12px]" onClick={() => void newSession()}>
          ＋ セッションを追加
        </Button>
      </div>
      {sessions.length === 0 ? (
        <p className="mt-2 text-[12px] text-faint">まだセッションがありません。収録 1 回（または会話のまとまり）ごとにセッションを作り、会話・録画・発見を記録します。</p>
      ) : (
        <ul className="mt-2 divide-y divide-line/60">
          {sessions.map((s) => (
            <li key={s.id}>
              <button className="flex w-full items-baseline gap-3 py-2 text-left hover:text-accent" onClick={() => onOpenSession(s.id)}>
                <span className="w-32 shrink-0 font-mono text-[11px] text-faint">{fmtDate(s.startedAt)}</span>
                <span className="min-w-0 flex-1 truncate text-[13px]">{s.topic || '（無題のセッション）'}</span>
                <span className="font-mono text-[10.5px] text-faint">
                  発言 {s.conversations} ・ 録画 {s.recordings} ・ 発見 {s.findings}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-5 label">VIDEOS ・ 完成動画</div>
      {videos.length === 0 ? (
        <p className="mt-2 text-[12px] text-faint">このプロジェクトの録画から書き出した動画はまだありません（録画をセッションに紐付けると、ここに表示されます）。</p>
      ) : (
        <ul className="mt-2 space-y-1">
          {videos.map((v) => (
            <li key={v.jobId} className="flex items-baseline gap-3 text-[12.5px]">
              <span className="w-32 shrink-0 font-mono text-[11px] text-faint">{fmtDate(v.finishedAt)}</span>
              <span className="min-w-0 flex-1 truncate">{v.label}</span>
              {v.draft && <span className="text-[10.5px] text-warn">DRAFT</span>}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  )
}
