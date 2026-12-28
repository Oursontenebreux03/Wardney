import { addDays, addMonths, dayOf, daysInMonth, diffDays, formatDay, monthEnd, monthOf, monthStart, type Day, type Month } from '../lib/dates'
import { formatMoney, percent } from '../lib/money'
import { monthlyAmount, pendingOccurrences, type Occurrence } from './recurrence'
import type { Budget, Category, Checkpoint, Data, Goal, Transaction } from './types'

export const sum = <T>(list: T[], f: (x: T) => number) => list.reduce((a, x) => a + f(x), 0)

/** Effet d'une opération sur le compte courant. */
export const effect = (t: Transaction) => (t.kind === 'income' || t.kind === 'withdrawal' ? t.amount_cents : -t.amount_cents)

// ------------------------------------------------------------------- Solde ---

const after = (a: { date: Day; created_at: string }, b: { date: Day; created_at: string }) =>
  a.date > b.date || (a.date === b.date && Date.parse(a.created_at) > Date.parse(b.created_at))

export const latestCheckpoint = (cps: Checkpoint[]): Checkpoint | null =>
  cps.reduce<Checkpoint | null>((best, c) => (!best || after(c, best) ? c : best), null)

/**
 * Solde = dernier relevé saisi + tout ce qui a été enregistré après lui.
 * Une dépense oubliée, datée d'avant le relevé, ne change donc pas le solde :
 * la banque l'avait déjà déduite.
 */
export function currentBalance(data: Data): number | null {
  const cp = latestCheckpoint(data.checkpoints)
  return cp && cp.balance_cents + sum(data.transactions.filter((t) => after(t, cp)), effect)
}

/** Solde à la fin de chaque journée demandée ; calculé à rebours avant le premier relevé. */
export function balanceSeries(data: Data, from: Day, to: Day): { date: Day; cents: number }[] {
  const cps = [...data.checkpoints].sort((a, b) => (after(a, b) ? 1 : -1))
  if (!cps.length) return []
  const out: { date: Day; cents: number }[] = []
  const first = cps[0]
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const cp = cps.filter((c) => c.date <= d).at(-1)
    if (cp) out.push({ date: d, cents: cp.balance_cents + sum(data.transactions.filter((t) => t.date <= d && after(t, cp)), effect) })
    else out.push({ date: d, cents: first.balance_cents - sum(data.transactions.filter((t) => t.date > d && !after(t, first)), effect) })
  }
  return out
}

// ----------------------------------------------------------------- Budgets ---

export function budgetFor(budgets: Budget[], categoryId: string, month: Month): number {
  const start = monthStart(month)
  const b = budgets.filter((x) => x.category_id === categoryId && x.start_month <= start).sort((a, z) => a.start_month.localeCompare(z.start_month)).at(-1)
  return b?.amount_cents ?? 0
}
export interface BudgetLine { category: Category; budget: number; spent: number; left: number; pct: number; threshold: number | null }

export const inMonth = (txs: Transaction[], m: Month) => txs.filter((t) => monthOf(t.date) === m)
export const expenses = (txs: Transaction[]) => txs.filter((t) => t.kind === 'expense')

export function budgetLines(data: Data, month: Month): BudgetLine[] {
  const spentBy = new Map<string, number>()
  for (const t of expenses(inMonth(data.transactions, month))) if (t.category_id) spentBy.set(t.category_id, (spentBy.get(t.category_id) ?? 0) + t.amount_cents)
  const thresholds = [...(data.settings[0]?.thresholds ?? [50, 75, 90, 100])].sort((a, b) => a - b)
  return [...data.categories].sort((a, b) => a.position - b.position).map((category) => {
    const budget = budgetFor(data.budgets, category.id, month)
    const spent = spentBy.get(category.id) ?? 0
    // Comparaison sur les montants exacts : 99,6 % ne doit pas déclencher l'alerte 100 %.
    const threshold = budget > 0 ? (thresholds.filter((t) => spent * 100 >= budget * t).at(-1) ?? null) : null
    return { category, budget, spent, left: budget - spent, pct: percent(spent, budget), threshold }
  })
}

// ----------------------------------------------------------------- Épargne ---

export const goalSaved = (g: Goal, txs: Transaction[]) =>
  g.initial_cents + sum(txs.filter((t) => t.goal_id === g.id), (t) => (t.kind === 'saving' ? t.amount_cents : t.kind === 'withdrawal' ? -t.amount_cents : 0))

export function totalSaved(data: Data, until: Day = '9999-12-31') {
  // Les mouvements d'un objectif supprimé restent comptés : l'argent existe toujours.
  return sum(data.goals, (g) => g.initial_cents) + sum(data.transactions.filter((t) => t.date <= until), (t) => (t.kind === 'saving' ? t.amount_cents : t.kind === 'withdrawal' ? -t.amount_cents : 0))
}

// ------------------------------------------------------- Photo de la situation ---

export interface Snapshot {
  today: Day
  month: Month
  /** null tant qu'aucun solde n'a été saisi. */
  balance: number | null
  /** Solde − charges à venir avant le prochain revenu − marge de sécurité. */
  available: number | null
  perDay: number | null
  income: number
  spent: number
  savedThisMonth: number
  savedTotal: number
  budgetTotal: number
  budgetSpent: number
  budgetLeft: number
  lines: BudgetLine[]
  nextIncome: Occurrence | null
  daysToIncome: number | null
  /** Fin de l'horizon : veille du prochain revenu, ou fin du mois si aucun n'est prévu. */
  horizon: Day
  horizonDays: number
  chargesBeforeIncome: Occurrence[]
  chargesTotal: number
  /** Échéances passées qui attendent confirmation. */
  overdue: Occurrence[]
  forecast: number | null
  forecastParts: { income: number; charges: number; daily: number }
  /** Dépenses courantes moyennes par jour (hors charges fixes). */
  dailyPace: number
  paceReliable: boolean
}

/** Dépenses courantes : ni confirmées depuis une charge prévue, ni dans une catégorie « fixe ». */
export function isVariable(t: Transaction, cats: Map<string, Category>) {
  return t.kind === 'expense' && !t.recurring_id && cats.get(t.category_id ?? '')?.nature !== 'fixe'
}

export function snapshot(data: Data, today: Day): Snapshot {
  const month = monthOf(today)
  const end = monthEnd(month)
  const cats = new Map(data.categories.map((c) => [c.id, c]))
  const monthTx = inMonth(data.transactions, month)
  const balance = currentBalance(data)

  const pending = pendingOccurrences(data.recurring, data.transactions, addDays(today, 400))
  const overdue = pending.filter((o) => o.date <= today)
  const nextIncome = pending.find((o) => o.recurring.kind === 'income' && o.date > today) ?? null
  const horizon = nextIncome ? addDays(nextIncome.date, -1) : end
  const horizonDays = Math.max(1, diffDays(today, horizon) + 1)
  const chargesBeforeIncome = pending.filter((o) => o.recurring.kind === 'expense' && o.date <= horizon)
  const chargesTotal = sum(chargesBeforeIncome, (o) => o.recurring.amount_cents)
  const safety = data.settings[0]?.safety_cents ?? 0
  const available = balance === null ? null : balance - chargesTotal - safety

  // Rythme : moyenne sur les 30 derniers jours au plus, 7 au moins pour lisser le début.
  const since = addDays(today, -29)
  const recent = data.transactions.filter((t) => t.date >= since && t.date <= today && isVariable(t, cats))
  const firstTx = data.transactions.reduce<Day | null>((m, t) => (!m || t.date < m ? t.date : m), null)
  const observed = firstTx ? Math.min(30, diffDays(firstTx, today) + 1) : 0
  const dailyPace = recent.length ? Math.round(sum(recent, (t) => t.amount_cents) / Math.max(7, observed)) : 0

  const later = pending.filter((o) => o.date <= end)
  const parts = {
    // Un revenu en retard n'est pas compté : rien ne prouve qu'il arrivera.
    income: sum(later.filter((o) => o.recurring.kind === 'income' && o.date > today), (o) => o.recurring.amount_cents),
    charges: sum(later.filter((o) => o.recurring.kind === 'expense'), (o) => o.recurring.amount_cents),
    daily: dailyPace * (daysInMonth(month) - dayOf(today)),
  }
  const lines = budgetLines(data, month)
  const withBudget = lines.filter((l) => l.budget > 0)
  const budgetTotal = sum(withBudget, (l) => l.budget)
  const budgetSpent = sum(withBudget, (l) => l.spent)
  return {
    today, month, balance, available,
    perDay: available === null ? null : Math.max(0, Math.floor(available / horizonDays)),
    income: sum(monthTx.filter((t) => t.kind === 'income'), (t) => t.amount_cents),
    spent: sum(expenses(monthTx), (t) => t.amount_cents),
    savedThisMonth: sum(monthTx, (t) => (t.kind === 'saving' ? t.amount_cents : t.kind === 'withdrawal' ? -t.amount_cents : 0)),
    savedTotal: totalSaved(data),
    budgetTotal, budgetSpent, budgetLeft: budgetTotal - budgetSpent, lines,
    nextIncome, daysToIncome: nextIncome && diffDays(today, nextIncome.date), horizon, horizonDays,
    chargesBeforeIncome, chargesTotal, overdue,
    forecast: balance === null ? null : balance + parts.income - parts.charges - parts.daily,
    forecastParts: parts, dailyPace, paceReliable: observed >= 7,
  }
}

/** Argent à garder pour les besoins essentiels jusqu'au prochain revenu. */
export function essentialNeeds(data: Data, s: Snapshot): number {
  const cats = new Map(data.categories.map((c) => [c.id, c]))
  const since = addDays(s.today, -29)
  const list = data.transactions.filter((t) => t.date >= since && t.date <= s.today && isVariable(t, cats) && cats.get(t.category_id ?? '')?.nature === 'essentiel')
  const first = data.transactions.reduce<Day>((m, t) => (t.date < m ? t.date : m), s.today)
  const pace = sum(list, (t) => t.amount_cents) / Math.max(7, Math.min(30, diffDays(first, s.today) + 1))
  // Les budgets essentiels servent de référence quand l'historique est encore trop court.
  const budgetPace = sum(s.lines.filter((l) => l.category.nature === 'essentiel'), (l) => l.budget) / daysInMonth(s.month)
  return Math.round(Math.max(pace, budgetPace) * s.horizonDays)
}

// ----------------------------------------------------------------- Alertes ---

export type Level = 'critical' | 'warning' | 'info'
export interface Alert { id: string; level: Level; title: string; text: string; href: string }

export function alerts(s: Snapshot): Alert[] {
  const out: Alert[] = []
  const add = (level: Level, id: string, title: string, text: string, href: string) => out.push({ id, level, title, text, href })

  if (s.available !== null && s.available < 0)
    add('critical', 'available', 'Tes charges à venir dépassent ton solde', `Il manque ${formatMoney(-s.available)} pour tout couvrir d'ici le ${formatDay(s.horizon)}.`, 'recurrent')
  else if (s.forecast !== null && s.forecast < 0)
    add('critical', 'forecast', 'Fin de mois difficile en vue', `À ce rythme, ton solde serait d'environ ${formatMoney(s.forecast)} à la fin du mois.`, 'stats')

  // Rythme global des budgets du quotidien.
  const flex = s.lines.filter((l) => l.budget > 0 && l.category.nature !== 'fixe')
  const total = sum(flex, (l) => l.budget)
  const used = sum(flex, (l) => l.spent)
  const day = dayOf(s.today)
  const days = daysInMonth(s.month)
  if (total > 0 && used < total && day < days) {
    const spentPct = percent(used, total)
    const timePct = percent(day, days)
    const runsOut = Math.ceil((total / used) * day)
    if (spentPct >= timePct + 15 && spentPct >= 25 && runsOut <= days)
      add('warning', 'pace', 'Tu dépenses plus vite que prévu', `${spentPct} % de tes budgets du quotidien sont utilisés alors que ${timePct} % du mois est passé. À ce rythme, ils seront épuisés vers le ${runsOut}.`, 'budgets')
  }
  for (const l of s.lines) {
    if (l.threshold === null) continue
    const over = l.left < 0
    // Une charge fixe payée comme prévu atteint 100 % : c'est normal, pas une alerte.
    if (l.category.nature === 'fixe' && !over) continue
    const level: Level = l.pct >= 100 ? 'critical' : l.pct >= 75 ? 'warning' : 'info'
    add(level, `budget-${l.category.id}`, over ? `Budget ${l.category.name} dépassé` : `${l.category.name} : ${l.pct} % du budget utilisé`,
      over ? `${formatMoney(-l.left)} de plus que prévu ce mois-ci.` : `Il reste ${formatMoney(l.left)} sur ${formatMoney(l.budget)}.`, 'budgets')
  }
  const rank = { critical: 0, warning: 1, info: 2 }
  return out.sort((a, b) => rank[a.level] - rank[b.level])
}

// --------------------------------------------------------- Santé financière ---

export interface HealthPart { label: string; points: number; max: number; detail: string }
export interface Health { score: number; label: string; tone: 'good' | 'warning' | 'critical'; parts: HealthPart[] }

/** Indicateur pédagogique sur 100, uniquement à partir des critères mesurables. */
export function health(data: Data, s: Snapshot): Health | null {
  if (s.balance === null) return null
  const parts: HealthPart[] = []
  const part = (label: string, max: number, ratio: number, detail: string) =>
    parts.push({ label, max, points: Math.round(max * Math.min(1, Math.max(0, ratio))), detail })

  part('Charges à venir couvertes', 30, s.available! >= 0 ? 1 : s.chargesTotal ? Math.max(0, s.balance) / s.chargesTotal * 0.8 : 0,
    s.available! >= 0 ? 'Ton solde couvre toutes les charges prévues.' : `Il manque ${formatMoney(-s.available!)}.`)
  const cushion = Math.max(s.dailyPace * 7, 3000)
  part('Prévision de fin de mois', 30, s.forecast! < 0 ? 0 : 0.5 + 0.5 * (s.forecast! / cushion), `Environ ${formatMoney(s.forecast!)} en fin de mois.`)
  const lines = s.lines.filter((l) => l.budget > 0)
  if (lines.length) {
    const ok = lines.filter((l) => l.left >= 0).length
    part('Budgets respectés', 25, ok / lines.length, `${ok} sur ${lines.length}.`)
  }
  const monthly = sum(data.recurring.filter((r) => r.active && r.kind === 'expense'), monthlyAmount) || 30000
  part('Épargne de côté', 15, s.savedTotal / monthly, `${formatMoney(s.savedTotal)}, pour un repère d'un mois de charges fixes (${formatMoney(monthly)}).`)
  const score = Math.round((sum(parts, (p) => p.points) / sum(parts, (p) => p.max)) * 100)
  return { score, parts, ...(score >= 70 ? { label: 'Bonne', tone: 'good' as const } : score >= 45 ? { label: 'À surveiller', tone: 'warning' as const } : { label: 'Fragile', tone: 'critical' as const }) }
}

/** Capacité d'épargne mensuelle : revenus − charges fixes − dépenses courantes, avec une marge de prudence. */
export function savingCapacity(data: Data, s: Snapshot) {
  const income = sum(data.recurring.filter((r) => r.active && r.kind === 'income'), monthlyAmount)
  const fixed = sum(data.recurring.filter((r) => r.active && r.kind === 'expense'), monthlyAmount)
  const flexBudget = sum(s.lines.filter((l) => l.category.nature !== 'fixe'), (l) => l.budget)
  const living = Math.max(s.dailyPace * 30, flexBudget, Math.round(essentialNeeds(data, s) / s.horizonDays) * 30)
  const known = income > 0 && living > 0
  const surplus = income - fixed - living
  // Ce qui peut être mis de côté aujourd'hui sans toucher aux charges ni aux besoins essentiels.
  // On n'en propose que la moitié : un revenu peut arriver en retard, un imprévu tomber.
  const spare = s.available === null ? 0 : s.available - Math.max(essentialNeeds(data, s), s.dailyPace * s.horizonDays)
  const safeNow = Math.max(0, Math.floor(spare / 2))
  return { known, income, fixed, living, surplus, monthly: known ? Math.max(0, Math.floor((surplus * 0.8) / 500) * 500) : 0, safeNow }
}

export const lastMonths = (m: Month, n: number) => Array.from({ length: n }, (_, i) => addMonths(m, i - n + 1))

/** Solde prévu jour par jour jusqu'à la fin du mois ; le dernier point est égal à la prévision. */
export function projectionSeries(data: Data, s: Snapshot): { date: Day; cents: number }[] {
  if (s.balance === null) return []
  const end = monthEnd(s.month)
  const pending = pendingOccurrences(data.recurring, data.transactions, end)
  const out = [{ date: s.today, cents: s.balance }]
  let cents = s.balance
  for (let d = addDays(s.today, 1); d <= end; d = addDays(d, 1)) {
    const first = d === addDays(s.today, 1)
    for (const o of pending) {
      if (o.recurring.kind === 'expense' && (o.date === d || (first && o.date <= s.today))) cents -= o.recurring.amount_cents
      if (o.recurring.kind === 'income' && o.date === d) cents += o.recurring.amount_cents
    }
    cents -= s.dailyPace
    out.push({ date: d, cents })
  }
  return out
}
