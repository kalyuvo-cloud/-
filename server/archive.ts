/**
 * ORIGIN ARCHIVE（PHASE 7, §10）— 制作履歴と知識の蓄積
 *
 * data/archive.sqlite（Node 標準の node:sqlite、追加ライブラリなし）
 *   人が書くデータ: project / session / conversation / source / topic / topic_link / finding
 *   索引（元データは別ファイル。ここは検索・関連付け用の写し）:
 *     recording / scene ← data/recordings.json（録画中は JSON に書く。録画の安全を優先）
 *     asset             ← ASSETS/ の素材ライブラリ
 *     video             ← data/exports.json（書き出し履歴は 100 件で切られるので、完成動画はここで永続化）
 *
 * 会話はディスクに保存されるので、保存は操作者の明示操作（貼り付け / 「アーカイブに保存」）のときだけ。外部送信はしない。
 * 起動時に 1 日 1 回 data/backups/ に VACUUM INTO でバックアップ（14 世代）。
 *
 *   GET  /api/archive/overview
 *   GET  /api/archive/projects             POST 同 / PATCH・DELETE /projects/:id
 *   GET  /api/archive/sessions?project=     POST 同 / GET・PATCH・DELETE /sessions/:id
 *   POST /api/archive/sessions/:id/conversations   { text, speaker } または { entries:[{speaker,content}] }
 *   DELETE /api/archive/conversations/:id
 *   GET  /api/archive/sources              POST 同 / PATCH・DELETE /sources/:id
 *   GET  /api/archive/map                  { topics, links, topicSessions }
 *   POST /api/archive/topics  PATCH・DELETE /topics/:id   POST /links  DELETE /links/:id   POST /map/example
 *   GET  /api/archive/findings?session=    POST 同 / PATCH・DELETE /findings/:id
 *   GET  /api/archive/recordings           PATCH /recordings/:id { sessionId }
 *   GET  /api/archive/videos
 *   GET  /api/archive/search?q=
 *   GET  /api/archive/export               全データ（JSON）
 */
import { existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { join } from 'node:path'
import { DatabaseSync, type SQLInputValue } from 'node:sqlite'
import {
  EXAMPLE_MAP,
  normalizeFindingInput,
  normalizeProjectInput,
  normalizeSessionInput,
  normalizeSourceInput,
  normalizeTopicInput,
  parseConversationText,
  ARCHIVE_SPEAKERS,
  type ArchiveConversation,
  type ArchiveFinding,
  type ArchiveLink,
  type ArchiveOverview,
  type ArchiveProject,
  type ArchiveRecording,
  type ArchiveSession,
  type ArchiveSource,
  type ArchiveSpeaker,
  type ArchiveTopic,
  type ArchiveVideo,
  type ExampleNode,
  type SearchHit,
  type SessionDetail,
  LIMITS,
} from '../shared/archive.ts'
import type { Asset } from '../shared/assets.ts'
import type { EditJob, EditProject } from '../shared/edit.ts'
import type { RecordingEntry } from '../shared/obs.ts'
import type { KnowledgeClass } from '../shared/scene.ts'
import { HttpError } from './assets.ts'
import { assertWritable, json } from './http-assets.ts'

const SCHEMA_VERSION = 1
const BACKUP_KEEP = 14

export interface ArchiveOptions {
  dataDir: string
  recordings: () => RecordingEntry[]
  assets: () => Asset[]
  jobs: () => EditJob[]
  editProject: (id: string) => EditProject | null
  onChange: (what: string) => void
}

type Row = Record<string, SQLInputValue>

export const newId = (prefix: string) => `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`
const now = () => new Date().toISOString()
const likeEscape = (s: string) => s.replace(/[\\%_]/g, (c) => '\\' + c)

export class ArchiveStore {
  readonly file: string
  private db: DatabaseSync
  private o: ArchiveOptions
  private syncTimer: NodeJS.Timeout | undefined
  lastBackup: string | null = null

  constructor(o: ArchiveOptions) {
    this.o = o
    mkdirSync(o.dataDir, { recursive: true })
    this.file = join(o.dataDir, 'archive.sqlite')
    const existed = existsSync(this.file)
    this.db = new DatabaseSync(this.file)
    this.db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 3000;')
    this.migrate()
    if (existed) this.backup()
    this.sync()
  }

  private migrate() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS project (
        project_id TEXT PRIMARY KEY, title TEXT NOT NULL, description TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'PLANNING', series TEXT NOT NULL DEFAULT '', episode TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS session (
        session_id TEXT PRIMARY KEY, project_id TEXT REFERENCES project(project_id) ON DELETE SET NULL,
        topic TEXT NOT NULL DEFAULT '', started_at TEXT NOT NULL, ended_at TEXT, notes TEXT NOT NULL DEFAULT '');
      CREATE TABLE IF NOT EXISTS conversation (
        conversation_id TEXT PRIMARY KEY, session_id TEXT NOT NULL REFERENCES session(session_id) ON DELETE CASCADE,
        speaker TEXT NOT NULL, content TEXT NOT NULL, timestamp TEXT NOT NULL, origin TEXT NOT NULL DEFAULT 'paste', ext_id TEXT UNIQUE);
      CREATE INDEX IF NOT EXISTS conversation_session ON conversation(session_id, timestamp);
      CREATE TABLE IF NOT EXISTS source (
        source_id TEXT PRIMARY KEY, title TEXT NOT NULL, url TEXT NOT NULL DEFAULT '', publisher TEXT NOT NULL DEFAULT '',
        accessed_at TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS topic (
        topic_id TEXT PRIMARY KEY, name TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'KEYWORD', knowledge TEXT,
        parent_id TEXT REFERENCES topic(topic_id) ON DELETE SET NULL, note TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL);
      CREATE UNIQUE INDEX IF NOT EXISTS topic_name ON topic(name);
      CREATE TABLE IF NOT EXISTS topic_link (
        link_id TEXT PRIMARY KEY, a TEXT NOT NULL REFERENCES topic(topic_id) ON DELETE CASCADE,
        b TEXT NOT NULL REFERENCES topic(topic_id) ON DELETE CASCADE, label TEXT NOT NULL DEFAULT '');
      CREATE TABLE IF NOT EXISTS topic_session (
        topic_id TEXT NOT NULL REFERENCES topic(topic_id) ON DELETE CASCADE,
        session_id TEXT NOT NULL REFERENCES session(session_id) ON DELETE CASCADE, PRIMARY KEY (topic_id, session_id));
      CREATE TABLE IF NOT EXISTS finding (
        finding_id TEXT PRIMARY KEY, session_id TEXT REFERENCES session(session_id) ON DELETE SET NULL,
        text TEXT NOT NULL, knowledge TEXT NOT NULL DEFAULT 'UNKNOWN', needs_source INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS finding_topic (
        finding_id TEXT NOT NULL REFERENCES finding(finding_id) ON DELETE CASCADE,
        topic_id TEXT NOT NULL REFERENCES topic(topic_id) ON DELETE CASCADE, PRIMARY KEY (finding_id, topic_id));
      CREATE TABLE IF NOT EXISTS finding_source (
        finding_id TEXT NOT NULL REFERENCES finding(finding_id) ON DELETE CASCADE,
        source_id TEXT NOT NULL REFERENCES source(source_id) ON DELETE CASCADE, PRIMARY KEY (finding_id, source_id));
      CREATE TABLE IF NOT EXISTS recording (
        recording_id TEXT PRIMARY KEY, session_id TEXT REFERENCES session(session_id) ON DELETE SET NULL,
        filename TEXT NOT NULL DEFAULT '', file_path TEXT NOT NULL DEFAULT '', started_at TEXT NOT NULL,
        duration_ms INTEGER, status TEXT NOT NULL, scene_count INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE IF NOT EXISTS scene (
        scene_id INTEGER PRIMARY KEY AUTOINCREMENT, recording_id TEXT NOT NULL REFERENCES recording(recording_id) ON DELETE CASCADE,
        t_ms INTEGER NOT NULL, category TEXT NOT NULL, visual_mode TEXT NOT NULL, asset_id TEXT, title TEXT NOT NULL DEFAULT '',
        knowledge TEXT, duration_ms INTEGER, transition TEXT NOT NULL DEFAULT '');
      CREATE INDEX IF NOT EXISTS scene_recording ON scene(recording_id, t_ms);
      CREATE TABLE IF NOT EXISTS asset (
        asset_id TEXT PRIMARY KEY, filename TEXT NOT NULL, category TEXT NOT NULL, tags TEXT NOT NULL DEFAULT '',
        source TEXT NOT NULL DEFAULT '', license TEXT NOT NULL DEFAULT '', file_path TEXT NOT NULL, publishable INTEGER NOT NULL DEFAULT 0,
        present INTEGER NOT NULL DEFAULT 1);
      CREATE TABLE IF NOT EXISTS video (
        job_id TEXT PRIMARY KEY, label TEXT NOT NULL, edit_id TEXT, edit_name TEXT NOT NULL DEFAULT '', draft INTEGER NOT NULL DEFAULT 0,
        out_dir TEXT NOT NULL DEFAULT '', files TEXT NOT NULL DEFAULT '[]', finished_at TEXT NOT NULL, recording_ids TEXT NOT NULL DEFAULT '[]');
    `)
    this.db.prepare('INSERT OR REPLACE INTO meta(key, value) VALUES (?, ?)').run('schema_version', String(SCHEMA_VERSION))
  }

  /** 1 日 1 回のバックアップ（整合性のある写しを VACUUM INTO で作る） */
  backup(force = false) {
    try {
      const dir = join(this.o.dataDir, 'backups')
      mkdirSync(dir, { recursive: true })
      const d = new Date()
      const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`
      const target = join(dir, `archive-${stamp}${force ? '-' + String(d.getHours()).padStart(2, '0') + String(d.getMinutes()).padStart(2, '0') + String(d.getSeconds()).padStart(2, '0') : ''}.sqlite`)
      if (!existsSync(target)) this.db.prepare('VACUUM INTO ?').run(target)
      const all = readdirSync(dir)
        .filter((f) => /^archive-\d{8}(-\d{6})?\.sqlite$/.test(f))
        .sort()
      for (const f of all.slice(0, Math.max(0, all.length - BACKUP_KEEP))) rmSync(join(dir, f), { force: true })
      this.lastBackup = target
    } catch (e) {
      console.warn('[archive] バックアップに失敗:', (e as Error).message)
    }
  }

  dispose() {
    clearTimeout(this.syncTimer)
    try {
      this.db.close()
    } catch {
      /* already closed */
    }
  }

  private tx<T>(fn: () => T): T {
    this.db.exec('BEGIN')
    try {
      const r = fn()
      this.db.exec('COMMIT')
      return r
    } catch (e) {
      this.db.exec('ROLLBACK')
      throw e
    }
  }

  private all<T>(sql: string, ...p: SQLInputValue[]): T[] {
    return this.db.prepare(sql).all(...p) as T[]
  }
  private one<T>(sql: string, ...p: SQLInputValue[]): T | undefined {
    return this.db.prepare(sql).get(...p) as T | undefined
  }
  private run(sql: string, ...p: SQLInputValue[]) {
    return this.db.prepare(sql).run(...p)
  }

  // ───────────────────────── 索引の同期 ─────────────────────────

  /** recordings.json・素材・書き出し履歴を索引に写す（少し待ってまとめて実行） */
  scheduleSync() {
    clearTimeout(this.syncTimer)
    this.syncTimer = setTimeout(() => {
      try {
        this.sync()
        this.o.onChange('index')
      } catch (e) {
        console.warn('[archive] 同期に失敗:', (e as Error).message)
      }
    }, 800)
  }

  sync() {
    this.tx(() => {
      const upRec = this.db.prepare(`INSERT INTO recording(recording_id, filename, file_path, started_at, duration_ms, status, scene_count)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(recording_id) DO UPDATE SET filename=excluded.filename, file_path=excluded.file_path, started_at=excluded.started_at,
          duration_ms=excluded.duration_ms, status=excluded.status, scene_count=excluded.scene_count`)
      const delScenes = this.db.prepare('DELETE FROM scene WHERE recording_id = ?')
      const addScene = this.db.prepare(
        'INSERT INTO scene(recording_id, t_ms, category, visual_mode, asset_id, title, knowledge, duration_ms, transition) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      )
      for (const r of this.o.recordings()) {
        upRec.run(r.recording_id, r.filename ?? '', r.file_path ?? '', r.started_at, r.duration_ms ?? null, r.status, r.scenes.length)
        delScenes.run(r.recording_id)
        r.scenes.forEach((s, i) => {
          const next = r.scenes[i + 1]?.t_ms ?? r.duration_ms
          addScene.run(r.recording_id, s.t_ms, s.subject, s.mode, s.asset_id ?? null, s.title, s.knowledge ?? null, next !== undefined ? Math.max(0, next - s.t_ms) : null, '')
        })
      }

      this.run('UPDATE asset SET present = 0')
      const upAsset = this.db.prepare(`INSERT INTO asset(asset_id, filename, category, tags, source, license, file_path, publishable, present)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)
        ON CONFLICT(asset_id) DO UPDATE SET filename=excluded.filename, category=excluded.category, tags=excluded.tags, source=excluded.source,
          license=excluded.license, file_path=excluded.file_path, publishable=excluded.publishable, present=1`)
      for (const a of this.o.assets()) {
        upAsset.run(a.id, a.filename, a.category, a.tags.join(','), a.source ?? '', a.license ?? '', a.path, a.publishable ? 1 : 0)
      }

      const upVideo = this.db.prepare(`INSERT INTO video(job_id, label, edit_id, edit_name, draft, out_dir, files, finished_at, recording_ids)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(job_id) DO UPDATE SET label=excluded.label, files=excluded.files, out_dir=excluded.out_dir`)
      for (const j of this.o.jobs()) {
        if (j.kind !== 'export' || j.state !== 'done') continue
        const p = j.projectId ? this.o.editProject(j.projectId) : null
        const recIds = p ? [...new Set(p.clips.filter((c) => c.source.kind === 'recording').map((c) => c.source.id))] : []
        upVideo.run(j.id, j.label, j.projectId ?? null, p?.name ?? '', j.draft ? 1 : 0, j.outDir ?? '', JSON.stringify(j.files), j.finishedAt ?? j.createdAt, JSON.stringify(recIds))
      }
    })
  }

  // ───────────────────────── 概要・検索 ─────────────────────────

  overview(): ArchiveOverview {
    const c = (t: string, where = '') => Number(this.one<{ n: number }>(`SELECT COUNT(*) AS n FROM ${t} ${where}`)?.n ?? 0)
    return {
      counts: {
        projects: c('project'),
        sessions: c('session'),
        conversations: c('conversation'),
        sources: c('source'),
        topics: c('topic'),
        findings: c('finding'),
        recordings: c('recording'),
        videos: c('video'),
        needsSource: c('finding', 'WHERE needs_source = 1'),
      },
      dbFile: this.file,
      lastBackup: this.lastBackup,
    }
  }

  search(q: string): SearchHit[] {
    const term = q.trim().slice(0, 100)
    if (!term) return []
    const like = `%${likeEscape(term)}%`
    const snip = (text: string) => {
      const i = text.toLowerCase().indexOf(term.toLowerCase())
      const s = Math.max(0, i - 30)
      return (s > 0 ? '…' : '') + text.slice(s, s + 120).replace(/\s+/g, ' ') + (text.length > s + 120 ? '…' : '')
    }
    const hits: SearchHit[] = []
    for (const r of this.all<{ id: string; title: string; description: string }>(
      "SELECT project_id id, title, description FROM project WHERE title LIKE ? ESCAPE '\\' OR description LIKE ? ESCAPE '\\' LIMIT 20",
      like,
      like,
    ))
      hits.push({ kind: 'project', id: r.id, sessionId: null, title: r.title, snippet: snip(r.description || r.title) })
    for (const r of this.all<{ id: string; topic: string; notes: string }>(
      "SELECT session_id id, topic, notes FROM session WHERE topic LIKE ? ESCAPE '\\' OR notes LIKE ? ESCAPE '\\' LIMIT 20",
      like,
      like,
    ))
      hits.push({ kind: 'session', id: r.id, sessionId: r.id, title: r.topic || '（無題のセッション）', snippet: snip(r.notes || r.topic) })
    for (const r of this.all<{ id: string; session_id: string; speaker: string; content: string; topic: string }>(
      "SELECT c.conversation_id id, c.session_id, c.speaker, c.content, s.topic FROM conversation c JOIN session s USING(session_id) WHERE c.content LIKE ? ESCAPE '\\' ORDER BY c.timestamp DESC LIMIT 50",
      like,
    ))
      hits.push({ kind: 'conversation', id: r.id, sessionId: r.session_id, title: r.topic || '（無題のセッション）', snippet: snip(r.content) })
    for (const r of this.all<{ id: string; session_id: string | null; text: string }>("SELECT finding_id id, session_id, text FROM finding WHERE text LIKE ? ESCAPE '\\' LIMIT 30", like))
      hits.push({ kind: 'finding', id: r.id, sessionId: r.session_id, title: '発見・主張', snippet: snip(r.text) })
    for (const r of this.all<{ id: string; name: string; note: string }>(
      "SELECT topic_id id, name, note FROM topic WHERE name LIKE ? ESCAPE '\\' OR note LIKE ? ESCAPE '\\' LIMIT 30",
      like,
      like,
    ))
      hits.push({ kind: 'topic', id: r.id, sessionId: null, title: r.name, snippet: snip(r.note || r.name) })
    for (const r of this.all<{ id: string; title: string; publisher: string; note: string }>(
      "SELECT source_id id, title, publisher, note FROM source WHERE title LIKE ? ESCAPE '\\' OR publisher LIKE ? ESCAPE '\\' OR note LIKE ? ESCAPE '\\' OR url LIKE ? ESCAPE '\\' LIMIT 30",
      like,
      like,
      like,
      like,
    ))
      hits.push({ kind: 'source', id: r.id, sessionId: null, title: r.title, snippet: snip([r.publisher, r.note].filter(Boolean).join(' ・ ') || r.title) })
    return hits
  }

  exportAll() {
    const tables = ['project', 'session', 'conversation', 'source', 'topic', 'topic_link', 'topic_session', 'finding', 'finding_topic', 'finding_source', 'recording', 'scene', 'asset', 'video']
    return { app: 'THE ORIGIN STUDIO', schemaVersion: SCHEMA_VERSION, exportedAt: now(), tables: Object.fromEntries(tables.map((t) => [t, this.all(`SELECT * FROM ${t}`)])) }
  }

  // ───────────────────────── PROJECT ─────────────────────────

  private toProject = (r: Row): ArchiveProject => ({
    id: String(r.project_id),
    title: String(r.title),
    description: String(r.description),
    status: r.status as ArchiveProject['status'],
    series: String(r.series),
    episode: String(r.episode),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  })

  projects(): (ArchiveProject & { sessions: number; videos: number })[] {
    return this.all<Row>(
      `SELECT p.*, (SELECT COUNT(*) FROM session s WHERE s.project_id = p.project_id) AS n_sessions FROM project p ORDER BY p.updated_at DESC`,
    ).map((r) => {
      const p = this.toProject(r)
      return { ...p, sessions: Number(r.n_sessions), videos: this.videos().filter((v) => v.projectIds.includes(p.id)).length }
    })
  }

  createProject(body: Record<string, unknown>): ArchiveProject {
    const v = normalizeProjectInput(body)
    if (!v.title) throw new HttpError(400, 'タイトルを入力してください')
    const id = newId('prj')
    const t = now()
    this.run('INSERT INTO project VALUES (?, ?, ?, ?, ?, ?, ?, ?)', id, v.title, v.description, v.status, v.series, v.episode, t, t)
    return this.toProject(this.one<Row>('SELECT * FROM project WHERE project_id = ?', id)!)
  }

  updateProject(id: string, body: Record<string, unknown>): ArchiveProject {
    const cur = this.one<Row>('SELECT * FROM project WHERE project_id = ?', id)
    if (!cur) throw new HttpError(404, 'プロジェクトが見つかりません')
    const v = normalizeProjectInput({ ...this.toProject(cur), ...body })
    if (!v.title) throw new HttpError(400, 'タイトルを入力してください')
    this.run('UPDATE project SET title=?, description=?, status=?, series=?, episode=?, updated_at=? WHERE project_id=?', v.title, v.description, v.status, v.series, v.episode, now(), id)
    return this.toProject(this.one<Row>('SELECT * FROM project WHERE project_id = ?', id)!)
  }

  /** プロジェクトだけを消す（セッション・会話は「プロジェクトなし」として残す） */
  deleteProject(id: string) {
    if (!this.run('DELETE FROM project WHERE project_id = ?', id).changes) throw new HttpError(404, 'プロジェクトが見つかりません')
  }

  private touchProject(id: string | null) {
    if (id) this.run('UPDATE project SET updated_at = ? WHERE project_id = ?', now(), id)
  }

  // ───────────────────────── SESSION / CONVERSATION ─────────────────────────

  private toSession = (r: Row): ArchiveSession => ({
    id: String(r.session_id),
    projectId: r.project_id === null ? null : String(r.project_id),
    topic: String(r.topic),
    startedAt: String(r.started_at),
    endedAt: r.ended_at === null ? null : String(r.ended_at),
    notes: String(r.notes),
  })

  sessions(projectId?: string | null): (ArchiveSession & { conversations: number; findings: number; recordings: number })[] {
    const where = projectId === undefined ? '' : projectId === null ? 'WHERE s.project_id IS NULL' : 'WHERE s.project_id = ?'
    const rows = this.all<Row>(
      `SELECT s.*,
        (SELECT COUNT(*) FROM conversation c WHERE c.session_id = s.session_id) AS n_conv,
        (SELECT COUNT(*) FROM finding f WHERE f.session_id = s.session_id) AS n_find,
        (SELECT COUNT(*) FROM recording r WHERE r.session_id = s.session_id) AS n_rec
       FROM session s ${where} ORDER BY s.started_at DESC`,
      ...(projectId ? [projectId] : []),
    )
    return rows.map((r) => ({ ...this.toSession(r), conversations: Number(r.n_conv), findings: Number(r.n_find), recordings: Number(r.n_rec) }))
  }

  private assertProject(id: string | null) {
    if (id && !this.one('SELECT 1 FROM project WHERE project_id = ?', id)) throw new HttpError(400, 'プロジェクトが見つかりません')
  }

  createSession(body: Record<string, unknown>): ArchiveSession {
    const v = normalizeSessionInput(body)
    this.assertProject(v.projectId)
    const id = newId('ses')
    this.run('INSERT INTO session VALUES (?, ?, ?, ?, ?, ?)', id, v.projectId, v.topic, v.startedAt ?? now(), v.endedAt, v.notes)
    this.touchProject(v.projectId)
    return this.toSession(this.one<Row>('SELECT * FROM session WHERE session_id = ?', id)!)
  }

  updateSession(id: string, body: Record<string, unknown>): ArchiveSession {
    const cur = this.one<Row>('SELECT * FROM session WHERE session_id = ?', id)
    if (!cur) throw new HttpError(404, 'セッションが見つかりません')
    const v = normalizeSessionInput({ ...this.toSession(cur), ...body })
    this.assertProject(v.projectId)
    this.run('UPDATE session SET project_id=?, topic=?, started_at=?, ended_at=?, notes=? WHERE session_id=?', v.projectId, v.topic, v.startedAt ?? String(cur.started_at), v.endedAt, v.notes, id)
    this.touchProject(v.projectId)
    return this.toSession(this.one<Row>('SELECT * FROM session WHERE session_id = ?', id)!)
  }

  /** セッションと、その会話を削除（発見・録画の紐付けは「セッションなし」として残す） */
  deleteSession(id: string) {
    if (!this.run('DELETE FROM session WHERE session_id = ?', id).changes) throw new HttpError(404, 'セッションが見つかりません')
  }

  sessionDetail(id: string): SessionDetail {
    const s = this.one<Row>('SELECT * FROM session WHERE session_id = ?', id)
    if (!s) throw new HttpError(404, 'セッションが見つかりません')
    return {
      session: this.toSession(s),
      conversations: this.all<Row>('SELECT * FROM conversation WHERE session_id = ? ORDER BY timestamp, rowid', id).map(toConversation),
      findings: this.findings(id),
      recordings: this.recordings().filter((r) => r.sessionId === id),
      topicIds: this.all<{ topic_id: string }>('SELECT topic_id FROM topic_session WHERE session_id = ?', id).map((r) => r.topic_id),
    }
  }

  /** 会話を追加。extId があれば重複して入れない（STUDIO の会話パネルから何度保存しても増えない） */
  addConversations(sessionId: string, entries: { speaker: ArchiveSpeaker; content: string; timestamp?: string; extId?: string }[], origin: ArchiveConversation['origin']) {
    if (!this.one('SELECT 1 FROM session WHERE session_id = ?', sessionId)) throw new HttpError(404, 'セッションが見つかりません')
    if (entries.length > 2000) throw new HttpError(413, '一度に追加できる発言は 2000 件までです')
    const ins = this.db.prepare('INSERT OR IGNORE INTO conversation VALUES (?, ?, ?, ?, ?, ?, ?)')
    let added = 0
    const base = Date.now()
    this.tx(() => {
      entries.forEach((e, i) => {
        const content = e.content.trim().slice(0, LIMITS.text)
        if (!content) return
        const speaker = ARCHIVE_SPEAKERS.includes(e.speaker) ? e.speaker : 'note'
        // 同時刻で並びが崩れないよう 1ms ずつずらす
        const ts = e.timestamp && !Number.isNaN(Date.parse(e.timestamp)) ? new Date(e.timestamp).toISOString() : new Date(base + i).toISOString()
        added += Number(ins.run(newId('cnv'), sessionId, speaker, content, ts, origin, e.extId ?? null).changes)
      })
      const s = this.one<Row>('SELECT project_id FROM session WHERE session_id = ?', sessionId)
      this.touchProject(s?.project_id === null || s?.project_id === undefined ? null : String(s.project_id))
    })
    return added
  }

  deleteConversation(id: string) {
    if (!this.run('DELETE FROM conversation WHERE conversation_id = ?', id).changes) throw new HttpError(404, '発言が見つかりません')
  }

  // ───────────────────────── SOURCE ─────────────────────────

  private toSource = (r: Row): ArchiveSource => ({
    id: String(r.source_id),
    title: String(r.title),
    url: String(r.url),
    publisher: String(r.publisher),
    accessedAt: String(r.accessed_at),
    note: String(r.note),
    createdAt: String(r.created_at),
  })

  sources(): (ArchiveSource & { findings: number })[] {
    return this.all<Row>('SELECT s.*, (SELECT COUNT(*) FROM finding_source fs WHERE fs.source_id = s.source_id) AS n FROM source s ORDER BY s.created_at DESC').map((r) => ({
      ...this.toSource(r),
      findings: Number(r.n),
    }))
  }

  createSource(body: Record<string, unknown>): ArchiveSource {
    const v = normalizeSourceInput(body)
    if (!v.title) throw new HttpError(400, '出典のタイトルを入力してください')
    if (body.url && !v.url) throw new HttpError(400, 'URL は http:// または https:// で始まるものだけ登録できます')
    const id = newId('src')
    this.run('INSERT INTO source VALUES (?, ?, ?, ?, ?, ?, ?)', id, v.title, v.url, v.publisher, v.accessedAt, v.note, now())
    return this.toSource(this.one<Row>('SELECT * FROM source WHERE source_id = ?', id)!)
  }

  updateSource(id: string, body: Record<string, unknown>): ArchiveSource {
    const cur = this.one<Row>('SELECT * FROM source WHERE source_id = ?', id)
    if (!cur) throw new HttpError(404, '出典が見つかりません')
    const v = normalizeSourceInput({ ...this.toSource(cur), ...body })
    if (!v.title) throw new HttpError(400, '出典のタイトルを入力してください')
    if (body.url && !v.url) throw new HttpError(400, 'URL は http:// または https:// で始まるものだけ登録できます')
    this.run('UPDATE source SET title=?, url=?, publisher=?, accessed_at=?, note=? WHERE source_id=?', v.title, v.url, v.publisher, v.accessedAt, v.note, id)
    return this.toSource(this.one<Row>('SELECT * FROM source WHERE source_id = ?', id)!)
  }

  deleteSource(id: string) {
    if (!this.run('DELETE FROM source WHERE source_id = ?', id).changes) throw new HttpError(404, '出典が見つかりません')
  }

  // ───────────────────────── TOPIC（探究マップ） ─────────────────────────

  private toTopic = (r: Row): ArchiveTopic => ({
    id: String(r.topic_id),
    name: String(r.name),
    kind: r.kind as ArchiveTopic['kind'],
    knowledge: r.knowledge === null ? null : (r.knowledge as KnowledgeClass),
    parentId: r.parent_id === null ? null : String(r.parent_id),
    note: String(r.note),
    createdAt: String(r.created_at),
  })

  map(): { topics: ArchiveTopic[]; links: ArchiveLink[]; topicSessions: { topicId: string; sessionId: string }[] } {
    return {
      topics: this.all<Row>('SELECT * FROM topic ORDER BY created_at').map(this.toTopic),
      links: this.all<Row>('SELECT * FROM topic_link').map((r) => ({ id: String(r.link_id), a: String(r.a), b: String(r.b), label: String(r.label) })),
      topicSessions: this.all<{ topic_id: string; session_id: string }>('SELECT topic_id, session_id FROM topic_session').map((r) => ({ topicId: r.topic_id, sessionId: r.session_id })),
    }
  }

  private assertParent(id: string | null, self?: string) {
    if (!id) return
    if (!this.one('SELECT 1 FROM topic WHERE topic_id = ?', id)) throw new HttpError(400, '親のテーマが見つかりません')
    // 自分の子孫を親にしない（循環）
    let p: string | null = id
    const seen = new Set<string>()
    while (p) {
      if (p === self) throw new HttpError(400, '自分の下にあるテーマは親にできません')
      if (seen.has(p)) break
      seen.add(p)
      const r: { parent_id: string | null } | undefined = this.one<{ parent_id: string | null }>('SELECT parent_id FROM topic WHERE topic_id = ?', p)
      p = r?.parent_id ?? null
    }
  }

  createTopic(body: Record<string, unknown>): ArchiveTopic {
    const v = normalizeTopicInput(body)
    if (!v.name) throw new HttpError(400, '名前を入力してください')
    this.assertParent(v.parentId)
    if (this.one('SELECT 1 FROM topic WHERE name = ?', v.name)) throw new HttpError(409, `「${v.name}」はすでにマップにあります`)
    const id = newId('tpc')
    this.run('INSERT INTO topic VALUES (?, ?, ?, ?, ?, ?, ?)', id, v.name, v.kind, v.knowledge, v.parentId, v.note, now())
    if (typeof body.sessionId === 'string') this.linkTopicSession(id, body.sessionId)
    return this.toTopic(this.one<Row>('SELECT * FROM topic WHERE topic_id = ?', id)!)
  }

  updateTopic(id: string, body: Record<string, unknown>): ArchiveTopic {
    const cur = this.one<Row>('SELECT * FROM topic WHERE topic_id = ?', id)
    if (!cur) throw new HttpError(404, 'テーマが見つかりません')
    const v = normalizeTopicInput({ ...this.toTopic(cur), ...body })
    if (!v.name) throw new HttpError(400, '名前を入力してください')
    this.assertParent(v.parentId, id)
    const dup = this.one<Row>('SELECT topic_id FROM topic WHERE name = ? AND topic_id <> ?', v.name, id)
    if (dup) throw new HttpError(409, `「${v.name}」はすでにマップにあります`)
    this.run('UPDATE topic SET name=?, kind=?, knowledge=?, parent_id=?, note=? WHERE topic_id=?', v.name, v.kind, v.knowledge, v.parentId, v.note, id)
    if (Array.isArray(body.sessionIds)) {
      this.run('DELETE FROM topic_session WHERE topic_id = ?', id)
      for (const s of body.sessionIds) if (typeof s === 'string') this.linkTopicSession(id, s)
    }
    return this.toTopic(this.one<Row>('SELECT * FROM topic WHERE topic_id = ?', id)!)
  }

  /** テーマを消す。子は 1 つ上の親につなぎ直す（枝ごと消えないように） */
  deleteTopic(id: string) {
    const cur = this.one<Row>('SELECT parent_id FROM topic WHERE topic_id = ?', id)
    if (!cur) throw new HttpError(404, 'テーマが見つかりません')
    this.tx(() => {
      this.run('UPDATE topic SET parent_id = ? WHERE parent_id = ?', cur.parent_id ?? null, id)
      this.run('DELETE FROM topic WHERE topic_id = ?', id)
    })
  }

  private linkTopicSession(topicId: string, sessionId: string) {
    if (this.one('SELECT 1 FROM session WHERE session_id = ?', sessionId)) this.run('INSERT OR IGNORE INTO topic_session VALUES (?, ?)', topicId, sessionId)
  }

  createLink(body: Record<string, unknown>): ArchiveLink {
    const a = String(body.a ?? '')
    const b = String(body.b ?? '')
    if (!a || !b || a === b) throw new HttpError(400, '異なる 2 つのテーマを選んでください')
    if (!this.one('SELECT 1 FROM topic WHERE topic_id = ?', a) || !this.one('SELECT 1 FROM topic WHERE topic_id = ?', b)) throw new HttpError(400, 'テーマが見つかりません')
    const dup = this.one<Row>('SELECT link_id FROM topic_link WHERE (a = ? AND b = ?) OR (a = ? AND b = ?)', a, b, b, a)
    if (dup) throw new HttpError(409, 'すでに関連づけられています')
    const id = newId('lnk')
    const label = typeof body.label === 'string' ? body.label.trim().slice(0, LIMITS.name) : ''
    this.run('INSERT INTO topic_link VALUES (?, ?, ?, ?)', id, a, b, label)
    return { id, a, b, label }
  }

  deleteLink(id: string) {
    if (!this.run('DELETE FROM topic_link WHERE link_id = ?', id).changes) throw new HttpError(404, '関連が見つかりません')
  }

  /** §10-2 の例をマップに追加（同名のテーマは作らない） */
  loadExample() {
    let added = 0
    this.tx(() => {
      const walk = (n: ExampleNode, parent: string | null) => {
        const ex = this.one<Row>('SELECT topic_id FROM topic WHERE name = ?', n.name)
        let id = ex ? String(ex.topic_id) : ''
        if (!ex) {
          id = newId('tpc')
          this.run('INSERT INTO topic VALUES (?, ?, ?, ?, ?, ?, ?)', id, n.name, n.kind, null, parent, '', now())
          added++
        }
        for (const c of n.children ?? []) walk(c, id)
      }
      walk(EXAMPLE_MAP, null)
    })
    return added
  }

  /**
   * 名前でテーマを探し、なければ作る（AI 解析のキーワードをマップに入れるとき）。parent は新規作成時だけ使う
   */
  ensureTopic(name: string, kind: ArchiveTopic['kind'], knowledge: KnowledgeClass | null, parentId: string | null, sessionId: string | null): string | null {
    const n = name.trim().slice(0, LIMITS.name)
    if (!n) return null
    const ex = this.one<Row>('SELECT topic_id FROM topic WHERE name = ?', n)
    const id = ex ? String(ex.topic_id) : newId('tpc')
    if (!ex) this.run('INSERT INTO topic VALUES (?, ?, ?, ?, ?, ?, ?)', id, n, kind, knowledge, parentId, '', now())
    if (sessionId) this.linkTopicSession(id, sessionId)
    return id
  }

  // ───────────────────────── FINDING ─────────────────────────

  findings(sessionId?: string): ArchiveFinding[] {
    const rows = sessionId ? this.all<Row>('SELECT * FROM finding WHERE session_id = ? ORDER BY created_at', sessionId) : this.all<Row>('SELECT * FROM finding ORDER BY created_at DESC')
    const ft = this.all<{ finding_id: string; topic_id: string }>('SELECT * FROM finding_topic')
    const fs = this.all<{ finding_id: string; source_id: string }>('SELECT * FROM finding_source')
    return rows.map((r) => ({
      id: String(r.finding_id),
      sessionId: r.session_id === null ? null : String(r.session_id),
      text: String(r.text),
      knowledge: r.knowledge as KnowledgeClass,
      needsSource: Number(r.needs_source) === 1,
      topicIds: ft.filter((x) => x.finding_id === r.finding_id).map((x) => x.topic_id),
      sourceIds: fs.filter((x) => x.finding_id === r.finding_id).map((x) => x.source_id),
      createdAt: String(r.created_at),
    }))
  }

  private setFindingLinks(id: string, topicIds: string[], sourceIds: string[]) {
    this.run('DELETE FROM finding_topic WHERE finding_id = ?', id)
    this.run('DELETE FROM finding_source WHERE finding_id = ?', id)
    for (const t of topicIds) if (this.one('SELECT 1 FROM topic WHERE topic_id = ?', t)) this.run('INSERT OR IGNORE INTO finding_topic VALUES (?, ?)', id, t)
    for (const s of sourceIds) if (this.one('SELECT 1 FROM source WHERE source_id = ?', s)) this.run('INSERT OR IGNORE INTO finding_source VALUES (?, ?)', id, s)
  }

  createFinding(body: Record<string, unknown>): ArchiveFinding {
    const v = normalizeFindingInput(body)
    if (!v.text) throw new HttpError(400, '内容を入力してください')
    if (v.sessionId && !this.one('SELECT 1 FROM session WHERE session_id = ?', v.sessionId)) throw new HttpError(400, 'セッションが見つかりません')
    const id = newId('fnd')
    this.tx(() => {
      this.run('INSERT INTO finding VALUES (?, ?, ?, ?, ?, ?)', id, v.sessionId, v.text, v.knowledge, v.needsSource ? 1 : 0, now())
      this.setFindingLinks(id, v.topicIds, v.sourceIds)
    })
    return this.findings().find((f) => f.id === id)!
  }

  updateFinding(id: string, body: Record<string, unknown>): ArchiveFinding {
    const cur = this.findings().find((f) => f.id === id)
    if (!cur) throw new HttpError(404, '発見が見つかりません')
    const v = normalizeFindingInput({ ...cur, ...body })
    if (!v.text) throw new HttpError(400, '内容を入力してください')
    this.tx(() => {
      this.run('UPDATE finding SET session_id=?, text=?, knowledge=?, needs_source=? WHERE finding_id=?', v.sessionId, v.text, v.knowledge, v.needsSource ? 1 : 0, id)
      this.setFindingLinks(id, v.topicIds, v.sourceIds)
    })
    return this.findings().find((f) => f.id === id)!
  }

  deleteFinding(id: string) {
    if (!this.run('DELETE FROM finding WHERE finding_id = ?', id).changes) throw new HttpError(404, '発見が見つかりません')
  }

  // ───────────────────────── RECORDING / VIDEO ─────────────────────────

  recordings(): ArchiveRecording[] {
    return this.all<Row>('SELECT * FROM recording ORDER BY started_at DESC').map((r) => ({
      id: String(r.recording_id),
      sessionId: r.session_id === null ? null : String(r.session_id),
      filename: String(r.filename),
      filePath: String(r.file_path),
      startedAt: String(r.started_at),
      durationMs: r.duration_ms === null ? null : Number(r.duration_ms),
      status: String(r.status),
      scenes: Number(r.scene_count),
    }))
  }

  setRecordingSession(id: string, sessionId: string | null) {
    if (sessionId && !this.one('SELECT 1 FROM session WHERE session_id = ?', sessionId)) throw new HttpError(400, 'セッションが見つかりません')
    if (!this.run('UPDATE recording SET session_id = ? WHERE recording_id = ?', sessionId, id).changes) throw new HttpError(404, '録画が見つかりません')
  }

  scenes(recordingId: string) {
    return this.all<Row>('SELECT t_ms, category, visual_mode, asset_id, title, knowledge, duration_ms FROM scene WHERE recording_id = ? ORDER BY t_ms', recordingId)
  }

  videos(): ArchiveVideo[] {
    const recSession = new Map(this.all<{ recording_id: string; session_id: string | null }>('SELECT recording_id, session_id FROM recording').map((r) => [r.recording_id, r.session_id]))
    const sesProject = new Map(this.all<{ session_id: string; project_id: string | null }>('SELECT session_id, project_id FROM session').map((r) => [r.session_id, r.project_id]))
    return this.all<Row>('SELECT * FROM video ORDER BY finished_at DESC').map((r) => {
      const recordingIds = JSON.parse(String(r.recording_ids)) as string[]
      const files = JSON.parse(String(r.files)) as string[]
      const sessionIds = [...new Set(recordingIds.map((x) => recSession.get(x)).filter((x): x is string => !!x))]
      const projectIds = [...new Set(sessionIds.map((x) => sesProject.get(x)).filter((x): x is string => !!x))]
      return {
        jobId: String(r.job_id),
        label: String(r.label),
        editId: r.edit_id === null ? null : String(r.edit_id),
        editName: String(r.edit_name),
        draft: Number(r.draft) === 1,
        outDir: String(r.out_dir),
        mainFile: files.find((f) => f.endsWith('.mp4') && !f.includes('字幕なし')) ?? null,
        files,
        finishedAt: String(r.finished_at),
        recordingIds,
        sessionIds,
        projectIds,
      }
    })
  }

  // ───────────────────────── HTTP ─────────────────────────

  routes() {
    return async (req: IncomingMessage, res: ServerResponse): Promise<boolean> => {
      const url = new URL(req.url ?? '/', 'http://localhost')
      if (!url.pathname.startsWith('/api/archive/')) return false
      const parts = url.pathname.slice('/api/archive/'.length).split('/').map(decodeURIComponent)
      const method = req.method ?? 'GET'
      try {
        if (method !== 'GET') assertWritable(req)
        const body = method === 'POST' || method === 'PATCH' ? await readBody(req) : {}
        const ok = (status: number, value: unknown) => {
          json(res, status, value)
          return true
        }
        const changed = (what: string, status: number, value: unknown) => {
          this.o.onChange(what)
          json(res, status, value)
          return true
        }
        const [a, id, sub] = parts
        switch (a) {
          case 'overview':
            json(res, 200, this.overview())
            return true
          case 'search':
            json(res, 200, { hits: this.search(url.searchParams.get('q') ?? '') })
            return true
          case 'export':
            res.writeHead(200, {
              'content-type': 'application/json; charset=utf-8',
              'content-disposition': `attachment; filename="origin-archive-${new Date().toISOString().slice(0, 10)}.json"`,
              'cache-control': 'no-store',
            })
            res.end(JSON.stringify(this.exportAll(), null, 1))
            return true
          case 'backup':
            if (method !== 'POST') break
            this.backup(true)
            json(res, 200, { ok: true, file: this.lastBackup })
            return true
          case 'projects':
            if (!id && method === 'GET') return ok(200, { projects: this.projects() })
            if (!id && method === 'POST') return changed('projects', 201, this.createProject(body))
            if (id && method === 'PATCH') return changed('projects', 200, this.updateProject(id, body))
            if (id && method === 'DELETE') {
              this.deleteProject(id)
              return changed('projects', 200, { ok: true })
            }
            break
          case 'sessions': {
            if (!id && method === 'GET') {
              const p = url.searchParams.get('project')
              json(res, 200, { sessions: this.sessions(p === null ? undefined : p === 'none' ? null : p) })
              return true
            }
            if (!id && method === 'POST') return changed('sessions', 201, this.createSession(body))
            if (id && sub === 'conversations' && method === 'POST') {
              const speaker = ARCHIVE_SPEAKERS.includes(body.speaker as ArchiveSpeaker) ? (body.speaker as ArchiveSpeaker) : 'human'
              const entries = Array.isArray(body.entries)
                ? (body.entries as { speaker?: unknown; content?: unknown }[]).map((e) => ({ speaker: (e.speaker as ArchiveSpeaker) ?? speaker, content: String(e.content ?? '') }))
                : parseConversationText(String(body.text ?? ''), speaker)
              if (!entries.length) throw new HttpError(400, '会話のテキストがありません')
              return changed('sessions', 201, { added: this.addConversations(id, entries, 'paste') })
            }
            if (id && !sub && method === 'GET') return ok(200, this.sessionDetail(id))
            if (id && method === 'PATCH') return changed('sessions', 200, this.updateSession(id, body))
            if (id && method === 'DELETE') {
              this.deleteSession(id)
              return changed('sessions', 200, { ok: true })
            }
            break
          }
          case 'conversations':
            if (id && method === 'DELETE') {
              this.deleteConversation(id)
              return changed('sessions', 200, { ok: true })
            }
            break
          case 'sources':
            if (!id && method === 'GET') return ok(200, { sources: this.sources() })
            if (!id && method === 'POST') return changed('sources', 201, this.createSource(body))
            if (id && method === 'PATCH') return changed('sources', 200, this.updateSource(id, body))
            if (id && method === 'DELETE') {
              this.deleteSource(id)
              return changed('sources', 200, { ok: true })
            }
            break
          case 'map':
            if (!id && method === 'GET') return ok(200, this.map())
            if (id === 'example' && method === 'POST') return changed('map', 200, { added: this.loadExample() })
            break
          case 'topics':
            if (!id && method === 'POST') return changed('map', 201, this.createTopic(body))
            if (id && method === 'PATCH') return changed('map', 200, this.updateTopic(id, body))
            if (id && method === 'DELETE') {
              this.deleteTopic(id)
              return changed('map', 200, { ok: true })
            }
            break
          case 'links':
            if (!id && method === 'POST') return changed('map', 201, this.createLink(body))
            if (id && method === 'DELETE') {
              this.deleteLink(id)
              return changed('map', 200, { ok: true })
            }
            break
          case 'findings':
            if (!id && method === 'GET') return ok(200, { findings: this.findings(url.searchParams.get('session') ?? undefined) })
            if (!id && method === 'POST') return changed('findings', 201, this.createFinding(body))
            if (id && method === 'PATCH') return changed('findings', 200, this.updateFinding(id, body))
            if (id && method === 'DELETE') {
              this.deleteFinding(id)
              return changed('findings', 200, { ok: true })
            }
            break
          case 'recordings':
            if (!id && method === 'GET') return ok(200, { recordings: this.recordings() })
            if (id && sub === 'scenes' && method === 'GET') return ok(200, { scenes: this.scenes(id) })
            if (id && method === 'PATCH') {
              this.setRecordingSession(id, typeof body.sessionId === 'string' && body.sessionId ? body.sessionId : null)
              return changed('recordings', 200, { ok: true })
            }
            break
          case 'videos':
            if (method === 'GET') return ok(200, { videos: this.videos() })
            break
        }
        json(res, 404, { error: 'not found' })
        return true
      } catch (e) {
        if (e instanceof HttpError) json(res, e.status, { error: e.message })
        else {
          console.warn('[archive]', e)
          json(res, 500, { error: (e as Error).message })
        }
        return true
      }
    }
  }
}

function toConversation(r: Row): ArchiveConversation {
  return {
    id: String(r.conversation_id),
    sessionId: String(r.session_id),
    speaker: r.speaker as ArchiveSpeaker,
    content: String(r.content),
    timestamp: String(r.timestamp),
    origin: r.origin as ArchiveConversation['origin'],
  }
}

/** JSON 本文（空なら {}）。上限 2MB（会話の貼り付けを想定） */
async function readBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  let size = 0
  const chunks: Buffer[] = []
  for await (const c of req) {
    size += (c as Buffer).length
    if (size > 2 * 1024 * 1024) throw new HttpError(413, '本文が大きすぎます（2MB まで）')
    chunks.push(c as Buffer)
  }
  const text = Buffer.concat(chunks).toString('utf8').trim()
  if (!text) return {}
  try {
    const v = JSON.parse(text) as unknown
    return typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {}
  } catch {
    throw new HttpError(400, 'JSON を解析できません')
  }
}
