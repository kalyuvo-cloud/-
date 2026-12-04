/**
 * RecordingLog — 録画メタデータ（§10-3 RECORDING）と録画中の映像切替ログ
 *
 * 録画ファイル本体は OBS が書き込む。ここでは
 *   - いつ・どのファイルに録画したか
 *   - 録画開始から何ミリ秒の時点で、どのシーン/テロップを ON AIR にしたか
 * を data/recordings.json に記録する（PHASE 6 の編集で映像・テロップ・字幕の位置合わせに使う）。
 * PHASE 7 で SQLite に移行する。書き込みは一時ファイル → rename で原子的に行う。
 */
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { basename, dirname } from 'node:path'
import type { RecordingEntry } from '../shared/obs.ts'
import type { GraphicSpec } from '../shared/graphics.ts'
import type { SceneCommand } from '../shared/scene.ts'

const MAX_ENTRIES = 500

export class RecordingLog {
  private file: string
  private entries: RecordingEntry[] = []
  private current: RecordingEntry | null = null
  private startedAtMs = 0
  private pausedTotal = 0
  private pausedAt = 0
  private onChange: (list: RecordingEntry[]) => void

  constructor(file: string, onChange: (list: RecordingEntry[]) => void) {
    this.file = file
    this.onChange = onChange
    try {
      const raw = JSON.parse(readFileSync(file, 'utf8')) as RecordingEntry[]
      if (Array.isArray(raw)) this.entries = raw
    } catch {
      /* 初回 or 破損 */
    }
    // 前回リレーが録画中に終了していた場合、まだ OBS が録画中かは接続後に reconcile() で判定する
    this.current = this.entries.find((e) => e.status === 'recording') ?? null
    if (this.current) this.startedAtMs = Date.parse(this.current.started_at)
  }

  /** 録画ファイル内の位置（ms）。一時停止中の時間は含まない */
  private fileTime(now = Date.now()) {
    const end = this.pausedAt || now
    return Math.max(0, end - this.startedAtMs - this.pausedTotal)
  }

  list() {
    return this.entries
  }

  isRecording() {
    return this.current !== null
  }

  /** OBS 接続直後に呼ぶ。OBS の実際の録画状態とログを一致させる */
  reconcile(obsRecording: boolean, scene: SceneCommand, graphic: GraphicSpec | null = null) {
    if (this.current && !obsRecording) {
      this.current.status = 'interrupted'
      this.current.ended_at ??= new Date().toISOString()
      this.current.events.push({ t_ms: this.fileTime(), type: 'relay_lost_track' })
      this.current = null
      this.save()
    } else if (!this.current && obsRecording) {
      // リレー起動前から OBS が録画していた
      this.start(undefined, scene, 'attached_to_running_recording', graphic)
    }
  }

  start(outputPath: string | undefined, scene: SceneCommand, reason = 'start', graphic: GraphicSpec | null = null) {
    if (this.current) return
    this.startedAtMs = Date.now()
    this.pausedTotal = 0
    this.pausedAt = 0
    this.current = {
      recording_id: `rec_${new Date(this.startedAtMs).toISOString().replace(/[-:]/g, '').replace(/\..+/, '')}`,
      started_at: new Date(this.startedAtMs).toISOString(),
      ...(outputPath ? { file_path: outputPath, filename: basename(outputPath) } : {}),
      scenes: [],
      events: [{ t_ms: 0, type: reason }],
      status: 'recording',
    }
    this.entries.unshift(this.current)
    if (this.entries.length > MAX_ENTRIES) this.entries.length = MAX_ENTRIES
    this.logScene(scene)
    if (graphic) this.logGraphic(graphic)
  }

  event(type: string) {
    if (!this.current) return
    const now = Date.now()
    if (type === 'paused' && !this.pausedAt) this.pausedAt = now
    if (type === 'resumed' && this.pausedAt) {
      this.pausedTotal += now - this.pausedAt
      this.pausedAt = 0
    }
    this.current.events.push({ t_ms: this.fileTime(now), type })
    this.save()
  }

  logScene(scene: SceneCommand) {
    if (!this.current) return
    this.current.scenes.push({
      t_ms: this.fileTime(),
      subject: scene.scene.subject,
      mode: scene.scene.mode,
      title: scene.overlay.visible ? scene.overlay.title : '',
      ...(scene.overlay.visible && scene.overlay.knowledge ? { knowledge: scene.overlay.knowledge } : {}),
      ...(scene.scene.asset_id ? { asset_id: scene.scene.asset_id } : {}),
    })
    this.save()
  }

  logGraphic(g: GraphicSpec | null) {
    if (!this.current) return
    this.current.graphics ??= []
    this.current.graphics.push({
      t_ms: this.fileTime(),
      kind: g ? g.kind : 'OFF',
      title: g?.title ?? '',
      ...(g?.knowledge ? { knowledge: g.knowledge } : {}),
    })
    this.save()
  }

  stop(outputPath: string | undefined) {
    if (!this.current) return
    const now = Date.now()
    this.current.ended_at = new Date(now).toISOString()
    this.current.duration_ms = this.fileTime(now)
    if (outputPath) {
      this.current.file_path = outputPath
      this.current.filename = basename(outputPath)
    }
    this.current.events.push({ t_ms: this.fileTime(now), type: 'stop' })
    this.current.status = 'completed'
    this.current = null
    this.save()
  }

  private save() {
    try {
      mkdirSync(dirname(this.file), { recursive: true })
      const tmp = this.file + '.tmp'
      writeFileSync(tmp, JSON.stringify(this.entries, null, 2))
      renameSync(tmp, this.file)
    } catch (e) {
      console.warn('[relay] 録画ログの保存に失敗:', (e as Error).message)
    }
    this.onChange(this.entries)
  }
}
