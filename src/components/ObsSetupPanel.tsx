import { useState } from 'react'
import { STUDIO_SCENE_NAME } from '../../shared/obs.ts'
import { splitWidths, useSettings } from '../lib/settings.ts'
import { obsLabel, useObsAction } from './LivePanels.tsx'
import { Button, cx, Panel } from './ui.tsx'

/**
 * SETTINGS: OBS 接続状態と「ORIGIN STUDIO」シーンの自動構成。
 * OBS の設定を変更する操作なので、内容を明示して確認を取ってから実行する（§17）。
 */
export function ObsSetupPanel() {
  const s = useSettings()
  const { obs, obsCall, run, busy, connection } = useObsAction()
  const { left, right } = splitWidths(s)
  const [applyVideo, setApplyVideo] = useState(true)
  const [result, setResult] = useState<string | null>(null)
  const outputUrl = `${location.origin}/output.html`
  const v = obs.video
  const videoMismatch = v && (v.baseWidth !== s.outputWidth || v.baseHeight !== s.outputHeight || v.outputWidth !== s.outputWidth || v.fps !== 30)
  const connected = obs.connection === 'connected'

  const setup = async () => {
    const lines = [
      `OBS に次の構成を作成・更新します:`,
      `・シーン「${STUDIO_SCENE_NAME}」`,
      `・ブラウザソース「ORIGIN VISUAL」 ${right}×${s.outputHeight} を X=${left} に配置`,
      `・ウィンドウキャプチャ「Claude 公式画面」を左 ${left}×${s.outputHeight} に配置`,
      applyVideo && videoMismatch ? `・キャンバス/出力解像度を ${s.outputWidth}×${s.outputHeight}、30fps に変更` : '',
      '',
      '既存の他のシーンやソースは変更しません。実行しますか？',
    ].filter(Boolean)
    if (!confirm(lines.join('\n'))) return
    const r = await run(
      'setup',
      () =>
        obsCall({
          action: 'setupStudio',
          layout: { outputUrl, width: s.outputWidth, height: s.outputHeight, leftWidth: left },
          applyVideoSettings: applyVideo,
        }),
      true,
    )
    if (r.ok) setResult(r.message ?? '完了しました')
  }

  return (
    <Panel
      title="OBS ・ ORIGIN LIVE"
      right={
        <span className={cx('font-mono text-[11px]', connected ? 'text-ok' : obs.connection === 'auth_failed' ? 'text-live' : 'text-faint')}>
          {connection === 'relay' ? obsLabel(obs.connection) : 'リレー未接続'}
        </span>
      }
    >
      <dl className="grid grid-cols-[110px_1fr] gap-y-1.5 text-[12.5px]">
        <dt className="text-faint">接続先</dt>
        <dd className="font-mono text-mute">{obs.url || '—'}</dd>
        <dt className="text-faint">バージョン</dt>
        <dd className="text-mute">{obs.obsVersion ?? '—'}</dd>
        <dt className="text-faint">キャンバス</dt>
        <dd className={cx(videoMismatch ? 'text-warn' : 'text-mute')}>
          {v ? `${v.baseWidth}×${v.baseHeight} → 出力 ${v.outputWidth}×${v.outputHeight} ・ ${v.fps}fps` : '—'}
          {videoMismatch && ` （推奨: ${s.outputWidth}×${s.outputHeight} ・ 30fps）`}
        </dd>
        <dt className="text-faint">録画先</dt>
        <dd className="truncate font-mono text-[11.5px] text-mute" title={obs.disk.path}>
          {obs.disk.path ?? '—'}
          {obs.disk.freeGB !== undefined && ` （空き ${obs.disk.freeGB} GB）`}
        </dd>
      </dl>
      {obs.error && <p className="mt-3 rounded-md border border-warn/30 bg-warn/5 px-3 py-2 text-[12px] text-warn">{obs.error}</p>}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Button variant="primary" disabled={!connected || busy !== null || obs.recording.active} onClick={() => void setup()}>
          {busy === 'setup' ? '構成中…' : obs.studioSceneReady ? 'シーンを再構成' : 'OBS シーンを自動構成'}
        </Button>
        <Button disabled={connection !== 'relay' || busy !== null} onClick={() => void run('reconnect', () => obsCall({ action: 'reconnect' }), true)}>
          再接続
        </Button>
        <label className="ml-1 flex items-center gap-2 text-[12px] text-mute">
          <input type="checkbox" className="accent-[#8ccfff]" checked={applyVideo} onChange={(e) => setApplyVideo(e.target.checked)} />
          キャンバスを {s.outputWidth}×{s.outputHeight} / 30fps に合わせる
        </label>
      </div>
      {obs.recording.active && <p className="mt-2 text-[11.5px] text-faint">録画中は構成を変更できません。</p>}
      {result && <p className="mt-3 rounded-md border border-ok/30 bg-ok/5 px-3 py-2 text-[12px] leading-relaxed text-ok">{result}</p>}

      <details className="mt-4 text-[12.5px] text-mute">
        <summary className="cursor-pointer text-faint hover:text-mute">接続方法・手動で設定する場合</summary>
        <ol className="mt-2 list-decimal space-y-2 pl-5 leading-relaxed">
          <li>
            OBS → ツール → WebSocket サーバー設定 →「WebSocket サーバーを有効にする」。パスワードをプロジェクト直下の{' '}
            <code className="font-mono text-accent">.env</code> の <code className="font-mono text-accent">OBS_WS_PASSWORD</code> に記載し、
            <code className="font-mono text-accent">npm run dev</code> を再起動。
          </li>
          <li>
            ソース「ブラウザ」: URL <code className="font-mono text-accent">{outputUrl}</code>、幅 <b className="text-ink">{right}</b>・高さ{' '}
            <b className="text-ink">{s.outputHeight}</b>、位置 X=<b className="text-ink">{left}</b>, Y=0
          </li>
          <li>
            ソース「ウィンドウキャプチャ」で Claude を開いたブラウザを選択し、左 {left}×{s.outputHeight} に配置。ブラウザのウィンドウを縦長（約 {left}×
            {s.outputHeight}）にすると文字が最も大きく映ります。黒画面になる場合はキャプチャ方法を「Windows 10 (1903以降)」に変更するか、ディスプレイキャプチャ +
            クロップで代替します。
          </li>
          <li>この操作パネルは OBS に取り込まないでください（録画に映り込みません）。</li>
        </ol>
      </details>
    </Panel>
  )
}
