import { useState } from 'react'
import { SPEAKER_LABEL, SPEAKERS, type AiStatus, type Analysis, type Speaker } from '../../shared/ai.ts'
import { KNOWLEDGE_LABEL_JA } from '../../shared/scene.ts'
import { useSettings } from '../lib/settings.ts'
import { useStudioBus } from '../lib/studioBus.ts'
import { Button, cx, inputCls, Panel, Segmented, type Tone } from './ui.tsx'

/**
 * CONVERSATION ・ API 解析（PHASE 5）
 *
 * Claude 公式画面の会話は自動取得しない（§4-2）。操作者が公式画面からコピーした抜粋やメモをここに入れ、
 * Claude API で解析する。API 解析は公式画面での対話とは別系統であり、そのことを常に表示する。
 */
export function aiPill(ai: AiStatus | null, relay: boolean): { tone: Tone; value: string; title: string } {
  if (!relay || !ai) return { tone: 'off', value: '—', title: 'AI 解析はリレー接続時のみ使えます' }
  if (ai.busy) return { tone: 'info', value: '解析中', title: `${ai.model} で解析しています` }
  if (ai.configured === 'no') return { tone: 'warn', value: '認証エラー', title: ai.lastError ?? 'API キーを確認してください' }
  if (ai.lastError) return { tone: 'warn', value: 'エラー', title: ai.lastError }
  if (ai.configured === 'unknown')
    return { tone: 'off', value: '未確認', title: '.env に ANTHROPIC_API_KEY が見つかりません（ant auth login 済みなら解析できます）' }
  return { tone: 'ok', value: ai.autoAnalyze ? '自動解析' : '待機', title: `${ai.model} ・ effort ${ai.effort}` }
}

export function AiPanel() {
  const settings = useSettings()
  const { ai, connection, aiCall, director } = useStudioBus('control', settings.relayUrl)
  const [speaker, setSpeaker] = useState<Speaker>('human')
  const [text, setText] = useState('')
  const [showLog, setShowLog] = useState(false)
  const relay = connection === 'relay' && ai !== null

  const add = (analyze: boolean) => {
    const t = text.trim()
    if (!t) return
    aiCall({ action: 'append', speaker, text: t, analyze })
    setText('')
    // 人間 → Claude → 人間… と交互に入れることが多いので話者を切り替える
    if (speaker !== 'note') setSpeaker(speaker === 'human' ? 'claude' : 'human')
  }

  const latest = ai?.analyses[0]

  return (
    <Panel
      title="CONVERSATION ・ API 解析"
      right={
        ai?.busy ? (
          <span className="font-mono text-[10px] tracking-[0.2em] text-accent">● 解析中</span>
        ) : (
          <span className="font-mono text-[10px] tracking-[0.14em] text-faint">CLAUDE API</span>
        )
      }
    >
      <p className="mb-3 rounded-md border border-line bg-void/50 px-3 py-2 text-[11.5px] leading-relaxed text-faint">
        公式画面の会話は自動では読み取りません。公式画面からコピーした発言やメモを貼り付けると、
        <span className="text-mute">Claude API（公式画面とは別系統）</span>
        で解析して映像を提案します。解析結果は公式画面上の対話ではありません。
      </p>

      {!relay ? (
        <p className="rounded-md border border-dashed border-line px-3 py-3 text-[12px] leading-relaxed text-faint">
          AI 解析はリレー接続時のみ使えます（API キーはリレー側だけで扱い、ブラウザには渡しません）。<code className="font-mono">npm run dev</code> で起動してください。
        </p>
      ) : (
        <>
          <div className="mb-2 flex items-center justify-between">
            <Segmented value={speaker} onChange={setSpeaker} options={SPEAKERS.map((s) => ({ value: s, label: SPEAKER_LABEL[s] }))} />
            <span className="text-[11px] text-faint">Ctrl+Enter で追加して解析</span>
          </div>
          <textarea
            aria-label="会話テキスト"
            className={cx(inputCls, 'min-h-[84px] resize-y text-[13px] leading-relaxed')}
            placeholder="公式画面の発言を貼り付け、またはメモを入力"
            value={text}
            maxLength={6000}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                e.preventDefault()
                add(true)
              }
            }}
          />
          <div className="mt-2 flex gap-2">
            <Button className="flex-1 py-1.5 text-[12px]" disabled={!text.trim()} onClick={() => add(false)}>
              追加
            </Button>
            <Button variant="primary" className="flex-1 py-1.5 text-[12px]" disabled={!text.trim() || ai.busy} onClick={() => add(true)}>
              追加して解析
            </Button>
            <Button
              className="py-1.5 text-[12px]"
              disabled={ai.transcript.length === 0 || ai.busy}
              onClick={() => aiCall({ action: 'analyze' })}
              title="入力済みの会話を解析"
            >
              解析
            </Button>
          </div>

          <label className="mt-3 flex items-start gap-2 text-[11.5px] leading-relaxed text-faint">
            <input
              type="checkbox"
              className="mt-0.5 accent-[#8ccfff]"
              checked={ai.autoAnalyze}
              onChange={(e) => aiCall({ action: 'setAuto', enabled: e.target.checked })}
            />
            <span>
              <span className="text-mute">自動解析</span> — 発言を追加するたびに（最短 {ai.minIntervalSec} 秒間隔で）会話テキストを Claude API に送信して解析します。
              有効にすると入力した内容が外部（Anthropic）に送信されます。
            </span>
          </label>

          {director?.mode === 'MANUAL' && (
            <p className="mt-2 text-[11.5px] text-warn">演出モードが MANUAL のため、解析結果は表示のみで提案はしません。</p>
          )}
          {ai.lastError && <p className="mt-2 rounded-md border border-warn/30 bg-warn/5 px-3 py-2 text-[11.5px] text-warn">{ai.lastError}</p>}

          {latest && <AnalysisView a={latest} />}

          <div className="mt-3 border-t border-line/70 pt-2">
            <div className="flex items-center justify-between">
              <button className="text-[11.5px] text-faint hover:text-mute" onClick={() => setShowLog(!showLog)}>
                {showLog ? '▾' : '▸'} 会話テキスト {ai.transcript.length} 件（メモリ上のみ・自動では保存しません）
              </button>
              {ai.transcript.length > 0 && (
                <button
                  className="ml-auto mr-3 text-[11px] text-faint hover:text-accent"
                  title="会話・解析結果をこのパソコンの ARCHIVE に保存します（外部には送信しません）"
                  onClick={() => {
                    if (
                      window.confirm(
                        `会話テキスト ${ai.transcript.length} 件と解析結果（テーマ・キーワード・要出典の主張）を、このパソコンの ARCHIVE（data/archive.sqlite）に保存します。\n外部には送信しません。続けて保存すると同じセッションに追記されます。よろしいですか？`,
                      )
                    )
                      aiCall({ action: 'archive' })
                  }}
                >
                  ARCHIVE に保存
                </button>
              )}
              {ai.transcript.length > 0 && (
                <button
                  className="text-[11px] text-faint hover:text-live"
                  onClick={() => {
                    if (window.confirm('入力した会話テキストをすべて消去しますか？（解析結果と提案は残ります）')) aiCall({ action: 'clear' })
                  }}
                >
                  消去
                </button>
              )}
            </div>
            {showLog && (
              <ul className="mt-2 max-h-[220px] space-y-1.5 overflow-auto pr-1">
                {ai.transcript.map((e) => (
                  <li key={e.id} className="group flex gap-2 text-[12px] leading-relaxed">
                    <span className={cx('shrink-0 font-mono text-[10px] leading-[18px]', e.speaker === 'claude' ? 'text-accent' : e.speaker === 'note' ? 'text-gold' : 'text-mute')}>
                      {SPEAKER_LABEL[e.speaker]}
                    </span>
                    <span className="line-clamp-3 flex-1 text-mute">{e.text}</span>
                    <button
                      className="shrink-0 text-[11px] text-faint opacity-0 group-hover:opacity-100 hover:text-live"
                      onClick={() => aiCall({ action: 'remove', id: e.id })}
                      title="この発言を外す"
                    >
                      ×
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </Panel>
  )
}

function AnalysisView({ a }: { a: Analysis }) {
  return (
    <div className="mt-3 space-y-2 rounded-lg border border-line bg-deep/60 px-3 py-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="label">ANALYSIS</span>
        <span className="font-mono text-[10px] text-faint">
          {new Date(a.at).toLocaleTimeString('ja-JP', { hour12: false })} ・ {(a.durationMs / 1000).toFixed(1)}s
        </span>
      </div>
      <div>
        <div className="text-[14px] font-medium leading-snug">{a.theme}</div>
        <div className="mt-0.5 font-mono text-[10.5px] tracking-[0.12em] text-faint">
          {a.category}
          {a.mood && <span className="ml-2 font-sans tracking-normal">雰囲気: {a.mood}</span>}
        </div>
        {a.summary && <p className="mt-1 text-[12px] leading-relaxed text-mute">{a.summary}</p>}
      </div>
      {a.keywords.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {a.keywords.map((k, i) => (
            <span key={i} className="rounded border border-line px-1.5 py-0.5 text-[11.5px] text-mute" title={k.knowledge ? KNOWLEDGE_LABEL_JA[k.knowledge] : undefined}>
              {k.text}
              {k.knowledge && <span className="ml-1 font-mono text-[9px] tracking-[0.1em] text-faint">{k.knowledge}</span>}
            </span>
          ))}
        </div>
      )}
      {a.concepts.length > 0 && (
        <div className="text-[11.5px] text-faint">
          概念:{' '}
          {a.concepts.map((c, i) => (
            <span key={i} className={cx('mr-2', c.kind === 'PHILOSOPHY' ? 'text-gold' : c.kind === 'SCIENCE' ? 'text-accent' : 'text-mute')}>
              {c.name}
            </span>
          ))}
        </div>
      )}
      <div
        className={cx(
          'rounded-md px-2.5 py-1.5 text-[12px] leading-relaxed',
          a.proposalId ? 'border border-accent/30 bg-accent/[0.05] text-mute' : 'border border-line text-faint',
        )}
      >
        <span className={cx('mr-1.5 font-mono text-[10px] tracking-[0.14em]', a.switchNow ? 'text-accent' : 'text-faint')}>
          {a.switchNow ? 'SWITCH' : 'KEEP'}
        </span>
        {a.reason}
        <div className="mt-0.5 text-[11px]">{a.proposalId ? '→ 提案キューに追加しました（DIRECTOR パネル）' : a.notProposed}</div>
      </div>
      {a.claimsNeedingSource.length > 0 && (
        <div className="text-[11.5px] leading-relaxed text-warn">
          出典の確認が必要:
          <ul className="ml-4 list-disc">
            {a.claimsNeedingSource.map((c, i) => (
              <li key={i}>{c}</li>
            ))}
          </ul>
        </div>
      )}
      {a.warnings.length > 0 && <div className="text-[11px] leading-relaxed text-faint">注意: {a.warnings.join(' / ')}</div>}
      <div className="font-mono text-[10px] text-faint">
        {a.model} ・ in {a.usage.input} / out {a.usage.output}
        {a.usage.cacheRead > 0 && ` / cache ${a.usage.cacheRead}`}
      </div>
    </div>
  )
}
