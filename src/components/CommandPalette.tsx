import { useEffect, useMemo, useRef, useState } from 'react'
import { NATURE_LABEL, type Asset } from '../../shared/assets.ts'
import { GRAPHIC_KIND_LABEL, keywordGraphic, type GraphicSpec } from '../../shared/graphics.ts'
import { BUILTIN_GRAPHICS } from '../lib/graphicPresets.ts'
import { fetchLibrary } from '../lib/assetsApi.ts'
import { useDirectorLibrary } from '../lib/libraryApi.ts'
import { EPISODE_001_PRESETS, GENERAL_PRESETS } from '../lib/presets.ts'
import { useSwitcher, type Shot } from '../lib/switcher.ts'
import { cx } from './ui.tsx'

/**
 * クイック検索（Ctrl+K）— 会話の流れに合わせて、シーン・図解・素材をすぐ呼び出す。
 * 例:「DNA」→ DNA のシーン / 素材、「年表」→ 年表の図解、「重力 時間」→ キーワードとして即表示。
 * シーンと素材は DIRECT / CUE の設定に従う（CUE なら準備まで）。図解は即時表示。
 */
interface Entry {
  id: string
  group: string
  label: string
  hint: string
  haystack: string
  run: () => void
}

function hay(...parts: (string | undefined)[]) {
  return parts.filter(Boolean).join(' ').toLowerCase()
}

export function CommandPalette({ onClose }: { onClose: () => void }) {
  const { fire, setGraphic, setOverlay, state, mode, takeCue } = useSwitcher()
  const { lib } = useDirectorLibrary()
  const [assets, setAssets] = useState<Asset[]>([])
  const [q, setQ] = useState('')
  const [sel, setSel] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLUListElement>(null)

  useEffect(() => {
    inputRef.current?.focus()
    let alive = true
    fetchLibrary()
      .then((l) => alive && setAssets(l.assets))
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [])

  const entries = useMemo<Entry[]>(() => {
    const out: Entry[] = []
    const shot = (id: string, group: string, s: Shot, hint: string, extra = '') =>
      out.push({ id, group, label: s.label, hint, haystack: hay(s.label, hint, s.command.scene.subject, s.command.scene.mode, s.command.overlay.title, extra), run: () => fire(s) })
    for (const p of EPISODE_001_PRESETS) shot(`ep_${p.id}`, 'シーン', p, p.hint)
    for (const p of GENERAL_PRESETS) shot(`gen_${p.id}`, 'シーン', p, p.hint)
    for (const r of lib?.rundowns ?? []) {
      for (const it of r.items) shot(`rd_${it.id}`, `リスト: ${r.name}`, it, it.note ?? it.command.scene.subject, r.name)
    }
    const gfx = (id: string, g: GraphicSpec, label: string) =>
      out.push({
        id,
        group: '図解',
        label: g.title || label,
        hint: GRAPHIC_KIND_LABEL[g.kind],
        haystack: hay(g.title, label, GRAPHIC_KIND_LABEL[g.kind], g.kind, ...g.items.flatMap((i) => [i.text, i.detail]), ...g.columns.map((c) => c.heading)),
        run: () => setGraphic(g),
      })
    for (const b of BUILTIN_GRAPHICS) gfx(`g_${b.id}`, b.graphic, b.label)
    for (const g of lib?.graphics ?? []) gfx(`g_${g.id}`, g.graphic, g.graphic.title)
    for (const a of assets.filter((x) => x.kind !== 'audio')) {
      const issue = a.publishable ? '' : ' ・ 公開不可'
      out.push({
        id: `a_${a.id}`,
        group: '素材',
        label: a.title || a.filename,
        hint: `${a.category} ・ ${NATURE_LABEL[a.nature].ja}${issue}`,
        haystack: hay(a.title, a.filename, a.category, a.tags.join(' '), a.credit),
        run: () =>
          fire({ label: a.title || a.filename, command: { ...state.program, scene: { ...state.program.scene, asset_id: a.id, transition: 'CROSSFADE' } } }),
      })
    }
    return out
  }, [lib, assets, fire, setGraphic, state.program])

  const results = useMemo<Entry[]>(() => {
    const words = q.trim().toLowerCase().split(/[\s、,]+/).filter(Boolean)
    const actions: Entry[] = []
    if (words.length) {
      const raw = q.trim().split(/[\s、,]+/).filter(Boolean)
      actions.push({
        id: 'kw',
        group: '操作',
        label: `キーワードとして表示: ${raw.join(' ・ ')}`,
        hint: '図解（キーワード）を即時表示',
        haystack: '',
        run: () => setGraphic(keywordGraphic(raw)),
      })
    }
    const base: Entry[] = []
    if (mode === 'CUE' && state.cue)
      base.push({ id: 'take', group: '操作', label: `CUE を TAKE: ${state.cue.label}`, hint: 'ON AIR にする', haystack: hay('take cue'), run: takeCue })
    if (state.graphic) base.push({ id: 'gx', group: '操作', label: '図解を消す', hint: 'G', haystack: hay('図解 消す clear graphic'), run: () => setGraphic(null) })
    const ov = state.program.overlay
    if (ov.title || ov.subtitle)
      base.push({
        id: 'ov',
        group: '操作',
        label: ov.visible ? 'テロップを隠す' : 'テロップを表示',
        hint: 'H',
        haystack: hay('テロップ telop overlay'),
        run: () => setOverlay({ ...ov, visible: !ov.visible }),
      })
    const all = [...base, ...entries]
    const found = words.length ? all.filter((e) => words.every((w) => e.haystack.includes(w))) : all
    return [...found.slice(0, 40), ...actions]
  }, [q, entries, mode, state.cue, state.graphic, state.program.overlay, setGraphic, setOverlay, takeCue])

  const current = Math.min(sel, Math.max(0, results.length - 1))
  useEffect(() => {
    listRef.current?.querySelector(`[data-i="${current}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [current])

  const run = (e: Entry | undefined) => {
    if (!e) return
    e.run()
    onClose()
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center bg-black/50 pt-[12vh] backdrop-blur-[2px]" onMouseDown={onClose}>
      <div
        role="dialog"
        aria-label="クイック検索"
        className="w-[640px] max-w-[92vw] overflow-hidden rounded-xl border border-line bg-panel shadow-2xl"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b border-line px-4">
          <span className="font-mono text-[11px] tracking-[0.2em] text-faint">⌘K</span>
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => {
              setQ(e.target.value)
              setSel(0)
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault()
                setSel(Math.min(current + 1, results.length - 1))
              } else if (e.key === 'ArrowUp') {
                e.preventDefault()
                setSel(Math.max(current - 1, 0))
              } else if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                e.preventDefault()
                run(results[current])
              } else if (e.key === 'Escape') {
                onClose()
              }
            }}
            placeholder="シーン・図解・素材を検索（例: DNA、年表、銀河）"
            className="h-14 flex-1 bg-transparent text-[16px] text-ink placeholder:text-faint/70 focus:outline-none"
          />
          <span className={cx('rounded border px-1.5 py-0.5 font-mono text-[10px] tracking-[0.14em]', mode === 'CUE' ? 'border-accent/40 text-accent' : 'border-line text-faint')}>
            {mode === 'CUE' ? 'CUE' : 'DIRECT'}
          </span>
        </div>
        <ul ref={listRef} className="max-h-[52vh] overflow-y-auto py-1.5">
          {results.length === 0 && <li className="px-4 py-6 text-center text-[13px] text-faint">見つかりません</li>}
          {results.map((e, i) => (
            <li key={e.id} data-i={i}>
              <button
                onMouseMove={() => setSel(i)}
                onClick={() => run(e)}
                className={cx('flex w-full items-center gap-3 px-4 py-2.5 text-left', i === current ? 'bg-panel-2' : '')}
              >
                <span className="w-[86px] shrink-0 truncate font-mono text-[10px] tracking-[0.12em] text-faint">{e.group}</span>
                <span className="min-w-0 flex-1 truncate text-[14px]">{e.label}</span>
                <span className={cx('shrink-0 truncate text-[11.5px]', e.hint.includes('公開不可') ? 'text-warn' : 'text-faint')}>{e.hint}</span>
              </button>
            </li>
          ))}
        </ul>
        <div className="flex items-center gap-4 border-t border-line px-4 py-2 text-[11px] text-faint">
          <span>↑↓ 選択</span>
          <span>Enter 実行</span>
          <span>Esc 閉じる</span>
          <span className="ml-auto">シーン・素材は {mode === 'CUE' ? 'CUE に準備' : '即 ON AIR'} ・ 図解は即時表示</span>
        </div>
      </div>
    </div>
  )
}
