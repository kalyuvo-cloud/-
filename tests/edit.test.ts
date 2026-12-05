import { describe, expect, it } from 'vitest'
import { computeTimeline, emptyProject, locate, normalizeProject, sceneMarkers, splitAt, tidyCues, type Clip, type EditProject } from '../shared/edit.ts'
import { autoCues, parseSRT, splitIntoCueTexts, textWidth, toASS, toSRT, wrapLine } from '../shared/subtitles.ts'
import { buildRender, layoutFilter, RenderError, type RenderMedia } from '../server/edit-render.ts'
import { safeName } from '../server/editor.ts'

const clip = (id: string, inn: number, out: number, extra: Partial<Clip> = {}): Clip => ({
  id, source: { kind: 'recording', id: 'r1' }, in: inn, out, transition: 'CUT', transitionSec: 1, volume: 1, ...extra,
})
const proj = (clips: Clip[], extra: Partial<EditProject> = {}): EditProject => ({ ...emptyProject('t'), clips, ...extra })

describe('timeline', () => {
  it('places clips: cut, crossfade overlap, fade through black', () => {
    const tl = computeTimeline(proj([clip('a', 0, 4), clip('b', 10, 13, { transition: 'CROSSFADE' }), clip('c', 0, 2, { transition: 'FADE', transitionSec: 0.5 })]))
    expect(tl.clips.map((c) => [c.start, c.end])).toEqual([[0, 4], [3, 6], [6, 8]])
    expect(tl.duration).toBe(8)
    expect(tl.clips[1].overlap).toBe(1)
    expect(tl.clips[1].fadeOut).toBe(0.5) // 次が暗転
    expect(tl.clips[2].fadeIn).toBe(0.5)
  })
  it('shortens transitions on short clips', () => {
    const tl = computeTimeline(proj([clip('a', 0, 1), clip('b', 0, 5, { transition: 'CROSSFADE', transitionSec: 3 })]))
    expect(tl.clips[1].overlap).toBe(0.5)
  })
  it('locate and split', () => {
    const p = proj([clip('a', 10, 14), clip('b', 0, 4)])
    expect(locate(computeTimeline(p), 5)?.sourceTime).toBe(1)
    const s = splitAt(p, 2.5)!
    expect(s.clips.map((c) => [c.in, c.out])).toEqual([[10, 12.5], [12.5, 14], [0, 4]])
    expect(computeTimeline(s).duration).toBe(8)
    expect(splitAt(p, 0.02)).toBeNull() // 端すぎる
    expect(splitAt(p, 99)).toBeNull()
  })
  it('scene markers inside clip ranges', () => {
    const tl = computeTimeline(proj([clip('a', 2, 6), clip('b', 0, 3)]))
    const m = sceneMarkers(tl, { r1: [{ t: 1, label: 'x' }, { t: 4, label: 'y' }] })
    expect(m).toEqual([{ t: 2, label: 'y', clipId: 'a' }, { t: 5, label: 'x', clipId: 'b' }])
  })
  it('tidyCues removes overlaps per kind', () => {
    const c = tidyCues([
      { id: '1', start: 0, end: 3, text: 'a', kind: 'SUBTITLE', speaker: 'none' },
      { id: '2', start: 2, end: 4, text: 'b', kind: 'SUBTITLE', speaker: 'none' },
      { id: '3', start: 1, end: 5, text: 't', kind: 'TELOP', speaker: 'none' },
    ])
    expect(c.find((x) => x.id === '1')?.end).toBe(2)
    expect(c.find((x) => x.id === '3')?.end).toBe(5)
  })
})

describe('normalizeProject', () => {
  it('drops invalid items and clamps values', () => {
    const p = normalizeProject({
      name: 'x'.repeat(200),
      format: 'IMAX',
      clips: [clip('ok', 0, 5, { volume: 9 }), { id: 'bad', source: { kind: 'file', id: '../../etc' }, in: 0, out: 3 }, clip('short', 1, 1.05)],
      subtitles: [{ start: 5, end: 3, text: 'x' }, { start: 1, end: 2, text: '  ' }, { start: 0, end: 1, text: 'ok\u0000' }],
      audio: [{ assetId: 'a1', role: 'LOUD', duration: 4, fadeIn: 9 }],
      mix: { BGM: { volume: 5, muted: true } },
      trackRoles: ['HUMAN', 'XX'],
    })
    expect(p.name).toHaveLength(80)
    expect(p.format).toBe('LANDSCAPE')
    expect(p.clips.map((c) => c.id)).toEqual(['ok'])
    expect(p.clips[0].volume).toBe(2)
    expect(p.subtitles).toHaveLength(1)
    expect(p.subtitles[0].text).toBe('ok')
    expect(p.audio[0]).toMatchObject({ role: 'BGM', fadeIn: 2 })
    expect(p.mix.BGM).toEqual({ volume: 2, muted: true })
    expect(p.trackRoles).toEqual(['HUMAN', 'NONE'])
  })
})

describe('subtitles', () => {
  const style = { ...emptyProject('').subtitleStyle, maxChars: 16, maxLines: 2 }
  it('wraps Japanese at natural breaks and never starts a line with punctuation', () => {
    const lines = wrapLine('何もないところから、すべては始まったのでしょうか？', 16)
    expect(lines.every((l) => textWidth(l) <= 17)).toBe(true)
    expect(lines.some((l) => /^[、。？]/.test(l))).toBe(false)
    expect(lines[0].endsWith('、')).toBe(true)
  })
  it('does not split English words', () => {
    const src = 'The cosmic microwave background radiation was discovered'
    const words = new Set(src.split(' '))
    for (const l of wrapLine(src, 12)) for (const w of l.split(' ')) expect(words.has(w)).toBe(true)
  })
  it('splits into cues with speakers and max lines', () => {
    const cues = splitIntoCueTexts('人間: 宇宙はどう始まったのですか？\nClaude: 約138億年前に、非常に高温で高密度な状態から膨張が始まったと考えられています。', style)
    expect(cues[0].speaker).toBe('human')
    expect(cues.slice(1).every((c) => c.speaker === 'claude')).toBe(true)
    expect(cues.every((c) => c.text.split('\n').length <= 2)).toBe(true)
    expect(cues.map((c) => c.text.replace(/\n/g, '')).join('')).toContain('約138億年前に')
  })
  it('autoCues fits a range in order without overlap', () => {
    const cues = autoCues('一つ目の文です。二つ目の文です。三つ目の少し長い文になります。', style, 10, 16)
    expect(cues[0].start).toBe(10)
    expect(cues.at(-1)!.end).toBeLessThanOrEqual(16)
    for (let i = 1; i < cues.length; i++) expect(cues[i].start).toBeGreaterThanOrEqual(cues[i - 1].end)
  })
  it('SRT round trip strips emphasis markers', () => {
    const srt = toSRT([{ id: 'a', start: 1.5, end: 3.25, text: '**宇宙**の\n始まり', kind: 'SUBTITLE', speaker: 'none' }])
    expect(srt).toContain('00:00:01,500 --> 00:00:03,250\n宇宙の\n始まり')
    const back = parseSRT(srt + '\n2\n00:00:05,000 --> 00:00:04,000\n逆転\n\nゴミ\n', 10)
    expect(back).toHaveLength(1)
    expect(back[0]).toMatchObject({ start: 11.5, end: 13.25, text: '宇宙の\n始まり' })
  })
  it('ASS: escapes override braces, emphasis colour, watermark', () => {
    const ass = toASS([{ id: 'a', start: 0, end: 1, text: '{\\pos(0,0)}**強調**です', kind: 'SUBTITLE', speaker: 'none' }], style, { width: 1080, height: 1920, watermark: 'DRAFT' })
    expect(ass).toContain('PlayResY: 1920')
    expect(ass).not.toContain('{\\pos')
    expect(ass).toContain('{\\c&H0078B9D6}強調{\\r}です')
    expect(ass).toMatch(/Mark,,0,0,0,,DRAFT/)
  })
})

describe('render plan', () => {
  const media: RenderMedia = {
    recordings: { r1: { path: '/rec.mkv', kind: 'video', width: 1920, height: 1080, duration: 60, audioStreams: 2 } },
    assets: { img: { path: '/a.png', kind: 'image', width: 800, height: 600, duration: 0, audioStreams: 0 }, bgm: { path: '/b.mp3', kind: 'audio', width: 0, height: 0, duration: 30, audioStreams: 1 } },
  }
  it('builds a graph with seek per clip, xfade, track roles and BGM delay', () => {
    const p = proj([clip('a', 5, 10), clip('b', 20, 25, { transition: 'CROSSFADE' })], {
      trackRoles: ['HUMAN', 'CLAUDE_SCREEN'],
      audio: [{ id: 'm', assetId: 'bgm', role: 'BGM', start: 2, in: 0, duration: 5, volume: 1, fadeIn: 1, fadeOut: 1, loop: false }],
    })
    p.mix.CLAUDE_SCREEN.muted = true
    const plan = buildRender(p, media, { kind: 'video', ass: 'burn.ass' }, 'out.mp4')
    expect(plan.duration).toBe(9)
    expect(plan.args.join(' ')).toContain('-ss 5 -t 5 -i /rec.mkv')
    expect(plan.graph).toContain('xfade=transition=fade:duration=1:offset=4')
    expect(plan.graph).toContain('[0:a:0]') // HUMAN
    expect(plan.graph).not.toContain('[0:a:1]') // CLAUDE_SCREEN はミュート
    expect(plan.graph).toContain('adelay=2000|2000')
    expect(plan.graph).toContain('ass=burn.ass')
    expect(plan.args).toEqual(expect.arrayContaining(['libx264', 'yuv420p', '30', 'aac']))
  })
  it('stem mode renders only the requested role, without video', () => {
    const p = proj([clip('a', 0, 4)], { trackRoles: ['HUMAN', 'CLAUDE_SCREEN'], audio: [{ id: 'm', assetId: 'bgm', role: 'BGM', start: 0, in: 0, duration: 4, volume: 1, fadeIn: 0, fadeOut: 0, loop: false }] })
    const plan = buildRender(p, media, { kind: 'stem', roles: ['BGM'] }, 'bgm.wav')
    expect(plan.graph).not.toContain('[vout]')
    expect(plan.graph).not.toContain('[0:a:0]')
    expect(plan.graph).toContain('anullsrc')
    expect(plan.args).toContain('pcm_s16le')
  })
  it('video override takes picture from the asset, audio from the recording', () => {
    const plan = buildRender(proj([clip('a', 0, 4, { videoOverride: { assetId: 'img' } })]), media, { kind: 'video' }, 'o.mp4')
    expect(plan.args.join(' ')).toContain('-loop 1 -framerate 30 -t 4 -i /a.png')
    expect(plan.graph).toContain('[1:v:0]')
    expect(plan.graph).toContain('[0:a:0]')
  })
  it('Shorts layouts crop the recording', () => {
    const s = layoutFilter({ format: 'SHORTS', shortsLayout: 'STACK', leftRatio: 0.42 }, { width: 1920, height: 1080 }, 'i', 'o', 't')
    expect(s).toContain('vstack=inputs=2')
    expect(s).toContain('scale=1080:960')
    const v = layoutFilter({ format: 'SHORTS', shortsLayout: 'VISUAL', leftRatio: 0.42 }, { width: 1920, height: 1080 }, 'i', 'o', 't')
    expect(v).toMatch(/crop=606:1080:\d+:0,scale=1080:1920/)
    const x = Number(/crop=606:1080:(\d+)/.exec(v)![1])
    expect(x).toBeGreaterThanOrEqual(806) // 右側（映像）の範囲
  })
  it('rejects missing media and empty timelines', () => {
    expect(() => buildRender(proj([]), media, { kind: 'video' }, 'o.mp4')).toThrow(RenderError)
    expect(() => buildRender(proj([{ ...clip('a', 0, 3), source: { kind: 'recording', id: 'nope' } }]), media, { kind: 'video' }, 'o.mp4')).toThrow(/素材が見つかりません/)
  })
  it('safeName keeps Japanese, strips path characters', () => {
    expect(safeName('../EP001: 何もない/ところ?')).toBe('EP001-_何もない-ところ-')
    expect(safeName('   ')).toBe('origin')
  })
})
