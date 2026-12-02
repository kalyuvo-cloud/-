import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { RecordingLog } from '../server/recordings.ts'
import { DEFAULT_SCENE } from '../shared/scene.ts'

const scene = (subject: string) => ({ ...DEFAULT_SCENE, scene: { ...DEFAULT_SCENE.scene, subject } })

describe('RecordingLog', () => {
  const dir = mkdtempSync(join(tmpdir(), 'origin-reclog-'))
  afterEach(() => vi.useRealTimers())

  it('scene times are file positions (paused time excluded)', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-02T10:00:00Z'))
    const log = new RecordingLog(join(dir, 'a.json'), () => {})
    log.start('C:/Videos/a.mkv', scene('VOID'))
    vi.advanceTimersByTime(10_000)
    log.event('paused')
    vi.advanceTimersByTime(60_000) // 一時停止中
    log.logScene(scene('BIG_BANG')) // 一時停止中の切替 → 再開位置に置かれる
    log.event('resumed')
    vi.advanceTimersByTime(5_000)
    log.logScene(scene('TIME'))
    log.stop(undefined)
    const r = log.list()[0]
    expect(r.scenes.map((s) => [s.subject, s.t_ms])).toEqual([
      ['VOID', 0],
      ['BIG_BANG', 10_000],
      ['TIME', 15_000],
    ])
    expect(r.duration_ms).toBe(15_000)
    expect(r.filename).toBe('a.mkv')
    expect(r.status).toBe('completed')
  })

  it('marks an entry interrupted if OBS is no longer recording after a relay restart', () => {
    const file = join(dir, 'b.json')
    const log = new RecordingLog(file, () => {})
    log.start(undefined, scene('VOID'))
    // relay が落ちて再起動した想定
    const again = new RecordingLog(file, () => {})
    expect(again.isRecording()).toBe(true)
    again.reconcile(false, scene('VOID'))
    expect(again.list()[0].status).toBe('interrupted')
    expect(again.isRecording()).toBe(false)
  })

  it('attaches to a recording that OBS started before the relay', () => {
    const log = new RecordingLog(join(dir, 'c.json'), () => {})
    log.reconcile(true, scene('VOID'))
    expect(log.isRecording()).toBe(true)
    expect(log.list()[0].events[0].type).toBe('attached_to_running_recording')
  })

  it('cleanup', () => rmSync(dir, { recursive: true, force: true }))
})
