import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { backupStatus, makeBackup, markExported, parseBackup, readBackupStatus, replaceAll, restoreSnapshot, type Backup } from '../src/data/backup'
import { historyCsv, toCsv, transactionsCsv } from '../src/data/csv'
import { WardneyDB, storageMessage } from '../src/data/db'
import { budgetId, categoryId, SETTINGS_ID } from '../src/data/defaults'
import { applyMerge, compareClocks, readPlan, type Choice } from '../src/data/merge'
import { Repo } from '../src/data/repo'
import { occurrenceTxId, pendingOccurrences } from '../src/domain/recurrence'
import type { Recurring } from '../src/domain/types'

let count = 0
const opened: WardneyDB[] = []
/** Un appareil simulé = sa propre base. */
async function device(name = `wardney-test-${++count}`) {
  const db = new WardneyDB(name); opened.push(db)
  const repo = new Repo(db)
  await repo.seed()
  return { db, repo, name }
}
type Device = Awaited<ReturnType<typeof device>>
const spend = (amount_cents: number, o: object = {}) => ({ kind: 'expense' as const, amount_cents, date: '2026-01-05', description: 'Test', notes: '', category_id: categoryId('courses'), goal_id: null, recurring_id: null, occurrence_date: null, impulsive: false, ...o })
const rent = (o: object = {}) => ({ kind: 'expense' as const, label: 'Loyer', amount_cents: 80000, category_id: categoryId('loyer'), frequency: 'monthly' as const, start_date: '2026-01-05', end_date: null, active: true, skipped: [], ...o })
const file = async (d: Device) => (await makeBackup(d.db)).json
const merge = async (to: Device, json: string, answer?: Choice) => {
  const b = await parseBackup(json)
  const plan = await readPlan(to.db, b)
  await applyMerge(to.db, b, Object.fromEntries(plan.decisions.map((x) => [x.key, answer!])))
  return plan
}
const txs = async (d: Device) => (await d.repo.all()).transactions
/** Contenu visible, sans les champs techniques : sert à comparer deux appareils. */
const visible = async (d: Device) => Object.fromEntries(Object.entries(await d.repo.all()).map(([t, l]) => [t, (l as { id: string }[]).map((r) => { const { clock: _c, _n, updated_at: _u, ...x } = r as never as Record<string, unknown>; return x }).sort((a, b) => String(a.id).localeCompare(String(b.id)))]))

let A: Device, B: Device
beforeEach(async () => { A = await device(); B = await device() })
afterEach(async () => { vi.restoreAllMocks(); for (const d of opened.splice(0)) { d.close(); await Dexie.delete(d.name) } })

describe('stockage local', () => {
  it('garde les données après fermeture et réouverture, sans recréer les valeurs de départ', async () => {
    const id = await A.repo.create('transactions', spend(1200))
    await A.repo.update('categories', categoryId('autres'), { name: 'Divers' })
    A.db.close()
    const again = await device(A.name)
    expect(await txs(again)).toMatchObject([{ id, amount_cents: 1200 }])
    const { categories, settings } = await again.repo.all()
    expect(categories).toHaveLength(11)
    expect(categories.find((c) => c.slug === 'autres')!.name).toBe('Divers')
    expect(settings).toHaveLength(1)
  })
  it('garde les données lors d’une migration vers une version future', async () => {
    await A.repo.create('transactions', spend(1200)); A.db.close()
    class Next extends WardneyDB { constructor() { super(A.name); this.version(2).stores({ transactions: 'id, _n, date' }).upgrade((tx) => tx.table('transactions').toCollection().modify({ notes: 'migré' })) } }
    const next = new Next(); opened.push(next)
    expect(await next.rows('transactions').toArray()).toMatchObject([{ amount_cents: 1200, notes: 'migré' }])
    expect(await next.rows('categories').count()).toBe(11)
  })
  it('n’abîme rien si une migration échoue', async () => {
    await A.repo.create('transactions', spend(1200)); A.db.close()
    class Broken extends WardneyDB { constructor() { super(A.name); this.version(2).stores({}).upgrade(async (tx) => { await tx.table('transactions').clear(); throw new Error('panne') }) } }
    const broken = new Broken()
    await expect(broken.open()).rejects.toThrow(); broken.close()
    expect(await txs(await device(A.name))).toMatchObject([{ amount_cents: 1200 }])
  })
  it('refuse une valeur invalide sans rien enregistrer', async () => {
    await expect(A.repo.create('transactions', spend(-5))).rejects.toThrow(/amount_cents/)
    const id = await A.repo.create('transactions', spend(100))
    await expect(A.repo.update('transactions', id, { date: '2026-02-31' })).rejects.toThrow(/date/)
    expect(await txs(A)).toMatchObject([{ amount_cents: 100, date: '2026-01-05' }])
  })
  it('explique une erreur de place en français', () => {
    expect(storageMessage(Object.assign(new Error('x'), { name: 'AbortError', inner: { name: 'QuotaExceededError' } }))).toMatch(/place/)
    expect(storageMessage(new Error('Message métier'))).toBeNull()
  })
  it('donne un identifiant UUID à chaque transaction', async () => {
    const ids = await Promise.all([1, 2, 3].map((n) => A.repo.create('transactions', spend(n))))
    expect(new Set(ids).size).toBe(3)
    for (const id of ids) expect(id).toMatch(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/)
  })
})

async function fill(d: Device) {
  await d.repo.update('settings', SETTINGS_ID, { onboarded: true, safety_cents: 5000 })
  const goal_id = await d.repo.create('goals', { name: 'Secours', target_cents: 50000, initial_cents: 1000, target_date: null })
  const rid = await d.repo.create('recurring', rent())
  await d.repo.create('budgets', { id: budgetId(categoryId('courses'), '2026-01-01'), category_id: categoryId('courses'), start_month: '2026-01-01', amount_cents: 15000 })
  await d.repo.create('checkpoints', { date: '2026-01-01', balance_cents: -500 })
  await d.repo.create('wishes', { name: 'Casque', price_cents: 9000, usefulness: 'plaisir', urgent: false, category_id: null, verdict: 'reporter', wait_until: new Date().toISOString(), status: 'waiting', decided_at: null })
  await d.repo.create('categories', { slug: null, name: 'Animaux', icon: 'pet', nature: 'essentiel', position: 12 })
  await d.repo.create('transactions', spend(1250, { description: '=1+1; "test"' }))
  await d.repo.create('transactions', spend(2000, { kind: 'saving', category_id: null, goal_id }))
  await d.repo.create('transactions', spend(110000, { kind: 'income', category_id: null, description: 'Salaire' }))
  await d.repo.create('transactions', spend(80000, { recurring_id: rid, occurrence_date: '2026-01-05', description: 'Loyer', category_id: categoryId('loyer') }))
  const gone = await d.repo.create('transactions', spend(1)); await d.repo.remove('transactions', gone)
}

describe('fichier de sauvegarde', () => {
  it('contient identifiant, version, date, données et contrôle d’intégrité', async () => {
    await fill(A)
    const b = JSON.parse(await file(A))
    expect(b).toMatchObject({ app: 'wardney', format: 2, integrity: { algorithm: 'SHA-256' } })
    expect(b.backup_id).toMatch(/^[0-9a-f-]{36}$/)
    expect(b.integrity.hash).toMatch(/^[0-9a-f]{64}$/)
    expect(Object.keys(b.data).sort()).toEqual(['budgets', 'categories', 'checkpoints', 'goals', 'recurring', 'settings', 'transactions', 'wishes'])
    expect(JSON.stringify(b)).not.toContain('_n')
  })
  it('reconstruit tout sur un appareil neuf', async () => {
    await fill(A)
    await replaceAll(B.db, await parseBackup(await file(A)))
    expect(await visible(B)).toEqual(await visible(A))
    expect((await B.repo.all()).settings[0]).toMatchObject({ onboarded: true, safety_cents: 5000 })
  })
  it('refuse tout fichier abîmé ou étranger', async () => {
    await fill(A)
    const json = await file(A)
    const edit = (f: (b: Backup & Record<string, never>) => void) => { const b = JSON.parse(json); f(b); return JSON.stringify(b) }
    const row = (b: Backup) => b.data.transactions[0] as unknown as Record<string, unknown>
    for (const [bad, message] of [
      ['oups', /pas une sauvegarde/], ['null', /pas une sauvegarde/], ['[]', /pas une sauvegarde/], ['{}', /pas une sauvegarde/],
      [json.slice(0, -40), /incomplet/],
      [edit((b) => { b.format = 99 }), /plus récente/], [edit((b) => { b.format = 1 }), /ancienne/],
      [edit((b) => { row(b).amount_cents = 1251 }), /intégrité incorrect/],
      [edit((b) => { row(b).extra = '<script>' }), /intégrité incorrect/],
      [edit((b) => { b.created_at = '2020-01-01T00:00:00.000Z' }), /intégrité incorrect/],
      [edit((b) => { row(b).amount_cents = 'beaucoup' }), /amount_cents/],
      [edit((b) => { row(b).clock = { __proto__x: 1 } }), /clock/],
      [edit((b) => { b.data.transactions.push(b.data.transactions[0]) }), /répété/],
      [edit((b) => { b.data.goals = [] }), /lien manquant/],
      [edit((b) => { b.data.settings = [] }), /réglages/],
      [edit((b) => { delete (b as Partial<Backup>).integrity }), /absent/],
    ] as [string, RegExp][]) await expect(parseBackup(bad)).rejects.toThrow(message)
    await expect(parseBackup('\ufeff' + json)).resolves.toBeTruthy()
  })
  it('produit des CSV lisibles par Excel et sans formule active', async () => {
    await fill(A)
    const d = await A.repo.all()
    const csv = transactionsCsv(d)
    expect(csv.startsWith('\ufeffDate;Type')).toBe(true)
    expect(csv).toContain('"\'=1+1; ""test"""')
    expect(csv).toContain(';-12,50;')
    expect(historyCsv(d)).toContain('2026-01;Courses alimentaires;150,00;12,50;137,50')
    expect(toCsv([['a\nb']])).toContain('"a\nb"')
  })
})

describe('fusion', () => {
  it('compare correctement deux historiques', () => {
    expect(compareClocks({ a: 1 }, { a: 1 })).toBe('same')
    expect(compareClocks({ a: 2 }, { a: 1 })).toBe('a-newer')
    expect(compareClocks({}, { a: 1 })).toBe('b-newer')
    expect(compareClocks({ a: 2, b: 1 }, { a: 1, b: 2 })).toBe('diverged')
  })
  it('réunit deux appareils, sans doublon même en important deux fois', async () => {
    await A.repo.create('transactions', spend(100, { description: 'PC' }))
    await B.repo.create('transactions', spend(200, { description: 'Téléphone' }))
    const f = await file(A)
    expect((await merge(B, f)).added).toHaveLength(1)
    const second = await merge(B, f)
    expect([second.added.length, second.updated.length, second.decisions.length]).toEqual([0, 0, 0])
    expect(await txs(B)).toHaveLength(2)
    await merge(A, await file(B))
    expect(await visible(A)).toEqual(await visible(B))
    expect((await A.repo.all()).categories).toHaveLength(11)
  })
  it('transmet une modification faite d’un seul côté, dans le bon sens', async () => {
    const id = await A.repo.create('transactions', spend(100)); const old = await file(A)
    await merge(B, old)
    await B.repo.update('transactions', id, { amount_cents: 300 })
    // Réimporter l'ancien fichier ne doit pas annuler la modification.
    expect((await merge(B, old)).kept).toBe(1)
    expect((await txs(B))[0].amount_cents).toBe(300)
    const plan = await merge(A, await file(B))
    expect(plan.updated).toMatchObject([{ fields: ['amount_cents'], here: { amount_cents: 100 }, file: { amount_cents: 300 } }])
    expect((await txs(A))[0].amount_cents).toBe(300)
  })
  for (const [answer, expected] of [['here', 3000], ['file', 2000]] as const) it(`demande quoi garder en cas de conflit, puis les deux appareils convergent (${answer})`, async () => {
    const id = await A.repo.create('transactions', spend(1000)); await merge(B, await file(A))
    await A.repo.update('transactions', id, { amount_cents: 2000 })
    await B.repo.update('transactions', id, { amount_cents: 3000 })
    const f = await file(A); const b = await parseBackup(f)
    await expect(applyMerge(B.db, b, {})).rejects.toThrow(/choix/)
    expect((await txs(B))[0].amount_cents).toBe(3000)
    expect(await B.db.snapshots.count()).toBe(1) // seulement celle de la première fusion
    expect((await merge(B, f, answer)).decisions).toMatchObject([{ type: 'conflict', fields: ['amount_cents'] }])
    expect((await txs(B))[0].amount_cents).toBe(expected)
    const back = await merge(A, await file(B))
    expect(back.decisions).toEqual([])
    expect((await txs(A))[0].amount_cents).toBe(expected)
  })
  it('demande avant d’appliquer une suppression', async () => {
    const id = await A.repo.create('transactions', spend(1000)); await merge(B, await file(A))
    await A.repo.remove('transactions', id)
    const f = await file(A)
    expect((await merge(B, f, 'here')).decisions).toMatchObject([{ type: 'deletion' }])
    expect(await txs(B)).toHaveLength(1)
    expect((await merge(B, f)).decisions).toEqual([]) // la réponse est retenue
    await merge(A, await file(B)); expect(await txs(A)).toHaveLength(1)
    await A.repo.remove('transactions', id); await merge(B, await file(A), 'file')
    expect(await txs(B)).toEqual([])
  })
  it('signale un élément supprimé d’un côté et modifié de l’autre', async () => {
    const id = await A.repo.create('transactions', spend(1000)); await merge(B, await file(A))
    await A.repo.remove('transactions', id); await B.repo.update('transactions', id, { amount_cents: 5 })
    expect((await merge(B, await file(A), 'here')).decisions).toMatchObject([{ type: 'conflict', fields: ['deleted_at'] }])
    expect(await txs(B)).toMatchObject([{ amount_cents: 5 }])
  })
  it('repère une même dépense saisie séparément sur chaque appareil', async () => {
    await A.repo.create('transactions', spend(450, { description: 'Café ' }))
    await B.repo.create('transactions', spend(450, { description: 'café' }))
    const plan = await merge(B, await file(A), 'here')
    expect(plan.decisions).toMatchObject([{ type: 'duplicate' }])
    expect(plan.kept).toBe(0)
    expect(await txs(B)).toHaveLength(1)
    // L'exemplaire écarté disparaît aussi de l'autre appareil, après accord.
    expect((await merge(A, await file(B), 'file')).decisions).toMatchObject([{ type: 'deletion' }])
    expect(await visible(A)).toEqual(await visible(B))
  })
  it('ne soupçonne pas deux cafés identiques saisis sur le même appareil', async () => {
    await A.repo.create('transactions', spend(450)); await A.repo.create('transactions', spend(450))
    expect((await merge(B, await file(A))).decisions).toEqual([])
    expect((await merge(A, await file(B))).decisions).toEqual([])
    expect(await txs(B)).toHaveLength(2)
  })
  it('rattache les opérations d’une charge saisie en double à celle qui est gardée', async () => {
    const ra = await A.repo.create('recurring', rent()); const rb = await B.repo.create('recurring', rent())
    const pay = (rid: string, date: string, occurrence_date: string) => spend(80000, { id: occurrenceTxId({ id: rid } as Recurring, occurrence_date), date, recurring_id: rid, occurrence_date, description: 'Loyer' })
    await A.repo.create('transactions', pay(ra, '2026-01-05', '2026-01-05')); await A.repo.create('transactions', pay(ra, '2026-02-05', '2026-02-05'))
    await B.repo.create('transactions', pay(rb, '2026-01-07', '2026-01-05'))
    expect((await merge(B, await file(A), 'here')).decisions.map((d) => d.type)).toEqual(['duplicate', 'duplicate'])
    const d = await B.repo.all()
    expect(d.recurring).toHaveLength(1)
    expect(d.transactions.map((t) => t.recurring_id)).toEqual([rb, rb])
    expect(pendingOccurrences(d.recurring, d.transactions, '2026-03-05').map((o) => o.date)).toEqual(['2026-03-05'])
    await parseBackup(await file(B))
    await merge(A, await file(B), 'file')
    expect(await visible(A)).toEqual(await visible(B))
  })
  it('fusionne une même échéance confirmée des deux côtés', async () => {
    const rid = await A.repo.create('recurring', rent()); await merge(B, await file(A))
    const draft = spend(80000, { id: occurrenceTxId({ id: rid } as Recurring, '2026-01-05'), recurring_id: rid, occurrence_date: '2026-01-05' })
    await A.repo.create('transactions', draft); await B.repo.create('transactions', draft)
    expect((await merge(B, await file(A))).decisions).toEqual([])
    expect(await txs(B)).toHaveLength(1)
  })
  it('traite 3 000 opérations', async () => {
    const id = await A.repo.create('transactions', spend(1))
    const model = (await A.db.rows('transactions').get(id))!
    await A.db.rows('transactions').bulkAdd(Array.from({ length: 2999 }, (_, i) => ({ ...model, id: crypto.randomUUID(), amount_cents: i + 2 })))
    await merge(B, await file(A)); expect(await txs(B)).toHaveLength(3000)
  })
})

describe('copies de sécurité et retour en arrière', () => {
  it('annule un remplacement, puis annule l’annulation', async () => {
    await fill(A); const before = await visible(A)
    await B.repo.create('transactions', spend(42)); const other = await visible(B)
    const snap = await replaceAll(A.db, await parseBackup(await file(B)))
    expect(await visible(A)).toEqual(other)
    await restoreSnapshot(A.db, snap); expect(await visible(A)).toEqual(before)
    const last = (await A.db.snapshots.orderBy('at').last())!
    await restoreSnapshot(A.db, last.id); expect(await visible(A)).toEqual(other)
  })
  it('annule une fusion', async () => {
    await fill(A); await B.repo.create('transactions', spend(42)); const before = await visible(A)
    const b = await parseBackup(await file(B))
    const snap = await applyMerge(A.db, b, Object.fromEntries((await readPlan(A.db, b)).decisions.map((d) => [d.key, 'file'])))
    expect(await visible(A)).not.toEqual(before)
    await restoreSnapshot(A.db, snap); expect(await visible(A)).toEqual(before)
  })
  it('ne change rien si l’écriture échoue en cours de route', async () => {
    await fill(A); await B.repo.create('transactions', spend(42)); const before = await visible(A)
    const b = await parseBackup(await file(B))
    for (const f of [() => replaceAll(A.db, b), () => applyMerge(A.db, b, {})]) {
      const hook = () => { throw new Error('disque plein') }
      A.db.rows('transactions').hook('creating', hook)
      await expect(f()).rejects.toThrow()
      A.db.rows('transactions').hook('creating').unsubscribe(hook)
      expect(await visible(A)).toEqual(before)
      expect(await A.db.snapshots.count()).toBe(0)
    }
  })
  it('détecte un conflit même après un retour en arrière', async () => {
    const id = await A.repo.create('transactions', spend(100)); await merge(B, await file(A))
    const snap = await replaceAll(A.db, await parseBackup(await file(A)))
    await A.repo.update('transactions', id, { amount_cents: 200 }); await merge(B, await file(A))
    await restoreSnapshot(A.db, snap)
    await A.repo.update('transactions', id, { amount_cents: 300 })
    expect((await merge(B, await file(A), 'here')).decisions).toMatchObject([{ type: 'conflict' }])
  })
  it('garde au plus cinq copies', async () => {
    const b = await parseBackup(await file(B))
    for (let i = 0; i < 7; i++) await replaceAll(A.db, b)
    expect(await A.db.snapshots.count()).toBe(5)
  })
})

describe('rappels de sauvegarde', () => {
  const now = Date.parse('2026-02-20T12:00:00Z'), ago = (d: number) => new Date(now - d * 864e5).toISOString()
  const st = (o: object) => backupStatus({ last: undefined, since: ago(0), transactions: 0, others: 0, now, ...o })
  it('avertit après 7 jours et rappelle discrètement les changements importants', () => {
    expect(st({}).level).toBe('ok')
    expect(st({ since: ago(7) })).toMatchObject({ level: 'warning', days: null })
    expect(st({ last: { id: '', at: ago(6), n: 0 } })).toMatchObject({ level: 'ok', days: 6 })
    expect(st({ last: { id: '', at: ago(7), n: 0 } })).toMatchObject({ level: 'warning', days: 7 })
    expect(st({ transactions: 9 }).level).toBe('ok')
    expect(st({ transactions: 10 }).level).toBe('reminder')
    expect(st({ others: 1 }).level).toBe('reminder')
  })
  it('compte les transactions depuis le dernier export confirmé, jamais avant confirmation', async () => {
    const id = await A.repo.create('transactions', spend(100))
    const { backup, n } = await makeBackup(A.db)
    expect(await readBackupStatus(A.db)).toMatchObject({ last: null, transactions: 1 })
    await A.repo.create('transactions', spend(200)) // saisie entre l'export et la confirmation
    await markExported(A.db, backup.backup_id, backup.created_at, n)
    expect(await readBackupStatus(A.db)).toMatchObject({ days: 0, transactions: 1 })
    await A.repo.remove('transactions', id)
    expect(await readBackupStatus(A.db)).toMatchObject({ transactions: 2 })
  })
  it('ne compte pas ce qui vient d’être importé d’un fichier', async () => {
    await fill(A); await replaceAll(B.db, await parseBackup(await file(A)))
    expect(await readBackupStatus(B.db)).toMatchObject({ transactions: 0, last: null })
  })
})
