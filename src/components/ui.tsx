import type { ButtonHTMLAttributes, ReactNode } from 'react'

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(' ')
}

export function Panel({ title, right, children, className }: { title?: string; right?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cx('rounded-xl border border-line bg-panel/80', className)}>
      {title && (
        <header className="flex items-center justify-between border-b border-line/70 px-4 py-2.5">
          <h2 className="label">{title}</h2>
          {right}
        </header>
      )}
      <div className="p-4">{children}</div>
    </section>
  )
}

type Variant = 'primary' | 'ghost' | 'danger' | 'gold'
export function Button({ variant = 'ghost', className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <button
      {...rest}
      className={cx(
        'inline-flex items-center justify-center gap-2 rounded-lg px-3.5 py-2 text-[13px] font-medium transition-colors duration-200 disabled:cursor-not-allowed disabled:opacity-40',
        variant === 'primary' && 'bg-accent text-void hover:bg-[#a9dcff]',
        variant === 'gold' && 'bg-gold text-void hover:bg-[#e3c98f]',
        variant === 'ghost' && 'border border-line bg-deep text-ink hover:border-[#3a4a63] hover:bg-panel-2',
        variant === 'danger' && 'bg-live text-white hover:bg-[#ff7377]',
        className,
      )}
    />
  )
}

export type Tone = 'ok' | 'warn' | 'off' | 'live' | 'info'
const toneDot: Record<Tone, string> = {
  ok: 'bg-ok',
  warn: 'bg-warn',
  off: 'bg-faint',
  live: 'bg-live animate-pulse',
  info: 'bg-accent',
}
export function StatusPill({ tone, label, value, title }: { tone: Tone; label: string; value: string; title?: string }) {
  return (
    <div title={title} className="flex items-center gap-2 rounded-full border border-line bg-deep/80 px-3 py-1.5">
      <span className={cx('h-1.5 w-1.5 rounded-full', toneDot[tone])} />
      <span className="font-mono text-[10.5px] tracking-[0.18em] text-faint">{label}</span>
      <span className="text-[12px] text-mute">{value}</span>
    </div>
  )
}

export function PhaseBadge({ phase, done = false }: { phase: number; done?: boolean }) {
  return (
    <span
      className={cx(
        'rounded-md border px-1.5 py-0.5 font-mono text-[10px] tracking-[0.14em]',
        done ? 'border-ok/40 text-ok' : 'border-line text-faint',
      )}
    >
      {done ? '実装済' : `PHASE ${phase}`}
    </span>
  )
}

export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[12px] text-mute">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[11.5px] leading-relaxed text-faint">{hint}</span>}
    </label>
  )
}

export const inputCls =
  'w-full rounded-lg border border-line bg-void px-3 py-2 text-[13.5px] text-ink placeholder:text-faint/70 focus:border-accent/60 focus:outline-none'

export function Segmented<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T
  options: { value: T; label: string; disabled?: boolean; title?: string }[]
  onChange: (v: T) => void
}) {
  return (
    <div className="inline-flex rounded-lg border border-line bg-void p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          title={o.title}
          disabled={o.disabled}
          onClick={() => onChange(o.value)}
          className={cx(
            'rounded-md px-3 py-1.5 font-mono text-[11px] tracking-[0.14em] transition-colors disabled:cursor-not-allowed disabled:opacity-35',
            value === o.value ? 'bg-panel-2 text-accent shadow-[inset_0_0_0_1px_#273244]' : 'text-faint hover:text-mute',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

/** 未実装機能の正直な表示（§0: 未実装を完成済みと報告しない） */
export function NotYet({ phase, children }: { phase: number; children: ReactNode }) {
  return (
    <div className="flex items-start gap-3 rounded-lg border border-dashed border-line px-4 py-3 text-[12.5px] leading-relaxed text-faint">
      <PhaseBadge phase={phase} />
      <div>{children}</div>
    </div>
  )
}
