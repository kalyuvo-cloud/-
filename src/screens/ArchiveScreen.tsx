import type { RecordingEntry } from '../../shared/obs.ts'
import { cx, NotYet, Panel } from '../components/ui.tsx'
import { useSettings } from '../lib/settings.ts'
import { useStudioBus } from '../lib/studioBus.ts'

function fmtDur(ms?: number) {
  if (ms === undefined) return '—'
  const s = Math.round(ms / 1000)
  return `${String(Math.floor(s / 3600)).padStart(2, '0')}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}
const fmtT = (ms: number) => fmtDur(ms)

const STATUS: Record<RecordingEntry['status'], [string, string]> = {
  recording: ['録画中', 'text-live'],
  completed: ['完了', 'text-ok'],
  interrupted: ['記録中断', 'text-warn'],
}

function Recordings() {
  const s = useSettings()
  const { recordings, connection } = useStudioBus('control', s.relayUrl)
  return (
    <Panel title="RECORDINGS ・ 録画履歴" right={<span className="font-mono text-[11px] text-faint">{recordings.length} 件</span>}>
      {recordings.length === 0 ? (
        <p className="py-6 text-center text-[13px] text-faint">
          {connection === 'relay' ? 'まだ録画はありません。STUDIO から録画を開始すると、ここに記録されます。' : 'リレーに接続すると録画履歴を表示します。'}
        </p>
      ) : (
        <ul className="divide-y divide-line/60">
          {recordings.map((r) => (
            <li key={r.recording_id} className="py-3">
              <details>
                <summary className="flex cursor-pointer list-none items-center gap-4 text-[13px]">
                  <span className="w-40 font-mono text-[12px] text-mute">{new Date(r.started_at).toLocaleString('ja-JP')}</span>
                  <span className="w-20 font-mono text-[12px] tabular-nums text-mute">{fmtDur(r.duration_ms)}</span>
                  <span className={cx('w-16 text-[12px]', STATUS[r.status][1])}>{STATUS[r.status][0]}</span>
                  <span className="flex-1 truncate font-mono text-[11.5px] text-faint" title={r.file_path}>
                    {r.filename ?? '（ファイル名未取得）'}
                  </span>
                  <span className="text-[11.5px] text-faint">{r.scenes.length} シーン</span>
                </summary>
                <ol className="mt-2 ml-40 space-y-0.5 border-l border-line pl-4">
                  {r.scenes.map((sc, i) => (
                    <li key={i} className="flex gap-3 text-[12px]">
                      <span className="w-16 font-mono tabular-nums text-faint">{fmtT(sc.t_ms)}</span>
                      <span className="w-36 font-mono text-[11px] text-mute">{sc.subject}</span>
                      <span className="text-mute">{sc.title}</span>
                      {sc.knowledge && <span className="font-mono text-[10.5px] text-gold">{sc.knowledge}</span>}
                    </li>
                  ))}
                </ol>
              </details>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-3 text-[11.5px] text-faint">シーンの時刻は録画ファイル内の位置（一時停止中の時間を除く）。PHASE 6 の編集でテロップ・字幕の位置合わせに使います。</p>
    </Panel>
  )
}

type Node = { name: string; children?: Node[] }
const MAP: Node = {
  name: '宇宙',
  children: [
    {
      name: '星',
      children: [{ name: '元素', children: [{ name: '生命', children: [{ name: 'DNA', children: [{ name: '人間', children: [{ name: '意識' }, { name: '感情' }, { name: '愛' }] }] }] }] }],
    },
    { name: '時間', children: [{ name: '相対性理論' }, { name: '宇宙の未来' }] },
  ],
}

function Tree({ node, depth = 0 }: { node: Node; depth?: number }) {
  return (
    <li>
      <span className={depth === 0 ? 'text-[14px] text-gold' : 'text-[13px] text-mute'}>{node.name}</span>
      {node.children && (
        <ul className="ml-3 border-l border-line pl-4">
          {node.children.map((c) => (
            <Tree key={c.name} node={c} depth={depth + 1} />
          ))}
        </ul>
      )}
    </li>
  )
}

const SERIES = [
  ['第一部', '存在の始まり', 'EP 001–006'],
  ['第二部', '生命の誕生', 'EP 007–012'],
  ['第三部', '意識と存在', 'EP 013–018'],
  ['第四部', '現在の世界', ''],
  ['第五部', '未来', ''],
]

export function ArchiveScreen() {
  return (
    <div className="grid gap-5 p-5 lg:grid-cols-2">
      <div className="lg:col-span-2">
        <Recordings />
      </div>
      <Panel title="SERIES ・ THE ORIGIN">
        <ul className="divide-y divide-line/60">
          {SERIES.map(([part, title, eps]) => (
            <li key={part} className="flex items-baseline justify-between py-2.5">
              <span className="text-[13.5px]">
                <span className="mr-3 font-mono text-[11px] text-faint">{part}</span>
                {title}
              </span>
              <span className="font-mono text-[11px] text-faint">{eps}</span>
            </li>
          ))}
        </ul>
      </Panel>
      <Panel title="EXPLORATION MAP ・ 例">
        <ul className="space-y-1">
          <Tree node={MAP} />
        </ul>
        <p className="mt-3 text-[11.5px] text-faint">§10-2 の例を表示しています。実データからの生成は PHASE 7。</p>
      </Panel>
      <div className="lg:col-span-2">
        <NotYet phase={7}>会話履歴・出典一覧・プロジェクト管理（SQLite）・探究マップのインタラクティブ表示。</NotYet>
      </div>
    </div>
  )
}
