import { useMemo, useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { sum } from '../domain/finance'
import { FREQUENCIES, monthlyAmount, pendingOccurrences } from '../domain/recurrence'
import type { Frequency, Recurring } from '../domain/types'
import { addDays, formatDay, formatDayLong, isDay } from '../lib/dates'
import { formatMoney, parseMoney, toInput } from '../lib/money'
import { useApp, useBusy, useFeedback } from '../ui/context'
import { Button, Card, cx, Empty, Field, IconBubble, MoneyInput, PageTitle, Pill, Segmented, Sheet, Switch } from '../ui/kit'
import { OccurrenceRow } from '../ui/rows'

export function RecurringPage() {
  const { data, cats, today, snap } = useApp()
  const [edit, setEdit] = useState<Partial<Recurring> | null>(null)
  const pending = useMemo(() => pendingOccurrences(data.recurring, data.transactions, addDays(today, 35)).filter((o) => o.date > today), [data, today])
  const group = (kind: 'income' | 'expense') => data.recurring.filter((r) => r.kind === kind).sort((a, b) => Number(b.active) - Number(a.active) || b.amount_cents - a.amount_cents)
  const total = (kind: 'income' | 'expense') => sum(group(kind).filter((r) => r.active), monthlyAmount)
  const inc = total('income'), exp = total('expense')
  const section = (kind: 'income' | 'expense', title: string, empty: string) => {
    const list = group(kind)
    return (
      <Card title={title} action={<Button variant="soft" className="min-h-10! px-3! text-sm" onClick={() => setEdit({ kind })}><Plus size={16} />Ajouter</Button>}>
        {list.length ? <ul>{list.map((r) => {
          const next = pendingOccurrences([r], data.transactions, addDays(today, 400)).find((o) => o.date >= today)?.date
          return (
            <li key={r.id}><button type="button" onClick={() => setEdit(r)} className={cx('-mx-2 flex w-[calc(100%+1rem)] items-center gap-3 rounded-xl px-2 py-2 text-left hover:bg-sunken', !r.active && 'opacity-60')}>
              <IconBubble category={cats.get(r.category_id ?? '')} kind={r.kind} />
              <span className="min-w-0 flex-1"><span className="flex items-center gap-2"><span className="truncate font-medium">{r.label}</span>{!r.active && <Pill>En pause</Pill>}</span><span className="flex flex-wrap gap-x-2 text-sm text-muted">{FREQUENCIES[r.frequency]}{next && `, prochaine le ${formatDay(next)}`}</span></span>
              <span className="num shrink-0 font-medium">{formatMoney(r.amount_cents)}</span>
            </button></li>
          )
        })}</ul> : <p className="py-2 text-sm text-muted">{empty}</p>}
      </Card>
    )
  }
  return (
    <>
      <PageTitle title="Revenus et charges" text="Ce qui revient régulièrement. Rien n’est compté comme payé ou reçu tant que tu ne l’as pas confirmé." />
      <div className="space-y-4">
        {data.recurring.length > 0 && (
          <Card><div className="grid grid-cols-3 gap-3">{([['Revenus prévus', inc], ['Charges prévues', exp], ['Reste à vivre', inc - exp]] as const).map(([k, v]) => <div key={k}><p className="text-sm text-muted">{k}</p><p className={cx('num font-semibold tracking-tight sm:text-xl', v < 0 && 'text-critical')}>{formatMoney(v)}</p></div>)}</div><p className="mt-2 text-xs text-muted">En moyenne par mois.</p></Card>
        )}
        {snap.overdue.length > 0 && <Card title="À confirmer"><ul className="divide-y divide-line">{snap.overdue.map((o) => <OccurrenceRow key={o.recurring.id + o.date} o={o} />)}</ul></Card>}
        <div className="grid gap-4 lg:grid-cols-2">
          {section('income', 'Revenus', 'Salaire, bourse, APL… Ajoute-les pour savoir combien de jours tenir.')}
          {section('expense', 'Charges fixes', 'Loyer, téléphone, abonnements, assurance…')}
        </div>
        <Card title="À venir, 35 prochains jours">
          {pending.length ? <ul className="divide-y divide-line">{pending.map((o) => <OccurrenceRow key={o.recurring.id + o.date} o={o} />)}</ul> : <Empty title="Rien de prévu" text="Tes prochaines échéances apparaîtront ici." />}
        </Card>
      </div>
      {edit && <RecurringForm initial={edit} onClose={() => setEdit(null)} />}
    </>
  )
}

export function RecurringForm({ initial, onClose }: { initial: Partial<Recurring>; onClose: () => void }) {
  const { data, repo, today, cats } = useApp()
  const { toast } = useFeedback()
  const [busy, run] = useBusy()
  const [kind, setKind] = useState(initial.kind ?? 'expense')
  const [label, setLabel] = useState(initial.label ?? '')
  const [amount, setAmount] = useState(initial.amount_cents ? toInput(initial.amount_cents) : '')
  const [category, setCategory] = useState(initial.category_id ?? data.categories.find((c) => c.slug === 'abonnements')?.id ?? '')
  const [frequency, setFrequency] = useState<Frequency>(initial.frequency ?? 'monthly')
  // En modification, on montre la prochaine échéance non réglée : la changer ne doit
  // pas faire réapparaître d'anciennes échéances déjà confirmées.
  const [shown] = useState(() => {
    if (!initial.id) return today
    const r = { ...(initial as Recurring), active: true }
    return pendingOccurrences([r], data.transactions, addDays(today, 400)).find((o) => initial.active || o.date >= today)?.date ?? r.start_date
  })
  const [start, setStart] = useState(shown)
  const [end, setEnd] = useState(initial.end_date ?? '')
  const [active, setActive] = useState(initial.active ?? true)
  const save = () => run(async () => {
    const cents = parseMoney(amount)
    if (!label.trim()) throw new Error('Donne un nom, par exemple « Loyer ».')
    if (!cents) throw new Error('Indique un montant, par exemple 800.')
    if (!isDay(start)) throw new Error('Choisis la date de la prochaine échéance.')
    if (end && end < start) throw new Error('La date de fin doit suivre la première échéance.')
    const keepAnchor = !!initial.id && initial.active && start === shown && frequency === initial.frequency
    const f = { kind, label: label.trim(), amount_cents: cents, category_id: kind === 'expense' && cats.has(category) ? category : null, frequency, start_date: keepAnchor ? initial.start_date! : start, end_date: end || null, active, skipped: initial.skipped ?? [] }
    if (initial.id) await repo.update('recurring', initial.id, f)
    else await repo.create('recurring', f)
    toast('Enregistré'); onClose()
  })
  const remove = () => run(async () => {
    await repo.remove('recurring', initial.id!)
    toast(`${initial.label} supprimé`, () => void repo.restore('recurring', initial.id!)); onClose()
  })
  return (
    <Sheet title={initial.id ? 'Modifier' : kind === 'income' ? 'Revenu régulier' : 'Charge fixe'} onClose={onClose} footer={<>{initial.id && <Button variant="danger" onClick={remove} disabled={busy} aria-label="Supprimer"><Trash2 size={18} /></Button>}<Button className="flex-1" onClick={save} disabled={busy}>Enregistrer</Button></>}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void save() }}>
        <Segmented label="Type" value={kind} onChange={setKind} options={[{ value: 'expense', label: 'Charge' }, { value: 'income', label: 'Revenu' }]} />
        <Field label="Nom">{(id) => <input id={id} data-autofocus className="field" maxLength={120} value={label} onChange={(e) => setLabel(e.target.value)} placeholder={kind === 'income' ? 'Salaire, bourse, APL…' : 'Loyer, téléphone, assurance…'} />}</Field>
        <Field label="Montant">{(id) => <MoneyInput id={id} value={amount} onValue={setAmount} />}</Field>
        {kind === 'expense' && <Field label="Catégorie">{(id) => <select id={id} className="field" value={category} onChange={(e) => setCategory(e.target.value)}>{[...data.categories].sort((a, b) => a.position - b.position).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>}</Field>}
        <Field label="Fréquence">{(id) => <select id={id} className="field" value={frequency} onChange={(e) => setFrequency(e.target.value as Frequency)}>{Object.entries(FREQUENCIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>}</Field>
        <Field label={initial.id ? 'Prochaine échéance' : kind === 'income' ? 'Prochaine date de réception' : 'Prochaine date de prélèvement'} hint={isDay(start) ? `Puis ${FREQUENCIES[frequency].toLowerCase()}, à partir du ${formatDayLong(start)}.` : undefined}>{(id) => <input id={id} type="date" className="field" value={start} onChange={(e) => setStart(e.target.value)} />}</Field>
        <Field label="Date de fin (facultatif)">{(id) => <input id={id} type="date" className="field" min={start} value={end} onChange={(e) => setEnd(e.target.value)} />}</Field>
        {initial.id && <Switch checked={active} onChange={setActive} label="Active" hint="En pause, elle n’est plus comptée dans les prévisions." />}
        <button type="submit" hidden />
      </form>
    </Sheet>
  )
}
