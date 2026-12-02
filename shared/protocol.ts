/**
 * Control ⇄ Output 間のメッセージ（ローカルリレー / BroadcastChannel 共通）
 *
 * 操作パネル(index.html)と映像出力(output.html, OBSブラウザソース)は別プロセスで動くため、
 * 状態は「リレー」が保持し、全クライアントへ配信する。
 */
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

export type ServerMessage =
  | { type: 'state'; state: StudioState }
  | { type: 'peers'; peers: Record<ClientRole, number> }
