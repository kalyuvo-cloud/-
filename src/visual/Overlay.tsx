import { useEffect, useRef, useState } from 'react'
import gsap from 'gsap'
import { KNOWLEDGE_LABEL_JA, type OverlaySpec } from '../../shared/scene.ts'

/**
 * タイトル / サブタイトル / 情報分類バッジ。
 * 文字サイズは 1080p 基準（§5-4）: 見出し 40→ここでは作品タイトルとして 56、補足 20〜24。
 * 内容が変わるときは旧テキストをフェードアウトしてから新テキストを出す。
 */
export function Overlay({ overlay }: { overlay: OverlaySpec }) {
  const ref = useRef<HTMLDivElement>(null)
  const [shown, setShown] = useState<OverlaySpec>(overlay)
  const first = useRef(true)

  useEffect(() => {
    const el = ref.current!
    const lines = el.querySelectorAll('[data-line]')
    if (first.current) {
      first.current = false
      gsap.set(el, { opacity: overlay.visible ? 1 : 0 })
      return
    }
    const sameText =
      overlay.title === shown.title && overlay.subtitle === shown.subtitle && overlay.knowledge === shown.knowledge
    gsap.killTweensOf([el, ...lines])
    if (sameText) {
      gsap.to(el, { opacity: overlay.visible ? 1 : 0, duration: 0.9, ease: 'power2.inOut' })
      if (overlay.visible) {
        gsap.fromTo(lines, { y: 14, opacity: 0 }, { y: 0, opacity: 1, duration: 1.1, stagger: 0.12, ease: 'power3.out' })
      }
      return
    }
    gsap.to(el, {
      opacity: 0,
      duration: 0.5,
      ease: 'power2.in',
      onComplete: () => setShown(overlay),
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [overlay.title, overlay.subtitle, overlay.knowledge, overlay.visible])

  // after text swap
  useEffect(() => {
    if (first.current) return
    const el = ref.current!
    if (!shown.visible) return
    const lines = el.querySelectorAll('[data-line]')
    gsap.set(el, { opacity: 1 })
    gsap.fromTo(lines, { y: 16, opacity: 0, filter: 'blur(6px)' }, { y: 0, opacity: 1, filter: 'blur(0px)', duration: 1.2, stagger: 0.14, ease: 'power3.out' })
  }, [shown])

  const hasText = shown.title || shown.subtitle
  return (
    <div ref={ref} className="pointer-events-none absolute inset-x-0 bottom-0 px-[88px] pb-[110px]">
      {hasText && (
        <div className="relative">
          <div data-line className="mb-6 h-px w-24 bg-gradient-to-r from-[#d6b978] to-transparent" />
          {shown.knowledge && (
            <div data-line className="mb-5 inline-flex items-center gap-3 rounded-full border border-[#d6b978]/40 bg-black/25 px-4 py-1.5 backdrop-blur-sm">
              <span className="font-mono text-[15px] tracking-[0.2em] text-[#d6b978]">{shown.knowledge}</span>
              <span className="text-[18px] text-white/80">{KNOWLEDGE_LABEL_JA[shown.knowledge]}</span>
            </div>
          )}
          {shown.title && (
            <h1
              data-line
              className="font-serif text-[56px] font-semibold leading-[1.25] tracking-[0.04em] text-white [text-shadow:0_2px_30px_rgba(0,0,0,0.6)]"
            >
              {shown.title}
            </h1>
          )}
          {shown.subtitle && (
            <p data-line className="mt-4 text-[26px] tracking-[0.08em] text-[#a8b0c0] [text-shadow:0_2px_20px_rgba(0,0,0,0.7)]">
              {shown.subtitle}
            </p>
          )}
        </div>
      )}
    </div>
  )
}
