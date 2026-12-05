import { useEffect, useLayoutEffect, useRef } from 'react'
import { assetFileUrl, type Asset } from '../../../shared/assets.ts'
import {
  EDIT_FORMATS,
  layoutRects,
  locate,
  recordingMediaUrl,
  type EditProject,
  type RecordingSource,
  type SubtitleCue,
  type Timeline,
} from '../../../shared/edit.ts'
import { cx } from '../ui.tsx'

/**
 * プレビュー（簡易）— 1 本の <video> を時計に追従させ、書き出しと同じ切り抜き（layoutRects）で canvas に描く。
 * 字幕は HTML で重ねる。BGM・効果音・クロスフェードは書き出しで確認する（プレビューでは再生しない）。
 */
export function Preview({
  project,
  timeline,
  sources,
  assets,
  time,
  playing,
  onTime,
  onStop,
}: {
  project: EditProject
  timeline: Timeline
  sources: Map<string, RecordingSource>
  assets: Map<string, Asset>
  time: number
  playing: boolean
  onTime: (t: number) => void
  onStop: () => void
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const video = useRef<HTMLVideoElement>(null)
  const overlayVideo = useRef<HTMLVideoElement>(null)
  const images = useRef(new Map<string, HTMLImageElement>())
  const msg = useRef<string>('')
  const st = useRef({ time, playing, project, timeline, sources, assets, onTime, onStop })
  useLayoutEffect(() => {
    st.current = { time, playing, project, timeline, sources, assets, onTime, onStop }
  })

  const { width: W, height: H } = EDIT_FORMATS[project.format]
  const CW = W / 2
  const CH = H / 2

  useEffect(() => {
    let raf = 0
    let last = performance.now()
    const img = (url: string) => {
      let el = images.current.get(url)
      if (!el) {
        el = new Image()
        el.src = url
        images.current.set(url, el)
      }
      return el.complete && el.naturalWidth > 0 ? el : null
    }
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame)
      const s = st.current
      const dt = Math.min(0.25, (now - last) / 1000)
      last = now
      let t = s.time
      if (s.playing) {
        t = s.time + dt
        if (t >= s.timeline.duration) {
          s.onTime(s.timeline.duration)
          s.onStop()
          return
        }
        s.onTime(t)
      }
      draw(t, s.playing)
    }
    const syncVideo = (el: HTMLVideoElement, url: string | null, at: number, play: boolean, muted: boolean) => {
      if (!url) {
        if (!el.paused) el.pause()
        return
      }
      if (el.dataset.src !== url) {
        el.dataset.src = url
        el.src = url
        el.currentTime = at
      } else if (Math.abs(el.currentTime - at) > (play ? 0.3 : 0.04) && el.readyState >= 1) {
        el.currentTime = at
      }
      el.muted = muted
      if (play && el.paused && el.readyState >= 2) void el.play().catch(() => {})
      if (!play && !el.paused) el.pause()
    }
    const draw = (t: number, play: boolean) => {
      const c = canvas.current
      const v = video.current
      const ov = overlayVideo.current
      if (!c || !v || !ov) return
      const ctx = c.getContext('2d')
      if (!ctx) return
      const s = st.current
      ctx.fillStyle = '#000'
      ctx.fillRect(0, 0, CW, CH)
      const hit = locate(s.timeline, t)
      msg.current = ''
      if (!hit) {
        syncVideo(v, null, 0, false, true)
        syncVideo(ov, null, 0, false, true)
        msg.current = s.timeline.clips.length ? '' : '録画を映像トラックに追加してください'
        return
      }
      const { placed, sourceTime } = hit
      const clip = placed.clip
      const k = 0.5 // canvas は出力の 1/2
      // 音声（と映像）の元
      let mainUrl: string | null = null
      let mainKind: 'video' | 'image' | null = null
      if (clip.source.kind === 'recording') {
        const src = s.sources.get(clip.source.id)
        if (!src?.exists) msg.current = '録画ファイルが見つかりません'
        else if (src.playable === 'none') msg.current = 'この録画はブラウザで再生できません。左の一覧から「プレビュー用に変換」してください'
        else {
          mainUrl = recordingMediaUrl(clip.source.id)
          mainKind = 'video'
        }
      } else {
        const a = s.assets.get(clip.source.id)
        if (a) {
          mainUrl = assetFileUrl(a.id)
          mainKind = a.kind === 'image' ? 'image' : 'video'
        } else msg.current = '素材が見つかりません'
      }
      syncVideo(v, mainKind === 'video' ? mainUrl : null, sourceTime, play, clip.source.kind !== 'recording' || clip.volume === 0)
      v.volume = Math.min(1, clip.volume)

      // 描画する映像（差し替えがあれば差し替え素材）
      let drawEl: CanvasImageSource | null = null
      let dw = 0
      let dh = 0
      let isRecording = clip.source.kind === 'recording'
      if (clip.videoOverride) {
        isRecording = false
        const a = s.assets.get(clip.videoOverride.assetId)
        if (a?.kind === 'image') {
          const im = img(assetFileUrl(a.id))
          syncVideo(ov, null, 0, false, true)
          if (im) [drawEl, dw, dh] = [im, im.naturalWidth, im.naturalHeight]
        } else if (a?.kind === 'video') {
          const dur = a.duration || 1
          syncVideo(ov, assetFileUrl(a.id), (t - placed.start) % dur, play, true)
          if (ov.readyState >= 2) [drawEl, dw, dh] = [ov, ov.videoWidth, ov.videoHeight]
        }
      } else {
        syncVideo(ov, null, 0, false, true)
        if (mainKind === 'image' && mainUrl) {
          const im = img(mainUrl)
          if (im) [drawEl, dw, dh] = [im, im.naturalWidth, im.naturalHeight]
        } else if (mainKind === 'video' && v.readyState >= 2) [drawEl, dw, dh] = [v, v.videoWidth, v.videoHeight]
        else if (mainKind === 'video' && !msg.current) msg.current = v.error ? 'この映像を再生できません（「プレビュー用に変換」を試してください）' : '読み込み中…'
      }
      if (drawEl && dw && dh) {
        if (isRecording) {
          for (const r of layoutRects(s.project, dw, dh)) ctx.drawImage(drawEl, r.src.x, r.src.y, r.src.w, r.src.h, r.dst.x * k, r.dst.y * k, r.dst.w * k, r.dst.h * k)
        } else {
          // 素材: 横長は収める / 縦長（Shorts）は覆う
          const cover = s.project.format === 'SHORTS'
          const z = cover ? Math.max(CW / dw, CH / dh) : Math.min(CW / dw, CH / dh)
          ctx.drawImage(drawEl, (CW - dw * z) / 2, (CH - dh * z) / 2, dw * z, dh * z)
        }
      }
      // 暗転・全体のフェード（近似）
      const local = t - placed.start
      let a = 1
      if (placed.fadeIn > 0 && local < placed.fadeIn) a = Math.min(a, local / placed.fadeIn)
      if (placed.fadeOut > 0 && placed.duration - local < placed.fadeOut) a = Math.min(a, (placed.duration - local) / placed.fadeOut)
      const total = s.timeline.duration
      if (s.project.fadeInSec > 0 && t < s.project.fadeInSec) a = Math.min(a, t / s.project.fadeInSec)
      if (s.project.fadeOutSec > 0 && total - t < s.project.fadeOutSec) a = Math.min(a, (total - t) / s.project.fadeOutSec)
      if (a < 1) {
        ctx.fillStyle = `rgba(0,0,0,${1 - Math.max(0, a)})`
        ctx.fillRect(0, 0, CW, CH)
      }
    }
    raf = requestAnimationFrame(frame)
    const v = video.current
    const ov = overlayVideo.current
    return () => {
      cancelAnimationFrame(raf)
      v?.pause()
      ov?.pause()
    }
  }, [CW, CH])

  const cues = project.subtitles.filter((c) => time >= c.start && time < c.end)
  return (
    <div className="flex h-full items-center justify-center">
      <div className="relative overflow-hidden bg-black" style={{ aspectRatio: `${W} / ${H}`, height: project.format === 'SHORTS' ? '100%' : undefined, width: project.format === 'SHORTS' ? undefined : '100%', maxHeight: '100%' }}>
        <canvas ref={canvas} width={CW} height={CH} className="absolute inset-0 h-full w-full" />
        <video ref={video} className="pointer-events-none absolute h-px w-px opacity-0" playsInline preload="auto" />
        <video ref={overlayVideo} className="pointer-events-none absolute h-px w-px opacity-0" playsInline muted loop preload="auto" />
        <SubtitleOverlay cues={cues} project={project} />
        <PreviewMessage msgRef={msg} />
      </div>
    </div>
  )
}

function PreviewMessage({ msgRef }: { msgRef: React.RefObject<string> }) {
  const el = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const id = setInterval(() => {
      if (el.current) {
        el.current.textContent = msgRef.current
        el.current.style.display = msgRef.current ? 'flex' : 'none'
      }
    }, 200)
    return () => clearInterval(id)
  }, [msgRef])
  return <div ref={el} className="absolute inset-0 hidden items-center justify-center p-6 text-center text-[13px] leading-relaxed text-mute" />
}

/** 字幕の重ね表示（書き出しの ASS とおおむね同じ見た目。サイズは表示幅に比例） */
function SubtitleOverlay({ cues, project }: { cues: SubtitleCue[]; project: EditProject }) {
  const s = project.subtitleStyle
  const { width: W, height: H } = EDIT_FORMATS[project.format]
  // 出力幅に対する割合で指定（コンテナの幅に追従）
  const unit = (px: number) => `calc(${((px * Math.min(W, H)) / 1080 / W) * 100} * 1cqw)`
  const sub = cues.filter((c) => c.kind === 'SUBTITLE')
  const telop = cues.filter((c) => c.kind === 'TELOP')
  const text = (t: string) =>
    t.split('**').map((seg, i) => (
      <span key={i} style={i % 2 ? { color: s.highlight } : undefined}>
        {seg}
      </span>
    ))
  const shadow = s.background === 'SHADOW' ? '0 0 0.12em #000, 0 0.06em 0.12em #000' : undefined
  return (
    <div className="pointer-events-none absolute inset-0" style={{ containerType: 'inline-size' }}>
      {telop.map((c) => (
        <div key={c.id} className="absolute whitespace-pre-line font-bold" style={{ left: unit(80), bottom: unit(90), color: s.color, fontFamily: `"${s.font}", sans-serif`, fontSize: unit(s.size * 1.25), textShadow: '0 0 0.12em #000', lineHeight: 1.3 }}>
          {text(c.text)}
        </div>
      ))}
      {sub.length > 0 && (
        <div
          className={cx('absolute inset-x-0 flex justify-center', s.position === 'TOP' ? 'top-0' : s.position === 'MIDDLE' ? 'top-1/2 -translate-y-1/2' : 'bottom-0')}
          style={{ padding: `${s.position === 'MIDDLE' ? '0' : unit(70)} ${unit(80)}` }}
        >
          <div
            className="whitespace-pre-line text-center"
            style={{
              color: s.color,
              fontFamily: `"${s.font}", sans-serif`,
              fontSize: unit(s.size),
              lineHeight: 1.35,
              textShadow: shadow,
              background: s.background === 'BOX' ? 'rgba(8,11,18,0.7)' : undefined,
              padding: s.background === 'BOX' ? '0.15em 0.4em' : undefined,
            }}
          >
            {sub.map((c) => (
              <div key={c.id}>{text(c.text)}</div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
