/**
 * ORIGIN LIVE — OBS 連携の共有型（§6）
 * OBS へはリレー（サーバー）だけが接続する。ブラウザは状態を受け取り、操作を依頼するだけ。
 * → OBS パスワードはブラウザに渡らない（§17）
 */

export type ObsConnection = 'disabled' | 'connecting' | 'connected' | 'disconnected' | 'auth_failed'

export type DiskLevel = 'ok' | 'warn' | 'critical' | 'unknown'

export interface ObsSceneItem {
  id: number
  name: string
  enabled: boolean
}

export interface ObsAudioInput {
  name: string
  muted: boolean
  volumeDb: number
}

export interface ObsStatus {
  connection: ObsConnection
  /** 接続先（パスワードは含めない） */
  url: string
  error?: string
  obsVersion?: string
  recording: {
    active: boolean
    paused: boolean
    /** 'STARTING' | 'STOPPING' など遷移中の状態 */
    transitioning: boolean
    timecode: string
    outputPath?: string
  }
  scenes: string[]
  currentScene?: string
  /** 現在のシーンに含まれるソース */
  sceneItems: ObsSceneItem[]
  audio: ObsAudioInput[]
  disk: { path?: string; freeGB?: number; level: DiskLevel }
  video?: { baseWidth: number; baseHeight: number; outputWidth: number; outputHeight: number; fps: number }
  /** ORIGIN STUDIO シーンが OBS に存在するか */
  studioSceneReady: boolean
}

export const STUDIO_SCENE_NAME = 'ORIGIN STUDIO'
export const VISUAL_SOURCE_NAME = 'ORIGIN VISUAL'
export const CLAUDE_SOURCE_NAME = 'Claude 公式画面'

export function initialObsStatus(url = ''): ObsStatus {
  return {
    connection: 'disabled',
    url,
    recording: { active: false, paused: false, transitioning: false, timecode: '00:00:00' },
    scenes: [],
    sceneItems: [],
    audio: [],
    disk: { level: 'unknown' },
    studioSceneReady: false,
  }
}

export interface StudioLayout {
  /** 映像出力の URL（操作パネルの origin から生成） */
  outputUrl: string
  width: number
  height: number
  leftWidth: number
}

export type ObsAction =
  | { action: 'reconnect' }
  | { action: 'startRecord' }
  | { action: 'stopRecord' }
  | { action: 'pauseRecord' }
  | { action: 'resumeRecord' }
  | { action: 'setScene'; scene: string }
  | { action: 'setItemEnabled'; itemId: number; enabled: boolean }
  | { action: 'setMute'; input: string; muted: boolean }
  | { action: 'setupStudio'; layout: StudioLayout; applyVideoSettings: boolean }

export const OBS_ACTIONS = [
  'reconnect',
  'startRecord',
  'stopRecord',
  'pauseRecord',
  'resumeRecord',
  'setScene',
  'setItemEnabled',
  'setMute',
  'setupStudio',
] as const

export function isObsAction(v: unknown): v is ObsAction {
  if (typeof v !== 'object' || v === null) return false
  const a = (v as { action?: unknown }).action
  return typeof a === 'string' && (OBS_ACTIONS as readonly string[]).includes(a)
}

/** 入力名 → ピーク dBFS（-60〜0）。10Hz 程度で配信 */
export type MeterLevels = Record<string, number>

export function mulToDb(mul: number): number {
  if (!(mul > 0)) return -Infinity
  return 20 * Math.log10(mul)
}

/** OBS の 'HH:MM:SS.mmm' → 'HH:MM:SS' */
export function trimTimecode(tc: string | undefined): string {
  if (!tc) return '00:00:00'
  return tc.split('.')[0]
}

export interface RecordingEntry {
  recording_id: string
  started_at: string
  ended_at?: string
  /** 録画ファイルの長さ（ms, 一時停止中を除く） */
  duration_ms?: number
  filename?: string
  file_path?: string
  /** 録画中の映像切替ログ。t_ms は録画ファイル内の位置（一時停止中を除く）。PHASE 6 の編集で使う */
  scenes: { t_ms: number; subject: string; mode: string; title: string; knowledge?: string; asset_id?: string }[]
  events: { t_ms: number; type: string }[]
  /** 図解の表示ログ（PHASE 4）。kind = 'OFF' は図解を消した時点 */
  graphics?: { t_ms: number; kind: string; title: string; knowledge?: string }[]
  status: 'recording' | 'completed' | 'interrupted'
}
