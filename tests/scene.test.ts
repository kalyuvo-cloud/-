import { describe, expect, it } from 'vitest'
import { DEFAULT_SCENE, parseSceneCommand } from '../shared/scene.ts'
import { initialState, reduce } from '../shared/state.ts'

const SPEC_EXAMPLE = {
  scene: { category: 'UNIVERSE', mode: 'CINEMATIC', subject: 'EARLY_UNIVERSE', transition: 'FADE', duration: 12 },
  overlay: { title: '宇宙の誕生', subtitle: '約138億年前', visible: true },
  visual: { camera: 'SLOW_ZOOM_OUT', particles: true, lighting: 'DARK_COSMIC' },
  source_required: true,
}

describe('parseSceneCommand (§8-4, §22 AI TEST)', () => {
  it('accepts the master-spec example unchanged', () => {
    const r = parseSceneCommand(SPEC_EXAMPLE)
    expect(r.ok).toBe(true)
    if (r.ok) {
      expect(r.value).toEqual(SPEC_EXAMPLE)
      expect(r.warnings).toEqual([])
    }
  })

  it('parses JSON strings, including ```json fences from LLM output', () => {
    const r = parseSceneCommand('```json\n' + JSON.stringify(SPEC_EXAMPLE) + '\n```')
    expect(r.ok).toBe(true)
  })

  it('rejects malformed JSON without throwing', () => {
    const r = parseSceneCommand('{"scene": {')
    expect(r.ok).toBe(false)
  })

  it('rejects input without a scene block', () => {
    expect(parseSceneCommand({ overlay: {} }).ok).toBe(false)
    expect(parseSceneCommand(null).ok).toBe(false)
    expect(parseSceneCommand([]).ok).toBe(false)
  })

  it('falls back on unknown enum values and reports warnings', () => {
    const r = parseSceneCommand({ scene: { mode: 'PSYCHEDELIC', category: 'universe', transition: 'wipe' } })
    expect(r.ok).toBe(true)
    if (r.ok) {
      expect(r.value.scene.mode).toBe(DEFAULT_SCENE.scene.mode)
      expect(r.value.scene.category).toBe('UNIVERSE') // case-insensitive
      expect(r.value.scene.transition).toBe('FADE')
      expect(r.warnings.length).toBe(2)
    }
  })

  it('clamps duration and sanitises subject', () => {
    const r = parseSceneCommand({ scene: { subject: 'early universe!', duration: -5 } })
    expect(r.ok && r.value.scene.subject).toBe('EARLY_UNIVERSE_')
    expect(r.ok && r.value.scene.duration).toBe(DEFAULT_SCENE.scene.duration)
    const big = parseSceneCommand({ scene: { duration: 99999 } })
    expect(big.ok && big.value.scene.duration).toBe(600)
  })

  it('validates knowledge classification (§11)', () => {
    const ok = parseSceneCommand({ scene: {}, overlay: { title: 'x', knowledge: 'theory' } })
    expect(ok.ok && ok.value.overlay.knowledge).toBe('THEORY')
    const bad = parseSceneCommand({ scene: {}, overlay: { title: 'x', knowledge: 'FACT' } })
    expect(bad.ok && bad.value.overlay.knowledge).toBe('UNKNOWN')
  })
})

describe('reduce', () => {
  it('take increments revision and replaces program', () => {
    const s0 = initialState()
    const s1 = reduce(s0, { type: 'take', command: SPEC_EXAMPLE as never })
    expect(s1?.revision).toBe(1)
    expect(s1?.program.scene.subject).toBe('EARLY_UNIVERSE')
  })

  it('overlay changes only the overlay', () => {
    const s1 = reduce(initialState(), { type: 'take', command: SPEC_EXAMPLE as never })!
    const s2 = reduce(s1, { type: 'overlay', overlay: { title: 'T', subtitle: '', visible: false } })!
    expect(s2.program.scene).toEqual(s1.program.scene)
    expect(s2.program.overlay.title).toBe('T')
    expect(s2.revision).toBe(2)
  })

  it('ignores invalid take', () => {
    expect(reduce(initialState(), { type: 'take', command: { foo: 1 } as never })).toBeNull()
  })
})
