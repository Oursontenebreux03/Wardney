import { addDays, addMonthsToDay, type Day } from '../lib/dates'
import { stableId } from '../lib/ids'
import type { Frequency, Recurring, Transaction } from './types'

export const FREQUENCIES: Record<Frequency, string> = { weekly: 'Chaque semaine', monthly: 'Chaque mois', quarterly: 'Chaque trimestre', yearly: 'Chaque année' }
export const MONTHLY_FACTOR: Record<Frequency, number> = { weekly: 52 / 12, monthly: 1, quarterly: 1 / 3, yearly: 1 / 12 }
export const monthlyAmount = (r: Recurring) => Math.round(r.amount_cents * MONTHLY_FACTOR[r.frequency])

export interface Occurrence { recurring: Recurring; date: Day }

const nth = (r: Recurring, n: number): Day =>
  r.frequency === 'weekly' ? addDays(r.start_date, 7 * n)
    : addMonthsToDay(r.start_date, n * { monthly: 1, quarterly: 3, yearly: 12 }[r.frequency])

/** Échéances comprises entre deux dates incluses, qu'elles soient réglées ou non. */
export function occurrences(r: Recurring, from: Day, to: Day): Day[] {
  if (!r.active) return []
  const out: Day[] = []
  for (let n = 0; n < 5000; n++) {
    const d = nth(r, n)
    if (d > to || (r.end_date && d > r.end_date)) break
    if (d >= from && !r.skipped.includes(d)) out.push(d)
  }
  return out
}

/** Identifiant de l'opération créée en confirmant une échéance : le même sur tous les appareils. */
export const occurrenceTxId = (r: Recurring, d: Day) => stableId('occurrence', r.id, d)

/** Échéances prévues qui n'ont pas encore été confirmées comme réellement passées. */
export function pendingOccurrences(list: Recurring[], txs: Transaction[], to: Day): Occurrence[] {
  const done = new Set(txs.filter((t) => t.recurring_id && t.occurrence_date).map((t) => `${t.recurring_id}|${t.occurrence_date}`))
  return list
    .flatMap((recurring) => occurrences(recurring, recurring.start_date, to).map((date) => ({ recurring, date })))
    .filter((o) => !done.has(`${o.recurring.id}|${o.date}`))
    .sort((a, b) => a.date.localeCompare(b.date) || a.recurring.label.localeCompare(b.recurring.label))
}
