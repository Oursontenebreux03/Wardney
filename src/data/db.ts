import Dexie, { type Table } from 'dexie'
import { TABLES, type TableName, type Tables } from '../domain/types'

/** `_n` : numéro de la dernière écriture faite sur cet appareil. Champ local, absent des sauvegardes. */
export type Local<K extends TableName> = Tables[K] & { _n: number }
export type AnyRow = Tables[TableName]
export type Rows = Record<TableName, AnyRow[]>

/** Copie de sécurité gardée sur l'appareil avant une importation. Ce n'est pas une sauvegarde externe. */
export interface Snapshot { id: string; at: string; reason: string; transactions: number; rows: Record<TableName, (AnyRow & { _n: number })[]> }
export interface LastExport { id: string; at: string; n: number }

export const DB_NAME = 'wardney'

/**
 * Base de données de l'appareil (IndexedDB), indépendante du cache de l'application.
 *
 * MIGRATIONS : ne jamais modifier une version déjà publiée. Ajouter à la suite
 * `this.version(2).stores({...}).upgrade(tx => ...)`. Une migration qui échoue est
 * annulée en entier par IndexedDB : les données restent dans leur état précédent.
 */
export class WardneyDB extends Dexie {
  meta!: Table<{ key: string; value: unknown }, string>
  snapshots!: Table<Snapshot, string>
  constructor(name = DB_NAME) {
    super(name)
    this.version(1).stores({
      ...Object.fromEntries(TABLES.map((t) => [t, 'id, _n'])),
      meta: 'key',
      snapshots: 'id, at',
    })
  }
  rows<K extends TableName>(t: K) { return this.table(t) as Table<Local<K>, string> }
  dataTables() { return TABLES.map((t) => this.table(t)) }
  async getMeta<T>(key: string): Promise<T | undefined> { return (await this.meta.get(key))?.value as T | undefined }
  async setMeta(key: string, value: unknown) { await this.meta.put({ key, value }) }

  /** À appeler dans une transaction incluant `meta` : réserve un numéro d'écriture. */
  async tick(): Promise<{ device: string; n: number }> {
    const device = (await this.getMeta<string>('device')) ?? (await this.newDevice())
    const n = ((await this.getMeta<number>('counter')) ?? 0) + 1
    await this.setMeta('counter', n)
    return { device, n }
  }
  /**
   * Nouvelle identité d'écriture. Obligatoire après un retour en arrière : sinon, une nouvelle
   * modification semblerait prolonger des versions déjà exportées puis annulées ici.
   */
  async newDevice() {
    const device = 'd' + crypto.randomUUID().replace(/-/g, '').slice(0, 12)
    await this.setMeta('device', device)
    return device
  }
  async raw(): Promise<Snapshot['rows']> {
    const out = {} as Snapshot['rows']
    for (const t of TABLES) out[t] = (await this.rows(t).toArray()) as Snapshot['rows'][TableName]
    return out
  }
}

export const sameValue = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)

/** Message compréhensible pour les erreurs du stockage local. */
export function storageMessage(e: unknown): string | null {
  const names = [e, (e as { inner?: unknown })?.inner].map((x) => (x as { name?: string })?.name ?? '')
  const has = (...l: string[]) => names.some((n) => l.includes(n))
  if (has('QuotaExceededError')) return 'Il n’y a plus assez de place sur cet appareil. Rien n’a été modifié : libère de l’espace, puis réessaie.'
  if (has('VersionError')) return 'Tes données viennent d’une version plus récente de Wardney. Ferme Wardney, rouvre-le avec Internet et installe la mise à jour.'
  if (has('MissingAPIError', 'InvalidStateError', 'OpenFailedError', 'SecurityError')) return 'Le stockage de cet appareil est inaccessible. Quitte la navigation privée si tu l’utilises, puis rouvre Wardney.'
  if (has('DatabaseClosedError')) return 'Wardney a été mis à jour dans une autre fenêtre. Recharge cette page.'
  if (names.some((n) => /^(Abort|Data|Constraint|Transaction|Unknown|Timeout|ReadOnly|NotFound|Upgrade|Modify|Bulk)/.test(n))) return 'L’enregistrement sur cet appareil a échoué. Rien n’a été modifié : réessaie, puis redémarre Wardney si cela continue.'
  return null
}
