import { Check } from 'lucide-react'
import type { Occurrence } from '../domain/recurrence'
import { occurrenceTxId } from '../domain/recurrence'
import type { Transaction } from '../domain/types'
import { formatDay, formatRelative } from '../lib/dates'
import { formatMoney } from '../lib/money'
import { useApp, useBusy, useFeedback } from './context'
import { Button, cx, IconBubble, Pill } from './kit'

const NAMES = { expense: 'Dépense', income: 'Revenu', saving: 'Mis de côté', withdrawal: 'Repris de l’épargne' }

export function TxRow({ tx, showDate }: { tx: Transaction; showDate?: boolean }) {
  const { cats, openTx, today } = useApp()
  const cat = cats.get(tx.category_id ?? '')
  const plus = tx.kind === 'income' || tx.kind === 'withdrawal'
  const sub = [tx.kind === 'expense' ? (tx.description ? (cat?.name ?? 'Sans catégorie') : null) : tx.description ? NAMES[tx.kind] : null, showDate && formatRelative(tx.date, today)].filter(Boolean).join(' · ')
  return (
    <button type="button" onClick={() => openTx({ ...tx, edit: true })} className="-mx-2 flex w-[calc(100%+1rem)] items-center gap-3 rounded-xl px-2 py-2 text-left transition hover:bg-sunken">
      <IconBubble category={cat} kind={tx.kind} />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{tx.description || (tx.kind === 'expense' ? (cat?.name ?? 'Sans catégorie') : NAMES[tx.kind])}</span>
        <span className="flex flex-wrap items-center gap-x-2 text-sm text-muted">{sub}{tx.impulsive && <Pill tone="warning">Impulsif</Pill>}</span>
      </span>
      <span className={cx('num shrink-0 font-medium', tx.kind === 'income' && 'text-good')}>{plus ? '+' : '−'}{formatMoney(tx.amount_cents)}</span>
    </button>
  )
}

/** Échéance PRÉVUE : pointillés + mention explicite, jamais mélangée aux opérations réelles. */
export function OccurrenceRow({ o }: { o: Occurrence }) {
  const { cats, openTx, repo, today } = useApp()
  const { toast } = useFeedback()
  const [busy, run] = useBusy()
  const r = o.recurring
  const due = o.date <= today
  const confirm = () => openTx({ id: occurrenceTxId(r, o.date), kind: r.kind, amount_cents: r.amount_cents, category_id: r.category_id, description: r.label, date: due ? o.date : today, recurring_id: r.id, occurrence_date: o.date })
  const skip = () => run(async () => {
    await repo.update('recurring', r.id, { skipped: [...r.skipped, o.date] })
    toast('Échéance ignorée', () => void repo.update('recurring', r.id, { skipped: r.skipped }))
  })
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2">
      <span className="rounded-full outline-1 -outline-offset-1 outline-muted/60 outline-dashed"><IconBubble category={cats.get(r.category_id ?? '')} kind={r.kind} /></span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{r.label}</span>
        <span className="text-sm text-muted">{due ? `Prévu le ${formatDay(o.date)}, à confirmer` : `Prévu le ${formatDay(o.date)}`}</span>
      </span>
      <span className="num shrink-0 text-muted">{r.kind === 'income' ? '+' : '−'}{formatMoney(r.amount_cents)}</span>
      <span className={cx('flex gap-1', due && 'w-full justify-end sm:w-auto')}>
        {due && <Button variant="ghost" className="min-h-10! px-3! text-sm text-muted" onClick={skip} disabled={busy}>Ignorer</Button>}
        <Button variant={due ? 'primary' : 'ghost'} className="min-h-10! px-3! text-sm" onClick={confirm} aria-label={`Confirmer ${r.label}`}><Check size={16} />{due && (r.kind === 'income' ? 'Reçu' : 'Débité')}</Button>
      </span>
    </li>
  )
}
