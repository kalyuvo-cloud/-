import { useState } from 'react'
import type { ObsStatus } from '../../shared/obs.ts'
import { getSettings, useSettings } from '../lib/settings.ts'
import { useMeters, useStudioBus, type ObsResult } from '../lib/studioBus.ts'
import { navigate } from '../lib/router.ts'
import { Button, cx, Panel } from './ui.tsx'

/** OBS 操作の共通ラッパ: 実行中フラグ・結果通知 */
export function useObsAction() {
  const settings = useSettings()
  const bus = useStudioBus('control', settings.relayUrl)
  const [busy, setBusy] = useState<string | null>(null)
  const run = async (key: string, fn: () => Promise<ObsResult>, quiet = false) => {
    setBusy(key)
    try {
      const r = await fn()
      if (!r.ok) bus.notify('error', r.error ?? 'OBS 操作に失敗しました')
      else if (r.message && !quiet) bus.notify('info', r.message)
      return r
    } finally {
      setBusy(null)
    }
  }
  return { ...bus, busy, run }
}

export function obsTone(c: ObsStatus['connection']) {
  return c === 'connected' ? 'ok' : c === 'connecting' ? 'info' : c === 'disabled' ? 'off' : 'warn'
}

export function obsLabel(c: ObsStatus['connection']) {
  return { connected: '接続中', connecting: '接続待ち', disconnected: '未接続', auth_failed: '認証エラー', disabled: '—' }[c]
}

// ───────────────────────── RECORDING ─────────────────────────

export function RecordPanel() {
  const { obs, obsCall, run, busy, connection } = useObsAction()
  const rec = obs.recording
  const connected = obs.connection === 'connected'
  const disabled = !connected || rec.transitioning || busy !== null

  const stop = () => {
    if (getSettings().confirmBeforeStopRecording && !confirm('録画を停止します。よろしいですか？')) return
    void run('stop', () => obsCall({ action: 'stopRecord' }))
  }

  return (
    <Panel
      title="RECORDING"
      right={
        <span className={cx('font-mono text-[13px] tabular-nums', rec.active ? (rec.paused ? 'text-warn' : 'text-live') : 'text-faint')}>
          {rec.active && !rec.paused && <span className="mr-2 inline-block h-2 w-2 animate-pulse rounded-full bg-live align-middle" />}
          {rec.timecode}
        </span>
      }
    >
      <div className="flex items-center gap-2">
        {!rec.active ? (
          <Button
            variant="danger"
            disabled={disabled}
            className="flex-1 py-2.5"
            onClick={() => void run('start', () => obsCall({ action: 'startRecord' }))}
          >
            <span className="h-2.5 w-2.5 rounded-full bg-white" /> {rec.transitioning ? '準備中…' : '録画開始'}
          </Button>
        ) : (
          <Button variant="ghost" disabled={disabled} className="flex-1 py-2.5" onClick={stop}>
            <span className="h-2.5 w-2.5 rounded-sm bg-live" /> {rec.transitioning ? '停止中…' : '録画停止'}
          </Button>
        )}
        <Button
          disabled={disabled || !rec.active}
          onClick={() =>
            void run('pause', () => obsCall({ action: rec.paused ? 'resumeRecord' : 'pauseRecord' }), true)
          }
        >
          {rec.paused ? '再開' : '一時停止'}
        </Button>
      </div>

      <div className="mt-3 space-y-1.5 text-[11.5px] leading-relaxed">
        {connection !== 'relay' ? (
          <p className="text-warn">リレー未接続のため録画を操作できません（npm run dev）。</p>
        ) : !connected ? (
          <p className={obs.connection === 'auth_failed' ? 'text-live' : 'text-faint'}>
            {obs.error ?? 'OBS に接続しています…'}{' '}
            <button className="text-accent underline-offset-2 hover:underline" onClick={() => navigate('settings')}>
              設定
            </button>
          </p>
        ) : (
          <>
            {rec.paused && <p className="text-warn">一時停止中 — 再開するまで録画されません。</p>}
            <DiskLine disk={obs.disk} />
            {rec.outputPath && !rec.active && (
              <p className="truncate font-mono text-[10.5px] text-faint" title={rec.outputPath}>
                最終ファイル: {rec.outputPath}
              </p>
            )}
          </>
        )}
      </div>
    </Panel>
  )
}

function DiskLine({ disk }: { disk: ObsStatus['disk'] }) {
  if (disk.level === 'unknown' || disk.freeGB === undefined) return <p className="text-faint">録画先の空き容量: 不明</p>
  const color = disk.level === 'critical' ? 'text-live' : disk.level === 'warn' ? 'text-warn' : 'text-faint'
  return (
    <p className={color} title={disk.path}>
      録画先の空き容量: <span className="font-mono">{disk.freeGB.toFixed(1)} GB</span>
      {disk.level === 'critical' && ' — 不足しています。録画開始はブロックされます'}
      {disk.level === 'warn' && ' — 残りわずかです'}
    </p>
  )
}

// ───────────────────────── OBS SCENES / SOURCES ─────────────────────────

export function ObsScenePanel() {
  const { obs, obsCall, run, busy } = useObsAction()
  if (obs.connection !== 'connected') return null
  return (
    <Panel title="OBS SCENE" right={<span className="font-mono text-[10.5px] text-faint">{obs.currentScene}</span>}>
      <div className="flex flex-wrap gap-1.5">
        {obs.scenes.map((s) => (
          <button
            key={s}
            disabled={busy !== null}
            onClick={() => void run('scene', () => obsCall({ action: 'setScene', scene: s }), true)}
            className={cx(
              'rounded-md border px-2.5 py-1.5 text-[12px] transition-colors',
              s === obs.currentScene ? 'border-live/60 bg-live/10 text-ink' : 'border-line bg-deep text-mute hover:border-[#3a4a63]',
            )}
          >
            {s}
          </button>
        ))}
      </div>
      {obs.sceneItems.length > 0 && (
        <ul className="mt-3 space-y-1 border-t border-line/60 pt-3">
          {obs.sceneItems.map((i) => (
            <li key={i.id} className="flex items-center justify-between text-[12.5px]">
              <span className={cx('truncate', i.enabled ? 'text-mute' : 'text-faint line-through')}>{i.name}</span>
              <Toggle
                on={i.enabled}
                label={`${i.name} を${i.enabled ? '非表示' : '表示'}`}
                onClick={() => void run('item', () => obsCall({ action: 'setItemEnabled', itemId: i.id, enabled: !i.enabled }), true)}
              />
            </li>
          ))}
        </ul>
      )}
      {!obs.studioSceneReady && (
        <p className="mt-3 text-[11.5px] text-faint">
          OBS に「ORIGIN STUDIO」シーンがありません。{' '}
          <button className="text-accent hover:underline" onClick={() => navigate('settings')}>
            設定から自動構成
          </button>
        </p>
      )}
    </Panel>
  )
}

function Toggle({ on, onClick, label }: { on: boolean; onClick: () => void; label: string }) {
  return (
    <button
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={onClick}
      className={cx('relative h-[18px] w-8 shrink-0 rounded-full transition-colors', on ? 'bg-accent/80' : 'bg-line')}
    >
      <span className={cx('absolute top-[2px] h-[14px] w-[14px] rounded-full bg-white transition-all', on ? 'left-[16px]' : 'left-[2px]')} />
    </button>
  )
}

// ───────────────────────── AUDIO ─────────────────────────

export function AudioPanel() {
  const { obs, obsCall, run } = useObsAction()
  if (obs.connection !== 'connected' || obs.audio.length === 0) return null
  return (
    <Panel title="AUDIO">
      <ul className="space-y-2.5">
        {obs.audio.map((a) => (
          <li key={a.name}>
            <div className="mb-1 flex items-center justify-between text-[12px]">
              <span className={cx('truncate', a.muted ? 'text-faint' : 'text-mute')}>{a.name}</span>
              <span className="flex items-center gap-2">
                <span className="font-mono text-[10.5px] text-faint">{a.volumeDb <= -100 ? '-∞' : a.volumeDb.toFixed(1)} dB</span>
                <button
                  onClick={() => void run('mute', () => obsCall({ action: 'setMute', input: a.name, muted: !a.muted }), true)}
                  className={cx(
                    'rounded border px-1.5 font-mono text-[9.5px] tracking-[0.12em]',
                    a.muted ? 'border-live/60 text-live' : 'border-line text-faint hover:text-mute',
                  )}
                >
                  {a.muted ? 'MUTED' : 'MUTE'}
                </button>
              </span>
            </div>
            <Meter name={a.name} muted={a.muted} />
          </li>
        ))}
      </ul>
    </Panel>
  )
}

function Meter({ name, muted }: { name: string; muted: boolean }) {
  const levels = useMeters()
  const db = levels[name] ?? -60
  const pct = Math.max(0, Math.min(1, (db + 60) / 60)) * 100
  return (
    <div className="relative h-1.5 overflow-hidden rounded-full bg-void">
      {/* -20dB / -9dB の目安 */}
      <div className="absolute inset-y-0 left-[66.6%] w-px bg-line" />
      <div className="absolute inset-y-0 left-[85%] w-px bg-line" />
      <div
        className={cx('h-full rounded-full transition-[width] duration-100', muted ? 'bg-faint/40' : db > -9 ? 'bg-live' : db > -20 ? 'bg-warn' : 'bg-ok')}
        style={{ width: `${muted ? 0 : pct}%` }}
      />
    </div>
  )
}
