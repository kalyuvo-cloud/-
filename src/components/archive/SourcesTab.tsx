import { useState } from 'react'
import type { ArchiveFinding, ArchiveSession, ArchiveSource, ArchiveTopic } from '../../../shared/archive.ts'
import { archiveWrite, useArchive } from '../../lib/archiveApi.ts'
import { Button, cx, inputCls, Panel } from '../ui.tsx'
import { CommitInput, Empty, fmtDate, SmallLabel } from './common.tsx'
import { FindingRow } from './SessionsTab.tsx'

type SourceRow = ArchiveSource & { findings: number }

/** 出典一覧（§10-3 SOURCE）と、出典の確認待ちの主張 */
export function SourcesTab({ onOpenSession }: { onOpenSession: (id: string) => void }) {
  const { data, error } = useArchive<{ sources: SourceRow[] }>('/sources')
  const sources = data?.sources ?? []
  const findings = useArchive<{ findings: ArchiveFinding[] }>('/findings').data?.findings ?? []
  const topics = useArchive<{ topics: ArchiveTopic[] }>('/map').data?.topics ?? []
  const sessions = useArchive<{ sessions: ArchiveSession[] }>('/sessions').data?.sessions ?? []
  const [editing, setEditing] = useState<string | null>(null)
  const [onlyPending, setOnlyPending] = useState(true)
  const shown = onlyPending ? findings.filter((f) => f.needsSource) : findings

  return (
    <div className="grid gap-5 xl:grid-cols-2">
      <Panel title="SOURCES ・ 出典一覧" right={<span className="font-mono text-[11px] text-faint">{sources.length} 件</span>}>
        <NewSource />
        {error && <p className="mt-2 text-[12px] text-warn">{error}</p>}
        {sources.length === 0 ? (
          <div className="mt-3">
            <Empty>まだ出典がありません。論文・公式サイト・書籍などを登録し、発見・主張に紐付けます。</Empty>
          </div>
        ) : (
          <ul className="mt-3 divide-y divide-line/60">
            {sources.map((s) => (
              <li key={s.id} className="py-2.5">
                <div className="flex items-baseline gap-2">
                  {s.url ? (
                    <a href={s.url} target="_blank" rel="noreferrer noopener" className="min-w-0 flex-1 truncate text-[13px] text-accent hover:underline">
                      {s.title}
                    </a>
                  ) : (
                    <span className="min-w-0 flex-1 truncate text-[13px]">{s.title}</span>
                  )}
                  <span className="font-mono text-[10.5px] text-faint">主張 {s.findings}</span>
                  <button className="text-[11px] text-faint hover:text-mute" onClick={() => setEditing(editing === s.id ? null : s.id)}>
                    {editing === s.id ? '閉じる' : '編集'}
                  </button>
                </div>
                <div className="mt-0.5 flex gap-3 text-[11.5px] text-faint">
                  {s.publisher && <span>{s.publisher}</span>}
                  {s.accessedAt && <span className="font-mono">参照 {s.accessedAt}</span>}
                  {s.note && <span className="truncate">{s.note}</span>}
                </div>
                {editing === s.id && <SourceEditor s={s} onDone={() => setEditing(null)} />}
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-[11.5px] text-faint">URL は http / https のみ登録できます。出典の内容が正しいか（実在するか）は、人が開いて確認してください。</p>
      </Panel>

      <Panel
        title="CLAIMS ・ 発見・主張と出典"
        right={
          <label className="flex items-center gap-1.5 text-[11.5px] text-faint">
            <input type="checkbox" checked={onlyPending} onChange={(e) => setOnlyPending(e.target.checked)} />
            出典の確認待ちだけ
          </label>
        }
      >
        {shown.length === 0 ? (
          <Empty>{onlyPending ? '出典の確認待ちの主張はありません。' : 'まだ発見・主張がありません。会話履歴のセッションから追加できます。'}</Empty>
        ) : (
          <ul className="space-y-2">
            {shown.map((f) => (
              <FindingRow
                key={f.id}
                f={f}
                topics={topics}
                sources={sources}
                showSession={
                  f.sessionId ? (
                    <button className="text-[10.5px] text-faint hover:text-accent" onClick={() => onOpenSession(f.sessionId!)}>
                      {sessions.find((s) => s.id === f.sessionId)?.topic || 'セッション'} ・ {fmtDate(sessions.find((s) => s.id === f.sessionId)?.startedAt, false)}
                    </button>
                  ) : null
                }
              />
            ))}
          </ul>
        )}
      </Panel>
    </div>
  )
}

function NewSource() {
  const [v, setV] = useState(() => ({ title: '', url: '', publisher: '', accessedAt: new Date().toISOString().slice(0, 10) }))
  const add = async () => {
    if (!v.title.trim()) return
    const r = await archiveWrite('POST', '/sources', v)
    if (r) setV({ ...v, title: '', url: '', publisher: '' })
  }
  return (
    <div className="grid gap-2 rounded-lg border border-line/70 p-3 md:grid-cols-2">
      <input className={cx(inputCls, 'py-1.5 text-[12.5px] md:col-span-2')} placeholder="タイトル（例: Planck 2018 results. VI. Cosmological parameters）" value={v.title} maxLength={200} onChange={(e) => setV({ ...v, title: e.target.value })} />
      <input className={cx(inputCls, 'py-1.5 text-[12.5px] md:col-span-2')} placeholder="URL（https://…）" value={v.url} maxLength={2000} onChange={(e) => setV({ ...v, url: e.target.value })} />
      <input className={cx(inputCls, 'py-1.5 text-[12.5px]')} placeholder="発行元・著者（例: ESA / Planck Collaboration）" value={v.publisher} maxLength={200} onChange={(e) => setV({ ...v, publisher: e.target.value })} />
      <div className="flex gap-2">
        <input type="date" className={cx(inputCls, 'py-1.5 text-[12.5px]')} value={v.accessedAt} onChange={(e) => setV({ ...v, accessedAt: e.target.value })} title="参照日" />
        <Button variant="primary" className="shrink-0 py-1.5 text-[12.5px]" disabled={!v.title.trim()} onClick={() => void add()}>
          登録
        </Button>
      </div>
    </div>
  )
}

function SourceEditor({ s, onDone }: { s: ArchiveSource; onDone: () => void }) {
  const patch = (body: Partial<ArchiveSource>) => void archiveWrite('PATCH', `/sources/${s.id}`, body)
  return (
    <div className="mt-2 grid gap-2 rounded-lg border border-line/70 p-3 md:grid-cols-2">
      <div className="md:col-span-2">
        <SmallLabel>タイトル</SmallLabel>
        <CommitInput value={s.title} maxLength={200} onCommit={(title) => patch({ title })} />
      </div>
      <div className="md:col-span-2">
        <SmallLabel>URL</SmallLabel>
        <CommitInput value={s.url} maxLength={2000} onCommit={(url) => patch({ url })} />
      </div>
      <div>
        <SmallLabel>発行元・著者</SmallLabel>
        <CommitInput value={s.publisher} maxLength={200} onCommit={(publisher) => patch({ publisher })} />
      </div>
      <div>
        <SmallLabel>参照日（YYYY-MM-DD）</SmallLabel>
        <CommitInput value={s.accessedAt} maxLength={10} onCommit={(accessedAt) => patch({ accessedAt })} />
      </div>
      <div className="md:col-span-2">
        <SmallLabel>メモ</SmallLabel>
        <CommitInput multiline value={s.note} maxLength={4000} onCommit={(note) => patch({ note })} />
      </div>
      <div className="flex justify-between md:col-span-2">
        <button
          className="text-[11.5px] text-faint hover:text-live"
          onClick={() => {
            if (window.confirm(`出典「${s.title}」を削除しますか？\n紐付いている主張からは外れます（主張は消えません）。`)) void archiveWrite('DELETE', `/sources/${s.id}`).then((r) => r && onDone())
          }}
        >
          削除
        </button>
        <Button className="py-1 text-[12px]" onClick={onDone}>
          閉じる
        </Button>
      </div>
    </div>
  )
}
