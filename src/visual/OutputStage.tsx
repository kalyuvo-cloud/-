import { useEffect, useRef, useState } from 'react'
import gsap from 'gsap'
import { ASSET_API, NATURE_LABEL, type Asset } from '../../shared/assets.ts'
import type { StudioState } from '../../shared/protocol.ts'
import type { SceneCommand } from '../../shared/scene.ts'
import { AssetLayer, type Prepared } from './AssetLayer.ts'
import { CosmosEngine } from './CosmosEngine.ts'
import { lookFor } from './looks.ts'
import { GraphicLayer } from './GraphicView.tsx'
import { Overlay } from './Overlay.tsx'

// 負荷で一瞬フレームが落ちても演出の時間軸を実時間に保つ（GSAP 既定はラグ時に時間を引き延ばす）
gsap.ticker.lagSmoothing(0)

interface Props {
  state: StudioState
  /** 設計サイズ（1920×1080 出力の右側 = 1114×1080）。文字サイズはこの座標系で仕様通りになる */
  width: number
  height: number
  /** 素材の性質ラベル（§11: 生成映像を実写観測と誤認させない） */
  showCgLabel?: boolean
  /** 素材の読み込み失敗などを操作パネルへ報告する */
  onReport?: (level: 'warn' | 'error', message: string) => void
}

function sceneKey(c: SceneCommand) {
  return JSON.stringify([c.scene.category, c.scene.mode, c.scene.subject, c.scene.asset_id ?? null, c.visual])
}

const infoCache = new Map<string, Asset>()
async function fetchAsset(id: string): Promise<Asset> {
  const cached = infoCache.get(id)
  if (cached) return cached
  const r = await fetch(`${ASSET_API}/${id}`)
  if (!r.ok) throw new Error(r.status === 404 ? `素材が見つかりません（ID ${id}）` : `素材情報を取得できません（HTTP ${r.status}）`)
  const a = (await r.json()) as Asset
  infoCache.set(id, a)
  return a
}

/**
 * ORIGIN VISUAL の出力ステージ。
 * 固定の設計サイズで描画し、親要素に合わせて等倍率で拡縮する（OBS では 1:1）。
 */
export function OutputStage({ state, width, height, showCgLabel = true, onReport }: Props) {
  const outerRef = useRef<HTMLDivElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const glRef = useRef<HTMLDivElement>(null)
  const assetRef = useRef<HTMLDivElement>(null)
  const scrimRef = useRef<HTMLDivElement>(null)
  const veilRef = useRef<HTMLDivElement>(null)
  const engineRef = useRef<CosmosEngine | null>(null)
  const layerRef = useRef<AssetLayer | null>(null)
  const lastKey = useRef<string>('')
  const lastRev = useRef<number>(-1)
  const seq = useRef(0)
  const reportRef = useRef(onReport)
  useEffect(() => {
    reportRef.current = onReport
  }, [onReport])
  const [label, setLabel] = useState<{ en: string; ja: string; credit: string }>({ ...NATURE_LABEL.illustration, credit: '' })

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

  // engine + asset layer lifecycle
  useEffect(() => {
    let engine: CosmosEngine | null = null
    try {
      engine = new CosmosEngine(glRef.current!, lookFor(state.program))
      engine.setCamera(state.program.visual.camera, true)
      engineRef.current = engine
    } catch (e) {
      // WebGL が使えない環境でも落とさない（背景色だけ表示）
      console.error('[visual] WebGL 初期化失敗', e)
    }
    const layer = new AssetLayer(assetRef.current!, (m) => reportRef.current?.('error', m))
    layerRef.current = layer
    lastKey.current = ''
    lastRev.current = -1
    return () => {
      seq.current++
      layer.dispose()
      engine?.dispose()
      engineRef.current = null
      layerRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // program changes → (素材の読み込み) → transition
  useEffect(() => {
    const layer = layerRef.current
    if (!layer || state.revision === lastRev.current) return
    const first = lastRev.current === -1
    lastRev.current = state.revision
    const cmd = state.program
    const key = sceneKey(cmd)
    if (key === lastKey.current) return // overlay のみの変更
    lastKey.current = key
    const token = ++seq.current
    const engine = engineRef.current
    const look = lookFor(cmd)
    const assetId = cmd.scene.asset_id
    const assetChanged = (assetId ?? null) !== (layer.info?.id ?? null)

    const labelFor = (a: Asset | null) =>
      a ? { ...NATURE_LABEL[a.nature], credit: a.credit } : { ...NATURE_LABEL.illustration, credit: '' }

    void (async () => {
      let prepared: Prepared | null = null
      if (assetChanged && assetId) {
        try {
          const info = await fetchAsset(assetId)
          if (info.kind === 'audio') throw new Error(`音声素材「${info.title || info.filename}」は映像に表示できません（EDITOR の BGM・効果音で使います）`)
          prepared = await layer.prepare(info)
        } catch (e) {
          reportRef.current?.('error', `${(e as Error).message} — 背景映像のみで続行します`)
        }
      }
      if (token !== seq.current) return // 読み込み中に次の切替が来た
      const veil = veilRef.current!
      const gl = glRef.current!
      const scrim = scrimRef.current!
      gsap.killTweensOf([veil, gl])
      engine?.setPaused(false)

      const swapAsset = (mode: 'instant' | 'crossfade' | 'zoom') => {
        if (assetChanged) {
          layer.show(prepared, mode, cmd.visual.camera, cmd.scene.duration)
          setLabel(labelFor(prepared?.info ?? null))
          gsap.to(scrim, { opacity: prepared ? 1 : 0, duration: mode === 'instant' ? 0 : 1.6 })
        } else {
          layer.motion(cmd.visual.camera, cmd.scene.duration)
        }
      }
      const applyImmediate = () => {
        engine?.setLook(look, Infinity)
        engine?.setCamera(cmd.visual.camera, true)
        swapAsset('instant')
      }
      // 素材が全面を覆ったら背景の描画を止める
      const settle = (delay: number) =>
        gsap.delayedCall(delay, () => {
          if (token === seq.current && layer.isOpaque()) engine?.setPaused(true)
        })

      if (first) {
        applyImmediate()
        settle(0.2)
        return
      }
      switch (cmd.scene.transition) {
        case 'CUT':
          applyImmediate()
          settle(0.2)
          break
        case 'CROSSFADE':
          engine?.setLook(look, 0.9)
          engine?.setCamera(cmd.visual.camera)
          swapAsset('crossfade')
          settle(2)
          break
        case 'ZOOM':
          engine?.kick(22)
          gsap
            .timeline()
            .to(veil, { opacity: 0.85, duration: 0.55, ease: 'power2.in' })
            .call(() => {
              engine?.setLook(look, Infinity)
              engine?.setCamera(cmd.visual.camera, true)
              swapAsset(assetChanged && prepared ? 'zoom' : 'instant')
            })
            .to(veil, { opacity: 0, duration: 1.1, ease: 'power2.out' })
          settle(2.2)
          break
        case 'BLUR':
          gsap
            .timeline()
            .to(gl.parentElement!, { filter: 'blur(18px)', duration: 0.6, ease: 'power2.in' })
            .call(() => {
              engine?.setLook(look, 3)
              engine?.setCamera(cmd.visual.camera, true)
              swapAsset('instant')
            })
            .to(gl.parentElement!, { filter: 'blur(0px)', duration: 1.0, ease: 'power2.out' })
          settle(1.8)
          break
        case 'FADE':
        default:
          gsap
            .timeline()
            .to(veil, { opacity: 1, duration: 0.7, ease: 'power2.inOut' })
            .call(applyImmediate)
            .to(veil, { opacity: 0, duration: 1.2, ease: 'power2.inOut' })
          settle(2)
      }
    })()
  }, [state.revision, state.program])

  const hasGraphic = state.graphic !== null
  useEffect(() => {
    engineRef.current?.setGraphicActive(hasGraphic)
  }, [hasGraphic])

  return (
    <div ref={outerRef} className="relative h-full w-full overflow-hidden bg-[#04060c]">
      <div ref={stageRef} className="absolute left-1/2 top-1/2 origin-center overflow-hidden" style={{ width, height }}>
        <div className="absolute inset-0">
          <div ref={glRef} className="absolute inset-0" />
          <div ref={assetRef} className="absolute inset-0 overflow-hidden" />
        </div>
        {/* テロップの可読性のための下部グラデーション（素材表示時のみ） */}
        <div
          ref={scrimRef}
          className="pointer-events-none absolute inset-x-0 bottom-0 h-[55%] bg-gradient-to-t from-black/75 via-black/30 to-transparent opacity-0"
        />
        <div ref={veilRef} className="pointer-events-none absolute inset-0 bg-black opacity-0" />
        <GraphicLayer graphic={state.graphic} />
        <Overlay overlay={state.program.overlay} />
        {showCgLabel && (
          <div className="pointer-events-none absolute bottom-7 right-9 text-right font-mono text-[14px] tracking-[0.25em] text-white/40 [text-shadow:0_1px_8px_rgba(0,0,0,0.6)]">
            {label.en} · {label.ja}
            {label.credit && <div className="mt-1 font-sans text-[14px] tracking-[0.08em] text-white/50">© {label.credit}</div>}
          </div>
        )}
      </div>
    </div>
  )
}
