/**
 * ORIGIN DIRECTOR — 演出モードと提案キュー（PHASE 4 の基本構造）
 *
 * 提案（Proposal）を出すのは PHASE 5 の AI。ここは「提案をどう扱うか」だけを決める:
 *   MANUAL  提案を受け付けない
 *   ASSIST  キューに積み、人間の承認で ON AIR
 *   AUTO    カウントダウン後に自動で ON AIR（安全装置つき）
 *
 * AUTO の安全装置:
 *   - 提案から autoDelaySec 秒は待つ（その間に人間が却下・一時停止できる）
 *   - 直前の切替（人間の操作も含む）から minIntervalSec 秒は自動切替しない＝人間の操作を上書きしない
 *   - 出典が必要な提案・公開不可の素材を使う提案は自動実行せず「承認待ち（held）」にする
 *   - proposalTtlSec 秒を過ぎた未処理の提案は失効（会話から遅れた映像を出さない）
 *   - リレー再起動時に AUTO は復元せず ASSIST に戻す
 */
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import {
  DEFAULT_DIRECTOR_SETTINGS,
  DIRECTOR_MODES,
  type DirectorAction,
  type DirectorMode,
  type DirectorSettings,
  type DirectorStatus,
  type Proposal,
  type ProposalOrigin,
} from '../shared/director.ts'
import { parseGraphic, type GraphicSpec } from '../shared/graphics.ts'
import { parseSceneCommand } from '../shared/scene.ts'

const KEEP_DECIDED = 20
const MAX_PENDING = 20

export interface DirectorOptions {
  file: string
  /** 提案を ON AIR にする */
  take: (p: Proposal) => void
  onChange: (s: DirectorStatus) => void
  onNotice?: (level: 'info' | 'warn', message: string) => void
  /** AUTO で自動実行してよいか。だめなら理由を返す */
  autoGuard?: (p: Proposal) => string | null
  now?: () => number
}

export class DirectorError extends Error {}

export class Director {
  private mode: DirectorMode = 'ASSIST'
  private paused = false
  private settings: DirectorSettings = { ...DEFAULT_DIRECTOR_SETTINGS }
  private proposals: Proposal[] = []
  private lastTakeAt = 0
  private timer: NodeJS.Timeout | undefined
  private seq = 0
  private opts: DirectorOptions
  private now: () => number

  constructor(opts: DirectorOptions) {
    this.opts = opts
    this.now = opts.now ?? Date.now
    try {
      const saved = JSON.parse(readFileSync(opts.file, 'utf8')) as Partial<{ mode: string; settings: Partial<DirectorSettings> }>
      if (DIRECTOR_MODES.includes(saved.mode as DirectorMode)) this.mode = saved.mode as DirectorMode
      this.settings = clampSettings({ ...this.settings, ...saved.settings })
    } catch {
      /* 初回 */
    }
    // 安全のため、再起動後に AUTO を自動再開しない
    if (this.mode === 'AUTO') this.mode = 'ASSIST'
  }

  status(): DirectorStatus {
    return { mode: this.mode, paused: this.paused, settings: { ...this.settings }, proposals: this.proposals }
  }

  /** 人間が映像を切り替えた（シーンボタン・CUE TAKE 等）。AUTO はこの直後に上書きしない */
  noteManualTake() {
    this.lastTakeAt = this.now()
    this.schedule()
  }

  handle(cmd: DirectorAction): string {
    switch (cmd.action) {
      case 'setMode': {
        if (!DIRECTOR_MODES.includes(cmd.mode)) throw new DirectorError('不明なモードです')
        this.mode = cmd.mode
        this.paused = false
        if (cmd.mode === 'MANUAL') {
          for (const p of this.proposals) if (p.status === 'pending' || p.status === 'held') this.decide(p, 'expired')
        }
        this.persist()
        this.schedule()
        this.changed()
        return `演出モード: ${cmd.mode}`
      }
      case 'pause':
        this.paused = Boolean(cmd.paused)
        this.schedule()
        this.changed()
        return this.paused ? 'AUTO を一時停止しました' : 'AUTO を再開しました'
      case 'settings':
        this.settings = clampSettings({ ...this.settings, ...cmd.settings })
        this.persist()
        this.schedule()
        this.changed()
        return '設定を更新しました'
      case 'propose':
        return this.propose(cmd.command, cmd.graphic, cmd.reason, cmd.origin).id
      case 'approve': {
        const p = this.find(cmd.id)
        if (p.status !== 'pending' && p.status !== 'held') throw new DirectorError('この提案は処理済みです')
        this.execute(p, 'human')
        return 'ON AIR にしました'
      }
      case 'reject': {
        const p = this.find(cmd.id)
        if (p.status === 'pending' || p.status === 'held') {
          this.decide(p, 'rejected', 'human')
          this.changed()
        }
        return '却下しました'
      }
      case 'clear':
        for (const p of this.proposals) if (p.status === 'pending' || p.status === 'held') this.decide(p, 'rejected', 'human')
        this.changed()
        return '未処理の提案をすべて却下しました'
      default:
        throw new DirectorError('不明な操作です')
    }
  }

  propose(command: unknown, graphic?: unknown, reason?: unknown, origin?: ProposalOrigin): Proposal {
    if (this.mode === 'MANUAL') throw new DirectorError('MANUAL モードでは提案を受け付けません')
    const r = parseSceneCommand(command)
    if (!r.ok) throw new DirectorError(`提案を読み取れません: ${r.errors.join(' / ')}`)
    const warnings = [...r.warnings]
    let g: GraphicSpec | null | undefined
    if (graphic === null) g = null
    else if (graphic !== undefined) {
      const gr = parseGraphic(graphic)
      if (!gr.ok) throw new DirectorError(`図解を読み取れません: ${gr.errors.join(' / ')}`)
      g = gr.value
      warnings.push(...gr.warnings)
    }
    const pending = this.proposals.filter((x) => x.status === 'pending' || x.status === 'held')
    if (pending.length >= MAX_PENDING) throw new DirectorError(`未処理の提案が多すぎます（最大 ${MAX_PENDING}）`)
    const p: Proposal = {
      id: `prop_${this.now().toString(36)}${(++this.seq).toString(36)}`,
      origin: origin === 'ai' || origin === 'rundown' ? origin : 'test',
      reason: typeof reason === 'string' ? reason.slice(0, 300) : '',
      command: r.value,
      ...(g !== undefined ? { graphic: g } : {}),
      createdAt: this.now(),
      status: 'pending',
      warnings,
    }
    this.proposals.unshift(p)
    this.schedule()
    this.changed()
    return p
  }

  /** 定期処理: 失効と AUTO 実行。schedule() のタイマーから呼ばれる（テストから直接呼んでもよい） */
  tick() {
    const now = this.now()
    let dirty = false
    const ttl = this.settings.proposalTtlSec * 1000
    for (const p of this.proposals) {
      if ((p.status === 'pending' || p.status === 'held') && now - p.createdAt > ttl) {
        this.decide(p, 'expired')
        dirty = true
      }
    }
    if (this.mode === 'AUTO' && !this.paused) {
      // 古い順に 1 件だけ実行する
      const next = [...this.proposals].reverse().find((p) => p.status === 'pending')
      if (next && next.autoAt !== undefined && now >= next.autoAt) {
        const hold = this.opts.autoGuard?.(next) ?? null
        if (hold) {
          next.status = 'held'
          next.holdReason = hold
          delete next.autoAt
          this.opts.onNotice?.('warn', `AUTO: 自動実行を保留しました — ${hold}（承認すると ON AIR）`)
        } else {
          this.execute(next, 'auto')
          return
        }
        dirty = true
      }
    }
    if (dirty) this.changed()
    this.schedule()
  }

  dispose() {
    clearTimeout(this.timer)
  }

  // ─────────────────────────

  private find(id: string) {
    const p = this.proposals.find((x) => x.id === id)
    if (!p) throw new DirectorError('提案が見つかりません')
    return p
  }

  private execute(p: Proposal, by: 'human' | 'auto') {
    this.opts.take(p)
    this.lastTakeAt = this.now()
    this.decide(p, 'taken', by)
    this.schedule()
    this.changed()
  }

  private decide(p: Proposal, status: Proposal['status'], by?: 'human' | 'auto') {
    p.status = status
    p.decidedAt = this.now()
    if (by) p.decidedBy = by
    delete p.autoAt
    // 処理済みは直近 KEEP_DECIDED 件のみ保持
    const decided = this.proposals.filter((x) => x.status !== 'pending' && x.status !== 'held')
    if (decided.length > KEEP_DECIDED) {
      const drop = new Set(decided.slice(KEEP_DECIDED))
      this.proposals = this.proposals.filter((x) => !drop.has(x))
    }
  }

  /** AUTO の予定時刻を計算し、次に処理が必要な時刻にタイマーを掛ける */
  private schedule() {
    clearTimeout(this.timer)
    const now = this.now()
    const pending = this.proposals.filter((p) => p.status === 'pending')
    if (this.mode === 'AUTO' && !this.paused) {
      const oldest = pending[pending.length - 1]
      for (const p of pending) if (p !== oldest) delete p.autoAt
      if (oldest) {
        oldest.autoAt = Math.max(oldest.createdAt + this.settings.autoDelaySec * 1000, this.lastTakeAt + this.settings.minIntervalSec * 1000, now)
      }
    } else {
      for (const p of pending) delete p.autoAt
    }
    const times: number[] = []
    for (const p of this.proposals) {
      if (p.status === 'pending' || p.status === 'held') times.push(p.createdAt + this.settings.proposalTtlSec * 1000 + 1)
      if (p.autoAt !== undefined) times.push(p.autoAt)
    }
    if (!times.length) return
    const at = Math.min(...times)
    this.timer = setTimeout(() => this.tick(), Math.max(0, at - now))
    this.timer.unref?.()
  }

  private changed() {
    this.opts.onChange(this.status())
  }

  private persist() {
    try {
      mkdirSync(dirname(this.opts.file), { recursive: true })
      const tmp = this.opts.file + '.tmp'
      writeFileSync(tmp, JSON.stringify({ mode: this.mode, settings: this.settings }, null, 2))
      renameSync(tmp, this.opts.file)
    } catch (e) {
      console.warn('[relay] 演出設定の保存に失敗:', (e as Error).message)
    }
  }
}

function clampSettings(s: Partial<DirectorSettings>): DirectorSettings {
  const d = DEFAULT_DIRECTOR_SETTINGS
  const n = (v: unknown, def: number, min: number, max: number) => {
    const x = Number(v)
    return Number.isFinite(x) ? Math.min(max, Math.max(min, Math.round(x))) : def
  }
  return {
    autoDelaySec: n(s.autoDelaySec, d.autoDelaySec, 3, 120),
    minIntervalSec: n(s.minIntervalSec, d.minIntervalSec, 5, 600),
    proposalTtlSec: n(s.proposalTtlSec, d.proposalTtlSec, 15, 900),
  }
}
