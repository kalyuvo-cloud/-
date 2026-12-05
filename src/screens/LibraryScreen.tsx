import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react'
import {
  ASSET_TREE,
  COMMERCIAL,
  LICENSES,
  LICENSE_LABEL,
  NATURES,
  NATURE_LABEL,
  assetFileUrl,
  assetThumbUrl,
  publishIssues,
  type Asset,
  type AssetMeta,
  type CommercialUse,
} from '../../shared/assets.ts'
import { Button, cx, Field, inputCls, Panel, Segmented } from '../components/ui.tsx'
import { formatBytes, formatDuration, saveMeta, uploadAsset, useLibrary } from '../lib/assetsApi.ts'
import { useSettings } from '../lib/settings.ts'
import { useStudioBus } from '../lib/studioBus.ts'

type Filter = 'ALL' | 'FAVORITE' | 'PUBLISHABLE' | 'NEEDS_REVIEW'
const COMMERCIAL_LABEL: Record<CommercialUse, string> = { unknown: '未確認', allowed: '可', not_allowed: '不可' }

/**
 * SCREEN 02: VISUAL LIBRARY（§7-3, §12）
 * 素材の検索・カテゴリー・タグ・プレビュー・お気に入り・ライセンス情報・素材追加。
 */
export function LibraryScreen() {
  const s = useSettings()
  const bus = useStudioBus('control', s.relayUrl)
  const { info, error, loading, reload, replace } = useLibrary()
  const [category, setCategory] = useState<string>('ALL')
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>('ALL')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [uploads, setUploads] = useState<{ name: string; ratio: number }[]>([])
  const [dragging, setDragging] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const assets = useMemo(() => info?.assets ?? [], [info])
  const counts = useMemo(() => {
    const m = new Map<string, number>()
    for (const a of assets) {
      const top = a.category.split('/')[0]
      m.set(top, (m.get(top) ?? 0) + 1)
      if (a.category !== top) m.set(a.category, (m.get(a.category) ?? 0) + 1)
    }
    return m
  }, [assets])

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    return assets.filter((a) => {
      if (category !== 'ALL' && a.category !== category && !a.category.startsWith(category + '/')) return false
      if (filter === 'FAVORITE' && !a.favorite) return false
      if (filter === 'PUBLISHABLE' && !a.publishable) return false
      if (filter === 'NEEDS_REVIEW' && a.publishable) return false
      if (!q) return true
      return [a.title, a.filename, a.category, a.source, a.credit, ...a.tags].some((x) => x.toLowerCase().includes(q))
    })
  }, [assets, category, query, filter])

  const selected = assets.find((a) => a.id === selectedId) ?? null
  const onAirId = bus.state.program.scene.asset_id

  const uploadCategory = category === 'ALL' ? 'UNCATEGORIZED' : category
  const doUpload = async (files: FileList | File[]) => {
    for (const f of Array.from(files)) {
      setUploads((u) => [...u, { name: f.name, ratio: 0 }])
      try {
        const a = await uploadAsset(f, uploadCategory, (ratio) =>
          setUploads((u) => u.map((x) => (x.name === f.name ? { ...x, ratio } : x))),
        )
        bus.notify('info', `「${a.filename}」を ${a.category} に追加しました。ライセンスと素材の性質を設定してください。`)
        setSelectedId(a.id)
      } catch (e) {
        bus.notify('error', `「${f.name}」を追加できません: ${(e as Error).message}`)
      } finally {
        setUploads((u) => u.filter((x) => x.name !== f.name))
      }
    }
    await reload(false)
  }

  const onDrop = (e: DragEvent) => {
    e.preventDefault()
    setDragging(false)
    if (e.dataTransfer.files.length) void doUpload(e.dataTransfer.files)
  }

  const toggleFavorite = async (a: Asset) => {
    try {
      replace(await saveMeta(a.id, { favorite: !a.favorite }))
    } catch (e) {
      bus.notify('error', (e as Error).message)
    }
  }

  const putOnAir = (a: Asset | null) => {
    const p = bus.state.program
    bus.take({
      ...p,
      scene: { ...p.scene, asset_id: a?.id, transition: 'CROSSFADE' },
      source_required: a ? p.source_required || a.nature === 'observation' || a.nature === 'simulation' : p.source_required,
    })
    if (a && !a.publishable) bus.notify('warn', `「${a.title || a.filename}」は公開用に使用できません（${publishIssues(a).join('・')}）。収録はできますが、公開前に差し替えてください。`)
  }

  return (
    <div
      className="grid min-h-full gap-5 p-5 lg:grid-cols-[250px_minmax(0,1fr)_380px]"
      onDragOver={(e) => {
        e.preventDefault()
        setDragging(true)
      }}
      onDragLeave={(e) => e.currentTarget === e.target && setDragging(false)}
      onDrop={onDrop}
    >
      {/* ── Categories ── */}
      <Panel title="CATEGORIES" className="self-start">
        <ul className="space-y-0.5 text-[12.5px]">
          <li>
            <CatItem label="すべて" value="ALL" count={assets.length} active={category} onSelect={setCategory} />
          </li>
          {Object.entries(ASSET_TREE).map(([top, subs]) => (
            <li key={top}>
              <CatItem label={top} value={top} count={counts.get(top) ?? 0} active={category} onSelect={setCategory} mono />
              {subs.length > 0 && (category === top || category.startsWith(top + '/')) && (
                <ul className="ml-3 border-l border-line pl-2">
                  {subs.map((sub) => (
                    <li key={sub}>
                      <CatItem label={sub} value={`${top}/${sub}`} count={counts.get(`${top}/${sub}`) ?? 0} active={category} onSelect={setCategory} mono small />
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
          {(counts.get('UNCATEGORIZED') ?? 0) > 0 && (
            <li>
              <CatItem label="UNCATEGORIZED" value="UNCATEGORIZED" count={counts.get('UNCATEGORIZED') ?? 0} active={category} onSelect={setCategory} mono />
            </li>
          )}
        </ul>
        {info && (
          <p className="mt-4 break-all border-t border-line/60 pt-3 font-mono text-[10.5px] leading-relaxed text-faint" title={info.root}>
            {info.root}
          </p>
        )}
      </Panel>

      {/* ── Grid ── */}
      <div className="flex min-w-0 flex-col gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <input
            className={cx(inputCls, 'max-w-xs')}
            placeholder="検索（タイトル・タグ・出典）"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <Segmented<Filter>
            value={filter}
            onChange={setFilter}
            options={[
              { value: 'ALL', label: 'ALL' },
              { value: 'FAVORITE', label: '★' },
              { value: 'PUBLISHABLE', label: '公開可' },
              { value: 'NEEDS_REVIEW', label: '要確認' },
            ]}
          />
          <div className="ml-auto flex gap-2">
            <Button onClick={() => void reload(true)} disabled={loading}>
              {loading ? '読み込み中…' : '再読み込み'}
            </Button>
            <Button variant="primary" onClick={() => fileRef.current?.click()}>
              素材を追加
            </Button>
            <input
              ref={fileRef}
              type="file"
              multiple
              accept="image/jpeg,image/png,image/webp,image/avif,video/mp4,video/webm,video/quicktime,.m4v,audio/*,.mp3,.wav,.m4a,.aac,.ogg,.flac"
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.length) void doUpload(e.target.files)
                e.target.value = ''
              }}
            />
          </div>
        </div>

        {error && <p className="rounded-lg border border-live/40 bg-live/5 px-4 py-3 text-[12.5px] text-live">{error}</p>}
        {info && info.ffprobe === false && (
          <p className="rounded-lg border border-warn/30 bg-warn/5 px-4 py-2.5 text-[12px] text-warn">
            FFmpeg が見つかりません。動画の長さ・サムネイルを取得できません（winget install Gyan.FFmpeg）。
          </p>
        )}
        {uploads.map((u) => (
          <div key={u.name} className="rounded-lg border border-line bg-panel px-4 py-2 text-[12px] text-mute">
            {u.name} → {uploadCategory}
            <div className="mt-1.5 h-1 rounded-full bg-void">
              <div className="h-full rounded-full bg-accent transition-[width]" style={{ width: `${u.ratio * 100}%` }} />
            </div>
          </div>
        ))}

        <div
          className={cx(
            'relative min-h-[420px] rounded-xl border p-3 transition-colors',
            dragging ? 'border-accent/70 bg-accent/5' : 'border-line bg-panel/40',
          )}
        >
          {visible.length === 0 ? (
            <div className="flex h-[400px] flex-col items-center justify-center gap-3 text-center">
              <div className="font-serif text-[20px] tracking-[0.08em]">{assets.length ? '該当する素材がありません' : '素材はまだありません'}</div>
              <p className="max-w-md text-[12.5px] leading-relaxed text-faint">
                ここにファイルをドロップするか「素材を追加」から追加できます（追加先: <span className="font-mono text-mute">{uploadCategory}</span>）。
                ASSETS フォルダに直接コピーした場合は「再読み込み」を押してください。素材がなくても映像はプロシージャル（3D）で表示されます。
              </p>
            </div>
          ) : (
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-3">
              {visible.map((a) => (
                <AssetCard
                  key={a.id}
                  a={a}
                  selected={a.id === selectedId}
                  onAir={a.id === onAirId}
                  onSelect={() => setSelectedId(a.id)}
                  onFavorite={() => void toggleFavorite(a)}
                />
              ))}
            </ul>
          )}
          {dragging && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center rounded-xl bg-void/70 text-[15px] text-accent">
              ドロップして {uploadCategory} に追加
            </div>
          )}
        </div>
      </div>

      {/* ── Detail ── */}
      <div className="flex flex-col gap-5 lg:sticky lg:top-0 lg:max-h-[calc(100vh-6.5rem)] lg:self-start lg:overflow-auto">
        {selected ? (
          <AssetDetail
            key={selected.id + selected.modified}
            a={selected}
            onAir={selected.id === onAirId}
            onSaved={(a) => {
              replace(a)
              bus.notify('info', '素材情報を保存しました')
            }}
            onError={(m) => bus.notify('error', m)}
            onTake={() => putOnAir(selected)}
            onClear={() => putOnAir(null)}
          />
        ) : (
          <Panel title="DETAIL">
            <p className="py-10 text-center text-[12.5px] text-faint">素材を選択すると、プレビューと情報を表示します。</p>
          </Panel>
        )}
      </div>
    </div>
  )
}

function CatItem(p: { label: string; value: string; count: number; active: string; onSelect: (v: string) => void; mono?: boolean; small?: boolean }) {
  const on = p.active === p.value
  return (
      <button
        onClick={() => p.onSelect(p.value)}
        className={cx(
          'flex w-full items-center justify-between rounded-md px-2 py-1 text-left transition-colors',
          on ? 'bg-panel-2 text-accent' : 'text-mute hover:bg-panel-2/60',
          p.mono && 'font-mono tracking-[0.06em]',
          p.small ? 'text-[11px]' : 'text-[12px]',
        )}
      >
        <span>{p.label}</span>
        <span className={cx('font-mono text-[10.5px]', p.count ? 'text-faint' : 'text-faint/40')}>{p.count}</span>
      </button>
  )
}

function AssetCard({ a, selected, onAir, onSelect, onFavorite }: { a: Asset; selected: boolean; onAir: boolean; onSelect: () => void; onFavorite: () => void }) {
  const [thumbFailed, setThumbFailed] = useState(false)
  return (
    <li>
      <div
        role="button"
        tabIndex={0}
        onClick={onSelect}
        onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onSelect()}
        className={cx(
          'group cursor-pointer overflow-hidden rounded-lg border bg-deep transition-all',
          selected ? 'border-accent/70 shadow-[0_0_0_1px_rgba(140,207,255,0.3)]' : 'border-line hover:border-[#3a4a63]',
        )}
      >
        <div className="relative aspect-video bg-void">
          {!thumbFailed ? (
            <img src={assetThumbUrl(a.id)} alt="" loading="lazy" className="h-full w-full object-cover" onError={() => setThumbFailed(true)} />
          ) : a.kind === 'audio' ? (
            <div className="flex h-full items-center justify-center font-mono text-[22px] text-faint">♪</div>
          ) : a.kind === 'video' ? (
            <video src={`${assetFileUrl(a.id)}#t=1`} muted preload="metadata" className="h-full w-full object-cover" />
          ) : (
            <div className="flex h-full items-center justify-center text-[11px] text-faint">プレビューなし</div>
          )}
          <span className="absolute left-2 top-2 rounded bg-black/60 px-1.5 py-0.5 font-mono text-[9.5px] tracking-[0.12em] text-white/80">
            {a.kind === 'video' ? `▶ ${formatDuration(a.duration)}` : a.kind === 'audio' ? `♪ ${formatDuration(a.duration)}` : a.format.toUpperCase()}
          </span>
          {onAir && <span className="absolute right-2 top-2 rounded bg-live px-1.5 py-0.5 font-mono text-[9.5px] tracking-[0.16em] text-white">ON AIR</span>}
          <button
            onClick={(e) => {
              e.stopPropagation()
              onFavorite()
            }}
            aria-label={a.favorite ? 'お気に入りを解除' : 'お気に入りに追加'}
            className={cx(
              'absolute bottom-1.5 right-2 text-[16px] transition-opacity',
              a.favorite ? 'text-gold opacity-100' : 'text-white/70 opacity-0 group-hover:opacity-100',
            )}
          >
            {a.favorite ? '★' : '☆'}
          </button>
        </div>
        <div className="px-2.5 py-2">
          <div className="truncate text-[12.5px] text-ink" title={a.title || a.filename}>
            {a.title || a.filename}
          </div>
          <div className="mt-1 flex items-center justify-between gap-2">
            <span className="truncate font-mono text-[10px] text-faint">{a.category}</span>
            {a.publishable ? (
              <span className="shrink-0 font-mono text-[9.5px] tracking-[0.1em] text-ok">公開可</span>
            ) : (
              <span className="shrink-0 font-mono text-[9.5px] tracking-[0.1em] text-warn">要確認</span>
            )}
          </div>
        </div>
      </div>
    </li>
  )
}

function AssetDetail(p: { a: Asset; onAir: boolean; onSaved: (a: Asset) => void; onError: (m: string) => void; onTake: () => void; onClear: () => void }) {
  const { a } = p
  const [m, setM] = useState<AssetMeta & { tagsText: string }>({ ...a, tagsText: a.tags.join(', ') })
  const [saving, setSaving] = useState(false)
  const dirty =
    m.title !== a.title ||
    m.tagsText !== a.tags.join(', ') ||
    m.source !== a.source ||
    m.source_url !== a.source_url ||
    m.credit !== a.credit ||
    m.license !== a.license ||
    m.commercial !== a.commercial ||
    m.nature !== a.nature ||
    m.notes !== a.notes
  const issues = publishIssues(m)

  const save = async () => {
    setSaving(true)
    try {
      const { tagsText, ...rest } = m
      p.onSaved(await saveMeta(a.id, { ...rest, tags: tagsText.split(/[,、]/).map((t) => t.trim()).filter(Boolean) }))
    } catch (e) {
      p.onError(`保存できません: ${(e as Error).message}`)
    } finally {
      setSaving(false)
    }
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 's') {
        e.preventDefault()
        if (dirty) void save()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  return (
    <>
      <Panel title="PREVIEW" right={p.onAir ? <span className="font-mono text-[10px] tracking-[0.2em] text-live">● ON AIR</span> : undefined}>
        <div className="overflow-hidden rounded-lg bg-black">
          {a.kind === 'audio' ? (
            <div className="flex aspect-video w-full items-center justify-center p-4">
              <audio key={a.id} src={assetFileUrl(a.id)} controls className="w-full" />
            </div>
          ) : a.kind === 'video' ? (
            <video key={a.id} src={assetFileUrl(a.id)} controls muted loop className="aspect-video w-full object-contain" />
          ) : (
            <img src={assetFileUrl(a.id)} alt={a.title} className="aspect-video w-full object-contain" />
          )}
        </div>
        <dl className="mt-3 grid grid-cols-[72px_1fr] gap-y-1 text-[11.5px]">
          <dt className="text-faint">解像度</dt>
          <dd className="font-mono text-mute">{a.width && a.height ? `${a.width}×${a.height}` : '—'}</dd>
          {a.kind !== 'image' && (
            <>
              <dt className="text-faint">長さ</dt>
              <dd className="font-mono text-mute">{formatDuration(a.duration)}</dd>
            </>
          )}
          <dt className="text-faint">形式</dt>
          <dd className="font-mono text-mute">
            {a.format.toUpperCase()} ・ {formatBytes(a.bytes)}
          </dd>
          <dt className="text-faint">保存場所</dt>
          <dd className="break-all font-mono text-[10.5px] text-mute">ASSETS/{a.path}</dd>
        </dl>
        {a.width !== undefined && a.width < 1114 && (
          <p className="mt-2 text-[11.5px] text-warn">解像度が出力（1114px 幅）より低いため、拡大されて粗く見える可能性があります。</p>
        )}
        {a.kind === 'audio' ? (
          <p className="mt-3 text-[11.5px] leading-relaxed text-faint">音声素材は映像には表示されません。EDITOR で BGM・効果音・環境音として使います。</p>
        ) : (
        <div className="mt-3 flex gap-2">
          <Button variant="primary" className="flex-1" onClick={p.onTake}>
            映像に表示（ON AIR）
          </Button>
          {p.onAir && <Button onClick={p.onClear}>外す</Button>}
        </div>
        )}
      </Panel>

      <Panel
        title="INFO ・ 権利"
        right={
          <span className={cx('font-mono text-[10.5px]', issues.length === 0 ? 'text-ok' : 'text-warn')}>
            {issues.length === 0 ? '公開可' : '公開不可'}
          </span>
        }
      >
        <div className="space-y-3">
          {issues.length > 0 && (
            <ul className="rounded-md border border-warn/30 bg-warn/5 px-3 py-2 text-[11.5px] leading-relaxed text-warn">
              {issues.map((i) => (
                <li key={i}>・{i}</li>
              ))}
              <li className="mt-1 text-faint">権利関係が確認できない素材は公開用として使用しません（§7-3）。</li>
            </ul>
          )}
          <Field label="タイトル">
            <input className={inputCls} value={m.title} placeholder={a.filename} onChange={(e) => setM({ ...m, title: e.target.value })} />
          </Field>
          <Field label="タグ（カンマ区切り）">
            <input className={inputCls} value={m.tagsText} onChange={(e) => setM({ ...m, tagsText: e.target.value })} />
          </Field>
          <Field label="素材の性質" hint="出力映像のラベルになります。観測データや実写でないものを観測として扱わないでください（§11）">
            <select className={inputCls} value={m.nature} onChange={(e) => setM({ ...m, nature: e.target.value as AssetMeta['nature'] })}>
              {NATURES.map((n) => (
                <option key={n} value={n}>
                  {NATURE_LABEL[n].ja}
                  {n === 'unknown' ? '（未設定）' : ''}
                </option>
              ))}
            </select>
          </Field>
          <Field label="出典（機関・作者）">
            <input className={inputCls} value={m.source} placeholder="例: NASA / ESA / STScI" onChange={(e) => setM({ ...m, source: e.target.value })} />
          </Field>
          <Field label="出典 URL">
            <input className={inputCls} value={m.source_url} placeholder="https://" onChange={(e) => setM({ ...m, source_url: e.target.value })} />
          </Field>
          <Field label="映像に表示するクレジット">
            <input className={inputCls} value={m.credit} placeholder="例: NASA, ESA, CSA, STScI" onChange={(e) => setM({ ...m, credit: e.target.value })} />
          </Field>
          <div className="grid grid-cols-[1fr_110px] gap-3">
            <Field label="ライセンス">
              <select className={inputCls} value={m.license} onChange={(e) => setM({ ...m, license: e.target.value as AssetMeta['license'] })}>
                {LICENSES.map((l) => (
                  <option key={l} value={l}>
                    {LICENSE_LABEL[l]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="商用利用">
              <select className={inputCls} value={m.commercial} onChange={(e) => setM({ ...m, commercial: e.target.value as CommercialUse })}>
                {COMMERCIAL.map((c) => (
                  <option key={c} value={c}>
                    {COMMERCIAL_LABEL[c]}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <Field label="メモ（利用条件の詳細など）">
            <textarea className={cx(inputCls, 'h-20 resize-y')} value={m.notes} onChange={(e) => setM({ ...m, notes: e.target.value })} />
          </Field>
          {a.source_url && (
            <a href={a.source_url} target="_blank" rel="noreferrer noopener" className="block truncate text-[11.5px] text-accent hover:underline">
              {a.source_url}
            </a>
          )}
          <Button variant="primary" className="w-full" disabled={!dirty || saving} onClick={() => void save()}>
            {saving ? '保存中…' : dirty ? '保存（Ctrl+S）' : '保存済み'}
          </Button>
        </div>
      </Panel>
    </>
  )
}
