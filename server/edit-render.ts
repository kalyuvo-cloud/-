/**
 * ORIGIN EDITOR — FFmpeg の引数とフィルタグラフを組み立てる（純粋関数。実行は server/editor.ts）
 *
 * 1 回の ffmpeg 実行で:
 *   クリップごとに -ss/-t で切り出し → 30fps・出力解像度・レイアウト（Shorts の切り抜き）にそろえる
 *   → カット / 暗転 / クロスフェードで連結 → 全体のフェード → 字幕（ASS）焼き込み
 *   音声: 録画の各トラックを役割（人間 / Claude 画面 / ミックス）ごとの音量で合成 → BGM・効果音・環境音・AI 音声を重ねる
 * stem モードでは指定した役割の音声だけを WAV で書き出す（Premiere Pro で個別に調整するため / §9-4）。
 */
import {
  computeTimeline,
  EDIT_FORMATS,
  EDIT_FPS,
  layoutRects,
  type AudioRole,
  type EditProject,
  type PlacedClip,
  type RecordingRole,
  type Rect,
} from '../shared/edit.ts'

export interface MediaInfo {
  path: string
  kind: 'video' | 'image' | 'audio'
  width: number
  height: number
  /** 秒（画像は 0） */
  duration: number
  audioStreams: number
}

export interface RenderMedia {
  recordings: Record<string, MediaInfo>
  assets: Record<string, MediaInfo>
}

export type RenderMode =
  | { kind: 'video'; /** 作業フォルダからの相対パス（ffmpeg は作業フォルダで実行する） */ ass?: string; crf?: number; preset?: string }
  | { kind: 'stem'; roles: AudioRole[] }

export interface RenderPlan {
  /** 入力・出力を含む ffmpeg 引数（フィルタグラフはファイルで渡す: graphFlag の次に graphFile） */
  args: string[]
  graph: string
  duration: number
}

const f3 = (n: number) => String(Math.round(n * 1000) / 1000)
const crop = (r: Rect) => `crop=${r.w}:${r.h}:${r.x}:${r.y}`

/** 録画（横長の収録画面）を出力サイズに合わせるフィルタ。切り抜き範囲はプレビューと同じ layoutRects() */
export function layoutFilter(p: Pick<EditProject, 'format' | 'shortsLayout' | 'leftRatio'>, src: { width: number; height: number }, inLabel: string, outLabel: string, tag: string): string {
  const { width: W, height: H } = EDIT_FORMATS[p.format]
  const sw = src.width || 1920
  const sh = src.height || 1080
  if (p.format === 'LANDSCAPE') {
    return `[${inLabel}]scale=${W}:${H}:force_original_aspect_ratio=decrease,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2:color=black[${outLabel}]`
  }
  const rects = layoutRects(p, sw, sh)
  if (rects.length === 1) return `[${inLabel}]${crop(rects[0].src)},scale=${W}:${H}[${outLabel}]`
  const [t, b] = rects
  return (
    `[${inLabel}]split=2[${tag}t][${tag}b];` +
    `[${tag}t]${crop(t.src)},scale=${t.dst.w}:${t.dst.h}[${tag}tt];` +
    `[${tag}b]${crop(b.src)},scale=${b.dst.w}:${b.dst.h}[${tag}bb];` +
    `[${tag}tt][${tag}bb]vstack=inputs=2[${outLabel}]`
  )
}

/** 素材（画像・B ロール動画）は出力を覆うように拡大して中央を切り抜く（横長の出力では黒帯で収める） */
function assetFit(format: EditProject['format'], inLabel: string, outLabel: string) {
  const { width: W, height: H } = EDIT_FORMATS[format]
  return format === 'LANDSCAPE'
    ? `[${inLabel}]scale=${W}:${H}:force_original_aspect_ratio=decrease,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2:color=black[${outLabel}]`
    : `[${inLabel}]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H}[${outLabel}]`
}

const AUDIO_NORM = 'aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo'

export function roleOfTrack(p: Pick<EditProject, 'trackRoles'>, stream: number, streams: number): RecordingRole {
  const r = p.trackRoles[stream]
  if (r) return r
  // 割り当てがないトラック: 1 本だけなら全体ミックス、それ以外は使わない（二重に鳴らさない）
  return streams === 1 && stream === 0 ? 'PROGRAM' : 'NONE'
}

export class RenderError extends Error {}

/**
 * 書き出し計画を作る。media に必要な素材がない場合は RenderError。
 * outFile は作業フォルダからの相対パス（またはフルパス）。
 */
export function buildRender(p: EditProject, media: RenderMedia, mode: RenderMode, outFile: string): RenderPlan {
  const tl = computeTimeline(p)
  if (!tl.clips.length) throw new RenderError('クリップがありません')
  const withVideo = mode.kind !== 'stem'
  const includeRole = (r: AudioRole) => !p.mix[r].muted && (mode.kind !== 'stem' || mode.roles.includes(r))

  const inputs: string[] = []
  let nIn = 0
  const addInput = (args: string[]) => {
    inputs.push(...args)
    return nIn++
  }
  const g: string[] = []

  const total = tl.duration
  const vLabels: string[] = []
  const aLabels: string[] = []

  tl.clips.forEach((pc: PlacedClip, i: number) => {
    const c = pc.clip
    const d = pc.duration
    const src = c.source.kind === 'recording' ? media.recordings[c.source.id] : media.assets[c.source.id]
    if (!src) throw new RenderError(`クリップ ${i + 1} の素材が見つかりません`)
    if (src.kind === 'audio') throw new RenderError(`クリップ ${i + 1} は音声素材です（映像トラックには置けません）`)

    // 元の素材（音声はここから。映像も差し替えがなければここから）
    const needSrcVideo = withVideo && !c.videoOverride
    const needSrcAudio = src.kind === 'video' && src.audioStreams > 0 && c.source.kind === 'recording'
    let srcIn = -1
    if (needSrcVideo || needSrcAudio) {
      srcIn =
        src.kind === 'image'
          ? addInput(['-loop', '1', '-framerate', String(EDIT_FPS), '-t', f3(d), '-i', src.path])
          : addInput(['-ss', f3(c.in), '-t', f3(d), '-i', src.path])
    }

    if (withVideo) {
      let vin: string
      let isRecording = c.source.kind === 'recording'
      let geom = { width: src.width, height: src.height }
      if (c.videoOverride) {
        const ov = media.assets[c.videoOverride.assetId]
        if (!ov || ov.kind === 'audio') throw new RenderError(`クリップ ${i + 1} の差し替え素材が見つかりません`)
        const k =
          ov.kind === 'image'
            ? addInput(['-loop', '1', '-framerate', String(EDIT_FPS), '-t', f3(d), '-i', ov.path])
            : addInput(['-stream_loop', '-1', '-t', f3(d), '-i', ov.path])
        vin = `${k}:v:0`
        isRecording = false
        geom = { width: ov.width, height: ov.height }
      } else vin = `${srcIn}:v:0`
      const pre = `vp${i}`
      g.push(`[${vin}]setpts=PTS-STARTPTS,fps=${EDIT_FPS},trim=duration=${f3(d)}[${pre}]`)
      const laid = `vl${i}`
      g.push(isRecording ? layoutFilter(p, geom, pre, laid, `s${i}`) : assetFit(p.format, pre, laid))
      const fades = [
        pc.fadeIn > 0 ? `fade=t=in:st=0:d=${f3(pc.fadeIn)}` : '',
        pc.fadeOut > 0 ? `fade=t=out:st=${f3(d - pc.fadeOut)}:d=${f3(pc.fadeOut)}` : '',
      ].filter(Boolean)
      g.push(`[${laid}]setsar=1,format=yuv420p,${fades.length ? fades.join(',') + ',' : ''}settb=AVTB[v${i}]`)
      vLabels.push(`v${i}`)
    }

    {
      // クリップの音声: 録画の各トラックを役割の音量で合成
      const parts: string[] = []
      if (needSrcAudio) {
        for (let s = 0; s < Math.min(src.audioStreams, 8); s++) {
          const role = roleOfTrack(p, s, src.audioStreams)
          if (role === 'NONE' || !includeRole(role)) continue
          const vol = p.mix[role].volume * c.volume
          const lab = `a${i}s${s}`
          g.push(`[${srcIn}:a:${s}]asetpts=PTS-STARTPTS,${AUDIO_NORM},volume=${f3(vol)}[${lab}]`)
          parts.push(lab)
        }
      }
      const fades = [
        pc.fadeIn > 0 ? `afade=t=in:st=0:d=${f3(pc.fadeIn)}` : '',
        pc.fadeOut > 0 ? `afade=t=out:st=${f3(d - pc.fadeOut)}:d=${f3(pc.fadeOut)}` : '',
      ].filter(Boolean)
      const tail = `apad,atrim=duration=${f3(d)}${fades.length ? ',' + fades.join(',') : ''}`
      if (!parts.length) g.push(`anullsrc=r=48000:cl=stereo,atrim=duration=${f3(d)}[a${i}]`)
      else if (parts.length === 1) g.push(`[${parts[0]}]${tail}[a${i}]`)
      else g.push(`${parts.map((x) => `[${x}]`).join('')}amix=inputs=${parts.length}:normalize=0:duration=longest,${tail}[a${i}]`)
      aLabels.push(`a${i}`)
    }
  })

  // ── 連結（カット・暗転は concat、クロスフェードは xfade / acrossfade）
  let curV = withVideo ? vLabels[0] : ''
  let curA = aLabels[0]
  let curDur = tl.clips[0].duration
  for (let i = 1; i < tl.clips.length; i++) {
    const pc = tl.clips[i]
    if (pc.overlap > 0) {
      if (withVideo) {
        g.push(`[${curV}][${vLabels[i]}]xfade=transition=fade:duration=${f3(pc.overlap)}:offset=${f3(curDur - pc.overlap)},settb=AVTB[jv${i}]`)
        curV = `jv${i}`
      }
      g.push(`[${curA}][${aLabels[i]}]acrossfade=d=${f3(pc.overlap)}:c1=tri:c2=tri[ja${i}]`)
      curA = `ja${i}`
      curDur = curDur - pc.overlap + pc.duration
    } else {
      if (withVideo) {
        g.push(`[${curV}][${curA}][${vLabels[i]}][${aLabels[i]}]concat=n=2:v=1:a=1[cv${i}][ca${i}]`)
        g.push(`[cv${i}]settb=AVTB[jv${i}]`)
        curV = `jv${i}`
        curA = `ca${i}`
      } else {
        g.push(`[${curA}][${aLabels[i]}]concat=n=2:v=0:a=1[ja${i}]`)
        curA = `ja${i}`
      }
      curDur += pc.duration
    }
  }

  // ── 音声素材（BGM / 効果音 / 環境音 / AI 音声）
  const mixIns: string[] = [curA]
  p.audio.forEach((it, j) => {
    if (!includeRole(it.role)) return
    if (it.start >= total) return
    const m = media.assets[it.assetId]
    if (!m) throw new RenderError(`音声素材 ${j + 1} が見つかりません`)
    if (m.audioStreams < 1 && m.kind !== 'audio') return
    const len = Math.min(it.duration, total - it.start)
    const k = it.loop ? addInput(['-stream_loop', '-1', '-ss', f3(it.in), '-t', f3(len), '-i', m.path]) : addInput(['-ss', f3(it.in), '-t', f3(len), '-i', m.path])
    const ms = Math.round(it.start * 1000)
    const fades = [
      it.fadeIn > 0 ? `afade=t=in:st=0:d=${f3(Math.min(it.fadeIn, len / 2))}` : '',
      it.fadeOut > 0 ? `afade=t=out:st=${f3(Math.max(0, len - it.fadeOut))}:d=${f3(Math.min(it.fadeOut, len / 2))}` : '',
    ].filter(Boolean)
    g.push(
      `[${k}:a:0]asetpts=PTS-STARTPTS,${AUDIO_NORM},atrim=duration=${f3(len)},volume=${f3(it.volume * p.mix[it.role].volume)}${fades.length ? ',' + fades.join(',') : ''},adelay=${ms}|${ms}[b${j}]`,
    )
    mixIns.push(`b${j}`)
  })
  let aOut = curA
  if (mixIns.length > 1) {
    g.push(`${mixIns.map((x) => `[${x}]`).join('')}amix=inputs=${mixIns.length}:duration=first:normalize=0:dropout_transition=0[amx]`)
    aOut = 'amx'
  }

  // ── 全体のフェード・字幕・仕上げ
  const fi = Math.min(p.fadeInSec, total / 3)
  const fo = Math.min(p.fadeOutSec, total / 3)
  const aFin = [`atrim=duration=${f3(total)}`, fi > 0 ? `afade=t=in:st=0:d=${f3(fi)}` : '', fo > 0 ? `afade=t=out:st=${f3(total - fo)}:d=${f3(fo)}` : '']
  if (mode.kind === 'video') aFin.push('alimiter=limit=0.97:level=disabled')
  g.push(`[${aOut}]${aFin.filter(Boolean).join(',')}[aout]`)

  const out: string[] = ['-map', '[aout]']
  if (withVideo) {
    const vf = [fi > 0 ? `fade=t=in:st=0:d=${f3(fi)}` : '', fo > 0 ? `fade=t=out:st=${f3(total - fo)}:d=${f3(fo)}` : '']
    if (mode.kind === 'video' && mode.ass) vf.push(`ass=${mode.ass}`)
    vf.push(`trim=duration=${f3(total)}`, 'format=yuv420p')
    g.push(`[${curV}]${vf.filter(Boolean).join(',')}[vout]`)
    out.unshift('-map', '[vout]')
  }

  let codec: string[]
  if (mode.kind === 'stem') codec = ['-c:a', 'pcm_s16le', '-ar', '48000']
  else
    codec = [
      '-c:v', 'libx264', '-preset', mode.preset ?? 'medium', '-crf', String(mode.crf ?? 18),
      '-pix_fmt', 'yuv420p', '-r', String(EDIT_FPS), '-profile:v', 'high',
      '-c:a', 'aac', '-b:a', '192k', '-ar', '48000',
      '-movflags', '+faststart',
    ]
  return {
    args: ['-hide_banner', '-nostdin', '-y', ...inputs, ...out, ...codec, '-t', f3(total), outFile],
    graph: g.join(';\n'),
    duration: total,
  }
}

/** 録画ファイルのプレビュー用プロキシ（540p H.264 MP4。ブラウザで再生できない MKV など向け） */
export function buildProxy(src: string, outFile: string, audioStreams: number): string[] {
  const n = Math.min(audioStreams, 8)
  const audio =
    n > 1
      ? ['-filter_complex', `${Array.from({ length: n }, (_, i) => `[0:a:${i}]`).join('')}amix=inputs=${n}:normalize=0[pa]`, '-map', '[pa]']
      : n === 1
        ? ['-map', '0:a:0']
        : []
  return [
    '-hide_banner', '-nostdin', '-y', '-i', src,
    '-map', '0:v:0', ...audio,
    '-vf', 'scale=-2:540,format=yuv420p',
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '28',
    '-c:a', 'aac', '-b:a', '128k', '-ac', '2',
    '-movflags', '+faststart',
    outFile,
  ]
}
