import { useCallback, useEffect, useState } from 'react'
import { graphicKey, type GraphicSpec } from '../../shared/graphics.ts'
import type { SceneCommand } from '../../shared/scene.ts'
import { useSettings } from './settings.ts'
import { useStudioBus } from './studioBus.ts'

/** ワンクリックで出せる映像の単位（プリセット・シーンリストの項目・提案・素材） */
export interface Shot {
  label: string
  command: SceneCommand
  /** undefined = 図解はそのまま / null = 図解を消す */
  graphic?: GraphicSpec | null
}

export function sameScene(a: SceneCommand, b: SceneCommand) {
  return (
    a.scene.subject === b.scene.subject &&
    a.scene.mode === b.scene.mode &&
    (a.scene.asset_id ?? '') === (b.scene.asset_id ?? '') &&
    a.overlay.title === b.overlay.title &&
    a.visual.lighting === b.visual.lighting
  )
}

/** shot が現在の映像（＋図解）と一致するか */
export function matches(shot: Shot, command: SceneCommand, graphic: GraphicSpec | null | undefined) {
  if (!sameScene(shot.command, command)) return false
  return shot.graphic === undefined || graphicKey(shot.graphic) === graphicKey(graphic)
}

/**
 * 切替操作。DIRECT モードは即 ON AIR、CUE モードは準備（CUE）に送り、TAKE で ON AIR。
 */
export function useSwitcher() {
  const settings = useSettings()
  const bus = useStudioBus('control', settings.relayUrl)
  const { take, cue } = bus
  const mode = settings.switchMode
  const fire = useCallback(
    (shot: Shot) => {
      if (mode === 'CUE') cue({ label: shot.label, command: shot.command, ...(shot.graphic !== undefined ? { graphic: shot.graphic } : {}) })
      else take(shot.command, shot.graphic)
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [mode],
  )
  return { ...bus, mode, fire }
}

/** 一定間隔で現在時刻を返す（カウントダウン表示用）。active=false の間は止まる */
export function useNow(active: boolean, ms = 250) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!active) return
    const t = setInterval(() => setNow(Date.now()), ms)
    return () => clearInterval(t)
  }, [active, ms])
  return now
}
