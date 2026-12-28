import { useEffect, useId, useRef, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from 'react'
import {
  Banknote, BookOpen, Briefcase, Bus, Car, Coffee, Dumbbell, Gamepad2, Gift, HeartPulse, Home, Music, PawPrint, Phone, PiggyBank, Plane,
  ReceiptEuro, Repeat, Shirt, ShoppingBag, ShoppingBasket, Tag, Utensils, X, type LucideIcon,
} from 'lucide-react'
import type { Category } from '../domain/types'

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')

export const ICONS: Record<string, LucideIcon> = {
  home: Home, basket: ShoppingBasket, food: Utensils, bus: Bus, bag: ShoppingBag, repeat: Repeat, heart: HeartPulse, game: Gamepad2,
  book: BookOpen, receipt: ReceiptEuro, tag: Tag, car: Car, coffee: Coffee, sport: Dumbbell, gift: Gift, music: Music, pet: PawPrint,
  phone: Phone, plane: Plane, clothes: Shirt, work: Briefcase,
}
export function IconBubble({ category, kind, size = 40 }: { category?: Category | null; kind?: string; size?: number }) {
  const Icon = kind === 'income' ? Banknote : kind === 'saving' || kind === 'withdrawal' ? PiggyBank : (ICONS[category?.icon ?? ''] ?? Tag)
  return (
    <span className="grid shrink-0 place-items-center rounded-full bg-sunken" style={{ width: size, height: size }} aria-hidden>
      <Icon size={size * 0.45} strokeWidth={1.8} />
    </span>
  )
}

type Variant = 'primary' | 'soft' | 'ghost' | 'danger'
export function Button({ variant = 'primary', className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  const v = {
    primary: 'bg-ink text-bg hover:opacity-85',
    soft: 'bg-sunken text-ink hover:brightness-95 dark:hover:brightness-125',
    ghost: 'text-ink hover:bg-sunken',
    danger: 'bg-critical-soft text-critical hover:brightness-95 dark:hover:brightness-125',
  }[variant]
  return <button type="button" {...p} className={cx('inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 whitespace-nowrap font-medium transition disabled:cursor-not-allowed disabled:opacity-45', v, className)} />
}

export function Field({ label, hint, error, children }: { label: string; hint?: ReactNode; error?: string | null; children: (id: string) => ReactNode }) {
  const id = useId()
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium">{label}</label>
      {children(id)}
      {error ? <p role="alert" className="mt-1.5 text-sm text-critical">{error}</p> : hint && <p className="mt-1.5 text-sm text-muted">{hint}</p>}
    </div>
  )
}
export function MoneyInput({ value, onValue, className, ...p }: Omit<InputHTMLAttributes<HTMLInputElement>, 'value'> & { value: string; onValue: (v: string) => void }) {
  return (
    <div className="relative">
      <input {...p} value={value} onChange={(e) => onValue(e.target.value)} inputMode="decimal" autoComplete="off" placeholder={p.placeholder ?? '0,00'} className={cx('field num pr-10', className)} />
      <span className="pointer-events-none absolute top-1/2 right-4 -translate-y-1/2 text-muted">€</span>
    </div>
  )
}
export function Segmented<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: { value: T; label: string }[]; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex rounded-xl bg-sunken p-1">
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={value === o.value} onClick={() => onChange(o.value)}
          className={cx('min-h-9 flex-1 rounded-lg px-2 text-sm font-medium transition', value === o.value ? 'bg-surface text-ink shadow-sm' : 'text-muted hover:text-ink')}>
          {o.label}
        </button>
      ))}
    </div>
  )
}
export function Switch({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <label className="flex min-h-11 items-center justify-between gap-4 py-1">
      <span><span className="font-medium">{label}</span>{hint && <span className="block text-sm text-muted">{hint}</span>}</span>
      <input type="checkbox" role="switch" className="peer sr-only" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span aria-hidden className="relative h-7 w-12 shrink-0 cursor-pointer rounded-full bg-line transition peer-checked:bg-blue peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-blue after:absolute after:top-1 after:left-1 after:size-5 after:rounded-full after:bg-white after:shadow after:transition peer-checked:after:translate-x-5" />
    </label>
  )
}

export function Sheet({ title, onClose, children, footer }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  useEffect(() => {
    const d = ref.current!
    if (!d.open) d.showModal()
    d.querySelector<HTMLElement>('[data-autofocus]')?.focus()
    document.body.style.overflow = 'hidden'
    return () => { d.close(); if (!document.querySelector('dialog[open]')) document.body.style.overflow = '' }
  }, [])
  return (
    <dialog ref={ref} className="sheet" aria-labelledby={id} onCancel={(e) => { e.preventDefault(); onClose() }} onMouseDown={(e) => { if (e.target === ref.current) onClose() }}>
      <header className="flex items-center justify-between gap-4 px-5 pt-5 pb-3">
        <h2 id={id} className="text-lg font-semibold tracking-tight">{title}</h2>
        <button type="button" onClick={onClose} aria-label="Fermer" className="-mr-2 grid size-10 place-items-center rounded-full text-muted hover:bg-sunken"><X size={20} /></button>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-5">{children}</div>
      {footer && <footer className="flex gap-2 border-t border-line px-5 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">{footer}</footer>}
    </dialog>
  )
}

export function Card({ title, action, children, className }: { title?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cx('card min-w-0 p-5', className)}>
      {title && <div className="mb-4 flex min-h-7 items-center justify-between gap-3"><h2 className="font-semibold tracking-tight">{title}</h2>{action}</div>}
      {children}
    </section>
  )
}
export const LinkMore = ({ href, children }: { href: string; children: ReactNode }) => (
  <a href={`#/${href}`} className="shrink-0 rounded text-sm font-medium text-muted hover:text-ink">{children}</a>
)
export type Tone = 'good' | 'warning' | 'critical' | 'neutral'
export const TONE: Record<Tone, string> = { good: 'bg-good-soft text-good', warning: 'bg-warning-soft text-warning', critical: 'bg-critical-soft text-critical', neutral: 'bg-sunken text-muted' }
export const Pill = ({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) => (
  <span className={cx('inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap', TONE[tone])}>{children}</span>
)
export function Progress({ value, tone = 'ink', label }: { value: number; tone?: 'ink' | 'good' | 'warning' | 'critical'; label: string }) {
  const bg = { ink: 'bg-ink', good: 'bg-good', warning: 'bg-warning', critical: 'bg-critical' }[tone]
  const v = Math.min(100, Math.max(0, value))
  return (
    <div role="progressbar" aria-label={label} aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={100} className="h-2 overflow-hidden rounded-full bg-sunken">
      <div className={cx('h-full rounded-full transition-[width] duration-500', bg)} style={{ width: `${v}%` }} />
    </div>
  )
}
export function Empty({ title, text, action }: { title: string; text: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-4 py-10 text-center">
      <p className="font-medium">{title}</p>
      <p className="mt-1 max-w-sm text-sm text-muted">{text}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}
export function PageTitle({ title, text, action }: { title: string; text?: string; action?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
      <div><h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{title}</h1>{text && <p className="mt-1 max-w-xl text-muted">{text}</p>}</div>
      {action}
    </header>
  )
}
