import { useState } from 'react'
import { fmtDuration, type ArchiveProject, type ArchiveRecording, type ArchiveSession, type ArchiveVideo } from '../../../shared/archive.ts'
import { archiveWrite, useArchive } from '../../lib/archiveApi.ts'
import { editApi } from '../../lib/editApi.ts'
import { getBusInstance } from '../../lib/studioBus.ts'
import { cx, inputCls, Panel } from '../ui.tsx'
import { Empty, fmtDate } from './common.tsx'

const REC_STATUS: Record<string, [string, string]> = {
  recording: ['録画中', 'text-live'],
  completed: ['完了', 'text-ok'],
  interrupted: ['記録中断', 'text-warn'],
}

/** 動画一覧: 完成動画（書き出し）と録画（収録ファイル） */
export function VideosTab({ onOpenSession }: { onOpenSession: (id: string) => void }) {
  const videos = useArchive<{ videos: ArchiveVideo[] }>('/videos')
  const recs = useArchive<{ recordings: ArchiveRecording[] }>('/recordings')
  const sessions = useArchive<{ sessions: ArchiveSession[] }>('/sessions').data?.sessions ?? []
  const projects = useArchive<{ projects: ArchiveProject[] }>('/projects').data?.projects ?? []
  const sesName = (id: string) => sessions.find((s) => s.id === id)?.topic || '（無題のセッション）'
  const prjName = (id: string) => {
    const p = projects.find((x) => x.id === id)
    return p ? `${p.episode ? p.episode + ' ' : ''}${p.title}` : ''
  }
  const notify = (level: 'info' | 'warn' | 'error', m: string) => getBusInstance()?.notify(level, m)

  return (
    <div className="grid gap-5">
      <Panel title="VIDEOS ・ 完成動画" right={<span className="font-mono text-[11px] text-faint">{videos.data?.videos.length ?? 0} 本</span>}>
        {videos.error && <p className="mb-2 text-[12px] text-warn">{videos.error}</p>}
        {!videos.data?.videos.length ? (
          <Empty>まだ書き出した動画はありません。EDITOR で書き出すと、ここに記録されます（書き出し履歴が消えても、ここには残ります）。</Empty>
        ) : (
          <ul className="divide-y divide-line/60">
            {videos.data.videos.map((v) => (
              <li key={v.jobId} className="py-2.5">
                <div className="flex items-baseline gap-3">
                  <span className="w-36 shrink-0 font-mono text-[11.5px] text-faint">{fmtDate(v.finishedAt)}</span>
                  <span className="min-w-0 flex-1 truncate text-[13px]">{v.label}</span>
                  {v.draft ? <span className="rounded border border-warn/40 px-1.5 text-[10.5px] text-warn">DRAFT ・ 公開不可</span> : <span className="text-[10.5px] text-ok">本番</span>}
                </div>
                <div className="mt-1 ml-39 flex flex-wrap items-baseline gap-x-3 gap-y-1 pl-0.5 text-[11.5px] text-faint">
                  {v.projectIds.map((p) => (
                    <span key={p} className="text-gold">
                      {prjName(p)}
                    </span>
                  ))}
                  {v.sessionIds.map((s) => (
                    <button key={s} className="hover:text-accent" onClick={() => onOpenSession(s)}>
                      {sesName(s)}
                    </button>
                  ))}
                  {!v.sessionIds.length && v.recordingIds.length > 0 && <span>録画がセッションに未紐付け</span>}
                  <span className="min-w-0 flex-1 truncate font-mono text-[10.5px]" title={v.outDir}>
                    {v.outDir}
                  </span>
                  <button className="text-accent hover:underline" onClick={() => void navigator.clipboard?.writeText(v.outDir).then(() => notify('info', 'パスをコピーしました'))}>
                    パスをコピー
                  </button>
                  <button
                    className="text-accent hover:underline"
                    onClick={() => void editApi.reveal(v.jobId).catch(() => notify('warn', 'フォルダを開けませんでした（書き出し履歴から消えた古い動画は、パスをコピーして開いてください）'))}
                  >
                    フォルダを開く
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel title="RECORDINGS ・ 録画" right={<span className="font-mono text-[11px] text-faint">{recs.data?.recordings.length ?? 0} 件</span>}>
        {!recs.data?.recordings.length ? (
          <Empty>まだ録画はありません。STUDIO から録画を開始すると、ここに記録されます。</Empty>
        ) : (
          <ul className="divide-y divide-line/60">
            {recs.data.recordings.map((r) => (
              <RecordingRow key={r.id} r={r} sessions={sessions} onOpenSession={onOpenSession} />
            ))}
          </ul>
        )}
        <p className="mt-3 text-[11.5px] text-faint">シーンの時刻は録画ファイル内の位置（一時停止中の時間を除く）。録画をセッションに紐付けると、会話・発見・完成動画とつながります。</p>
      </Panel>
    </div>
  )
}

function RecordingRow({ r, sessions, onOpenSession }: { r: ArchiveRecording; sessions: ArchiveSession[]; onOpenSession: (id: string) => void }) {
  const [open, setOpen] = useState(false)
  const scenes = useArchive<{ scenes: { t_ms: number; category: string; visual_mode: string; title: string; knowledge: string | null }[] }>(open ? `/recordings/${encodeURIComponent(r.id)}/scenes` : null).data?.scenes
  const st = REC_STATUS[r.status] ?? [r.status, 'text-faint']
  return (
    <li className="py-2.5">
      <div className="flex items-center gap-3 text-[13px]">
        <button className="w-4 text-faint hover:text-mute" onClick={() => setOpen(!open)} aria-label="シーンログ">
          {open ? '▾' : '▸'}
        </button>
        <span className="w-36 shrink-0 font-mono text-[11.5px] text-mute">{fmtDate(r.startedAt)}</span>
        <span className="w-16 font-mono text-[11.5px] text-mute tabular-nums">{fmtDuration(r.durationMs)}</span>
        <span className={cx('w-14 text-[11.5px]', st[1])}>{st[0]}</span>
        <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-faint" title={r.filePath}>
          {r.filename || '（ファイル名未取得）'}
        </span>
        <span className="text-[11px] text-faint">{r.scenes} シーン</span>
        <select
          className={cx(inputCls, 'max-w-56 shrink-0 py-1 text-[11.5px]')}
          value={r.sessionId ?? ''}
          onChange={(e) => void archiveWrite('PATCH', `/recordings/${r.id}`, { sessionId: e.target.value || null })}
          title="この録画のセッション"
        >
          <option value="">（セッション未紐付け）</option>
          {sessions.map((s) => (
            <option key={s.id} value={s.id}>
              {s.topic || '（無題）'} ・ {fmtDate(s.startedAt, false)}
            </option>
          ))}
        </select>
        {r.sessionId && (
          <button className="text-[11px] text-accent hover:underline" onClick={() => onOpenSession(r.sessionId!)}>
            開く
          </button>
        )}
      </div>
      {open && (
        <ol className="mt-2 ml-44 space-y-0.5 border-l border-line pl-4">
          {!scenes ? (
            <li className="text-[12px] text-faint">読み込み中…</li>
          ) : scenes.length === 0 ? (
            <li className="text-[12px] text-faint">シーンの記録がありません。</li>
          ) : (
            scenes.map((sc, i) => (
              <li key={i} className="flex gap-3 text-[12px]">
                <span className="w-16 font-mono text-faint tabular-nums">{fmtDuration(sc.t_ms)}</span>
                <span className="w-36 font-mono text-[11px] text-mute">{sc.category}</span>
                <span className="text-mute">{sc.title}</span>
                {sc.knowledge && <span className="font-mono text-[10.5px] text-gold">{sc.knowledge}</span>}
              </li>
            ))
          )}
        </ol>
      )}
    </li>
  )
}
