import { useEffect, useMemo, useState } from 'react'
import { KNOWLEDGE_CLASSES, KNOWLEDGE_LABEL_JA, type KnowledgeClass, type OverlaySpec, type SceneCommand } from '../../shared/scene.ts'
import { GRAPHIC_KIND_LABEL, type GraphicSpec } from '../../shared/graphics.ts'
import { newId } from '../../shared/director.ts'
import { CueBar, DirectorPanel, GraphicsPanel, SwitchModeToggle, type GraphicEntry } from '../components/DirectorPanels.tsx'
import { AiPanel } from '../components/AiPanel.tsx'
import { AudioPanel, ObsScenePanel, RecordPanel } from '../components/LivePanels.tsx'
import { Button, cx, Field, inputCls, Panel } from '../components/ui.tsx'
import { BUILTIN_GRAPHICS } from '../lib/graphicPresets.ts'
import { useDirectorLibrary } from '../lib/libraryApi.ts'
import { PRESET_GROUPS } from '../lib/presets.ts'
import { publishIssues, type Asset, ASSET_API, NATURE_LABEL } from '../../shared/assets.ts'
import { navigate } from '../lib/router.ts'
import { splitWidths, updateSettings, useSettings } from '../lib/settings.ts'
import { matches, useSwitcher, type Shot } from '../lib/switcher.ts'

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', 'Q', 'W']

interface ShotItem extends Shot {
  id: string
  hint: string
}
interface ShotGroup {
  id: string
  label: string
  items: ShotItem[]
  /** ユーザーのシーンリスト（現在の映像を追加できる） */
  rundownId?: string
}

export function StudioScreen() {
  const settings = useSettings()
  const { state, setOverlay, setGraphic, fire, mode, takeCue, cue } = useSwitcher()
  const program = state.program
  const { left, right } = splitWidths(settings)
  const leftPct = settings.leftRatio * 100
  const { lib, update } = useDirectorLibrary()
  const [groupId, setGroupId] = useState<string>('ep001')

  const groups = useMemo<ShotGroup[]>(() => {
    const builtin: ShotGroup[] = PRESET_GROUPS.map((g) => ({
      id: g.id,
      label: g.label,
      items: g.presets.map((p) => ({ id: p.id, label: p.label, hint: p.hint, command: p.command })),
    }))
    const user: ShotGroup[] = (lib?.rundowns ?? []).map((r) => ({
      id: r.id,
      label: r.name,
      rundownId: r.id,
      items: r.items.map((it) => ({
        id: it.id,
        label: it.label,
        hint: it.note || (it.graphic ? `＋図解: ${it.graphic.title || GRAPHIC_KIND_LABEL[it.graphic.kind]}` : it.command.scene.subject),
        command: it.command,
        ...(it.graphic !== undefined ? { graphic: it.graphic } : {}),
      })),
    }))
    return [...builtin, ...user]
  }, [lib])
  const group = groups.find((g) => g.id === groupId) ?? groups[0]
  const shots = group.items

  const graphicEntries = useMemo<GraphicEntry[]>(
    () => [
      ...BUILTIN_GRAPHICS.map((g) => ({ ...g, builtin: true })),
      ...(lib?.graphics ?? []).map((g) => ({ id: g.id, label: g.graphic.title, graphic: g.graphic })),
    ],
    [lib],
  )

  const addCurrentToRundown = (rundownId: string) =>
    void update((d) => ({
      ...d,
      rundowns: d.rundowns.map((r) =>
        r.id === rundownId
          ? { ...r, items: [...r.items, { id: newId('item'), label: program.overlay.title || program.scene.subject, command: program, graphic: state.graphic }] }
          : r,
      ),
    }))

  // keyboard shortcuts (§15)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (t.closest('input, textarea, select, [contenteditable], [role="dialog"]') || e.metaKey || e.ctrlKey || e.altKey) return
      const k = e.key.toUpperCase()
      const idx = KEYS.indexOf(k)
      if (idx >= 0 && shots[idx]) {
        e.preventDefault()
        fire(shots[idx])
      } else if (k === 'H') {
        e.preventDefault()
        setOverlay({ ...program.overlay, visible: !program.overlay.visible })
      } else if (k === 'G') {
        e.preventDefault()
        setGraphic(null)
      } else if (k === 'ENTER' && mode === 'CUE' && state.cue) {
        e.preventDefault() // フォーカス中のボタンを押さずに TAKE する
        takeCue()
      } else if (k === 'ESCAPE' && mode === 'CUE' && state.cue) {
        cue(null)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [fire, setOverlay, setGraphic, takeCue, cue, program.overlay, shots, mode, state.cue])

  return (
    <div className="grid min-h-full grid-cols-[minmax(0,1fr)_360px] gap-5 p-5">
      {/* ── Program monitor ── */}
      <div className="flex min-w-0 flex-col gap-5">
        <section>
          <div className="mb-2 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <span className="label">PROGRAM</span>
              <span className="font-mono text-[11px] text-faint">
                {settings.outputWidth}×{settings.outputHeight} ・ LEFT {left}px / RIGHT {right}px
              </span>
            </div>
            <label className="flex items-center gap-2 text-[12px] text-faint">
              <input
                type="checkbox"
                checked={settings.showSafeArea}
                onChange={(e) => updateSettings({ showSafeArea: e.target.checked })}
                className="accent-[#8ccfff]"
              />
              セーフエリア
            </label>
          </div>
          <div className="relative aspect-video w-full overflow-hidden rounded-xl border border-line bg-black shadow-[0_30px_80px_-30px_rgba(0,0,0,0.8)]">
            <div className="absolute inset-y-0 left-0 flex flex-col" style={{ width: `${leftPct}%` }}>
              <ClaudeCapturePlaceholder width={left} height={settings.outputHeight} />
            </div>
            <div className="absolute inset-y-0 right-0" style={{ width: `${100 - leftPct}%` }}>
              <iframe
                title="ORIGIN VISUAL preview"
                src={`/output.html?role=preview&w=${right}&h=${settings.outputHeight}`}
                className="h-full w-full border-0"
              />
            </div>
            <div className="pointer-events-none absolute inset-y-0 w-px bg-line/60" style={{ left: `${leftPct}%` }} />
            {settings.showSafeArea && (
              <div className="pointer-events-none absolute inset-[5%] rounded border border-dashed border-gold/50">
                <div className="absolute inset-[5.3%] rounded border border-dashed border-accent/40" />
              </div>
            )}
          </div>
        </section>

        {mode === 'CUE' && <CueBar />}

        <ScenePresets
          program={program}
          graphic={state.graphic}
          cueCommand={state.cue?.command ?? null}
          onFire={fire}
          groups={groups}
          group={group}
          onGroup={setGroupId}
          onAddCurrent={group.rundownId ? () => addCurrentToRundown(group.rundownId!) : undefined}
        />

        <GraphicsPanel entries={graphicEntries} />
      </div>

      {/* ── Right rail ── */}
      <div className="flex flex-col gap-5">
        <RecordPanel />
        <DirectorPanel />
        <AiPanel />
        <OverlayPanel key={state.revision} overlay={program.overlay} onApply={setOverlay} />
        <NowPlaying
          program={program}
          graphic={state.graphic}
          onClearGraphic={() => setGraphic(null)}
          onClearAsset={() => fire({ label: '素材を外す', command: { ...program, scene: { ...program.scene, asset_id: undefined, transition: 'CROSSFADE' } } })}
        />
        <ObsScenePanel />
        <AudioPanel />
      </div>
    </div>
  )
}

function ClaudeCapturePlaceholder({ width, height }: { width: number; height: number }) {
  return (
    <div className="relative flex h-full flex-col bg-[#0d111a]">
      <div className="flex items-center gap-1.5 border-b border-line/60 px-[4%] py-[2.2%]">
        <span className="h-1.5 w-1.5 rounded-full bg-line" />
        <span className="h-1.5 w-1.5 rounded-full bg-line" />
        <span className="h-1.5 w-1.5 rounded-full bg-line" />
        <span className="ml-2 font-mono text-[10px] text-faint">claude.ai</span>
      </div>
      <div className="flex flex-1 flex-col justify-center gap-[5%] px-[8%]">
        <div className="ml-auto h-[5%] w-[55%] rounded-lg bg-panel-2" />
        <div className="space-y-[3%]">
          <div className="h-[1.2vh] min-h-1.5 w-[92%] rounded bg-line/70" />
          <div className="h-[1.2vh] min-h-1.5 w-[86%] rounded bg-line/70" />
          <div className="h-[1.2vh] min-h-1.5 w-[64%] rounded bg-line/70" />
        </div>
        <div className="ml-auto h-[5%] w-[40%] rounded-lg bg-panel-2" />
        <div className="space-y-[3%]">
          <div className="h-[1.2vh] min-h-1.5 w-[90%] rounded bg-line/50" />
          <div className="h-[1.2vh] min-h-1.5 w-[72%] rounded bg-line/50" />
        </div>
      </div>
      <div className="absolute inset-x-[6%] bottom-[5%] rounded-lg border border-line/70 bg-void/80 p-[3%] backdrop-blur">
        <p className="font-mono text-[10px] tracking-[0.2em] text-accent">CLAUDE 公式画面 — OBS キャプチャ領域</p>
        <p className="mt-1 text-[11px] leading-relaxed text-mute">
          実際の Claude Web 画面を OBS でキャプチャし、この位置（{width}×{height}）に配置します。この枠は操作パネル内の目安表示で、出力には含まれません。
        </p>
      </div>
    </div>
  )
}

function ScenePresets({
  program,
  graphic,
  cueCommand,
  onFire,
  groups,
  group,
  onGroup,
  onAddCurrent,
}: {
  program: SceneCommand
  graphic: GraphicSpec | null
  cueCommand: SceneCommand | null
  onFire: (s: Shot) => void
  groups: ShotGroup[]
  group: ShotGroup
  onGroup: (id: string) => void
  onAddCurrent?: () => void
}) {
  const s = useSettings()
  return (
    <Panel
      title="SCENES"
      right={
        <div className="flex items-center gap-3">
          <span className="hidden text-[11.5px] text-faint 2xl:inline">1〜0, Q, W で切替 ・ H テロップ ・ Ctrl+K 検索</span>
          <SwitchModeToggle />
        </div>
      }
    >
      <div className="mb-3 flex flex-wrap items-center gap-2">
        {groups.map((g) => (
          <button
            key={g.id}
            onClick={() => onGroup(g.id)}
            className={cx(
              'rounded-md border px-2.5 py-1 text-[12px] transition-colors',
              g.id === group.id ? 'border-accent/50 bg-accent/10 text-accent' : 'border-line text-faint hover:text-mute',
            )}
          >
            {g.rundownId && <span className="mr-1 font-mono text-[10px] opacity-70">LIST</span>}
            {g.label}
          </button>
        ))}
        <button onClick={() => navigate('director')} className="rounded-md border border-dashed border-line px-2.5 py-1 text-[12px] text-faint hover:text-mute">
          ＋ シーンリスト
        </button>
        {onAddCurrent && (
          <Button className="ml-auto px-2.5 py-1 text-[12px]" onClick={onAddCurrent}>
            現在の映像をこのリストに追加
          </Button>
        )}
      </div>
      {group.items.length === 0 && (
        <p className="rounded-lg border border-dashed border-line px-4 py-6 text-center text-[12.5px] text-faint">
          このシーンリストは空です。映像を出してから「現在の映像をこのリストに追加」で登録できます。
        </p>
      )}
      <div className="grid grid-cols-2 gap-2.5 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-6">
        {group.items.map((p, i) => {
          const live = matches(p, program, graphic)
          const cued = s.switchMode === 'CUE' && cueCommand !== null && matches(p, cueCommand, undefined)
          return (
            <button
              key={p.id}
              onClick={() => onFire(p)}
              className={cx(
                'group relative flex min-h-[92px] flex-col items-start rounded-lg border px-3 py-2.5 text-left transition-all duration-200',
                live
                  ? 'border-live/70 bg-live/[0.07] shadow-[0_0_0_1px_rgba(255,90,95,0.25)]'
                  : cued
                    ? 'border-accent/70 bg-accent/[0.07]'
                    : 'border-line bg-deep hover:-translate-y-px hover:border-[#3a4a63] hover:bg-panel-2',
              )}
            >
              <div className="flex w-full items-center justify-between">
                <span className="font-mono text-[10px] tracking-[0.16em] text-faint">
                  {p.command.scene.mode}
                  {p.graphic && ' ＋図解'}
                </span>
                {KEYS[i] && <kbd className="rounded border border-line px-1.5 font-mono text-[10px] text-faint">{KEYS[i]}</kbd>}
              </div>
              <span className="mt-1.5 text-[14px] font-medium leading-snug">{p.label}</span>
              <span className="mt-0.5 line-clamp-2 text-[11.5px] leading-snug text-faint">{p.hint}</span>
              {live && <span className="absolute bottom-2 right-2.5 font-mono text-[9.5px] tracking-[0.2em] text-live">ON AIR</span>}
              {!live && cued && <span className="absolute bottom-2 right-2.5 font-mono text-[9.5px] tracking-[0.2em] text-accent">CUE</span>}
            </button>
          )
        })}
      </div>
    </Panel>
  )
}

function OverlayPanel({ overlay, onApply }: { overlay: OverlaySpec; onApply: (o: OverlaySpec) => void }) {
  const [draft, setDraft] = useState<OverlaySpec>(overlay)
  const dirty =
    draft.title !== overlay.title || draft.subtitle !== overlay.subtitle || draft.knowledge !== overlay.knowledge
  return (
    <Panel
      title="TELOP"
      right={
        <span className={cx('font-mono text-[10px] tracking-[0.2em]', overlay.visible ? 'text-live' : 'text-faint')}>
          {overlay.visible ? '● 表示中' : '非表示'}
        </span>
      }
    >
      <div className="space-y-3">
        <Field label="タイトル">
          <input className={inputCls} value={draft.title} maxLength={80} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
        </Field>
        <Field label="サブタイトル">
          <input className={inputCls} value={draft.subtitle} maxLength={120} onChange={(e) => setDraft({ ...draft, subtitle: e.target.value })} />
        </Field>
        <Field label="情報の分類（§11）" hint="科学的事実と解釈を視聴者が区別できるように表示します">
          <select
            className={inputCls}
            value={draft.knowledge ?? ''}
            onChange={(e) => setDraft({ ...draft, knowledge: (e.target.value || undefined) as KnowledgeClass | undefined })}
          >
            <option value="">（表示しない）</option>
            {KNOWLEDGE_CLASSES.map((k) => (
              <option key={k} value={k}>
                {k} — {KNOWLEDGE_LABEL_JA[k]}
              </option>
            ))}
          </select>
        </Field>
        <div className="flex gap-2 pt-1">
          <Button variant="primary" className="flex-1" onClick={() => onApply({ ...draft, visible: true })}>
            {dirty ? '更新して表示' : '表示'}
          </Button>
          <Button onClick={() => onApply({ ...overlay, visible: false })} disabled={!overlay.visible}>
            隠す
          </Button>
        </div>
      </div>
    </Panel>
  )
}

function useAssetInfo(id: string | undefined) {
  const [a, setA] = useState<Asset | null>(null)
  useEffect(() => {
    if (!id) return
    let alive = true
    fetch(`${ASSET_API}/${id}`)
      .then((r) => (r.ok ? (r.json() as Promise<Asset>) : null))
      .then((x) => alive && setA(x))
      .catch(() => alive && setA(null))
    return () => {
      alive = false
    }
  }, [id])
  return id && a?.id === id ? a : null
}

function NowPlaying({
  program,
  graphic,
  onClearAsset,
  onClearGraphic,
}: {
  program: SceneCommand
  graphic: GraphicSpec | null
  onClearAsset: () => void
  onClearGraphic: () => void
}) {
  const asset = useAssetInfo(program.scene.asset_id)
  const rows: [string, string][] = [
    ['MODE', program.scene.mode],
    ['CATEGORY', program.scene.category],
    ['SUBJECT', program.scene.subject],
    ['TRANSITION', program.scene.transition],
    ['CAMERA', program.visual.camera],
    ['LIGHTING', program.visual.lighting],
  ]
  return (
    <Panel title="NOW ON AIR">
      <dl className="grid grid-cols-[96px_1fr] gap-y-1.5 text-[12px]">
        {rows.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="font-mono text-[10.5px] tracking-[0.14em] text-faint">{k}</dt>
            <dd className="font-mono text-mute">{v}</dd>
          </div>
        ))}
      </dl>
      {program.scene.asset_id && (
        <div className="mt-3 rounded-md border border-line bg-void/50 px-3 py-2 text-[12px]">
          <div className="flex items-center justify-between gap-2">
            <span className="truncate text-mute">素材: {asset ? asset.title || asset.filename : '（読み込み中 / 見つかりません）'}</span>
            <button onClick={onClearAsset} className="shrink-0 text-[11px] text-accent hover:underline">
              外す
            </button>
          </div>
          {asset && (
            <div className="mt-1 text-[11px] text-faint">
              {NATURE_LABEL[asset.nature].ja}
              {asset.credit && ` ・ © ${asset.credit}`}
            </div>
          )}
          {asset && !asset.publishable && (
            <div className="mt-1 text-[11px] text-warn">公開不可: {publishIssues(asset).join('・')}</div>
          )}
        </div>
      )}
      {graphic && (
        <div className="mt-3 flex items-center justify-between gap-2 rounded-md border border-gold/30 bg-gold/[0.04] px-3 py-2 text-[12px]">
          <span className="truncate text-mute">
            図解: {GRAPHIC_KIND_LABEL[graphic.kind]} {graphic.title && `「${graphic.title}」`}
          </span>
          <button onClick={onClearGraphic} className="shrink-0 text-[11px] text-gold hover:underline">
            消す
          </button>
        </div>
      )}
      {program.source_required && (
        <p className="mt-3 rounded-md border border-warn/30 bg-warn/5 px-3 py-2 text-[11.5px] leading-relaxed text-warn">
          このシーンは出典の登録が必要です（SOURCE 管理は PHASE 7）。
        </p>
      )}
    </Panel>
  )
}
