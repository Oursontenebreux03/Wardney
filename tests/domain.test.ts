import { describe, expect, it } from 'vitest'
import { alerts, balanceSeries, budgetFor, budgetLines, currentBalance, goalSaved, health, savingCapacity, snapshot, totalSaved } from '../src/domain/finance'
import { analyzePurchase } from '../src/domain/purchase'
import { occurrences, occurrenceTxId, pendingOccurrences } from '../src/domain/recurrence'
import { byCategory, monthlyRows, previousAtSameDay, tips } from '../src/domain/stats'
import type { Data } from '../src/domain/types'
import { categoryId, defaultCategories, defaultSettings } from '../src/data/defaults'
import { addMonthsToDay, diffDays, isDay, monthEnd, weekday } from '../src/lib/dates'
import { isUuid, stableId } from '../src/lib/ids'
import { formatMoney, parseMoney } from '../src/lib/money'

const U = '11111111-1111-4111-8111-111111111111'
let n = 0
const base = (at = '2026-01-01T08:00:00Z') => ({ id: `id-${++n}`, created_at: at, updated_at: at, deleted_at: null, clock: {} })
const empty = (): Data => ({ settings: [defaultSettings()], categories: defaultCategories(), goals: [], recurring: [], budgets: [], checkpoints: [], wishes: [], transactions: [] })
const cat = (s: string) => categoryId(s)
const tx = (date: string, amount_cents: number, o: object = {}) => ({ ...base(date + 'T12:00:00Z'), kind: 'expense' as const, amount_cents, date, description: '', notes: '', category_id: cat('courses'), goal_id: null, recurring_id: null, occurrence_date: null, impulsive: false, ...o })
const rec = (kind: 'income' | 'expense', label: string, amount_cents: number, start_date: string, o: object = {}) => ({ ...base(), kind, label, amount_cents, category_id: null, frequency: 'monthly' as const, start_date, end_date: null, active: true, skipped: [], ...o })
const cp = (date: string, balance_cents: number, at = date + 'T09:00:00Z') => ({ ...base(at), date, balance_cents })
const bud = (slug: string, start_month: string, amount_cents: number) => ({ ...base(), category_id: cat(slug), start_month, amount_cents })

describe('montants et dates', () => {
  it('lit les montants français sans erreur d’arrondi', () => {
    expect(parseMoney('12,50')).toBe(1250)
    expect(parseMoney('1 100 €')).toBe(110000)
    expect(parseMoney('0,1')).toBe(10)
    expect(parseMoney('19.99')).toBe(1999)
    expect(parseMoney('-5')).toBeNull()
    expect(parseMoney('-5', true)).toBe(-500)
    for (const bad of ['', 'abc', '1,234', '1,2,3', '-', ',', '99999999']) expect(parseMoney(bad)).toBeNull()
    expect(formatMoney(123456).replace(/\s/g, ' ')).toBe('1 234,56 €')
  })
  it('gère fins de mois, années bissextiles et changement d’heure', () => {
    expect(addMonthsToDay('2026-01-31', 1)).toBe('2026-02-28')
    expect(addMonthsToDay('2026-01-31', 2)).toBe('2026-03-31')
    expect(addMonthsToDay('2024-02-29', 12)).toBe('2025-02-28')
    expect(monthEnd('2028-02')).toBe('2028-02-29')
    expect(diffDays('2026-03-28', '2026-03-30')).toBe(2)
    expect(weekday('2026-12-27')).toBe(6)
    expect(isDay('2026-02-30')).toBe(false)
  })
  it('produit des identifiants stables, valides et distincts', () => {
    expect(stableId('a', 'b')).toBe(stableId('a', 'b'))
    expect(stableId('a', 'b')).not.toBe(stableId('ab', ''))
    const ids = Array.from({ length: 5000 }, (_, i) => stableId(U, 'x', String(i)))
    expect(new Set(ids).size).toBe(5000)
    expect(ids.every(isUuid)).toBe(true)
  })
})

describe('échéances', () => {
  it('calcule les dates selon la fréquence, la fin et les échéances ignorées', () => {
    expect(occurrences(rec('expense', 'x', 1, '2026-01-31'), '2026-01-01', '2026-04-30')).toEqual(['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30'])
    expect(occurrences(rec('expense', 'x', 1, '2026-01-05', { frequency: 'weekly', end_date: '2026-01-20' }), '2026-01-01', '2026-12-31')).toEqual(['2026-01-05', '2026-01-12', '2026-01-19'])
    expect(occurrences(rec('expense', 'x', 1, '2026-01-05', { skipped: ['2026-02-05'] }), '2026-01-01', '2026-03-31')).toEqual(['2026-01-05', '2026-03-05'])
    expect(occurrences(rec('expense', 'x', 1, '2026-01-05', { active: false }), '2026-01-01', '2026-03-31')).toEqual([])
  })
  it('retire une échéance une fois confirmée', () => {
    const r = rec('expense', 'Loyer', 80000, '2026-01-05')
    const paid = tx('2026-01-06', 80000, { recurring_id: r.id, occurrence_date: '2026-01-05' })
    expect(pendingOccurrences([r], [paid], '2026-02-28').map((o) => o.date)).toEqual(['2026-02-05'])
    expect(occurrenceTxId(r, '2026-01-05')).toBe(occurrenceTxId({ ...r }, '2026-01-05'))
  })
})

describe('solde', () => {
  it('part du dernier relevé et ignore ce qui était déjà déduit', () => {
    const d = empty()
    expect(currentBalance(d)).toBeNull()
    d.checkpoints = [cp('2026-01-10', 50000), cp('2026-01-02', 90000)]
    d.transactions = [tx('2026-01-05', 1000), tx('2026-01-12', 2000), tx('2026-01-13', 500, { kind: 'income' }), tx('2026-01-14', 3000, { kind: 'saving' })]
    expect(currentBalance(d)).toBe(50000 - 2000 + 500 - 3000)
  })
  it('départage les opérations du même jour par heure de saisie', () => {
    const d = empty()
    d.checkpoints = [cp('2026-01-10', 50000, '2026-01-10T12:00:00Z')]
    d.transactions = [tx('2026-01-10', 1000, { created_at: '2026-01-10T11:00:00Z' }), tx('2026-01-10', 700, { created_at: '2026-01-10T13:00:00Z' })]
    expect(currentBalance(d)).toBe(49300)
  })
  it('reconstruit la courbe avant et après le relevé, cohérente avec le solde', () => {
    const d = empty()
    d.checkpoints = [cp('2026-01-10', 50000)]
    d.transactions = [tx('2026-01-08', 1000), tx('2026-01-12', 2000)]
    const s = Object.fromEntries(balanceSeries(d, '2026-01-07', '2026-01-13').map((p) => [p.date, p.cents]))
    expect(s['2026-01-07']).toBe(51000)
    expect(s['2026-01-08']).toBe(50000)
    expect(s['2026-01-13']).toBe(currentBalance(d))
  })
})

describe('budgets', () => {
  it('se renouvelle chaque mois sans toucher à l’historique', () => {
    const b = [bud('courses', '2026-01-01', 15000), bud('courses', '2026-03-01', 12000)]
    expect(['2025-12', '2026-01', '2026-02', '2026-03', '2027-01'].map((m) => budgetFor(b, cat('courses'), m))).toEqual([0, 15000, 15000, 12000, 12000])
  })
  it('déclenche les seuils personnalisés au centime près', () => {
    const d = empty()
    d.budgets = [bud('courses', '2026-01-01', 10000)]
    const th = (spent: number) => { d.transactions = spent ? [tx('2026-01-03', spent)] : []; return budgetLines(d, '2026-01').find((l) => l.category.slug === 'courses')!.threshold }
    expect([0, 4999, 5000, 7500, 9000, 9999, 10000].map(th)).toEqual([null, null, 50, 75, 90, 90, 100])
    d.settings[0].thresholds = [80, 30]
    expect([2999, 3000, 8000].map(th)).toEqual([null, 30, 80])
  })
})

/** Situation décrite par l’utilisateur : 1 100 € de revenus, 800 € de loyer. */
const student = () => {
  const d = empty()
  d.checkpoints = [cp('2026-01-01', 110000)]
  d.recurring = [rec('income', 'Salaire', 110000, '2026-02-01'), rec('expense', 'Loyer', 80000, '2026-01-05', { category_id: cat('loyer') })]
  d.budgets = [bud('courses', '2026-01-01', 15000), bud('loisirs', '2026-01-01', 4000)]
  return d
}

describe('photo de la situation', () => {
  it('distingue le solde et l’argent réellement disponible', () => {
    const s = snapshot(student(), '2026-01-02')
    expect(s.balance).toBe(110000)
    expect(s.available).toBe(30000)
    expect(s.nextIncome?.date).toBe('2026-02-01')
    expect(s.daysToIncome).toBe(30)
    expect(s.perDay).toBe(1000)
    expect(s.spent).toBe(0) // un loyer prévu n'est jamais compté comme dépensé
    expect(s.forecast).toBe(30000)
  })
  it('compte le loyer une seule fois, avant et après confirmation', () => {
    const d = student()
    d.transactions = [tx('2026-01-05', 80000, { category_id: cat('loyer'), recurring_id: d.recurring[1].id, occurrence_date: '2026-01-05' })]
    const s = snapshot(d, '2026-01-06')
    expect(s.balance).toBe(30000)
    expect(s.available).toBe(30000)
    expect(s.spent).toBe(80000)
    expect(s.dailyPace).toBe(0)
  })
  it('garde une charge en retard comme due et ne compte pas un revenu en retard', () => {
    const s = snapshot(student(), '2026-01-10')
    expect(s.overdue.map((o) => o.recurring.label)).toEqual(['Loyer'])
    expect(s.available).toBe(30000)
    const late = snapshot(student(), '2026-02-03')
    expect(late.overdue.some((o) => o.recurring.kind === 'income')).toBe(true)
    expect(late.forecastParts.income).toBe(0)
  })
  it('projette la fin de mois avec le rythme de dépense', () => {
    const d = student()
    d.transactions = Array.from({ length: 10 }, (_, i) => tx(`2026-01-${String(i + 1).padStart(2, '0')}`, 1500))
    const s = snapshot(d, '2026-01-10')
    expect(s.dailyPace).toBe(1500)
    expect(s.forecast).toBe(110000 - 15000 - 80000 - 1500 * 21)
    expect(alerts(s)[0].id).toBe('forecast')
    expect(alerts(s).some((a) => a.id === `budget-${cat('courses')}`)).toBe(true)
  })
  it('alerte sur une dépense trop rapide', () => {
    const d = student()
    d.transactions = [tx('2026-01-04', 8000)]
    expect(alerts(snapshot(d, '2026-01-05')).some((a) => a.id === 'pace')).toBe(true)
    expect(alerts(snapshot(d, '2026-01-20')).some((a) => a.id === 'pace')).toBe(false)
  })
  it('donne un score de santé borné et rien sans solde', () => {
    expect(health(empty(), snapshot(empty(), '2026-01-02'))).toBeNull()
    const h = health(student(), snapshot(student(), '2026-01-02'))!
    expect(h.score).toBeGreaterThan(60)
    const poor = student(); poor.checkpoints = [cp('2026-01-01', 20000)]
    const p = health(poor, snapshot(poor, '2026-01-02'))!
    expect(p.score).toBeLessThan(h.score)
    expect(p.tone).toBe('critical')
  })
})

describe('dois-je vraiment acheter ça ?', () => {
  const run = (d: Data, price: number, o: object = {}) => analyzePurchase(d, snapshot(d, '2026-01-02'), { price, usefulness: 'plaisir', urgent: false, categoryId: cat('loisirs'), ...o })!
  it('accepte un petit achat dans le budget', () => expect(run(student(), 1500)).toMatchObject({ verdict: 'raisonnable', waitHours: 0 }))
  it('reporte un achat qui dépasse le budget loisirs', () => expect(run(student(), 5500)).toMatchObject({ verdict: 'reporter', waitHours: 48 }))
  it('déconseille ce qui mettrait le loyer ou les besoins essentiels en danger', () => {
    expect(run(student(), 35000).verdict).toBe('deconseille')
    expect(run(student(), 35000, { usefulness: 'indispensable', urgent: true }).verdict).toBe('deconseille')
    expect(run(student(), 20000).verdict).toBe('deconseille')
  })
  it('applique 24 h puis 48 h, sauf besoin urgent indispensable', () => {
    expect(run(student(), 2000).waitHours).toBe(24)
    expect(run(student(), 6000, { usefulness: 'indispensable', urgent: true, categoryId: cat('sante') })).toMatchObject({ verdict: 'raisonnable', waitHours: 0 })
  })
  it('refuse de se prononcer sans solde', () => expect(analyzePurchase(empty(), snapshot(empty(), '2026-01-02'), { price: 100, usefulness: 'utile', urgent: false, categoryId: null })).toBeNull())
})

describe('épargne et statistiques', () => {
  it('suit versements et retraits', () => {
    const d = student()
    d.goals = [{ ...base(), name: 'Secours', target_cents: 30000, initial_cents: 5000, target_date: null }]
    d.transactions = [tx('2026-01-02', 2000, { kind: 'saving', goal_id: d.goals[0].id }), tx('2026-01-03', 500, { kind: 'withdrawal', goal_id: d.goals[0].id })]
    expect(goalSaved(d.goals[0], d.transactions)).toBe(6500)
    expect(totalSaved(d)).toBe(6500)
    expect(snapshot(d, '2026-01-04').spent).toBe(0)
  })
  it('ne propose jamais d’épargner l’argent des besoins essentiels', () => {
    const d = student()
    const ok = savingCapacity(d, snapshot(d, '2026-01-02'))
    expect(ok.safeNow).toBeLessThanOrEqual(7750)
    expect(ok.safeNow).toBeGreaterThan(0)
    d.checkpoints = [cp('2026-01-01', 90000)]
    expect(savingCapacity(d, snapshot(d, '2026-01-02')).safeNow).toBe(0)
  })
  it('agrège par catégorie et par mois, et compare à durée égale', () => {
    const d = student()
    d.transactions = [tx('2025-12-03', 4000), tx('2025-12-28', 9000), tx('2026-01-02', 1000), tx('2026-01-03', 6000, { category_id: cat('loisirs'), impulsive: true })]
    expect(byCategory(d, '2026-01').map((c) => [c.category!.slug, c.cents])).toEqual([['loisirs', 6000], ['courses', 1000]])
    expect(monthlyRows(d, '2026-01', 6, '2026-01-05').map((r) => [r.month, r.expense])).toEqual([['2025-12', 13000], ['2026-01', 7000]])
    const s = snapshot(d, '2026-01-05')
    expect(previousAtSameDay(d, s, '2026-01').cents).toBe(4000)
    expect(tips(d, s, '2026-01')[0].title).toContain('impulsifs')
  })
})
