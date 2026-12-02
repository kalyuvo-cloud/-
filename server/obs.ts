/**
 * ObsController — OBS WebSocket v5 への接続と操作（§6-2）
 *
 * - 接続はサーバーのみ。パスワードは環境変数 OBS_WS_PASSWORD（.env）から読む
 * - 自動再接続（指数バックオフ 1s → 15s）。OBS 未起動でもアプリ全体は止まらない（§16）
 * - 録画状態・タイムコード・シーン・ソース・音声・ディスク空き容量を ObsStatus に集約して通知
 * - 録画中に空き容量が閾値を下回ったら録画を安全に停止してファイルを確定させる（録画データ保護）
 */
import { statfs } from 'node:fs/promises'
import { EventSubscription, OBSWebSocket, OBSWebSocketError } from 'obs-websocket-js/json'
import {
  CLAUDE_SOURCE_NAME,
  STUDIO_SCENE_NAME,
  VISUAL_SOURCE_NAME,
  initialObsStatus,
  mulToDb,
  trimTimecode,
  type DiskLevel,
  type MeterLevels,
  type ObsAction,
  type ObsStatus,
  type StudioLayout,
} from '../shared/obs.ts'

export interface ObsControllerOptions {
  url: string
  password?: string
  /** 空き容量の警告しきい値（GB） */
  diskWarnGB?: number
  diskCriticalGB?: number
  /** これを下回ったら録画を自動停止（GB, 0 で無効） */
  diskAutoStopGB?: number
  onStatus: (s: ObsStatus) => void
  onMeters: (m: MeterLevels) => void
  onRecordState: (e: { state: 'started' | 'stopped' | 'paused' | 'resumed'; outputPath?: string }) => void
  onNotice: (level: 'info' | 'warn' | 'error', message: string) => void
}

type OutputState = string

export class ObsController {
  private obs = new OBSWebSocket()
  private status: ObsStatus
  private opts: Required<Omit<ObsControllerOptions, 'password'>> & { password?: string }
  private retry = 0
  private retryTimer: NodeJS.Timeout | undefined
  private pollTimer: NodeJS.Timeout | undefined
  private diskTimer: NodeJS.Timeout | undefined
  private meterBuf: MeterLevels = {}
  private meterTimer: NodeJS.Timeout | undefined
  private stopped = false
  private autoStopping = false

  constructor(opts: ObsControllerOptions) {
    this.opts = { diskWarnGB: 30, diskCriticalGB: 10, diskAutoStopGB: 2, ...opts }
    this.status = initialObsStatus(opts.url)
    this.wire()
  }

  getStatus() {
    return this.status
  }

  start() {
    this.stopped = false
    void this.connect()
  }

  async stop() {
    this.stopped = true
    clearTimeout(this.retryTimer)
    clearInterval(this.pollTimer)
    clearInterval(this.diskTimer)
    clearInterval(this.meterTimer)
    try {
      await this.obs.disconnect()
    } catch {
      /* ignore */
    }
  }

  private set(patch: Partial<ObsStatus>) {
    this.status = { ...this.status, ...patch }
    this.opts.onStatus(this.status)
  }

  private setRec(patch: Partial<ObsStatus['recording']>) {
    this.set({ recording: { ...this.status.recording, ...patch } })
  }

  // ───────────────────────── connection ─────────────────────────

  private async connect() {
    clearTimeout(this.retryTimer)
    if (this.stopped) return
    this.set({ connection: 'connecting', error: undefined })
    try {
      await this.obs.connect(this.opts.url, this.opts.password || undefined, {
        eventSubscriptions: EventSubscription.All | EventSubscription.InputVolumeMeters,
        rpcVersion: 1,
      })
    } catch (e) {
      const err = e as OBSWebSocketError
      // 4009 = AuthenticationFailed
      if (err.code === 4009) {
        this.set({ connection: 'auth_failed', error: 'OBS WebSocket の認証に失敗しました（.env の OBS_WS_PASSWORD を確認）' })
        // パスワード誤りは再試行しても直らないので間隔を長くする
        this.schedule(30000)
        return
      }
      this.set({ connection: 'disconnected', error: friendlyError(err) })
      this.schedule()
      return
    }
    this.retry = 0
    try {
      await this.refreshAll()
      this.set({ connection: 'connected', error: undefined })
      this.opts.onNotice('info', `OBS に接続しました（${this.status.obsVersion ?? ''}）`)
    } catch (e) {
      this.set({ connection: 'connected', error: `初期状態の取得に一部失敗: ${(e as Error).message}` })
    }
    this.startTimers()
  }

  private schedule(ms?: number) {
    if (this.stopped) return
    const delay = ms ?? Math.min(15000, 1000 * 2 ** this.retry++)
    this.retryTimer = setTimeout(() => void this.connect(), delay)
  }

  private startTimers() {
    clearInterval(this.pollTimer)
    clearInterval(this.diskTimer)
    clearInterval(this.meterTimer)
    this.pollTimer = setInterval(() => void this.pollRecord(), 1000)
    this.diskTimer = setInterval(() => void this.checkDisk(), 10000)
    void this.checkDisk()
    this.meterTimer = setInterval(() => {
      if (Object.keys(this.meterBuf).length) {
        this.opts.onMeters(this.meterBuf)
        this.meterBuf = {}
      }
    }, 100)
  }

  private wire() {
    const obs = this.obs
    obs.on('ConnectionClosed', (err) => {
      clearInterval(this.pollTimer)
      clearInterval(this.diskTimer)
      clearInterval(this.meterTimer)
      if (this.stopped) return
      if (this.status.connection === 'auth_failed') return
      const wasRecording = this.status.recording.active
      this.set({ connection: 'disconnected', error: friendlyError(err), sceneItems: [], audio: [] })
      if (wasRecording) {
        // OBS 自体は録画を続けている可能性が高い。ここでは何も止めない。
        this.opts.onNotice('warn', 'OBS との接続が切れました。OBS 側の録画は継続している可能性があります。OBS を確認してください。')
      }
      this.schedule()
    })
    obs.on('ExitStarted', () => this.opts.onNotice('warn', 'OBS が終了しています'))

    obs.on('RecordStateChanged', (e) => this.onRecordState(e.outputState, e.outputPath))
    obs.on('CurrentProgramSceneChanged', (e) => {
      this.set({ currentScene: e.sceneName })
      void this.refreshSceneItems()
    })
    obs.on('SceneListChanged', (e) => {
      const scenes = (e.scenes as { sceneName: string; sceneIndex: number }[])
        .slice()
        .sort((a, b) => b.sceneIndex - a.sceneIndex)
        .map((s) => s.sceneName)
      this.set({ scenes, studioSceneReady: scenes.includes(STUDIO_SCENE_NAME) })
    })
    obs.on('SceneItemEnableStateChanged', (e) => {
      if (e.sceneName !== this.status.currentScene) return
      this.set({
        sceneItems: this.status.sceneItems.map((i) => (i.id === e.sceneItemId ? { ...i, enabled: e.sceneItemEnabled } : i)),
      })
    })
    obs.on('SceneItemCreated', () => void this.refreshSceneItems())
    obs.on('SceneItemRemoved', () => void this.refreshSceneItems())
    obs.on('InputMuteStateChanged', (e) => {
      this.set({ audio: this.status.audio.map((a) => (a.name === e.inputName ? { ...a, muted: e.inputMuted } : a)) })
    })
    obs.on('InputVolumeChanged', (e) => {
      this.set({ audio: this.status.audio.map((a) => (a.name === e.inputName ? { ...a, volumeDb: e.inputVolumeDb } : a)) })
    })
    obs.on('InputCreated', () => void this.refreshAudio())
    obs.on('InputRemoved', () => void this.refreshAudio())
    obs.on('InputVolumeMeters', (e) => {
      for (const input of e.inputs as { inputName: string; inputLevelsMul: number[][] }[]) {
        // チャンネルごとの [magnitude, peak, inputPeak] → 最大ピーク
        let peak = 0
        for (const ch of input.inputLevelsMul ?? []) peak = Math.max(peak, ch[1] ?? 0)
        const db = mulToDb(peak)
        const prev = this.meterBuf[input.inputName] ?? -Infinity
        this.meterBuf[input.inputName] = Math.max(prev, Number.isFinite(db) ? Math.max(-60, db) : -60)
      }
    })
  }

  private onRecordState(state: OutputState, outputPath?: string | null) {
    switch (state) {
      case 'OBS_WEBSOCKET_OUTPUT_STARTING':
      case 'OBS_WEBSOCKET_OUTPUT_STOPPING':
        this.setRec({ transitioning: true })
        break
      case 'OBS_WEBSOCKET_OUTPUT_STARTED':
        this.setRec({ active: true, paused: false, transitioning: false, timecode: '00:00:00', outputPath: outputPath ?? undefined })
        this.opts.onRecordState({ state: 'started', outputPath: outputPath ?? undefined })
        break
      case 'OBS_WEBSOCKET_OUTPUT_STOPPED':
        this.setRec({ active: false, paused: false, transitioning: false, outputPath: outputPath ?? this.status.recording.outputPath })
        this.opts.onRecordState({ state: 'stopped', outputPath: outputPath ?? undefined })
        this.autoStopping = false
        break
      case 'OBS_WEBSOCKET_OUTPUT_PAUSED':
        this.setRec({ paused: true, transitioning: false })
        this.opts.onRecordState({ state: 'paused' })
        break
      case 'OBS_WEBSOCKET_OUTPUT_RESUMED':
        this.setRec({ paused: false, transitioning: false })
        this.opts.onRecordState({ state: 'resumed' })
        break
    }
  }

  // ───────────────────────── refresh ─────────────────────────

  private async refreshAll() {
    const v = await this.obs.call('GetVersion')
    this.status.obsVersion = `OBS ${v.obsVersion} / WebSocket ${v.obsWebSocketVersion}`
    const [scenes, rec, video] = await Promise.all([
      this.obs.call('GetSceneList'),
      this.obs.call('GetRecordStatus'),
      this.obs.call('GetVideoSettings'),
    ])
    const names = (scenes.scenes as { sceneName: string; sceneIndex: number }[])
      .slice()
      .sort((a, b) => b.sceneIndex - a.sceneIndex) // OBS の UI と同じ上→下の順
      .map((s) => s.sceneName)
    this.set({
      scenes: names,
      currentScene: scenes.currentProgramSceneName ?? undefined,
      studioSceneReady: names.includes(STUDIO_SCENE_NAME),
      video: {
        baseWidth: video.baseWidth,
        baseHeight: video.baseHeight,
        outputWidth: video.outputWidth,
        outputHeight: video.outputHeight,
        fps: Math.round((video.fpsNumerator / video.fpsDenominator) * 100) / 100,
      },
      recording: {
        active: rec.outputActive,
        paused: rec.outputPaused,
        transitioning: false,
        timecode: trimTimecode(rec.outputTimecode),
      },
    })
    await Promise.all([this.refreshSceneItems(), this.refreshAudio()])
  }

  private async refreshSceneItems() {
    const scene = this.status.currentScene
    if (!scene) return
    try {
      const r = await this.obs.call('GetSceneItemList', { sceneName: scene })
      const items = (r.sceneItems as { sceneItemId: number; sourceName: string; sceneItemEnabled: boolean }[]).map((i) => ({
        id: i.sceneItemId,
        name: i.sourceName,
        enabled: i.sceneItemEnabled,
      }))
      this.set({ sceneItems: items.reverse() })
    } catch {
      /* シーン切替直後の競合などは次のイベントで回復 */
    }
  }

  private async refreshAudio() {
    try {
      const { inputs } = await this.obs.call('GetInputList')
      const audio: ObsStatus['audio'] = []
      for (const i of inputs as { inputName: string }[]) {
        try {
          const [m, v] = await Promise.all([
            this.obs.call('GetInputMute', { inputName: i.inputName }),
            this.obs.call('GetInputVolume', { inputName: i.inputName }),
          ])
          audio.push({ name: i.inputName, muted: m.inputMuted, volumeDb: v.inputVolumeDb })
        } catch {
          /* 音声を持たない入力（映像のみ）は除外 */
        }
      }
      this.set({ audio })
    } catch {
      /* ignore */
    }
  }

  private async pollRecord() {
    if (!this.status.recording.active) return
    try {
      const r = await this.obs.call('GetRecordStatus')
      const tc = trimTimecode(r.outputTimecode)
      if (tc !== this.status.recording.timecode || r.outputPaused !== this.status.recording.paused || r.outputActive !== this.status.recording.active) {
        this.setRec({ timecode: tc, paused: r.outputPaused, active: r.outputActive })
      }
    } catch {
      /* ignore */
    }
  }

  private async checkDisk() {
    try {
      const { recordDirectory } = await this.obs.call('GetRecordDirectory')
      // リレーと OBS が同じ PC で動いている前提（127.0.0.1 接続時のみ意味がある）
      const st = await statfs(recordDirectory)
      const freeGB = (st.bavail * st.bsize) / 1024 ** 3
      const level: DiskLevel = freeGB < this.opts.diskCriticalGB ? 'critical' : freeGB < this.opts.diskWarnGB ? 'warn' : 'ok'
      const prev = this.status.disk.level
      this.set({ disk: { path: recordDirectory, freeGB: Math.round(freeGB * 10) / 10, level } })
      if (level !== prev && level !== 'ok') {
        this.opts.onNotice(level === 'critical' ? 'error' : 'warn', `録画先の空き容量が少なくなっています: 残り ${freeGB.toFixed(1)} GB`)
      }
      if (
        this.opts.diskAutoStopGB > 0 &&
        freeGB < this.opts.diskAutoStopGB &&
        this.status.recording.active &&
        !this.autoStopping
      ) {
        this.autoStopping = true
        this.opts.onNotice('error', `空き容量が ${this.opts.diskAutoStopGB} GB を下回ったため、録画ファイルを保護するために録画を停止しました。`)
        await this.obs.call('StopRecord')
      }
    } catch {
      this.set({ disk: { ...this.status.disk, level: 'unknown' } })
    }
  }

  // ───────────────────────── actions ─────────────────────────

  async run(cmd: ObsAction): Promise<string | undefined> {
    if (cmd.action === 'reconnect') {
      this.retry = 0
      try {
        await this.obs.disconnect()
      } catch {
        /* ignore */
      }
      void this.connect()
      return '再接続しています'
    }
    if (this.status.connection !== 'connected') throw new Error('OBS に接続されていません')
    const obs = this.obs
    switch (cmd.action) {
      case 'startRecord':
        if (this.status.recording.active) return '既に録画中です'
        await this.ensureDiskForStart()
        await obs.call('StartRecord')
        return '録画を開始しました'
      case 'stopRecord': {
        if (!this.status.recording.active) return '録画していません'
        const r = await obs.call('StopRecord')
        return `録画を停止しました: ${r.outputPath}`
      }
      case 'pauseRecord':
        await obs.call('PauseRecord')
        return '一時停止しました'
      case 'resumeRecord':
        await obs.call('ResumeRecord')
        return '録画を再開しました'
      case 'setScene':
        await obs.call('SetCurrentProgramScene', { sceneName: cmd.scene })
        return undefined
      case 'setItemEnabled':
        if (!this.status.currentScene) throw new Error('現在のシーンが不明です')
        await obs.call('SetSceneItemEnabled', {
          sceneName: this.status.currentScene,
          sceneItemId: cmd.itemId,
          sceneItemEnabled: cmd.enabled,
        })
        return undefined
      case 'setMute':
        await obs.call('SetInputMute', { inputName: cmd.input, inputMuted: cmd.muted })
        return undefined
      case 'setupStudio':
        return this.setupStudio(cmd.layout, cmd.applyVideoSettings)
    }
  }

  private async ensureDiskForStart() {
    await this.checkDisk()
    const d = this.status.disk
    if (d.level === 'critical' && d.freeGB !== undefined) {
      throw new Error(`録画先の空き容量が不足しています（残り ${d.freeGB} GB）。容量を確保してから録画してください。`)
    }
  }

  /**
   * OBS に「ORIGIN STUDIO」シーンを構成する（何度実行しても重複しない）。
   *  - 映像出力（ブラウザソース）を右側に 1:1 で配置
   *  - Claude 用のウィンドウキャプチャを左側に配置（キャプチャ対象のウィンドウはユーザーが OBS で選ぶ）
   *  - 必要ならキャンバス解像度・FPS を設定
   */
  private async setupStudio(layout: StudioLayout, applyVideo: boolean): Promise<string> {
    const obs = this.obs
    const done: string[] = []
    const rightWidth = layout.width - layout.leftWidth

    if (applyVideo) {
      if (this.status.recording.active) throw new Error('録画中はキャンバス解像度を変更できません')
      const v = this.status.video
      if (!v || v.baseWidth !== layout.width || v.baseHeight !== layout.height || v.outputWidth !== layout.width || v.fps !== 30) {
        await obs.call('SetVideoSettings', {
          baseWidth: layout.width,
          baseHeight: layout.height,
          outputWidth: layout.width,
          outputHeight: layout.height,
          fpsNumerator: 30,
          fpsDenominator: 1,
        })
        this.set({ video: { baseWidth: layout.width, baseHeight: layout.height, outputWidth: layout.width, outputHeight: layout.height, fps: 30 } })
        done.push(`キャンバス ${layout.width}×${layout.height} / 30fps`)
      }
    }

    const { scenes } = await obs.call('GetSceneList')
    if (!(scenes as { sceneName: string }[]).some((s) => s.sceneName === STUDIO_SCENE_NAME)) {
      await obs.call('CreateScene', { sceneName: STUDIO_SCENE_NAME })
      done.push(`シーン「${STUDIO_SCENE_NAME}」を作成`)
    }

    const { inputs } = await obs.call('GetInputList')
    const inputNames = new Set((inputs as { inputName: string }[]).map((i) => i.inputName))
    const { sceneItems } = await obs.call('GetSceneItemList', { sceneName: STUDIO_SCENE_NAME })
    const inScene = new Map((sceneItems as { sourceName: string; sceneItemId: number }[]).map((i) => [i.sourceName, i.sceneItemId]))

    // ── Claude 公式画面（ウィンドウキャプチャ） ──
    let claudeId = inScene.get(CLAUDE_SOURCE_NAME)
    if (claudeId === undefined) {
      if (inputNames.has(CLAUDE_SOURCE_NAME)) {
        claudeId = (await obs.call('CreateSceneItem', { sceneName: STUDIO_SCENE_NAME, sourceName: CLAUDE_SOURCE_NAME })).sceneItemId
      } else {
        const kind = await this.pickCaptureKind()
        if (kind) {
          claudeId = (
            await obs.call('CreateInput', {
              sceneName: STUDIO_SCENE_NAME,
              inputName: CLAUDE_SOURCE_NAME,
              inputKind: kind,
              inputSettings: kind === 'window_capture' ? { method: 2, cursor: false, client_area: true } : {},
            })
          ).sceneItemId
          done.push(`「${CLAUDE_SOURCE_NAME}」(${kind}) を追加 — OBS でキャプチャするブラウザウィンドウを選択してください`)
        } else {
          done.push('ウィンドウキャプチャの種類が見つかりませんでした。Claude 画面のソースは手動で追加してください')
        }
      }
    }
    if (claudeId !== undefined) {
      await obs.call('SetSceneItemTransform', {
        sceneName: STUDIO_SCENE_NAME,
        sceneItemId: claudeId,
        sceneItemTransform: {
          positionX: 0,
          positionY: 0,
          alignment: 5, // top-left
          boundsType: 'OBS_BOUNDS_SCALE_INNER',
          boundsAlignment: 5,
          boundsWidth: layout.leftWidth,
          boundsHeight: layout.height,
        },
      })
    }

    // ── ORIGIN VISUAL（ブラウザソース） ──
    const browserSettings = {
      url: layout.outputUrl,
      width: rightWidth,
      height: layout.height,
      fps_custom: true,
      fps: 30,
      reroute_audio: false,
      shutdown: false,
      restart_when_active: false,
    }
    let visualId = inScene.get(VISUAL_SOURCE_NAME)
    if (inputNames.has(VISUAL_SOURCE_NAME)) {
      await obs.call('SetInputSettings', { inputName: VISUAL_SOURCE_NAME, inputSettings: browserSettings })
      if (visualId === undefined) {
        visualId = (await obs.call('CreateSceneItem', { sceneName: STUDIO_SCENE_NAME, sourceName: VISUAL_SOURCE_NAME })).sceneItemId
      }
      done.push(`「${VISUAL_SOURCE_NAME}」の設定を更新 (${rightWidth}×${layout.height})`)
    } else {
      visualId = (
        await obs.call('CreateInput', {
          sceneName: STUDIO_SCENE_NAME,
          inputName: VISUAL_SOURCE_NAME,
          inputKind: 'browser_source',
          inputSettings: browserSettings,
        })
      ).sceneItemId
      done.push(`「${VISUAL_SOURCE_NAME}」(ブラウザソース ${rightWidth}×${layout.height}) を追加`)
    }
    await obs.call('SetSceneItemTransform', {
      sceneName: STUDIO_SCENE_NAME,
      sceneItemId: visualId,
      sceneItemTransform: {
        positionX: layout.leftWidth,
        positionY: 0,
        alignment: 5,
        scaleX: 1,
        scaleY: 1,
        boundsType: 'OBS_BOUNDS_NONE',
      },
    })

    await obs.call('SetCurrentProgramScene', { sceneName: STUDIO_SCENE_NAME })
    this.set({ studioSceneReady: true })
    return done.length ? done.join(' / ') : '構成済みです（変更なし）'
  }

  private async pickCaptureKind(): Promise<string | undefined> {
    try {
      const { inputKinds } = await this.obs.call('GetInputKindList', { unversioned: true })
      const kinds = inputKinds as string[]
      // Windows: window_capture / Linux: xcomposite_input / macOS: screen_capture
      return ['window_capture', 'xcomposite_input', 'screen_capture', 'monitor_capture'].find((k) => kinds.includes(k))
    } catch {
      return undefined
    }
  }
}

function friendlyError(e: unknown): string {
  const msg = (e as Error)?.message ?? String(e)
  if (/ECONNREFUSED|connect|1006/.test(msg) || (e as OBSWebSocketError)?.code === 1006) {
    return 'OBS に接続できません（OBS が起動していないか、WebSocket サーバーが無効です）'
  }
  return msg || '接続が切断されました'
}
