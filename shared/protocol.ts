/**
 * Control ⇄ Output 間のメッセージ（ローカルリレー / BroadcastChannel 共通）
 *
 * 操作パネル(index.html)と映像出力(output.html, OBSブラウザソース)は別プロセスで動くため、
 * 状態は「リレー」が保持し、全クライアントへ配信する。
 */
import type { MeterLevels, ObsAction, ObsStatus, RecordingEntry } from './obs.ts'
import type { SceneCommand } from './scene.ts'

export const RELAY_DEFAULT_PORT = 4317
export const RELAY_PATH = '/relay'

export type ClientRole = 'control' | 'output' | 'preview'

export interface StudioState {
  /** 現在 ON AIR の映像 */
  program: SceneCommand
  /** 変更ごとに増える。古いメッセージを無視するために使う */
  revision: number
  updatedAt: number
}

export type ClientMessage =
  | { type: 'hello'; role: ClientRole }
  | { type: 'take'; command: SceneCommand }
  | { type: 'overlay'; overlay: SceneCommand['overlay'] }
  | { type: 'obs'; requestId: string; command: ObsAction }
  /** 映像出力からの障害報告（素材の読み込み失敗など）。操作パネルに通知される */
  | { type: 'report'; level: 'warn' | 'error'; message: string }

export type ServerMessage =
  | { type: 'state'; state: StudioState }
  | { type: 'peers'; peers: Record<ClientRole, number> }
  | { type: 'obs'; status: ObsStatus }
  | { type: 'obs-result'; requestId: string; ok: boolean; error?: string; message?: string }
  | { type: 'meters'; levels: MeterLevels }
  | { type: 'recordings'; recordings: RecordingEntry[] }
  | { type: 'notice'; level: 'info' | 'warn' | 'error'; message: string }
  | { type: 'assets-changed' }
