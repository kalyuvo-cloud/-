/**
 * 字幕（§9-2）— 自動分割・タイミング・SRT / ASS の読み書き（純粋関数）
 *
 * 「長文を一画面に詰め込まない」「文章を意味のまとまりごとに分割する」:
 * 文 → 句読点・助詞の切れ目で行に折り返し → 最大行数ごとに 1 枚の字幕にする。
 * 音声認識による自動書き起こしは行わない（未実装）。テキストは人が用意する（台本・メモ・書き起こし）。
 */
import { newEditId, type CueSpeaker, type SubtitleCue, type SubtitleStyle } from './edit.ts'

const r3 = (n: number) => Math.round(n * 1000) / 1000
const EDIT_MAX_HOURS = 6

/** 行頭に来てはいけない文字（禁則） */
const NO_LINE_START = '、。，．,.!?！？）」』】〉》〕]}・ー～ぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮヵヶ'
/** この直後は切りやすい */
const BREAK_AFTER_PUNCT = '、，,。．.!?！？」』）)'
const PARTICLES = ['から', 'まで', 'より', 'ので', 'けど', 'は', 'が', 'を', 'に', 'で', 'と', 'も', 'へ', 'の', 'や', 'て']

const isHira = (c: string) => c >= 'ぁ' && c <= 'ゟ'
const isAsciiWord = (c: string) => /[A-Za-z0-9]/.test(c)

/** 表示幅（全角 = 1、半角英数 = 0.5） */
export function textWidth(s: string): number {
  let w = 0
  for (const ch of s) w += /[ -~｡-ﾟ]/.test(ch) ? 0.5 : 1
  return w
}

/** pos（文字インデックス）の直前で切るときの良さ。0 = 切れない */
function breakScore(chars: string[], pos: number): number {
  const prev = chars[pos - 1]
  const next = chars[pos]
  if (!prev || !next) return 0
  if (NO_LINE_START.includes(next)) return 0
  if (isAsciiWord(prev) && isAsciiWord(next)) return 0 // 英単語・数字の途中
  if (BREAK_AFTER_PUNCT.includes(prev)) return 5
  if (prev === ' ' || prev === '　') return 4
  const before = chars.slice(Math.max(0, pos - 2), pos).join('')
  if (PARTICLES.some((p) => before.endsWith(p)) && !isHira(next)) return 3
  if (isHira(prev) && !isHira(next)) return 2
  return 1
}

/** 1 文を maxChars 以内の行に折り返す */
export function wrapLine(sentence: string, maxChars: number): string[] {
  const lines: string[] = []
  let chars = [...sentence.trim()]
  while (chars.length && textWidth(chars.join('')) > maxChars) {
    // 幅 maxChars に収まる最大の位置
    let limit = 0
    let w = 0
    while (limit < chars.length && w + textWidth(chars[limit]) <= maxChars) w += textWidth(chars[limit++])
    // 行頭禁則: 次の文字が句読点なら 1 文字までぶら下げる
    if (limit < chars.length && NO_LINE_START.includes(chars[limit]) && breakScore(chars, limit + 1) > 0) limit++
    const minPos = Math.max(1, Math.floor(limit * 0.5))
    let best = 0
    let bestScore = 0
    for (let pos = limit; pos >= minPos; pos--) {
      const s = breakScore(chars, pos)
      // 後ろ寄りを優先しつつ、良い切れ目なら少し前でも採用
      const weighted = s * 10 - (limit - pos)
      if (s > 1 && weighted > bestScore) {
        best = pos
        bestScore = weighted
      }
    }
    if (!best) {
      best = limit
      // 英単語の途中なら単語の前まで戻る
      while (best > minPos && breakScore(chars, best) === 0) best--
      if (breakScore(chars, best) === 0) best = limit
    }
    lines.push(chars.slice(0, best).join('').trim())
    chars = [...chars.slice(best).join('').trimStart()]
  }
  if (chars.length) lines.push(chars.join('').trim())
  return lines.filter(Boolean)
}

/** 文に分ける（。！？ と改行の後ろ。閉じ括弧は前の文に含める） */
export function splitSentences(text: string): string[] {
  const out: string[] = []
  for (const para of text.replace(/\r\n?/g, '\n').split(/\n+/)) {
    let buf = ''
    const chars = [...para]
    for (let i = 0; i < chars.length; i++) {
      buf += chars[i]
      if ('。！？!?'.includes(chars[i])) {
        while (i + 1 < chars.length && '」』）)。！？!?'.includes(chars[i + 1])) buf += chars[++i]
        if (buf.trim()) out.push(buf.trim())
        buf = ''
      }
    }
    if (buf.trim()) out.push(buf.trim())
  }
  return out
}

const SPEAKER_PREFIX: [RegExp, CueSpeaker][] = [
  [/^(人間|human|Q)\s*[:：]\s*/i, 'human'],
  [/^(Claude|AI|A)\s*[:：]\s*/i, 'claude'],
  [/^(ナレーション|narration|N)\s*[:：]\s*/i, 'narration'],
]

/** テキスト（「人間: 〜」「Claude: 〜」の行頭ラベル可）を字幕の文面に分割する */
export function splitIntoCueTexts(text: string, style: Pick<SubtitleStyle, 'maxChars' | 'maxLines'>): { text: string; speaker: CueSpeaker }[] {
  const out: { text: string; speaker: CueSpeaker }[] = []
  let speaker: CueSpeaker = 'none'
  for (const rawPara of text.replace(/\r\n?/g, '\n').split(/\n+/)) {
    let para = rawPara.trim()
    if (!para) continue
    for (const [re, sp] of SPEAKER_PREFIX) {
      if (re.test(para)) {
        speaker = sp
        para = para.replace(re, '')
        break
      }
    }
    for (const sentence of splitSentences(para)) {
      // 行の長さをそろえる（短い行が 1 枚だけ残るのを避ける）
      const w = textWidth(sentence)
      const n = Math.ceil(w / style.maxChars)
      const cueCount = Math.ceil(n / style.maxLines)
      const perCue = Math.ceil(n / cueCount)
      const target = Math.min(style.maxChars, Math.ceil(w / (cueCount * perCue)) + 2)
      let lines = wrapLine(sentence, target)
      if (Math.ceil(lines.length / style.maxLines) > cueCount) lines = wrapLine(sentence, style.maxChars)
      const groups = Math.ceil(lines.length / style.maxLines)
      const per = Math.ceil(lines.length / groups)
      for (let i = 0; i < lines.length; i += per) out.push({ text: lines.slice(i, i + per).join('\n'), speaker })
    }
  }
  return out
}

/** 1 枚の字幕を読むのに必要な秒数（日本語 約 7 文字/秒） */
export function readingTime(text: string, style: Pick<SubtitleStyle, 'minDuration' | 'maxDuration'>): number {
  const w = textWidth(text.replace(/\*\*/g, '').replace(/\n/g, ''))
  return Math.min(style.maxDuration, Math.max(style.minDuration, 0.4 + w / 7))
}

/**
 * テキストから字幕を作り、start〜end に割り付ける。
 * end を省略すると読む速さで並べる。範囲が足りなければ等倍率で縮める（最短表示時間は守らない場合がある）。
 */
export function autoCues(text: string, style: SubtitleStyle, start: number, end?: number): SubtitleCue[] {
  const parts = splitIntoCueTexts(text, style)
  if (!parts.length) return []
  const need = parts.map((p) => readingTime(p.text, style))
  const total = need.reduce((a, b) => a + b, 0)
  const scale = end !== undefined && end > start ? (end - start) / total : 1
  let t = start
  return parts.map((p, i) => {
    const d = need[i] * scale
    const cue: SubtitleCue = { id: newEditId('cue'), start: r3(t), end: r3(t + Math.max(0.1, d - 0.05)), text: p.text, kind: 'SUBTITLE', speaker: p.speaker }
    t += d
    return cue
  })
}

// ───────────────────────── SRT ─────────────────────────

function srtTime(sec: number) {
  const ms = Math.max(0, Math.round(sec * 1000))
  const h = Math.floor(ms / 3600000)
  const m = Math.floor((ms % 3600000) / 60000)
  const s = Math.floor((ms % 60000) / 1000)
  const f = ms % 1000
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(f).padStart(3, '0')}`
}

/** SRT（Premiere Pro・YouTube にそのまま読み込める）。** の強調記号は外す */
export function toSRT(cues: SubtitleCue[], kind: 'SUBTITLE' | 'TELOP' | 'ALL' = 'SUBTITLE'): string {
  return (
    cues
      .filter((c) => kind === 'ALL' || c.kind === kind)
      .sort((a, b) => a.start - b.start)
      .map((c, i) => `${i + 1}\n${srtTime(c.start)} --> ${srtTime(c.end)}\n${c.text.replace(/\*\*/g, '')}\n`)
      .join('\n') + '\n'
  )
}

const SRT_TIME = /(\d{1,2}):(\d{2}):(\d{2})[,.](\d{1,3})/
function parseSrtTime(s: string): number | null {
  const m = SRT_TIME.exec(s)
  if (!m) return null
  return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number(m[4].padEnd(3, '0')) / 1000
}

/** SRT / WebVTT を読み込む（タグは除去） */
export function parseSRT(text: string, offset = 0): SubtitleCue[] {
  const out: SubtitleCue[] = []
  const blocks = text.replace(/^﻿/, '').replace(/\r\n?/g, '\n').split(/\n{2,}/)
  for (const b of blocks) {
    const lines = b.split('\n').filter((l) => l.trim() !== '')
    const ti = lines.findIndex((l) => l.includes('-->'))
    if (ti < 0) continue
    const [a, z] = lines[ti].split('-->')
    const start = parseSrtTime(a)
    const end = parseSrtTime(z)
    const body = lines
      .slice(ti + 1)
      .join('\n')
      .replace(/<[^>]*>/g, '')
      .replace(/\{\\[^}]*\}/g, '')
      .trim()
    if (start === null || end === null || end <= start || !body) continue
    out.push({ id: newEditId('cue'), start: r3(start + offset), end: r3(end + offset), text: body.slice(0, 400), kind: 'SUBTITLE', speaker: 'none' })
    if (out.length >= 3000) break
  }
  return out
}

// ───────────────────────── ASS（FFmpeg で焼き込む） ─────────────────────────

/** #RRGGBB → ASS の &HAABBGGRR（alpha 0 = 不透明） */
function assColor(hex: string, alpha = 0) {
  const h = hex.replace('#', '')
  const a = alpha.toString(16).padStart(2, '0')
  return `&H${a}${h.slice(4, 6)}${h.slice(2, 4)}${h.slice(0, 2)}`.toUpperCase()
}

function assTime(sec: number) {
  const cs = Math.max(0, Math.round(sec * 100))
  const h = Math.floor(cs / 360000)
  const m = Math.floor((cs % 360000) / 6000)
  const s = Math.floor((cs % 6000) / 100)
  return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(cs % 100).padStart(2, '0')}`
}

/** 本文を ASS 用に変換（{ } は override タグになるので全角に、** で強調色） */
function assText(text: string, style: SubtitleStyle) {
  const esc = text.replace(/\\/g, '＼').replace(/\{/g, '｛').replace(/\}/g, '｝')
  let on = false
  return esc
    .split('**')
    .map((seg, i) => {
      if (i === 0) return seg
      on = !on
      return (on ? `{\\c${assColor(style.highlight)}}` : '{\\r}') + seg
    })
    .join('')
    .replace(/\n/g, '\\N')
}

export interface AssOptions {
  width: number
  height: number
  /** 確認用（DRAFT）書き出しの透かし。公開不可の素材を含む場合など */
  watermark?: string
  /** false なら字幕は入れない（透かしだけ） */
  includeCues?: boolean
}

export function toASS(cues: SubtitleCue[], style: SubtitleStyle, o: AssOptions): string {
  // 1080p 基準のサイズを出力解像度に合わせる（Shorts は 1080×1920 なので短辺基準で等倍）
  const scale = Math.min(o.width, o.height) / 1080
  const size = Math.round(style.size * scale)
  const align = style.position === 'TOP' ? 8 : style.position === 'MIDDLE' ? 5 : 2
  const marginV = Math.round((style.position === 'MIDDLE' ? 0 : 70) * scale)
  const marginH = Math.round(80 * scale)
  const box = style.background === 'BOX'
  const borderStyle = box ? 3 : 1
  const outline = box ? Math.round(10 * scale) : style.background === 'SHADOW' ? Math.max(1, Math.round(2.5 * scale)) : 0
  const shadow = style.background === 'SHADOW' ? Math.max(1, Math.round(1.5 * scale)) : 0
  const back = box ? assColor('#080B12', 0x50) : assColor('#000000', 0x80)
  const outlineColor = box ? assColor('#080B12', 0x50) : assColor('#000000', 0x60)
  const telopSize = Math.round(size * 1.25)
  const markSize = Math.round(26 * scale)
  const fmt = 'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding'
  const st = (name: string, sz: number, prim: string, alignment: number, mv: number, bs: number, ol: number, sh: number, bold = 0) =>
    `Style: ${name},${style.font},${sz},${prim},${prim},${outlineColor},${back},${bold},0,0,0,100,100,${Math.round(sz * 0.02)},0,${bs},${ol},${sh},${alignment},${marginH},${marginH},${mv},1`
  const events = (o.includeCues === false ? [] : cues)
    .slice()
    .sort((a, b) => a.start - b.start)
    .map((c) => `Dialogue: ${c.kind === 'TELOP' ? 1 : 0},${assTime(c.start)},${assTime(c.end)},${c.kind === 'TELOP' ? 'Telop' : 'Sub'},,0,0,0,,${assText(c.text, style)}`)
  if (o.watermark) {
    events.push(`Dialogue: 2,${assTime(0)},${assTime(EDIT_MAX_HOURS * 3600)},Mark,,0,0,0,,${assText(o.watermark, style)}`)
  }
  return [
    '[Script Info]',
    '; THE ORIGIN STUDIO — ORIGIN EDITOR',
    'ScriptType: v4.00+',
    `PlayResX: ${o.width}`,
    `PlayResY: ${o.height}`,
    'WrapStyle: 2',
    'ScaledBorderAndShadow: yes',
    'YCbCr Matrix: TV.709',
    '',
    '[V4+ Styles]',
    fmt,
    st('Sub', size, assColor(style.color), align, marginV, borderStyle, outline, shadow),
    st('Telop', telopSize, assColor(style.color), 7, Math.round(90 * scale), 1, Math.max(1, Math.round(2 * scale)), Math.max(1, Math.round(1.5 * scale)), 1),
    st('Mark', markSize, assColor('#FF5A5F', 0x20), 9, Math.round(40 * scale), 1, Math.max(1, Math.round(2 * scale)), 0, 1),
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
    ...events,
    '',
  ].join('\n')
}

