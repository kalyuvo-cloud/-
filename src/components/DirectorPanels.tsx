import { DIRECTOR_MODE_INFO, DIRECTOR_MODES, type Proposal } from '../../shared/director.ts'
import { GRAPHIC_KIND_LABEL, graphicKey, type GraphicSpec } from '../../shared/graphics.ts'
import { KNOWLEDGE_LABEL_JA } from '../../shared/scene.ts'
import { navigate } from '../lib/router.ts'
import { splitWidths, updateSettings, useSettings } from '../lib/settings.ts'
import { useNow, useSwitcher } from '../lib/switcher.ts'
import { Button, cx, Panel, PhaseBadge, Segmented } from './ui.tsx'

/** DIRECT / CUE 切替 */
export function SwitchModeToggle() {
  const s = useSettings()
  return (
    <Segmented
      value={s.switchMode}
      onChange={(v) => updateSettings({ switchMode: v })}
      options={[
        { value: 'DIRECT', label: 'DIRECT', title: 'クリックで即 ON AIR' },
        { value: 'CUE', label: 'CUE → TAKE', title: 'クリックで準備し、TAKE（Enter）で ON AIR' },
      ]}
    />
  )
}

/** CUE モード時: 準備中の映像のモニターと TAKE */
export function CueBar() {
  const settings = useSettings()
  const { state, takeCue, cue } = useSwitcher()
  const { right } = splitWidths(settings)
  const c = state.cue
  return (
    <div className="flex items-stretch gap-4 rounded-xl border border-accent/30 bg-accent/[0.04] p-3">
      <div className="relative aspect-[1114/1080] w-[150px] shrink-0 overflow-hidden rounded-md border border-line bg-black">
        <iframe
          title="CUE monitor"
          src={`/output.html?monitor=cue&w=${right}&h=${settings.outputHeight}&label=0`}
          className="pointer-events-none h-full w-full border-0"
        />
        {!c && <div className="absolute inset-0 grid place-items-center bg-black/60 font-mono text-[10px] tracking-[0.2em] text-faint">NO CUE</div>}
      </div>
      <div className="flex min-w-0 flex-1 flex-col justify-center">
        <span className="label text-accent">CUE ・ 次の映像</span>
        <span className="mt-1 truncate text-[15px]">{c ? c.label || c.command.scene.subject : '—'}</span>
        <span className="mt-0.5 text-[11.5px] text-faint">
          {c
            ? `${c.command.scene.mode} ・ ${c.command.scene.transition}${c.graphic ? ` ・ 図解: ${c.graphic.title || GRAPHIC_KIND_LABEL[c.graphic.kind]}` : c.graphic === null ? ' ・ 図解を消す' : ''}`
            : 'シーン・リストの項目をクリックすると、ここに準備されます（出力には映りません）'}
        </span>
      </div>
      <div className="flex flex-col justify-center gap-2">
        <Button variant="danger" className="min-w-[132px] py-3 text-[14px] tracking-[0.12em]" disabled={!c} onClick={takeCue}>
          TAKE <kbd className="font-mono text-[10px] opacity-70">Enter</kbd>
        </Button>
        <Button disabled={!c} onClick={() => cue(null)}>
          取り消し <kbd className="font-mono text-[10px] text-faint">Esc</kbd>
        </Button>
      </div>
    </div>
  )
}

export interface GraphicEntry {
  id: string
  label: string
  graphic: GraphicSpec
  builtin?: boolean
}

/** 図解（キーワード・年表・フロー・比較）。背景映像とは独立して即時に出し入れする */
export function GraphicsPanel({ entries }: { entries: GraphicEntry[] }) {
  const { state, setGraphic } = useSwitcher()
  const liveKey = graphicKey(state.graphic)
  return (
    <Panel
      title="GRAPHICS ・ 図解"
      right={
        <div className="flex items-center gap-3">
          <span className="text-[11.5px] text-faint">即時に表示（背景映像はそのまま）・ G で消す</span>
          <Button className="px-2.5 py-1 text-[12px]" disabled={!state.graphic} onClick={() => setGraphic(null)}>
            図解を消す
          </Button>
          <Button className="px-2.5 py-1 text-[12px]" onClick={() => navigate('director')}>
            作成・編集
          </Button>
        </div>
      }
    >
      <div className="grid grid-cols-2 gap-2.5 md:grid-cols-3 xl:grid-cols-4">
        {entries.map((e) => {
          const live = graphicKey(e.graphic) === liveKey
          return (
            <button
              key={e.id}
              onClick={() => setGraphic(live ? null : e.graphic)}
              className={cx(
                'relative flex min-h-[74px] flex-col items-start rounded-lg border px-3 py-2.5 text-left transition-all duration-200',
                live ? 'border-gold/70 bg-gold/[0.07]' : 'border-line bg-deep hover:-translate-y-px hover:border-[#3a4a63] hover:bg-panel-2',
              )}
            >
              <span className="font-mono text-[10px] tracking-[0.16em] text-faint">
                {GRAPHIC_KIND_LABEL[e.graphic.kind]}
                {!e.builtin && ' ・ 保存'}
              </span>
              <span className="mt-1 text-[13.5px] font-medium leading-snug">{e.graphic.title || e.label}</span>
              {live && <span className="absolute right-2.5 top-2 font-mono text-[9.5px] tracking-[0.2em] text-gold">ON AIR</span>}
            </button>
          )
        })}
      </div>
    </Panel>
  )
}

function proposalLabel(p: Proposal) {
  return p.command.overlay.title || p.command.scene.subject
}

/** 演出モードと提案キュー（ASSIST: 承認 / AUTO: カウントダウン・一時停止） */
export function DirectorPanel() {
  const { director, directorCall, connection } = useSwitcher()
  const pending = director?.proposals.filter((p) => p.status === 'pending' || p.status === 'held') ?? []
  const recent = director?.proposals.filter((p) => p.status !== 'pending' && p.status !== 'held').slice(0, 3) ?? []
  const auto = director?.mode === 'AUTO'
  const now = useNow(auto && pending.length > 0)

  if (!director) {
    return (
      <Panel title="DIRECTOR MODE">
        <Segmented value="MANUAL" onChange={() => {}} options={DIRECTOR_MODES.map((m) => ({ value: m, label: m, disabled: m !== 'MANUAL' }))} />
        <p className="mt-2.5 text-[12px] leading-relaxed text-faint">
          {connection === 'connecting' ? 'リレーに接続中…' : 'リレー未接続のため MANUAL のみ。ASSIST / AUTO の提案キューはリレー（npm run dev）で動きます。'}
        </p>
      </Panel>
    )
  }

  return (
    <Panel
      title="DIRECTOR MODE"
      right={
        auto ? (
          <Button
            variant={director.paused ? 'gold' : 'danger'}
            className="px-2.5 py-1 text-[11.5px]"
            onClick={() => directorCall({ action: 'pause', paused: !director.paused })}
          >
            {director.paused ? '▶ AUTO 再開' : '■ AUTO 停止'}
          </Button>
        ) : undefined
      }
    >
      <Segmented
        value={director.mode}
        onChange={(mode) => directorCall({ action: 'setMode', mode })}
        options={DIRECTOR_MODES.map((m) => ({ value: m, label: m }))}
      />
      <p className="mt-2.5 text-[12px] leading-relaxed text-faint">{DIRECTOR_MODE_INFO[director.mode]}</p>
      {auto && (
        <p className="mt-1.5 text-[11.5px] leading-relaxed text-faint">
          猶予 {director.settings.autoDelaySec} 秒 ・ 最短間隔 {director.settings.minIntervalSec} 秒 ・ 出典が必要な提案と公開不可の素材は自動で出しません
          {director.paused && <span className="ml-1 text-warn">（一時停止中）</span>}
        </p>
      )}

      {director.mode !== 'MANUAL' && (
        <div className="mt-3 space-y-2">
          <div className="flex items-center justify-between">
            <span className="label">PROPOSALS {pending.length > 0 && <span className="text-accent">{pending.length}</span>}</span>
            {pending.length > 1 && (
              <button className="text-[11px] text-faint hover:text-mute" onClick={() => directorCall({ action: 'clear' })}>
                すべて却下
              </button>
            )}
          </div>
          {pending.length === 0 && (
            <div className="flex items-start gap-2 rounded-lg border border-dashed border-line px-3 py-2.5 text-[11.5px] leading-relaxed text-faint">
              <PhaseBadge phase={5} />
              <span>提案はまだありません。AI（Claude API）からの提案は PHASE 5。DIRECTOR 画面からテスト提案を送れます。</span>
            </div>
          )}
          {pending.map((p) => {
            const left = p.autoAt !== undefined ? Math.max(0, Math.ceil((p.autoAt - now) / 1000)) : null
            return (
              <div key={p.id} className={cx('rounded-lg border px-3 py-2.5', p.status === 'held' ? 'border-warn/40 bg-warn/[0.04]' : 'border-accent/30 bg-accent/[0.04]')}>
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-[13.5px] font-medium">{proposalLabel(p)}</span>
                  <span className="shrink-0 font-mono text-[10px] tracking-[0.14em] text-faint">{p.origin === 'ai' ? 'AI' : p.origin === 'rundown' ? 'LIST' : 'TEST'}</span>
                </div>
                <div className="mt-0.5 text-[11.5px] text-faint">
                  {p.command.scene.mode} ・ {p.command.scene.subject}
                  {p.command.overlay.knowledge && ` ・ ${KNOWLEDGE_LABEL_JA[p.command.overlay.knowledge]}`}
                  {p.graphic && ` ・ 図解: ${p.graphic.title || GRAPHIC_KIND_LABEL[p.graphic.kind]}`}
                </div>
                {p.reason && <p className="mt-1 text-[12px] leading-relaxed text-mute">{p.reason}</p>}
                {p.holdReason && <p className="mt-1 text-[11.5px] text-warn">自動実行を保留: {p.holdReason}</p>}
                {p.warnings.length > 0 && <p className="mt-1 text-[11px] text-warn">警告 {p.warnings.length}: {p.warnings[0]}</p>}
                <div className="mt-2 flex items-center gap-2">
                  <Button variant="primary" className="flex-1 py-1.5 text-[12px]" onClick={() => directorCall({ action: 'approve', id: p.id })}>
                    承認して ON AIR
                  </Button>
                  <Button className="py-1.5 text-[12px]" onClick={() => directorCall({ action: 'reject', id: p.id })}>
                    却下
                  </Button>
                  {left !== null && !director.paused && <span className="w-12 text-right font-mono text-[12px] tabular-nums text-accent">{left}s</span>}
                </div>
              </div>
            )
          })}
          {recent.length > 0 && (
            <ul className="space-y-1 pt-1">
              {recent.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-2 text-[11.5px] text-faint">
                  <span className="truncate">{proposalLabel(p)}</span>
                  <span className="shrink-0 font-mono text-[10px] tracking-[0.12em]">
                    {p.status === 'taken' ? (p.decidedBy === 'auto' ? 'AUTO' : '承認') : p.status === 'rejected' ? '却下' : '失効'}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Panel>
  )
}
