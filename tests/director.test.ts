import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Director, DirectorError } from '../server/director.ts'
import type { Proposal } from '../shared/director.ts'

let dir: string
let clock = 1_000_000
let taken: Proposal[]
let d: Director

function make(file = join(dir, 'director.json'), guard?: (p: Proposal) => string | null) {
  taken = []
  return new Director({ file, take: (p) => taken.push(p), onChange: () => {}, now: () => clock, autoGuard: guard })
}
const cmd = (subject: string, extra: Record<string, unknown> = {}) => ({ scene: { subject }, ...extra })

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'origin-director-'))
  clock = 1_000_000
})
afterEach(() => {
  d?.dispose()
  rmSync(dir, { recursive: true, force: true })
})

describe('Director', () => {
  it('MANUAL rejects proposals', () => {
    d = make()
    d.handle({ action: 'setMode', mode: 'MANUAL' })
    expect(() => d.propose(cmd('A'))).toThrow(DirectorError)
  })

  it('ASSIST queues until a human approves', () => {
    d = make()
    expect(d.status().mode).toBe('ASSIST')
    const p = d.propose(cmd('A'), undefined, '会話で宇宙の始まりが話題')
    clock += 60_000
    d.tick()
    expect(taken).toHaveLength(0)
    d.handle({ action: 'approve', id: p.id })
    expect(taken.map((x) => x.command.scene.subject)).toEqual(['A'])
    expect(d.status().proposals[0].decidedBy).toBe('human')
    expect(() => d.handle({ action: 'approve', id: p.id })).toThrow(/処理済み/)
  })

  it('rejects invalid proposals with a readable error', () => {
    d = make()
    expect(() => d.propose({ nope: 1 })).toThrow(/scene/)
    expect(() => d.propose(cmd('A'), { kind: 'PIE' })).toThrow(/図解/)
  })

  it('AUTO waits for the delay, respects min interval after a human take, and can be paused', () => {
    d = make()
    d.handle({ action: 'settings', settings: { autoDelaySec: 8, minIntervalSec: 20 } })
    d.handle({ action: 'setMode', mode: 'AUTO' })
    d.noteManualTake() // 人間がたった今切り替えた
    const p = d.propose(cmd('A'))
    expect(d.status().proposals[0].autoAt).toBe(clock + 20_000)
    clock += 10_000
    d.tick()
    expect(taken).toHaveLength(0) // delay は過ぎたが min interval 内
    d.handle({ action: 'pause', paused: true })
    clock += 15_000
    d.tick()
    expect(taken).toHaveLength(0) // 一時停止中
    d.handle({ action: 'pause', paused: false })
    d.tick()
    expect(taken.map((x) => x.id)).toEqual([p.id])
    expect(d.status().proposals[0].decidedBy).toBe('auto')

    // 次の提案は前回の自動切替から min interval を空ける
    d.propose(cmd('B'))
    expect(d.status().proposals[0].autoAt).toBe(clock + 20_000)
  })

  it('AUTO holds proposals the guard refuses (source / rights) for human approval', () => {
    d = make(undefined, (p) => (p.command.source_required ? '出典が必要' : null))
    d.handle({ action: 'setMode', mode: 'AUTO' })
    const p = d.propose(cmd('A', { source_required: true }))
    clock += 30_000
    d.tick()
    expect(taken).toHaveLength(0)
    expect(d.status().proposals[0].status).toBe('held')
    d.handle({ action: 'approve', id: p.id })
    expect(taken).toHaveLength(1)
  })

  it('expires stale proposals', () => {
    d = make()
    d.propose(cmd('A'))
    clock += 91_000
    d.tick()
    expect(d.status().proposals[0].status).toBe('expired')
  })

  it('does not resume AUTO after a restart', () => {
    const file = join(dir, 'director.json')
    writeFileSync(file, JSON.stringify({ mode: 'AUTO', settings: { autoDelaySec: 1 } }))
    d = make(file)
    expect(d.status().mode).toBe('ASSIST')
    expect(d.status().settings.autoDelaySec).toBe(3) // 下限に丸める
  })
})
