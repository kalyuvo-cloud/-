import { useMemo, useRef, useState } from 'react'
import {
  layoutMap,
  TOPIC_KIND_LABEL,
  TOPIC_KINDS,
  type ArchiveFinding,
  type ArchiveLink,
  type ArchiveSession,
  type ArchiveTopic,
  type TopicKind,
} from '../../../shared/archive.ts'
import { archiveWrite, useArchive } from '../../lib/archiveApi.ts'
import { KNOWLEDGE_TONE } from '../../visual/knowledge.ts'
import { Button, cx, inputCls, Panel } from '../ui.tsx'
import { CommitInput, Empty, fmtDate, KnowledgeSelect, KnowledgeTag, SmallLabel } from './common.tsx'

type MapData = { topics: ArchiveTopic[]; links: ArchiveLink[]; topicSessions: { topicId: string; sessionId: string }[] }

const KIND_COLOR: Record<TopicKind, string> = { THEME: '#d6b978', CONCEPT: '#8ccfff', KEYWORD: '#8a93a6' }

/** 探究マップ（§10-2）: 会話から生まれた知識のつながり。木構造（親子）＋ 関連（点線） */
export function MapTab({ selected, onSelect, onOpenSession }: { selected: string | null; onSelect: (id: string | null) => void; onOpenSession: (id: string) => void }) {
  const { data, error } = useArchive<MapData>('/map')
  const sessions = useArchive<{ sessions: ArchiveSession[] }>('/sessions').data?.sessions ?? []
  const findings = useArchive<{ findings: ArchiveFinding[] }>('/findings').data?.findings ?? []
  const [focusSession, setFocusSession] = useState('')
  const [name, setName] = useState('')
  const topics = useMemo(() => data?.topics ?? [], [data])
  const links = data?.links ?? []
  const ts = useMemo(() => data?.topicSessions ?? [], [data])
  const pos = useMemo(() => layoutMap(topics), [topics])
  const current = topics.find((t) => t.id === selected) ?? null

  // 表示範囲（パン・ズーム）
  const [view, setView] = useState({ x: 0, y: 0, k: 1 })
  const svg = useRef<SVGSVGElement>(null)
  const drag = useRef<{ x: number; y: number; vx: number; vy: number; moved: boolean } | null>(null)
  // ノード全体が収まる範囲（ラベルの分の余白つき）。表示は preserveAspectRatio で中央に収める
  const box = useMemo(() => {
    let x0 = Infinity
    let x1 = -Infinity
    let y0 = Infinity
    let y1 = -Infinity
    for (const p of pos.values()) {
      x0 = Math.min(x0, p.x - 90)
      x1 = Math.max(x1, p.x + 90)
      y0 = Math.min(y0, p.y - 50)
      y1 = Math.max(y1, p.y + 30)
    }
    if (!Number.isFinite(x0)) return { cx: 0, cy: 0, w: 400, h: 300 }
    // 小さなマップを大きく拡大しすぎない
    const w = Math.max(x1 - x0, 900)
    const h = Math.max(y1 - y0, 420)
    return { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, w, h }
  }, [pos])
  const vb = `${box.cx + view.x - box.w / 2 / view.k} ${box.cy + view.y - box.h / 2 / view.k} ${box.w / view.k} ${box.h / view.k}`

  const sessionsOf = (id: string) => ts.filter((x) => x.topicId === id).map((x) => x.sessionId)
  const inFocus = (id: string) => !focusSession || sessionsOf(id).includes(focusSession)
  const weight = (id: string) => sessionsOf(id).length + findings.filter((f) => f.topicIds.includes(id)).length

  const addRoot = async () => {
    const n = name.trim()
    if (!n) return
    const t = await archiveWrite<ArchiveTopic>('POST', '/topics', { name: n, kind: 'THEME', parentId: selected ?? null })
    if (t) {
      setName('')
      onSelect(t.id)
    }
  }

  return (
    <div className="grid min-h-0 gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
      <Panel
        title="EXPLORATION MAP ・ 探究マップ"
        right={
          <div className="flex items-center gap-2">
            <select className={cx(inputCls, 'max-w-56 py-1 text-[11.5px]')} value={focusSession} onChange={(e) => setFocusSession(e.target.value)}>
              <option value="">すべてのセッション</option>
              {sessions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.topic || '（無題）'} ・ {fmtDate(s.startedAt, false)}
                </option>
              ))}
            </select>
            <span className="font-mono text-[11px] text-faint">{topics.length} 語</span>
          </div>
        }
      >
        <div className="mb-3 flex gap-2">
          <input
            className={cx(inputCls, 'py-1.5 text-[13px]')}
            placeholder={current ? `「${current.name}」の下にテーマを追加` : '新しいテーマ（例: 宇宙）'}
            value={name}
            maxLength={80}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && void addRoot()}
          />
          <Button variant="primary" className="shrink-0 py-1.5 text-[12.5px]" disabled={!name.trim()} onClick={() => void addRoot()}>
            追加
          </Button>
          <Button className="shrink-0 py-1.5 text-[12px]" onClick={() => setView({ x: 0, y: 0, k: 1 })} title="表示をリセット">
            全体
          </Button>
        </div>
        {error && <p className="mb-2 text-[12px] text-warn">{error}</p>}
        {topics.length === 0 ? (
          <div className="space-y-3">
            <Empty>
              まだマップがありません。テーマを追加するか、STUDIO の会話パネルで解析した会話を「ARCHIVE に保存」すると、テーマ・キーワードが自動で加わります。
            </Empty>
            <div className="text-center">
              <Button className="py-1.5 text-[12.5px]" onClick={() => void archiveWrite('POST', '/map/example')}>
                §10-2 の例（宇宙 → 星 → 元素 → 生命 …）を読み込む
              </Button>
            </div>
          </div>
        ) : (
          <svg
            ref={svg}
            viewBox={vb}
            className="h-[calc(100vh-300px)] min-h-[420px] w-full cursor-grab touch-none rounded-lg bg-void/70 active:cursor-grabbing"
            onWheel={(e) => {
              const k = Math.min(4, Math.max(0.3, view.k * (e.deltaY < 0 ? 1.12 : 1 / 1.12)))
              setView({ ...view, k })
            }}
            onPointerDown={(e) => {
              drag.current = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y, moved: false }
              ;(e.currentTarget as Element).setPointerCapture(e.pointerId)
            }}
            onPointerMove={(e) => {
              const d = drag.current
              const el = svg.current
              if (!d || !el) return
              const scale = Math.max(box.w / el.clientWidth, box.h / el.clientHeight) / view.k
              if (Math.abs(e.clientX - d.x) + Math.abs(e.clientY - d.y) > 3) d.moved = true
              setView({ ...view, x: d.vx - (e.clientX - d.x) * scale, y: d.vy - (e.clientY - d.y) * scale })
            }}
            onPointerUp={(e) => {
              const d = drag.current
              drag.current = null
              // ドラッグせずに背景を押したら選択解除
              if (d && !d.moved && e.target === svg.current) onSelect(null)
            }}
          >
            {/* 親子（横向きの曲線） */}
            {topics.map((t) => {
              const a = pos.get(t.id)
              const b = t.parentId ? pos.get(t.parentId) : undefined
              if (!a || !b) return null
              const on = inFocus(t.id) && inFocus(t.parentId!)
              const hi = selected === t.id || selected === t.parentId
              const mx = (a.x + b.x) / 2
              return (
                <path
                  key={'p' + t.id}
                  d={`M${b.x},${b.y} C${mx},${b.y} ${mx},${a.y} ${a.x},${a.y}`}
                  fill="none"
                  stroke={hi ? '#8ccfff' : '#3a4a63'}
                  strokeOpacity={on ? (hi ? 0.9 : 0.75) : 0.2}
                  strokeWidth={hi ? 1.6 : 1.1}
                />
              )
            })}
            {/* 関連 */}
            {links.map((l) => {
              const a = pos.get(l.a)
              const b = pos.get(l.b)
              if (!a || !b) return null
              // 木の線と重ならないよう、右に膨らませる
              const mx = Math.max(a.x, b.x) + 60
              const my = (a.y + b.y) / 2
              const hi = selected === l.a || selected === l.b
              return (
                <path
                  key={l.id}
                  d={`M${a.x},${a.y} Q${mx},${my} ${b.x},${b.y}`}
                  fill="none"
                  stroke="#d6b978"
                  strokeOpacity={hi ? 0.85 : 0.4}
                  strokeDasharray="4 5"
                  strokeWidth={hi ? 1.5 : 1}
                >
                  {l.label && <title>{l.label}</title>}
                </path>
              )
            })}
            {/* テーマ */}
            {topics.map((t) => {
              const p = pos.get(t.id)
              if (!p) return null
              const r = (t.kind === 'THEME' ? 7 : t.kind === 'CONCEPT' ? 5.5 : 4.5) + Math.min(6, weight(t.id) * 1.2)
              const on = inFocus(t.id)
              const sel = selected === t.id
              return (
                <g
                  key={t.id}
                  transform={`translate(${p.x},${p.y})`}
                  className="cursor-pointer"
                  opacity={on ? 1 : 0.25}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation()
                    onSelect(sel ? null : t.id)
                  }}
                >
                  {sel && <circle r={r + 6} fill="none" stroke="#8ccfff" strokeWidth={1.2} />}
                  <circle r={r} fill="#0b111b" stroke={KIND_COLOR[t.kind]} strokeWidth={1.6} />
                  {t.knowledge && <circle r={2.4} fill={KNOWLEDGE_TONE[t.knowledge]} />}
                  <text
                    x={0}
                    y={-(r + 6)}
                    textAnchor="middle"
                    fontSize={p.depth === 0 ? 15 : t.kind === 'THEME' ? 13.5 : 12.5}
                    fill={sel ? '#e9eef5' : t.kind === 'THEME' ? '#d6b978' : '#b8c2d1'}
                    style={{ paintOrder: 'stroke', stroke: '#05080d', strokeWidth: 3, fontFamily: 'inherit' }}
                  >
                    {t.name}
                  </text>
                </g>
              )
            })}
          </svg>
        )}
        <div className="mt-2 flex flex-wrap gap-4 text-[11px] text-faint">
          {TOPIC_KINDS.map((k) => (
            <span key={k} className="flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-2.5 rounded-full border" style={{ borderColor: KIND_COLOR[k] }} />
              {TOPIC_KIND_LABEL[k]}
            </span>
          ))}
          <span className="flex items-center gap-1.5">
            <span className="inline-block w-5 border-t border-dashed border-gold" />
            関連
          </span>
          <span>大きさ = 扱ったセッション・発見の数 ・ ドラッグで移動 ・ ホイールで拡大</span>
        </div>
      </Panel>

      {current ? (
        <TopicPanel key={current.id} t={current} topics={topics} links={links} sessions={sessions} sessionIds={sessionsOf(current.id)} findings={findings.filter((f) => f.topicIds.includes(current.id))} onSelect={onSelect} onOpenSession={onOpenSession} />
      ) : (
        <Empty>マップのテーマを選ぶと、ここで名前・分類・親・関連・セッションを編集できます。</Empty>
      )}
    </div>
  )
}

function TopicPanel({
  t,
  topics,
  links,
  sessions,
  sessionIds,
  findings,
  onSelect,
  onOpenSession,
}: {
  t: ArchiveTopic
  topics: ArchiveTopic[]
  links: ArchiveLink[]
  sessions: ArchiveSession[]
  sessionIds: string[]
  findings: ArchiveFinding[]
  onSelect: (id: string | null) => void
  onOpenSession: (id: string) => void
}) {
  const patch = (body: Record<string, unknown>) => void archiveWrite('PATCH', `/topics/${t.id}`, body)
  const [linkTo, setLinkTo] = useState('')
  const [sesPick, setSesPick] = useState('')
  const name = (id: string) => topics.find((x) => x.id === id)?.name ?? '?'
  // 自分と子孫は親にできない
  const descendants = new Set<string>([t.id])
  let grew = true
  while (grew) {
    grew = false
    for (const x of topics) {
      if (x.parentId && descendants.has(x.parentId) && !descendants.has(x.id)) {
        descendants.add(x.id)
        grew = true
      }
    }
  }
  const myLinks = links.filter((l) => l.a === t.id || l.b === t.id)
  const children = topics.filter((x) => x.parentId === t.id)

  return (
    <Panel
      title="TOPIC"
      right={
        <button
          className="text-[11.5px] text-faint hover:text-live"
          onClick={() => {
            if (window.confirm(`「${t.name}」をマップから削除しますか？${children.length ? `\n下にある ${children.length} 件は 1 つ上につなぎ直します。` : ''}\n会話・発見は消えません。`))
              void archiveWrite('DELETE', `/topics/${t.id}`).then((r) => r && onSelect(t.parentId))
          }}
        >
          削除
        </button>
      }
    >
      <div className="space-y-3">
        <div>
          <SmallLabel>名前</SmallLabel>
          <CommitInput value={t.name} maxLength={80} onCommit={(n) => patch({ name: n })} />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <SmallLabel>種類</SmallLabel>
            <select className={cx(inputCls, 'py-1.5 text-[12px]')} value={t.kind} onChange={(e) => patch({ kind: e.target.value })}>
              {TOPIC_KINDS.map((k) => (
                <option key={k} value={k}>
                  {TOPIC_KIND_LABEL[k]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <SmallLabel>情報分類（§11）</SmallLabel>
            <KnowledgeSelect allowNone value={t.knowledge} onChange={(knowledge) => patch({ knowledge })} />
          </div>
        </div>
        <div>
          <SmallLabel>親（上のテーマ）</SmallLabel>
          <select className={cx(inputCls, 'py-1.5 text-[12px]')} value={t.parentId ?? ''} onChange={(e) => patch({ parentId: e.target.value || null })}>
            <option value="">（なし ・ 中心のテーマ）</option>
            {topics
              .filter((x) => !descendants.has(x.id))
              .map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
          </select>
        </div>
        <div>
          <SmallLabel>メモ</SmallLabel>
          <CommitInput multiline value={t.note} maxLength={4000} placeholder="このテーマについて分かったこと・次に探究したい問い" onCommit={(note) => patch({ note })} />
        </div>

        <div>
          <SmallLabel>関連（木構造の外のつながり）</SmallLabel>
          <ul className="space-y-0.5">
            {myLinks.map((l) => (
              <li key={l.id} className="flex items-center gap-2 text-[12.5px]">
                <button className="text-mute hover:text-accent" onClick={() => onSelect(l.a === t.id ? l.b : l.a)}>
                  ↔ {name(l.a === t.id ? l.b : l.a)}
                </button>
                {l.label && <span className="text-[11px] text-faint">{l.label}</span>}
                <button className="ml-auto text-[10.5px] text-faint hover:text-live" onClick={() => void archiveWrite('DELETE', `/links/${l.id}`)}>
                  外す
                </button>
              </li>
            ))}
          </ul>
          <div className="mt-1 flex gap-2">
            <select className={cx(inputCls, 'py-1 text-[12px]')} value={linkTo} onChange={(e) => setLinkTo(e.target.value)}>
              <option value="">関連づけるテーマ…</option>
              {topics
                .filter((x) => x.id !== t.id && !myLinks.some((l) => l.a === x.id || l.b === x.id))
                .map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
            </select>
            <Button className="shrink-0 py-1 text-[12px]" disabled={!linkTo} onClick={() => void archiveWrite('POST', '/links', { a: t.id, b: linkTo }).then(() => setLinkTo(''))}>
              追加
            </Button>
          </div>
        </div>

        <div>
          <SmallLabel>このテーマを扱ったセッション</SmallLabel>
          <ul className="space-y-0.5">
            {sessionIds.map((sid) => {
              const s = sessions.find((x) => x.id === sid)
              return (
                <li key={sid} className="flex items-center gap-2 text-[12.5px]">
                  <button className="min-w-0 flex-1 truncate text-left text-mute hover:text-accent" onClick={() => onOpenSession(sid)}>
                    {s?.topic || '（無題）'} <span className="font-mono text-[10.5px] text-faint">{fmtDate(s?.startedAt, false)}</span>
                  </button>
                  <button className="text-[10.5px] text-faint hover:text-live" onClick={() => patch({ sessionIds: sessionIds.filter((x) => x !== sid) })}>
                    外す
                  </button>
                </li>
              )
            })}
          </ul>
          <div className="mt-1 flex gap-2">
            <select className={cx(inputCls, 'py-1 text-[12px]')} value={sesPick} onChange={(e) => setSesPick(e.target.value)}>
              <option value="">セッションを紐付ける…</option>
              {sessions
                .filter((s) => !sessionIds.includes(s.id))
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.topic || '（無題）'} ・ {fmtDate(s.startedAt, false)}
                  </option>
                ))}
            </select>
            <Button className="shrink-0 py-1 text-[12px]" disabled={!sesPick} onClick={() => {
                patch({ sessionIds: [...sessionIds, sesPick] })
                setSesPick('')
              }}>
              追加
            </Button>
          </div>
        </div>

        {findings.length > 0 && (
          <div>
            <SmallLabel>関連する発見・主張</SmallLabel>
            <ul className="space-y-1">
              {findings.map((f) => (
                <li key={f.id} className="text-[12.5px] leading-relaxed">
                  <KnowledgeTag k={f.knowledge} className="mr-1.5" />
                  {f.text}
                  {f.needsSource && <span className="ml-1.5 text-[10.5px] text-warn">要出典</span>}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </Panel>
  )
}
