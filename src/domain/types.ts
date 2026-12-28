import type { Day } from '../lib/dates'

export interface Base {
  id: string
  created_at: string
  updated_at: string
  deleted_at: string | null
  /**
   * Historique de modification : pour chaque appareil, le numéro de sa dernière écriture sur cet élément.
   * Permet de savoir si une version en prolonge une autre, ou si les deux ont été modifiées séparément.
   */
  clock: Record<string, number>
}
export interface Settings extends Base {
  onboarded: boolean
  thresholds: number[]
  safety_cents: number
  medium_purchase_cents: number
  large_purchase_cents: number
}
export type Nature = 'fixe' | 'essentiel' | 'plaisir'
export interface Category extends Base { slug: string | null; name: string; icon: string; nature: Nature; position: number }
export interface Goal extends Base { name: string; target_cents: number; initial_cents: number; target_date: Day | null }
export type Frequency = 'weekly' | 'monthly' | 'quarterly' | 'yearly'
export interface Recurring extends Base {
  kind: 'income' | 'expense'
  label: string
  amount_cents: number
  category_id: string | null
  frequency: Frequency
  start_date: Day
  end_date: Day | null
  active: boolean
  skipped: Day[]
}
export interface Budget extends Base { category_id: string; start_month: Day; amount_cents: number }
export interface Checkpoint extends Base { date: Day; balance_cents: number }
export type Usefulness = 'indispensable' | 'utile' | 'plaisir'
export type Verdict = 'raisonnable' | 'reporter' | 'deconseille'
export interface Wish extends Base {
  name: string
  price_cents: number
  usefulness: Usefulness
  urgent: boolean
  category_id: string | null
  verdict: Verdict
  wait_until: string | null
  status: 'waiting' | 'bought' | 'dropped'
  decided_at: string | null
}
export type TxKind = 'expense' | 'income' | 'saving' | 'withdrawal'
export interface Transaction extends Base {
  kind: TxKind
  amount_cents: number
  date: Day
  description: string
  notes: string
  category_id: string | null
  goal_id: string | null
  recurring_id: string | null
  occurrence_date: Day | null
  impulsive: boolean
}
export interface Tables {
  settings: Settings
  categories: Category
  goals: Goal
  recurring: Recurring
  budgets: Budget
  checkpoints: Checkpoint
  wishes: Wish
  transactions: Transaction
}
export type TableName = keyof Tables
export type Data = { [K in TableName]: Tables[K][] }

/** Ordre important : les éléments référencés viennent avant ceux qui les utilisent. */
export const TABLES: TableName[] = ['settings', 'categories', 'goals', 'recurring', 'budgets', 'checkpoints', 'wishes', 'transactions']

/** Champs propres à chaque table (hors champs techniques communs). */
export const FIELDS: { [K in TableName]: (keyof Tables[K] & string)[] } = {
  settings: ['onboarded', 'thresholds', 'safety_cents', 'medium_purchase_cents', 'large_purchase_cents'],
  categories: ['slug', 'name', 'icon', 'nature', 'position'],
  goals: ['name', 'target_cents', 'initial_cents', 'target_date'],
  recurring: ['kind', 'label', 'amount_cents', 'category_id', 'frequency', 'start_date', 'end_date', 'active', 'skipped'],
  budgets: ['category_id', 'start_month', 'amount_cents'],
  checkpoints: ['date', 'balance_cents'],
  wishes: ['name', 'price_cents', 'usefulness', 'urgent', 'category_id', 'verdict', 'wait_until', 'status', 'decided_at'],
  transactions: ['kind', 'amount_cents', 'date', 'description', 'notes', 'category_id', 'goal_id', 'recurring_id', 'occurrence_date', 'impulsive'],
}
