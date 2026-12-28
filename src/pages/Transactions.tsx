import { useMemo, useState } from 'react'
import { Plus, Search, SlidersHorizontal } from 'lucide-react'
import { effect, sum } from '../domain/finance'
import { addDays, addMonths, formatRelative, monthEnd, monthOf, monthStart } from '../lib/dates'
import { formatMoney, parseMoney } from '../lib/money'
import { useApp } from '../ui/context'
import { Button, Card, Empty, Field, MoneyInput, PageTitle, Pill } from '../ui/kit'
import { TxRow } from '../ui/rows'

const norm = (s: string) => s.toLocaleLowerCase('fr').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
type Period = 'all' | 'month' | 'last' | '90' | 'custom'

export function Transactions() {
  const { data, cats, today, openTx } = useApp()
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const [kind, setKind] = useState('')
  const [cat, setCat] = useState('')
  const [period, setPeriod] = useState<Period>('all')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [min, setMin] = useState('')
  const [max, setMax] = useState('')
  const [limit, setLimit] = useState(100)

  const month = monthOf(today)
  const range: [string, string] = {
    all: ['', '9999'], month: [monthStart(month), monthEnd(month)], last: [monthStart(addMonths(month, -1)), monthEnd(addMonths(month, -1))],
    '90': [addDays(today, -89), today], custom: [from, to || '9999'],
  }[period] as [string, string]
  const [a, b] = range
  const lo = parseMoney(min), hi = parseMoney(max)
  const list = useMemo(() => {
    const words = norm(q).split(/\s+/).filter(Boolean)
    return data.transactions.filter((t) => {
      if (t.date < a || t.date > b || (kind && t.kind !== kind) || (cat && t.category_id !== cat)) return false
      if ((lo !== null && t.amount_cents < lo) || (hi !== null && t.amount_cents > hi)) return false
      if (!words.length) return true
      const text = norm(`${t.description} ${t.notes} ${cats.get(t.category_id ?? '')?.name ?? ''} ${(t.amount_cents / 100).toFixed(2).replace('.', ',')}`)
      return words.every((w) => text.includes(w))
    }).sort((x, y) => y.date.localeCompare(x.date) || y.created_at.localeCompare(x.created_at))
  }, [data, cats, q, a, b, kind, cat, lo, hi])
  const days = useMemo(() => {
    const m = new Map<string, typeof list>()
    for (const t of list.slice(0, limit)) m.set(t.date, [...(m.get(t.date) ?? []), t])
    return [...m]
  }, [list, limit])
  const active = [kind, cat, period !== 'all', min, max].filter(Boolean).length
  const reset = () => { setKind(''); setCat(''); setPeriod('all'); setFrom(''); setTo(''); setMin(''); setMax(''); setQ('') }

  return (
    <>
      <PageTitle title="Transactions" text="Uniquement ce qui est réellement passé sur ton compte." action={<div className="flex gap-2"><Button variant="soft" onClick={() => openTx({ kind: 'income' })}><Plus size={18} />Revenu</Button><Button onClick={() => openTx({ kind: 'expense' })}><Plus size={18} />Dépense</Button></div>} />
      <div className="mb-4 flex gap-2">
        <div className="relative flex-1"><Search size={18} className="absolute top-1/2 left-3.5 -translate-y-1/2 text-muted" aria-hidden /><input type="search" aria-label="Rechercher" className="field border-line! bg-surface! pl-10!" placeholder="Rechercher" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <Button variant="soft" aria-expanded={open} onClick={() => setOpen(!open)}><SlidersHorizontal size={18} /><span className="hidden sm:inline">Filtres</span>{active > 0 && <Pill>{active}</Pill>}</Button>
      </div>
      {open && (
        <Card className="enter mb-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="Période">{(id) => <select id={id} className="field" value={period} onChange={(e) => setPeriod(e.target.value as Period)}><option value="all">Depuis le début</option><option value="month">Ce mois-ci</option><option value="last">Le mois dernier</option><option value="90">90 derniers jours</option><option value="custom">Dates au choix</option></select>}</Field>
            <Field label="Type">{(id) => <select id={id} className="field" value={kind} onChange={(e) => setKind(e.target.value)}><option value="">Tous</option><option value="expense">Dépenses</option><option value="income">Revenus</option><option value="saving">Versements épargne</option><option value="withdrawal">Retraits épargne</option></select>}</Field>
            <Field label="Catégorie">{(id) => <select id={id} className="field" value={cat} onChange={(e) => setCat(e.target.value)}><option value="">Toutes</option>{[...data.categories].sort((x, y) => x.position - y.position).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>}</Field>
            {period === 'custom' && <><Field label="Du">{(id) => <input id={id} type="date" className="field" value={from} onChange={(e) => setFrom(e.target.value)} />}</Field><Field label="Au">{(id) => <input id={id} type="date" className="field" value={to} onChange={(e) => setTo(e.target.value)} />}</Field></>}
            <Field label="Montant minimum">{(id) => <MoneyInput id={id} value={min} onValue={setMin} />}</Field>
            <Field label="Montant maximum">{(id) => <MoneyInput id={id} value={max} onValue={setMax} />}</Field>
          </div>
          <Button variant="ghost" className="mt-3 text-sm" onClick={reset}>Tout effacer</Button>
        </Card>
      )}
      <Card>
        {list.length === 0 ? (data.transactions.length
          ? <Empty title="Aucun résultat" text="Essaie avec d’autres mots ou élargis les filtres." action={<Button variant="soft" onClick={reset}>Effacer la recherche</Button>} />
          : <Empty title="Aucune opération" text="Note chaque dépense au moment où tu paies : montant, catégorie, c’est fait." action={<Button onClick={() => openTx({ kind: 'expense' })}>Ajouter une dépense</Button>} />)
          : <>
            <p className="num mb-3 text-sm text-muted">{list.length} opération{list.length > 1 ? 's' : ''}, total {formatMoney(sum(list, effect))}</p>
            <div className="space-y-4">
              {days.map(([d, txs]) => <section key={d}><h2 className="mb-1 text-sm font-medium text-muted first-letter:uppercase">{formatRelative(d, today)}</h2>{txs.map((t) => <TxRow key={t.id} tx={t} />)}</section>)}
            </div>
            {list.length > limit && <Button variant="soft" className="mt-4 w-full" onClick={() => setLimit(limit + 200)}>Afficher la suite</Button>}
          </>}
      </Card>
    </>
  )
}
