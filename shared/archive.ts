/**
 * ORIGIN ARCHIVE（PHASE 7, §10）— 型・正規化・会話テキストの読み取り・探究マップの配置
 *
 * ブラウザとリレーの両方から読む（依存なし）。
 * 保存はリレー側の SQLite（data/archive.sqlite, server/archive.ts）。
 */
import { KNOWLEDGE_CLASSES, type KnowledgeClass } from './scene.ts'

export const ARCHIVE_API = '/api/archive'

export const PROJECT_STATUSES = ['PLANNING', 'RECORDING', 'EDITING', 'DONE'] as const
export type ProjectStatus = (typeof PROJECT_STATUSES)[number]
export const PROJECT_STATUS_LABEL: Record<ProjectStatus, string> = { PLANNING: '企画', RECORDING: '収録', EDITING: '編集', DONE: '完成' }

/** 会話の話者。human = 人間、claude = 公式画面の Claude、note = 操作者のメモ */
export const ARCHIVE_SPEAKERS = ['human', 'claude', 'note'] as const
export type ArchiveSpeaker = (typeof ARCHIVE_SPEAKERS)[number]
export const ARCHIVE_SPEAKER_LABEL: Record<ArchiveSpeaker, string> = { human: '人間', claude: 'Claude', note: 'メモ' }

export const TOPIC_KINDS = ['THEME', 'CONCEPT', 'KEYWORD'] as const
export type TopicKind = (typeof TOPIC_KINDS)[number]
export const TOPIC_KIND_LABEL: Record<TopicKind, string> = { THEME: 'テーマ', CONCEPT: '概念', KEYWORD: 'キーワード' }

export interface ArchiveProject {
  id: string
  title: string
  description: string
  status: ProjectStatus
  /** 例: 第一部 存在の始まり */
  series: string
  /** 例: EP 001 */
  episode: string
  createdAt: string
  updatedAt: string
}

export interface ArchiveSession {
  id: string
  projectId: string | null
  topic: string
  startedAt: string
  endedAt: string | null
  notes: string
}

export interface ArchiveConversation {
  id: string
  sessionId: string
  speaker: ArchiveSpeaker
  content: string
  timestamp: string
  /** paste = ARCHIVE に貼り付け / ai-panel = STUDIO の会話パネルから保存 */
  origin: 'paste' | 'ai-panel'
}

export interface ArchiveSource {
  id: string
  title: string
  url: string
  publisher: string
  /** 参照日（YYYY-MM-DD） */
  accessedAt: string
  note: string
  createdAt: string
}

export interface ArchiveTopic {
  id: string
  name: string
  kind: TopicKind
  knowledge: KnowledgeClass | null
  /** 探究マップの親（木構造）。null は根 */
  parentId: string | null
  note: string
  createdAt: string
}

/** 木構造以外の「関連」（例: 時間 ↔ 宇宙の未来） */
export interface ArchiveLink {
  id: string
  a: string
  b: string
  label: string
}

/** 重要な発見・主張。needsSource = 出典の確認が必要（確認済みの出典をつけたら false にする） */
export interface ArchiveFinding {
  id: string
  sessionId: string | null
  text: string
  knowledge: KnowledgeClass
  needsSource: boolean
  topicIds: string[]
  sourceIds: string[]
  createdAt: string
}

/** 録画（data/recordings.json の索引）。sessionId はアーカイブ側で付ける */
export interface ArchiveRecording {
  id: string
  sessionId: string | null
  filename: string
  filePath: string
  startedAt: string
  durationMs: number | null
  status: string
  scenes: number
}

/** 完成動画（書き出し履歴の索引） */
export interface ArchiveVideo {
  jobId: string
  label: string
  editId: string | null
  editName: string
  draft: boolean
  outDir: string
  mainFile: string | null
  files: string[]
  finishedAt: string
  recordingIds: string[]
  sessionIds: string[]
  projectIds: string[]
}

export interface ArchiveOverview {
  counts: { projects: number; sessions: number; conversations: number; sources: number; topics: number; findings: number; recordings: number; videos: number; needsSource: number }
  dbFile: string
  lastBackup: string | null
}

export interface SessionDetail {
  session: ArchiveSession
  conversations: ArchiveConversation[]
  findings: ArchiveFinding[]
  recordings: ArchiveRecording[]
  topicIds: string[]
}

export interface SearchHit {
  kind: 'conversation' | 'finding' | 'topic' | 'source' | 'session' | 'project'
  id: string
  sessionId: string | null
  title: string
  snippet: string
}

// ───────────────────────── 正規化 ─────────────────────────

const str = (v: unknown, max: number) =>
  typeof v === 'string'
    ? v
        // oxlint-disable-next-line no-control-regex
        .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
        .trim()
        .slice(0, max)
    : ''
const pick = <T extends string>(v: unknown, list: readonly T[], fallback: T): T => (list.includes(v as T) ? (v as T) : fallback)
const knowledgeOrNull = (v: unknown): KnowledgeClass | null => (KNOWLEDGE_CLASSES.includes(v as KnowledgeClass) ? (v as KnowledgeClass) : null)
const idList = (v: unknown) => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string' && /^[\w-]{1,64}$/.test(x)))].slice(0, 50) : [])

export const LIMITS = { title: 200, text: 20000, note: 4000, url: 2000, name: 80 } as const

/** URL は http(s) のみ許可（javascript: などを保存しない） */
export function cleanUrl(v: unknown): string {
  const s = str(v, LIMITS.url)
  if (!s) return ''
  try {
    const u = new URL(s)
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.toString() : ''
  } catch {
    return ''
  }
}

const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s))

export function normalizeProjectInput(v: Record<string, unknown>) {
  return {
    title: str(v.title, LIMITS.title),
    description: str(v.description, LIMITS.note),
    status: pick(v.status, PROJECT_STATUSES, 'PLANNING'),
    series: str(v.series, LIMITS.name),
    episode: str(v.episode, LIMITS.name),
  }
}

export function normalizeSessionInput(v: Record<string, unknown>) {
  const iso = (x: unknown) => (typeof x === 'string' && !Number.isNaN(Date.parse(x)) ? new Date(x).toISOString() : null)
  return {
    projectId: typeof v.projectId === 'string' && v.projectId ? v.projectId : null,
    topic: str(v.topic, LIMITS.title),
    startedAt: iso(v.startedAt),
    endedAt: iso(v.endedAt),
    notes: str(v.notes, LIMITS.note),
  }
}

export function normalizeSourceInput(v: Record<string, unknown>) {
  const acc = str(v.accessedAt, 10)
  return {
    title: str(v.title, LIMITS.title),
    url: cleanUrl(v.url),
    publisher: str(v.publisher, LIMITS.title),
    accessedAt: isDate(acc) ? acc : '',
    note: str(v.note, LIMITS.note),
  }
}

export function normalizeTopicInput(v: Record<string, unknown>) {
  return {
    name: str(v.name, LIMITS.name),
    kind: pick(v.kind, TOPIC_KINDS, 'KEYWORD'),
    knowledge: knowledgeOrNull(v.knowledge),
    parentId: typeof v.parentId === 'string' && v.parentId ? v.parentId : null,
    note: str(v.note, LIMITS.note),
  }
}

export function normalizeFindingInput(v: Record<string, unknown>) {
  return {
    sessionId: typeof v.sessionId === 'string' && v.sessionId ? v.sessionId : null,
    text: str(v.text, LIMITS.note),
    knowledge: knowledgeOrNull(v.knowledge) ?? 'UNKNOWN',
    needsSource: v.needsSource === true,
    topicIds: idList(v.topicIds),
    sourceIds: idList(v.sourceIds),
  }
}

// ───────────────────────── 会話テキストの読み取り ─────────────────────────

const PREFIX: [RegExp, ArchiveSpeaker][] = [
  [/^(人間|あなた|わたし|私|User|Human|Me|Q)\s*[:：]\s*/i, 'human'],
  [/^(Claude|AI|A)\s*[:：]\s*/i, 'claude'],
  [/^(メモ|Note|ナレーション)\s*[:：]\s*/i, 'note'],
]

/**
 * 貼り付けたテキストを発言に分ける。行頭の「人間:」「Claude:」「メモ:」で話者が変わる。
 * 接頭辞がない行は直前の発言の続き（最初の発言は defaultSpeaker）。空行だけでは区切らない（Claude の回答は段落を含むため）。
 */
export function parseConversationText(text: string, defaultSpeaker: ArchiveSpeaker = 'human'): { speaker: ArchiveSpeaker; content: string }[] {
  const out: { speaker: ArchiveSpeaker; lines: string[] }[] = []
  for (const raw of text.replace(/\r\n?/g, '\n').split('\n')) {
    const hit = PREFIX.find(([re]) => re.test(raw))
    if (hit) {
      out.push({ speaker: hit[1], lines: [raw.replace(hit[0], '')] })
    } else if (out.length) {
      out[out.length - 1].lines.push(raw)
    } else if (raw.trim()) {
      out.push({ speaker: defaultSpeaker, lines: [raw] })
    }
  }
  return out
    .map((e) => ({ speaker: e.speaker, content: e.lines.join('\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, LIMITS.text) }))
    .filter((e) => e.content)
}

// ───────────────────────── 探究マップの配置 ─────────────────────────

export interface MapNode {
  id: string
  x: number
  y: number
  depth: number
}

/**
 * 左から右へ広がる木の配置（§10-2 の例と同じ読み方）。x = 深さ、y = 葉の並び（親は子の中央）。
 * 根（parentId なし）は縦に並べる。親が循環している・存在しない場合は根として扱う（壊れたデータでも表示できるように）。
 */
export function layoutMap(topics: Pick<ArchiveTopic, 'id' | 'parentId' | 'name'>[], col = 170, row = 46): Map<string, MapNode> {
  const ids = new Set(topics.map((t) => t.id))
  const parentOf = new Map(topics.map((t) => [t.id, t.parentId && ids.has(t.parentId) && t.parentId !== t.id ? t.parentId : null]))
  // 循環を切る
  for (const t of topics) {
    const seen = new Set<string>([t.id])
    let p = parentOf.get(t.id) ?? null
    while (p) {
      if (seen.has(p)) {
        parentOf.set(t.id, null)
        break
      }
      seen.add(p)
      p = parentOf.get(p) ?? null
    }
  }
  const children = new Map<string, string[]>()
  const roots: string[] = []
  for (const t of topics) {
    const p = parentOf.get(t.id) ?? null
    if (p) children.set(p, [...(children.get(p) ?? []), t.id])
    else roots.push(t.id)
  }
  const out = new Map<string, MapNode>()
  let leaf = 0
  const place = (id: string, depth: number): number => {
    const c = children.get(id) ?? []
    let y: number
    if (!c.length) y = leaf++ * row
    else {
      const ys = c.map((k) => place(k, depth + 1))
      y = (ys[0] + ys[ys.length - 1]) / 2
    }
    out.set(id, { id, x: depth * col, y, depth })
    return y
  }
  for (const r of roots) {
    place(r, 0)
    leaf += 0.6 // 根と根の間を少し空ける
  }
  return out
}

/** §10-2 の例（初回に読み込める） */
export interface ExampleNode {
  name: string
  kind: TopicKind
  children?: ExampleNode[]
}
export const EXAMPLE_MAP: ExampleNode = {
  name: '宇宙',
  kind: 'THEME',
  children: [
    {
      name: '星',
      kind: 'THEME',
      children: [{ name: '元素', kind: 'CONCEPT', children: [{ name: '生命', kind: 'THEME', children: [{ name: 'DNA', kind: 'CONCEPT', children: [{ name: '人間', kind: 'THEME', children: [{ name: '意識', kind: 'CONCEPT' }, { name: '感情', kind: 'CONCEPT' }, { name: '愛', kind: 'CONCEPT' }] }] }] }] }],
    },
    { name: '時間', kind: 'THEME', children: [{ name: '相対性理論', kind: 'CONCEPT' }, { name: '宇宙の未来', kind: 'THEME' }] },
  ],
}

export const fmtDuration = (ms: number | null | undefined) => {
  if (ms === null || ms === undefined) return '—'
  const s = Math.round(ms / 1000)
  return `${String(Math.floor(s / 3600)).padStart(2, '0')}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}
