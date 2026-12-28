import { useMemo, useRef, useState, type ReactNode } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Check, Combine, Download, Replace, Share, ShieldCheck, TriangleAlert, Undo2, Upload } from 'lucide-react'
import { countLive, makeBackup, markExported, parseBackup, readBackupStatus, replaceAll, restoreSnapshot, type Backup } from '../data/backup'
import { download } from '../data/csv'
import type { WardneyDB } from '../data/db'
import { applyMerge, readPlan, type Change, type Choice, type Choices, type Decision, type Plan } from '../data/merge'
import type { Category, Data, TableName } from '../domain/types'
import { formatDay } from '../lib/dates'
import { formatMoney } from '../lib/money'
import { useApp, useBusy, useFeedback } from '../ui/context'
import { isInstalled, isIos, isTouch } from '../ui/install'
import { Button, Card, cx, PageTitle, Pill, Sheet } from '../ui/kit'

const s = (n: number) => (n > 1 ? 's' : '')
const moment = (iso: string) => new Date(iso).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' })
const TABLE_NAMES: Record<TableName, [one: string, many: string]> = {
  transactions: ['transaction', 'transactions'], budgets: ['budget', 'budgets'], recurring: ['revenu ou charge récurrent', 'revenus et charges récurrents'],
  goals: ['objectif d’épargne', 'objectifs d’épargne'], wishes: ['envie', 'envies'], categories: ['catégorie', 'catégories'],
  checkpoints: ['relevé de solde', 'relevés de solde'], settings: ['réglages', 'réglages'],
}
const SUMMARY: TableName[] = ['transactions', 'recurring', 'budgets', 'goals', 'wishes', 'categories', 'checkpoints']
const isEmpty = (d: Data) => (['transactions', 'recurring', 'budgets', 'goals', 'wishes', 'checkpoints'] as const).every((t) => !d[t].length)

// ------------------------------------------------------------------- Page ---

export function useBackupStatus(db: WardneyDB, today: string) {
  // « today » relance le calcul au changement de jour.
  return useLiveQuery(() => readBackupStatus(db), [db, today])
}

export function SyncPage() {
  return (
    <>
      <PageTitle title="Synchroniser mes appareils" text="Tes données restent sur cet appareil. Pour les retrouver ailleurs, transfère un fichier de sauvegarde." />
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <div className="space-y-4"><ExportCard /><ImportCard /></div>
        <div className="space-y-4"><HelpCard /><SafetyCard /><StorageCard /></div>
      </div>
    </>
  )
}

export const lastBackupText = (b: { last: string | null; days: number | null }) =>
  !b.last ? 'Aucune sauvegarde pour le moment.' : `Dernière sauvegarde le ${moment(b.last)}${b.days === 0 ? '' : b.days === 1 ? ', il y a 1 jour' : `, il y a ${b.days} jours`}.`

function ExportCard() {
  const { db, today } = useApp()
  const { toast } = useFeedback()
  const [busy, run] = useBusy()
  const [ready, setReady] = useState<{ name: string; json: string; n: number; id: string; at: string } | null>(null)
  const status = useBackupStatus(db, today)
  const file = ready && new File([ready.json], ready.name, { type: 'application/json' })
  const canShare = !!file && isTouch() && !!navigator.canShare?.({ files: [file] })
  const start = () => run(async () => {
    const { backup, json, n } = await makeBackup(db)
    const r = { name: `wardney-backup-${today}.json`, json, n, id: backup.backup_id, at: backup.created_at }
    setReady(r)
    // iPhone et iPad : la feuille de partage (AirDrop, Fichiers) est ouverte depuis la fenêtre suivante.
    if (!isIos()) download(r.name, json, 'application/json')
  })
  const done = () => run(async () => {
    await markExported(db, ready!.id, ready!.at, ready!.n)
    setReady(null); toast('Sauvegarde notée')
  })
  const share = () => run(async () => {
    try { await navigator.share({ files: [file!], title: ready!.name }) } catch (e) { if ((e as Error).name === 'AbortError') return; throw new Error('Le partage a échoué. Utilise « Télécharger ».') }
  })
  return (
    <Card title="Exporter">
      <p>Crée un fichier avec toutes tes données, à garder en lieu sûr ou à transférer sur ton autre appareil.</p>
      {status && <p className={cx('mt-2 text-sm', status.level === 'warning' ? 'text-warning' : 'text-muted')}>{lastBackupText(status)}{status.last && status.transactions > 0 && ` ${status.transactions} opération${s(status.transactions)} modifiée${s(status.transactions)} ou ajoutée${s(status.transactions)} depuis.`}</p>}
      <Button className="mt-4 w-full sm:w-auto" onClick={start} disabled={busy}><Download size={18} />Exporter ma sauvegarde</Button>
      <p className="mt-3 text-sm text-muted">Le fichier n’est pas chiffré : toute personne qui l’ouvre peut lire tes finances.</p>
      {ready && (
        <Sheet title="Enregistre ton fichier" onClose={() => setReady(null)} footer={<Button className="flex-1" onClick={done} disabled={busy}><Check size={18} />Oui, j’ai bien le fichier</Button>}>
          <p className="rounded-xl bg-sunken p-3 text-sm font-medium break-all">{ready.name}</p>
          <p className="mt-4">{isIos() ? 'Touche « Partager », puis choisis AirDrop ou « Enregistrer dans Fichiers ».' : 'Il devrait se trouver dans ton dossier Téléchargements.'}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            {canShare && <Button variant={isIos() ? 'primary' : 'soft'} onClick={share} disabled={busy}><Share size={16} />Partager</Button>}
            <Button variant="soft" onClick={() => download(ready.name, ready.json, 'application/json')}><Download size={16} />{isIos() ? 'Télécharger' : 'Télécharger à nouveau'}</Button>
          </div>
          <p className="mt-4 text-sm text-muted">Wardney ne peut pas vérifier que le fichier est bien enregistré. Confirme seulement si tu l’as trouvé : la date de dernière sauvegarde ne changera qu’à ce moment-là.</p>
        </Sheet>
      )}
    </Card>
  )
}

function ImportCard() {
  return (
    <Card title="Importer">
      <p>Choisis un fichier « wardney-backup » venant de ton autre appareil. Rien ne change avant ta confirmation.</p>
      <div className="mt-4"><ImportButton label="Importer une sauvegarde" /></div>
    </Card>
  )
}

/** Bouton + parcours complet d'importation, aussi utilisé au premier démarrage. */
export function ImportButton({ label, className }: { label: string; className?: string }) {
  const [busy, run] = useBusy()
  const [backup, setBackup] = useState<Backup | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const read = (f: File) => run(async () => {
    if (f.size > 50e6) throw new Error('Ce fichier est trop volumineux pour être une sauvegarde de Wardney.')
    let text: string
    try { text = await f.text() } catch { throw new Error('Ce fichier est illisible. S’il est dans un espace en ligne, télécharge-le d’abord sur l’appareil.') }
    setBackup(await parseBackup(text))
  })
  return (
    <>
      <Button variant="soft" className={className} disabled={busy} onClick={() => input.current!.click()}><Upload size={18} />{label}</Button>
      {/* Sur téléphone, un filtre par type grise parfois des fichiers .json valides : le contenu est contrôlé ensuite. */}
      <input ref={input} type="file" accept={isTouch() ? undefined : '.json,application/json'} hidden aria-label="Fichier de sauvegarde" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void read(f) }} />
      {backup && <ImportSheet backup={backup} onClose={() => setBackup(null)} />}
    </>
  )
}

function ImportSheet({ backup, onClose }: { backup: Backup; onClose: () => void }) {
  const { db, data } = useApp()
  const { ask, toast } = useFeedback()
  const [busy, run] = useBusy()
  const [plan, setPlan] = useState<Plan | null>(null)
  const [choices, setChoices] = useState<Choices>({})
  const [done, setDone] = useState<{ snapshot: string; merged: boolean } | null>(null)
  const counts = useMemo(() => countLive(backup.data), [backup])
  // Figé à l'ouverture : l'importation change elle-même les données affichées.
  const [empty] = useState(() => isEmpty(data))

  const replace = () => run(async () => {
    const mine = data.transactions.length
    if (!empty && !(await ask({ title: 'Remplacer toutes tes données ?', text: `Les données de cet appareil (${mine} transaction${s(mine)}) seront remplacées par celles du fichier (${counts.transactions}). Une copie de sécurité sera gardée ici pour pouvoir revenir en arrière.`, confirm: 'Remplacer', danger: true }))) return
    const snapshot = await replaceAll(db, backup)
    // Au premier démarrage, l'écran change aussitôt : un simple message suffit.
    if (empty) { toast(`Données récupérées : ${counts.transactions} transaction${s(counts.transactions)}`); onClose() } else setDone({ snapshot, merged: false })
  })
  const prepare = () => run(async () => { setChoices({}); setPlan(await readPlan(db, backup)) })
  const merge = () => run(async () => {
    try { setDone({ snapshot: await applyMerge(db, backup, choices), merged: true }) } catch (e) {
      // Les données ont pu changer dans une autre fenêtre : on montre le nouveau bilan.
      setPlan(await readPlan(db, backup)); throw e
    }
  })
  const undo = () => run(async () => { await restoreSnapshot(db, done!.snapshot); toast('Importation annulée'); onClose() })

  if (done) return (
    <Sheet title="Importation terminée" onClose={onClose} footer={<><Button variant="soft" className="flex-1" onClick={undo} disabled={busy}><Undo2 size={16} />Annuler l’import</Button><Button className="flex-1" onClick={onClose}>Terminer</Button></>}>
      <p>Cet appareil contient maintenant {data.transactions.length} transaction{s(data.transactions.length)}.</p>
      {done.merged && <p className="mt-3 rounded-xl bg-sunken p-3 text-sm">Pour que ton autre appareil soit identique, exporte maintenant une sauvegarde d’ici, puis fusionne-la là-bas.</p>}
      <p className="mt-3 text-sm text-muted">L’état précédent reste disponible dans « Copies de sécurité ».</p>
    </Sheet>
  )
  if (plan) return <MergeSheet plan={plan} backup={backup} choices={choices} setChoices={setChoices} busy={busy} onBack={() => setPlan(null)} onMerge={merge} onClose={onClose} />

  return (
    <Sheet title="Sauvegarde vérifiée" onClose={onClose} footer={empty ? <Button className="flex-1" onClick={replace} disabled={busy}>Récupérer mes données</Button> : undefined}>
      <p className="text-muted">Créée le {moment(backup.created_at)}</p>
      <p className="num mt-3 text-4xl font-semibold tracking-tight">{counts.transactions} <span className="text-lg font-normal text-muted">{TABLE_NAMES.transactions[counts.transactions > 1 ? 1 : 0]}</span></p>
      <dl className="mt-3 divide-y divide-line text-sm">{SUMMARY.slice(1).map((t) => <div key={t} className="flex justify-between py-2"><dt className="text-muted first-letter:uppercase">{TABLE_NAMES[t][1]}</dt><dd className="num font-medium">{counts[t]}</dd></div>)}</dl>
      <p className="mt-3 text-xs text-muted">Format {backup.format}, contenu intact. Référence {backup.backup_id.slice(0, 8)}.</p>
      {!empty && <div className="mt-5 space-y-2">
        <Option icon={<Combine size={20} />} title="Fusionner" text="Réunit les deux appareils, sans doublon. Tu verras le détail avant de valider." onClick={prepare} busy={busy} main />
        <Option icon={<Replace size={20} />} title="Remplacer mes données locales" text="Efface ce qui est ici et le remplace par le fichier." onClick={replace} busy={busy} />
      </div>}
      {empty && <p className="mt-4 text-sm text-muted">Cet appareil ne contient encore aucune donnée : le fichier sera repris en entier.</p>}
    </Sheet>
  )
}
const Option = ({ icon, title, text, onClick, busy, main }: { icon: ReactNode; title: string; text: string; onClick: () => void; busy: boolean; main?: boolean }) => (
  <button type="button" onClick={onClick} disabled={busy} className={cx('flex w-full items-start gap-3 rounded-2xl border p-4 text-left transition hover:bg-sunken disabled:opacity-45', main ? 'border-ink' : 'border-line')}>
    <span className="mt-0.5 shrink-0" aria-hidden>{icon}</span><span><span className="flex items-center gap-2 font-medium">{title}{main && <Pill>Conseillé</Pill>}</span><span className="block text-sm text-muted">{text}</span></span>
  </button>
)

// ------------------------------------------------------- Détail de la fusion ---

const FIELD_NAMES: Record<string, string> = {
  amount_cents: 'Montant', description: 'Description', date: 'Date', category_id: 'Catégorie', goal_id: 'Objectif', notes: 'Notes', deleted_at: 'État', name: 'Nom', label: 'Nom', kind: 'Type',
  status: 'État', impulsive: 'Impulsif', target_cents: 'Montant visé', initial_cents: 'Déjà épargné', target_date: 'Échéance', price_cents: 'Prix', nature: 'Type', icon: 'Icône', position: 'Ordre',
  frequency: 'Fréquence', start_date: 'Première échéance', end_date: 'Fin', active: 'Active', skipped: 'Échéances ignorées', balance_cents: 'Solde', start_month: 'À partir de', thresholds: 'Seuils d’alerte',
  safety_cents: 'Marge de sécurité', medium_purchase_cents: 'Réflexion 24 h', large_purchase_cents: 'Réflexion 48 h', usefulness: 'Utilité', urgent: 'Urgent', verdict: 'Avis', wait_until: 'Attendre jusqu’au',
  decided_at: 'Décidé le', recurring_id: 'Charge liée', occurrence_date: 'Échéance', slug: 'Référence',
}
const VALUES: Record<string, string> = {
  expense: 'Dépense', income: 'Revenu', saving: 'Versement épargne', withdrawal: 'Retrait épargne', fixe: 'Charge fixe', essentiel: 'Essentiel', plaisir: 'Plaisir', weekly: 'Chaque semaine', monthly: 'Chaque mois',
  quarterly: 'Chaque trimestre', yearly: 'Chaque année', waiting: 'En attente', bought: 'Acheté', dropped: 'Abandonné', indispensable: 'Indispensable', utile: 'Utile', raisonnable: 'Raisonnable', reporter: 'À reporter', deconseille: 'Déconseillé',
}
type AnyRecord = Record<string, unknown>
function useDescribe(backup: Backup) {
  const { data } = useApp()
  const names = useMemo(() => {
    const m = new Map<string, string>()
    for (const d of [backup.data, data] as unknown as Data[]) {
      for (const c of [...d.categories, ...d.goals] as Category[]) m.set(c.id, c.name)
      for (const r of d.recurring) m.set(r.id, r.label)
    }
    return m
  }, [backup, data])
  const value = (f: string, r: AnyRecord): string => {
    const v = r[f]
    if (f === 'deleted_at') return v ? 'Supprimé' : 'Conservé'
    if (v === null || v === '') return 'Vide'
    if (typeof v === 'boolean') return v ? 'Oui' : 'Non'
    if (f.endsWith('_cents')) return formatMoney(v as number)
    if (f.endsWith('_id')) return names.get(v as string) ?? 'Inconnu'
    if (f === 'thresholds') return (v as number[]).map((x) => `${x} %`).join(', ')
    if (f === 'skipped') return String((v as unknown[]).length)
    if (['date', 'target_date', 'start_date', 'end_date', 'start_month', 'occurrence_date'].includes(f)) return `${formatDay(v as string)} ${(v as string).slice(0, 4)}`
    if (f === 'wait_until' || f === 'decided_at') return moment(v as string)
    return ['kind', 'nature', 'frequency', 'status', 'usefulness', 'verdict'].includes(f) ? (VALUES[v as string] ?? String(v)) : String(v)
  }
  const title = (t: TableName, r: AnyRecord): string => {
    if (t === 'settings') return 'Mes règles'
    if (t === 'checkpoints') return `Solde du ${value('date', r)}`
    if (t === 'budgets') return `Budget ${names.get(r.category_id as string) ?? ''}`
    if (t === 'transactions') return (r.description as string) || names.get(r.category_id as string) || value('kind', r)
    return (r.name ?? r.label) as string
  }
  const detail = (t: TableName, r: AnyRecord): string =>
    t === 'transactions' ? `${value('amount_cents', r)}, ${value('date', r)}` : t === 'recurring' ? `${value('amount_cents', r)}, ${value('frequency', r).toLowerCase()}`
      : t === 'goals' ? value('target_cents', r) : t === 'wishes' ? value('price_cents', r) : t === 'budgets' ? value('amount_cents', r) : t === 'checkpoints' ? value('balance_cents', r) : ''
  return { value, title, detail }
}

const GROUPS: Record<Decision['type'], { title: string; text: string; here: string; file: string }> = {
  conflict: { title: 'Modifiés sur les deux appareils', text: 'Choisis la version à garder.', here: 'Cet appareil', file: 'Fichier' },
  deletion: { title: 'Supprimés sur l’autre appareil', text: 'Ils existent encore ici.', here: 'Garder', file: 'Supprimer ici aussi' },
  duplicate: { title: 'Doublons possibles', text: 'Saisis séparément sur chaque appareil, avec un contenu semblable.', here: 'Garder celui d’ici', file: 'Garder les deux' },
}

function MergeSheet({ plan, backup, choices, setChoices, busy, onBack, onMerge, onClose }: { plan: Plan; backup: Backup; choices: Choices; setChoices: (c: Choices) => void; busy: boolean; onBack: () => void; onMerge: () => void; onClose: () => void }) {
  const d = useDescribe(backup)
  const left = plan.decisions.filter((x) => !choices[x.key]).length
  const nothing = !plan.decisions.length && !plan.added.length && !plan.updated.length
  const list = (title: string, items: Change[], before: boolean) => items.length > 0 && (
    <details className="border-b border-line py-3 text-sm"><summary className="cursor-pointer font-medium">{title} <span className="num text-muted">({items.length})</span></summary>
      <ul className="mt-2 space-y-2">{items.slice(0, 200).map((c) => <li key={c.file.id}><span className="font-medium">{d.title(c.table, c.file)}</span> <span className="text-muted">{d.detail(c.table, c.file)}</span>
        {before && c.here && <span className="block text-muted">{c.fields.map((f) => `${FIELD_NAMES[f] ?? f} : ${d.value(f, c.here!)} → ${d.value(f, c.file)}`).join(' · ')}</span>}</li>)}
        {items.length > 200 && <li className="text-muted">et {items.length - 200} autres.</li>}</ul>
    </details>
  )
  return (
    <Sheet title="Vérifie la fusion" onClose={onClose} footer={<><Button variant="soft" onClick={onBack} disabled={busy}>Retour</Button><Button className="flex-1" onClick={onMerge} disabled={busy || left > 0}>{left ? `Encore ${left} choix à faire` : nothing ? 'Terminer' : 'Fusionner'}</Button></>}>
      {nothing && <p>Rien à changer : cet appareil contient déjà tout ce qu’il y a dans ce fichier.</p>}
      {(['conflict', 'deletion', 'duplicate'] as const).map((type) => {
        const items = plan.decisions.filter((x) => x.type === type)
        if (!items.length) return null
        const g = GROUPS[type]
        const all = (c: Choice) => setChoices({ ...choices, ...Object.fromEntries(items.map((i) => [i.key, c])) })
        return (
          <section key={type} className="mb-6" aria-label={g.title}>
            <h3 className="flex items-center gap-2 font-semibold"><TriangleAlert size={17} className="text-warning" aria-hidden />{g.title} ({items.length})</h3>
            <p className="mt-0.5 text-sm text-muted">{g.text}</p>
            {items.length > 2 && <p className="mt-2 flex flex-wrap gap-2"><Button variant="soft" className="min-h-9! px-3! text-sm" onClick={() => all('here')}>Tout : {g.here}</Button><Button variant="soft" className="min-h-9! px-3! text-sm" onClick={() => all('file')}>Tout : {g.file}</Button></p>}
            <ul className="mt-3 space-y-3">{items.map((i) => (
              <li key={i.key} className="rounded-2xl border border-line p-3">
                <p className="font-medium">{d.title(i.table, i.here)} <span className="text-sm font-normal text-muted">{type !== 'conflict' && d.detail(i.table, i.here)}</span></p>
                <div role="radiogroup" aria-label={d.title(i.table, i.here)} className="mt-2 grid grid-cols-2 gap-2">{(['here', 'file'] as const).map((c) => (
                  <button key={c} type="button" role="radio" aria-checked={choices[i.key] === c} onClick={() => setChoices({ ...choices, [i.key]: c })} className={cx('min-w-0 rounded-xl border p-3 text-left text-sm transition', choices[i.key] === c ? 'border-ink bg-sunken' : 'border-line hover:bg-sunken')}>
                    <span className="flex items-center justify-between gap-1 font-medium">{g[c]}{choices[i.key] === c && <Check size={15} aria-hidden />}</span>
                    {type === 'conflict' && <>
                      {i.fields.map((f) => <span key={f} className="mt-1 block break-words"><span className="text-muted">{FIELD_NAMES[f] ?? f} : </span>{d.value(f, i[c])}</span>)}
                      <span className="mt-1.5 block text-xs text-muted">Modifié le {moment(i[c].updated_at)}</span>
                    </>}
                    {type === 'duplicate' && c === 'file' && i.fields.length > 0 && <span className="mt-1 block text-muted">{i.fields.slice(0, 3).map((f) => `${FIELD_NAMES[f] ?? f} : ${d.value(f, i.file)}`).join(' · ')}</span>}
                  </button>
                ))}</div>
              </li>
            ))}</ul>
          </section>
        )
      })}
      {list('Ajoutés depuis le fichier', plan.added, false)}
      {list('Mis à jour par une version plus récente', plan.updated, true)}
      <p className="mt-3 text-sm text-muted">{plan.identical} élément{s(plan.identical)} identique{s(plan.identical)}. {plan.kept} présent{s(plan.kept)} seulement ici ou plus récent{s(plan.kept)} ici, conservé{s(plan.kept)}.</p>
      <p className="mt-2 text-sm text-muted">Une copie de sécurité est créée juste avant la fusion.</p>
    </Sheet>
  )
}

// ---------------------------------------------------- Aide, copies et stockage ---

const Help = ({ title, children }: { title: string; children: ReactNode }) => <details className="py-3 first:pt-0 last:pb-0"><summary className="cursor-pointer font-medium">{title}</summary><div className="mt-2 space-y-2 text-sm text-muted">{children}</div></details>
function HelpCard() {
  return (
    <Card title="Transférer le fichier">
      <ol className="mb-4 list-decimal space-y-1 pl-5"><li>Sur le premier appareil, exporte ta sauvegarde.</li><li>Envoie le fichier sur l’autre appareil.</li><li>Là-bas, ouvre Wardney et importe-le.</li></ol>
      <div className="divide-y divide-line border-t border-line pt-3">
        <Help title="Avec un câble USB (Android)"><p>Branche le téléphone, touche la notification USB et choisis « Transfert de fichiers ». Sur l’ordinateur, copie le fichier dans le dossier Download du téléphone.</p></Help>
        <Help title="Avec AirDrop (iPhone, iPad, Mac)"><p>Exporte, touche « Partager », puis AirDrop. À l’arrivée, enregistre le fichier dans Fichiers. AirDrop ne fonctionne pas avec un ordinateur Windows.</p></Help>
        <Help title="Avec Quick Share (Android et Windows)"><p>Quick Share est intégré à la plupart des téléphones Android. Sur Windows, il demande un petit programme gratuit de Google.</p></Help>
        <Help title="Autre moyen (dont iPhone et Windows)"><p>Clé USB, ou e-mail envoyé à toi-même. Le fichier n’est pas chiffré : supprime le message une fois le transfert fait, et évite les ordinateurs partagés.</p></Help>
      </div>
    </Card>
  )
}

function SafetyCard() {
  const { db } = useApp()
  const { ask, toast } = useFeedback()
  const [busy, run] = useBusy()
  const list = useLiveQuery(async () => (await db.snapshots.orderBy('at').reverse().toArray()).map(({ id, at, reason, transactions }) => ({ id, at, reason, transactions })), [db])
  if (!list?.length) return null
  const back = async (id: string, at: string) => {
    if (!(await ask({ title: 'Revenir à cet état ?', text: `Tes données redeviendront celles du ${moment(at)}. L’état actuel sera copié ici avant, pour pouvoir changer d’avis.`, confirm: 'Revenir en arrière' }))) return
    await run(async () => { await restoreSnapshot(db, id); toast('Données rétablies') })
  }
  return (
    <Card title="Copies de sécurité">
      <p className="-mt-2 mb-3 text-sm text-muted">Créées avant chaque importation. Elles restent sur cet appareil et ne remplacent pas un fichier exporté.</p>
      <ul className="divide-y divide-line">{list.map((x) => <li key={x.id} className="flex items-center justify-between gap-3 py-2.5"><span className="min-w-0"><span className="block font-medium">{x.reason}</span><span className="block text-sm text-muted">{moment(x.at)}, {x.transactions} transaction{s(x.transactions)}</span></span><Button variant="soft" className="min-h-10! px-3! text-sm" disabled={busy} onClick={() => void back(x.id, x.at)}><Undo2 size={15} />Revenir</Button></li>)}</ul>
    </Card>
  )
}

function StorageCard() {
  const { persisted } = useApp()
  return (
    <Card title="Où sont mes données ?">
      <p className="flex gap-2.5"><ShieldCheck size={20} className="mt-0.5 shrink-0" aria-hidden />Uniquement sur cet appareil. Wardney ne les envoie nulle part.</p>
      <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm text-muted">
        <li>Elles ne sont pas chiffrées par Wardney. Protège ton téléphone et ta session d’ordinateur par un code.</li>
        <li>Vider les données du navigateur ou désinstaller Wardney peut les effacer. Seul un fichier exporté te protège.</li>
        {isIos() && !isInstalled() && <li className="text-warning">Sur iPhone, installe Wardney sur l’écran d’accueil avant de l’utiliser : Safari peut effacer les données d’un site non ouvert depuis 7 jours, et l’app installée a son propre stockage.</li>}
        <li>{persisted ? 'Cet appareil a accepté de ne pas les effacer pour gagner de la place.' : 'Cet appareil n’a pas garanti leur conservation en cas de manque de place. Installer Wardney aide souvent.'}</li>
      </ul>
    </Card>
  )
}
