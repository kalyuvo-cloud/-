import type { ReactNode } from 'react'
import { KNOWLEDGE_CLASSES, KNOWLEDGE_LABEL_JA, type KnowledgeClass } from '../../../shared/scene.ts'
import { KNOWLEDGE_TONE } from '../../visual/knowledge.ts'
import { cx, inputCls } from '../ui.tsx'

export const fmtDate = (iso: string | null | undefined, withTime = true) => {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleString('ja-JP', withTime ? { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' } : { year: 'numeric', month: '2-digit', day: '2-digit' })
}

/** 情報分類（§11）の小さな表示 */
export function KnowledgeTag({ k, className }: { k: KnowledgeClass | null; className?: string }) {
  if (!k) return null
  return (
    <span className={cx('inline-flex items-center gap-1 rounded border px-1.5 py-px text-[10.5px] whitespace-nowrap', className)} style={{ borderColor: KNOWLEDGE_TONE[k] + '66', color: KNOWLEDGE_TONE[k] }}>
      {KNOWLEDGE_LABEL_JA[k]}
    </span>
  )
}

export function KnowledgeSelect({ value, onChange, allowNone, className }: { value: KnowledgeClass | null; onChange: (k: KnowledgeClass | null) => void; allowNone?: boolean; className?: string }) {
  return (
    <select className={cx(inputCls, 'py-1.5 text-[12px]', className)} value={value ?? ''} onChange={(e) => onChange((e.target.value || null) as KnowledgeClass | null)}>
      {allowNone && <option value="">（分類なし）</option>}
      {KNOWLEDGE_CLASSES.map((k) => (
        <option key={k} value={k}>
          {KNOWLEDGE_LABEL_JA[k]}（{k}）
        </option>
      ))}
    </select>
  )
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-lg border border-dashed border-line px-4 py-6 text-center text-[12.5px] leading-relaxed text-faint">{children}</p>
}

export function SmallLabel({ children }: { children: ReactNode }) {
  return <div className="mb-1 text-[11px] text-faint">{children}</div>
}

/** 入力を確定したときだけ保存する（毎キー入力で保存しない） */
export function CommitInput({
  value,
  onCommit,
  className,
  placeholder,
  multiline,
  maxLength,
}: {
  value: string
  onCommit: (v: string) => void
  className?: string
  placeholder?: string
  multiline?: boolean
  maxLength?: number
}) {
  const commit = (v: string) => {
    if (v.trim() !== value.trim()) onCommit(v)
  }
  if (multiline)
    return (
      <textarea
        key={value}
        defaultValue={value}
        maxLength={maxLength}
        placeholder={placeholder}
        className={cx(inputCls, 'min-h-[72px] resize-y text-[12.5px] leading-relaxed', className)}
        onBlur={(e) => commit(e.target.value)}
      />
    )
  return (
    <input
      key={value}
      defaultValue={value}
      maxLength={maxLength}
      placeholder={placeholder}
      className={cx(inputCls, 'py-1.5 text-[13px]', className)}
      onBlur={(e) => commit(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
      }}
    />
  )
}

export function Tabs<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: { id: T; label: string; count?: number }[] }) {
  return (
    <div className="flex gap-1">
      {items.map((t) => (
        <button
          key={t.id}
          onClick={() => onChange(t.id)}
          className={cx('rounded-md px-3 py-1.5 text-[12.5px] whitespace-nowrap transition-colors', value === t.id ? 'bg-panel-2 text-accent' : 'text-faint hover:text-mute')}
        >
          {t.label}
          {t.count !== undefined && <span className="ml-1.5 font-mono text-[10.5px] opacity-70">{t.count}</span>}
        </button>
      ))}
    </div>
  )
}
