import { useSyncExternalStore } from 'react'
import { RELAY_DEFAULT_PORT, RELAY_PATH } from '../../shared/protocol.ts'

/**
 * アプリ設定（localStorage 保存）。
 * 秘密情報（Claude APIキー・OBSパスワード）はここに保存しない。→ .env（サーバー側）で管理（§17）
 */
export interface Settings {
  relayUrl: string
  obsHost: string
  obsPort: number
  outputWidth: number
  outputHeight: number
  /** 左（Claude 画面）の比率。仕様既定 42% */
  leftRatio: number
  directorMode: 'MANUAL' | 'ASSIST' | 'AUTO'
  showSafeArea: boolean
  confirmBeforeStopRecording: boolean
}

export const DEFAULT_SETTINGS: Settings = {
  relayUrl: `ws://127.0.0.1:${RELAY_DEFAULT_PORT}${RELAY_PATH}`,
  obsHost: '127.0.0.1',
  obsPort: 4455,
  outputWidth: 1920,
  outputHeight: 1080,
  leftRatio: 0.42,
  directorMode: 'ASSIST',
  showSafeArea: false,
  confirmBeforeStopRecording: true,
}

const KEY = 'origin.settings.v1'
let current: Settings = load()
const listeners = new Set<() => void>()

function load(): Settings {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) return { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<Settings>) }
  } catch {
    /* ignore */
  }
  return { ...DEFAULT_SETTINGS }
}

export function getSettings(): Settings {
  return current
}

export function updateSettings(patch: Partial<Settings>) {
  current = { ...current, ...patch }
  try {
    localStorage.setItem(KEY, JSON.stringify(current))
  } catch {
    /* storage full / disabled — 設定はメモリ上で継続 */
  }
  listeners.forEach((l) => l())
}

export function resetSettings() {
  updateSettings({ ...DEFAULT_SETTINGS })
}

export function useSettings(): Settings {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => current,
  )
}

/** 出力解像度から左右のピクセル幅を計算（1920 → 806 / 1114） */
export function splitWidths(s: Pick<Settings, 'outputWidth' | 'leftRatio'>) {
  const left = Math.round(s.outputWidth * s.leftRatio)
  return { left, right: s.outputWidth - left }
}
