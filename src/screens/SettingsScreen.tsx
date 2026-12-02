import { Button, Field, inputCls, Panel } from '../components/ui.tsx'
import { resetSettings, splitWidths, updateSettings, useSettings } from '../lib/settings.ts'
import { ObsSetupPanel } from '../components/ObsSetupPanel.tsx'

const RESOLUTIONS = [
  { w: 1920, h: 1080, label: '1920×1080（標準）' },
  { w: 2560, h: 1440, label: '2560×1440' },
  { w: 3840, h: 2160, label: '3840×2160（4K）' },
]

export function SettingsScreen() {
  const s = useSettings()
  const { left, right } = splitWidths(s)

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

      <ObsSetupPanel />

      <Panel title="CONNECTIONS ・ 接続">
        <div className="space-y-4">
          <Field label="ORIGIN RELAY URL" hint="操作パネルと映像出力（OBS）を同期するローカルリレー。npm run dev で自動起動します。">
            <input className={inputCls} value={s.relayUrl} onChange={(e) => updateSettings({ relayUrl: e.target.value })} />
          </Field>
          <p className="rounded-lg border border-line bg-void/60 px-3 py-2.5 text-[12px] leading-relaxed text-faint">
            OBS の接続先・パスワードと Claude API キーはブラウザに保存しません。プロジェクト直下の <code className="font-mono text-mute">.env</code>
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
            録画停止の前に確認する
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
