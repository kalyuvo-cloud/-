import { describe, expect, it } from 'vitest'
import { ANALYSIS_SCHEMA, convertAnalysis, isAiAction } from '../shared/ai.ts'
import { buildUserMessage, SYSTEM_PROMPT } from '../server/ai-prompt.ts'
import { restoreState } from '../shared/state.ts'

const base = {
  theme: 'DNA と生命の設計図',
  category: 'LIFE',
  summary: '生命の情報がどう受け継がれるか',
  keywords: [{ text: 'DNA', knowledge: 'VERIFIED' }, { text: '自己複製', knowledge: null }],
  concepts: [{ name: '遺伝情報', kind: 'SCIENCE' }, { name: '生命とは何か', kind: 'PHILOSOPHY' }],
  mood: '静謐',
  switch_now: true,
  reason: '話題が DNA に移った',
  claims_needing_source: [],
  proposal: {
    scene: { category: 'LIFE', mode: 'SCIENCE', subject: 'DNA', transition: 'CROSSFADE', duration: 12 },
    overlay: { title: '生命の設計図', subtitle: 'DNA', visible: true, knowledge: 'VERIFIED' },
    visual: { camera: 'ORBIT', particles: true, lighting: 'OCEAN' },
    source_required: false,
  },
  asset_id: null,
  graphic_action: 'KEEP',
  graphic: null,
}

describe('convertAnalysis', () => {
  it('converts a valid analysis into a SceneCommand', () => {
    const r = convertAnalysis(base, new Set())
    expect(r.command?.scene.subject).toBe('DNA')
    expect(r.command?.source_required).toBe(false)
    expect(r.analysis.switchNow).toBe(true)
    expect(r.analysis.keywords).toEqual([{ text: 'DNA', knowledge: 'VERIFIED' }, { text: '自己複製' }])
    expect(r.analysis.concepts[1].kind).toBe('PHILOSOPHY')
    expect('graphic' in r).toBe(false) // KEEP → 図解はそのまま
  })

  it('accepts only asset ids that exist in the library', () => {
    expect(convertAnalysis({ ...base, asset_id: 'a1' }, new Set(['a1'])).command?.scene.asset_id).toBe('a1')
    const r = convertAnalysis({ ...base, asset_id: 'made_up' }, new Set(['a1']))
    expect(r.command?.scene.asset_id).toBeUndefined()
    expect(r.analysis.warnings.join()).toContain('made_up')
  })

  it('forces source_required for numbers in telop, numeric graphics or claims', () => {
    const t = convertAnalysis({ ...base, proposal: { ...base.proposal, overlay: { ...base.proposal.overlay, subtitle: '約38億年前' } } }, new Set())
    expect(t.command?.source_required).toBe(true)
    const k = convertAnalysis({ ...base, proposal: { ...base.proposal, overlay: { ...base.proposal.overlay, title: '百億年の旅' } } }, new Set())
    expect(k.command?.source_required).toBe(true)
    const c = convertAnalysis({ ...base, claims_needing_source: ['最古の生命は 40 億年前'] }, new Set())
    expect(c.command?.source_required).toBe(true)
    const g = convertAnalysis(
      { ...base, graphic_action: 'SHOW', graphic: { kind: 'TIMELINE', title: '年表', knowledge: null, source: null, items: [{ text: '約46億年前', detail: '地球', knowledge: 'THEORY' }], columns: [] } },
      new Set(),
    )
    expect(g.command?.source_required).toBe(true)
    // 隠れたテロップの数値は対象外
    const h = convertAnalysis({ ...base, proposal: { ...base.proposal, overlay: { title: '', subtitle: '', visible: false, knowledge: null } } }, new Set())
    expect(h.command?.source_required).toBe(false)
  })

  it('graphic SHOW strips any source written by the AI; CLEAR removes the graphic', () => {
    const g = convertAnalysis(
      { ...base, graphic_action: 'SHOW', graphic: { kind: 'KEYWORDS', title: '鍵', knowledge: null, source: 'Nature 2020（創作）', items: [{ text: 'DNA', detail: null, knowledge: null }], columns: [] } },
      new Set(),
    )
    expect(g.graphic?.kind).toBe('KEYWORDS')
    expect(g.graphic?.source).toBeUndefined()
    expect(convertAnalysis({ ...base, graphic_action: 'CLEAR' }, new Set()).graphic).toBeNull()
  })

  it('survives garbage without throwing', () => {
    const r = convertAnalysis('nonsense', new Set())
    expect(r.analysis.theme).toBe('（テーマ不明）')
    expect(r.analysis.switchNow).toBe(false)
    const bad = convertAnalysis({ ...base, proposal: { scene: { category: 'NOPE', subject: '<script>' } } }, new Set())
    expect(bad.analysis.theme).toBe(base.theme)
  })
})

describe('prompt', () => {
  it('schema requires every property (structured outputs)', () => {
    const check = (s: Record<string, unknown>) => {
      if (s.type === 'object') {
        expect(s.additionalProperties).toBe(false)
        expect(s.required).toEqual(Object.keys(s.properties as object))
        Object.values(s.properties as Record<string, Record<string, unknown>>).forEach(check)
      }
      if (s.items) check(s.items as Record<string, unknown>)
      if (s.anyOf) (s.anyOf as Record<string, unknown>[]).forEach(check)
    }
    check(ANALYSIS_SCHEMA)
  })

  it('user message has transcript newest-first within budget and labels speakers', () => {
    const transcript = Array.from({ length: 30 }, (_, i) => ({ id: `t${i}`, at: i, speaker: (i % 2 ? 'claude' : 'human') as 'claude' | 'human', text: `発言${i} ` + 'あ'.repeat(800) }))
    const msg = buildUserMessage({ program: restoreState(null).program, graphic: null, directorMode: 'ASSIST', assets: [], transcript })
    expect(msg).toContain('発言29')
    expect(msg).not.toContain('発言0 ')
    expect(msg).toContain('[Claude] 発言29')
    expect(msg).toContain('<director_mode>ASSIST</director_mode>')
    expect(SYSTEM_PROMPT).toContain('別系統')
  })

  it('isAiAction', () => {
    expect(isAiAction({ action: 'analyze' })).toBe(true)
    expect(isAiAction({ action: 'rm -rf' })).toBe(false)
    expect(isAiAction(null)).toBe(false)
  })
})
