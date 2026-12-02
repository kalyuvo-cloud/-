import { NotYet, Panel } from '../components/ui.tsx'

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
        <NotYet phase={7}>会話履歴・録画一覧・出典一覧・プロジェクト管理（SQLite）・探究マップのインタラクティブ表示。</NotYet>
      </div>
    </div>
  )
}
