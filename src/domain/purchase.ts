import { formatDay } from '../lib/dates'
import { formatMoney, percent } from '../lib/money'
import { essentialNeeds, type Snapshot } from './finance'
import type { Data, Usefulness, Verdict } from './types'

export interface PurchaseInput { price: number; usefulness: Usefulness; urgent: boolean; categoryId: string | null }
export interface Reason { tone: 'good' | 'warning' | 'critical'; text: string }
export interface Analysis {
  verdict: Verdict
  reasons: Reason[]
  /** Délai de réflexion conseillé, en heures. */
  waitHours: 0 | 24 | 48
  availableAfter: number
  perDayAfter: number
}
export const VERDICTS: Record<Verdict, { label: string; tone: Reason['tone'] }> = {
  raisonnable: { label: 'Achat raisonnable', tone: 'good' },
  reporter: { label: 'Achat à reporter', tone: 'warning' },
  deconseille: { label: 'Achat déconseillé', tone: 'critical' },
}
const HORIZON_SHARE = 0.25

export function analyzePurchase(data: Data, s: Snapshot, p: PurchaseInput): Analysis | null {
  if (s.available === null) return null
  const reasons: Reason[] = []
  let score = 0 // 0 = raisonnable, 1 = à reporter, 2 = déconseillé
  const flag = (level: 0 | 1 | 2, text: string) => {
    score = Math.max(score, level)
    reasons.push({ tone: (['good', 'warning', 'critical'] as const)[level], text })
  }
  const until = formatDay(s.horizon)
  const afterBuy = s.available - p.price
  const needs = essentialNeeds(data, s)
  const free = Math.max(0, s.available - needs)
  const vital = p.usefulness === 'indispensable'

  if (afterBuy < 0) flag(2, `Tu n'aurais plus assez pour tes charges prévues d'ici le ${until} : il manquerait ${formatMoney(-afterBuy)}.`)
  else if (afterBuy < needs) flag(vital && p.urgent ? 1 : 2, `Il te resterait ${formatMoney(afterBuy)}, moins que les ${formatMoney(needs)} estimés pour tes besoins essentiels d'ici le ${until}.`)
  else flag(0, `Tes charges et besoins essentiels restent couverts jusqu'au ${until}.`)

  if (afterBuy >= needs) {
    const share = percent(p.price, free)
    if (p.price > free * HORIZON_SHARE && !(vital && p.urgent)) flag(1, `Cet achat représente ${share} % de ton argent vraiment libre (${formatMoney(free)}).`)
  }
  const line = s.lines.find((l) => l.category.id === p.categoryId)
  if (line && line.budget > 0) {
    if (p.price > line.left) flag(vital && p.urgent ? 0 : 1, line.left > 0 ? `Il ne reste que ${formatMoney(line.left)} dans ton budget ${line.category.name}.` : `Ton budget ${line.category.name} est déjà épuisé.`)
    else flag(0, `Ton budget ${line.category.name} le permet : il resterait ${formatMoney(line.left - p.price)}.`)
  }
  const fun = s.lines.filter((l) => l.category.nature === 'plaisir' && l.budget > 0)
  if (p.usefulness === 'plaisir' && fun.length) {
    const left = fun.reduce((a, l) => a + l.left, 0)
    if (p.price > left) flag(1, `Tous tes budgets plaisir réunis n'ont plus que ${formatMoney(Math.max(0, left))}.`)
  }
  if (s.forecast !== null && afterBuy >= 0 && s.forecast - p.price < 0)
    flag(vital && p.urgent ? 1 : s.forecast < 0 || p.usefulness === 'plaisir' ? 2 : 1, `Ta fin de mois passerait à environ ${formatMoney(s.forecast - p.price)}.`)

  const cfg = data.settings[0]
  const size = p.price >= (cfg?.large_purchase_cents ?? 5000) ? 48 : p.price >= (cfg?.medium_purchase_cents ?? 2000) ? 24 : 0
  const waitHours = p.urgent && vital ? 0 : size
  return {
    verdict: (['raisonnable', 'reporter', 'deconseille'] as const)[score],
    reasons, waitHours, availableAfter: afterBuy, perDayAfter: Math.max(0, Math.floor(afterBuy / s.horizonDays)),
  }
}
