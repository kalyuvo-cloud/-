import { useEffect, useRef } from 'react'
import type { Asset } from '../../../shared/assets.ts'
import {
  AUDIO_ROLE_LABEL,
  formatTime,
  ITEM_ROLES,
  type EditProject,
  type ItemRole,
  type RecordingSource,
  type Timeline as TL,
} from '../../../shared/edit.ts'
import { cx } from '../ui.tsx'

export type Selection = { kind: 'clip' | 'cue' | 'audio'; id: string } | null
export type DragMode = 'move' | 'start' | 'end'

const ROW = { ruler: 26, video: 54, telop: 28, sub: 34, audio: 28 }
const LABEL_W = 112

/**
 * タイムライン。クリップは選択・端のドラッグで IN / OUT 調整、字幕と音声はドラッグで移動・長さ調整。
 * 録画中の映像切替（シーンログ）を目印として表示する。
 */
export function Timeline({
  project,
  timeline,
  time,
  pxPerSec,
  selection,
  markers,
  sources,
  assets,
  onSeek,
  onSelect,
  onDrag,
  onDragEnd,
  playing,
}: {
  project: EditProject
  timeline: TL
  time: number
  pxPerSec: number
  selection: Selection
  markers: { t: number; label: string }[]
  sources: Map<string, RecordingSource>
  assets: Map<string, Asset>
  onSeek: (t: number) => void
  onSelect: (s: Selection) => void
  onDrag: (sel: NonNullable<Selection>, mode: DragMode, dt: number) => void
  onDragEnd: () => void
  playing: boolean
}) {
  const scroller = useRef<HTMLDivElement>(null)
  const total = Math.max(timeline.duration, ...project.subtitles.map((c) => c.end), ...project.audio.map((a) => a.start + a.duration), 10)
  const width = Math.ceil((total + 10) * pxPerSec)
  const x = (t: number) => t * pxPerSec

  // 再生中は再生位置が見えるようにスクロール
  useEffect(() => {
    const el = scroller.current
    if (!el || !playing) return
    const px = x(time)
    if (px < el.scrollLeft || px > el.scrollLeft + el.clientWidth - 60) el.scrollLeft = Math.max(0, px - 80)
  })

  const roles: ItemRole[] = ITEM_ROLES.filter((r) => r === 'BGM' || r === 'SFX' || project.audio.some((a) => a.role === r))

  const seekFromEvent = (e: React.PointerEvent) => {
    const el = scroller.current!
    const rect = el.getBoundingClientRect()
    onSeek(Math.max(0, (e.clientX - rect.left + el.scrollLeft) / pxPerSec))
  }

  /** ブロックのドラッグ（移動 / 端の調整）。Shift で 1 秒単位に吸着しない細かい調整 */
  const startDrag = (e: React.PointerEvent, sel: NonNullable<Selection>, mode: DragMode) => {
    e.stopPropagation()
    onSelect(sel)
    const x0 = e.clientX
    let applied = 0
    const target = e.currentTarget as HTMLElement
    target.setPointerCapture(e.pointerId)
    const move = (ev: PointerEvent) => {
      const total = (ev.clientX - x0) / pxPerSec
      const dt = total - applied
      if (Math.abs(dt) < 0.001) return
      applied = total
      onDrag(sel, mode, dt)
    }
    const up = () => {
      target.removeEventListener('pointermove', move)
      target.removeEventListener('pointerup', up)
      target.removeEventListener('pointercancel', up)
      if (applied !== 0) onDragEnd()
    }
    target.addEventListener('pointermove', move)
    target.addEventListener('pointerup', up)
    target.addEventListener('pointercancel', up)
  }

  const handles = (sel: NonNullable<Selection>) => (
    <>
      <span onPointerDown={(e) => startDrag(e, sel, 'start')} className="absolute inset-y-0 left-0 z-10 w-1.5 cursor-ew-resize hover:bg-white/30" />
      <span onPointerDown={(e) => startDrag(e, sel, 'end')} className="absolute inset-y-0 right-0 z-10 w-1.5 cursor-ew-resize hover:bg-white/30" />
    </>
  )

  // 目盛り
  const step = pxPerSec >= 80 ? 1 : pxPerSec >= 30 ? 5 : pxPerSec >= 10 ? 10 : pxPerSec >= 4 ? 30 : 60
  const ticks: number[] = []
  for (let t = 0; t <= total + 10; t += step) ticks.push(t)

  const isSel = (k: NonNullable<Selection>['kind'], id: string) => selection?.kind === k && selection.id === id

  return (
    <div className="flex select-none rounded-lg border border-line bg-void/60 text-[11px]">
      {/* ラベル列 */}
      <div className="shrink-0 border-r border-line/70" style={{ width: LABEL_W }}>
        <div style={{ height: ROW.ruler }} className="border-b border-line/60" />
        <TrackLabel h={ROW.video} label="映像" sub="VIDEO" />
        <TrackLabel h={ROW.telop} label="テロップ" sub="TELOP" />
        <TrackLabel h={ROW.sub} label="字幕" sub="SUBTITLE" />
        {roles.map((r) => (
          <TrackLabel key={r} h={ROW.audio} label={AUDIO_ROLE_LABEL[r]} sub={r} />
        ))}
      </div>
      {/* トラック */}
      <div ref={scroller} className="relative min-w-0 flex-1 overflow-x-auto overflow-y-hidden">
        <div className="relative" style={{ width }}>
          {/* ruler */}
          <div className="relative cursor-pointer border-b border-line/60 bg-deep/60" style={{ height: ROW.ruler }} onPointerDown={(e) => {
            seekFromEvent(e)
            const el = e.currentTarget
            el.setPointerCapture(e.pointerId)
            const mv = (ev: PointerEvent) => seekFromEvent(ev as unknown as React.PointerEvent)
            const up = () => {
              el.removeEventListener('pointermove', mv)
              el.removeEventListener('pointerup', up)
            }
            el.addEventListener('pointermove', mv)
            el.addEventListener('pointerup', up)
          }}>
            {ticks.map((t) => (
              <div key={t} className="absolute top-0 h-full border-l border-line/70" style={{ left: x(t) }}>
                <span className="ml-1 font-mono text-[10px] text-faint">{formatTime(t)}</span>
              </div>
            ))}
            {markers.map((m, i) => (
              <span key={i} title={`映像切替: ${m.label}`} className="absolute bottom-0 h-2 w-px bg-gold" style={{ left: x(m.t) }} />
            ))}
          </div>

          {/* video */}
          <div className="relative border-b border-line/40" style={{ height: ROW.video }} onPointerDown={() => onSelect(null)}>
            {timeline.clips.map((pc) => {
              const c = pc.clip
              const src = c.source.kind === 'recording' ? sources.get(c.source.id) : undefined
              const asset = c.source.kind === 'asset' ? assets.get(c.source.id) : undefined
              const label = c.note || (src ? src.label : asset ? asset.title || asset.filename : '（不明な素材）')
              const missing = c.source.kind === 'recording' ? !src?.exists : !asset
              const sel = { kind: 'clip' as const, id: c.id }
              return (
                <div
                  key={c.id}
                  onPointerDown={(e) => {
                    e.stopPropagation()
                    onSelect(sel)
                  }}
                  className={cx(
                    'absolute top-1.5 overflow-hidden rounded-md border px-2 py-1',
                    isSel('clip', c.id) ? 'z-[5] border-accent bg-accent/20' : missing ? 'border-live/60 bg-live/10' : c.source.kind === 'asset' ? 'border-gold/40 bg-gold/10' : 'border-[#3a4a63] bg-panel-2',
                  )}
                  style={{ left: x(pc.start), width: Math.max(4, x(pc.duration)), height: ROW.video - 12 }}
                  title={`${label}\nIN ${formatTime(c.in, true)} / OUT ${formatTime(c.out, true)}`}
                >
                  {pc.overlap > 0 && <span className="absolute inset-y-0 left-0 bg-[repeating-linear-gradient(135deg,transparent_0_4px,rgba(140,207,255,0.25)_4px_6px)]" style={{ width: x(pc.overlap) }} />}
                  <div className="truncate text-[11.5px] text-ink">
                    {c.videoOverride && <span className="mr-1 text-gold">差替</span>}
                    {label}
                  </div>
                  <div className="truncate font-mono text-[10px] text-faint">
                    {formatTime(pc.duration, true)}
                    {c.transition !== 'CUT' && pc.index > 0 && ` ・ ${c.transition === 'FADE' ? '暗転' : 'XF'}`}
                  </div>
                  {handles(sel)}
                </div>
              )
            })}
          </div>

          {/* telop / subtitle */}
          {(['TELOP', 'SUBTITLE'] as const).map((kind) => (
            <div key={kind} className="relative border-b border-line/40" style={{ height: kind === 'TELOP' ? ROW.telop : ROW.sub }} onPointerDown={() => onSelect(null)}>
              {project.subtitles
                .filter((c) => c.kind === kind)
                .map((c) => {
                  const sel = { kind: 'cue' as const, id: c.id }
                  return (
                    <div
                      key={c.id}
                      onPointerDown={(e) => startDrag(e, sel, 'move')}
                      className={cx(
                        'absolute top-1 cursor-grab overflow-hidden rounded border px-1.5 leading-[18px]',
                        isSel('cue', c.id) ? 'z-[5] border-accent bg-accent/25 text-ink' : kind === 'TELOP' ? 'border-gold/40 bg-gold/10 text-mute' : 'border-line bg-panel text-mute',
                      )}
                      style={{ left: x(c.start), width: Math.max(4, x(c.end - c.start)), height: (kind === 'TELOP' ? ROW.telop : ROW.sub) - 8 }}
                      title={c.text}
                    >
                      <span className="truncate whitespace-nowrap text-[10.5px]">{c.text.replace(/\*\*/g, '').replace(/\n/g, ' ')}</span>
                      {handles(sel)}
                    </div>
                  )
                })}
            </div>
          ))}

          {/* audio */}
          {roles.map((r) => (
            <div key={r} className="relative border-b border-line/40" style={{ height: ROW.audio }} onPointerDown={() => onSelect(null)}>
              {project.audio
                .filter((a) => a.role === r)
                .map((a) => {
                  const sel = { kind: 'audio' as const, id: a.id }
                  const asset = assets.get(a.assetId)
                  return (
                    <div
                      key={a.id}
                      onPointerDown={(e) => startDrag(e, sel, 'move')}
                      className={cx(
                        'absolute top-1 cursor-grab overflow-hidden rounded border px-1.5 leading-[18px]',
                        isSel('audio', a.id) ? 'z-[5] border-accent bg-accent/25' : 'border-ok/30 bg-ok/10',
                        !asset && 'border-live/60',
                      )}
                      style={{ left: x(a.start), width: Math.max(4, x(a.duration)), height: ROW.audio - 8 }}
                    >
                      <span className="truncate whitespace-nowrap text-[10.5px] text-mute">♪ {asset ? asset.title || asset.filename : '（素材なし）'}</span>
                      {handles(sel)}
                    </div>
                  )
                })}
            </div>
          ))}

          {/* playhead */}
          <div className="pointer-events-none absolute inset-y-0 z-20 w-px bg-live" style={{ left: x(time) }}>
            <span className="absolute -left-1 top-0 h-2 w-2 rotate-45 bg-live" />
          </div>
        </div>
      </div>
    </div>
  )
}

function TrackLabel({ h, label, sub }: { h: number; label: string; sub: string }) {
  return (
    <div className="flex flex-col justify-center border-b border-line/40 px-2.5" style={{ height: h }}>
      <span className="truncate text-[11.5px] text-mute">{label}</span>
      <span className="font-mono text-[9px] tracking-[0.12em] text-faint">{sub}</span>
    </div>
  )
}
