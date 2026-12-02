import { useMemo, useState } from 'react'
import { parseSceneCommand } from '../../shared/scene.ts'
import { Button, cx, NotYet, Panel } from '../components/ui.tsx'
import { useSettings } from '../lib/settings.ts'
import { useStudioBus } from '../lib/studioBus.ts'

/**
 * SCREEN 03: DIRECTOR
 * Phase 1: 映像制御 JSON（§8-4）を直接入力・検証して ON AIR できるコンソール。
 * AI 提案（ASSIST / AUTO）は Phase 5 でこの JSON を生成する側として接続する。
 */
export function DirectorScreen() {
  const settings = useSettings()
  const { state, take } = useStudioBus('control', settings.relayUrl)
  const [text, setText] = useState(() => JSON.stringify(state.program, null, 2))
  const result = useMemo(() => parseSceneCommand(text), [text])

  return (
    <div className="grid gap-5 p-5 xl:grid-cols-[minmax(0,1fr)_400px]">
      <Panel
        title="SCENE COMMAND ・ JSON"
        right={
          <span className={cx('font-mono text-[11px]', result.ok ? 'text-ok' : 'text-live')}>
            {result.ok ? (result.warnings.length ? `VALID ・ 警告 ${result.warnings.length}` : 'VALID') : 'INVALID'}
          </span>
        }
      >
        <textarea
          spellCheck={false}
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="h-[460px] w-full resize-y rounded-lg border border-line bg-void p-4 font-mono text-[13px] leading-relaxed text-mute focus:border-accent/60 focus:outline-none"
        />
        <div className="mt-3 flex items-center gap-2">
          <Button variant="primary" disabled={!result.ok} onClick={() => result.ok && take(result.value)}>
            ON AIR（TAKE）
          </Button>
          <Button onClick={() => setText(JSON.stringify(state.program, null, 2))}>現在の映像を読み込む</Button>
          {result.ok && (
            <Button onClick={() => setText(JSON.stringify(result.value, null, 2))}>正規化して整形</Button>
          )}
        </div>
        {(!result.ok || result.warnings.length > 0) && (
          <ul className="mt-3 space-y-1 rounded-lg border border-line bg-void/60 p-3 font-mono text-[12px]">
            {(result.ok ? result.warnings : result.errors).map((m) => (
              <li key={m} className={result.ok ? 'text-warn' : 'text-live'}>
                {m}
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <div className="flex flex-col gap-5">
        <Panel title="MODES">
          <dl className="space-y-3 text-[12.5px] leading-relaxed">
            <div>
              <dt className="font-mono text-[11px] tracking-[0.16em] text-accent">MANUAL</dt>
              <dd className="text-mute">人間がすべての映像を選択。STUDIO のシーンボタン、またはこの JSON コンソールで操作します。</dd>
            </div>
            <div>
              <dt className="font-mono text-[11px] tracking-[0.16em] text-accent">ASSIST（既定）</dt>
              <dd className="text-mute">AI が映像を提案し、人間が承認したものだけが ON AIR になります。</dd>
            </div>
            <div>
              <dt className="font-mono text-[11px] tracking-[0.16em] text-accent">AUTO</dt>
              <dd className="text-mute">AI が映像を自動選択。人間はいつでも停止・上書きできます。</dd>
            </div>
          </dl>
        </Panel>
        <Panel title="AI PROPOSALS">
          <NotYet phase={5}>
            Claude API による会話解析・テーマ判定・映像提案。API 経由の解析は「公式画面での実際の対話」とは別系統として扱い、混同しません（§4-2）。
          </NotYet>
        </Panel>
        <Panel title="KEYWORD ・ TIMELINE ・ DIAGRAM">
          <NotYet phase={4}>キーワード表示・年表表示・図解表示のワンクリック操作。</NotYet>
        </Panel>
      </div>
    </div>
  )
}
