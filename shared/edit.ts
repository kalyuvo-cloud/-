/**
 * ORIGIN EDITOR（PHASE 6）— 編集プロジェクトのデータ構造と純粋関数
 *
 * 収録（OBS の録画ファイル）を切り出して並べ、字幕・テロップ・BGM・効果音を重ね、FFmpeg で書き出す。
 * 高度な編集は Premiere Pro / After Effects で行う前提で、基本的な編集・結合に絞る（§9-4）。
 *
 * 時間の単位はすべて秒。
 * - Clip.in / out … 素材（録画ファイル）内の位置
 * - SubtitleCue.start / end、AudioItem.start … 完成動画（タイムライン）上の位置
 *
 * このファイルはブラウザ・Node 双方から読むため依存ライブラリを持たない。
 */

export const EDIT_FPS = 30

export const EDIT_FORMATS = {
  LANDSCAPE: { width: 1920, height: 1080, label: 'YouTube（16:9）', spec: '1920×1080 ・ 16:9 ・ 30fps ・ MP4 / H.264' },
  SHORTS: { width: 1080, height: 1920, label: 'YouTube Shorts（9:16）', spec: '1080×1920 ・ 9:16 ・ 30fps ・ MP4 / H.264' },
} as const
export type EditFormat = keyof typeof EDIT_FORMATS

/** Shorts（縦型）での収録画面の使い方。収録は「左 = Claude 公式画面 / 右 = ORIGIN VISUAL」の横長 */
export const SHORTS_LAYOUTS = ['STACK', 'VISUAL', 'CLAUDE', 'CENTER'] as const
export type ShortsLayout = (typeof SHORTS_LAYOUTS)[number]
export const SHORTS_LAYOUT_LABEL: Record<ShortsLayout, string> = {
  STACK: '上下分割（上: Claude 画面 / 下: 映像）',
  VISUAL: '映像側のみ',
  CLAUDE: 'Claude 画面のみ',
  CENTER: '中央を切り抜き',
}

export const EDIT_TRANSITIONS = ['CUT', 'FADE', 'CROSSFADE'] as const
export type EditTransition = (typeof EDIT_TRANSITIONS)[number]
export const EDIT_TRANSITION_LABEL: Record<EditTransition, string> = { CUT: 'カット', FADE: '暗転', CROSSFADE: 'クロスフェード' }

/**
 * 音声の役割（§9-3: 人間の音声 / AI の音声 / BGM / 効果音 / 環境音 を独立して管理）。
 * CLAUDE_SCREEN = 実際の Claude 画面から出た音（録画のデスクトップ音声）。
 * AI_VOICE = 別途生成した AI 音声（読み上げ等）。両者は区別して管理する。
 */
export const AUDIO_ROLES = ['PROGRAM', 'HUMAN', 'CLAUDE_SCREEN', 'AI_VOICE', 'BGM', 'SFX', 'AMBIENCE'] as const
export type AudioRole = (typeof AUDIO_ROLES)[number]
export const AUDIO_ROLE_LABEL: Record<AudioRole, string> = {
  PROGRAM: '収録音声（ミックス）',
  HUMAN: '人間の音声',
  CLAUDE_SCREEN: 'Claude 画面の音',
  AI_VOICE: 'AI 音声（生成）',
  BGM: 'BGM',
  SFX: '効果音',
  AMBIENCE: '環境音',
}
/** 録画ファイルの音声トラックに割り当てられる役割（NONE = 使わない） */
export const RECORDING_ROLES = ['PROGRAM', 'HUMAN', 'CLAUDE_SCREEN', 'NONE'] as const
export type RecordingRole = (typeof RECORDING_ROLES)[number]
/** タイムラインに置く音声素材の役割 */
export const ITEM_ROLES = ['BGM', 'SFX', 'AMBIENCE', 'AI_VOICE'] as const
export type ItemRole = (typeof ITEM_ROLES)[number]

export type ClipSource = { kind: 'recording'; id: string } | { kind: 'asset'; id: string }

export interface Clip {
  id: string
  source: ClipSource
  /** 素材内の開始・終了位置（秒） */
  in: number
  out: number
  /** このクリップに入るときのトランジション（先頭クリップでは無視） */
  transition: EditTransition
  transitionSec: number
  /** クリップの音量（0〜2） */
  volume: number
  /** 映像差し替え: 映像だけ素材（画像・動画）に置き換え、音声は元のまま使う */
  videoOverride?: { assetId: string }
  note?: string
}

export const SUBTITLE_KINDS = ['SUBTITLE', 'TELOP'] as const
export type SubtitleKind = (typeof SUBTITLE_KINDS)[number]
export const SPEAKER_KINDS = ['none', 'human', 'claude', 'narration'] as const
export type CueSpeaker = (typeof SPEAKER_KINDS)[number]

export interface SubtitleCue {
  id: string
  start: number
  end: number
  /** 改行で行を分ける。**強調** で強調表示 */
  text: string
  kind: SubtitleKind
  speaker: CueSpeaker
}

export interface AudioItem {
  id: string
  assetId: string
  role: ItemRole
  /** タイムライン上の開始位置 */
  start: number
  /** 素材内の開始位置 */
  in: number
  /** タイムライン上の長さ */
  duration: number
  volume: number
  fadeIn: number
  fadeOut: number
  /** 素材が短い場合に繰り返す（BGM 向け） */
  loop: boolean
}

export const SUBTITLE_POSITIONS = ['BOTTOM', 'MIDDLE', 'TOP'] as const
export type SubtitlePosition = (typeof SUBTITLE_POSITIONS)[number]
export const SUBTITLE_BACKGROUNDS = ['SHADOW', 'BOX', 'NONE'] as const
export type SubtitleBackground = (typeof SUBTITLE_BACKGROUNDS)[number]
export const SUBTITLE_FONTS = ['Yu Gothic', 'Meiryo', 'BIZ UDPGothic', 'Noto Sans JP', 'Yu Mincho', 'Noto Serif JP'] as const

/** §9-2 字幕の設定（フォント・サイズ・色・位置・背景・表示時間・行数・強調表示） */
export interface SubtitleStyle {
  font: string
  /** 文字の高さ（px, 1080p 基準） */
  size: number
  color: string
  highlight: string
  position: SubtitlePosition
  background: SubtitleBackground
  /** 1 画面の最大行数 */
  maxLines: number
  /** 1 行の最大文字数（自動分割で使う） */
  maxChars: number
  /** 1 枚の最短・最長表示時間（自動分割で使う） */
  minDuration: number
  maxDuration: number
}

export const DEFAULT_SUBTITLE_STYLE: SubtitleStyle = {
  font: 'Yu Gothic',
  size: 46,
  color: '#F5F7FA',
  highlight: '#D6B978',
  position: 'BOTTOM',
  background: 'SHADOW',
  maxLines: 2,
  maxChars: 22,
  minDuration: 1.2,
  maxDuration: 7,
}

export interface MixSetting {
  volume: number
  muted: boolean
}

export interface EditProject {
  id: string
  name: string
  rev: number
  createdAt: string
  updatedAt: string
  format: EditFormat
  shortsLayout: ShortsLayout
  /** 収録画面の左（Claude 画面）の比率。Shorts の切り抜きに使う */
  leftRatio: number
  clips: Clip[]
  subtitles: SubtitleCue[]
  subtitleStyle: SubtitleStyle
  burnSubtitles: boolean
  audio: AudioItem[]
  mix: Record<AudioRole, MixSetting>
  /** 録画ファイルの音声トラック（0 始まり）ごとの役割 */
  trackRoles: RecordingRole[]
  fadeInSec: number
  fadeOutSec: number
  notes: string
}

export const EDIT_LIMITS = { clips: 500, subtitles: 3000, audio: 300, text: 200, maxSec: 6 * 3600, tracks: 8 } as const

export function defaultMix(): Record<AudioRole, MixSetting> {
  const m = {} as Record<AudioRole, MixSetting>
  for (const r of AUDIO_ROLES) m[r] = { volume: r === 'BGM' ? 0.35 : r === 'AMBIENCE' ? 0.5 : 1, muted: false }
  return m
}

export function newEditId(prefix: string) {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`
}

export function emptyProject(name: string, id = newEditId('ed')): EditProject {
  const now = new Date().toISOString()
  return {
    id,
    name: name || '無題のプロジェクト',
    rev: 0,
    createdAt: now,
    updatedAt: now,
    format: 'LANDSCAPE',
    shortsLayout: 'STACK',
    leftRatio: 0.42,
    clips: [],
    subtitles: [],
    subtitleStyle: { ...DEFAULT_SUBTITLE_STYLE },
    burnSubtitles: true,
    audio: [],
    mix: defaultMix(),
    trackRoles: ['PROGRAM'],
    fadeInSec: 0.5,
    fadeOutSec: 1,
    notes: '',
  }
}

// ───────────────────────── 正規化（外部入力・保存データ） ─────────────────────────

const ID = /^[A-Za-z0-9_-]{1,64}$/
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const num = (v: unknown, d: number, min: number, max: number) => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : d
}
const r3 = (n: number) => Math.round(n * 1000) / 1000
const pick = <T extends string>(list: readonly T[], v: unknown, d: T): T => (typeof v === 'string' && (list as readonly string[]).includes(v) ? (v as T) : d)
// oxlint-disable-next-line no-control-regex
const clean = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, '').slice(0, max) : '')
const id = (v: unknown, prefix: string) => (typeof v === 'string' && ID.test(v) ? v : newEditId(prefix))
const color = (v: unknown, d: string) => (typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v) ? v.toUpperCase() : d)

function normClip(v: unknown): Clip | null {
  if (!isObj(v) || !isObj(v.source)) return null
  const kind = v.source.kind === 'asset' ? 'asset' : v.source.kind === 'recording' ? 'recording' : null
  const sid = typeof v.source.id === 'string' && ID.test(v.source.id) ? v.source.id : null
  if (!kind || !sid) return null
  const inn = r3(num(v.in, 0, 0, EDIT_LIMITS.maxSec))
  const out = r3(num(v.out, inn + 5, 0, EDIT_LIMITS.maxSec))
  if (out - inn < 0.1) return null
  const c: Clip = {
    id: id(v.id, 'clip'),
    source: { kind, id: sid },
    in: inn,
    out,
    transition: pick(EDIT_TRANSITIONS, v.transition, 'CUT'),
    transitionSec: r3(num(v.transitionSec, 0.5, 0.1, 3)),
    volume: r3(num(v.volume, 1, 0, 2)),
  }
  if (isObj(v.videoOverride) && typeof v.videoOverride.assetId === 'string' && ID.test(v.videoOverride.assetId)) c.videoOverride = { assetId: v.videoOverride.assetId }
  const note = clean(v.note, EDIT_LIMITS.text)
  if (note) c.note = note
  return c
}

function normCue(v: unknown): SubtitleCue | null {
  if (!isObj(v)) return null
  const text = clean(v.text, 400).trim()
  if (!text) return null
  const start = r3(num(v.start, 0, 0, EDIT_LIMITS.maxSec))
  const end = r3(num(v.end, start + 2, 0, EDIT_LIMITS.maxSec))
  if (end - start < 0.1) return null
  return { id: id(v.id, 'cue'), start, end, text, kind: pick(SUBTITLE_KINDS, v.kind, 'SUBTITLE'), speaker: pick(SPEAKER_KINDS, v.speaker, 'none') }
}

function normAudio(v: unknown): AudioItem | null {
  if (!isObj(v) || typeof v.assetId !== 'string' || !ID.test(v.assetId)) return null
  const duration = r3(num(v.duration, 10, 0.1, EDIT_LIMITS.maxSec))
  const fadeIn = r3(num(v.fadeIn, 0, 0, 30))
  const fadeOut = r3(num(v.fadeOut, 0, 0, 30))
  return {
    id: id(v.id, 'aud'),
    assetId: v.assetId,
    role: pick(ITEM_ROLES, v.role, 'BGM'),
    start: r3(num(v.start, 0, 0, EDIT_LIMITS.maxSec)),
    in: r3(num(v.in, 0, 0, EDIT_LIMITS.maxSec)),
    duration,
    volume: r3(num(v.volume, 1, 0, 2)),
    fadeIn: Math.min(fadeIn, duration / 2),
    fadeOut: Math.min(fadeOut, duration / 2),
    loop: v.loop === true,
  }
}

export function normalizeStyle(v: unknown): SubtitleStyle {
  const o = isObj(v) ? v : {}
  const d = DEFAULT_SUBTITLE_STYLE
  const minDuration = r3(num(o.minDuration, d.minDuration, 0.5, 5))
  return {
    font: clean(o.font, 60).trim() || d.font,
    size: Math.round(num(o.size, d.size, 20, 120)),
    color: color(o.color, d.color),
    highlight: color(o.highlight, d.highlight),
    position: pick(SUBTITLE_POSITIONS, o.position, d.position),
    background: pick(SUBTITLE_BACKGROUNDS, o.background, d.background),
    maxLines: Math.round(num(o.maxLines, d.maxLines, 1, 3)),
    maxChars: Math.round(num(o.maxChars, d.maxChars, 8, 40)),
    minDuration,
    maxDuration: Math.max(minDuration, r3(num(o.maxDuration, d.maxDuration, 1, 20))),
  }
}

/** 外部入力・保存データを安全な EditProject にする（不正な要素は捨てる） */
export function normalizeProject(v: unknown): EditProject {
  const o = isObj(v) ? v : {}
  const base = emptyProject(clean(o.name, 80).trim(), id(o.id, 'ed'))
  const mix = defaultMix()
  if (isObj(o.mix)) {
    for (const r of AUDIO_ROLES) {
      const m = o.mix[r]
      if (isObj(m)) mix[r] = { volume: r3(num(m.volume, mix[r].volume, 0, 2)), muted: m.muted === true }
    }
  }
  const arr = (x: unknown) => (Array.isArray(x) ? x : [])
  const subs = arr(o.subtitles)
    .slice(0, EDIT_LIMITS.subtitles)
    .map(normCue)
    .filter((c): c is SubtitleCue => c !== null)
    .sort((a, b) => a.start - b.start)
  return {
    ...base,
    rev: Math.max(0, Math.floor(num(o.rev, 0, 0, 1e9))),
    createdAt: typeof o.createdAt === 'string' ? o.createdAt.slice(0, 40) : base.createdAt,
    updatedAt: typeof o.updatedAt === 'string' ? o.updatedAt.slice(0, 40) : base.updatedAt,
    format: pick(['LANDSCAPE', 'SHORTS'] as const, o.format, 'LANDSCAPE'),
    shortsLayout: pick(SHORTS_LAYOUTS, o.shortsLayout, 'STACK'),
    leftRatio: r3(num(o.leftRatio, 0.42, 0.2, 0.8)),
    clips: arr(o.clips)
      .slice(0, EDIT_LIMITS.clips)
      .map(normClip)
      .filter((c): c is Clip => c !== null),
    subtitles: subs,
    subtitleStyle: normalizeStyle(o.subtitleStyle),
    burnSubtitles: o.burnSubtitles !== false,
    audio: arr(o.audio)
      .slice(0, EDIT_LIMITS.audio)
      .map(normAudio)
      .filter((a): a is AudioItem => a !== null),
    mix,
    trackRoles: arr(o.trackRoles).length
      ? arr(o.trackRoles)
          .slice(0, EDIT_LIMITS.tracks)
          .map((r) => pick(RECORDING_ROLES, r, 'NONE'))
      : base.trackRoles,
    fadeInSec: r3(num(o.fadeInSec, base.fadeInSec, 0, 5)),
    fadeOutSec: r3(num(o.fadeOutSec, base.fadeOutSec, 0, 5)),
    notes: clean(o.notes, 4000),
  }
}

// ───────────────────────── タイムライン計算 ─────────────────────────

export interface PlacedClip {
  clip: Clip
  index: number
  /** タイムライン上の開始・終了 */
  start: number
  end: number
  duration: number
  /** 直前のクリップと重なる長さ（クロスフェード） */
  overlap: number
  /** 暗転（FADE）の長さ。前後のクリップの端で暗くなる */
  fadeIn: number
  fadeOut: number
}

export interface Timeline {
  clips: PlacedClip[]
  duration: number
}

export const clipDuration = (c: Pick<Clip, 'in' | 'out'>) => Math.max(0, c.out - c.in)

/** トランジションの実際の長さ（短いクリップでは短く切り詰める） */
function transitionLen(prev: Clip | undefined, c: Clip): number {
  if (!prev || c.transition === 'CUT') return 0
  const lim = Math.min(clipDuration(prev), clipDuration(c)) / 2
  return r3(Math.max(0, Math.min(c.transitionSec, lim)))
}

/** クリップをタイムラインに並べる（書き出し・プレビュー・字幕の位置合わせで同じ計算を使う） */
export function computeTimeline(p: Pick<EditProject, 'clips'>): Timeline {
  const out: PlacedClip[] = []
  let t = 0
  p.clips.forEach((clip, index) => {
    const prev = p.clips[index - 1]
    const d = clipDuration(clip)
    const tl = transitionLen(prev, clip)
    const overlap = clip.transition === 'CROSSFADE' ? tl : 0
    const start = r3(t - overlap)
    const next = p.clips[index + 1]
    const nextTl = next ? transitionLen(clip, next) : 0
    out.push({
      clip,
      index,
      start,
      end: r3(start + d),
      duration: d,
      overlap,
      fadeIn: clip.transition === 'FADE' ? tl : 0,
      fadeOut: next?.transition === 'FADE' ? nextTl : 0,
    })
    t = start + d
  })
  return { clips: out, duration: r3(Math.max(0, t)) }
}

/** タイムライン上の時刻 t にあるクリップと、その素材内の位置 */
export function locate(tl: Timeline, t: number): { placed: PlacedClip; sourceTime: number } | null {
  for (let i = tl.clips.length - 1; i >= 0; i--) {
    const pc = tl.clips[i]
    if (t >= pc.start && t < pc.end + 1e-6) return { placed: pc, sourceTime: r3(pc.clip.in + (t - pc.start)) }
  }
  return null
}

/** 時刻 t でクリップを 2 つに分割する（カット）。分割できなければ null */
export function splitAt(p: EditProject, t: number): EditProject | null {
  const tl = computeTimeline(p)
  const hit = locate(tl, t)
  if (!hit) return null
  const { placed, sourceTime } = hit
  const c = placed.clip
  if (sourceTime - c.in < 0.1 || c.out - sourceTime < 0.1) return null
  const a: Clip = { ...c, out: sourceTime }
  const b: Clip = { ...c, id: newEditId('clip'), in: sourceTime, transition: 'CUT' }
  const clips = [...p.clips]
  clips.splice(placed.index, 1, a, b)
  return { ...p, clips }
}

/** 字幕を時刻順に並べ、重なりを解消する（後の字幕を優先して前の字幕を短くする） */
export function tidyCues(cues: SubtitleCue[]): SubtitleCue[] {
  const byKind = (k: SubtitleKind) => cues.filter((c) => c.kind === k).sort((a, b) => a.start - b.start)
  const fix = (list: SubtitleCue[]) =>
    list
      .map((c, i) => {
        const n = list[i + 1]
        return n && c.end > n.start ? { ...c, end: r3(Math.max(c.start + 0.1, n.start)) } : c
      })
      .filter((c) => c.end - c.start >= 0.1)
  return [...fix(byKind('SUBTITLE')), ...fix(byKind('TELOP'))].sort((a, b) => a.start - b.start)
}

/** 録画内の映像切替（シーンログ）を、クリップに含まれる範囲でタイムライン上の位置に変換 */
export function sceneMarkers(
  tl: Timeline,
  scenesByRecording: Record<string, { t: number; label: string }[]>,
): { t: number; label: string; clipId: string }[] {
  const out: { t: number; label: string; clipId: string }[] = []
  for (const pc of tl.clips) {
    if (pc.clip.source.kind !== 'recording') continue
    for (const s of scenesByRecording[pc.clip.source.id] ?? []) {
      if (s.t > pc.clip.in + 0.05 && s.t < pc.clip.out - 0.05) out.push({ t: r3(pc.start + s.t - pc.clip.in), label: s.label, clipId: pc.clip.id })
    }
  }
  return out
}

export function formatTime(sec: number, withFrames = false): string {
  const s = Math.max(0, sec)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const ss = Math.floor(s % 60)
  const base = `${h > 0 ? `${h}:` : ''}${String(m).padStart(h > 0 ? 2 : 1, '0')}:${String(ss).padStart(2, '0')}`
  return withFrames ? `${base}.${String(Math.floor((s % 1) * EDIT_FPS)).padStart(2, '0')}` : base
}

/** プロジェクト一覧用の要約 */
export interface EditSummary {
  id: string
  name: string
  format: EditFormat
  duration: number
  clips: number
  subtitles: number
  updatedAt: string
}

export function summarize(p: EditProject): EditSummary {
  return {
    id: p.id,
    name: p.name,
    format: p.format,
    duration: computeTimeline(p).duration,
    clips: p.clips.length,
    subtitles: p.subtitles.length,
    updatedAt: p.updatedAt,
  }
}

// ───────────────────────── 書き出し・素材（API の型） ─────────────────────────

/** 編集に使える録画（data/recordings.json の録画 + ffprobe の結果） */
export interface RecordingSource {
  id: string
  label: string
  filename: string
  startedAt: string
  status: string
  /** 録画ファイルが存在するか（OBS の保存先から移動・削除されていないか） */
  exists: boolean
  duration: number
  width: number
  height: number
  audioStreams: number
  /** ブラウザでのプレビュー: original = そのまま再生可 / proxy = プロキシあり / none = プロキシ作成が必要 */
  playable: 'original' | 'proxy' | 'none'
  /** 録画中の映像切替（秒） */
  scenes: { t: number; label: string }[]
}

export interface EditSources {
  recordings: RecordingSource[]
  ffmpeg: boolean
  ffprobe: boolean
  exportDir: string
}

export interface UsedAsset {
  id: string
  title: string
  credit: string
  source: string
  sourceUrl: string
  license: string
  nature: string
  publishable: boolean
  issues: string[]
  /** どこで使ったか（クリップ 2 の背景 / BGM など） */
  uses: string[]
}

/** 書き出し前の確認（§17: 公開前の権利確認。公開不可の素材は本番書き出しをブロック） */
export interface EditCheck {
  duration: number
  /** これがあると書き出せない（素材の欠損など） */
  errors: string[]
  /** 本番の書き出しを止める（確認用 DRAFT なら書き出せる） */
  blockers: string[]
  warnings: string[]
  assets: UsedAsset[]
}

export type JobState = 'queued' | 'running' | 'done' | 'failed' | 'cancelled'

export interface EditJob {
  id: string
  kind: 'export' | 'proxy'
  label: string
  projectId?: string
  recordingId?: string
  draft: boolean
  state: JobState
  step: string
  /** 0〜1 */
  progress: number
  createdAt: string
  startedAt?: string
  finishedAt?: string
  outDir?: string
  files: string[]
  error?: string
  warnings: string[]
}

export interface ExportOptions {
  /** 確認用（公開不可の素材を含んでも書き出す。透かし入り） */
  draft: boolean
  /** Premiere Pro / After Effects 用に字幕・音声を個別に保存（§9-4） */
  package: boolean
}

export const EDIT_API = '/api/edit'
export const recordingMediaUrl = (id: string) => `${EDIT_API}/recordings/${encodeURIComponent(id)}/media`

// ───────────────────────── レイアウト（書き出しとプレビューで共通） ─────────────────────────

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}
const even2 = (n: number) => Math.max(2, Math.floor(n / 2) * 2)

/** 領域（x = regionX, 幅 regionW, 高さ srcH）の中央から縦横比 aspect の矩形を切り抜く */
export function cropRegion(regionX: number, regionW: number, srcH: number, aspect: number): Rect {
  let w = regionW
  let h = w / aspect
  if (h > srcH) {
    h = srcH
    w = h * aspect
  }
  const cw = even2(w)
  const ch = even2(h)
  return { x: Math.max(0, Math.round(regionX + (regionW - cw) / 2)), y: Math.max(0, Math.round((srcH - ch) / 2)), w: cw, h: ch }
}

/**
 * 収録画面（横長）を出力のどこにどう描くか。src = 切り抜く範囲（素材の座標）、dst = 出力の座標。
 * LANDSCAPE は全体を収める（縦横比が違えば黒帯）。SHORTS は shortsLayout に従って切り抜く。
 */
export function layoutRects(
  p: Pick<EditProject, 'format' | 'shortsLayout' | 'leftRatio'>,
  sw: number,
  sh: number,
): { src: Rect; dst: Rect }[] {
  const { width: W, height: H } = EDIT_FORMATS[p.format]
  if (p.format === 'LANDSCAPE') {
    const k = Math.min(W / sw, H / sh)
    const w = sw * k
    const h = sh * k
    return [{ src: { x: 0, y: 0, w: sw, h: sh }, dst: { x: (W - w) / 2, y: (H - h) / 2, w, h } }]
  }
  const left = Math.round(sw * p.leftRatio)
  const full = { x: 0, y: 0, w: W, h: H }
  switch (p.shortsLayout) {
    case 'VISUAL':
      return [{ src: cropRegion(left, sw - left, sh, W / H), dst: full }]
    case 'CLAUDE':
      return [{ src: cropRegion(0, left, sh, W / H), dst: full }]
    case 'CENTER':
      return [{ src: cropRegion(0, sw, sh, W / H), dst: full }]
    default: {
      const half = H / 2
      return [
        { src: cropRegion(0, left, sh, W / half), dst: { x: 0, y: 0, w: W, h: half } },
        { src: cropRegion(left, sw - left, sh, W / half), dst: { x: 0, y: half, w: W, h: half } },
      ]
    }
  }
}
