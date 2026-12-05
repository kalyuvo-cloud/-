/**
 * ORIGIN EDITOR（PHASE 6）— 編集プロジェクトの保存、録画・素材の解決、プレビュー用プロキシ、FFmpeg 書き出し
 *
 *   data/edits/<id>.json        編集プロジェクト（rev による競合検出。削除は data/edits/.trash/ へ移動）
 *   data/proxies/<録画ID>.mp4   プレビュー用プロキシ（ブラウザで再生できない MKV 等）
 *   data/exports.json           書き出し履歴
 *   EXPORTS/<名前>_<日時>/       書き出し結果（完成動画・字幕なし版・字幕・音声 stem・クレジット）
 *
 * - 録画中は書き出し・プロキシ作成を始めない（録画データの保護を優先 / §22）
 * - 権利未確認（公開不可）の素材を含む場合、本番の書き出しはブロックし、確認用（DRAFT・透かし入り）のみ許可
 * - FFmpeg は 1 本ずつ直列に実行する
 */
import { execFile, spawn, type ChildProcess } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import { statfs } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { basename, extname, join, resolve } from 'node:path'
import { LICENSE_LABEL, NATURE_LABEL, publishIssues, type Asset } from '../shared/assets.ts'
import {
  AUDIO_ROLE_LABEL,
  AUDIO_ROLES,
  computeTimeline,
  EDIT_FORMATS,
  emptyProject,
  normalizeProject,
  summarize,
  type AudioRole,
  type EditCheck,
  type EditJob,
  type EditProject,
  type EditSources,
  type ExportOptions,
  type RecordingSource,
  type UsedAsset,
} from '../shared/edit.ts'
import type { RecordingEntry } from '../shared/obs.ts'
import { toASS, toSRT } from '../shared/subtitles.ts'
import { HttpError, type AssetLibrary } from './assets.ts'
import { buildProxy, buildRender, RenderError, roleOfTrack, type RenderMedia } from './edit-render.ts'
import { assertWritable, json, readJson, sendFile } from './http-assets.ts'

const ID = /^[A-Za-z0-9_-]{1,64}$/
const BROWSER_PLAYABLE = ['mp4', 'm4v', 'mov', 'webm']

interface ProbeResult {
  width: number
  height: number
  duration: number
  audioStreams: number
  hasVideo: boolean
}

function run(cmd: string, args: string[], timeout = 30000) {
  return new Promise<string>((res, rej) =>
    execFile(cmd, args, { timeout, windowsHide: true, maxBuffer: 8 * 1024 * 1024 }, (err, stdout) => (err ? rej(err) : res(stdout))),
  )
}

function atomicWrite(file: string, data: string) {
  const tmp = file + '.tmp'
  writeFileSync(tmp, data)
  renameSync(tmp, file)
}

export interface EditorOptions {
  dataDir: string
  exportDir: string
  assets: AssetLibrary
  recordings: () => RecordingEntry[]
  /** OBS で録画中か（録画中は重い処理を始めない） */
  isRecording: () => boolean
  onJobs: (jobs: EditJob[]) => void
  onProjectChanged: (id: string, rev: number) => void
}

export class EditorService {
  private o: EditorOptions
  private dir: string
  private proxyDir: string
  private jobsFile: string
  private probeCache = new Map<string, { key: string; r: ProbeResult }>()
  private jobs: EditJob[] = []
  private running: { job: EditJob; child: ChildProcess | null; cancelled: boolean } | null = null
  private queue: { job: EditJob; run: () => Promise<void> }[] = []
  ffmpeg: boolean | null = null
  ffprobe: boolean | null = null
  private graphFlag: string | null = null

  constructor(o: EditorOptions) {
    this.o = o
    this.dir = join(o.dataDir, 'edits')
    this.proxyDir = join(o.dataDir, 'proxies')
    this.jobsFile = join(o.dataDir, 'exports.json')
    try {
      const saved = JSON.parse(readFileSync(this.jobsFile, 'utf8')) as EditJob[]
      // 前回の終了時に実行中だったものは中断扱い
      this.jobs = (Array.isArray(saved) ? saved : []).map((j) =>
        j.state === 'running' || j.state === 'queued' ? { ...j, state: 'failed', error: 'リレーの終了で中断されました', finishedAt: j.finishedAt ?? new Date().toISOString() } : j,
      )
    } catch {
      /* 初回 */
    }
  }

  async detect() {
    if (this.ffmpeg === null) {
      try {
        const v = await run('ffmpeg', ['-hide_banner', '-version'], 8000)
        this.ffmpeg = true
        // ffmpeg 7 以降は -filter_complex_script が非推奨 → -/filter_complex（ファイルから読む）
        const m = /ffmpeg version n?(\d+)\./.exec(v)
        this.graphFlag = m && Number(m[1]) < 7 ? '-filter_complex_script' : '-/filter_complex'
      } catch {
        this.ffmpeg = false
      }
    }
    if (this.ffprobe === null) {
      try {
        await run('ffprobe', ['-version'], 8000)
        this.ffprobe = true
      } catch {
        this.ffprobe = false
      }
    }
  }

  // ───────────────────────── projects ─────────────────────────

  private file(id: string) {
    if (!ID.test(id)) throw new HttpError(404, 'not found')
    return join(this.dir, `${id}.json`)
  }

  list() {
    if (!existsSync(this.dir)) return []
    const out = []
    for (const f of readdirSync(this.dir)) {
      if (!f.endsWith('.json')) continue
      try {
        out.push(summarize(normalizeProject(JSON.parse(readFileSync(join(this.dir, f), 'utf8')))))
      } catch {
        /* 壊れたファイルは一覧に出さない */
      }
    }
    return out.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  }

  get(id: string): EditProject {
    let raw: string
    try {
      raw = readFileSync(this.file(id), 'utf8')
    } catch {
      throw new HttpError(404, 'プロジェクトが見つかりません')
    }
    return normalizeProject(JSON.parse(raw))
  }

  private save(p: EditProject) {
    mkdirSync(this.dir, { recursive: true })
    atomicWrite(this.file(p.id), JSON.stringify(p, null, 1))
    this.o.onProjectChanged(p.id, p.rev)
  }

  async create(body: unknown): Promise<EditProject> {
    const b = (typeof body === 'object' && body !== null ? body : {}) as Record<string, unknown>
    const p = emptyProject(typeof b.name === 'string' ? b.name.slice(0, 80).trim() : '')
    if (typeof b.recordingId === 'string') {
      const src = (await this.sources()).recordings.find((r) => r.id === b.recordingId)
      if (!src) throw new HttpError(404, '録画が見つかりません')
      if (!src.exists) throw new HttpError(409, '録画ファイルが見つかりません（移動または削除された可能性があります）')
      if (!p.name || p.name === '無題のプロジェクト') p.name = src.label
      if (src.duration > 0.2) p.clips.push({ id: 'clip_1', source: { kind: 'recording', id: src.id }, in: 0, out: src.duration, transition: 'CUT', transitionSec: 0.5, volume: 1 })
      // 音声トラックが 2 本以上なら OBS の標準構成（1 = マイク / 2 = デスクトップ）を仮定。画面で変更できる
      if (src.audioStreams >= 2) p.trackRoles = ['HUMAN', 'CLAUDE_SCREEN', ...Array(src.audioStreams - 2).fill('NONE')]
    }
    p.id = `ed_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
    p.rev = 1
    this.save(p)
    return p
  }

  /** rev が一致すれば保存。一致しなければ null（別の画面が先に保存した） */
  put(id: string, body: unknown): EditProject | null {
    const cur = this.get(id)
    const b = (typeof body === 'object' && body !== null ? body : {}) as Record<string, unknown>
    if (Number(b.rev) !== cur.rev) return null
    const next = normalizeProject({ ...b, id: cur.id, createdAt: cur.createdAt })
    next.rev = cur.rev + 1
    next.updatedAt = new Date().toISOString()
    this.save(next)
    return next
  }

  /** 削除はファイルを消さず .trash に移す（誤操作から戻せる） */
  remove(id: string) {
    const f = this.file(id)
    if (!existsSync(f)) throw new HttpError(404, 'プロジェクトが見つかりません')
    const trash = join(this.dir, '.trash')
    mkdirSync(trash, { recursive: true })
    renameSync(f, join(trash, `${id}_${Date.now()}.json`))
    this.o.onProjectChanged(id, -1)
  }

  // ───────────────────────── media ─────────────────────────

  private async probe(file: string): Promise<ProbeResult | null> {
    let st
    try {
      st = statSync(file)
    } catch {
      return null
    }
    const key = `${st.size}:${st.mtimeMs}`
    const c = this.probeCache.get(file)
    if (c && c.key === key) return c.r
    await this.detect()
    if (!this.ffprobe) return null
    try {
      const out = await run('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,width,height:format=duration', '-of', 'json', file], 20000)
      const j = JSON.parse(out) as { streams?: { codec_type?: string; width?: number; height?: number }[]; format?: { duration?: string } }
      const streams = j.streams ?? []
      const v = streams.find((s) => s.codec_type === 'video')
      const d = Number(j.format?.duration)
      const r: ProbeResult = {
        width: v?.width ?? 0,
        height: v?.height ?? 0,
        duration: Number.isFinite(d) ? Math.round(d * 1000) / 1000 : 0,
        audioStreams: streams.filter((s) => s.codec_type === 'audio').length,
        hasVideo: !!v,
      }
      this.probeCache.set(file, { key, r })
      return r
    } catch {
      return null
    }
  }

  private proxyPath(id: string) {
    return join(this.proxyDir, `${id}.mp4`)
  }

  async sources(): Promise<EditSources> {
    await this.detect()
    const out: RecordingSource[] = []
    for (const e of this.o.recordings()) {
      if (!e.recording_id || !ID.test(e.recording_id)) continue
      const path = e.file_path ?? ''
      const exists = !!path && existsSync(path)
      const pr = exists && e.status !== 'recording' ? await this.probe(path) : null
      const ext = extname(path).slice(1).toLowerCase()
      const scenes = (e.scenes ?? []).map((s) => ({ t: Math.round(s.t_ms) / 1000, label: s.title || s.subject }))
      out.push({
        id: e.recording_id,
        label: `${localStamp(e.started_at)} の収録`,
        filename: e.filename ?? (path ? basename(path) : ''),
        startedAt: e.started_at,
        status: e.status,
        exists,
        duration: pr?.duration ?? (e.duration_ms ? e.duration_ms / 1000 : 0),
        width: pr?.width ?? 0,
        height: pr?.height ?? 0,
        audioStreams: pr?.audioStreams ?? 0,
        playable: existsSync(this.proxyPath(e.recording_id)) ? 'proxy' : exists && BROWSER_PLAYABLE.includes(ext) ? 'original' : 'none',
        scenes,
      })
    }
    return { recordings: out, ffmpeg: !!this.ffmpeg, ffprobe: !!this.ffprobe, exportDir: this.o.exportDir }
  }

  private recordingEntry(id: string) {
    return this.o.recordings().find((e) => e.recording_id === id)
  }

  /** 書き出しに使う素材のパスと情報を集める（存在しないものはエラーに記録） */
  private async collectMedia(p: EditProject, errors: string[]): Promise<RenderMedia> {
    const media: RenderMedia = { recordings: {}, assets: {} }
    const assetIds = new Set<string>()
    for (const [i, c] of p.clips.entries()) {
      if (c.videoOverride) assetIds.add(c.videoOverride.assetId)
      if (c.source.kind === 'recording') {
        if (media.recordings[c.source.id]) continue
        const e = this.recordingEntry(c.source.id)
        const path = e?.file_path
        if (!e || !path || !existsSync(path)) {
          errors.push(`クリップ ${i + 1}: 録画ファイルが見つかりません${path ? `（${path}）` : ''}`)
          continue
        }
        if (e.status === 'recording') {
          errors.push(`クリップ ${i + 1}: この録画はまだ録画中です`)
          continue
        }
        const pr = await this.probe(path)
        if (!pr || !pr.hasVideo) {
          errors.push(`クリップ ${i + 1}: 録画ファイルを読み取れません（ffprobe が必要 / ファイル破損の可能性）`)
          continue
        }
        media.recordings[c.source.id] = { path, kind: 'video', width: pr.width, height: pr.height, duration: pr.duration, audioStreams: pr.audioStreams }
        if (c.out > pr.duration + 0.1) errors.push(`クリップ ${i + 1}: 終了位置が録画の長さ（${pr.duration.toFixed(1)} 秒）を超えています`)
      } else assetIds.add(c.source.id)
    }
    for (const a of p.audio) assetIds.add(a.assetId)
    if (assetIds.size && this.o.assets.list().length === 0) await this.o.assets.scan()
    for (const id of assetIds) {
      const a = this.o.assets.get(id)
      if (!a) {
        errors.push(`素材 ${id} がライブラリにありません`)
        continue
      }
      const path = this.o.assets.absPath(a)
      if (!existsSync(path)) {
        errors.push(`素材「${a.title || a.filename}」のファイルが見つかりません`)
        continue
      }
      const pr = a.kind === 'image' ? null : await this.probe(path)
      media.assets[id] = {
        path,
        kind: a.kind,
        width: a.width ?? pr?.width ?? 1920,
        height: a.height ?? pr?.height ?? 1080,
        duration: pr?.duration ?? a.duration ?? 0,
        audioStreams: pr?.audioStreams ?? (a.kind === 'audio' ? 1 : 0),
      }
    }
    return media
  }

  /** 書き出し前の確認（素材の欠損・権利・字幕のはみ出し） */
  async check(p: EditProject): Promise<{ check: EditCheck; media: RenderMedia }> {
    await this.detect()
    const errors: string[] = []
    const blockers: string[] = []
    const warnings: string[] = []
    if (!this.ffmpeg) errors.push('FFmpeg が見つかりません（winget install Gyan.FFmpeg）')
    const tl = computeTimeline(p)
    if (!tl.clips.length) errors.push('クリップがありません。録画を映像トラックに追加してください')
    const media = await this.collectMedia(p, errors)

    // 使っている素材（ライブラリの素材 + 録画中に ON AIR だった素材）
    const used = new Map<string, UsedAsset>()
    const markUsed = (id: string, where: string) => {
      const a: Asset | undefined = this.o.assets.get(id)
      let u = used.get(id)
      if (!u) {
        u = a
          ? {
              id,
              title: a.title || a.filename,
              credit: a.credit,
              source: a.source,
              sourceUrl: a.source_url,
              license: LICENSE_LABEL[a.license],
              nature: NATURE_LABEL[a.nature].ja,
              publishable: a.publishable,
              issues: a.publishable ? [] : publishIssues(a),
              uses: [],
            }
          : { id, title: `（不明な素材 ${id}）`, credit: '', source: '', sourceUrl: '', license: '不明', nature: '不明', publishable: false, issues: ['ライブラリにない（権利を確認できない）'], uses: [] }
        used.set(id, u)
      }
      if (!u.uses.includes(where) && u.uses.length < 12) u.uses.push(where)
    }
    for (const pc of tl.clips) {
      const c = pc.clip
      const n = `クリップ ${pc.index + 1}`
      if (c.source.kind === 'asset') markUsed(c.source.id, `${n}（映像）`)
      if (c.videoOverride) markUsed(c.videoOverride.assetId, `${n}（差し替え映像）`)
      if (c.source.kind === 'recording' && !c.videoOverride) {
        // 収録中に ON AIR だった素材（録画に映り込んでいる）
        const scenes = [...(this.recordingEntry(c.source.id)?.scenes ?? [])].sort((a, b) => a.t_ms - b.t_ms)
        let active: string | undefined
        for (const s of scenes) {
          const t = s.t_ms / 1000
          if (t <= c.in) active = s.asset_id
          else if (t < c.out) {
            if (s.asset_id) markUsed(s.asset_id, `${n}（収録中に表示）`)
          } else break
        }
        if (active) markUsed(active, `${n}（収録中に表示）`)
      }
    }
    for (const a of p.audio) markUsed(a.assetId, AUDIO_ROLE_LABEL[a.role])
    for (const u of used.values()) {
      if (!u.publishable) blockers.push(`公開不可の素材: 「${u.title}」— ${u.issues.join('・')}（${u.uses.join(' / ')}）`)
    }

    // 録画の音声トラック
    for (const [id, m] of Object.entries(media.recordings)) {
      const roles = Array.from({ length: m.audioStreams }, (_, s) => roleOfTrack(p, s, m.audioStreams))
      if (m.audioStreams === 0) warnings.push(`録画 ${id} に音声がありません`)
      else if (roles.every((r) => r === 'NONE')) warnings.push(`録画 ${id} の音声トラックがすべて「使わない」になっています`)
    }
    if (p.audio.some((a) => a.role === 'AI_VOICE')) warnings.push('AI 音声（生成）を含みます。概要欄などで AI 音声であることを明記してください')
    // 字幕
    const total = tl.duration
    const late = p.subtitles.filter((c) => c.start >= total).length
    if (late) warnings.push(`${late} 件の字幕が動画の長さ（${total.toFixed(1)} 秒）より後ろにあり、表示されません`)
    const long = p.subtitles.filter((c) => c.text.split('\n').length > p.subtitleStyle.maxLines).length
    if (long) warnings.push(`${long} 件の字幕が最大行数（${p.subtitleStyle.maxLines} 行）を超えています`)
    if (total > 0 && total < 1) errors.push('動画が短すぎます（1 秒未満）')
    if (p.format === 'SHORTS' && total > 180) warnings.push('YouTube Shorts は 3 分以内が推奨です')
    return { check: { duration: total, errors, blockers, warnings, assets: [...used.values()] }, media }
  }

  // ───────────────────────── jobs ─────────────────────────

  jobList() {
    return this.jobs.slice(0, 30)
  }

  private changed() {
    try {
      mkdirSync(this.o.dataDir, { recursive: true })
      atomicWrite(this.jobsFile, JSON.stringify(this.jobs.slice(0, 100), null, 1))
    } catch (e) {
      console.warn('[editor] 書き出し履歴の保存に失敗:', (e as Error).message)
    }
    this.o.onJobs(this.jobList())
  }

  private enqueue(job: EditJob, runFn: () => Promise<void>) {
    this.jobs.unshift(job)
    this.queue.push({ job, run: runFn })
    this.changed()
    void this.pump()
  }

  private async pump() {
    if (this.running) return
    const next = this.queue.shift()
    if (!next) return
    const { job } = next
    this.running = { job, child: null, cancelled: false }
    job.state = 'running'
    job.startedAt = new Date().toISOString()
    this.changed()
    try {
      if (this.o.isRecording()) throw new Error('OBS で録画中のため開始しませんでした（録画を優先します）。録画停止後にやり直してください')
      await next.run()
      if (this.running?.cancelled) throw new Error('キャンセルしました')
      job.state = 'done'
      job.progress = 1
      job.step = '完了'
    } catch (e) {
      const cancelled = this.running?.cancelled
      job.state = cancelled ? 'cancelled' : 'failed'
      job.error = cancelled ? 'キャンセルしました' : (e as Error).message
      job.step = cancelled ? 'キャンセル' : '失敗'
    } finally {
      job.finishedAt = new Date().toISOString()
      this.running = null
      this.changed()
      void this.pump()
    }
  }

  cancel(id: string) {
    const q = this.queue.findIndex((x) => x.job.id === id)
    if (q >= 0) {
      const [x] = this.queue.splice(q, 1)
      x.job.state = 'cancelled'
      x.job.step = 'キャンセル'
      x.job.finishedAt = new Date().toISOString()
      this.changed()
      return
    }
    if (this.running?.job.id === id) {
      this.running.cancelled = true
      this.running.child?.kill()
      return
    }
    throw new HttpError(404, '実行中のジョブではありません')
  }

  /** ffmpeg を実行し、進捗（0〜1）を報告する */
  private ffmpegRun(args: string[], cwd: string, duration: number, onProgress: (r: number) => void): Promise<void> {
    return new Promise((resolveP, reject) => {
      const child = spawn('ffmpeg', ['-progress', 'pipe:1', '-nostats', '-loglevel', 'error', ...args], { cwd, windowsHide: true })
      if (this.running) this.running.child = child
      let err = ''
      let buf = ''
      child.stdout.on('data', (d: Buffer) => {
        buf += d.toString()
        let i
        while ((i = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, i).trim()
          buf = buf.slice(i + 1)
          const m = /^out_time_(?:us|ms)=(\d+)/.exec(line)
          if (m && duration > 0) onProgress(Math.min(1, Number(m[1]) / 1e6 / duration))
        }
      })
      child.stderr.on('data', (d: Buffer) => {
        err = (err + d.toString()).slice(-4000)
      })
      child.on('error', (e) => reject(new Error(`FFmpeg を起動できません: ${e.message}`)))
      child.on('close', (code) => {
        if (this.running?.cancelled) return reject(new Error('キャンセルしました'))
        if (code === 0) resolveP()
        else reject(new Error(`FFmpeg がエラーで終了しました（code ${code}）: ${err.trim().split('\n').slice(-3).join(' / ') || '詳細不明'}`))
      })
    })
  }

  async startExport(projectId: string, opts: ExportOptions): Promise<EditJob> {
    const p = this.get(projectId)
    const { check, media } = await this.check(p)
    if (check.errors.length) throw new HttpError(400, check.errors.join('\n'))
    if (check.blockers.length && !opts.draft) {
      throw new HttpError(409, `公開不可の素材を含むため本番の書き出しはできません。素材の権利を確認するか、確認用（DRAFT）で書き出してください。\n${check.blockers.join('\n')}`)
    }
    if (this.o.isRecording()) throw new HttpError(409, 'OBS で録画中は書き出せません（録画を優先します）')
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace('T', '_').slice(0, 15)
    const safe = safeName(p.name)
    const outDir = resolve(this.o.exportDir, `${safe}_${stamp}${opts.draft ? '_DRAFT' : ''}`)
    const job: EditJob = {
      id: `job_${Date.now().toString(36)}`,
      kind: 'export',
      label: `${p.name}（${EDIT_FORMATS[p.format].label}${opts.draft ? '・確認用 DRAFT' : ''}）`,
      projectId: p.id,
      draft: opts.draft,
      state: 'queued',
      step: '待機中',
      progress: 0,
      createdAt: new Date().toISOString(),
      outDir,
      files: [],
      warnings: [...check.warnings],
    }
    this.enqueue(job, () => this.runExport(job, p, media, check, opts, safe))
    return job
  }

  private async runExport(job: EditJob, p: EditProject, media: RenderMedia, check: EditCheck, opts: ExportOptions, safe: string) {
    const { width: W, height: H } = EDIT_FORMATS[p.format]
    const total = check.duration
    const outDir = job.outDir!
    // 空き容量（H.264 約 16Mbps × 本数 + WAV stem + 余裕 1GB）
    const stemRoles = opts.package ? this.stemRoles(p, media) : []
    const videos = opts.package && p.burnSubtitles && p.subtitles.length ? 2 : 1
    const need = total * 2e6 * videos + total * 192000 * stemRoles.length + 1e9
    mkdirSync(outDir, { recursive: true })
    try {
      const fs = await statfs(outDir)
      const free = fs.bavail * fs.bsize
      if (free < need) throw new Error(`書き出し先の空き容量が足りません（必要 約 ${(need / 1e9).toFixed(1)} GB / 空き ${(free / 1e9).toFixed(1)} GB）`)
    } catch (e) {
      if ((e as Error).message.startsWith('書き出し先')) throw e
    }

    const files: string[] = []
    const write = (name: string, data: string) => {
      writeFileSync(join(outDir, name), data)
      files.push(name)
    }
    const watermark = opts.draft ? 'DRAFT ・ 確認用 ・ 公開不可' : undefined
    const hasCues = p.subtitles.length > 0
    const burn = p.burnSubtitles && hasCues
    if (burn || watermark) writeFileSync(join(outDir, 'burn.ass'), toASS(p.subtitles, p.subtitleStyle, { width: W, height: H, watermark, includeCues: burn }))
    if (watermark) writeFileSync(join(outDir, 'mark.ass'), toASS([], p.subtitleStyle, { width: W, height: H, watermark, includeCues: false }))
    if (hasCues) {
      write('subtitles.srt', toSRT(p.subtitles, 'SUBTITLE'))
      if (p.subtitles.some((c) => c.kind === 'TELOP')) write('telop.srt', toSRT(p.subtitles, 'TELOP'))
      write('subtitles.ass', toASS(p.subtitles, p.subtitleStyle, { width: W, height: H }))
    }

    // 実行計画: 完成動画 → 字幕なし版 → 音声 stem
    const steps: { label: string; weight: number; run: (prog: (r: number) => void) => Promise<void> }[] = []
    const render = async (mode: Parameters<typeof buildRender>[2], out: string, prog: (r: number) => void) => {
      const plan = buildRender(p, media, mode, out)
      const graphFile = `graph_${basename(out).replace(/[^A-Za-z0-9_.-]/g, '_')}.txt`
      writeFileSync(join(outDir, graphFile), plan.graph)
      const i = plan.args.indexOf('-map')
      const args = [...plan.args.slice(0, i), this.graphFlag ?? '-filter_complex_script', graphFile, ...plan.args.slice(i)]
      try {
        await this.ffmpegRun(args, outDir, plan.duration, prog)
      } finally {
        try {
          unlinkSync(join(outDir, graphFile))
        } catch {
          /* ignore */
        }
      }
    }
    const main = `${safe}.mp4`
    steps.push({
      label: '完成動画を書き出し中',
      weight: 6,
      run: async (prog) => {
        await render({ kind: 'video', ...(burn || watermark ? { ass: 'burn.ass' } : {}) }, main, prog)
        files.unshift(main)
      },
    })
    if (opts.package && burn) {
      const clean = `${safe}_字幕なし.mp4`
      steps.push({
        label: '字幕なし版を書き出し中（Premiere Pro 用）',
        weight: 5,
        run: async (prog) => {
          await render({ kind: 'video', ...(watermark ? { ass: 'mark.ass' } : {}), crf: 16 }, clean, prog)
          files.push(clean)
        },
      })
    }
    if (stemRoles.length) mkdirSync(join(outDir, 'stems'), { recursive: true })
    for (const role of stemRoles) {
      const name = `stems/${role.toLowerCase()}.wav`
      steps.push({
        label: `音声を個別に保存中: ${AUDIO_ROLE_LABEL[role]}`,
        weight: 1,
        run: async (prog) => {
          await render({ kind: 'stem', roles: [role] }, name, prog)
          files.push(name)
        },
      })
    }

    const totalWeight = steps.reduce((a, s) => a + s.weight, 0)
    let done = 0
    let lastEmit = 0
    for (const s of steps) {
      job.step = s.label
      this.changed()
      await s.run((r) => {
        job.progress = Math.min(0.99, (done + s.weight * r) / totalWeight)
        const now = Date.now()
        if (now - lastEmit > 500) {
          lastEmit = now
          this.o.onJobs(this.jobList())
        }
      })
      done += s.weight
      if (this.running?.cancelled) throw new Error('キャンセルしました')
    }
    for (const f of ['burn.ass', 'mark.ass']) {
      try {
        unlinkSync(join(outDir, f))
      } catch {
        /* ignore */
      }
    }

    // 仕上がりの確認（解像度・長さ）
    const pr = await this.probe(join(outDir, main))
    if (pr) {
      if (pr.width !== W || pr.height !== H) job.warnings.push(`解像度が想定と違います（${pr.width}×${pr.height}）`)
      if (Math.abs(pr.duration - total) > 0.5) job.warnings.push(`長さが想定と違います（${pr.duration.toFixed(2)} 秒 / 想定 ${total.toFixed(2)} 秒）`)
    }

    if (opts.package) {
      write('project.json', JSON.stringify(p, null, 1))
      write('credits.txt', creditsText(p, check, !!opts.draft))
      write('README.txt', packageReadme(p, files, stemRoles))
    }
    job.files = files
  }

  /** 個別保存する音声の役割（実際に鳴っているものだけ） */
  private stemRoles(p: EditProject, media: RenderMedia): AudioRole[] {
    const present = new Set<AudioRole>()
    for (const c of p.clips) {
      if (c.source.kind !== 'recording') continue
      const m = media.recordings[c.source.id]
      if (!m) continue
      for (let s = 0; s < m.audioStreams; s++) {
        const r = roleOfTrack(p, s, m.audioStreams)
        if (r !== 'NONE') present.add(r)
      }
    }
    for (const a of p.audio) present.add(a.role)
    return AUDIO_ROLES.filter((r) => present.has(r) && !p.mix[r].muted)
  }

  async startProxy(recordingId: string): Promise<EditJob> {
    await this.detect()
    if (!this.ffmpeg) throw new HttpError(400, 'FFmpeg が見つかりません')
    const e = this.recordingEntry(recordingId)
    const path = e?.file_path
    if (!e || !path || !existsSync(path)) throw new HttpError(404, '録画ファイルが見つかりません')
    if (e.status === 'recording') throw new HttpError(409, 'この録画はまだ録画中です')
    if (this.o.isRecording()) throw new HttpError(409, 'OBS で録画中はプロキシを作成しません（録画を優先します）')
    if (this.queue.some((q) => q.job.recordingId === recordingId) || this.running?.job.recordingId === recordingId) throw new HttpError(409, 'すでに作成中です')
    const pr = await this.probe(path)
    const job: EditJob = {
      id: `job_${Date.now().toString(36)}`,
      kind: 'proxy',
      label: `プレビュー用プロキシ: ${e.filename ?? basename(path)}`,
      recordingId,
      draft: false,
      state: 'queued',
      step: '待機中',
      progress: 0,
      createdAt: new Date().toISOString(),
      files: [],
      warnings: [],
    }
    this.enqueue(job, async () => {
      mkdirSync(this.proxyDir, { recursive: true })
      const out = this.proxyPath(recordingId)
      const tmp = out.replace(/\.mp4$/, '.part.mp4')
      job.step = 'プロキシを作成中'
      this.changed()
      await this.ffmpegRun(buildProxy(path, tmp, pr?.audioStreams ?? 1), this.proxyDir, pr?.duration ?? 0, (r) => {
        job.progress = r
        this.o.onJobs(this.jobList())
      })
      renameSync(tmp, out)
      job.files = [basename(out)]
    })
    return job
  }

  /** 書き出し先フォルダを OS のファイルマネージャーで開く（同じ PC 上でのみ意味がある） */
  reveal(jobId: string) {
    const j = this.jobs.find((x) => x.id === jobId)
    if (!j?.outDir || !existsSync(j.outDir)) throw new HttpError(404, 'フォルダが見つかりません')
    const [cmd, args] =
      process.platform === 'win32' ? ['explorer.exe', [j.outDir]] : process.platform === 'darwin' ? ['open', [j.outDir]] : ['xdg-open', [j.outDir]]
    const c = spawn(cmd, args, { detached: true, stdio: 'ignore', windowsHide: false })
    c.on('error', () => {})
    c.unref()
  }

  dispose() {
    this.running?.child?.kill()
  }

  // ───────────────────────── HTTP ─────────────────────────

  routes() {
    return async (req: IncomingMessage, res: ServerResponse): Promise<boolean> => {
      const url = new URL(req.url ?? '/', 'http://localhost')
      if (!url.pathname.startsWith('/api/edit/')) return false
      const parts = url.pathname.split('/').filter(Boolean).slice(2) // after api/edit
      const method = req.method ?? 'GET'
      try {
        const [a, id, sub] = parts
        if (a === 'sources' && method === 'GET') return reply(res, 200, await this.sources())
        if (a === 'jobs' && !id && method === 'GET') return reply(res, 200, { jobs: this.jobList() })
        if (a === 'jobs' && id && sub === 'cancel' && method === 'POST') {
          assertWritable(req)
          this.cancel(id)
          return reply(res, 200, { ok: true })
        }
        if (a === 'jobs' && id && sub === 'reveal' && method === 'POST') {
          assertWritable(req)
          this.reveal(id)
          return reply(res, 200, { ok: true })
        }
        if (a === 'recordings' && id && sub === 'media' && (method === 'GET' || method === 'HEAD')) {
          if (!ID.test(id)) throw new HttpError(404, 'not found')
          const proxy = this.proxyPath(id)
          if (existsSync(proxy)) return (await sendFile(req, res, proxy, 'video/mp4'), true)
          const path = this.recordingEntry(id)?.file_path
          const ext = extname(path ?? '').slice(1).toLowerCase()
          if (!path || !BROWSER_PLAYABLE.includes(ext)) throw new HttpError(409, 'プレビューにはプロキシの作成が必要です')
          return (await sendFile(req, res, path, ext === 'webm' ? 'video/webm' : 'video/mp4'), true)
        }
        if (a === 'recordings' && id && sub === 'proxy' && method === 'POST') {
          assertWritable(req)
          return reply(res, 202, await this.startProxy(id))
        }
        if (a === 'projects' && !id) {
          if (method === 'GET') return reply(res, 200, { projects: this.list() })
          if (method === 'POST') {
            assertWritable(req)
            return reply(res, 201, await this.create(await readJson(req)))
          }
        }
        if (a === 'projects' && id && !sub) {
          if (method === 'GET') return reply(res, 200, this.get(id))
          if (method === 'PUT') {
            assertWritable(req)
            const next = this.put(id, await readJson(req, 8 * 1024 * 1024))
            if (!next) return reply(res, 409, { error: '別の画面が先に保存しました。最新の内容を読み込み直してください', current: this.get(id) })
            return reply(res, 200, next)
          }
          if (method === 'DELETE') {
            assertWritable(req)
            this.remove(id)
            return reply(res, 200, { ok: true })
          }
        }
        if (a === 'projects' && id && sub === 'check' && method === 'GET') return reply(res, 200, (await this.check(this.get(id))).check)
        if (a === 'projects' && id && sub === 'export' && method === 'POST') {
          assertWritable(req)
          const b = (await readJson(req)) as Partial<ExportOptions>
          return reply(res, 202, await this.startExport(id, { draft: b.draft === true, package: b.package !== false }))
        }
        throw new HttpError(404, 'not found')
      } catch (e) {
        const status = e instanceof HttpError ? e.status : e instanceof RenderError ? 400 : 500
        if (!res.headersSent) json(res, status, { error: (e as Error).message })
        else res.destroy()
        return true
      }
    }
  }
}

/** フォルダ名・ファイル名に使える名前（日本語は残す） */
export function safeName(name: string): string {
  return (
    name
      .normalize('NFC')
      // oxlint-disable-next-line no-control-regex
      .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-')
      .replace(/\s+/g, '_')
      .replace(/^[.\-_]+|[.\s]+$/g, '')
      .slice(0, 60) || 'origin'
  )
}

function localStamp(iso: string) {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  const z = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())} ${z(d.getHours())}:${z(d.getMinutes())}`
}

function reply(res: ServerResponse, status: number, body: unknown): true {
  json(res, status, body)
  return true
}

function creditsText(p: EditProject, check: EditCheck, draft: boolean): string {
  const lines = [
    `THE ORIGIN — ${p.name}`,
    `書き出し: ${new Date().toLocaleString('ja-JP', { hour12: false })}${draft ? '（確認用 DRAFT・公開不可）' : ''}`,
    `長さ: ${check.duration.toFixed(1)} 秒 / ${EDIT_FORMATS[p.format].spec}`,
    '',
    '■ 表示について',
    '・映像内の 3D・CG・図解は内容を説明するための表現（VISUALIZATION）であり、実際の観測映像ではありません。',
    '・左側の対話は Claude 公式 Web 画面での実際の対話を収録したものです。',
    '・テロップ・図解の情報分類（確認された事実 / 科学的理論 / 仮説 / 未解明 / 哲学的解釈 / 推測）を映像内に表示しています。',
  ]
  if (p.audio.some((a) => a.role === 'AI_VOICE')) lines.push('・AI 音声（生成）を含みます。Claude 公式画面の音声とは別に生成したものです。')
  lines.push('', '■ 使用素材')
  if (!check.assets.length) lines.push('（ライブラリの素材は使用していません）')
  for (const a of check.assets) {
    lines.push(`・${a.title}`)
    if (a.credit) lines.push(`    クレジット: ${a.credit}`)
    if (a.source) lines.push(`    出典: ${a.source}${a.sourceUrl ? ` ${a.sourceUrl}` : ''}`)
    lines.push(`    ライセンス: ${a.license} / 性質: ${a.nature}${a.publishable ? '' : ` / 公開不可: ${a.issues.join('・')}`}`)
    lines.push(`    使用箇所: ${a.uses.join(' / ')}`)
  }
  lines.push('', '※ 科学的な数値・年代の出典は、収録前に確認したものを概要欄に記載してください（出典管理は PHASE 7）。', '')
  return lines.join('\n')
}

function packageReadme(p: EditProject, files: string[], stems: AudioRole[]): string {
  return [
    `THE ORIGIN STUDIO — 書き出しパッケージ: ${p.name}`,
    '',
    'Premiere Pro / After Effects で追加編集するためのファイルです（§9-4）。',
    'すべてのファイルは先頭（0 秒）がそろっています。タイムラインの 0 秒に並べてください。',
    '',
    ...files.map((f) => `  ${f}`),
    '',
    '・*_字幕なし.mp4 … 字幕を焼き込んでいない映像（音声はミックス済み）',
    '・subtitles.srt … 字幕。Premiere Pro: ファイル → 読み込み → キャプショントラックに配置',
    '・telop.srt … テロップ（ある場合）',
    '・subtitles.ass … 字幕のスタイルつき版（Aegisub などで編集可）',
    ...(stems.length ? ['・stems/*.wav … 役割ごとの音声（48kHz / 16bit）', ...stems.map((r) => `    ${r.toLowerCase()}.wav = ${AUDIO_ROLE_LABEL[r]}`)] : []),
    '・project.json … ORIGIN EDITOR の編集データ',
    '・credits.txt … 使用素材のクレジット・ライセンス（概要欄の作成に使えます）',
    '',
  ].join('\n')
}
