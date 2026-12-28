import type { Data } from '../domain/types'
import { budgetLines, expenses, inMonth, sum } from '../domain/finance'
import { monthOf } from '../lib/dates'

const cell = (v: string | number) => {
  let s = String(v)
  // Empêche Excel d'interpréter un texte comme une formule.
  if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`
  return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}
/** Point-virgule + BOM : s'ouvre correctement dans Excel en français. */
export const toCsv = (rows: (string | number)[][]) => '\ufeff' + rows.map((r) => r.map(cell).join(';')).join('\r\n') + '\r\n'
const amount = (cents: number) => ({ toString: () => (cents / 100).toFixed(2).replace('.', ',') }) as unknown as number
const KINDS = { expense: 'Dépense', income: 'Revenu', saving: 'Versement épargne', withdrawal: 'Retrait épargne' }

export function transactionsCsv(d: Data) {
  const cats = new Map(d.categories.map((c) => [c.id, c.name]))
  const goals = new Map(d.goals.map((g) => [g.id, g.name]))
  return toCsv([
    ['Date', 'Type', 'Description', 'Catégorie', 'Montant (€)', 'Achat impulsif', 'Objectif', 'Notes'],
    ...[...d.transactions].sort((a, b) => a.date.localeCompare(b.date)).map((t) => [
      t.date, KINDS[t.kind], t.description, cats.get(t.category_id ?? '') ?? '',
      amount(t.kind === 'income' || t.kind === 'withdrawal' ? t.amount_cents : -t.amount_cents),
      t.impulsive ? 'Oui' : '', goals.get(t.goal_id ?? '') ?? '', t.notes,
    ]),
  ])
}
export function historyCsv(d: Data) {
  const months = [...new Set(d.transactions.map((t) => monthOf(t.date)))].sort()
  const rows: (string | number)[][] = [['Mois', 'Ligne', 'Budget (€)', 'Montant (€)', 'Écart (€)']]
  for (const m of months) {
    const list = inMonth(d.transactions, m)
    rows.push([m, 'Total revenus', '', amount(sum(list.filter((t) => t.kind === 'income'), (t) => t.amount_cents)), ''])
    rows.push([m, 'Total dépenses', '', amount(sum(expenses(list), (t) => t.amount_cents)), ''])
    for (const l of budgetLines(d, m)) if (l.budget || l.spent) rows.push([m, l.category.name, l.budget ? amount(l.budget) : '', amount(l.spent), l.budget ? amount(l.left) : ''])
  }
  return toCsv(rows)
}

export function download(name: string, content: string, type: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([content], { type }))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
}
