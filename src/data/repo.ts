import type { WardneyDB, Local } from './db'
import { TABLES, type Base, type Data, type TableName, type Tables } from '../domain/types'
import { newId } from '../lib/ids'
import { defaultCategories, defaultSettings, SETTINGS_ID } from './defaults'
import { invalidField } from './validate'

export type Draft<K extends TableName> = Partial<Tables[K]> & Omit<Tables[K], keyof Base>

/** Toutes les saisies passent ici : vérifiées, numérotées puis enregistrées sur l'appareil. */
export class Repo {
  constructor(public db: WardneyDB) {}

  private write<K extends TableName>(table: K, id: string, make: (cur: Local<K> | undefined, now: string) => object) {
    const { db } = this
    const t = db.rows(table)
    return db.transaction('rw', t, db.meta, async () => {
      const cur = await t.get(id)
      const row = make(cur, new Date().toISOString()) as Record<string, unknown>
      const { device, n } = await db.tick()
      Object.assign(row, { id, clock: { ...cur?.clock, [device]: n }, _n: n })
      const bad = invalidField(table, row)
      if (bad) throw new Error(`Cette valeur n’est pas valide (${bad}). Rien n’a été enregistré.`)
      await t.put(row as unknown as Local<K>)
    })
  }

  async create<K extends TableName>(table: K, draft: Draft<K>): Promise<string> {
    const id = draft.id ?? newId()
    // Identifiant déjà connu (ex. échéance annulée puis reconfirmée) : on la rétablit.
    await this.write(table, id, (cur, now) => ({ created_at: now, ...cur, ...draft, updated_at: now, deleted_at: null }))
    return id
  }
  async update<K extends TableName>(table: K, id: string, patch: Partial<Tables[K]>) {
    await this.write(table, id, (cur, now) => {
      if (!cur) throw new Error('Élément introuvable sur cet appareil.')
      return { ...cur, ...patch, updated_at: now }
    })
  }
  /** Suppression réversible : l'élément est marqué, pas effacé, pour être reconnu lors d'une fusion. */
  remove<K extends TableName>(table: K, id: string) {
    return this.update(table, id, { deleted_at: new Date().toISOString() } as Partial<Tables[K]>)
  }
  restore<K extends TableName>(table: K, id: string) {
    return this.update(table, id, { deleted_at: null } as Partial<Tables[K]>)
  }

  /** Ajoute les catégories et réglages de départ s'ils manquent. Sans effet ensuite. */
  async seed() {
    const { db } = this
    await db.transaction('rw', db.rows('settings'), db.rows('categories'), db.meta, async () => {
      if (!(await db.getMeta('since'))) await db.setMeta('since', new Date().toISOString())
      if (!(await db.rows('settings').get(SETTINGS_ID))) await db.rows('settings').add({ ...defaultSettings(), _n: 0 })
      if ((await db.rows('categories').count()) === 0) await db.rows('categories').bulkAdd(defaultCategories().map((c) => ({ ...c, _n: 0 })))
    })
  }

  async all(): Promise<Data> {
    const out = {} as Record<TableName, unknown>
    await Promise.all(TABLES.map(async (t) => { out[t] = (await this.db.rows(t).toArray()).filter((r) => !r.deleted_at) }))
    return out as Data
  }
}
