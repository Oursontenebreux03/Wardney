import { FIELDS, TABLES, type TableName } from '../domain/types'
import { takeSnapshot, type Backup } from './backup'
import { sameValue, type AnyRow, type WardneyDB, type Rows } from './db'
import { REFS } from './validate'

type Clock = Record<string, number>
type Row = AnyRow & Record<string, unknown>

/** Compare deux historiques : l'un prolonge l'autre, ou ils ont divergé. */
export function compareClocks(a: Clock, b: Clock): 'same' | 'a-newer' | 'b-newer' | 'diverged' {
  let more = false, less = false
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const d = (a[k] ?? 0) - (b[k] ?? 0)
    if (d > 0) more = true
    if (d < 0) less = true
  }
  return more && less ? 'diverged' : more ? 'a-newer' : less ? 'b-newer' : 'same'
}
const join = (a: Clock, b: Clock): Clock => {
  const out = { ...a }
  for (const [k, n] of Object.entries(b)) out[k] = Math.max(out[k] ?? 0, n)
  return out
}

/**
 * Question posée à l'utilisateur. « here » garde ce qui est sur l'appareil, « file » suit la sauvegarde.
 * - conflict : modifié des deux côtés ; - deletion : supprimé sur l'autre appareil seulement ;
 * - duplicate : saisi séparément des deux côtés, identifiants différents mais contenu semblable.
 */
export interface Decision { key: string; type: 'conflict' | 'deletion' | 'duplicate'; table: TableName; here: Row; file: Row; fields: string[] }
export type Choice = 'here' | 'file'
export type Choices = Record<string, Choice>
export interface Change { table: TableName; here: Row | null; file: Row; fields: string[] }
export interface Plan {
  added: Change[]
  updated: Change[]
  /** Éléments absents du fichier, ou plus récents sur cet appareil : conservés tels quels. */
  kept: number
  identical: number
  decisions: Decision[]
  /** Éléments à écrire sans rien demander (ajouts, mises à jour, historiques complétés). */
  silent: { table: TableName; row: Row }[]
}

const norm = (v: unknown) => String(v ?? '').trim().toLowerCase().replace(/\s+/g, ' ')
/** Contenu qui fait soupçonner deux saisies du même élément. */
const LOOKALIKE: { [K in TableName]?: (r: Row) => string } = {
  goals: (r) => norm(r.name),
  recurring: (r) => [r.kind, r.frequency, norm(r.label)].join('|'),
  wishes: (r) => [norm(r.name), r.price_cents].join('|'),
  transactions: (r) => [r.kind, r.amount_cents, r.date, norm(r.description)].join('|'),
}

export function planMerge(local: Rows, file: Rows): Plan {
  const plan: Plan = { added: [], updated: [], kept: 0, identical: 0, decisions: [], silent: [] }
  /** Charges probablement identiques : leurs échéances confirmées des deux côtés le sont aussi. */
  const twin = new Map<string, string>()
  for (const table of TABLES) {
    const mine = new Map((local[table] as Row[]).map((r) => [r.id, r]))
    const inFile = new Set(file[table].map((r) => r.id))
    const fields = (a: Row, b: Row) => (FIELDS[table] as string[]).filter((f) => f !== 'onboarded' && !sameValue(a[f], b[f]))
    plan.kept += (local[table] as Row[]).filter((r) => !inFile.has(r.id) && !r.deleted_at).length

    // Un élément connu des deux appareils n'est jamais soupçonné d'être un doublon.
    const lookalike = LOOKALIKE[table]
    const free = lookalike ? (local[table] as Row[]).filter((r) => !inFile.has(r.id) && !r.deleted_at) : []
    const takeTwin = (f: Row) => {
      const occ = (r: Row, rec: unknown) => (r.recurring_id && r.occurrence_date ? `${rec}|${r.occurrence_date}` : null)
      const wanted = occ(f, twin.get(String(f.recurring_id)))
      let i = free.findIndex((r) => wanted && occ(r, r.recurring_id) === wanted)
      if (i < 0) i = free.findIndex((r) => lookalike!(r) === lookalike!(f))
      return i < 0 ? null : free.splice(i, 1)[0]
    }

    for (const f of file[table] as Row[]) {
      const l = mine.get(f.id)
      if (!l) {
        const t = lookalike && !f.deleted_at ? takeTwin(f) : null
        if (t) {
          plan.kept--
          if (table === 'recurring') twin.set(f.id, t.id)
          plan.decisions.push({ key: `${table}:${f.id}`, type: 'duplicate', table, here: t, file: f, fields: fields(t, f) })
        } else {
          plan.silent.push({ table, row: f })
          if (!f.deleted_at) plan.added.push({ table, here: null, file: f, fields: [] })
        }
        continue
      }
      const diff = l.deleted_at && f.deleted_at ? [] : fields(l, f)
      const order = compareClocks(l.clock, f.clock)
      if (!diff.length && !l.deleted_at === !f.deleted_at) {
        plan.identical++
        const row = { ...l, clock: join(l.clock, f.clock) } as Row
        if (table === 'settings') row.onboarded = !!(l.onboarded || f.onboarded)
        if (order === 'b-newer' || order === 'diverged' || row.onboarded !== l.onboarded) plan.silent.push({ table, row })
      } else if (order === 'a-newer') plan.kept++
      else if (order === 'b-newer') {
        if (f.deleted_at) plan.decisions.push({ key: `${table}:${f.id}`, type: 'deletion', table, here: l, file: f, fields: ['deleted_at'] })
        else {
          const row = table === 'settings' ? ({ ...f, onboarded: !!(l.onboarded || f.onboarded) } as Row) : f
          plan.silent.push({ table, row })
          plan.updated.push({ table, here: l, file: f, fields: l.deleted_at ? ['deleted_at'] : diff })
        }
      } else plan.decisions.push({ key: `${table}:${f.id}`, type: 'conflict', table, here: l, file: f, fields: !l.deleted_at === !f.deleted_at ? diff : ['deleted_at'] })
    }
  }
  return plan
}

/** Transforme le plan et les réponses en lignes à enregistrer. */
export function resolvePlan(plan: Plan, choices: Choices, device: string, n: number): { table: TableName; row: Row & { _n: number } }[] {
  const out = plan.silent.map(({ table, row }) => ({ table, row: { ...row, _n: 0 } as Row & { _n: number } }))
  const alias = new Map<string, string>()
  const now = new Date().toISOString()
  for (const d of plan.decisions) {
    const c = choices[d.key]
    if (c !== 'here' && c !== 'file') throw new Error('Il reste des choix à faire avant de fusionner.')
    const clock = { ...join(d.here.clock, d.file.clock), [device]: n }
    if (d.type === 'duplicate') {
      if (c === 'file') out.push({ table: d.table, row: { ...d.file, _n: 0 } })
      else {
        // Un seul exemplaire gardé : l'autre est marqué supprimé pour disparaître aussi de l'autre appareil.
        out.push({ table: d.table, row: { ...d.file, deleted_at: now, updated_at: now, clock: { ...d.file.clock, [device]: n }, _n: n } })
        alias.set(d.file.id, d.here.id)
      }
    } else if (d.type === 'deletion' && c === 'file') out.push({ table: d.table, row: { ...d.file, _n: 0 } })
    else {
      const row = { ...(c === 'here' ? d.here : d.file), clock, _n: n } as Row & { _n: number }
      if (d.table === 'settings') row.onboarded = !!(d.here.onboarded || d.file.onboarded)
      out.push({ table: d.table, row })
    }
  }
  // Les opérations liées à un doublon écarté sont rattachées à l'exemplaire gardé.
  for (const o of out) for (const f of Object.keys(REFS)) {
    const to = alias.get(o.row[f] as string)
    if (to) o.row = { ...o.row, [f]: to, clock: { ...o.row.clock, [device]: n }, _n: n } as Row & { _n: number }
  }
  return out
}

export const readPlan = async (db: WardneyDB, b: Backup) => planMerge(await db.transaction('r', db.dataTables(), () => db.raw()), b.data)

/** Copie de sécurité puis fusion, en une seule opération : tout passe, ou rien ne change. */
export function applyMerge(db: WardneyDB, b: Backup, choices: Choices): Promise<string> {
  return db.transaction('rw', [...db.dataTables(), db.meta, db.snapshots], async () => {
    // Plan recalculé ici : si les données ont bougé entre-temps, une question sans réponse arrête tout.
    const plan = planMerge(await db.raw(), b.data)
    const { device, n } = await db.tick()
    const rows = resolvePlan(plan, choices, device, n)
    const id = await takeSnapshot(db, 'Avant fusion')
    for (const { table, row } of rows) await db.table(table).put(row)
    return id
  })
}
