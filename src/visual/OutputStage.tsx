import { useEffect, useRef } from 'react'
import gsap from 'gsap'
import type { StudioState } from '../../shared/protocol.ts'
import type { SceneCommand } from '../../shared/scene.ts'
import { CosmosEngine } from './CosmosEngine.ts'
import { lookFor } from './looks.ts'
import { Overlay } from './Overlay.tsx'

// 負荷で一瞬フレームが落ちても演出の時間軸を実時間に保つ（GSAP 既定はラグ時に時間を引き延ばす）
gsap.ticker.lagSmoothing(0)

interface Props {
  state: StudioState
  /** 設計サイズ（1920×1080 出力の右側 = 1114×1080）。文字サイズはこの座標系で仕様通りになる */
  width: number
  height: number
  /** 「CG表現」ラベル（§11: 生成映像を実写観測と誤認させない） */
  showCgLabel?: boolean
}

function sceneKey(c: SceneCommand) {
  return JSON.stringify([c.scene.category, c.scene.mode, c.scene.subject, c.visual])
}

/**
 * ORIGIN VISUAL の出力ステージ。
 * 固定の設計サイズで描画し、親要素に合わせて等倍率で拡縮する（OBS では 1:1）。
 */
export function OutputStage({ state, width, height, showCgLabel = true }: Props) {
  const outerRef = useRef<HTMLDivElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const glRef = useRef<HTMLDivElement>(null)
  const veilRef = useRef<HTMLDivElement>(null)
  const engineRef = useRef<CosmosEngine | null>(null)
  const lastKey = useRef<string>('')
  const lastRev = useRef<number>(-1)

  // fit-to-parent scaling
  useEffect(() => {
    const outer = outerRef.current!
    const stage = stageRef.current!
    const fit = () => {
      const s = Math.min(outer.clientWidth / width, outer.clientHeight / height)
      stage.style.transform = `translate(-50%, -50%) scale(${s})`
    }
    const ro = new ResizeObserver(fit)
    ro.observe(outer)
    fit()
    return () => ro.disconnect()
  }, [width, height])

  // engine lifecycle
  useEffect(() => {
    let engine: CosmosEngine | null = null
    try {
      engine = new CosmosEngine(glRef.current!, lookFor(state.program))
      engine.setCamera(state.program.visual.camera, true)
      engineRef.current = engine
      lastKey.current = sceneKey(state.program)
      lastRev.current = state.revision
    } catch (e) {
      // WebGL が使えない環境でも落とさない（背景色だけ表示）
      console.error('[visual] WebGL 初期化失敗', e)
    }
    return () => {
      engine?.dispose()
      engineRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // program changes → transition
  useEffect(() => {
    const engine = engineRef.current
    if (!engine || state.revision === lastRev.current) return
    lastRev.current = state.revision
    const cmd = state.program
    const key = sceneKey(cmd)
    if (key === lastKey.current) return // overlay のみの変更
    lastKey.current = key

    const look = lookFor(cmd)
    const veil = veilRef.current!
    const gl = glRef.current!
    gsap.killTweensOf([veil, gl])

    switch (cmd.scene.transition) {
      case 'CUT':
        engine.setLook(look, Infinity)
        engine.setCamera(cmd.visual.camera, true)
        break
      case 'CROSSFADE':
        engine.setLook(look, 0.9)
        engine.setCamera(cmd.visual.camera)
        break
      case 'ZOOM':
        engine.kick(22)
        gsap
          .timeline()
          .to(veil, { opacity: 0.85, duration: 0.55, ease: 'power2.in' })
          .call(() => {
            engine.setLook(look, Infinity)
            engine.setCamera(cmd.visual.camera, true)
          })
          .to(veil, { opacity: 0, duration: 1.1, ease: 'power2.out' })
        break
      case 'BLUR':
        gsap
          .timeline()
          .to(gl, { filter: 'blur(18px)', duration: 0.6, ease: 'power2.in' })
          .call(() => {
            engine.setLook(look, 3)
            engine.setCamera(cmd.visual.camera, true)
          })
          .to(gl, { filter: 'blur(0px)', duration: 1.0, ease: 'power2.out' })
        break
      case 'FADE':
      default:
        gsap
          .timeline()
          .to(veil, { opacity: 1, duration: 0.7, ease: 'power2.inOut' })
          .call(() => {
            engine.setLook(look, Infinity)
            engine.setCamera(cmd.visual.camera, true)
          })
          .to(veil, { opacity: 0, duration: 1.2, ease: 'power2.inOut' })
    }
  }, [state.revision, state.program])

  return (
    <div ref={outerRef} className="relative h-full w-full overflow-hidden bg-[#04060c]">
      <div
        ref={stageRef}
        className="absolute left-1/2 top-1/2 origin-center overflow-hidden"
        style={{ width, height }}
      >
        <div ref={glRef} className="absolute inset-0" />
        <div ref={veilRef} className="pointer-events-none absolute inset-0 bg-black opacity-0" />
        <Overlay overlay={state.program.overlay} />
        {showCgLabel && (
          <div className="pointer-events-none absolute bottom-7 right-9 font-mono text-[14px] tracking-[0.25em] text-white/35">
            VISUALIZATION · CG表現
          </div>
        )}
      </div>
    </div>
  )
}
