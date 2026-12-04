import gsap from 'gsap'
import { assetFileUrl, type Asset } from '../../shared/assets.ts'
import type { Camera } from '../../shared/scene.ts'

/**
 * AssetLayer — 素材（画像・動画）をプロシージャル背景の上に表示するレイヤー
 *
 *  - 2 枚のスロットで、読み込み完了してから切り替える（読み込み途中の黒フレームを出さない）
 *  - カメラ指定に応じたゆっくりした動き（Ken Burns）
 *  - 読み込み失敗・再生エラーは onError で報告し、背景だけの表示に戻る（§16）
 */
export interface Prepared {
  info: Asset
  el: HTMLImageElement | HTMLVideoElement
}

const LOAD_TIMEOUT = 10000

export class AssetLayer {
  private host: HTMLElement
  private current: Prepared | null = null
  private onError: (msg: string) => void

  constructor(host: HTMLElement, onError: (msg: string) => void) {
    this.host = host
    this.onError = onError
  }

  get info() {
    return this.current?.info ?? null
  }

  /** 全面を不透明に覆っているか（背景の描画を止めてよいか） */
  isOpaque() {
    const c = this.current
    if (!c) return false
    return c.info.kind === 'video' || ['jpg', 'jpeg'].includes(c.info.format)
  }

  /** 要素を作って読み込みを待つ。失敗時は例外 */
  prepare(info: Asset): Promise<Prepared> {
    return new Promise((resolve, reject) => {
      const url = assetFileUrl(info.id)
      let el: HTMLImageElement | HTMLVideoElement
      const timer = setTimeout(() => fail('読み込みがタイムアウトしました'), LOAD_TIMEOUT)
      const done = () => {
        clearTimeout(timer)
        resolve({ info, el })
      }
      const fail = (why: string) => {
        clearTimeout(timer)
        el.removeAttribute('src')
        reject(new Error(`素材「${info.title || info.filename}」を表示できません: ${why}`))
      }
      if (info.kind === 'video') {
        const v = document.createElement('video')
        el = v
        v.muted = true
        v.loop = true
        v.playsInline = true
        v.preload = 'auto'
        v.oncanplay = () => {
          v.oncanplay = null
          done()
        }
        v.onerror = () => fail('動画ファイルが破損しているか、形式に対応していません（H.264 の MP4 を推奨）')
        v.src = url
      } else {
        const img = new Image()
        el = img
        img.decoding = 'async'
        img.onload = () => {
          img.decode().then(done, done)
        }
        img.onerror = () => fail('画像ファイルが見つからないか、破損しています')
        img.src = url
      }
      el.className = 'absolute inset-0 h-full w-full object-cover will-change-transform'
      el.style.opacity = '0'
    })
  }

  /**
   * 素材を切り替える。p=null で素材を外す。
   * mode: instant（ヴェールの裏で即時） / crossfade / zoom
   */
  show(p: Prepared | null, mode: 'instant' | 'crossfade' | 'zoom', camera: Camera, duration: number) {
    const prev = this.current
    this.current = p
    if (prev) {
      gsap.killTweensOf(prev.el)
      const remove = () => {
        if (prev.el instanceof HTMLVideoElement) {
          prev.el.pause()
          prev.el.removeAttribute('src')
          prev.el.load()
        }
        prev.el.remove()
      }
      if (mode === 'instant') remove()
      else gsap.to(prev.el, { opacity: 0, duration: 1.6, ease: 'power1.inOut', onComplete: remove })
    }
    if (!p) return
    const el = p.el
    if (el instanceof HTMLVideoElement) {
      el.onerror = () => {
        this.onError(`動画「${p.info.title || p.info.filename}」の再生中にエラーが発生しました`)
        if (this.current === p) this.show(null, 'crossfade', camera, duration)
      }
      void el.play().catch(() => {})
    }
    this.host.appendChild(el)
    if (mode === 'instant') gsap.set(el, { opacity: 1 })
    else if (mode === 'zoom') gsap.fromTo(el, { opacity: 0, scale: 1.18 }, { opacity: 1, scale: 1, duration: 1.4, ease: 'power2.out' })
    else gsap.to(el, { opacity: 1, duration: 1.6, ease: 'power1.inOut' })
    this.motion(camera, duration, mode === 'zoom' ? 1.4 : 0)
  }

  /** カメラ指定に応じた Ken Burns。素材は同じでカメラだけ変わった場合にも呼ぶ */
  motion(camera: Camera, duration: number, delay = 0) {
    const c = this.current
    if (!c) return
    const el = c.el
    gsap.killTweensOf(el, 'scale,xPercent,yPercent')
    const len = Math.max(24, duration * 3)
    const ease = 'sine.inOut'
    switch (camera) {
      case 'STATIC':
        gsap.to(el, { scale: 1, xPercent: 0, yPercent: 0, duration: 1.2, delay, ease })
        break
      case 'SLOW_ZOOM_IN':
        gsap.fromTo(el, { scale: 1 }, { scale: 1.14, xPercent: 0, yPercent: 0, duration: len, delay, ease: 'none' })
        break
      case 'SLOW_ZOOM_OUT':
        gsap.fromTo(el, { scale: 1.14 }, { scale: 1, xPercent: 0, yPercent: 0, duration: len, delay, ease: 'none' })
        break
      case 'PAN_LEFT':
        gsap.fromTo(el, { scale: 1.1, xPercent: 3 }, { xPercent: -3, duration: len, delay, ease: 'none' })
        break
      case 'PAN_RIGHT':
        gsap.fromTo(el, { scale: 1.1, xPercent: -3 }, { xPercent: 3, duration: len, delay, ease: 'none' })
        break
      case 'ORBIT':
      case 'DRIFT':
      default:
        gsap.set(el, { scale: 1.07 })
        gsap.to(el, { xPercent: 1.8, yPercent: -1.2, duration: len / 2, delay, ease, yoyo: true, repeat: -1 })
    }
  }

  dispose() {
    if (this.current) this.show(null, 'instant', 'STATIC', 0)
  }
}
