import type { ReactNode } from 'react'
import { cx, StatusPill } from './components/ui.tsx'
import { navigate, useRoute, type Route } from './lib/router.ts'
import { useSettings } from './lib/settings.ts'
import { useStudioBus } from './lib/studioBus.ts'
import { ArchiveScreen } from './screens/ArchiveScreen.tsx'
import { DirectorScreen } from './screens/DirectorScreen.tsx'
import { EditorScreen } from './screens/EditorScreen.tsx'
import { LibraryScreen } from './screens/LibraryScreen.tsx'
import { SettingsScreen } from './screens/SettingsScreen.tsx'
import { StudioScreen } from './screens/StudioScreen.tsx'

const NAV: { route: Route; no: string; label: string; ja: string }[] = [
  { route: 'studio', no: '01', label: 'STUDIO', ja: '制作' },
  { route: 'library', no: '02', label: 'LIBRARY', ja: '素材' },
  { route: 'director', no: '03', label: 'DIRECTOR', ja: '演出' },
  { route: 'editor', no: '04', label: 'EDITOR', ja: '編集' },
  { route: 'archive', no: '05', label: 'ARCHIVE', ja: '記録' },
]

const SCREENS: Record<Route, () => ReactNode> = {
  studio: () => <StudioScreen />,
  library: () => <LibraryScreen />,
  director: () => <DirectorScreen />,
  editor: () => <EditorScreen />,
  archive: () => <ArchiveScreen />,
  settings: () => <SettingsScreen />,
}

export function App() {
  const route = useRoute()
  const settings = useSettings()
  const { connection, peers } = useStudioBus('control', settings.relayUrl)

  return (
    <div className="flex h-full min-h-0">
      {/* Sidebar */}
      <nav className="flex w-[92px] shrink-0 flex-col items-center border-r border-line bg-[#0a0e17] py-5">
        <div className="mb-7 flex flex-col items-center gap-1.5">
          <svg viewBox="0 0 64 64" className="h-9 w-9" aria-hidden>
            <circle cx="32" cy="32" r="17" fill="none" stroke="#8CCFFF" strokeWidth="2" />
            <circle cx="32" cy="32" r="26" fill="none" stroke="#273244" strokeWidth="1.5" />
            <circle cx="32" cy="32" r="4.5" fill="#D6B978" />
          </svg>
          <span className="font-mono text-[9px] tracking-[0.3em] text-faint">ORIGIN</span>
        </div>
        <ul className="flex w-full flex-1 flex-col gap-1 px-2">
          {NAV.map((n) => (
            <li key={n.route}>
              <NavButton active={route === n.route} onClick={() => navigate(n.route)} no={n.no} label={n.label} ja={n.ja} />
            </li>
          ))}
        </ul>
        <div className="w-full px-2">
          <NavButton active={route === 'settings'} onClick={() => navigate('settings')} no="⚙" label="SETTINGS" ja="設定" />
        </div>
      </nav>

      {/* Main */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center justify-between border-b border-line bg-void/90 px-6">
          <div className="flex items-baseline gap-4">
            <span className="font-serif text-[17px] tracking-[0.18em]">THE ORIGIN STUDIO</span>
            <span className="text-[12px] text-faint">EPISODE 001 ・ 何もないところから、すべては始まったのか？</span>
          </div>
          <div className="flex items-center gap-2">
            <StatusPill
              tone={connection === 'relay' ? 'ok' : connection === 'connecting' ? 'info' : 'warn'}
              label="RELAY"
              value={connection === 'relay' ? '接続中' : connection === 'connecting' ? '接続待ち' : 'ローカル'}
              title={
                connection === 'relay'
                  ? 'ローカルリレーに接続。OBS ブラウザソースと同期できます'
                  : 'リレー未接続。同じブラウザ内のプレビューのみ同期します（npm run dev でリレーも起動）'
              }
            />
            <StatusPill
              tone={peers.output > 0 ? 'ok' : 'off'}
              label="OUTPUT"
              value={connection === 'relay' ? `${peers.output} 出力` : '—'}
              title="接続中の映像出力（OBS ブラウザソース等）の数"
            />
            <StatusPill tone="off" label="OBS" value="未接続" title="OBS WebSocket 連携は PHASE 2 で実装" />
            <StatusPill tone="off" label="CLAUDE API" value="未設定" title="Claude API 連携は PHASE 5 で実装" />
          </div>
        </header>
        <main className="min-h-0 flex-1 overflow-auto">{SCREENS[route]()}</main>
      </div>
    </div>
  )
}

function NavButton({ active, onClick, no, label, ja }: { active: boolean; onClick: () => void; no: string; label: string; ja: string }) {
  return (
    <button
      onClick={onClick}
      aria-current={active ? 'page' : undefined}
      className={cx(
        'group relative flex w-full flex-col items-center gap-1 rounded-lg py-3 transition-colors',
        active ? 'bg-panel text-ink' : 'text-faint hover:bg-panel/50 hover:text-mute',
      )}
    >
      {active && <span className="absolute left-0 top-3 bottom-3 w-[2px] rounded-full bg-accent" />}
      <span className={cx('font-mono text-[10px]', active ? 'text-accent' : 'text-faint')}>{no}</span>
      <span className="font-mono text-[9.5px] tracking-[0.16em]">{label}</span>
      <span className="text-[10.5px] text-faint">{ja}</span>
    </button>
  )
}
