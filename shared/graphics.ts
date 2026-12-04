/**
 * THE ORIGIN STUDIO — 図解レイヤー（PHASE 4 ORIGIN DIRECTOR）
 *
 * キーワード / 年表 / フロー図 / 比較表を、背景映像（SceneCommand）とは独立して出し入れする。
 * 例: 宇宙の映像を流したまま、上に年表を重ねる。
 *
 * - 外部入力（AI 出力・手入力・保存データ）は必ず parseGraphic() / parseGraphicText() を通す
 * - 各項目に §11 の情報分類（VERIFIED / THEORY / ...）を付けられる。事実と解釈を区別して見せるため
 * - 年表は「等間隔表示」。実際の時間の比率ではないことを出力に必ず注記する（誤解を与えない）
 * このファイルはブラウザ・Node 双方から import されるため、依存ライブラリを持たない。
 */
import { KNOWLEDGE_CLASSES, type KnowledgeClass } from './scene.ts'

export const GRAPHIC_KINDS = ['KEYWORDS', 'TIMELINE', 'FLOW', 'COMPARE'] as const
export type GraphicKind = (typeof GRAPHIC_KINDS)[number]

export const GRAPHIC_KIND_LABEL: Record<GraphicKind, string> = {
  KEYWORDS: 'キーワード',
  TIMELINE: '年表',
  FLOW: 'フロー図',
  COMPARE: '比較表',
}

/** 出力の読みやすさを守る上限（1080p 基準の文字サイズで画面に収まる量） */
export const GRAPHIC_LIMITS = {
  KEYWORDS: 8,
  TIMELINE: 7,
  FLOW: 6,
  COMPARE_COLUMNS: 3,
  COMPARE_ROWS: 5,
  title: 60,
  text: 40,
  detail: 60,
  source: 120,
} as const

/** 年表に必ず添える注記 */
export const TIMELINE_SCALE_NOTE = '※ 等間隔で表示しています（実際の時間の長さの比率ではありません）'

export interface GraphicItem {
  /** KEYWORDS: 語 / TIMELINE: 時期（例: 約138億年前） / FLOW: 段階名 */
  text: string
  /** TIMELINE: 出来事 / FLOW: 補足 / KEYWORDS: 補足（任意） */
  detail?: string
  knowledge?: KnowledgeClass
}

export interface CompareColumn {
  heading: string
  knowledge?: KnowledgeClass
  rows: string[]
}

export interface GraphicSpec {
  kind: GraphicKind
  title: string
  /** 図解全体の情報分類（任意） */
  knowledge?: KnowledgeClass
  /** 出典（任意）。数値・年代を含む図解では登録を推奨 */
  source?: string
  /** KEYWORDS / TIMELINE / FLOW */
  items: GraphicItem[]
  /** COMPARE */
  columns: CompareColumn[]
}

export type GraphicParseResult = { ok: true; value: GraphicSpec; warnings: string[] } | { ok: false; errors: string[] }

// ───────────────────────── helpers ─────────────────────────

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

/** 制御文字を除き、前後空白を詰め、長さを制限する */
function clean(v: unknown, max: number): string {
  if (typeof v !== 'string' && typeof v !== 'number') return ''
  // oxlint-disable-next-line no-control-regex
  return String(v).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max)
}

const KNOWLEDGE_ALIASES: Record<string, KnowledgeClass> = {
  事実: 'VERIFIED',
  確認された事実: 'VERIFIED',
  理論: 'THEORY',
  科学的理論: 'THEORY',
  仮説: 'HYPOTHESIS',
  未解明: 'UNKNOWN',
  不明: 'UNKNOWN',
  哲学: 'PHILOSOPHY',
  哲学的解釈: 'PHILOSOPHY',
  推測: 'SPECULATION',
  思考実験: 'SPECULATION',
}

function knowledgeOf(v: unknown, path: string, w: string[]): KnowledgeClass | undefined {
  if (v === undefined || v === null || v === '') return undefined
  if (typeof v === 'string') {
    const t = v.trim()
    const up = t.toUpperCase() as KnowledgeClass
    if (KNOWLEDGE_CLASSES.includes(up)) return up
    if (KNOWLEDGE_ALIASES[t]) return KNOWLEDGE_ALIASES[t]
  }
  w.push(`${path}: 不明な分類 ${JSON.stringify(v)} → 分類なし`)
  return undefined
}

const KIND_ALIASES: Record<string, GraphicKind> = {
  KEYWORDS: 'KEYWORDS',
  KEYWORD: 'KEYWORDS',
  キーワード: 'KEYWORDS',
  TIMELINE: 'TIMELINE',
  年表: 'TIMELINE',
  FLOW: 'FLOW',
  DIAGRAM: 'FLOW',
  フロー: 'FLOW',
  フロー図: 'FLOW',
  図解: 'FLOW',
  COMPARE: 'COMPARE',
  COMPARISON: 'COMPARE',
  比較: 'COMPARE',
  比較表: 'COMPARE',
}

function kindOf(v: unknown): GraphicKind | null {
  if (typeof v !== 'string') return null
  const t = v.trim()
  return KIND_ALIASES[t.toUpperCase()] ?? KIND_ALIASES[t] ?? null
}

function withOpt<T extends object, K extends string, V>(o: T, key: K, v: V | undefined): T & Partial<Record<K, V>> {
  return v === undefined || v === '' ? o : { ...o, [key]: v }
}

// ───────────────────────── JSON validation ─────────────────────────

/**
 * 外部入力を安全な GraphicSpec に変換する（parseSceneCommand と同じ方針: 寛容に読み、警告を返す）。
 * 文字列なら JSON として解析する（```json フェンスも除去）。
 */
export function parseGraphic(input: unknown): GraphicParseResult {
  let raw: unknown = input
  if (typeof input === 'string') {
    const cleaned = input.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '')
    try {
      raw = JSON.parse(cleaned)
    } catch (e) {
      return { ok: false, errors: [`JSON として解析できません: ${(e as Error).message}`] }
    }
  }
  if (!isObj(raw)) return { ok: false, errors: ['図解がオブジェクトではありません'] }
  const kind = kindOf(raw.kind)
  if (!kind) return { ok: false, errors: [`kind が不明です: ${JSON.stringify(raw.kind)}（${GRAPHIC_KINDS.join(' / ')}）`] }
  const w: string[] = []
  const L = GRAPHIC_LIMITS

  const items: GraphicItem[] = []
  const columns: CompareColumn[] = []
  if (kind === 'COMPARE') {
    const cols = Array.isArray(raw.columns) ? raw.columns : []
    for (const [i, c] of cols.entries()) {
      if (!isObj(c)) continue
      const heading = clean(c.heading, L.text)
      if (!heading) {
        w.push(`columns[${i}]: 見出しがないため除外`)
        continue
      }
      const rowsIn = Array.isArray(c.rows) ? c.rows : []
      const rows = rowsIn.map((r) => clean(r, L.detail)).filter(Boolean)
      if (rows.length > L.COMPARE_ROWS) w.push(`columns[${i}]: 行は最大 ${L.COMPARE_ROWS} 行（超過分を省略）`)
      columns.push(withOpt({ heading, rows: rows.slice(0, L.COMPARE_ROWS) }, 'knowledge', knowledgeOf(c.knowledge, `columns[${i}].knowledge`, w)))
    }
    if (columns.length > L.COMPARE_COLUMNS) {
      w.push(`比較は最大 ${L.COMPARE_COLUMNS} 列（超過分を省略）`)
      columns.length = L.COMPARE_COLUMNS
    }
    if (columns.length < 2) return { ok: false, errors: ['比較表には 2 列以上が必要です'] }
  } else {
    const max = L[kind]
    const list = Array.isArray(raw.items) ? raw.items : []
    for (const [i, it] of list.entries()) {
      const o: Record<string, unknown> = isObj(it) ? it : { text: it }
      const text = clean(o.text, L.text)
      if (!text) continue
      items.push(withOpt(withOpt({ text }, 'detail', clean(o.detail, L.detail) || undefined), 'knowledge', knowledgeOf(o.knowledge, `items[${i}].knowledge`, w)))
    }
    if (items.length > max) {
      w.push(`${GRAPHIC_KIND_LABEL[kind]}は最大 ${max} 項目（超過分を省略）`)
      items.length = max
    }
    if (items.length === 0) return { ok: false, errors: ['項目が 1 つもありません'] }
  }

  let value: GraphicSpec = { kind, title: clean(raw.title, L.title), items, columns }
  value = withOpt(value, 'knowledge', knowledgeOf(raw.knowledge, 'knowledge', w))
  value = withOpt(value, 'source', clean(raw.source, L.source) || undefined)
  return { ok: true, value, warnings: w }
}

// ───────────────────────── text syntax ─────────────────────────

/**
 * 収録中でも素早く書ける行ベースの書式。
 *
 *   年表: 宇宙の歴史            ← 1 行目「種類: タイトル」（種類は 年表 / キーワード / フロー / 比較 または英語名）
 *   分類: THEORY                ← 任意（図解全体）
 *   出典: Planck 2018           ← 任意
 *   - 約138億年前 | ビッグバン | THEORY     ← 項目「本文 | 補足 | 分類」（補足・分類は省略可）
 *
 * 比較表は「## 見出し | 分類」で列を始め、その下に「- 行」を書く。
 */
export function parseGraphicText(text: string): GraphicParseResult {
  const lines = text.split(/\r?\n/).map((l) => l.trim())
  const errors: string[] = []
  let kind: GraphicKind | null = null
  let title = ''
  let knowledge: string | undefined
  let source: string | undefined
  const items: { text: string; detail?: string; knowledge?: string }[] = []
  const columns: { heading: string; knowledge?: string; rows: string[] }[] = []

  for (const [n, line] of lines.entries()) {
    if (!line || line.startsWith('//')) continue
    const head = /^([^:：|\-#][^:：|]*?)\s*[:：]\s*(.*)$/.exec(line)
    if (!kind) {
      const k = kindOf(head ? head[1] : line)
      if (!k) {
        errors.push(`${n + 1} 行目: 1 行目は「年表: タイトル」のように種類から書いてください`)
        break
      }
      kind = k
      title = head ? head[2] : ''
      continue
    }
    if (head && /^(分類|knowledge)$/i.test(head[1])) {
      knowledge = head[2]
      continue
    }
    if (head && /^(出典|source)$/i.test(head[1])) {
      source = head[2]
      continue
    }
    if (line.startsWith('##')) {
      const [heading, k] = line.replace(/^#+\s*/, '').split('|').map((s) => s.trim())
      columns.push({ heading, knowledge: k, rows: [] })
      continue
    }
    if (/^[-・*]/.test(line)) {
      const body = line.replace(/^[-・*]\s*/, '')
      if (kind === 'COMPARE') {
        if (!columns.length) errors.push(`${n + 1} 行目: 比較表の行の前に「## 見出し」が必要です`)
        else columns[columns.length - 1].rows.push(body)
        continue
      }
      const [t, d, k] = body.split('|').map((s) => s.trim())
      items.push({ text: t, detail: d || undefined, knowledge: k || undefined })
      continue
    }
    errors.push(`${n + 1} 行目: 読み取れません — 項目は「- 」で始めてください`)
  }
  if (!kind) return { ok: false, errors: errors.length ? errors : ['空です'] }
  const r = parseGraphic({ kind, title, knowledge, source, items, columns })
  if (!r.ok) return { ok: false, errors: [...errors, ...r.errors] }
  return { ok: true, value: r.value, warnings: [...errors, ...r.warnings] }
}

/** parseGraphicText の逆変換（編集用） */
export function graphicToText(g: GraphicSpec): string {
  const out = [`${GRAPHIC_KIND_LABEL[g.kind]}: ${g.title}`]
  if (g.knowledge) out.push(`分類: ${g.knowledge}`)
  if (g.source) out.push(`出典: ${g.source}`)
  if (g.kind === 'COMPARE') {
    for (const c of g.columns) {
      out.push(`## ${c.heading}${c.knowledge ? ` | ${c.knowledge}` : ''}`)
      for (const r of c.rows) out.push(`- ${r}`)
    }
  } else {
    for (const it of g.items) {
      const parts = [it.text, it.detail ?? '', it.knowledge ?? '']
      while (parts.length > 1 && !parts[parts.length - 1]) parts.pop()
      out.push(`- ${parts.join(' | ')}`)
    }
  }
  return out.join('\n')
}

/** 同一判定（再アニメーションを避ける / ON AIR 表示） */
export function graphicKey(g: GraphicSpec | null | undefined): string {
  if (!g) return ''
  return JSON.stringify([
    g.kind,
    g.title,
    g.knowledge ?? null,
    g.source ?? null,
    g.items.map((i) => [i.text, i.detail ?? null, i.knowledge ?? null]),
    g.columns.map((c) => [c.heading, c.knowledge ?? null, c.rows]),
  ])
}

/** 一時的なキーワード表示（コマンドパレットの「キーワードを表示」） */
export function keywordGraphic(words: string[], title = ''): GraphicSpec {
  const items = words
    .map((t) => clean(t, GRAPHIC_LIMITS.text))
    .filter(Boolean)
    .slice(0, GRAPHIC_LIMITS.KEYWORDS)
    .map((text) => ({ text }))
  return { kind: 'KEYWORDS', title: clean(title, GRAPHIC_LIMITS.title), items, columns: [] }
}
