import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles.css'
import { getSettings, splitWidths } from './lib/settings.ts'
import { useStudioBus } from './lib/studioBus.ts'
import { OutputStage } from './visual/OutputStage.tsx'

/**
 * output.html — OBS ブラウザソース用の映像出力。
 * 操作 UI は一切描画しない（§15 操作パネルが録画に映り込まない）。
 *
 * クエリ:
 *   ?w=1114&h=1080   設計サイズ（既定: 設定の出力解像度の右側 58%）
 *   ?relay=ws://...  リレー URL
 *   ?label=0         素材の性質ラベル（CG表現 / 観測データ など）を非表示
 *   ?role=preview    操作パネル内プレビュー用（接続数の内訳にのみ影響）
 */
const q = new URLSearchParams(location.search)
const s = getSettings()
const { right } = splitWidths(s)
const W = Number(q.get('w')) || right
const H = Number(q.get('h')) || s.outputHeight
const relay = q.get('relay') || s.relayUrl
const role = q.get('role') === 'preview' ? 'preview' : 'output'

function Output() {
  const { state, report } = useStudioBus(role, relay)
  return (
    <div style={{ width: '100vw', height: '100vh' }}>
      <OutputStage state={state} width={W} height={H} showCgLabel={q.get('label') !== '0'} onReport={report} />
    </div>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Output />
  </StrictMode>,
)
