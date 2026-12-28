import { addMonths, dayOf, daysInMonth, monthEnd, monthStart, weekday, type Day, type Month } from '../lib/dates'
import { formatMoney, percent } from '../lib/money'
import { balanceSeries, expenses, inMonth, isVariable, lastMonths, sum, totalSaved, type Snapshot } from './finance'
import { monthlyAmount } from './recurrence'
import type { Category, Data } from './types'

export const WEEKDAYS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche']
export interface CategorySlice { category: Category | null; cents: number; count: number }

export function byCategory(data: Data, month: Month): CategorySlice[] {
  const cats = new Map(data.categories.map((c) => [c.id, c]))
  const m = new Map<string, CategorySlice>()
  for (const t of expenses(inMonth(data.transactions, month))) {
    const category = cats.get(t.category_id ?? '') ?? null
    const key = category?.id ?? ''
    const cur = m.get(key) ?? { category, cents: 0, count: 0 }
    m.set(key, { category, cents: cur.cents + t.amount_cents, count: cur.count + 1 })
  }
  return [...m.values()].sort((a, b) => b.cents - a.cents)
}

export interface MonthRow { month: Month; income: number; expense: number; saved: number; savedTotal: number; endBalance: number | null }
export function monthlyRows(data: Data, month: Month, n: number, today: Day): MonthRow[] {
  const first = data.transactions.reduce<Day | null>((m, t) => (!m || t.date < m ? t.date : m), null)
  return lastMonths(month, n).filter((m) => m === month || (first && m >= first.slice(0, 7))).map((m) => {
    const list = inMonth(data.transactions, m)
    const end = monthEnd(m) < today ? monthEnd(m) : today
    return {
      month: m,
      income: sum(list.filter((t) => t.kind === 'income'), (t) => t.amount_cents),
      expense: sum(expenses(list), (t) => t.amount_cents),
      saved: sum(list, (t) => (t.kind === 'saving' ? t.amount_cents : t.kind === 'withdrawal' ? -t.amount_cents : 0)),
      savedTotal: totalSaved(data, end),
      endBalance: balanceSeries(data, end, end)[0]?.cents ?? null,
    }
  })
}

/** Moyenne par jour de la semaine, dépenses courantes seulement (le loyer fausserait tout). */
export function byWeekday(data: Data, from: Day, to: Day) {
  const cats = new Map(data.categories.map((c) => [c.id, c]))
  const totals = Array(7).fill(0) as number[]
  for (const t of data.transactions) if (t.date >= from && t.date <= to && isVariable(t, cats)) totals[weekday(t.date)] += t.amount_cents
  return totals
}

export interface Habit { label: string; count: number; cents: number }
export function habits(data: Data, from: Day, to: Day): Habit[] {
  const cats = new Map(data.categories.map((c) => [c.id, c]))
  const m = new Map<string, Habit>()
  for (const t of data.transactions) {
    const label = t.description.trim()
    if (!label || t.date < from || t.date > to || !isVariable(t, cats)) continue
    const key = label.toLocaleLowerCase('fr')
    const h = m.get(key) ?? { label, count: 0, cents: 0 }
    m.set(key, { label: h.label, count: h.count + 1, cents: h.cents + t.amount_cents })
  }
  return [...m.values()].filter((h) => h.count >= 2).sort((a, b) => b.count - a.count || b.cents - a.cents).slice(0, 5)
}

/** Dépenses du mois précédent arrêtées au même jour, pour comparer à durée égale. */
export function previousAtSameDay(data: Data, s: Snapshot, month: Month) {
  const prev = addMonths(month, -1)
  const limit = month === s.month ? `${prev}-${String(Math.min(dayOf(s.today), daysInMonth(prev))).padStart(2, '0')}` : monthEnd(prev)
  const list = expenses(inMonth(data.transactions, prev))
  return { hasData: list.length > 0, cents: sum(list.filter((t) => t.date <= limit), (t) => t.amount_cents) }
}

export interface Tip { title: string; text: string }
export function tips(data: Data, s: Snapshot, month: Month): Tip[] {
  const out: Tip[] = []
  const list = expenses(inMonth(data.transactions, month))
  const impulsive = list.filter((t) => t.impulsive)
  const impulse = sum(impulsive, (t) => t.amount_cents)
  if (impulse > 0)
    out.push({ title: `${formatMoney(impulse)} d'achats impulsifs ce mois-ci`, text: `Passer ces envies par « Dois-je vraiment acheter ça ? » et en éviter la moitié te laisserait ${formatMoney(Math.round(impulse / 2))} de plus.` })

  const fun = byCategory(data, month).find((c) => c.category?.nature === 'plaisir')
  if (fun?.category && fun.count >= 2)
    out.push({ title: `${fun.category.name} : ta première dépense plaisir`, text: `${fun.count} achats pour ${formatMoney(fun.cents)}, soit ${formatMoney(Math.round(fun.cents / fun.count))} en moyenne. En supprimer un sur quatre libérerait environ ${formatMoney(Math.round(fun.cents / 4))}.` })

  const sub = data.categories.find((c) => c.slug === 'abonnements')
  const subs = data.recurring.filter((r) => r.active && r.kind === 'expense' && sub && r.category_id === sub.id)
  if (subs.length) {
    const m = sum(subs, monthlyAmount)
    out.push({ title: `${subs.length} abonnement${subs.length > 1 ? 's' : ''} : ${formatMoney(m * 12)} par an`, text: 'Vérifie lesquels tu as utilisés ce mois-ci, et regarde si un tarif étudiant existe.' })
  }
  const small = list.filter((t) => t.amount_cents < 1000 && !t.recurring_id)
  if (small.length >= 8)
    out.push({ title: `${small.length} petites dépenses de moins de 10 €`, text: `Prises une par une elles passent inaperçues, mais ensemble elles font ${formatMoney(sum(small, (t) => t.amount_cents))}.` })

  const over = s.lines.filter((l) => l.budget > 0 && l.left < 0 && l.category.nature !== 'fixe').sort((a, b) => a.left - b.left)[0]
  if (over && month === s.month)
    out.push({ title: `Revois ton budget ${over.category.name}`, text: `Il est dépassé de ${formatMoney(-over.left)}. Compense sur une catégorie plaisir ce mois-ci, ou ajuste-le s'il est trop serré.` })

  const days = byWeekday(data, monthStart(month), monthEnd(month))
  const total = days.reduce((a, b) => a + b, 0)
  const top = days.indexOf(Math.max(...days))
  if (total > 0 && list.length >= 10 && percent(days[top], total) >= 30)
    out.push({ title: `Le ${WEEKDAYS[top].toLowerCase()} est ton jour le plus cher`, text: `${percent(days[top], total)} % de tes dépenses courantes. Fixe-toi un montant maximum avant de sortir ce jour-là.` })
  return out
}
