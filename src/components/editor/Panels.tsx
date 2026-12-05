import { useEffect, useState } from 'react'
import type { Asset } from '../../../shared/assets.ts'
import {
  AUDIO_ROLE_LABEL,
  AUDIO_ROLES,
  EDIT_FORMATS,
  EDIT_TRANSITION_LABEL,
  EDIT_TRANSITIONS,
  formatTime,
  ITEM_ROLES,
  RECORDING_ROLES,
  SHORTS_LAYOUT_LABEL,
  SHORTS_LAYOUTS,
  SUBTITLE_FONTS,
  tidyCues,
  type AudioItem,
  type Clip,
  type EditCheck,
  type EditFormat,
  type EditJob,
  type EditProject,
  type ItemRole,
  type PlacedClip,
  type RecordingRole,
  type SubtitleCue,
  type SubtitleStyle,
} from '../../../shared/edit.ts'
import { autoCues, parseSRT, toSRT } from '../../../shared/subtitles.ts'
import { editApi } from '../../lib/editApi.ts'
import { getBusInstance } from '../../lib/studioBus.ts'
import { Button, cx, inputCls, NotYet, Segmented } from '../ui.tsx'

type Change = (fn: (p: EditProject) => EditProject) => void
const notify = (level: 'info' | 'warn' | 'error', m: string) => getBusInstance()?.notify(level, m)
const r3 = (n: number) => Math.round(n * 1000) / 1000

/** 秒の数値入力（Enter / フォーカスを外したときに確定） */
export function SecField({ label, value, onChange, min = 0, max = 6 * 3600, step = 0.1 }: { label: string; value: number; onChange: (v: number) => void; min?: number; max?: number; step?: number }) {
  const [draft, setDraft] = useState<string | null>(null)
  const commit = () => {
    if (draft === null) return
    const n = Number(draft)
    if (Number.isFinite(n)) onChange(r3(Math.min(max, Math.max(min, n))))
    setDraft(null)
  }
  return (
    <label className="block">
      <span className="mb-1 block text-[11px] text-faint">{label}</span>
      <input
        type="number"
        step={step}
        className={cx(inputCls, 'py-1.5 font-mono text-[12.5px]')}
        value={draft ?? String(r3(value))}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && commit()}
      />
    </label>
  )
}

function Volume({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return (
    <div className="flex items-center gap-2">
      <input type="range" min={0} max={2} step={0.05} value={value} onChange={(e) => onChange(Number(e.target.value))} className="flex-1 accent-[#8ccfff]" />
      <span className="w-11 text-right font-mono text-[11px] text-mute">{Math.round(value * 100)}%</span>
    </div>
  )
}

// ───────────────────────── 選択中の要素 ─────────────────────────

export function ClipInspector({
  placed,
  project,
  change,
  sourceDuration,
  label,
  visualAssets,
  onDelete,
  onSplitScenes,
  sceneCount,
}: {
  placed: PlacedClip
  project: EditProject
  change: Change
  sourceDuration: number
  label: string
  visualAssets: Asset[]
  onDelete: () => void
  onSplitScenes: () => void
  sceneCount: number
}) {
  const c = placed.clip
  const set = (patch: Partial<Clip>) => change((p) => ({ ...p, clips: p.clips.map((x) => (x.id === c.id ? { ...x, ...patch } : x)) }))
  const move = (d: -1 | 1) =>
    change((p) => {
      const i = p.clips.findIndex((x) => x.id === c.id)
      const j = i + d
      if (j < 0 || j >= p.clips.length) return p
      const clips = [...p.clips]
      ;[clips[i], clips[j]] = [clips[j], clips[i]]
      return { ...p, clips }
    })
  const max = sourceDuration > 0 ? sourceDuration : 6 * 3600
  return (
    <div className="space-y-3">
      <div>
        <div className="label">CLIP {placed.index + 1} / {project.clips.length}</div>
        <div className="mt-1 truncate text-[13.5px]">{label}</div>
        <div className="font-mono text-[11px] text-faint">
          タイムライン {formatTime(placed.start, true)} – {formatTime(placed.end, true)}（{formatTime(placed.duration, true)}）
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <SecField label="IN（素材内）" value={c.in} max={c.out - 0.1} onChange={(v) => set({ in: v })} />
        <SecField label="OUT（素材内）" value={c.out} min={c.in + 0.1} max={max} onChange={(v) => set({ out: v })} />
      </div>
      {placed.index > 0 && (
        <div className="grid grid-cols-[1fr_88px] gap-2">
          <label className="block">
            <span className="mb-1 block text-[11px] text-faint">前のクリップからのつなぎ</span>
            <select className={cx(inputCls, 'py-1.5 text-[12.5px]')} value={c.transition} onChange={(e) => set({ transition: e.target.value as Clip['transition'] })}>
              {EDIT_TRANSITIONS.map((t) => (
                <option key={t} value={t}>
                  {EDIT_TRANSITION_LABEL[t]}
                </option>
              ))}
            </select>
          </label>
          {c.transition !== 'CUT' && <SecField label="長さ（秒）" value={c.transitionSec} min={0.1} max={3} onChange={(v) => set({ transitionSec: v })} />}
        </div>
      )}
      <div>
        <span className="mb-1 block text-[11px] text-faint">クリップの音量</span>
        <Volume value={c.volume} onChange={(v) => set({ volume: v })} />
      </div>
      {c.source.kind === 'recording' && (
        <label className="block">
          <span className="mb-1 block text-[11px] text-faint">映像差し替え（音声は録画のまま）</span>
          <select
            className={cx(inputCls, 'py-1.5 text-[12.5px]')}
            value={c.videoOverride?.assetId ?? ''}
            onChange={(e) => set({ videoOverride: e.target.value ? { assetId: e.target.value } : undefined })}
          >
            <option value="">（差し替えない: 収録画面）</option>
            {visualAssets.map((a) => (
              <option key={a.id} value={a.id}>
                {a.kind === 'video' ? '▶ ' : ''}
                {a.title || a.filename}
                {a.publishable ? '' : '（公開不可）'}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className="block">
        <span className="mb-1 block text-[11px] text-faint">メモ（タイムラインに表示）</span>
        <input className={cx(inputCls, 'py-1.5 text-[12.5px]')} value={c.note ?? ''} maxLength={200} onChange={(e) => set({ note: e.target.value || undefined })} />
      </label>
      <div className="flex flex-wrap gap-2">
        <Button className="px-2.5 py-1.5 text-[12px]" onClick={() => move(-1)} disabled={placed.index === 0} title="前へ">
          ← 前へ
        </Button>
        <Button className="px-2.5 py-1.5 text-[12px]" onClick={() => move(1)} disabled={placed.index === project.clips.length - 1} title="後ろへ">
          後ろへ →
        </Button>
        {sceneCount > 0 && (
          <Button className="px-2.5 py-1.5 text-[12px]" onClick={onSplitScenes} title="収録中の映像切替の位置でクリップを分ける">
            映像切替で分割（{sceneCount}）
          </Button>
        )}
        <Button className="ml-auto px-2.5 py-1.5 text-[12px] hover:text-live" onClick={onDelete}>
          削除
        </Button>
      </div>
    </div>
  )
}

export function CueInspector({ cue, change, onDelete }: { cue: SubtitleCue; change: Change; onDelete: () => void }) {
  const set = (patch: Partial<SubtitleCue>) => change((p) => ({ ...p, subtitles: p.subtitles.map((x) => (x.id === cue.id ? { ...x, ...patch } : x)) }))
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <span className="label">{cue.kind === 'TELOP' ? 'TELOP' : 'SUBTITLE'}</span>
        <Segmented
          value={cue.kind}
          onChange={(k) => set({ kind: k })}
          options={[
            { value: 'SUBTITLE', label: '字幕' },
            { value: 'TELOP', label: 'テロップ' },
          ]}
        />
      </div>
      <label className="block">
        <span className="mb-1 block text-[11px] text-faint">本文（改行 = 行替え、**語** = 強調）</span>
        <textarea className={cx(inputCls, 'min-h-[76px] resize-y text-[13px] leading-relaxed')} value={cue.text} maxLength={400} onChange={(e) => set({ text: e.target.value })} />
      </label>
      <div className="grid grid-cols-2 gap-2">
        <SecField label="開始" value={cue.start} max={cue.end - 0.1} onChange={(v) => set({ start: v })} />
        <SecField label="終了" value={cue.end} min={cue.start + 0.1} onChange={(v) => set({ end: v })} />
      </div>
      <label className="block">
        <span className="mb-1 block text-[11px] text-faint">話者</span>
        <select className={cx(inputCls, 'py-1.5 text-[12.5px]')} value={cue.speaker} onChange={(e) => set({ speaker: e.target.value as SubtitleCue['speaker'] })}>
          <option value="none">（指定なし）</option>
          <option value="human">人間</option>
          <option value="claude">Claude（公式画面の対話）</option>
          <option value="narration">ナレーション</option>
        </select>
      </label>
      <div className="flex justify-end">
        <Button className="px-2.5 py-1.5 text-[12px] hover:text-live" onClick={onDelete}>
          削除
        </Button>
      </div>
    </div>
  )
}

export function AudioInspector({ item, asset, change, onDelete }: { item: AudioItem; asset?: Asset; change: Change; onDelete: () => void }) {
  const set = (patch: Partial<AudioItem>) => change((p) => ({ ...p, audio: p.audio.map((x) => (x.id === item.id ? { ...x, ...patch } : x)) }))
  return (
    <div className="space-y-3">
      <div>
        <div className="label">AUDIO</div>
        <div className="mt-1 truncate text-[13.5px]">{asset ? asset.title || asset.filename : '（素材が見つかりません）'}</div>
        {asset && !asset.publishable && <div className="text-[11px] text-warn">公開不可の素材です（本番の書き出しはできません）</div>}
      </div>
      <label className="block">
        <span className="mb-1 block text-[11px] text-faint">役割</span>
        <select className={cx(inputCls, 'py-1.5 text-[12.5px]')} value={item.role} onChange={(e) => set({ role: e.target.value as ItemRole })}>
          {ITEM_ROLES.map((r) => (
            <option key={r} value={r}>
              {AUDIO_ROLE_LABEL[r]}
            </option>
          ))}
        </select>
      </label>
      <div className="grid grid-cols-3 gap-2">
        <SecField label="開始" value={item.start} onChange={(v) => set({ start: v })} />
        <SecField label="長さ" value={item.duration} min={0.1} onChange={(v) => set({ duration: v })} />
        <SecField label="素材内の位置" value={item.in} onChange={(v) => set({ in: v })} />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <SecField label="フェードイン" value={item.fadeIn} max={item.duration / 2} onChange={(v) => set({ fadeIn: v })} />
        <SecField label="フェードアウト" value={item.fadeOut} max={item.duration / 2} onChange={(v) => set({ fadeOut: v })} />
      </div>
      <div>
        <span className="mb-1 block text-[11px] text-faint">音量</span>
        <Volume value={item.volume} onChange={(v) => set({ volume: v })} />
      </div>
      <label className="flex items-center gap-2 text-[12px] text-mute">
        <input type="checkbox" className="accent-[#8ccfff]" checked={item.loop} onChange={(e) => set({ loop: e.target.checked })} />
        素材が短いときは繰り返す
      </label>
      <div className="flex justify-end">
        <Button className="px-2.5 py-1.5 text-[12px] hover:text-live" onClick={onDelete}>
          削除
        </Button>
      </div>
    </div>
  )
}

// ───────────────────────── 字幕 ─────────────────────────

export function SubtitleTools({
  project,
  change,
  time,
  duration,
  selectedClip,
  onSeek,
  onSelectCue,
}: {
  project: EditProject
  change: Change
  time: number
  duration: number
  selectedClip: PlacedClip | null
  onSeek: (t: number) => void
  onSelectCue: (id: string) => void
}) {
  const [text, setText] = useState('')
  const [range, setRange] = useState<'from' | 'clip' | 'all'>('from')
  const s = project.subtitleStyle
  const setStyle = (patch: Partial<SubtitleStyle>) => change((p) => ({ ...p, subtitleStyle: { ...p.subtitleStyle, ...patch } }))

  const generate = () => {
    const [start, end] =
      range === 'clip' && selectedClip ? [selectedClip.start, selectedClip.end] : range === 'all' ? [0, duration] : [time, undefined]
    const cues = autoCues(text, s, start, end)
    if (!cues.length) return
    change((p) => ({ ...p, subtitles: tidyCues([...p.subtitles, ...cues]) }))
    notify('info', `字幕を ${cues.length} 枚作成しました（${formatTime(cues[0].start)}〜）`)
    setText('')
  }

  const importSrt = async (f: File) => {
    const cues = parseSRT(await f.text(), 0)
    if (!cues.length) return notify('warn', 'SRT から字幕を読み取れませんでした')
    change((p) => ({ ...p, subtitles: tidyCues([...p.subtitles, ...cues]) }))
    notify('info', `${cues.length} 枚の字幕を読み込みました`)
  }

  const download = () => {
    const blob = new Blob([toSRT(project.subtitles, 'SUBTITLE')], { type: 'text/plain;charset=utf-8' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `${project.name || 'subtitles'}.srt`
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }

  return (
    <div className="space-y-4">
      <section className="space-y-2">
        <div className="label">テキストから字幕を作る</div>
        <p className="text-[11.5px] leading-relaxed text-faint">
          台本・書き起こし・公式画面からコピーした対話を貼り付けると、意味のまとまり（句読点・助詞）で 1 行 {s.maxChars} 字・最大 {s.maxLines} 行に分け、読む速さで時間を割り付けます。行頭の「人間:」「Claude:」で話者を指定できます。
        </p>
        <textarea className={cx(inputCls, 'min-h-[96px] resize-y text-[12.5px] leading-relaxed')} value={text} onChange={(e) => setText(e.target.value)} placeholder="人間: 何もないところから、すべては始まったのでしょうか？" />
        <div className="flex items-center gap-2">
          <select className={cx(inputCls, 'w-auto flex-1 py-1.5 text-[12px]')} value={range} onChange={(e) => setRange(e.target.value as typeof range)}>
            <option value="from">再生位置（{formatTime(time)}）から読む速さで</option>
            <option value="clip" disabled={!selectedClip}>
              選択中のクリップの範囲に収める
            </option>
            <option value="all">動画全体に収める</option>
          </select>
          <Button variant="primary" className="py-1.5 text-[12px]" disabled={!text.trim()} onClick={generate}>
            作成
          </Button>
        </div>
        <NotYet phase={8}>音声からの自動書き起こし（音声認識）は未実装です。外部ツールで作った SRT は読み込めます。</NotYet>
      </section>

      <section className="flex flex-wrap items-center gap-2">
        <label className="cursor-pointer rounded-lg border border-line bg-deep px-3 py-1.5 text-[12px] hover:border-[#3a4a63]">
          SRT を読み込む
          <input type="file" accept=".srt,.vtt,text/plain" className="hidden" onChange={(e) => e.target.files?.[0] && void importSrt(e.target.files[0])} />
        </label>
        <Button className="py-1.5 text-[12px]" disabled={!project.subtitles.length} onClick={download}>
          SRT を保存
        </Button>
        <Button
          className="ml-auto py-1.5 text-[12px] hover:text-live"
          disabled={!project.subtitles.length}
          onClick={() => window.confirm(`字幕・テロップ ${project.subtitles.length} 件をすべて削除しますか？（元に戻す: Ctrl+Z）`) && change((p) => ({ ...p, subtitles: [] }))}
        >
          すべて削除
        </Button>
      </section>

      <section className="space-y-2">
        <div className="label">スタイル（§9-2）</div>
        <label className="flex items-center gap-2 text-[12px] text-mute">
          <input type="checkbox" className="accent-[#8ccfff]" checked={project.burnSubtitles} onChange={(e) => change((p) => ({ ...p, burnSubtitles: e.target.checked }))} />
          完成動画に字幕を焼き込む（オフでも SRT は書き出します）
        </label>
        <div className="grid grid-cols-2 gap-2">
          <label className="block">
            <span className="mb-1 block text-[11px] text-faint">フォント</span>
            <select className={cx(inputCls, 'py-1.5 text-[12px]')} value={s.font} onChange={(e) => setStyle({ font: e.target.value })}>
              {[...new Set([s.font, ...SUBTITLE_FONTS])].map((f) => (
                <option key={f}>{f}</option>
              ))}
            </select>
          </label>
          <SecField label="サイズ（px, 1080p）" value={s.size} min={20} max={120} step={1} onChange={(v) => setStyle({ size: Math.round(v) })} />
          <label className="block">
            <span className="mb-1 block text-[11px] text-faint">文字色 / 強調色</span>
            <div className="flex gap-2">
              <input type="color" value={s.color} onChange={(e) => setStyle({ color: e.target.value.toUpperCase() })} className="h-8 w-full cursor-pointer rounded border border-line bg-void" />
              <input type="color" value={s.highlight} onChange={(e) => setStyle({ highlight: e.target.value.toUpperCase() })} className="h-8 w-full cursor-pointer rounded border border-line bg-void" />
            </div>
          </label>
          <label className="block">
            <span className="mb-1 block text-[11px] text-faint">背景</span>
            <select className={cx(inputCls, 'py-1.5 text-[12px]')} value={s.background} onChange={(e) => setStyle({ background: e.target.value as SubtitleStyle['background'] })}>
              <option value="SHADOW">縁取り・影</option>
              <option value="BOX">半透明の帯</option>
              <option value="NONE">なし</option>
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-[11px] text-faint">位置</span>
            <select className={cx(inputCls, 'py-1.5 text-[12px]')} value={s.position} onChange={(e) => setStyle({ position: e.target.value as SubtitleStyle['position'] })}>
              <option value="BOTTOM">下</option>
              <option value="MIDDLE">中央</option>
              <option value="TOP">上</option>
            </select>
          </label>
          <div className="grid grid-cols-2 gap-2">
            <SecField label="行数" value={s.maxLines} min={1} max={3} step={1} onChange={(v) => setStyle({ maxLines: Math.round(v) })} />
            <SecField label="1 行の字数" value={s.maxChars} min={8} max={40} step={1} onChange={(v) => setStyle({ maxChars: Math.round(v) })} />
          </div>
          <SecField label="最短表示（秒）" value={s.minDuration} min={0.5} max={5} onChange={(v) => setStyle({ minDuration: v })} />
          <SecField label="最長表示（秒）" value={s.maxDuration} min={1} max={20} onChange={(v) => setStyle({ maxDuration: v })} />
        </div>
      </section>

      <section>
        <div className="label mb-1.5">一覧（{project.subtitles.length}）</div>
        <ul className="max-h-[260px] space-y-1 overflow-auto pr-1">
          {project.subtitles.map((c) => (
            <li key={c.id}>
              <button
                className={cx('flex w-full gap-2 rounded px-1.5 py-1 text-left text-[12px] hover:bg-panel-2', time >= c.start && time < c.end && 'bg-accent/10')}
                onClick={() => {
                  onSeek(c.start)
                  onSelectCue(c.id)
                }}
              >
                <span className="w-12 shrink-0 font-mono text-[10.5px] text-faint">{formatTime(c.start)}</span>
                {c.kind === 'TELOP' && <span className="shrink-0 text-[10px] text-gold">テロップ</span>}
                <span className="line-clamp-2 text-mute">{c.text.replace(/\*\*/g, '')}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}

// ───────────────────────── 音声 ─────────────────────────

export function AudioPanel({
  project,
  change,
  audioAssets,
  maxStreams,
  onAdd,
}: {
  project: EditProject
  change: Change
  audioAssets: Asset[]
  maxStreams: number
  onAdd: (asset: Asset, role: ItemRole) => void
}) {
  const [assetId, setAssetId] = useState('')
  const [role, setRole] = useState<ItemRole>('BGM')
  const streams = Math.max(1, maxStreams)
  return (
    <div className="space-y-4">
      <section className="space-y-2">
        <div className="label">ミックス（§9-3: 役割ごとに独立して調整）</div>
        {AUDIO_ROLES.map((r) => (
          <div key={r} className="grid grid-cols-[104px_1fr_auto] items-center gap-2">
            <span className={cx('truncate text-[12px]', project.mix[r].muted ? 'text-faint line-through' : 'text-mute')}>{AUDIO_ROLE_LABEL[r]}</span>
            <Volume value={project.mix[r].volume} onChange={(v) => change((p) => ({ ...p, mix: { ...p.mix, [r]: { ...p.mix[r], volume: v } } }))} />
            <button
              className={cx('rounded border px-1.5 font-mono text-[10px]', project.mix[r].muted ? 'border-warn/50 text-warn' : 'border-line text-faint')}
              onClick={() => change((p) => ({ ...p, mix: { ...p.mix, [r]: { ...p.mix[r], muted: !p.mix[r].muted } } }))}
            >
              M
            </button>
          </div>
        ))}
        <p className="text-[11px] leading-relaxed text-faint">「Claude 画面の音」は公式画面から実際に出た音、「AI 音声（生成）」は別に作った読み上げ等で、区別して管理します。</p>
      </section>

      <section className="space-y-2">
        <div className="label">録画の音声トラック</div>
        <p className="text-[11px] leading-relaxed text-faint">OBS の音声トラックごとに役割を割り当てます（例: 1 = マイク → 人間の音声、2 = デスクトップ → Claude 画面の音）。</p>
        {Array.from({ length: streams }, (_, i) => (
          <div key={i} className="grid grid-cols-[72px_1fr] items-center gap-2">
            <span className="font-mono text-[11px] text-faint">TRACK {i + 1}</span>
            <select
              className={cx(inputCls, 'py-1.5 text-[12px]')}
              value={project.trackRoles[i] ?? (streams === 1 ? 'PROGRAM' : 'NONE')}
              onChange={(e) =>
                change((p) => {
                  const roles = [...p.trackRoles]
                  while (roles.length <= i) roles.push('NONE')
                  roles[i] = e.target.value as RecordingRole
                  return { ...p, trackRoles: roles }
                })
              }
            >
              {RECORDING_ROLES.map((r) => (
                <option key={r} value={r}>
                  {r === 'NONE' ? '使わない' : AUDIO_ROLE_LABEL[r]}
                </option>
              ))}
            </select>
          </div>
        ))}
      </section>

      <section className="space-y-2">
        <div className="label">BGM・効果音・環境音を追加</div>
        {audioAssets.length === 0 ? (
          <p className="rounded-md border border-dashed border-line px-3 py-2.5 text-[11.5px] leading-relaxed text-faint">
            音声素材がありません。VISUAL LIBRARY で <code className="font-mono">AUDIO/BGM</code> などに MP3・WAV を追加してください（ライセンスと商用利用の確認を忘れずに）。
          </p>
        ) : (
          <>
            <select className={cx(inputCls, 'py-1.5 text-[12px]')} value={assetId} onChange={(e) => setAssetId(e.target.value)}>
              <option value="">素材を選ぶ</option>
              {audioAssets.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.title || a.filename}（{formatTime(a.duration ?? 0)}）{a.publishable ? '' : ' ・ 公開不可'}
                </option>
              ))}
            </select>
            <div className="flex gap-2">
              <select className={cx(inputCls, 'flex-1 py-1.5 text-[12px]')} value={role} onChange={(e) => setRole(e.target.value as ItemRole)}>
                {ITEM_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {AUDIO_ROLE_LABEL[r]}
                  </option>
                ))}
              </select>
              <Button
                variant="primary"
                className="py-1.5 text-[12px]"
                disabled={!assetId}
                onClick={() => {
                  const a = audioAssets.find((x) => x.id === assetId)
                  if (a) onAdd(a, role)
                }}
              >
                再生位置に追加
              </Button>
            </div>
          </>
        )}
        <NotYet phase={8}>音声合成（読み上げ）API は未実装です。別に生成した AI 音声は素材として追加し、役割を「AI 音声（生成）」にしてください。</NotYet>
      </section>
    </div>
  )
}

// ───────────────────────── 出力 ─────────────────────────

export function FormatPanel({ project, change }: { project: EditProject; change: Change }) {
  return (
    <div className="space-y-3">
      <div className="label">出力形式（§9-4）</div>
      <div className="grid grid-cols-2 gap-2">
        {(Object.keys(EDIT_FORMATS) as EditFormat[]).map((f) => (
          <button
            key={f}
            onClick={() => change((p) => ({ ...p, format: f }))}
            className={cx('rounded-lg border px-3 py-2 text-left', project.format === f ? 'border-accent/60 bg-accent/10' : 'border-line bg-deep hover:border-[#3a4a63]')}
          >
            <div className="text-[13px]">{EDIT_FORMATS[f].label}</div>
            <div className="mt-0.5 font-mono text-[10.5px] text-faint">{EDIT_FORMATS[f].spec}</div>
          </button>
        ))}
      </div>
      {project.format === 'SHORTS' && (
        <>
          <label className="block">
            <span className="mb-1 block text-[11px] text-faint">縦型での収録画面の使い方</span>
            <select className={cx(inputCls, 'py-1.5 text-[12px]')} value={project.shortsLayout} onChange={(e) => change((p) => ({ ...p, shortsLayout: e.target.value as EditProject['shortsLayout'] }))}>
              {SHORTS_LAYOUTS.map((l) => (
                <option key={l} value={l}>
                  {SHORTS_LAYOUT_LABEL[l]}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-[11px] text-faint">収録時の左（Claude 画面）の比率: {Math.round(project.leftRatio * 100)}%</span>
            <input type="range" min={0.2} max={0.8} step={0.01} value={project.leftRatio} onChange={(e) => change((p) => ({ ...p, leftRatio: Number(e.target.value) }))} className="w-full accent-[#8ccfff]" />
          </label>
        </>
      )}
      <div className="grid grid-cols-2 gap-2">
        <SecField label="冒頭のフェードイン" value={project.fadeInSec} max={5} onChange={(v) => change((p) => ({ ...p, fadeInSec: v }))} />
        <SecField label="最後のフェードアウト" value={project.fadeOutSec} max={5} onChange={(v) => change((p) => ({ ...p, fadeOutSec: v }))} />
      </div>
    </div>
  )
}

export function ExportPanel({ project, savedRev, saving, jobs }: { project: EditProject; savedRev: number; saving: boolean; jobs: EditJob[] }) {
  const [check, setCheck] = useState<EditCheck | null>(null)
  const [checkError, setCheckError] = useState<string | null>(null)
  const [pkg, setPkg] = useState(true)
  const [busy, setBusy] = useState(false)
  const id = project.id

  useEffect(() => {
    if (saving) return
    let alive = true
    editApi
      .check(id)
      .then((c) => {
        if (!alive) return
        setCheck(c)
        setCheckError(null)
      })
      .catch((e: Error) => alive && setCheckError(e.message))
    return () => {
      alive = false
    }
  }, [id, savedRev, saving])

  const start = async (draft: boolean) => {
    if (draft && !window.confirm('確認用（DRAFT）として書き出します。映像に「DRAFT ・ 確認用 ・ 公開不可」の透かしが入ります。公開には使えません。よろしいですか？')) return
    setBusy(true)
    try {
      await editApi.exportProject(id, { draft, package: pkg })
      notify('info', '書き出しを開始しました')
    } catch (e) {
      notify('error', (e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const mine = jobs.filter((j) => j.kind === 'proxy' || j.projectId === id)
  const running = jobs.some((j) => j.state === 'running' || j.state === 'queued')
  return (
    <div className="space-y-4">
      <section className="space-y-2">
        <div className="label">書き出し前の確認</div>
        {saving && <p className="text-[11.5px] text-faint">保存中…</p>}
        {checkError && <p className="text-[11.5px] text-warn">{checkError}</p>}
        {check && (
          <>
            <p className="font-mono text-[12px] text-mute">
              長さ {formatTime(check.duration, true)} ・ {EDIT_FORMATS[project.format].spec}
            </p>
            {check.errors.map((m, i) => (
              <p key={`e${i}`} className="rounded-md border border-live/40 bg-live/5 px-2.5 py-1.5 text-[11.5px] leading-relaxed text-live">
                {m}
              </p>
            ))}
            {check.blockers.map((m, i) => (
              <p key={`b${i}`} className="rounded-md border border-warn/40 bg-warn/5 px-2.5 py-1.5 text-[11.5px] leading-relaxed text-warn">
                {m}
              </p>
            ))}
            {check.warnings.map((m, i) => (
              <p key={`w${i}`} className="text-[11.5px] leading-relaxed text-faint">
                ・{m}
              </p>
            ))}
            {!check.errors.length && !check.blockers.length && <p className="text-[11.5px] text-ok">書き出せます（使用素材 {check.assets.length} 件はすべて公開可）</p>}
          </>
        )}
      </section>
      <section className="space-y-2">
        <label className="flex items-start gap-2 text-[12px] leading-relaxed text-mute">
          <input type="checkbox" className="mt-0.5 accent-[#8ccfff]" checked={pkg} onChange={(e) => setPkg(e.target.checked)} />
          <span>
            Premiere Pro / After Effects 用に個別保存（字幕なし版・音声 stem・字幕ファイル・クレジット）
          </span>
        </label>
        <Button variant="primary" className="w-full" disabled={busy || !check || check.errors.length > 0 || check.blockers.length > 0} onClick={() => void start(false)}>
          書き出し（{EDIT_FORMATS[project.format].label}）
        </Button>
        {check && check.blockers.length > 0 && check.errors.length === 0 && (
          <Button className="w-full" disabled={busy} onClick={() => void start(true)}>
            確認用（DRAFT・透かし入り）で書き出す
          </Button>
        )}
        {running && <p className="text-[11px] text-faint">書き出しは 1 本ずつ順番に実行します。OBS で録画中は開始しません。</p>}
        <p className="text-[11px] leading-relaxed text-faint">書き出しはファイルを作るだけです。YouTube などへの公開（アップロード）は自動では行いません。</p>
      </section>
      <section className="space-y-2">
        <div className="label">履歴</div>
        {mine.length === 0 && <p className="text-[11.5px] text-faint">まだ書き出していません。</p>}
        {mine.map((j) => (
          <JobCard key={j.id} job={j} />
        ))}
      </section>
    </div>
  )
}

export function JobCard({ job: j }: { job: EditJob }) {
  const active = j.state === 'running' || j.state === 'queued'
  return (
    <div className={cx('rounded-lg border px-3 py-2', j.state === 'failed' ? 'border-live/40' : j.state === 'done' ? 'border-ok/30' : 'border-line')}>
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-[12.5px]">{j.label}</span>
        <span className={cx('shrink-0 font-mono text-[10px] tracking-[0.12em]', j.state === 'done' ? 'text-ok' : j.state === 'failed' ? 'text-live' : 'text-accent')}>
          {{ queued: '待機', running: `${Math.round(j.progress * 100)}%`, done: '完了', failed: '失敗', cancelled: '中止' }[j.state]}
        </span>
      </div>
      {active && (
        <>
          <div className="mt-1.5 h-1 overflow-hidden rounded bg-line">
            <div className="h-full bg-accent transition-[width] duration-500" style={{ width: `${j.progress * 100}%` }} />
          </div>
          <div className="mt-1 flex items-center justify-between text-[11px] text-faint">
            <span className="truncate">{j.step}</span>
            <button className="shrink-0 hover:text-live" onClick={() => window.confirm('書き出しを中止しますか？') && void editApi.cancel(j.id).catch((e: Error) => notify('error', e.message))}>
              中止
            </button>
          </div>
        </>
      )}
      {j.error && <p className="mt-1 break-words text-[11px] leading-relaxed text-live">{j.error}</p>}
      {j.state === 'done' && j.outDir && (
        <div className="mt-1.5 space-y-1">
          <div className="break-all font-mono text-[10.5px] text-faint">{j.outDir}</div>
          {j.files.length > 0 && <div className="text-[11px] text-faint">{j.files.join(' ・ ')}</div>}
          {j.warnings.map((w, i) => (
            <div key={i} className="text-[11px] text-warn">
              {w}
            </div>
          ))}
          <div className="flex gap-2 pt-0.5">
            <button className="text-[11px] text-accent hover:underline" onClick={() => void editApi.reveal(j.id).catch((e: Error) => notify('error', e.message))}>
              フォルダを開く
            </button>
            <button className="text-[11px] text-accent hover:underline" onClick={() => void navigator.clipboard?.writeText(j.outDir!).then(() => notify('info', 'パスをコピーしました'))}>
              パスをコピー
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
