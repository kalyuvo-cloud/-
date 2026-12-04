import { describe, expect, it } from 'vitest'
import { GRAPHIC_LIMITS, graphicKey, graphicToText, keywordGraphic, parseGraphic, parseGraphicText } from '../shared/graphics.ts'
import { normalizeLibrary } from '../shared/director.ts'
import { initialState, reduce, restoreState } from '../shared/state.ts'
import { BUILTIN_GRAPHICS } from '../src/lib/graphicPresets.ts'

describe('parseGraphic', () => {
  it('accepts a timeline with knowledge classes and Japanese aliases', () => {
    const r = parseGraphic({
      kind: 'timeline',
      title: '宇宙の歴史',
      source: 'Planck 2018',
      items: [{ text: '約138億年前', detail: 'ビッグバン', knowledge: 'theory' }, { text: '約38万年後', detail: '宇宙の晴れ上がり', knowledge: '事実' }],
    })
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.value.kind).toBe('TIMELINE')
    expect(r.value.items[0].knowledge).toBe('THEORY')
    expect(r.value.items[1].knowledge).toBe('VERIFIED')
    expect(r.value.source).toBe('Planck 2018')
  })

  it('rejects unknown kinds and empty graphics', () => {
    expect(parseGraphic({ kind: 'PIE', items: ['a'] }).ok).toBe(false)
    expect(parseGraphic({ kind: 'KEYWORDS', items: [] }).ok).toBe(false)
    expect(parseGraphic({ kind: 'COMPARE', columns: [{ heading: 'A', rows: [] }] }).ok).toBe(false)
    expect(parseGraphic('not json').ok).toBe(false)
  })

  it('truncates over-limit content with warnings and strips control characters', () => {
    const r = parseGraphic({ kind: 'KEYWORDS', title: 'x\u0007y', items: Array.from({ length: 20 }, (_, i) => `語${i}`), knowledge: 'MAYBE' })
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.value.items).toHaveLength(GRAPHIC_LIMITS.KEYWORDS)
    expect(r.value.title).toBe('x y')
    expect(r.value.knowledge).toBeUndefined()
    expect(r.warnings.length).toBeGreaterThanOrEqual(2)
  })
})

describe('text syntax', () => {
  it('parses a compare table and round-trips', () => {
    const text = ['比較: 科学と哲学', '出典: 編集部', '## 科学 | VERIFIED', '- 観測で確かめる', '- 反証可能', '## 哲学 | 哲学', '- 意味を問う'].join('\n')
    const r = parseGraphicText(text)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.value.columns).toHaveLength(2)
    expect(r.value.columns[1].knowledge).toBe('PHILOSOPHY')
    const again = parseGraphicText(graphicToText(r.value))
    expect(again.ok && graphicKey(again.value)).toBe(graphicKey(r.value))
  })

  it('reports helpful errors', () => {
    const r = parseGraphicText('宇宙の歴史\n- a')
    expect(r.ok).toBe(false)
    const r2 = parseGraphicText('年表: x\nふつうの文')
    expect(r2.ok).toBe(false)
  })

  it('every built-in graphic is valid and round-trips', () => {
    for (const p of BUILTIN_GRAPHICS) {
      const r = parseGraphic(p.graphic)
      expect(r.ok, p.id).toBe(true)
      if (r.ok) expect(r.warnings, p.id).toEqual([])
      const t = parseGraphicText(graphicToText(p.graphic))
      expect(t.ok && graphicKey(t.value), p.id).toBe(graphicKey(p.graphic))
    }
  })

  it('keywordGraphic builds a quick keyword card', () => {
    const g = keywordGraphic(['重力', '', '時間'])
    expect(g.items.map((i) => i.text)).toEqual(['重力', '時間'])
  })
})

describe('state reducer (graphic / cue)', () => {
  const cmd = { scene: { subject: 'BIG_BANG' } }
  const g = { kind: 'KEYWORDS', title: '', items: ['重力'] }

  it('graphic is independent from the scene', () => {
    let s = reduce(initialState(), { type: 'graphic', graphic: g as never })!
    expect(s.graphic?.items[0].text).toBe('重力')
    s = reduce(s, { type: 'take', command: cmd as never })!
    expect(s.graphic).not.toBeNull() // take without graphic keeps it
    s = reduce(s, { type: 'take', command: cmd as never, graphic: null })!
    expect(s.graphic).toBeNull()
    expect(reduce(s, { type: 'graphic', graphic: { kind: 'NOPE' } as never })).toBeNull()
  })

  it('take-cue only takes the matching cue', () => {
    let s = reduce(initialState(), { type: 'cue', cue: { id: 'c1', label: 'x', command: cmd as never, graphic: g as never } })!
    expect(s.cue?.id).toBe('c1')
    expect(s.program.scene.subject).toBe('IDLE_COSMOS')
    expect(reduce(s, { type: 'take-cue', id: 'other' })).toBeNull()
    s = reduce(s, { type: 'take-cue', id: 'c1' })!
    expect(s.program.scene.subject).toBe('BIG_BANG')
    expect(s.graphic?.kind).toBe('KEYWORDS')
    expect(s.cue).toBeNull()
  })

  it('restores old saved state without graphic/cue', () => {
    const s = restoreState({ program: cmd, revision: 7 })
    expect(s.revision).toBe(7)
    expect(s.graphic).toBeNull()
    expect(s.cue).toBeNull()
    expect(restoreState('garbage').revision).toBe(0)
  })
})

describe('normalizeLibrary', () => {
  it('drops invalid items and de-duplicates ids', () => {
    const lib = normalizeLibrary({
      rundowns: [
        { id: 'rd_a', name: '', items: [{ id: 'x', command: cmd() }, { id: 'x', command: cmd() }, { command: 5 }] },
      ],
      graphics: [{ id: 'g', graphic: { kind: 'KEYWORDS', items: ['a'] } }, { graphic: { kind: 'BAD' } }],
    })
    expect(lib.rundowns[0].name).toBe('無題のシーンリスト')
    expect(lib.rundowns[0].items).toHaveLength(2)
    expect(lib.rundowns[0].items[0].id).not.toBe(lib.rundowns[0].items[1].id)
    expect(lib.graphics).toHaveLength(1)
  })
  function cmd() {
    return { scene: { subject: 'DNA' } }
  }
})
