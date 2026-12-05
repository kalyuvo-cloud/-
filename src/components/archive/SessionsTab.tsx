import { useState, type ReactNode } from 'react'
import {
  ARCHIVE_SPEAKER_LABEL,
  ARCHIVE_SPEAKERS,
  fmtDuration,
  type ArchiveFinding,
  type ArchiveProject,
  type ArchiveRecording,
  type ArchiveSession,
  type ArchiveSource,
  type ArchiveSpeaker,
  type ArchiveTopic,
  type SessionDetail,
} from '../../../shared/archive.ts'
import type { KnowledgeClass } from '../../../shared/scene.ts'
import { archiveWrite, useArchive } from '../../lib/archiveApi.ts'
import { Button, cx, inputCls, Panel } from '../ui.tsx'
import { CommitInput, Empty, fmtDate, KnowledgeSelect, KnowledgeTag, SmallLabel } from './common.tsx'

type SessionRow = ArchiveSession & { conversations: number; findings: number; recordings: number }

const SPEAKER_TONE: Record<ArchiveSpeaker, string> = { human: 'text-gold', claude: 'text-accent', note: 'text-faint' }

/** 会話履歴（§10-3 SESSION / CONVERSATION） */
export function SessionsTab({ selected, onSelect, highlight }: { selected: string | null; onSelect: (id: string | null) => void; highlight: string | null }) {
  const [filter, setFilter] = useState<string>('all')
  const projects = useArchive<{ projects: ArchiveProject[] }>('/projects').data?.projects ?? []
  const path = filter === 'all' ? '/sessions' : `/sessions?project=${encodeURIComponent(filter)}`
  const { data, error } = useArchive<{ sessions: SessionRow[] }>(path)
  const sessions = data?.sessions ?? []

  const create = async () => {
    const s = await archiveWrite<ArchiveSession>('POST', '/sessions', { projectId: filter !== 'all' && filter !== 'none' ? filter : null, topic: '' })
    if (s) onSelect(s.id)
  }

  return (
    <div className="grid min-h-0 gap-5 lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)]">
      <Panel title="SESSIONS ・ 会話履歴" right={<span className="font-mono text-[11px] text-faint">{sessions.length} 件</span>}>
        <div className="mb-3 flex gap-2">
          <select className={cx(inputCls, 'py-1.5 text-[12.5px]')} value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="all">すべてのセッション</option>
            <option value="none">プロジェクトなし</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.episode ? `${p.episode} ` : ''}
                {p.title}
              </option>
            ))}
          </select>
          <Button variant="primary" className="shrink-0 py-1.5 text-[12.5px]" onClick={() => void create()}>
            ＋ 新規
          </Button>
        </div>
        {error && <p className="mb-2 text-[12px] text-warn">{error}</p>}
        {sessions.length === 0 ? (
          <Empty>
            セッションがありません。「＋ 新規」で作り、公式画面からコピーした会話を貼り付けるか、STUDIO の会話パネルで「ARCHIVE に保存」を押してください。
          </Empty>
        ) : (
          <ul className="max-h-[calc(100vh-280px)] space-y-1 overflow-auto pr-1">
            {sessions.map((s) => (
              <li key={s.id}>
                <button
                  onClick={() => onSelect(s.id)}
                  className={cx('w-full rounded-lg border px-3 py-2 text-left', s.id === selected ? 'border-accent/60 bg-accent/10' : 'border-transparent hover:border-line hover:bg-deep/50')}
                >
                  <div className="truncate text-[13px] text-ink">{s.topic || '（無題のセッション）'}</div>
                  <div className="mt-0.5 flex gap-3 font-mono text-[10.5px] text-faint">
                    <span>{fmtDate(s.startedAt)}</span>
                    <span>発言 {s.conversations}</span>
                    {s.recordings > 0 && <span>録画 {s.recordings}</span>}
                    {s.findings > 0 && <span>発見 {s.findings}</span>}
                  </div>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      {selected ? <SessionView key={selected} id={selected} projects={projects} highlight={highlight} onDeleted={() => onSelect(null)} /> : <Empty>左の一覧からセッションを選んでください。</Empty>}
    </div>
  )
}

function SessionView({ id, projects, highlight, onDeleted }: { id: string; projects: ArchiveProject[]; highlight: string | null; onDeleted: () => void }) {
  const { data, error } = useArchive<SessionDetail>(`/sessions/${encodeURIComponent(id)}`)
  const recordings = useArchive<{ recordings: ArchiveRecording[] }>('/recordings').data?.recordings ?? []
  const map = useArchive<{ topics: ArchiveTopic[] }>('/map').data
  const sources = useArchive<{ sources: ArchiveSource[] }>('/sources').data?.sources ?? []
  const [paste, setPaste] = useState('')
  const [speaker, setSpeaker] = useState<ArchiveSpeaker>('human')
  const [recPick, setRecPick] = useState('')

  if (error) return <Empty>{error}</Empty>
  if (!data) return <Empty>読み込み中…</Empty>
  const s = data.session
  const patch = (body: Partial<ArchiveSession>) => void archiveWrite('PATCH', `/sessions/${s.id}`, body)
  const topics = (map?.topics ?? []).filter((t) => data.topicIds.includes(t.id))
  const unlinked = recordings.filter((r) => r.sessionId !== s.id)

  const addPaste = async () => {
    if (!paste.trim()) return
    const r = await archiveWrite<{ added: number }>('POST', `/sessions/${s.id}/conversations`, { text: paste, speaker })
    if (r) setPaste('')
  }

  return (
    <Panel
      title="SESSION"
      right={
        <button
          className="text-[11.5px] text-faint hover:text-live"
          onClick={() => {
            if (window.confirm(`セッション「${s.topic || '無題'}」と、その会話 ${data.conversations.length} 件を削除しますか？\n録画ファイル・発見・出典は消えません（紐付けだけ外れます）。`))
              void archiveWrite('DELETE', `/sessions/${s.id}`).then((r) => r && onDeleted())
          }}
        >
          削除
        </button>
      }
    >
      <div className="grid gap-3 md:grid-cols-2">
        <div className="md:col-span-2">
          <SmallLabel>探究テーマ（話題）</SmallLabel>
          <CommitInput value={s.topic} maxLength={200} placeholder="例: 宇宙は何もないところから始まったのか" onCommit={(topic) => patch({ topic })} />
        </div>
        <div>
          <SmallLabel>プロジェクト</SmallLabel>
          <select className={cx(inputCls, 'py-1.5 text-[12.5px]')} value={s.projectId ?? ''} onChange={(e) => patch({ projectId: e.target.value || null })}>
            <option value="">（プロジェクトなし）</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.episode ? `${p.episode} ` : ''}
                {p.title}
              </option>
            ))}
          </select>
        </div>
        <div>
          <SmallLabel>日時</SmallLabel>
          <div className="py-1.5 font-mono text-[12px] text-mute">{fmtDate(s.startedAt)}</div>
        </div>
        <div className="md:col-span-2">
          <SmallLabel>メモ</SmallLabel>
          <CommitInput multiline value={s.notes} maxLength={4000} onCommit={(notes) => patch({ notes })} />
        </div>
      </div>

      {/* 録画 */}
      <div className="mt-5 label">RECORDINGS ・ このセッションの録画</div>
      <ul className="mt-2 space-y-1">
        {data.recordings.map((r) => (
          <li key={r.id} className="flex items-baseline gap-3 text-[12.5px]">
            <span className="w-32 shrink-0 font-mono text-[11px] text-faint">{fmtDate(r.startedAt)}</span>
            <span className="font-mono text-[11px] text-mute">{fmtDuration(r.durationMs)}</span>
            <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-faint" title={r.filePath}>
              {r.filename || '（ファイル名未取得）'}
            </span>
            <button className="text-[11px] text-faint hover:text-live" onClick={() => void archiveWrite('PATCH', `/recordings/${r.id}`, { sessionId: null })}>
              外す
            </button>
          </li>
        ))}
      </ul>
      {unlinked.length > 0 && (
        <div className="mt-2 flex gap-2">
          <select className={cx(inputCls, 'py-1.5 text-[12px]')} value={recPick} onChange={(e) => setRecPick(e.target.value)}>
            <option value="">録画を紐付ける…</option>
            {unlinked.map((r) => (
              <option key={r.id} value={r.id}>
                {fmtDate(r.startedAt)} ・ {fmtDuration(r.durationMs)} ・ {r.filename || r.id}
                {r.sessionId ? '（別のセッションに紐付け済み）' : ''}
              </option>
            ))}
          </select>
          <Button
            className="shrink-0 py-1.5 text-[12px]"
            disabled={!recPick}
            onClick={() => void archiveWrite('PATCH', `/recordings/${recPick}`, { sessionId: s.id }).then(() => setRecPick(''))}
          >
            紐付け
          </Button>
        </div>
      )}

      {/* 会話 */}
      <div className="mt-5 flex items-baseline justify-between">
        <div className="label">CONVERSATION ・ 会話 {data.conversations.length} 件</div>
        <span className="text-[10.5px] text-faint">このパソコンの data/archive.sqlite に保存（外部送信なし）</span>
      </div>
      <ol className="mt-2 max-h-[420px] space-y-2 overflow-auto pr-1">
        {data.conversations.map((c) => (
          <li key={c.id} className={cx('group rounded-lg border px-3 py-2', c.id === highlight ? 'border-gold/60 bg-gold/5' : 'border-line/60 bg-deep/40')}>
            <div className="mb-1 flex items-center gap-2 text-[11px]">
              <span className={SPEAKER_TONE[c.speaker]}>{ARCHIVE_SPEAKER_LABEL[c.speaker]}</span>
              <span className="font-mono text-[10px] text-faint">{fmtDate(c.timestamp)}</span>
              {c.origin === 'ai-panel' && <span className="text-[10px] text-faint">STUDIO から保存</span>}
              <button
                className="ml-auto text-[10.5px] text-faint opacity-0 group-hover:opacity-100 hover:text-live"
                onClick={() => window.confirm('この発言を削除しますか？') && void archiveWrite('DELETE', `/conversations/${c.id}`)}
              >
                削除
              </button>
            </div>
            <p className="text-[13px] leading-relaxed whitespace-pre-wrap text-ink">{c.content}</p>
          </li>
        ))}
      </ol>
      <div className="mt-3 space-y-2 rounded-lg border border-line/70 p-3">
        <SmallLabel>公式画面からコピーした会話を貼り付け（行頭の「人間:」「Claude:」「メモ:」で話者を区切ります）</SmallLabel>
        <textarea
          className={cx(inputCls, 'min-h-[90px] resize-y text-[12.5px] leading-relaxed')}
          value={paste}
          onChange={(e) => setPaste(e.target.value)}
          placeholder={'人間: 宇宙は何もないところから始まったの？\nClaude: 現在の宇宙論では…'}
        />
        <div className="flex items-center gap-2">
          <span className="shrink-0 text-[11.5px] text-faint">接頭辞がない最初の発言:</span>
          <select className={cx(inputCls, 'max-w-32 py-1 text-[12px]')} value={speaker} onChange={(e) => setSpeaker(e.target.value as ArchiveSpeaker)}>
            {ARCHIVE_SPEAKERS.map((k) => (
              <option key={k} value={k}>
                {ARCHIVE_SPEAKER_LABEL[k]}
              </option>
            ))}
          </select>
          <Button variant="primary" className="ml-auto shrink-0 py-1.5 text-[12px]" disabled={!paste.trim()} onClick={() => void addPaste()}>
            追加
          </Button>
        </div>
      </div>

      {/* 探究マップ */}
      <div className="mt-5 label">MAP ・ このセッションで扱ったテーマ</div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {topics.length === 0 ? (
          <span className="text-[12px] text-faint">まだありません（探究マップでテーマを選び、このセッションを紐付けられます）。</span>
        ) : (
          topics.map((t) => (
            <span key={t.id} className="rounded border border-line px-2 py-0.5 text-[12px] text-mute">
              {t.name}
            </span>
          ))
        )}
      </div>

      {/* 発見 */}
      <Findings sessionId={s.id} findings={data.findings} topics={map?.topics ?? []} sources={sources} />
    </Panel>
  )
}

/** 重要な発見・主張（情報分類・出典つき） */
export function Findings({ sessionId, findings, topics, sources }: { sessionId: string | null; findings: ArchiveFinding[]; topics: ArchiveTopic[]; sources: ArchiveSource[] }) {
  const [text, setText] = useState('')
  const [k, setK] = useState<KnowledgeClass>('VERIFIED')
  const [needs, setNeeds] = useState(true)
  const add = async () => {
    if (!text.trim()) return
    const r = await archiveWrite('POST', '/findings', { sessionId, text, knowledge: k, needsSource: needs })
    if (r) setText('')
  }
  return (
    <>
      <div className="mt-5 label">FINDINGS ・ 重要な発見・主張</div>
      <ul className="mt-2 space-y-2">
        {findings.map((f) => (
          <FindingRow key={f.id} f={f} topics={topics} sources={sources} />
        ))}
      </ul>
      <div className="mt-2 space-y-2 rounded-lg border border-line/70 p-3">
        <textarea className={cx(inputCls, 'min-h-[52px] resize-y text-[12.5px]')} value={text} maxLength={4000} onChange={(e) => setText(e.target.value)} placeholder="会話で出た重要な発見・主張（例: 宇宙の年齢は約 138 億年）" />
        <div className="flex flex-wrap items-center gap-2">
          <KnowledgeSelect value={k} onChange={(v) => v && setK(v)} className="max-w-60" />
          <label className="flex items-center gap-1.5 text-[12px] text-mute">
            <input type="checkbox" checked={needs} onChange={(e) => setNeeds(e.target.checked)} />
            出典の確認が必要
          </label>
          <Button className="ml-auto py-1.5 text-[12px]" disabled={!text.trim()} onClick={() => void add()}>
            追加
          </Button>
        </div>
        <p className="text-[11px] text-faint">「確認された事実」でも、出典を確認するまでは「出典の確認が必要」にしておくと、出典一覧で確認待ちとして表示されます。</p>
      </div>
    </>
  )
}

export function FindingRow({ f, topics, sources, showSession }: { f: ArchiveFinding; topics: ArchiveTopic[]; sources: ArchiveSource[]; showSession?: ReactNode }) {
  const [srcPick, setSrcPick] = useState('')
  const patch = (body: Partial<ArchiveFinding>) => void archiveWrite('PATCH', `/findings/${f.id}`, body)
  const linkedSources = sources.filter((s) => f.sourceIds.includes(s.id))
  return (
    <li className="group rounded-lg border border-line/60 bg-deep/40 px-3 py-2">
      <div className="flex flex-wrap items-center gap-2">
        <KnowledgeTag k={f.knowledge} />
        {f.needsSource ? <span className="text-[10.5px] text-warn">出典の確認が必要</span> : <span className="text-[10.5px] text-ok">出典確認済み</span>}
        {showSession}
        <button
          className="ml-auto text-[10.5px] text-faint opacity-0 group-hover:opacity-100 hover:text-live"
          onClick={() => window.confirm('この発見を削除しますか？') && void archiveWrite('DELETE', `/findings/${f.id}`)}
        >
          削除
        </button>
      </div>
      <p className="mt-1 text-[13px] leading-relaxed whitespace-pre-wrap">{f.text}</p>
      {f.topicIds.length > 0 && (
        <div className="mt-1 flex flex-wrap gap-1">
          {topics
            .filter((t) => f.topicIds.includes(t.id))
            .map((t) => (
              <span key={t.id} className="rounded border border-line px-1.5 text-[11px] text-faint">
                {t.name}
              </span>
            ))}
        </div>
      )}
      <ul className="mt-1.5 space-y-0.5">
        {linkedSources.map((s) => (
          <li key={s.id} className="flex items-baseline gap-2 text-[11.5px] text-mute">
            <span className="text-faint">出典:</span>
            {s.url ? (
              <a href={s.url} target="_blank" rel="noreferrer noopener" className="truncate text-accent hover:underline">
                {s.title}
              </a>
            ) : (
              <span className="truncate">{s.title}</span>
            )}
            {s.publisher && <span className="text-faint">（{s.publisher}）</span>}
            <button className="text-[10.5px] text-faint hover:text-live" onClick={() => patch({ sourceIds: f.sourceIds.filter((x) => x !== s.id) })}>
              外す
            </button>
          </li>
        ))}
      </ul>
      <div className="mt-1.5 flex flex-wrap items-center gap-2">
        <KnowledgeSelect value={f.knowledge} onChange={(knowledge) => knowledge && patch({ knowledge })} className="max-w-52 py-1 text-[11.5px]" />
        {sources.length > 0 && (
          <select
            className={cx(inputCls, 'max-w-64 py-1 text-[11.5px]')}
            value={srcPick}
            onChange={(e) => {
              const v = e.target.value
              setSrcPick('')
              if (v) patch({ sourceIds: [...f.sourceIds, v] })
            }}
          >
            <option value="">出典をつける…</option>
            {sources
              .filter((s) => !f.sourceIds.includes(s.id))
              .map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title}
                </option>
              ))}
          </select>
        )}
        {f.needsSource ? (
          <Button
            className="px-2 py-1 text-[11.5px]"
            disabled={f.sourceIds.length === 0}
            title={f.sourceIds.length === 0 ? '出典をつけてから確認済みにできます' : undefined}
            onClick={() => patch({ needsSource: false })}
          >
            出典を確認した
          </Button>
        ) : (
          <button className="text-[11px] text-faint hover:text-mute" onClick={() => patch({ needsSource: true })}>
            確認待ちに戻す
          </button>
        )}
      </div>
    </li>
  )
}
