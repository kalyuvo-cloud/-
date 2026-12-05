/**
 * ORIGIN DIRECTOR — AI 解析（PHASE 5）
 *
 * 操作者が入力・貼り付けた会話テキストを Claude API で解析し、
 * テーマ・キーワード・概念・雰囲気・切替タイミングを判定して、映像の提案を提案キュー（server/director.ts）に入れる。
 *
 * - API キーは .env（ANTHROPIC_API_KEY）からサーバー側でのみ使う。ブラウザには渡さない（§17）
 * - 外部送信は「解析」を押したとき、または操作者が明示的に有効にした自動解析のときだけ
 * - 会話テキストはメモリ上のみに保持し、自動ではディスクに保存しない（リレー再起動で消える）。
 *   操作者が「ARCHIVE に保存」を押したときだけ data/archive.sqlite に保存する（PHASE 7。外部送信はしない）
 * - AI の出力は必ず convertAnalysis()（→ parseSceneCommand / parseGraphic）を通す
 * - 提案を ON AIR にするかは director が決める（ASSIST = 人間の承認 / AUTO = 安全装置つき）
 */
// SDK は最初の解析時に読み込む（リレーの起動を速く保つ）
import type Anthropic from '@anthropic-ai/sdk'
type Sdk = typeof import('@anthropic-ai/sdk').default
let sdk: Sdk | null = null
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import {
  ANALYSIS_SCHEMA,
  convertAnalysis,
  SPEAKERS,
  TRANSCRIPT_LIMITS,
  type AiAction,
  type AiConfigured,
  type AiStatus,
  type Analysis,
  type TranscriptEntry,
} from '../shared/ai.ts'
import type { Asset } from '../shared/assets.ts'
import type { GraphicSpec } from '../shared/graphics.ts'
import type { SceneCommand } from '../shared/scene.ts'
import { buildUserMessage, SYSTEM_PROMPT } from './ai-prompt.ts'

export type Effort = 'low' | 'medium' | 'high' | 'xhigh' | 'max'

export interface AiContext {
  program: SceneCommand
  graphic: GraphicSpec | null
  directorMode: 'MANUAL' | 'ASSIST' | 'AUTO'
  assets: Asset[]
}

export interface AiOptions {
  file: string
  model: string
  effort: Effort
  minIntervalSec: number
  baseURL?: string
  getContext: () => AiContext
  /** 提案キューに入れる。成功すれば提案 ID */
  propose: (command: SceneCommand, graphic: GraphicSpec | null | undefined, reason: string) => string
  onChange: (s: AiStatus) => void
  onNotice: (level: 'info' | 'warn' | 'error', message: string) => void
  /** ARCHIVE への保存（PHASE 7）。会話と解析結果を渡す。戻り値は通知文 */
  archive?: (req: { sessionId?: string; projectId?: string; topic?: string; transcript: TranscriptEntry[]; analyses: Analysis[] }) => { message: string; sessionId: string }
}

export class AiError extends Error {}

const KEEP_ANALYSES = 10
const AUTO_DEBOUNCE_MS = 2500

export class AiDirector {
  private opts: AiOptions
  private client: Anthropic | null = null
  private configured: AiConfigured
  private transcript: TranscriptEntry[] = []
  private analyses: Analysis[] = []
  private busy = false
  private queued = false
  private autoAnalyze = false
  private lastError: string | undefined
  private lastRunAt = 0
  private autoTimer: NodeJS.Timeout | undefined
  private seq = 0
  /** 直前に保存した ARCHIVE のセッション（続けて保存すると同じセッションに追記。消去でリセット） */
  private archiveSessionId: string | undefined

  constructor(opts: AiOptions) {
    this.opts = opts
    // 空の ANTHROPIC_API_KEY=（.env.example のまま）が `ant auth login` の認証を覆い隠さないようにする
    if (process.env.ANTHROPIC_API_KEY === '') delete process.env.ANTHROPIC_API_KEY
    const env = process.env
    this.configured = env.ANTHROPIC_API_KEY || env.ANTHROPIC_AUTH_TOKEN || env.ANTHROPIC_PROFILE ? 'yes' : 'unknown'
    try {
      const saved = JSON.parse(readFileSync(opts.file, 'utf8')) as { autoAnalyze?: boolean }
      this.autoAnalyze = saved.autoAnalyze === true
    } catch {
      /* 初回 */
    }
  }

  status(): AiStatus {
    return {
      configured: this.configured,
      model: this.opts.model,
      effort: this.opts.effort,
      busy: this.busy,
      autoAnalyze: this.autoAnalyze,
      minIntervalSec: this.opts.minIntervalSec,
      transcript: this.transcript.slice(-60),
      analyses: this.analyses,
      ...(this.lastError ? { lastError: this.lastError } : {}),
    }
  }

  handle(cmd: AiAction): void {
    switch (cmd.action) {
      case 'append': {
        const speaker = SPEAKERS.includes(cmd.speaker) ? cmd.speaker : 'note'
        // oxlint-disable-next-line no-control-regex
        const text = String(cmd.text ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim().slice(0, TRANSCRIPT_LIMITS.entryChars)
        if (!text) throw new AiError('空のテキストは追加できません')
        this.transcript.push({ id: `t${Date.now().toString(36)}${(++this.seq).toString(36)}`, at: Date.now(), speaker, text })
        this.trim()
        this.changed()
        if (cmd.analyze) void this.analyze()
        else if (this.autoAnalyze) this.scheduleAuto()
        return
      }
      case 'remove':
        this.transcript = this.transcript.filter((e) => e.id !== cmd.id)
        this.changed()
        return
      case 'clear':
        this.transcript = []
        this.archiveSessionId = undefined
        clearTimeout(this.autoTimer)
        this.changed()
        return
      case 'analyze':
        void this.analyze()
        return
      case 'archive': {
        if (!this.opts.archive) throw new AiError('ARCHIVE が使えません')
        if (!this.transcript.length && !this.analyses.length) throw new AiError('保存する会話がありません')
        const sessionId = typeof cmd.sessionId === 'string' && cmd.sessionId ? cmd.sessionId : this.archiveSessionId
        const r = this.opts.archive({
          ...(sessionId ? { sessionId } : {}),
          ...(typeof cmd.projectId === 'string' && cmd.projectId ? { projectId: cmd.projectId } : {}),
          ...(typeof cmd.topic === 'string' ? { topic: cmd.topic } : {}),
          transcript: [...this.transcript],
          analyses: [...this.analyses],
        })
        this.archiveSessionId = r.sessionId
        this.opts.onNotice('info', r.message)
        return
      }
      case 'setAuto':
        this.autoAnalyze = cmd.enabled === true
        this.persist()
        if (!this.autoAnalyze) clearTimeout(this.autoTimer)
        this.changed()
        return
      default:
        throw new AiError('不明な操作です')
    }
  }

  /** 解析を実行する。実行中なら終了後にもう 1 回だけ実行する */
  async analyze(): Promise<Analysis | null> {
    if (!this.transcript.length) {
      this.opts.onNotice('warn', 'AI 解析: 会話テキストがありません。貼り付けまたは入力してください')
      return null
    }
    if (this.busy) {
      this.queued = true
      return null
    }
    this.busy = true
    this.lastError = undefined
    this.changed()
    const started = Date.now()
    try {
      const ctx = this.opts.getContext()
      const res = await this.call(ctx)
      const known = new Set(ctx.assets.map((a) => a.id))
      const conv = convertAnalysis(res.json, known)
      const analysis: Analysis = {
        id: `ana_${started.toString(36)}${(++this.seq).toString(36)}`,
        at: Date.now(),
        ...conv.analysis,
        model: res.model,
        durationMs: Date.now() - started,
        usage: res.usage,
      }
      if (ctx.directorMode === 'MANUAL') analysis.notProposed = 'MANUAL モードのため提案しません（解析結果のみ表示）'
      else if (!analysis.switchNow) analysis.notProposed = '今は切り替え不要と判断しました'
      else if (!conv.command) analysis.notProposed = '映像の提案に変換できませんでした'
      else {
        try {
          const reason = `${analysis.theme} — ${analysis.reason}`.slice(0, 300)
          analysis.proposalId = this.opts.propose(conv.command, conv.graphic, reason)
        } catch (e) {
          analysis.notProposed = (e as Error).message
        }
      }
      this.analyses = [analysis, ...this.analyses].slice(0, KEEP_ANALYSES)
      this.configured = 'yes'
      return analysis
    } catch (e) {
      this.lastError = this.describe(e)
      this.opts.onNotice('error', `AI 解析に失敗しました: ${this.lastError}`)
      return null
    } finally {
      this.busy = false
      this.lastRunAt = Date.now()
      this.changed()
      if (this.queued) {
        this.queued = false
        this.scheduleAuto(true)
      }
    }
  }

  dispose() {
    clearTimeout(this.autoTimer)
  }

  // ─────────────────────────

  private scheduleAuto(force = false) {
    clearTimeout(this.autoTimer)
    if (!force && !this.autoAnalyze) return
    const wait = Math.max(AUTO_DEBOUNCE_MS, this.lastRunAt + this.opts.minIntervalSec * 1000 - Date.now())
    this.autoTimer = setTimeout(() => void this.analyze(), wait)
    this.autoTimer.unref?.()
  }

  private async getClient() {
    sdk ??= (await import('@anthropic-ai/sdk')).default
    this.client ??= new sdk({ ...(this.opts.baseURL ? { baseURL: this.opts.baseURL } : {}), maxRetries: 1, timeout: 90_000 })
    return this.client
  }

  private async call(ctx: AiContext) {
    let client: Anthropic
    try {
      client = await this.getClient()
    } catch (e) {
      this.configured = 'no'
      throw e
    }
    const response = await client.beta.messages.create({
      model: this.opts.model,
      max_tokens: 16000,
      // 拒否（refusal）時はサーバー側で別モデルに切り替えて続行する
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: this.opts.effort, format: { type: 'json_schema', schema: ANALYSIS_SCHEMA } },
      // 固定のシステムプロンプトはキャッシュする（毎回変わる会話はユーザーメッセージ側）
      system: [{ type: 'text', text: SYSTEM_PROMPT, cache_control: { type: 'ephemeral' } }],
      messages: [
        {
          role: 'user',
          content: buildUserMessage({ ...ctx, previousTheme: this.analyses[0]?.theme, transcript: this.transcript }),
        },
      ],
    })
    if (response.stop_reason === 'refusal') {
      const d = (response as { stop_details?: { category?: string | null } | null }).stop_details
      throw new AiError(`Claude がこの内容の解析を辞退しました${d?.category ? `（${d.category}）` : ''}`)
    }
    if (response.stop_reason === 'max_tokens') throw new AiError('出力が上限に達しました（会話が長すぎる可能性があります）')
    const text = response.content
      .filter((b): b is Extract<typeof b, { type: 'text' }> => b.type === 'text')
      .map((b) => b.text)
      .join('')
    let json: unknown
    try {
      json = JSON.parse(text)
    } catch {
      throw new AiError('解析結果を JSON として読めませんでした')
    }
    const u = response.usage
    return {
      json,
      model: response.model,
      usage: {
        input: u.input_tokens ?? 0,
        output: u.output_tokens ?? 0,
        cacheRead: u.cache_read_input_tokens ?? 0,
        cacheWrite: u.cache_creation_input_tokens ?? 0,
      },
    }
  }

  private describe(e: unknown): string {
    const Anthropic = sdk
    if (!Anthropic) return (e as Error)?.message ?? String(e)
    if (e instanceof Anthropic.AuthenticationError) {
      this.configured = 'no'
      return 'API キーが無効です（.env の ANTHROPIC_API_KEY を確認）'
    }
    if (e instanceof Anthropic.PermissionDeniedError) return 'このモデルを使う権限がありません'
    if (e instanceof Anthropic.RateLimitError) return 'レート制限に達しました。少し待ってから再実行してください'
    if (e instanceof Anthropic.BadRequestError) return `リクエストが不正です: ${e.message}`
    if (e instanceof Anthropic.APIConnectionError) return 'Claude API に接続できません（ネットワークを確認）'
    if (e instanceof Anthropic.APIError) return `API エラー ${e.status ?? ''}: ${e.message}`
    const msg = (e as Error)?.message ?? String(e)
    if (/api.?key|credential|auth/i.test(msg)) {
      this.configured = 'no'
      return 'Claude API の認証情報がありません（.env に ANTHROPIC_API_KEY を設定）'
    }
    return msg
  }

  private trim() {
    while (this.transcript.length > TRANSCRIPT_LIMITS.entries) this.transcript.shift()
    let total = this.transcript.reduce((n, e) => n + e.text.length, 0)
    while (total > TRANSCRIPT_LIMITS.totalChars && this.transcript.length > 1) total -= this.transcript.shift()!.text.length
  }

  private changed() {
    this.opts.onChange(this.status())
  }

  private persist() {
    try {
      mkdirSync(dirname(this.opts.file), { recursive: true })
      const tmp = this.opts.file + '.tmp'
      writeFileSync(tmp, JSON.stringify({ autoAnalyze: this.autoAnalyze }, null, 2))
      renameSync(tmp, this.opts.file)
    } catch (e) {
      console.warn('[relay] AI 設定の保存に失敗:', (e as Error).message)
    }
  }
}
