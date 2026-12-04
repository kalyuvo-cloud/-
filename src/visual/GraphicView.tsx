import { useEffect, useRef, useState } from 'react'
import gsap from 'gsap'
import { GRAPHIC_KIND_LABEL, graphicKey, TIMELINE_SCALE_NOTE, type GraphicItem, type GraphicSpec } from '../../shared/graphics.ts'
import { KNOWLEDGE_LABEL_JA, type KnowledgeClass } from '../../shared/scene.ts'
import { KNOWLEDGE_TONE } from './knowledge.ts'

/**
 * 図解レイヤー（キーワード / 年表 / フロー / 比較）。
 * 出力ステージの設計座標（1114×1080）で描画する。px がそのまま 1080p 上の仕様値（§5-4）。
 * 配置は画面上部〜中央（y 96〜700）。下部 1/3 のテロップ領域と重ならない。
 * 各項目に §11 の情報分類を小さく併記し、事実と解釈の区別を常に見える状態にする。
 */

function KTag({ k, size = 15 }: { k?: KnowledgeClass; size?: number }) {
  if (!k) return null
  return (
    <span className="inline-flex items-center gap-2 whitespace-nowrap" style={{ fontSize: size, color: KNOWLEDGE_TONE[k] }}>
      <span className="inline-block rounded-full" style={{ width: 7, height: 7, background: KNOWLEDGE_TONE[k] }} />
      {KNOWLEDGE_LABEL_JA[k]}
    </span>
  )
}

const shadow = '[text-shadow:0_2px_18px_rgba(0,0,0,0.75)]'

export function GraphicView({ g }: { g: GraphicSpec }) {
  return (
    <div className="absolute inset-x-[88px] top-[96px]">
      <div data-g className="mb-7 flex items-center gap-5">
        <span className="font-mono text-[14px] tracking-[0.3em] text-gold/90">{GRAPHIC_KIND_LABEL[g.kind]}</span>
        <span className="h-px w-16 bg-gradient-to-r from-gold/70 to-transparent" />
        {g.knowledge && (
          <span className="rounded-full border border-white/15 bg-black/30 px-3.5 py-1">
            <KTag k={g.knowledge} size={15} />
          </span>
        )}
      </div>
      {g.title && (
        <h2 data-g className={`mb-9 font-serif text-[40px] font-semibold leading-[1.3] tracking-[0.04em] text-white ${shadow}`}>
          {g.title}
        </h2>
      )}
      {g.kind === 'KEYWORDS' && <Keywords items={g.items} />}
      {g.kind === 'TIMELINE' && <Timeline items={g.items} />}
      {g.kind === 'FLOW' && <Flow items={g.items} />}
      {g.kind === 'COMPARE' && <Compare g={g} />}
      {(g.source || g.kind === 'TIMELINE') && (
        <div data-g className={`mt-8 space-y-1 text-[15px] leading-relaxed text-white/55 ${shadow}`}>
          {g.kind === 'TIMELINE' && <p>{TIMELINE_SCALE_NOTE}</p>}
          {g.source && <p>出典: {g.source}</p>}
        </div>
      )}
    </div>
  )
}

function Keywords({ items }: { items: GraphicItem[] }) {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-4">
      {items.map((it, i) => (
        <div key={i} data-g className="rounded-2xl border border-white/14 bg-[#05070d]/55 px-6 py-3.5 backdrop-blur-[6px]">
          <div className="text-[30px] font-medium leading-snug tracking-[0.03em] text-white">{it.text}</div>
          {(it.knowledge || it.detail) && (
            <div className="mt-1.5 flex items-center gap-3 text-[15px] text-white/60">
              <KTag k={it.knowledge} />
              {it.detail && <span>{it.detail}</span>}
            </div>
          )}
        </div>
      ))}
    </div>
  )
}

function Timeline({ items }: { items: GraphicItem[] }) {
  const n = items.length
  return (
    <div className="relative pt-2">
      <div data-g className="absolute left-0 right-0 top-[38px] h-px bg-gradient-to-r from-white/10 via-white/45 to-white/10" />
      <div className="grid" style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}>
        {items.map((it, i) => (
          <div key={i} data-g className="relative pr-4">
            <div className={`font-mono text-[18px] leading-none tracking-[0.02em] text-gold ${shadow}`}>{it.text}</div>
            <div className="mt-[11px] h-[13px] w-[13px] rounded-full border-2 border-gold bg-[#0a0d14]" />
            {it.detail && <div className={`mt-4 text-[22px] leading-[1.45] text-white ${shadow}`}>{it.detail}</div>}
            {it.knowledge && (
              <div className="mt-2">
                <KTag k={it.knowledge} />
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}

function Flow({ items }: { items: GraphicItem[] }) {
  // 段階名・補足・分類を列で揃える（subgrid）
  return (
    <ol className="relative grid grid-cols-[auto_minmax(0,1fr)_auto] gap-x-6">
      <div data-g className="absolute bottom-[26px] left-[11px] top-[26px] w-px bg-gradient-to-b from-gold/60 via-white/30 to-white/10" />
      {items.map((it, i) => (
        <li key={i} data-g className="relative col-span-3 grid grid-cols-subgrid items-baseline pb-[18px] last:pb-0">
          <span className={`relative pl-[44px] text-[30px] font-medium leading-[1.35] text-white ${shadow}`}>
            <span className="absolute left-[4px] top-[14px] h-[15px] w-[15px] rounded-full border-2 border-gold bg-[#0a0d14]" />
            {it.text}
          </span>
          <span className={`min-w-0 text-[19px] leading-[1.5] text-white/70 ${shadow}`}>{it.detail}</span>
          <span className="justify-self-end">
            <KTag k={it.knowledge} />
          </span>
        </li>
      ))}
    </ol>
  )
}

function Compare({ g }: { g: GraphicSpec }) {
  return (
    <div className="grid gap-5" style={{ gridTemplateColumns: `repeat(${g.columns.length}, minmax(0, 1fr))` }}>
      {g.columns.map((c, i) => (
        <div key={i} data-g className="rounded-2xl border border-white/14 bg-[#05070d]/55 px-6 pb-6 pt-5 backdrop-blur-[6px]">
          <div className="text-[28px] font-medium tracking-[0.04em] text-white">{c.heading}</div>
          <div className="mt-1.5 min-h-[22px]">
            <KTag k={c.knowledge} />
          </div>
          <div className="my-4 h-px bg-white/12" />
          <ul className="space-y-3">
            {c.rows.map((r, j) => (
              <li key={j} className="flex gap-3 text-[20px] leading-[1.5] text-white/85">
                <span className="mt-[13px] h-[5px] w-[5px] shrink-0 rounded-full bg-white/50" />
                {r}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  )
}

/**
 * 出力用: 図解の入れ替えをアニメーションする。
 * 変更時は旧図解をフェードアウトしてから新図解を項目ごとに順に表示する。
 */
export function GraphicLayer({ graphic }: { graphic: GraphicSpec | null }) {
  const ref = useRef<HTMLDivElement>(null)
  const [shown, setShown] = useState<GraphicSpec | null>(graphic)
  const shownKey = graphicKey(shown)
  const wantKey = graphicKey(graphic)
  const first = useRef(true)

  useEffect(() => {
    const el = ref.current!
    if (first.current) {
      first.current = false
      gsap.set(el, { opacity: 1 })
      return
    }
    if (wantKey === shownKey) return
    gsap.killTweensOf(el)
    // 何も表示していなければ待たずに差し替える
    gsap.to(el, { opacity: 0, duration: shown ? 0.45 : 0, ease: 'power2.in', onComplete: () => setShown(graphic) })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantKey])

  useEffect(() => {
    const el = ref.current!
    if (!shown) return
    const parts = el.querySelectorAll('[data-g]')
    gsap.set(el, { opacity: 1 })
    gsap.fromTo(
      parts,
      { y: 14, opacity: 0, filter: 'blur(5px)' },
      { y: 0, opacity: 1, filter: 'blur(0px)', duration: 0.9, stagger: 0.08, ease: 'power3.out' },
    )
  }, [shownKey, shown])

  return (
    <div ref={ref} className="pointer-events-none absolute inset-0">
      {shown && (
        <>
          {/* 図解の可読性のための上部の暗がり（背景映像を潰さない程度） */}
          <div className="absolute inset-x-0 top-0 h-[72%] bg-gradient-to-b from-black/55 via-black/25 to-transparent" />
          <GraphicView g={shown} />
        </>
      )}
    </div>
  )
}
