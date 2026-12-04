import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { newId, type Rundown, type RundownItem } from '../../shared/director.ts'
import { GRAPHIC_KIND_LABEL, graphicToText, parseGraphicText, type GraphicSpec } from '../../shared/graphics.ts'
import { parseSceneCommand } from '../../shared/scene.ts'
import { DirectorPanel } from '../components/DirectorPanels.tsx'
import { Button, cx, Field, inputCls, Panel } from '../components/ui.tsx'
import { BUILTIN_GRAPHICS } from '../lib/graphicPresets.ts'
import { useDirectorLibrary, type LibraryData } from '../lib/libraryApi.ts'
import { splitWidths, useSettings } from '../lib/settings.ts'
import { useSwitcher } from '../lib/switcher.ts'
import { GraphicView } from '../visual/GraphicView.tsx'

/**
 * SCREEN 03: DIRECTOR（PHASE 4）
 *  - 図解エディタ（キーワード / 年表 / フロー / 比較）: 行ベースの書式 → ライブプレビュー → 表示・保存
 *  - シーンリスト（ランダウン）: 作成・名前変更・並べ替え・複製・削除（確認つき）
 *  - 提案テスト: ASSIST / AUTO の提案キューの動作確認（AI 解析も同じ形で提案する）
 *  - JSON コンソール: SceneCommand（§8-4）を直接入力・検証して ON AIR
 */
export function DirectorScreen() {
  const { lib, error, update } = useDirectorLibrary()
  return (
    <div className="grid gap-5 p-5 2xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="flex min-w-0 flex-col gap-5">
        <GraphicEditor lib={lib} update={update} />
        <ProposalTest />
      </div>
      <div className="flex min-w-0 flex-col gap-5">
        {error && <p className="rounded-lg border border-warn/40 bg-warn/5 px-4 py-3 text-[12.5px] text-warn">{error}</p>}
        <RundownManager lib={lib} update={update} />
        <div className="grid gap-5 xl:grid-cols-2">
          <DirectorPanel />
          <JsonConsole />
        </div>
      </div>
    </div>
  )
}

type Update = (fn: (d: LibraryData) => LibraryData) => Promise<boolean>

const TEMPLATES: Record<GraphicSpec['kind'], string> = {
  KEYWORDS: 'キーワード: 今日のキーワード\n- 重力 | | THEORY\n- 時間\n- 観測 | 確かめる方法 | VERIFIED',
  TIMELINE: '年表: タイトル\n出典: \n- 約138億年前 | ビッグバン | THEORY\n- 約46億年前 | 太陽系の誕生 | VERIFIED',
  FLOW: 'フロー: タイトル\n- 段階 1 | 補足 | VERIFIED\n- 段階 2 | 補足\n- 段階 3 | 補足 | HYPOTHESIS',
  COMPARE: '比較: タイトル\n## 科学 | VERIFIED\n- 観測で確かめる\n## 哲学 | PHILOSOPHY\n- 意味を問う',
}

// ───────────────────────── graphic editor ─────────────────────────

function GraphicEditor({ lib, update }: { lib: ReturnType<typeof useDirectorLibrary>['lib']; update: Update }) {
  const { state, setGraphic } = useSwitcher()
  const [text, setText] = useState(() => graphicToText(BUILTIN_GRAPHICS[0].graphic))
  const [editingId, setEditingId] = useState<string | null>(null)
  const result = useMemo(() => parseGraphicText(text), [text])
  const saved = lib?.graphics ?? []

  const load = (g: GraphicSpec, id: string | null) => {
    setText(graphicToText(g))
    setEditingId(id)
  }
  const save = async (asNew: boolean) => {
    if (!result.ok) return
    const g = result.value
    const id = !asNew && editingId ? editingId : newId('gfx')
    const ok = await update((d) => ({
      ...d,
      graphics: d.graphics.some((x) => x.id === id) ? d.graphics.map((x) => (x.id === id ? { id, graphic: g } : x)) : [...d.graphics, { id, graphic: g }],
    }))
    if (ok) setEditingId(id)
  }
  const remove = async (id: string, title: string) => {
    if (!confirm(`保存した図解「${title}」を削除しますか？（元に戻せません）`)) return
    await update((d) => ({ ...d, graphics: d.graphics.filter((x) => x.id !== id) }))
    if (editingId === id) setEditingId(null)
  }

  return (
    <Panel
      title="GRAPHIC EDITOR ・ 図解"
      right={
        <span className={cx('font-mono text-[11px]', result.ok ? 'text-ok' : 'text-live')}>
          {result.ok ? (result.warnings.length ? `VALID ・ 警告 ${result.warnings.length}` : 'VALID') : 'INVALID'}
        </span>
      }
    >
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <span className="text-[12px] text-faint">新規:</span>
        {(Object.keys(TEMPLATES) as GraphicSpec['kind'][]).map((k) => (
          <button key={k} onClick={() => (setText(TEMPLATES[k]), setEditingId(null))} className="rounded-md border border-line px-2.5 py-1 text-[12px] text-mute hover:border-[#3a4a63]">
            {GRAPHIC_KIND_LABEL[k]}
          </button>
        ))}
        <select
          className="ml-auto rounded-lg border border-line bg-void px-3 py-1 text-[12.5px] text-ink focus:border-accent/60 focus:outline-none"
          value=""
          onChange={(e) => {
            const v = e.target.value
            const b = BUILTIN_GRAPHICS.find((x) => x.id === v)
            const s = saved.find((x) => x.id === v)
            if (b) load(b.graphic, null)
            else if (s) load(s.graphic, s.id)
          }}
        >
          <option value="">読み込む…</option>
          <optgroup label="組み込み（EP001）">
            {BUILTIN_GRAPHICS.map((b) => (
              <option key={b.id} value={b.id}>
                {b.label}
              </option>
            ))}
          </optgroup>
          {saved.length > 0 && (
            <optgroup label="保存した図解">
              {saved.map((s) => (
                <option key={s.id} value={s.id}>
                  {GRAPHIC_KIND_LABEL[s.graphic.kind]}: {s.graphic.title || '（無題）'}
                </option>
              ))}
            </optgroup>
          )}
        </select>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div>
          <textarea
            spellCheck={false}
            value={text}
            onChange={(e) => setText(e.target.value)}
            className="h-[340px] w-full resize-y rounded-lg border border-line bg-void p-3.5 font-mono text-[13px] leading-relaxed text-mute focus:border-accent/60 focus:outline-none"
          />
          <details className="mt-2 text-[11.5px] leading-relaxed text-faint">
            <summary className="cursor-pointer text-mute">書き方</summary>
            <ul className="mt-1.5 space-y-0.5 pl-1">
              <li>1 行目: 「年表: タイトル」（種類は キーワード / 年表 / フロー / 比較）</li>
              <li>「分類: THEORY」「出典: …」は任意（図解全体）</li>
              <li>項目: 「- 本文 | 補足 | 分類」（補足・分類は省略可）</li>
              <li>比較: 「## 見出し | 分類」で列を始め、その下に「- 行」</li>
              <li>分類: VERIFIED / THEORY / HYPOTHESIS / UNKNOWN / PHILOSOPHY / SPECULATION（日本語の 事実・理論・仮説・未解明・哲学・推測 も可）</li>
              <li>年表は等間隔で表示し、その旨を出力に必ず注記します</li>
            </ul>
          </details>
        </div>
        <div>
          <GraphicPreview g={result.ok ? result.value : null} />
          {(!result.ok || result.warnings.length > 0) && (
            <ul className="mt-2 space-y-0.5 font-mono text-[11.5px]">
              {(result.ok ? result.warnings : result.errors).map((m) => (
                <li key={m} className={result.ok ? 'text-warn' : 'text-live'}>
                  {m}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button variant="gold" disabled={!result.ok} onClick={() => result.ok && setGraphic(result.value)}>
          表示（ON AIR）
        </Button>
        <Button disabled={!state.graphic} onClick={() => setGraphic(null)}>
          図解を消す
        </Button>
        <Button disabled={!state.graphic} onClick={() => state.graphic && load(state.graphic, null)}>
          表示中の図解を読み込む
        </Button>
        <span className="flex-1" />
        {editingId && <span className="text-[11.5px] text-faint">保存済みの図解を編集中</span>}
        <Button disabled={!result.ok || !lib} onClick={() => void save(false)}>
          {editingId ? '上書き保存' : '保存'}
        </Button>
        {editingId && (
          <Button disabled={!result.ok || !lib} onClick={() => void save(true)}>
            別名で保存
          </Button>
        )}
      </div>

      {saved.length > 0 && (
        <div className="mt-4 border-t border-line/70 pt-3">
          <span className="label">保存した図解</span>
          <ul className="mt-2 grid gap-1.5 md:grid-cols-2">
            {saved.map((s) => (
              <li key={s.id} className={cx('flex items-center gap-2 rounded-md border px-3 py-1.5 text-[12.5px]', s.id === editingId ? 'border-accent/40' : 'border-line')}>
                <span className="font-mono text-[10px] text-faint">{GRAPHIC_KIND_LABEL[s.graphic.kind]}</span>
                <button className="min-w-0 flex-1 truncate text-left text-mute hover:text-ink" onClick={() => load(s.graphic, s.id)}>
                  {s.graphic.title || '（無題）'}
                </button>
                <button className="text-[11px] text-gold hover:underline" onClick={() => setGraphic(s.graphic)}>
                  表示
                </button>
                <button className="text-[11px] text-faint hover:text-live" onClick={() => void remove(s.id, s.graphic.title || '無題')}>
                  削除
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Panel>
  )
}

/** 出力と同じ設計サイズ（右 58%）で描画して縮小表示する。背景映像は省略 */
function GraphicPreview({ g }: { g: GraphicSpec | null }) {
  const settings = useSettings()
  const { right } = splitWidths(settings)
  const H = settings.outputHeight
  const outer = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(0.3)
  useEffect(() => {
    const el = outer.current!
    const ro = new ResizeObserver(() => setScale(el.clientWidth / right))
    ro.observe(el)
    return () => ro.disconnect()
  }, [right])
  return (
    <div ref={outer} className="relative w-full overflow-hidden rounded-lg border border-line bg-[radial-gradient(ellipse_at_60%_40%,#1a2440_0%,#070a12_70%)]" style={{ aspectRatio: `${right} / ${H}` }}>
      <div className="absolute left-0 top-0 origin-top-left" style={{ width: right, height: H, transform: `scale(${scale})` }}>
        {g && (
          <>
            <div className="absolute inset-x-0 top-0 h-[72%] bg-gradient-to-b from-black/55 via-black/25 to-transparent" />
            <GraphicView g={g} />
          </>
        )}
        {/* テロップ領域の目安（下部 1/3） */}
        <div className="absolute inset-x-[88px] bottom-[110px] h-[200px] rounded-xl border-2 border-dashed border-white/10" />
      </div>
      <span className="absolute bottom-1.5 right-2 font-mono text-[9.5px] tracking-[0.16em] text-faint">PREVIEW ・ 点線 = テロップ領域</span>
    </div>
  )
}

// ───────────────────────── rundowns ─────────────────────────

function RundownManager({ lib, update }: { lib: ReturnType<typeof useDirectorLibrary>['lib']; update: Update }) {
  const { state, fire, mode } = useSwitcher()
  const rundowns = lib?.rundowns ?? []
  const [selId, setSelId] = useState<string | null>(null)
  const sel = rundowns.find((r) => r.id === selId) ?? rundowns[0] ?? null

  const patch = (id: string, fn: (r: Rundown) => Rundown | null) =>
    update((d) => ({ ...d, rundowns: d.rundowns.map((r) => (r.id === id ? fn(r) : r)).filter((r): r is Rundown => r !== null) }))
  const patchItem = (itemId: string, fn: (it: RundownItem) => RundownItem) =>
    sel && patch(sel.id, (r) => ({ ...r, items: r.items.map((it) => (it.id === itemId ? fn(it) : it)) }))

  const create = async () => {
    const name = prompt('シーンリストの名前', `EP001 ・ 収録 ${rundowns.length + 1}`)
    if (!name?.trim()) return
    const id = newId('rd')
    if (await update((d) => ({ ...d, rundowns: [...d.rundowns, { id, name: name.trim(), items: [] }] }))) setSelId(id)
  }
  const rename = () => {
    if (!sel) return
    const name = prompt('新しい名前', sel.name)
    if (name?.trim()) void patch(sel.id, (r) => ({ ...r, name: name.trim() }))
  }
  const removeList = () => {
    if (!sel || !confirm(`シーンリスト「${sel.name}」（${sel.items.length} 項目）を削除しますか？（元に戻せません）`)) return
    void patch(sel.id, () => null)
    setSelId(null)
  }
  const duplicateList = async () => {
    if (!sel) return
    const id = newId('rd')
    const copy: Rundown = { id, name: `${sel.name} のコピー`.slice(0, 60), items: sel.items.map((it) => ({ ...it, id: newId('item') })) }
    if (await update((d) => ({ ...d, rundowns: [...d.rundowns, copy] }))) setSelId(id)
  }
  const addCurrent = () =>
    sel &&
    void patch(sel.id, (r) => ({
      ...r,
      items: [...r.items, { id: newId('item'), label: state.program.overlay.title || state.program.scene.subject, command: state.program, graphic: state.graphic }],
    }))
  const move = (i: number, d: -1 | 1) =>
    sel &&
    void patch(sel.id, (r) => {
      const items = [...r.items]
      const j = i + d
      if (j < 0 || j >= items.length) return r
      ;[items[i], items[j]] = [items[j], items[i]]
      return { ...r, items }
    })

  return (
    <Panel
      title="SCENE LISTS ・ シーンリスト"
      right={
        <Button className="px-2.5 py-1 text-[12px]" disabled={!lib} onClick={() => void create()}>
          ＋ 新規リスト
        </Button>
      }
    >
      {!lib ? (
        <p className="text-[12.5px] text-faint">読み込み中…</p>
      ) : rundowns.length === 0 ? (
        <p className="rounded-lg border border-dashed border-line px-4 py-6 text-center text-[12.5px] leading-relaxed text-faint">
          収録用のシーンリストを作ると、STUDIO 画面のシーン欄から 1〜0 キーで呼び出せます。
          <br />
          映像を出した状態で「現在の映像を追加」すると、そのまま登録されます（図解も一緒に保存）。
        </p>
      ) : (
        <>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            {rundowns.map((r) => (
              <button
                key={r.id}
                onClick={() => setSelId(r.id)}
                className={cx('rounded-md border px-2.5 py-1 text-[12px]', r.id === sel?.id ? 'border-accent/50 bg-accent/10 text-accent' : 'border-line text-faint hover:text-mute')}
              >
                {r.name}
                <span className="ml-1.5 font-mono text-[10px] opacity-60">{r.items.length} 項目</span>
              </button>
            ))}
          </div>
          {sel && (
            <>
              <div className="mb-3 flex flex-wrap gap-2">
                <Button variant="primary" className="py-1.5 text-[12px]" onClick={addCurrent}>
                  現在の映像を追加
                </Button>
                <Button className="py-1.5 text-[12px]" onClick={rename}>
                  名前を変更
                </Button>
                <Button className="py-1.5 text-[12px]" onClick={() => void duplicateList()}>
                  リストを複製
                </Button>
                <Button className="ml-auto py-1.5 text-[12px] hover:border-live/50 hover:text-live" onClick={removeList}>
                  リストを削除
                </Button>
              </div>
              {sel.items.length === 0 && <p className="py-4 text-center text-[12.5px] text-faint">まだ項目がありません。</p>}
              <ol className="space-y-1.5">
                {sel.items.map((it, i) => (
                  <RundownRow
                    key={it.id}
                    index={i}
                    item={it}
                    count={sel.items.length}
                    fireLabel={mode === 'CUE' ? 'CUE' : 'ON AIR'}
                    onFire={() => fire(it)}
                    onMove={(d) => move(i, d)}
                    onRename={(label) => void patchItem(it.id, (x) => ({ ...x, label }))}
                    onNote={(note) => void patchItem(it.id, (x) => ({ ...x, note: note || undefined }))}
                    onGraphic={(g) => void patchItem(it.id, (x) => ({ ...x, graphic: g }))}
                    currentGraphic={state.graphic}
                    onDuplicate={() =>
                      void patch(sel.id, (r) => {
                        const items = [...r.items]
                        items.splice(i + 1, 0, { ...it, id: newId('item'), label: `${it.label} 2`.slice(0, 60) })
                        return { ...r, items }
                      })
                    }
                    onDelete={() => {
                      if (confirm(`「${it.label}」をリストから削除しますか？`)) void patch(sel.id, (r) => ({ ...r, items: r.items.filter((x) => x.id !== it.id) }))
                    }}
                  />
                ))}
              </ol>
            </>
          )}
        </>
      )}
    </Panel>
  )
}

function RundownRow(p: {
  index: number
  item: RundownItem
  count: number
  fireLabel: string
  currentGraphic: GraphicSpec | null
  onFire: () => void
  onMove: (d: -1 | 1) => void
  onRename: (label: string) => void
  onNote: (note: string) => void
  onGraphic: (g: GraphicSpec | null | undefined) => void
  onDuplicate: () => void
  onDelete: () => void
}) {
  const { item: it } = p
  const [open, setOpen] = useState(false)
  const g = it.graphic
  return (
    <li className="rounded-lg border border-line bg-deep/60">
      <div className="flex items-center gap-2 px-3 py-2">
        <span className="w-5 text-right font-mono text-[11px] text-faint">{p.index + 1}</span>
        <div className="flex flex-col">
          <button disabled={p.index === 0} onClick={() => p.onMove(-1)} className="text-[10px] leading-none text-faint hover:text-ink disabled:opacity-25" aria-label="上へ">
            ▲
          </button>
          <button disabled={p.index === p.count - 1} onClick={() => p.onMove(1)} className="text-[10px] leading-none text-faint hover:text-ink disabled:opacity-25" aria-label="下へ">
            ▼
          </button>
        </div>
        <button className="min-w-0 flex-1 text-left" onClick={() => setOpen(!open)}>
          <div className="truncate text-[13.5px]">{it.label}</div>
          <div className="truncate text-[11px] text-faint">
            {it.command.scene.mode} ・ {it.command.scene.subject}
            {it.command.scene.asset_id && ' ・ 素材'}
            {g ? ` ・ 図解: ${g.title || GRAPHIC_KIND_LABEL[g.kind]}` : g === null ? ' ・ 図解を消す' : ''}
          </div>
        </button>
        <Button variant="primary" className="px-2.5 py-1 text-[11.5px]" onClick={p.onFire}>
          {p.fireLabel}
        </Button>
      </div>
      {open && (
        <div className="space-y-2.5 border-t border-line/70 px-3 py-3">
          <Field label="名前">
            <input className={inputCls} defaultValue={it.label} maxLength={60} onBlur={(e) => e.target.value.trim() && e.target.value !== it.label && p.onRename(e.target.value.trim())} />
          </Field>
          <Field label="進行メモ（出力には表示されません）">
            <input className={inputCls} defaultValue={it.note ?? ''} maxLength={300} onBlur={(e) => e.target.value !== (it.note ?? '') && p.onNote(e.target.value.trim())} />
          </Field>
          <div className="flex flex-wrap items-center gap-2 text-[12px]">
            <span className="text-faint">図解:</span>
            <Seg active={g === undefined} onClick={() => p.onGraphic(undefined)}>
              そのまま
            </Seg>
            <Seg active={g === null} onClick={() => p.onGraphic(null)}>
              消す
            </Seg>
            <Seg active={!!g} disabled={!p.currentGraphic} onClick={() => p.currentGraphic && p.onGraphic(p.currentGraphic)}>
              表示中の図解を付ける
            </Seg>
          </div>
          <div className="flex gap-2 pt-1">
            <Button className="py-1 text-[12px]" onClick={p.onDuplicate}>
              複製
            </Button>
            <Button className="py-1 text-[12px] hover:border-live/50 hover:text-live" onClick={p.onDelete}>
              削除
            </Button>
          </div>
        </div>
      )}
    </li>
  )
}

function Seg({ active, disabled, onClick, children }: { active: boolean; disabled?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      disabled={disabled}
      onClick={onClick}
      className={cx('rounded-md border px-2 py-0.5 disabled:opacity-35', active ? 'border-accent/50 text-accent' : 'border-line text-faint hover:text-mute')}
    >
      {children}
    </button>
  )
}

// ───────────────────────── proposal test ─────────────────────────

const SAMPLE_PROPOSAL = JSON.stringify(
  {
    scene: { category: 'LIFE', mode: 'SCIENCE', subject: 'DNA', transition: 'CROSSFADE', duration: 15 },
    overlay: { title: '生命の設計図', subtitle: 'DNA の二重らせん', visible: true, knowledge: 'VERIFIED' },
    visual: { camera: 'ORBIT', particles: true, lighting: 'NEBULA_BLUE' },
    source_required: false,
  },
  null,
  2,
)

function ProposalTest() {
  const { director, directorCall, state } = useSwitcher()
  const [json, setJson] = useState(SAMPLE_PROPOSAL)
  const [gText, setGText] = useState('')
  const [reason, setReason] = useState('会話で「生命の始まり」が話題になったため（テスト）')
  const cmd = useMemo(() => parseSceneCommand(json), [json])
  const g = useMemo(() => (gText.trim() ? parseGraphicText(gText) : null), [gText])
  const usable = !!director && director.mode !== 'MANUAL'
  const ok = cmd.ok && (!g || g.ok)
  return (
    <Panel title="PROPOSAL TEST ・ 提案テスト">
      <p className="mb-3 text-[12px] leading-relaxed text-faint">
        ASSIST / AUTO の動作確認用に、手動で「提案」を送ります。STUDIO の「CONVERSATION ・ API 解析」では Claude API が会話を解析して同じ形の提案を送ります（API 経由の解析は、公式画面での実際の対話とは別系統です）。
      </p>
      <div className="grid gap-3 lg:grid-cols-2">
        <Field label="映像（SceneCommand JSON）">
          <textarea spellCheck={false} value={json} onChange={(e) => setJson(e.target.value)} className={cx(inputCls, 'h-[200px] resize-y font-mono text-[12px]')} />
        </Field>
        <div className="space-y-3">
          <Field label="図解（任意・図解エディタと同じ書式）">
            <textarea spellCheck={false} value={gText} onChange={(e) => setGText(e.target.value)} placeholder={'キーワード: 生命\n- DNA\n- 自己複製'} className={cx(inputCls, 'h-[104px] resize-y font-mono text-[12px]')} />
          </Field>
          <Field label="提案理由">
            <input className={inputCls} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} />
          </Field>
        </div>
      </div>
      {(!cmd.ok || (g && !g.ok)) && <p className="mt-2 font-mono text-[11.5px] text-live">{!cmd.ok ? cmd.errors[0] : g && !g.ok ? g.errors[0] : ''}</p>}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button
          variant="primary"
          disabled={!ok || !usable}
          onClick={() => cmd.ok && directorCall({ action: 'propose', origin: 'test', reason, command: cmd.value, ...(g?.ok ? { graphic: g.value } : {}) })}
        >
          提案を送る
        </Button>
        <Button onClick={() => setJson(JSON.stringify(state.program, null, 2))}>現在の映像を読み込む</Button>
        <span className="text-[11.5px] text-faint">
          {!director ? 'リレー未接続（提案キューはリレーで動作）' : director.mode === 'MANUAL' ? 'MANUAL では提案を受け付けません（ASSIST / AUTO に切り替え）' : `現在: ${director.mode}`}
        </span>
      </div>
    </Panel>
  )
}

// ───────────────────────── JSON console ─────────────────────────

function JsonConsole() {
  const { state, take } = useSwitcher()
  const [text, setText] = useState(() => JSON.stringify(state.program, null, 2))
  const result = useMemo(() => parseSceneCommand(text), [text])
  return (
    <Panel
      title="SCENE COMMAND ・ JSON"
      right={
        <span className={cx('font-mono text-[11px]', result.ok ? 'text-ok' : 'text-live')}>
          {result.ok ? (result.warnings.length ? `VALID ・ 警告 ${result.warnings.length}` : 'VALID') : 'INVALID'}
        </span>
      }
    >
      <textarea
        spellCheck={false}
        value={text}
        onChange={(e) => setText(e.target.value)}
        className="h-[300px] w-full resize-y rounded-lg border border-line bg-void p-3 font-mono text-[12px] leading-relaxed text-mute focus:border-accent/60 focus:outline-none"
      />
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button variant="primary" disabled={!result.ok} onClick={() => result.ok && take(result.value)}>
          ON AIR（TAKE）
        </Button>
        <Button onClick={() => setText(JSON.stringify(state.program, null, 2))}>現在の映像</Button>
        {result.ok && <Button onClick={() => setText(JSON.stringify(result.value, null, 2))}>整形</Button>}
      </div>
      {(!result.ok || result.warnings.length > 0) && (
        <ul className="mt-3 space-y-1 rounded-lg border border-line bg-void/60 p-3 font-mono text-[11.5px]">
          {(result.ok ? result.warnings : result.errors).map((m) => (
            <li key={m} className={result.ok ? 'text-warn' : 'text-live'}>
              {m}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  )
}
