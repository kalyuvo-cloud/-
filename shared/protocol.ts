/**
 * Control ⇄ Output 間のメッセージ（ローカルリレー / BroadcastChannel 共通）
 *
 * 操作パネル(index.html)と映像出力(output.html, OBSブラウザソース)は別プロセスで動くため、
 * 状態は「リレー」が保持し、全クライアントへ配信する。
 */
import type { AiAction, AiStatus } from './ai.ts'
import type { MeterLevels, ObsAction, ObsStatus, RecordingEntry } from './obs.ts'
import type { Cue, DirectorAction, DirectorStatus } from './director.ts'
import type { EditJob } from './edit.ts'
import type { GraphicSpec } from './graphics.ts'
import type { SceneCommand } from './scene.ts'

export const RELAY_DEFAULT_PORT = 4317
export const RELAY_PATH = '/relay'

export type ClientRole = 'control' | 'output' | 'preview'

export interface StudioState {
  /** 現在 ON AIR の映像 */
  program: SceneCommand
  /** ON AIR 中の図解（キーワード / 年表 / フロー / 比較）。null = 非表示 */
  graphic: GraphicSpec | null
  /** 次に出す映像の準備（CUE → TAKE 操作）。出力には映らない */
  cue: Cue | null
  /** 変更ごとに増える。古いメッセージを無視するために使う */
  revision: number
  updatedAt: number
}

export type ClientMessage =
  | { type: 'hello'; role: ClientRole }
  /** graphic: undefined = 図解はそのまま / null = 消す */
  | { type: 'take'; command: SceneCommand; graphic?: GraphicSpec | null }
  | { type: 'graphic'; graphic: GraphicSpec | null }
  | { type: 'cue'; cue: Cue | null }
  /** CUE を ON AIR にする。id が現在の CUE と違えば無視（別の操作パネルが CUE を差し替えた場合） */
  | { type: 'take-cue'; id: string }
  /** 演出モード・提案キューの操作（リレーのみ。操作パネルからのみ受け付ける） */
  | { type: 'director'; command: DirectorAction }
  /** AI 解析（PHASE 5, Claude API。公式画面の対話とは別系統）。操作パネルからのみ受け付ける */
  | { type: 'ai'; command: AiAction }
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
  | { type: 'director'; status: DirectorStatus }
  | { type: 'library-changed'; rev: number }
  | { type: 'ai'; status: AiStatus }
  /** ORIGIN EDITOR（PHASE 6）: 書き出し・プロキシ作成の進捗 */
  | { type: 'edit-jobs'; jobs: EditJob[] }
  /** 編集プロジェクトが保存された（rev = -1 は削除） */
  | { type: 'edit-changed'; id: string; rev: number }
  /** ARCHIVE（PHASE 7）のデータが変わった（操作パネルが読み直す） */
  | { type: 'archive-changed'; what: string }
