import { FIELDS, type TableName } from '../domain/types'
import { isDay } from '../lib/dates'
import { isUuid } from '../lib/ids'

type Check = (v: unknown) => boolean
const cents = (min: number): Check => (v) => Number.isSafeInteger(v) && (v as number) >= min && (v as number) <= 1e11
const text = (max: number, min = 0): Check => (v) => typeof v === 'string' && v.length >= min && v.length <= max
const oneOf = (...o: unknown[]): Check => (v) => o.includes(v)
const opt = (f: Check): Check => (v) => v === null || f(v)
const bool: Check = (v) => typeof v === 'boolean'
export const instant: Check = (v) => typeof v === 'string' && v.length <= 40 && /^\d{4}-\d\d-\d\dT/.test(v) && !Number.isNaN(Date.parse(v))

const CHECKS: { [K in TableName]: Record<string, Check> } = {
  settings: { onboarded: bool, thresholds: (v) => Array.isArray(v) && v.length >= 1 && v.length <= 6 && v.every((x) => Number.isInteger(x) && x > 0 && x <= 200), safety_cents: cents(0), medium_purchase_cents: cents(0), large_purchase_cents: cents(0) },
  categories: { slug: opt(text(40)), name: text(60, 1), icon: text(40), nature: oneOf('fixe', 'essentiel', 'plaisir'), position: Number.isSafeInteger },
  goals: { name: text(80, 1), target_cents: cents(1), initial_cents: cents(0), target_date: opt(isDay) },
  recurring: { kind: oneOf('income', 'expense'), label: text(120, 1), amount_cents: cents(1), category_id: opt(isUuid), frequency: oneOf('weekly', 'monthly', 'quarterly', 'yearly'), start_date: isDay, end_date: opt(isDay), active: bool, skipped: (v) => Array.isArray(v) && v.length <= 5000 && v.every(isDay) },
  budgets: { category_id: isUuid, start_month: (v) => isDay(v) && v.endsWith('-01'), amount_cents: cents(0) },
  checkpoints: { date: isDay, balance_cents: cents(-1e11) },
  wishes: { name: text(120, 1), price_cents: cents(1), usefulness: oneOf('indispensable', 'utile', 'plaisir'), urgent: bool, category_id: opt(isUuid), verdict: oneOf('raisonnable', 'reporter', 'deconseille'), wait_until: opt(instant), status: oneOf('waiting', 'bought', 'dropped'), decided_at: opt(instant) },
  transactions: { kind: oneOf('expense', 'income', 'saving', 'withdrawal'), amount_cents: cents(1), date: isDay, description: text(200), notes: text(2000), category_id: opt(isUuid), goal_id: opt(isUuid), recurring_id: opt(isUuid), occurrence_date: opt(isDay), impulsive: bool },
}
export const REFS: Record<string, TableName> = { category_id: 'categories', goal_id: 'goals', recurring_id: 'recurring' }

const isClock: Check = (v) => !!v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length <= 500 &&
  Object.entries(v).every(([k, n]) => /^d[0-9a-f]{12}$/.test(k) && Number.isSafeInteger(n) && (n as number) > 0)

/** Renvoie le nom du premier champ invalide, ou null si la ligne est correcte. */
export function invalidField(table: TableName, row: Record<string, unknown>): string | null {
  if (!isUuid(row.id)) return 'id'
  for (const f of ['created_at', 'updated_at']) if (!instant(row[f])) return f
  if (!opt(instant)(row.deleted_at)) return 'deleted_at'
  if (!isClock(row.clock)) return 'clock'
  return Object.entries(CHECKS[table]).find(([f, ok]) => !ok(row[f]))?.[0] ?? null
}

/** Ne garde que les champs connus : un fichier ne peut rien introduire d'autre dans la base. */
const COMMON = ['id', 'created_at', 'updated_at', 'deleted_at', 'clock']
export const pick = (table: TableName, row: Record<string, unknown>): Record<string, unknown> =>
  Object.fromEntries([...COMMON, ...(FIELDS[table] as string[])].map((f) => [f, row[f]]))
