import { Button, Field, inputCls, Panel } from '../components/ui.tsx'
import { DEFAULT_SETTINGS, resetSettings, splitWidths, updateSettings, useSettings } from '../lib/settings.ts'

const RESOLUTIONS = [
  { w: 1920, h: 1080, label: '1920×1080（標準）' },
  { w: 2560, h: 1440, label: '2560×1440' },
  { w: 3840, h: 2160, label: '3840×2160（4K）' },
]

export function SettingsScreen() {
  const s = useSettings()
  const { left, right } = splitWidths(s)
  const outputUrl = `${location.origin}/output.html`

  return (
    <div className="grid max-w-[1400px] gap-5 p-5 xl:grid-cols-2">
      <Panel title="OUTPUT ・ 出力">
        <div className="space-y-4">
          <Field label="出力解像度">
            <select
              className={inputCls}
              value={`${s.outputWidth}x${s.outputHeight}`}
              onChange={(e) => {
                const [w, h] = e.target.value.split('x').map(Number)
                updateSettings({ outputWidth: w, outputHeight: h })
              }}
            >
              {RESOLUTIONS.map((r) => (
                <option key={r.label} value={`${r.w}x${r.h}`}>
                  {r.label}
                </option>
              ))}
            </select>
          </Field>
          <Field
            label={`左右分割 — LEFT ${Math.round(s.leftRatio * 100)}% / RIGHT ${Math.round((1 - s.leftRatio) * 100)}%`}
            hint={`Claude 画面 ${left}px ・ 映像 ${right}px。仕様の既定値は 42% / 58% です。`}
          >
            <input
              type="range"
              min={0.35}
              max={0.5}
              step={0.01}
              value={s.leftRatio}
              onChange={(e) => updateSettings({ leftRatio: Number(e.target.value) })}
              className="w-full accent-[#8ccfff]"
            />
          </Field>
        </div>
      </Panel>

      <Panel title="OBS ・ ブラウザソース設定">
        <ol className="list-decimal space-y-2 pl-5 text-[13px] leading-relaxed text-mute">
          <li>
            OBS のキャンバス（基本）解像度と出力解像度を <b className="text-ink">{s.outputWidth}×{s.outputHeight}</b> に設定。
          </li>
          <li>
            ソース「ブラウザ」を追加 → URL: <code className="rounded bg-void px-1.5 py-0.5 font-mono text-[12px] text-accent">{outputUrl}</code>
            <br />幅 <b className="text-ink">{right}</b> ・ 高さ <b className="text-ink">{s.outputHeight}</b>、位置 X=<b className="text-ink">{left}</b>, Y=0
          </li>
          <li>
            ソース「ウィンドウキャプチャ」で Claude を開いたブラウザを選択 → 幅 <b className="text-ink">{left}</b> に収まるようクロップ・配置（X=0, Y=0）。
            取り込めず黒画面になる場合は「キャプチャ方法: Windows 10 (1903以降)」を選ぶか、ブラウザのハードウェアアクセラレーションを無効化、またはディスプレイキャプチャ + クロップで代替します。
          </li>
          <li>この操作パネルは OBS に取り込まないでください（録画に映り込みません）。</li>
        </ol>
        <p className="mt-3 text-[11.5px] text-faint">OBS WebSocket による自動構成・録画操作は PHASE 2 で追加します。</p>
      </Panel>

      <Panel title="CONNECTIONS ・ 接続">
        <div className="space-y-4">
          <Field label="ORIGIN RELAY URL" hint="操作パネルと映像出力（OBS）を同期するローカルリレー。npm run dev で自動起動します。">
            <input className={inputCls} value={s.relayUrl} onChange={(e) => updateSettings({ relayUrl: e.target.value })} />
          </Field>
          <div className="grid grid-cols-[1fr_120px] gap-3">
            <Field label="OBS WebSocket ホスト">
              <input className={inputCls} value={s.obsHost} onChange={(e) => updateSettings({ obsHost: e.target.value })} />
            </Field>
            <Field label="ポート">
              <input
                className={inputCls}
                type="number"
                value={s.obsPort}
                onChange={(e) => updateSettings({ obsPort: Number(e.target.value) || DEFAULT_SETTINGS.obsPort })}
              />
            </Field>
          </div>
          <p className="rounded-lg border border-line bg-void/60 px-3 py-2.5 text-[12px] leading-relaxed text-faint">
            OBS のパスワードと Claude API キーはブラウザに保存しません。プロジェクト直下の <code className="font-mono text-mute">.env</code>
            （<code className="font-mono text-mute">.env.example</code> 参照）に記載し、ローカルサーバー側でのみ使用します（§17）。
          </p>
        </div>
      </Panel>

      <Panel title="STUDIO ・ 操作">
        <div className="space-y-4">
          <label className="flex items-center gap-3 text-[13px] text-mute">
            <input
              type="checkbox"
              className="accent-[#8ccfff]"
              checked={s.confirmBeforeStopRecording}
              onChange={(e) => updateSettings({ confirmBeforeStopRecording: e.target.checked })}
            />
            録画停止の前に確認する（PHASE 2 の録画操作で有効）
          </label>
          <label className="flex items-center gap-3 text-[13px] text-mute">
            <input
              type="checkbox"
              className="accent-[#8ccfff]"
              checked={s.showSafeArea}
              onChange={(e) => updateSettings({ showSafeArea: e.target.checked })}
            />
            プレビューにセーフエリアを表示
          </label>
          <div className="pt-2">
            <Button
              onClick={() => {
                if (confirm('すべての設定を既定値に戻します。よろしいですか？')) resetSettings()
              }}
            >
              設定を初期化
            </Button>
          </div>
        </div>
      </Panel>
    </div>
  )
}
