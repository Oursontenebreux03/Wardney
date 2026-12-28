import { TABLES, type TableName } from '../domain/types'
import { isUuid } from '../lib/ids'
import type { WardneyDB, LastExport, Rows, Snapshot } from './db'
import { SETTINGS_ID } from './defaults'
import { instant, invalidField, pick, REFS } from './validate'

/** À augmenter uniquement si le contenu du fichier change de forme. */
export const FORMAT = 2
export interface Backup {
  app: 'wardney'
  format: number
  backup_id: string
  created_at: string
  data: Rows
  integrity: { algorithm: 'SHA-256'; hash: string }
}
export type Counts = Record<TableName, number>

/** Texte identique pour un contenu identique, quel que soit l'ordre des champs. */
function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`
  if (v && typeof v === 'object') return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonical((v as Record<string, unknown>)[k])}`).join(',')}}`
  return JSON.stringify(v ?? null)
}
async function hash(b: Omit<Backup, 'integrity'>): Promise<string> {
  const { app, format, backup_id, created_at, data } = b
  const bytes = new TextEncoder().encode(canonical({ app, format, backup_id, created_at, data }))
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map((x) => x.toString(16).padStart(2, '0')).join('')
}

export const countLive = (rows: Rows): Counts => Object.fromEntries(TABLES.map((t) => [t, rows[t].filter((r) => !r.deleted_at).length])) as Counts

/** Prépare le fichier. `n` permet ensuite de savoir ce qui a changé depuis cette sauvegarde. */
export async function makeBackup(db: WardneyDB): Promise<{ backup: Backup; json: string; n: number }> {
  const { rows, n } = await db.transaction('r', [...db.dataTables(), db.meta], async () => ({ rows: await db.raw(), n: (await db.getMeta<number>('counter')) ?? 0 }))
  const data = Object.fromEntries(TABLES.map((t) => [t, rows[t].map((r) => pick(t, r as unknown as Record<string, unknown>))])) as unknown as Rows
  const body = { app: 'wardney' as const, format: FORMAT, backup_id: crypto.randomUUID(), created_at: new Date().toISOString(), data }
  const backup: Backup = { ...body, integrity: { algorithm: 'SHA-256', hash: await hash(body) } }
  const json = JSON.stringify(backup, null, 1)
  // Relecture immédiate : on ne remet jamais un fichier que Wardney refuserait ensuite.
  await parseBackup(json)
  return { backup, json, n }
}
export const markExported = (db: WardneyDB, id: string, at: string, n: number) => db.setMeta('lastExport', { id, at, n } satisfies LastExport)

const NOT_WARDNEY = 'Ce fichier n’est pas une sauvegarde de Wardney. Choisis un fichier nommé « wardney-backup-… .json ».'
const damaged = (d: string) => new Error(`Cette sauvegarde est abîmée (${d}). Rien n’a été modifié. Exporte-la à nouveau depuis l’autre appareil.`)

/** Contrôle entièrement le fichier AVANT de toucher à quoi que ce soit. */
export async function parseBackup(json: string): Promise<Backup> {
  let b: Backup
  try { b = JSON.parse(json.replace(/^\ufeff/, '')) } catch { throw new Error(json.includes('"wardney"') ? 'Ce fichier est incomplet ou abîmé. Rien n’a été modifié. Transfère-le à nouveau.' : NOT_WARDNEY) }
  if (!b || typeof b !== 'object' || b.app !== 'wardney' || !Number.isInteger(b.format)) throw new Error(NOT_WARDNEY)
  if (b.format > FORMAT) throw new Error('Cette sauvegarde vient d’une version plus récente de Wardney. Ouvre Wardney avec Internet sur cet appareil, installe la mise à jour, puis réessaie.')
  if (b.format < FORMAT) throw new Error('Cette sauvegarde vient d’une ancienne version d’essai de Wardney, qui n’est pas compatible.')
  if (!isUuid(b.backup_id) || !instant(b.created_at) || !b.data || typeof b.data !== 'object') throw damaged('en-tête')
  if (b.integrity?.algorithm !== 'SHA-256' || typeof b.integrity.hash !== 'string') throw damaged('contrôle d’intégrité absent')
  const data = {} as Rows
  const ids = {} as Record<TableName, Set<string>>
  for (const t of TABLES) {
    const list = (b.data as Record<string, unknown>)[t]
    if (!Array.isArray(list)) throw damaged(`${t} absent`)
    ids[t] = new Set()
    for (const [i, r] of list.entries()) {
      const bad = r && typeof r === 'object' ? invalidField(t, r) : 'ligne'
      if (bad) throw damaged(`${t}, ligne ${i + 1}, ${bad}`)
      if (ids[t].has(r.id)) throw damaged(`${t}, identifiant répété`)
      ids[t].add(r.id)
    }
    data[t] = list.map((r) => pick(t, r)) as unknown as Rows[TableName]
  }
  for (const t of TABLES) for (const r of data[t] as unknown as Record<string, string>[])
    for (const [f, target] of Object.entries(REFS)) if (r[f] && !ids[target].has(r[f])) throw damaged(`${t}, lien manquant`)
  if (data.settings.length !== 1 || data.settings[0].id !== SETTINGS_ID || data.settings[0].deleted_at) throw damaged('réglages')
  const clean: Backup = { app: 'wardney', format: b.format, backup_id: b.backup_id, created_at: b.created_at, data, integrity: b.integrity }
  if ((await hash({ ...clean, data: b.data })) !== b.integrity.hash) throw damaged('contrôle d’intégrité incorrect')
  return clean
}

// ------------------------------------------- Copies de sécurité et retour arrière ---

const KEEP = 5
const allTables = (db: WardneyDB) => [...db.dataTables(), db.meta, db.snapshots]

/** À appeler dans la même transaction que la modification qu'elle protège. */
export async function takeSnapshot(db: WardneyDB, reason: string): Promise<string> {
  const rows = await db.raw()
  const last = await db.snapshots.orderBy('at').last()
  // Toujours postérieure à la précédente, même si l'horloge de l'appareil recule.
  const at = new Date(Math.max(Date.now(), last ? Date.parse(last.at) + 1 : 0)).toISOString()
  const snap: Snapshot = { id: crypto.randomUUID(), at, reason, transactions: rows.transactions.filter((r) => !r.deleted_at).length, rows }
  await db.snapshots.add(snap)
  const keys = await db.snapshots.orderBy('at').primaryKeys()
  await db.snapshots.bulkDelete(keys.slice(0, Math.max(0, keys.length - KEEP)))
  return snap.id
}

/** Remplace tout par le contenu du fichier, en une seule opération : tout passe, ou rien ne change. */
export function replaceAll(db: WardneyDB, b: Backup): Promise<string> {
  return db.transaction('rw', allTables(db), async () => {
    const id = await takeSnapshot(db, 'Avant remplacement')
    for (const t of TABLES) {
      await db.table(t).clear()
      await db.table(t).bulkAdd(b.data[t].map((r) => ({ ...r, _n: 0 })))
    }
    await db.newDevice()
    return id
  })
}

/** Revient à une copie de sécurité. L'état actuel est lui-même copié avant, donc rien n'est perdu. */
export function restoreSnapshot(db: WardneyDB, id: string): Promise<void> {
  return db.transaction('rw', allTables(db), async () => {
    const snap = await db.snapshots.get(id)
    if (!snap) throw new Error('Cette copie de sécurité n’existe plus.')
    await takeSnapshot(db, 'Avant retour en arrière')
    const { n } = await db.tick()
    const last = await db.getMeta<LastExport>('lastExport')
    // Si un fichier a été exporté entre-temps, il ne correspond plus à ce que l'on rétablit.
    const changed = !!last && last.at > snap.at
    for (const t of TABLES) {
      await db.table(t).clear()
      await db.table(t).bulkAdd(changed ? snap.rows[t].map((r) => ({ ...r, _n: n })) : snap.rows[t])
    }
    await db.newDevice()
  })
}

// ----------------------------------------------------------- Rappels de sauvegarde ---

export interface BackupStatus {
  last: string | null
  days: number | null
  /** Opérations ajoutées, modifiées ou supprimées depuis la dernière sauvegarde. */
  transactions: number
  changes: number
  level: 'ok' | 'reminder' | 'warning'
}
const DAY = 864e5
export function backupStatus(o: { last: LastExport | undefined; since: string | undefined; transactions: number; others: number; now: number }): BackupStatus {
  const age = (at: string) => Math.max(0, Math.floor((o.now - Date.parse(at)) / DAY))
  const days = o.last ? age(o.last.at) : null
  const changes = o.transactions + o.others
  const idle = days ?? (o.since ? age(o.since) : 0)
  return {
    last: o.last?.at ?? null, days, transactions: o.transactions, changes,
    level: idle >= 7 ? 'warning' : changes >= 10 || o.others > 0 ? 'reminder' : 'ok',
  }
}
export async function readBackupStatus(db: WardneyDB, now = Date.now()): Promise<BackupStatus> {
  const last = await db.getMeta<LastExport>('lastExport')
  const since = await db.getMeta<string>('since')
  const counts = await Promise.all(TABLES.map((t) => db.rows(t).where('_n').above(last?.n ?? 0).count()))
  const transactions = counts[TABLES.indexOf('transactions')]
  return backupStatus({ last, since, transactions, others: counts.reduce((a, c) => a + c, 0) - transactions, now })
}
