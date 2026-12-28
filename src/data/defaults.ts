import type { Category, Nature, Settings } from '../domain/types'
import { stableId } from '../lib/ids'

const LIST: [slug: string, name: string, icon: string, nature: Nature][] = [
  ['loyer', 'Loyer', 'home', 'fixe'],
  ['courses', 'Courses alimentaires', 'basket', 'essentiel'],
  ['restaurants', 'Restaurants', 'food', 'plaisir'],
  ['transport', 'Transport', 'bus', 'essentiel'],
  ['shopping', 'Shopping', 'bag', 'plaisir'],
  ['abonnements', 'Abonnements', 'repeat', 'fixe'],
  ['sante', 'Santé', 'heart', 'essentiel'],
  ['loisirs', 'Loisirs', 'game', 'plaisir'],
  ['etudes', 'Études', 'book', 'essentiel'],
  ['factures', 'Factures', 'receipt', 'fixe'],
  ['autres', 'Autres', 'tag', 'essentiel'],
]
// Identifiants identiques sur tous les appareils : une fusion ne crée donc pas de catégorie en double.
export const SETTINGS_ID = stableId('settings')
export const categoryId = (slug: string) => stableId('category', slug)
export const budgetId = (category: string, startMonth: string) => stableId('budget', category, startMonth)

const OLD = '2000-01-01T00:00:00.000Z'
/** Historique vide : jamais modifié par l'utilisateur, donc toute vraie modification l'emporte. */
const base = () => ({ created_at: OLD, updated_at: OLD, deleted_at: null, clock: {} })

export const defaultCategories = (): Category[] =>
  LIST.map(([slug, name, icon, nature], position) => ({ ...base(), id: categoryId(slug), slug, name, icon, nature, position }))

export const defaultSettings = (): Settings => ({
  ...base(), id: SETTINGS_ID, onboarded: false, thresholds: [50, 75, 90, 100],
  safety_cents: 0, medium_purchase_cents: 2000, large_purchase_cents: 5000,
})
